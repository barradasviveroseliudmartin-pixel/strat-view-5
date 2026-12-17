// ============================================================================
// StratView-5 — L6-2 Módulo 1/4: Motor de Simulación Paridad 1:1 M4 (vL6-2.2)
// Archivo: modules/sv5-l62-bot-sim.js
// Expone: window.SV5M3BotSim
// Paridad 1:1 exacta con compileAndRunStrategy() de Módulo 3/4 (EMA200,
// cooldown 6 velas, pipUnit/Bid-Ask spread M3, sizing exacto, sin límite
// artificial de velas) + soporte completo de las 6 estrategias de agentes.
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.2';
  const STRATEGIES = ['UNIFIED', 'STATIC', 'STEPPED', 'BREAKEVEN', 'TRAILING', 'PARTIALS'];
  const M4_NATIVE = new Set(['UNIFIED', 'STATIC', 'TRAILING']);
  const RISK_MODES = [
    { id: 'pct_0.25', pct: 0.25, label: '0.25% Prop' }, { id: 'pct_0.5',  pct: 0.50, label: '0.50% Fondeo' },
    { id: 'pct_0.75', pct: 0.75, label: '0.75%' },      { id: 'pct_1.0',  pct: 1.00, label: '1.00% Inst.' },
    { id: 'pct_1.2',  pct: 1.20, label: '1.20%' },      { id: 'pct',      pct: 1.50, label: '1.50%' },
    { id: 'pct_2.0',  pct: 2.00, label: '2.00%' },      { id: 'fixed',    pct: 0.00, label: 'Lote Fijo' }
  ];

  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
  const round = (v, d) => { const p = Math.pow(10, d || 2); return Math.round(v * p) / p; };

  function calcEMA200(closeArr) {
    const n = closeArr.length, out = new Float64Array(n);
    if (!n) return out;
    const k = 2 / 201;
    let prev = closeArr[0]; out[0] = prev;
    for (let i = 1; i < n; i++) { prev = (closeArr[i] - prev) * k + prev; out[i] = prev; }
    return out;
  }

  function prepareFastData(bars, signals) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n), close = new Float64Array(n);
    for (let i = 0; i < n; i++) { const b = bars[i]; open[i] = b.open; high[i] = b.high; low[i] = b.low; close[i] = b.close; }
    const ema200 = calcEMA200(close);
    const sigMap = (signals instanceof Int8Array && signals.length === n) ? signals : buildSignalIndexMap(normalizeSignals(signals, n), n);
    return { n, open, high, low, close, ema200, sigMap };
  }

  function getRiskFrac(riskMode) {
    if (riskMode === 'pct') return 0.015;
    if (riskMode && String(riskMode).startsWith('pct_')) return (parseFloat(String(riskMode).slice(4)) / 100) || 0.01;
    return 0;
  }

  function getRiskPct(riskMode, fixedLots, slPips, balance) {
    const rf = getRiskFrac(riskMode);
    if (rf > 0) return rf * 100;
    const lots = clamp(Number(fixedLots) || 0.1, 0.01, 50), bal = Math.max(100, Number(balance) || 10000);
    return clamp(((lots * 10 * Math.max(1, slPips)) / bal) * 100, 0.05, 15);
  }

  function suggestLots(riskMode, slPips, balance, fixedLots) {
    if (riskMode === 'fixed') return round(clamp(Number(fixedLots) || 0.1, 0.01, 50), 2);
    const rf = getRiskFrac(riskMode) || 0.01, bal = Math.max(100, Number(balance) || 10000);
    return round(clamp((bal * rf) / (Math.max(1, slPips) * 10), 0.01, 50), 2);
  }

  function detectInstrumentSpec(symbol, bars) {
    const sym = String(symbol || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const n = Array.isArray(bars) ? bars.length : 0;
    const refPrice = n > 0 ? Number(bars[n - 1].close || bars[n - 1].c || 1) : 1;
    const pipSize = refPrice < 5 ? 0.0001 : (refPrice < 500 ? 0.01 : 1.0);
    const defaultSpread = refPrice >= 500 ? 0.35 : 1.2;
    const spreadPips = (typeof root.SV5_SIM_SPREAD_PIPS === 'number' && root.SV5_SIM_SPREAD_PIPS >= 0) ? root.SV5_SIM_SPREAD_PIPS : defaultSpread;
    let medianAtrPips = 15;
    if (n >= 20) {
      const step = Math.max(1, Math.floor(n / 1800)), trs = [];
      for (let i = 1; i < n; i += step) {
        const b = bars[i], p = bars[i - 1];
        const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
        if (tr > 0 && isFinite(tr)) trs.push(tr / pipSize);
      }
      if (trs.length >= 10) { trs.sort((a, b) => a - b); medianAtrPips = Math.max(2, trs[Math.floor(trs.length * 0.55)]); }
    }
    return { symbol: sym || 'SYMBOL', refPrice, pipSize, spreadPips, commPips: 0, totalCostPips: round(spreadPips, 2), medianAtrPips: round(medianAtrPips, 2) };
  }

  function normalizeSignals(signals, barCount) {
    if (!Array.isArray(signals) || !signals.length) return [];
    const out = [], mapped = [];
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (!s) continue;
      const rawIdx = s.idx != null ? s.idx : (s.index != null ? s.index : s.barIndex);
      if (rawIdx == null || !isFinite(Number(rawIdx))) continue;
      const idx = Number(rawIdx) | 0, dir = s.dir > 0 ? 1 : (s.dir < 0 ? -1 : 0);
      if (!dir || idx < 0 || idx >= barCount - 2) continue;
      mapped.push({ idx, dir });
    }
    mapped.sort((a, b) => a.idx - b.idx);
    let lastIdx = -1;
    for (let i = 0; i < mapped.length; i++) { if (mapped[i].idx !== lastIdx) { out.push(mapped[i]); lastIdx = mapped[i].idx; } }
    return out;
  }

  function buildSignalIndexMap(signals, barCount) {
    const map = new Int8Array(barCount);
    for (let i = 0; i < signals.length; i++) { const s = signals[i]; if (s.idx >= 0 && s.idx < barCount) map[s.idx] = s.dir; }
    return map;
  }

  function sanitizeConfig(raw, spec) {
    const c = raw || {};
    const strategy = STRATEGIES.includes(c.strategy) ? c.strategy : 'STATIC';
    const minSl = Math.max(5, (spec.spreadPips || 1.2) * 3.0);
    const maxSl = Math.max(400, (spec.medianAtrPips || 15) * 35);
    const slPips = round(clamp(Number(c.slPips) || (spec.medianAtrPips * 2.5), minSl, maxSl), 1);
    const rr = round(clamp(Number(c.rr) || 2.0, 1.0, 25.0), 2);
    const tpPips = round(slPips * rr, 1);
    const riskMode = RISK_MODES.some(x => x.id === c.riskMode) ? c.riskMode : 'pct_1.0';
    const fixedLots = round(clamp(Number(c.fixedLots) || 0.2, 0.01, 50), 2);
    const beOffsetPips = round(clamp(Number(c.beOffsetPips != null ? c.beOffsetPips : 2.0), 0.5, 5.0), 1);
    const subMode = (c.subMode === 'trailing') ? 'trailing' : 'static';

    const trailStartR = round(clamp(Number(c.trailStartR != null ? c.trailStartR : 1.0), 0.4, Math.max(1.0, rr * 0.9)), 2);
    const trailPips = (strategy === 'TRAILING' || (strategy === 'UNIFIED' && subMode === 'trailing'))
      ? round(clamp(Number(c.trailPips != null ? c.trailPips : (slPips * trailStartR)), Math.max(6, slPips * 0.4), Math.max(15, tpPips * 0.95)), 1)
      : 0;
    const trailStepR = round(clamp(Number(c.trailStepR != null ? c.trailStepR : (trailPips / slPips)), 0.3, 4.0), 2);
    const trailDistR = round(clamp(Number(c.trailDistR != null ? c.trailDistR : trailStepR), 0.3, 4.0), 2);

    const step1TriggerR = round(clamp(Number(c.step1TriggerR != null ? c.step1TriggerR : 0.6), 0.25, Math.max(0.5, rr * 0.7)), 2);
    const step1SlRatio = round(clamp(Number(c.step1SlRatio != null ? c.step1SlRatio : 0.5), 0.15, 0.8), 2);
    const beTriggerR = round(clamp(
      Number(c.beTriggerR != null ? c.beTriggerR : (strategy === 'STEPPED' ? Math.max(step1TriggerR + 0.35, 1.1) : 1.0)),
      strategy === 'STEPPED' ? step1TriggerR + 0.2 : 0.35, Math.max(0.9, rr * 0.9)
    ), 2);

    const partial1R = round(clamp(Number(c.partial1R != null ? c.partial1R : 1.2), 0.5, Math.max(0.8, rr * 0.8)), 2);
    const partial1Pct = round(clamp(Number(c.partial1Pct != null ? c.partial1Pct : 0.5), 0.2, 0.75), 2);
    const p2Raw = Number(c.partial2Pct != null ? c.partial2Pct : 0);
    const partial2Pct = p2Raw >= 0.1 ? round(clamp(p2Raw, 0.1, Math.max(0.1, 0.85 - partial1Pct)), 2) : 0;
    const partial2R = partial2Pct > 0 ? round(clamp(Number(c.partial2R || (partial1R + 1.0)), partial1R + 0.4, Math.max(partial1R + 0.5, rr * 0.92)), 2) : 0;
    const restMode = (c.restMode === 'trailing' || c.restMode === 'static') ? c.restMode : 'be';

    return {
      strategy, slPips, tpPips, rr, riskMode, fixedLots, beOffsetPips, trailPips, trailStartR, trailStepR, trailDistR,
      step1TriggerR, step1SlRatio, beTriggerR, partial1R, partial1Pct, partial2R, partial2Pct, restMode, subMode,
      isM4Native: M4_NATIVE.has(strategy)
    };
  }

  function simulate(barsOrFast, signalsOrMap, rawConfig, specOpt, opts) {
    const fast = (barsOrFast && barsOrFast.open instanceof Float64Array) ? barsOrFast : prepareFastData(barsOrFast, signalsOrMap);
    const n = fast.n, spec = specOpt || detectInstrumentSpec('EURUSD', Array.isArray(barsOrFast) ? barsOrFast : []);
    const cfg = sanitizeConfig(rawConfig, spec);
    const initBal = (opts && Number(opts.initialBalance)) || 10000;
    const useEMA200 = !(opts && opts.useEMA200 === false);
    const cooldownBars = (opts && opts.cooldownBars != null) ? Number(opts.cooldownBars) : 6;

    const open = fast.open, high = fast.high, low = fast.low, close = fast.close, ema200 = fast.ema200;
    const sigMap = (signalsOrMap instanceof Int8Array && signalsOrMap.length === n) ? signalsOrMap : fast.sigMap;
    const pip = spec.pipSize, simSpread = spec.spreadPips * pip, slDist = cfg.slPips * pip, tpDist = cfg.tpPips * pip;
    const trailDist = cfg.trailPips * pip, beOff = cfg.beOffsetPips * pip, riskFrac = getRiskFrac(cfg.riskMode);
    const refPrice = spec.refPrice || (n ? close[n - 1] : 1) || 1, isM4Native = cfg.isM4Native;

    const tradesR = [], balSeries = [initBal];
    let balance = initBal, peakEq = initBal, maxDDPct = 0, cumR = 0, peakR = 0, maxDDR = 0, lastExitBar = -999, pos = null;

    for (let i = 0; i < n; i++) {
      if (i > 0 && !pos) {
        const sigIdx = i - 1, dir = sigMap[sigIdx];
        if (dir && (sigIdx - lastExitBar) >= cooldownBars) {
          const e200 = ema200[sigIdx];
          if (!useEMA200 || isNaN(e200) || (dir === 1 ? close[sigIdx] >= e200 : close[sigIdx] <= e200)) {
            const entryPrice = dir === 1 ? (open[i] + simSpread) : open[i];
            if (isFinite(entryPrice) && entryPrice > 0) {
              let size = (cfg.fixedLots * (initBal / 100)) / refPrice;
              if (riskFrac > 0 && slDist > 0) size = (balance * riskFrac) / slDist;
              pos = {
                dir, entryPrice, size, initRiskUsd: Math.max(1e-6, slDist * size),
                slPrice: dir === 1 ? (entryPrice - slDist) : (entryPrice + slDist),
                tpPrice: dir === 1 ? (entryPrice + tpDist) : (entryPrice - tpDist),
                rem: 1.0, realizedUsd: 0, step1Done: false, beDone: false, p1Done: false, p2Done: false
              };
            }
          }
        }
      }

      if (pos) {
        let closedNow = false, exitPrice = null;
        const h = high[i], l = low[i], askH = h + simSpread, askL = l + simSpread;

        if (isM4Native) {
          if (pos.dir === 1) {
            if (l <= pos.slPrice) exitPrice = pos.slPrice;
            else if (h >= pos.tpPrice) exitPrice = pos.tpPrice;
            else if (trailDist > 0 && (h - pos.entryPrice) >= trailDist) {
              const tSL = Math.max(pos.entryPrice + 2 * pip, h - trailDist);
              if (tSL > pos.slPrice) pos.slPrice = tSL;
            }
          } else {
            if (askH >= pos.slPrice) exitPrice = pos.slPrice;
            else if (askL <= pos.tpPrice) exitPrice = pos.tpPrice;
            else if (trailDist > 0 && (pos.entryPrice - askL) >= trailDist) {
              const tSL = Math.min(pos.entryPrice - 2 * pip, askL + trailDist);
              if (tSL < pos.slPrice) pos.slPrice = tSL;
            }
          }
          if (exitPrice !== null) {
            pos.realizedUsd = pos.dir === 1 ? (exitPrice - pos.entryPrice) * pos.size : (pos.entryPrice - exitPrice) * pos.size;
            closedNow = true;
          }
        } else {
          const hitSL = (pos.dir === 1 && l <= pos.slPrice) || (pos.dir === -1 && askH >= pos.slPrice);
          if (hitSL) {
            pos.realizedUsd += pos.rem * (pos.dir === 1 ? (pos.slPrice - pos.entryPrice) : (pos.entryPrice - pos.slPrice)) * pos.size;
            pos.rem = 0; closedNow = true;
          } else {
            const favR = pos.dir === 1 ? ((h - pos.entryPrice) / slDist) : ((pos.entryPrice - askL) / slDist);
            if (cfg.strategy === 'PARTIALS') {
              if (!pos.p1Done && favR >= cfg.partial1R) {
                const take = Math.min(pos.rem, cfg.partial1Pct);
                pos.realizedUsd += take * (cfg.partial1R * slDist) * pos.size;
                pos.rem = Math.max(0, pos.rem - take); pos.p1Done = true;
                if (cfg.restMode === 'be' || cfg.restMode === 'trailing') {
                  const cand = pos.entryPrice + pos.dir * beOff;
                  if ((pos.dir === 1 && cand > pos.slPrice) || (pos.dir === -1 && cand < pos.slPrice)) pos.slPrice = cand;
                  pos.beDone = true;
                }
              }
              if (pos.p1Done && !pos.p2Done && cfg.partial2Pct > 0 && pos.rem > 0.05 && favR >= cfg.partial2R) {
                const take2 = Math.min(pos.rem * 0.9, cfg.partial2Pct);
                pos.realizedUsd += take2 * (cfg.partial2R * slDist) * pos.size;
                pos.rem = Math.max(0, pos.rem - take2); pos.p2Done = true;
              }
            }
            if ((pos.dir === 1 && h >= pos.tpPrice) || (pos.dir === -1 && askL <= pos.tpPrice)) {
              pos.realizedUsd += pos.rem * tpDist * pos.size; pos.rem = 0; closedNow = true;
            } else if (cfg.strategy === 'STEPPED') {
              if (!pos.step1Done && favR >= cfg.step1TriggerR) {
                const cand = pos.entryPrice - pos.dir * (cfg.step1SlRatio * slDist);
                if ((pos.dir === 1 && cand > pos.slPrice) || (pos.dir === -1 && cand < pos.slPrice)) pos.slPrice = cand;
                pos.step1Done = true;
              }
              if (!pos.beDone && favR >= cfg.beTriggerR) {
                const cand = pos.entryPrice + pos.dir * beOff;
                if ((pos.dir === 1 && cand > pos.slPrice) || (pos.dir === -1 && cand < pos.slPrice)) pos.slPrice = cand;
                pos.beDone = true;
              }
            } else if (cfg.strategy === 'BREAKEVEN' && !pos.beDone && favR >= cfg.beTriggerR) {
              const cand = pos.entryPrice + pos.dir * beOff;
              if ((pos.dir === 1 && cand > pos.slPrice) || (pos.dir === -1 && cand < pos.slPrice)) pos.slPrice = cand;
              pos.beDone = true;
            } else if (cfg.strategy === 'PARTIALS' && pos.p1Done && cfg.restMode === 'trailing') {
              const tDist = Math.max(slDist * 0.5, cfg.trailDistR * slDist), favP = pos.dir === 1 ? h : askL;
              const cand = pos.dir === 1 ? Math.max(pos.entryPrice + beOff, favP - tDist) : Math.min(pos.entryPrice - beOff, favP + tDist);
              if ((pos.dir === 1 && cand > pos.slPrice) || (pos.dir === -1 && cand < pos.slPrice)) pos.slPrice = cand;
            }
          }
        }

        if (closedNow) {
          const pnl = pos.realizedUsd, rVal = pnl / pos.initRiskUsd;
          balance = Math.max(10, balance + pnl);
          tradesR.push(rVal); cumR += rVal;
          if (cumR > peakR) peakR = cumR;
          if (peakR - cumR > maxDDR) maxDDR = peakR - cumR;
          if (balance > peakEq) peakEq = balance;
          const dd = peakEq > 0 ? ((peakEq - balance) / peakEq) * 100 : 0;
          if (dd > maxDDPct) maxDDPct = dd;
          balSeries.push(balance); lastExitBar = i; pos = null;
        }
      }
    }
    return summarizeSimulation(tradesR, balSeries, initBal, maxDDPct, maxDDR, cfg, spec);
  }

  function computeSplitStats(arr) {
    const m = arr.length;
    if (!m) return { trades: 0, wins: 0, netR: 0, pf: 0, winRate: 0, avgR: 0 };
    let grossWin = 0, grossLoss = 0, wins = 0, netR = 0;
    for (let i = 0; i < m; i++) {
      const r = arr[i]; netR += r;
      if (r > 0.02) { wins++; grossWin += r; } else if (r < -0.02) grossLoss += -r;
    }
    const pf = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 99.9 : 0);
    return { trades: m, wins, netR: round(netR, 2), pf: round(Math.min(99.9, pf), 2), winRate: round((wins / m) * 100, 1), avgR: round(netR / m, 3) };
  }

  function downsampleCurve(series, maxPts) {
    const len = series.length;
    if (len <= maxPts) return series.map(v => round(v, 1));
    const out = [], stride = (len - 1) / (maxPts - 1);
    for (let k = 0; k < maxPts; k++) out.push(round(series[Math.round(k * stride)], 1));
    return out;
  }

  function summarizeSimulation(tradesR, balSeries, initBal, maxDDPct, maxDDR, cfg, spec) {
    const total = tradesR.length, all = computeSplitStats(tradesR);
    let breakevens = 0, losses = 0, maxLossStreak = 0, curLoss = 0, sumSq = 0;
    for (let i = 0; i < total; i++) {
      const r = tradesR[i];
      if (Math.abs(r) <= 0.02) breakevens++;
      else if (r < -0.02) { losses++; if (++curLoss > maxLossStreak) maxLossStreak = curLoss; }
      else curLoss = 0;
      const d = r - all.avgR; sumSq += d * d;
    }
    const stdR = total > 1 ? Math.sqrt(sumSq / (total - 1)) : 0;
    const sqn = stdR > 0 ? (all.avgR / stdR) * Math.sqrt(Math.min(total, 100)) : 0;
    const splitIdx = total >= 12 ? Math.floor(total * 0.7) : total;
    const isStats = computeSplitStats(tradesR.slice(0, splitIdx));
    const oosStats = total >= 12 ? computeSplitStats(tradesR.slice(splitIdx)) : { trades: 0, wins: 0, netR: 0, pf: 0, winRate: 0, avgR: 0 };
    const finalBal = balSeries[balSeries.length - 1] || initBal;
    const netProfitPct = ((finalBal - initBal) / initBal) * 100;
    const recoveryFactor = netProfitPct > 0 ? netProfitPct / Math.max(maxDDPct, 1.0) : (netProfitPct / 10);

    let score = -999;
    if (total >= 8) {
      const pfTerm = clamp(all.pf - 1.0, -1.5, 4.0) * 18, expTerm = clamp(all.avgR, -1.0, 2.5) * 42;
      const retTerm = Math.sign(netProfitPct) * Math.log1p(Math.abs(netProfitPct)) * 11;
      const recTerm = clamp(recoveryFactor, -3, 12) * 3.2, sqnTerm = clamp(sqn, -3, 6) * 4.5;
      const ddPen = Math.max(0, maxDDPct - 14) * 1.4 + Math.max(0, maxDDR - 10) * 1.8;
      const sampleFactor = total < 20 ? (0.55 + (total / 20) * 0.45) : 1.0;
      let oosBonus = 0;
      if (oosStats.trades >= 4) {
        oosBonus = (oosStats.netR > 0 && oosStats.pf >= 1.05)
          ? Math.min(28, oosStats.avgR * 24 + (Math.min(oosStats.pf, 3.5) - 1) * 8)
          : -Math.min(35, Math.abs(oosStats.netR) * 2.5 + 10);
      }
      score = (pfTerm + expTerm + retTerm + recTerm + sqnTerm + oosBonus - ddPen) * sampleFactor;
    }

    return {
      strategy: cfg.strategy, isM4Native: cfg.isM4Native, config: cfg, spec, trades: total,
      wins: all.wins, losses, breakevens, winRate: all.winRate, profitFactor: all.pf,
      netR: all.netR, avgR: all.avgR, netProfitPct: round(netProfitPct, 2), finalBalance: round(finalBal, 2),
      maxDDPct: round(maxDDPct, 2), maxDDR: round(maxDDR, 2), recoveryFactor: round(recoveryFactor, 2),
      sqn: round(sqn, 2), maxLossStreak, suggestedLots: suggestLots(cfg.riskMode, cfg.slPips, initBal, cfg.fixedLots),
      is: isStats, oos: oosStats, score: round(score, 2), equityCurve: downsampleCurve(balSeries, 64)
    };
  }

  function describeConfig(cfg) {
    if (!cfg) return '';
    const base = `SL ${cfg.slPips}p · TP ${cfg.tpPips}p (1:${cfg.rr})`;
    if (cfg.strategy === 'UNIFIED') return `${base} · ${cfg.subMode === 'trailing' ? `Trail ${cfg.trailPips}p` : 'Puro'} · ${cfg.riskMode} [M4 1:1]`;
    if (cfg.strategy === 'STATIC') return `${base} · SL Fijo Puro [M4 1:1]`;
    if (cfg.strategy === 'TRAILING') return `${base} · Trail ${cfg.trailPips}p (BE+2p) [M4 1:1]`;
    if (cfg.strategy === 'STEPPED') return `${base} · Step -${cfg.step1SlRatio}R@${cfg.step1TriggerR}R → BE+${cfg.beOffsetPips}p@${cfg.beTriggerR}R`;
    if (cfg.strategy === 'BREAKEVEN') return `${base} · BE+${cfg.beOffsetPips}p @ +${cfg.beTriggerR}R`;
    if (cfg.strategy === 'PARTIALS') {
      const p2 = cfg.partial2Pct > 0 ? ` + ${Math.round(cfg.partial2Pct * 100)}%@${cfg.partial2R}R` : '';
      return `${base} · ${Math.round(cfg.partial1Pct * 100)}%@${cfg.partial1R}R${p2} · Resto ${cfg.restMode.toUpperCase()}`;
    }
    return base;
  }

  root.SV5M3BotSim = {
    __loaded: true, version: VERSION, STRATEGIES, RISK_MODES,
    calcEMA200, prepareFastData, detectInstrumentSpec, normalizeSignals, buildSignalIndexMap,
    sanitizeConfig, simulate, suggestLots, getRiskPct, describeConfig
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-sim.js