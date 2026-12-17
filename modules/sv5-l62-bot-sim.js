// ============================================================================
// StratView-5 — L6-2 Módulo 1/4: Motor de Simulación de Gestión de Bots (vL6-2.0)
// Archivo: modules/sv5-l62-bot-sim.js
// Expone: window.SV5M3BotSim
// Simula las 6 arquitecturas de gestión (Unificado RR Libre, SL Estático,
// SL Escalonado+BE, Solo BE+Comisión, Trailing por Pasos, Parciales) con costos
// reales, sizing M3, Split IS/OOS y métricas estadísticas a máxima velocidad.
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.0';
  const STRATEGIES = ['UNIFIED', 'STATIC', 'STEPPED', 'BREAKEVEN', 'TRAILING', 'PARTIALS'];
  const RISK_MODES = [
    { id: 'pct_0.25', pct: 0.25, label: '0.25% Prop' },
    { id: 'pct_0.5',  pct: 0.50, label: '0.50% Fondeo' },
    { id: 'pct_0.75', pct: 0.75, label: '0.75%' },
    { id: 'pct_1.0',  pct: 1.00, label: '1.00% Inst.' },
    { id: 'pct_1.2',  pct: 1.20, label: '1.20%' },
    { id: 'pct',      pct: 1.50, label: '1.50%' },
    { id: 'pct_2.0',  pct: 2.00, label: '2.00%' },
    { id: 'fixed',    pct: 0.00, label: 'Lote Fijo' }
  ];

  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
  const round = (v, d) => { const p = Math.pow(10, d || 2); return Math.round(v * p) / p; };

  function getRiskPct(riskMode, fixedLots, slPips, balance) {
    const m = RISK_MODES.find(x => x.id === riskMode);
    if (m && m.id !== 'fixed') return m.pct;
    const lots = clamp(Number(fixedLots) || 0.1, 0.01, 50);
    const bal = Math.max(100, Number(balance) || 10000);
    return clamp(((lots * 10 * Math.max(1, slPips)) / bal) * 100, 0.05, 15);
  }

  function suggestLots(riskMode, slPips, balance, fixedLots) {
    if (riskMode === 'fixed') return round(clamp(Number(fixedLots) || 0.1, 0.01, 50), 2);
    const pct = getRiskPct(riskMode, 0.1, slPips, balance);
    const bal = Math.max(100, Number(balance) || 10000);
    return round(clamp((bal * (pct / 100)) / (Math.max(1, slPips) * 10), 0.01, 50), 2);
  }

  function detectInstrumentSpec(symbol, bars) {
    const sym = String(symbol || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const n = Array.isArray(bars) ? bars.length : 0;
    const lastClose = n > 0 ? Number(bars[n - 1].close || bars[n - 1].c || 1) : 1;
    let pipSize = 0.0001, spreadPips = 1.0, commPips = 0.5, assetClass = 'FOREX';

    if (/XAU|GOLD/.test(sym)) { pipSize = 0.1; spreadPips = 2.2; commPips = 0.6; assetClass = 'METAL'; }
    else if (/XAG|SILVER/.test(sym)) { pipSize = 0.01; spreadPips = 2.5; commPips = 0.6; assetClass = 'METAL'; }
    else if (/JPY/.test(sym)) { pipSize = 0.01; spreadPips = 1.2; commPips = 0.5; assetClass = 'FOREX_JPY'; }
    else if (/US30|NAS100|NDX|USTEC|SPX|US500|GER40|DAX|UK100|JP225|DJ30/.test(sym)) { pipSize = 1.0; spreadPips = 1.8; commPips = 0.5; assetClass = 'INDEX'; }
    else if (/BTC|ETH|SOL|BNB|XRP|ADA|DOGE/.test(sym)) { pipSize = lastClose >= 1000 ? 1.0 : (lastClose >= 10 ? 0.1 : 0.001); spreadPips = 3.0; commPips = 1.0; assetClass = 'CRYPTO'; }
    else if (lastClose > 50 && lastClose < 500) { pipSize = 0.01; spreadPips = 1.4; commPips = 0.5; }
    else if (lastClose >= 500) { pipSize = 0.1; spreadPips = 2.0; commPips = 0.6; }

    let medianAtrPips = 15;
    if (n >= 20) {
      const step = Math.max(1, Math.floor(n / 1500));
      const trs = [];
      for (let i = 1; i < n; i += step) {
        const b = bars[i], p = bars[i - 1];
        const tr = Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
        if (tr > 0 && isFinite(tr)) trs.push(tr / pipSize);
      }
      if (trs.length >= 10) { trs.sort((a, b) => a - b); medianAtrPips = Math.max(2, trs[Math.floor(trs.length * 0.55)]); }
    }
    return {
      symbol: sym || 'SYMBOL', assetClass, pipSize, spreadPips, commPips,
      totalCostPips: round(spreadPips + commPips, 2), medianAtrPips: round(medianAtrPips, 2)
    };
  }

 function normalizeSignals(signals, barCount) {
    if (!Array.isArray(signals) || !signals.length) return [];
    const out = [], mapped = [];
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (!s) continue;
      const rawIdx = s.idx != null ? s.idx : (s.index != null ? s.index : s.barIndex);
      if (rawIdx == null || !isFinite(Number(rawIdx))) continue;
      const idx = Number(rawIdx) | 0;
      const dir = s.dir > 0 ? 1 : (s.dir < 0 ? -1 : 0);
      if (!dir || idx < 0 || idx >= barCount - 2) continue;
      mapped.push({ idx, dir });
    }
    mapped.sort((a, b) => a.idx - b.idx);
    let lastIdx = -1;
    for (let i = 0; i < mapped.length; i++) {
      if (mapped[i].idx === lastIdx) continue;
      out.push(mapped[i]); lastIdx = mapped[i].idx;
    }
    return out;
  }

  function buildSignalIndexMap(signals, barCount) {
    const map = new Int8Array(barCount);
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (s.idx >= 0 && s.idx < barCount) map[s.idx] = s.dir;
    }
    return map;
  }

  function sanitizeConfig(raw, spec) {
    const c = raw || {};
    const strategy = STRATEGIES.includes(c.strategy) ? c.strategy : 'STATIC';
    const minSl = Math.max(3, (spec.totalCostPips || 1.5) * 2.2);
    const slPips = round(clamp(Number(c.slPips) || (spec.medianAtrPips * 1.5), minSl, Math.max(500, spec.medianAtrPips * 25)), 1);
    const rr = round(clamp(Number(c.rr) || 2.0, 1.0, 25.0), 2);
    const tpPips = round(slPips * rr, 1);
    const riskMode = RISK_MODES.some(x => x.id === c.riskMode) ? c.riskMode : 'pct_1.0';
    const fixedLots = round(clamp(Number(c.fixedLots) || 0.1, 0.01, 50), 2);
    const beOffsetPips = round(clamp(Number(c.beOffsetPips != null ? c.beOffsetPips : 1.5), 0.5, 5.0), 1);

    const step1TriggerR = round(clamp(Number(c.step1TriggerR != null ? c.step1TriggerR : 0.6), 0.25, Math.max(0.5, rr * 0.7)), 2);
    const step1SlRatio = round(clamp(Number(c.step1SlRatio != null ? c.step1SlRatio : 0.5), 0.15, 0.8), 2);
    const beTriggerR = round(clamp(
      Number(c.beTriggerR != null ? c.beTriggerR : (strategy === 'STEPPED' ? Math.max(step1TriggerR + 0.35, 1.1) : 1.0)),
      strategy === 'STEPPED' ? step1TriggerR + 0.2 : 0.35, Math.max(0.9, rr * 0.9)
    ), 2);

    const trailStartR = round(clamp(Number(c.trailStartR != null ? c.trailStartR : 1.0), 0.4, Math.max(1.0, rr * 0.85)), 2);
    const trailStepR = round(clamp(Number(c.trailStepR != null ? c.trailStepR : 0.7), 0.25, 3.0), 2);
    const trailDistR = round(clamp(Number(c.trailDistR != null ? c.trailDistR : 0.8), 0.3, Math.max(0.8, trailStartR + 0.5)), 2);

    const partial1R = round(clamp(Number(c.partial1R != null ? c.partial1R : 1.2), 0.5, Math.max(0.8, rr * 0.8)), 2);
    const partial1Pct = round(clamp(Number(c.partial1Pct != null ? c.partial1Pct : 0.5), 0.2, 0.75), 2);
    const p2Raw = Number(c.partial2Pct != null ? c.partial2Pct : 0);
    const partial2Pct = p2Raw >= 0.1 ? round(clamp(p2Raw, 0.1, Math.max(0.1, 0.85 - partial1Pct)), 2) : 0;
    const partial2R = partial2Pct > 0 ? round(clamp(Number(c.partial2R || (partial1R + 1.0)), partial1R + 0.4, Math.max(partial1R + 0.5, rr * 0.92)), 2) : 0;
    const restMode = (c.restMode === 'trailing' || c.restMode === 'static') ? c.restMode : 'be';
    const subMode = (c.subMode === 'be' || c.subMode === 'trailing') ? c.subMode : 'static';

    return {
      strategy, slPips, tpPips, rr, riskMode, fixedLots, beOffsetPips,
      step1TriggerR, step1SlRatio, beTriggerR, trailStartR, trailStepR, trailDistR,
      partial1R, partial1Pct, partial2R, partial2Pct, restMode, subMode
    };
  }

  function simulate(bars, signalsOrMap, rawConfig, specOpt, opts) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const spec = specOpt || detectInstrumentSpec('EURUSD', bars);
    const cfg = sanitizeConfig(rawConfig, spec);
    const initBal = (opts && Number(opts.initialBalance)) || 10000;
    const maxHoldBars = (opts && Number(opts.maxHoldBars)) || 400;
    const sigMap = (signalsOrMap instanceof Int8Array && signalsOrMap.length === n)
      ? signalsOrMap : buildSignalIndexMap(normalizeSignals(signalsOrMap, n), n);

    const pip = spec.pipSize, slDist = cfg.slPips * pip, tpDist = cfg.tpPips * pip;
    const beOff = cfg.beOffsetPips * pip, costR = (spec.spreadPips + spec.commPips) / cfg.slPips;
    const effMode = cfg.strategy === 'UNIFIED'
      ? (cfg.subMode === 'be' ? 'BREAKEVEN' : (cfg.subMode === 'trailing' ? 'TRAILING' : 'STATIC'))
      : cfg.strategy;

    const tradesR = [], balSeries = [initBal];
    let balance = initBal, peakBal = initBal, maxDDPct = 0, cumR = 0, peakR = 0, maxDDR = 0;

    let i = 0;
    while (i < n - 2) {
      const dir = sigMap[i];
      if (!dir) { i++; continue; }
      const entryIdx = i + 1, entryPrice = bars[entryIdx].open;
      if (!isFinite(entryPrice) || entryPrice <= 0) { i++; continue; }

      let slPrice = entryPrice - dir * slDist;
      const tpPrice = entryPrice + dir * tpDist;
      let rem = 1.0, realizedR = 0, step1Done = false, beDone = false, p1Done = false, p2Done = false;
      let trailLevel = 0, closed = false, exitIdx = entryIdx;

      const endJ = Math.min(n - 1, entryIdx + maxHoldBars);
      for (let j = entryIdx; j <= endJ; j++) {
        const b = bars[j], o = b.open, h = b.high, l = b.low, c = b.close;

        // 1. Gap de apertura contra SL o a favor de TP (j > entryIdx)
        if (j > entryIdx) {
          if ((dir === 1 && o <= slPrice) || (dir === -1 && o >= slPrice) ||
              (dir === 1 && o >= tpPrice) || (dir === -1 && o <= tpPrice)) {
            realizedR += rem * (((o - entryPrice) * dir) / slDist - costR);
            rem = 0; closed = true; exitIdx = j; break;
          }
        }
        // 2. Worst-case conservador: verificar SL vigente ANTES de avances intravela
        if ((dir === 1 && l <= slPrice) || (dir === -1 && h >= slPrice)) {
          realizedR += rem * (((slPrice - entryPrice) * dir) / slDist - costR);
          rem = 0; closed = true; exitIdx = j; break;
        }
        // 3. Excursion maxima favorable en R
        const favR = (((dir === 1 ? h : l) - entryPrice) * dir) / slDist;

        // 4. Parciales
        if (effMode === 'PARTIALS') {
          if (!p1Done && favR >= cfg.partial1R) {
            const take = Math.min(rem, cfg.partial1Pct);
            realizedR += take * (cfg.partial1R - costR);
            rem = Math.max(0, rem - take); p1Done = true;
            if (cfg.restMode === 'be' || cfg.restMode === 'trailing') {
              const cand = entryPrice + dir * beOff;
              if ((dir === 1 && cand > slPrice) || (dir === -1 && cand < slPrice)) slPrice = cand;
              beDone = true;
            }
          }
          if (p1Done && !p2Done && cfg.partial2Pct > 0 && rem > 0.05 && favR >= cfg.partial2R) {
            const take2 = Math.min(rem * 0.9, cfg.partial2Pct);
            realizedR += take2 * (cfg.partial2R - costR);
            rem = Math.max(0, rem - take2); p2Done = true;
          }
        }
        // 5. TP final
        if ((dir === 1 && h >= tpPrice) || (dir === -1 && l <= tpPrice)) {
          realizedR += rem * (cfg.rr - costR);
          rem = 0; closed = true; exitIdx = j; break;
        }
        // 6. Gestion dinamica para velas siguientes
        if (effMode === 'STEPPED') {
          if (!step1Done && favR >= cfg.step1TriggerR) {
            const cand = entryPrice - dir * (cfg.step1SlRatio * slDist);
            if ((dir === 1 && cand > slPrice) || (dir === -1 && cand < slPrice)) slPrice = cand;
            step1Done = true;
          }
          if (!beDone && favR >= cfg.beTriggerR) {
            const cand = entryPrice + dir * beOff;
            if ((dir === 1 && cand > slPrice) || (dir === -1 && cand < slPrice)) slPrice = cand;
            beDone = true;
          }
        } else if (effMode === 'BREAKEVEN') {
          if (!beDone && favR >= cfg.beTriggerR) {
            const cand = entryPrice + dir * beOff;
            if ((dir === 1 && cand > slPrice) || (dir === -1 && cand < slPrice)) slPrice = cand;
            beDone = true;
          }
        } else if (effMode === 'TRAILING' || (effMode === 'PARTIALS' && p1Done && cfg.restMode === 'trailing')) {
          const startR = effMode === 'PARTIALS' ? Math.max(cfg.partial1R, cfg.trailStartR) : cfg.trailStartR;
          if (favR >= startR) {
            const anchor = startR + Math.floor((favR - startR) / cfg.trailStepR) * cfg.trailStepR;
            if (anchor > trailLevel) {
              trailLevel = anchor;
              const lockedR = anchor - cfg.trailDistR;
              const cand = entryPrice + dir * Math.max(beOff, lockedR > 0 ? lockedR * slDist : 0);
              if ((dir === 1 && cand > slPrice) || (dir === -1 && cand < slPrice)) slPrice = cand;
            }
          }
        }
        if (j === endJ && rem > 0) {
          realizedR += rem * (((c - entryPrice) * dir) / slDist - costR);
          rem = 0; closed = true; exitIdx = j; break;
        }
      }

      if (closed) {
        tradesR.push(realizedR);
        cumR += realizedR;
        if (cumR > peakR) peakR = cumR;
        if (peakR - cumR > maxDDR) maxDDR = peakR - cumR;
        const riskPct = getRiskPct(cfg.riskMode, cfg.fixedLots, cfg.slPips, balance);
        balance = Math.max(10, balance * (1 + (realizedR * riskPct) / 100));
        if (balance > peakBal) peakBal = balance;
        const dd = peakBal > 0 ? ((peakBal - balance) / peakBal) * 100 : 0;
        if (dd > maxDDPct) maxDDPct = dd;
        balSeries.push(balance);
        i = exitIdx + 1;
      } else { i = entryIdx + 1; }
    }
    return summarizeSimulation(tradesR, balSeries, initBal, maxDDPct, maxDDR, cfg, spec);
  }

  function computeSplitStats(arr) {
    const m = arr.length;
    if (!m) return { trades: 0, wins: 0, netR: 0, pf: 0, winRate: 0, avgR: 0 };
    let grossWin = 0, grossLoss = 0, wins = 0, netR = 0;
    for (let i = 0; i < m; i++) {
      const r = arr[i]; netR += r;
      if (r > 0.02) { wins++; grossWin += r; }
      else if (r < -0.02) { grossLoss += -r; }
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
    if (total >= 5) {
      const pfTerm = clamp(all.pf - 1.0, -1.5, 4.0) * 18;
      const expTerm = clamp(all.avgR, -1.0, 2.5) * 42;
      const retTerm = Math.sign(netProfitPct) * Math.log1p(Math.abs(netProfitPct)) * 11;
      const recTerm = clamp(recoveryFactor, -3, 12) * 3.2;
      const sqnTerm = clamp(sqn, -3, 6) * 4.5;
      const ddPen = Math.max(0, maxDDPct - 12) * 1.4 + Math.max(0, maxDDR - 8) * 2.0;
      const sampleFactor = total < 15 ? (0.55 + (total / 15) * 0.45) : 1.0;
      let oosBonus = 0;
      if (oosStats.trades >= 4) {
        oosBonus = (oosStats.netR > 0 && oosStats.pf >= 1.05)
          ? Math.min(28, oosStats.avgR * 24 + (Math.min(oosStats.pf, 3.5) - 1) * 8)
          : -Math.min(35, Math.abs(oosStats.netR) * 2.5 + 10);
      }
      score = (pfTerm + expTerm + retTerm + recTerm + sqnTerm + oosBonus - ddPen) * sampleFactor;
    }

    return {
      strategy: cfg.strategy, config: cfg, spec, trades: total, wins: all.wins, losses, breakevens,
      winRate: all.winRate, profitFactor: all.pf, netR: all.netR, avgR: all.avgR,
      netProfitPct: round(netProfitPct, 2), finalBalance: round(finalBal, 2),
      maxDDPct: round(maxDDPct, 2), maxDDR: round(maxDDR, 2),
      recoveryFactor: round(recoveryFactor, 2), sqn: round(sqn, 2), maxLossStreak,
      suggestedLots: suggestLots(cfg.riskMode, cfg.slPips, initBal, cfg.fixedLots),
      is: isStats, oos: oosStats, score: round(score, 2),
      equityCurve: downsampleCurve(balSeries, 64)
    };
  }

  function describeConfig(cfg) {
    if (!cfg) return '';
    const base = `SL ${cfg.slPips}p · TP ${cfg.tpPips}p (1:${cfg.rr})`;
    if (cfg.strategy === 'UNIFIED') {
      const m = cfg.subMode === 'be' ? `BE+${cfg.beOffsetPips}p@${cfg.beTriggerR}R` : (cfg.subMode === 'trailing' ? `Trail ${cfg.trailStepR}R` : 'Puro');
      return `${base} · ${m} · Riesgo ${cfg.riskMode}`;
    }
    if (cfg.strategy === 'STATIC') return `${base} · SL Fijo Todo o Nada`;
    if (cfg.strategy === 'STEPPED') return `${base} · Step -${cfg.step1SlRatio}R@${cfg.step1TriggerR}R → BE+${cfg.beOffsetPips}p@${cfg.beTriggerR}R`;
    if (cfg.strategy === 'BREAKEVEN') return `${base} · BE+${cfg.beOffsetPips}p @ +${cfg.beTriggerR}R`;
    if (cfg.strategy === 'TRAILING') return `${base} · Inicio ${cfg.trailStartR}R · Paso ${cfg.trailStepR}R · Dist ${cfg.trailDistR}R`;
    if (cfg.strategy === 'PARTIALS') {
      const p2 = cfg.partial2Pct > 0 ? ` + ${Math.round(cfg.partial2Pct * 100)}%@${cfg.partial2R}R` : '';
      return `${base} · ${Math.round(cfg.partial1Pct * 100)}%@${cfg.partial1R}R${p2} · Resto ${cfg.restMode.toUpperCase()}`;
    }
    return base;
  }

  root.SV5M3BotSim = {
    __loaded: true, version: VERSION, STRATEGIES, RISK_MODES,
    detectInstrumentSpec, normalizeSignals, buildSignalIndexMap,
    sanitizeConfig, simulate, suggestLots, getRiskPct, describeConfig
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-sim.js