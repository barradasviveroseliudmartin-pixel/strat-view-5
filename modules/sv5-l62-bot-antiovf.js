/* ============================================================================
 * StratView-5 — L6-2B: Escudo & Cura Anti-Overfitting (vL6-2B.1)
 * Paridad 1:1 M4: Meseta +-20%, Walk-Forward Anual, Spread x1.5/x2, MC 500x,
 * Semaforo 0-100 y Cura Automatica al Centro de Meseta.
 * ============================================================================ */
(function (root) {
  'use strict';
  if (root.SV5M3BotAntiOvf?.__loaded) return;

  const VER = 'vL6-2B.1', MID = 'sv5-l62b-modal', SID = 'sv5-l62b-css', BID = 'sv5-l62-act-antiovf';
  const CAP = 10000, CD = 6, GD = [-0.2, -0.1, 0, 0.1, 0.2], RD = [-0.15, -0.05, 0.05, 0.15];
  const S = { ctx: null, fb: null, baseRep: null, curedRep: null, curedCfg: null, busy: false, obs: null, pObs: null };

  const lex = (fn) => { try { return fn(); } catch (_) {} };
  const clp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const sgn = (v) => (v >= 0 ? '+' : '') + r1(v) + '%';
  const $id = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);

  // ---- 1. Datos y Simulador 1:1 Modulo 4 ----
  function getM4Bars() {
    const o = lex(() => originalFullCandles), r = lex(() => rawMT5Candles), a = lex(() => allCandles), al = a?.length || 0;
    if (o?.length > al && (!r?.length || o.length >= r.length)) return o;
    return r?.length > al ? r : (a?.length ? a : (r?.length ? r : (o || [])));
  }

  function calcEMA200(c) {
    const ext = lex(() => root.SV5M3BotSim.calcEMA200(c));
    if (ext?.length === c.length) return ext;
    const n = c.length, out = new Float64Array(n); if (!n) return out;
    let e = out[0] = c[0]; const k = 2 / 201;
    for (let i = 1; i < n; i++) out[i] = e = c[i] * k + e * (1 - k);
    return out;
  }

  function barYear(b) {
    const t = b && (b.time ?? b.t ?? b.timestamp);
    if (typeof t === 'number' && Number.isFinite(t)) { const y = new Date(t > 1e11 ? t : t * 1000).getUTCFullYear(); return y >= 1990 && y <= 2100 ? y : 0; }
    const m = typeof t === 'string' && t.match(/(19|20)\d{2}/);
    return m ? Number(m[0]) : 0;
  }

  function buildFastBars(bars, sigs, sym) {
    const n = bars.length, open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n), close = new Float64Array(n), years = new Int16Array(n);
    for (let i = 0; i < n; i++) { const b = bars[i]; open[i] = +b.open; high[i] = +b.high; low[i] = +b.low; close[i] = +b.close; years[i] = barYear(b); }
    const ema200 = calcEMA200(close), refPrice = n ? (close[n - 1] || close[n >> 1] || 1) : 1;
    const spec = lex(() => root.SV5M3BotSim.detectInstrumentSpec(sym || 'EURUSD', bars));
    const pipUnit = spec?.pipSize > 0 ? spec.pipSize : (spec?.pipUnit > 0 ? spec.pipUnit : (refPrice < 5 ? 0.0001 : refPrice < 500 ? 0.01 : 1.0));
    const baseSpreadPips = (typeof root.SV5_SIM_SPREAD_PIPS === 'number' && root.SV5_SIM_SPREAD_PIPS >= 0)
      ? root.SV5_SIM_SPREAD_PIPS : (spec?.spreadPips > 0 ? spec.spreadPips : (refPrice >= 500 ? 0.35 : 1.2));
    const sigDir = new Int8Array(n); let sigCount = 0;
    const norm = lex(() => root.SV5M3BotSim.normalizeSignals(sigs, n));
    const list = Array.isArray(norm) && norm.length ? norm : (Array.isArray(sigs) ? sigs : []);
    for (const s of list) {
      if (!s) continue;
      const rawI = s.idx ?? s.index ?? s.barIndex ?? s.i;
      const idx = rawI != null && Number.isFinite(Number(rawI)) ? (Number(rawI) | 0) : -1;
      if (idx < 0 || idx >= n) continue;
      let d = typeof s.dir === 'number' ? Math.sign(s.dir) : 0;
      if (!d && typeof s.dir === 'string') { const u = s.dir.toUpperCase(); d = /LONG|BUY|^1$/.test(u) ? 1 : (/SHORT|SELL|^-1$/.test(u) ? -1 : 0); }
      if (d) { if (!sigDir[idx]) sigCount++; sigDir[idx] = d; }
    }
    return { n, open, high, low, close, ema200, years, refPrice, pipUnit, baseSpreadPips, sigDir, sigCount };
  }

  function getRiskPct(rm) {
    const v = Number(lex(() => root.SV5M3BotSim.getRiskPct(rm))); if (v > 0) return v;
    const s = String(rm || 'pct_1.0');
    return s === 'pct' ? 1.5 : (s.startsWith('pct_') ? (parseFloat(s.slice(4)) || 1.0) : 1.0);
  }

  function simM4(fb, cfg, spMult, keep) {
    const { n, open, high, low, close, ema200: ema, sigDir, years, pipUnit: pip } = fb;
    const sp = fb.baseSpreadPips * (spMult || 1) * pip, slD = Math.max(2 * pip, cfg.sl * pip);
    const tpD = cfg.tp > 0 ? cfg.tp * pip : 0, trD = cfg.ts > 0 ? cfg.ts * pip : 0;
    const fx = cfg.riskMode === 'fixed', rf = getRiskPct(cfg.riskMode) / 100;
    const fxU = fx ? ((Math.max(0.01, cfg.lots || 0.1) * (CAP / 100)) / (fb.refPrice || 1)) : 0;
    let eq = CAP, pk = CAP, maxDD = 0, tr = 0, w = 0, gw = 0, gl = 0, totR = 0, lastX = -999;
    const list = keep ? [] : null;
    for (let i = 200; i < n; i++) {
      const s = i - 1, d = sigDir[s];
      if (!d || (i - lastX) < CD || (d > 0 ? close[s] < ema[s] : close[s] > ema[s])) continue;
      const en = d > 0 ? (open[i] + sp) : open[i], tpP = tpD ? (en + d * tpD) : 0;
      let slP = en - d * slD, exP = close[n - 1], exI = n - 1;
      for (let j = i; j < n; j++) {
        if (d > 0) {
          if (low[j] <= slP) { exP = slP; exI = j; break; }
          if (tpD && high[j] >= tpP) { exP = tpP; exI = j; break; }
          if (trD && (high[j] - en) >= trD) slP = Math.max(slP, en + 2 * pip, high[j] - trD);
        } else {
          const aH = high[j] + sp, aL = low[j] + sp;
          if (aH >= slP) { exP = slP; exI = j; break; }
          if (tpD && aL <= tpP) { exP = tpP; exI = j; break; }
          if (trD && (en - aL) >= trD) slP = Math.min(slP, en - 2 * pip, aL + trD);
        }
      }
      const rM = (d * (exP - en)) / slD, pnl = fx ? (d * (exP - en) * fxU) : (eq * rf * rM);
      eq = Math.max(1, eq + pnl); if (eq > pk) pk = eq; maxDD = Math.max(maxDD, ((pk - eq) / pk) * 100);
      tr++; totR += rM; if (pnl > 0) { w++; gw += pnl; } else gl -= pnl;
      if (keep) list.push({ entryIdx: i, exitIdx: exI, year: years[i], rMult: rM, pnl });
      lastX = exI; i = exI;
    }
    const pf = gl > 1e-9 ? Math.min(9.99, gw / gl) : (gw > 0 ? 9.99 : 0);
    return { trades: tr, wins: w, wr: tr ? (w / tr) * 100 : 0, pf, netPct: ((eq - CAP) / CAP) * 100, netUsd: eq - CAP, maxDD, totalR: totR, avgR: tr ? totR / tr : 0, tradeList: list };
  }

  // ---- 2. Walk-Forward Anual, Monte Carlo 500x, Meseta +-20% ----
  function walkForward(list, fb, cfg) {
    const rf = getRiskPct(cfg.riskMode) / 100, byY = {};
    for (const t of list) if (t.year >= 2000) (byY[t.year] || (byY[t.year] = [])).push(t);
    const yK = Object.keys(byY).sort();
    const bks = yK.length >= 2 ? yK.map((y) => ({ label: y, list: byY[y] })) : [0, 1, 2, 3].map((k) => ({ label: 'B' + (k + 1), list: [] }));
    if (yK.length < 2) { const st = Math.max(1, fb.n >> 2); for (const t of list) bks[Math.min(3, Math.floor(t.entryIdx / st))].list.push(t); }
    const rows = bks.map((bk) => {
      let eq = CAP, pk = CAP, dd = 0, gw = 0, gl = 0, w = 0;
      for (const t of bk.list) {
        const pnl = cfg.riskMode === 'fixed' ? t.pnl : (eq * rf * t.rMult);
        eq = Math.max(1, eq + pnl); if (eq > pk) pk = eq; dd = Math.max(dd, ((pk - eq) / pk) * 100);
        if (pnl > 0) { w++; gw += pnl; } else gl -= pnl;
      }
      const tr = bk.list.length;
      return { label: bk.label, trades: tr, wr: tr ? (w / tr) * 100 : 0, pf: gl > 1e-9 ? Math.min(9.99, gw / gl) : (gw > 0 ? 9.99 : 0), netPct: ((eq - CAP) / CAP) * 100, maxDD: dd };
    });
    const act = rows.filter((r) => r.trades > 0), posBlocks = act.filter((r) => r.netPct > 0 && r.pf > 1).length, mid = Math.max(1, act.length >> 1);
    const isA = act.slice(0, mid).reduce((a, r) => a + r.netPct, 0) / mid, oos = act.slice(mid);
    const oosA = oos.length ? oos.reduce((a, r) => a + r.netPct, 0) / oos.length : 0;
    return { rows, activeCount: act.length, posBlocks, wfe: isA > 0.5 ? clp((oosA / isA) * 100, 0, 150) : (oosA > 0 ? 80 : 0) };
  }

  function monteCarlo(list, cfg, runs) {
    const N = runs || 500, m = list.length;
    if (m < 5) return { runs: N, medianNet: 0, p5Net: -100, p95DD: 100, ruinProb: 100 };
    const fx = cfg.riskMode === 'fixed', rf = getRiskPct(cfg.riskMode) / 100;
    const vals = Float64Array.from(list, (t) => (fx ? t.pnl : t.rMult)), idx = Int32Array.from({ length: m }, (_, i) => i);
    const nets = new Float64Array(N), dds = new Float64Array(N), keep = Math.max(1, Math.round(m * 0.9));
    let sd = (0x5f3759df ^ (m * 2654435761)) | 0, bad = 0;
    const rnd = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let r = 0; r < N; r++) {
      for (let i = m - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, tp = idx[i]; idx[i] = idx[j]; idx[j] = tp; }
      let eq = CAP, pk = CAP, dd = 0;
      for (let i = 0; i < keep; i++) { const v = vals[idx[i]]; eq = Math.max(1, eq + (fx ? v : eq * rf * v)); if (eq > pk) pk = eq; dd = Math.max(dd, ((pk - eq) / pk) * 100); }
      const net = ((eq - CAP) / CAP) * 100; nets[r] = net; dds[r] = dd; if (net < 0 || dd > 25) bad++;
    }
    nets.sort(); dds.sort();
    return { runs: N, medianNet: nets[N >> 1], p5Net: nets[Math.floor(N * 0.05)], p95DD: dds[Math.min(N - 1, Math.floor(N * 0.95))], ruinProb: (bad / N) * 100 };
  }

  const pCfg = (c, dSL, dS, pTr) => ({ sl: Math.max(3, c.sl * (1 + dSL)), tp: pTr ? 0 : Math.max(4, c.tp * (1 + dS)), ts: pTr ? Math.max(3, c.ts * (1 + dS)) : (c.ts > 0 ? Math.max(3, c.ts * (1 + (dSL + dS) * 0.5)) : 0), riskMode: c.riskMode, lots: c.lots });

  function runAudit(fb, cfg, nParams) {
    const pureTrail = cfg.tp <= 0 && cfg.ts > 0, base = simM4(fb, cfg, 1, true);
    let prof = 0, sumPF = 0, cnt = 0, minPF = 9.99;
    const acc = (m) => { cnt++; sumPF += m.pf; minPF = Math.min(minPF, m.pf); if (m.pf > 1 && m.netPct > 0) prof++; };
    const grid = GD.map((dSL) => GD.map((dS) => {
      const ctr = !dSL && !dS, m = ctr ? base : simM4(fb, pCfg(cfg, dSL, dS, pureTrail), 1, false);
      if (!ctr) acc(m);
      return { pf: m.pf, netPct: m.netPct, trades: m.trades, maxDD: m.maxDD, isCenter: ctr };
    }));
    for (const d of RD) acc(simM4(fb, pCfg(cfg, d, d, pureTrail), 1, false));
    const avgPF = cnt ? sumPF / cnt : 0, profPct = cnt ? (prof / cnt) * 100 : 0;
    const dropPct = base.pf > 0.01 ? clp(((base.pf - avgPF) / base.pf) * 100, 0, 100) : 100;
    const wf = walkForward(base.tradeList, fb, cfg), sp15 = simM4(fb, cfg, 1.5, false), sp20 = simM4(fb, cfg, 2, false);
    const mc = monteCarlo(base.tradeList, cfg, 500), effParams = Math.max(2, nParams || (cfg.ts > 0 ? 3 : 2)), trPerParam = base.trades / effParams;
    const sPl = clp(profPct * 0.55 + clp((avgPF - 0.9) * 55, 0, 30) + clp((1 - dropPct / 45) * 15, 0, 15), 0, 100);
    const sWF = clp((wf.activeCount ? wf.posBlocks / wf.activeCount : 0) * 60 + clp(wf.wfe, 0, 100) * 0.4, 0, 100);
    const sCo = clp((sp15.pf > 1 ? clp((sp15.pf - 0.95) * 90, 0, 60) : 0) + (sp20.pf > 1 ? clp((sp20.pf - 0.95) * 80, 0, 40) : 0), 0, 100);
    const sMC = clp(clp(100 - mc.ruinProb * 1.4, 0, 50) + clp((30 - mc.p95DD) * 1.2, 0, 25) + clp((trPerParam / 30) * 25, 0, 25), 0, 100);
    let score = Math.round(sPl * 0.35 + sWF * 0.25 + sCo * 0.2 + sMC * 0.2);
    if (base.trades < 15 || base.pf <= 1 || base.netPct <= 0) score = Math.min(score, 32);
    const verdict = score >= 72 ? { level: 'green', icon: '🟢', label: 'ROBUSTO (MESETA)', color: '#10b981' }
      : score >= 48 ? { level: 'amber', icon: '🟡', label: 'SENSIBLE (CURAR)', color: '#f59e0b' }
      : { level: 'red', icon: '🔴', label: 'AGUJA SOBREOPTIMIZADA', color: '#ef4444' };
    return { cfg: { ...cfg }, pureTrail, base, grid, profPct, avgPF, minPF, dropPct, wf, sp15, sp20, mc, effParams, trPerParam,
      sub: { plateau: Math.round(sPl), wf: Math.round(sWF), cost: Math.round(sCo), mc: Math.round(sMC) }, score, verdict };
  }

  // ---- 3. Cura Automatica (Centro de Meseta) ----
  function cureBot(fb, baseCfg, nParams, baseRep) {
    const pTr = baseCfg.tp <= 0 && baseCfg.ts > 0, M = [0.75, 0.85, 0.92, 1, 1.08, 1.15, 1.25];
    const trL = pTr ? [1] : (baseCfg.ts > 0 ? [0, 0.85, 1, 1.15] : [0]);
    const minTr = Math.max(12, Math.floor((baseRep.base.trades || 20) * 0.6)), cache = {}, top = [];
    const ev = (sl, tp, ts, sp) => cache[`${sl}|${tp}|${ts}|${sp}`] || (cache[`${sl}|${tp}|${ts}|${sp}`] = simM4(fb, { sl, tp, ts, riskMode: baseCfg.riskMode, lots: baseCfg.lots }, sp, false));
    for (const tm of trL) {
      const mat = M.map((ms) => M.map((mc) => {
        const sl = r1(Math.max(4, baseCfg.sl * ms)), tp = pTr ? 0 : r1(Math.max(6, baseCfg.tp * mc));
        const ts = pTr ? r1(Math.max(4, baseCfg.ts * mc)) : (tm ? r1(Math.max(4, baseCfg.ts * tm)) : 0);
        return { sl, tp, ts, res: ev(sl, tp, ts, 1) };
      }));
      for (let r = 1; r < M.length - 1; r++) for (let c = 1; c < M.length - 1; c++) {
        const ct = mat[r][c]; if (ct.res.trades < minTr || ct.res.pf <= 1.02 || ct.res.netPct <= 0) continue;
        let sum = 0, pr = 0, mn = 9.99;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const nr = mat[r + dr][c + dc].res; sum += nr.pf; mn = Math.min(mn, nr.pf); if (nr.pf > 1 && nr.netPct > 0) pr++; }
        const avg = sum / 9, sp15 = ev(ct.sl, ct.tp, ct.ts, 1.5); if (sp15.pf <= 1) continue;
        top.push({ sl: ct.sl, tp: ct.tp, ts: ct.ts, obj: (pr / 9) * 45 + Math.min(2.5, avg) * 20 + Math.min(2.2, mn) * 15 + Math.min(2, sp15.pf) * 15 - ct.res.maxDD * 0.45 - Math.max(0, ct.res.pf - avg) * 25 });
      }
    }
    top.sort((a, b) => b.obj - a.obj);
    if (!top.length) return { cfg: { ...baseCfg }, report: baseRep, improved: false };
    const rank = (rep) => rep.score * 100 + rep.avgPF * 12 + (rep.wf.activeCount ? (rep.wf.posBlocks / rep.wf.activeCount) * 80 : 0) + (rep.sp15.pf > 1.05 ? 40 : 0) - rep.base.maxDD * 0.5;
    let bestRep = baseRep, bestCfg = { ...baseCfg }, bestK = rank(baseRep);
    for (const it of top.slice(0, 6)) {
      const cand = { sl: it.sl, tp: it.tp, ts: it.ts, riskMode: baseCfg.riskMode, lots: baseCfg.lots };
      const rep = runAudit(fb, cand, nParams), k = rank(rep);
      if (k > bestK) { bestK = k; bestRep = rep; bestCfg = cand; }
    }
    return { cfg: bestCfg, report: bestRep, improved: bestCfg.sl !== baseCfg.sl || bestCfg.tp !== baseCfg.tp || bestCfg.ts !== baseCfg.ts };
  }

  // ---- 4. Contexto L6-2 / M3 + Aplicacion Paridad 1:1 M4 ----
  function extractParams(obj, bars) {
    if (!obj || typeof obj !== 'object') return null;
    const p = lex(() => root.SV5M3BotCodegen.computeM3Params(obj, bars));
    if (p && num(p.sl, 0) > 0 && (num(p.tp, 0) > 0 || num(p.ts, 0) > 0)) return { sl: r1(num(p.sl, 30)), tp: r1(num(p.tp, 0)), ts: r1(num(p.ts, 0)), riskMode: p.riskMode || 'pct_1.0', lots: num(p.lots, 0.1) };
    for (const o of [obj, obj.m3Params, obj.config, obj.cfg, obj.params, obj.variant, obj.variant?.config]) {
      if (!o) continue;
      const sl = num(o.slPips ?? o.sl ?? o.stopLoss, 0), tp = num(o.tpPips ?? o.tp ?? o.takeProfit, 0), ts = num(o.trailPips ?? o.ts ?? o.trail ?? 0, 0);
      if (sl > 0 && (tp > 0 || ts > 0)) return { sl: r1(sl), tp: r1(tp), ts: r1(ts), riskMode: o.riskMode || 'pct_1.0', lots: num(o.lots, 0.1) };
    }
    return null;
  }

  function resolveContext() {
    const core = root.SV5M3BotCreatorCore, sess = core?.getActiveSession?.() || null;
    const win = sess?.selectedVariant || sess?.selected || sess?.supreme || sess?.winner || sess?.best || lex(() => core.getLastWinner()) || lex(() => JSON.parse(localStorage.getItem('sv5_l62_bot_winner_v1') || 'null'));
    let src = sess?.source || null, bars = (sess?.bars?.length >= 205 ? sess.bars : (src?.bars?.length >= 205 ? src.bars : getM4Bars())) || [];
    let signals = sess?.signals?.length ? sess.signals : (src?.signals?.length ? src.signals : null);
    if ((!signals || bars.length < 205) && core?.resolveSource) {
      const r = lex(() => core.resolveSource());
      if (r) { src = src || r; if (bars.length < 205 && r.bars?.length) bars = r.bars; if (!signals && r.signals?.length) signals = r.signals; }
    }
    if (!signals && bars.length && root.SV5M3IndConfigSandbox?.runSandboxCode) {
      const l61 = lex(() => JSON.parse(localStorage.getItem('sv5_l61_ind_winner_v1') || 'null'));
      const code = src?.code || win?.sourceCode || win?.code || l61?.code || l61?.bestCode || $id('stratscript-editor')?.value || '';
      if (code) { const out = lex(() => root.SV5M3IndConfigSandbox.runSandboxCode(code, bars, null, src?.mode)); signals = Array.isArray(out) ? out : (out?.signals || []); }
    }
    const g = (id, d) => num($id(id)?.value, d);
    const cfg = extractParams(win, bars) || { sl: r1(g('inp-sl', 30)), tp: r1(g('inp-tp', 60)), ts: r1(g('inp-ts', 0)), riskMode: $id('inp-risk-mode')?.value || 'pct_1.0', lots: g('inp-lots', 0.1) };
    const symEl = $id('symbolSelect'), rawSym = symEl?.value || '';
    const symLabel = (src?.symbol && !String(src.symbol).startsWith('mt5_id_')) ? src.symbol
      : (rawSym.startsWith('mt5_id_') ? (symEl?.selectedOptions?.[0]?.textContent?.trim() || rawSym) : (rawSym || 'MT5'));
    return { bars, signals: signals || [], cfg, title: win?.title || win?.name || win?.agentName || src?.title || 'Bot M3',
      symbol: symLabel, tf: $id('timeframeSelect')?.value || $id('win1-tf')?.value || src?.tf || 'M15', nParams: cfg.ts > 0 ? 3 : 2 };
  }

  function setInput(id, v) { const el = $id(id); if (!el) return; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }

  function applyCured(mode) {
    const cfg = S.curedCfg || S.baseRep?.cfg, rep = S.curedRep || S.baseRep;
    if (!cfg || !rep) return false;
    const ed = $id('stratscript-editor'), isInd = lex(() => isSV5IndicatorCode);
    if (ed && (!ed.value.trim() || (typeof isInd === 'function' && isInd(ed.value)))) $id('sv5-l62-act-apply')?.click();
    setInput('inp-sl', r1(cfg.sl)); setInput('inp-tp', r1(cfg.tp)); setInput('inp-ts', r1(cfg.ts));
    if (cfg.riskMode) setInput('inp-risk-mode', cfg.riskMode);
    if (cfg.lots) setInput('inp-lots', cfg.lots);
    if (ed?.value.trim()) {
      ed.value = `// [SV5 L6-2B Curado] SL=${r1(cfg.sl)}p TP=${r1(cfg.tp)}p Trail=${r1(cfg.ts)}p | Score=${rep.score}/100 | WFE=${Math.round(rep.wf.wfe)}%\n` + ed.value.replace(/^\/\/ \[SV5 L6-2B Curado[^\n]*\n?/m, '');
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const st = $id('sv5-l62b-status');
    if (mode === 'backtest') { const run = lex(() => compileAndRunStrategy); closeModal(); if (typeof run === 'function') run(); return true; }
    if (mode === 'vault' && root.SV5BotVault?.saveCurrentBot) { root.SV5BotVault.saveCurrentBot(); if (st) st.textContent = `💾 Guardado en Mis Bots (SL ${cfg.sl}p / TP ${cfg.tp}p / Trail ${cfg.ts}p).`; return true; }
    if (st) st.textContent = `✅ Aplicado al Editor M3 (SL ${cfg.sl}p / TP ${cfg.tp}p / Trail ${cfg.ts}p).`;
    return true;
  }

  // ---- 5. Modal Pro + Montaje en #sv5-l62-sup ----
  function injectCSS() {
    if ($id(SID)) return;
    const s = document.createElement('style'); s.id = SID;
    s.textContent = `#${BID}{background:linear-gradient(135deg,#0f766e,#047857);color:#ecfdf5;border:1px solid #34d399;border-radius:6px;padding:5px 10px;font:700 11px Inter,sans-serif;cursor:pointer}#${BID}:hover{filter:brightness(1.14)}#${MID}{position:fixed;inset:0;z-index:99992;background:rgba(2,6,23,.82);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;font:12px Inter,sans-serif;color:#e2e8f0}.b2-box{width:min(940px,96vw);max-height:92vh;overflow:auto;background:#0b1220;border:1px solid #1e293b;border-radius:12px;padding:14px 16px}.b2-f{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}.b2-hdr{border-bottom:1px solid #1e293b;padding-bottom:8px;margin-bottom:10px}.b2-ban{background:#111a2e;border:1px solid #334155;border-radius:9px;padding:10px 12px;margin-bottom:10px}.b2-g{display:grid;grid-template-columns:1.05fr 1fr;gap:10px}@media(max-width:760px){.b2-g{grid-template-columns:1fr}}.b2-c{background:#111a2e;border:1px solid #1e293b;border-radius:8px;padding:9px 11px}.b2-t{font:700 11px Inter,sans-serif;text-transform:uppercase;color:#94a3b8;margin-bottom:6px;display:flex;justify-content:space-between}.b2-hm{display:grid;grid-template-columns:44px repeat(5,1fr);gap:3px;font-size:10px;text-align:center}.b2-cl{padding:4px 2px;border-radius:4px;font-weight:700}.b2-ctr{outline:2px solid #facc15;outline-offset:-1px}.b2-tb{width:100%;border-collapse:collapse;font-size:11px}.b2-tb th,.b2-tb td{padding:4px 5px;border-bottom:1px solid #1e293b;text-align:right}.b2-tb th:first-child,.b2-tb td:first-child{text-align:left}.b2-b{border:1px solid #334155;background:#1e293b;color:#f8fafc;border-radius:7px;padding:6px 10px;font:700 11.5px Inter,sans-serif;cursor:pointer}.b2-ok{background:linear-gradient(135deg,#059669,#0d9488);border-color:#34d399}.b2-bt{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:#60a5fa}.b2-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.b2-k{background:#0b1220;padding:7px;border-radius:6px}.b2-k b{font-size:14px}.b2-cmp{margin-top:10px;background:#0d1729;border:1px solid #047857;border-radius:9px;padding:10px}.b2-acts{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;padding-top:6px;border-top:1px solid #1e293b}.b2-m{font-size:11px;color:#94a3b8}.b2-p{color:#34d399}.b2-w{color:#fbbf24}.b2-n{color:#f87171}`;
    document.head.appendChild(s);
  }

  const cBg = (pf, n) => (pf >= 1.45 && n > 0 ? 'rgba(16,185,129,.42)' : pf >= 1.15 && n > 0 ? 'rgba(20,184,166,.32)' : pf >= 1 && n > 0 ? 'rgba(245,158,11,.28)' : 'rgba(239,68,68,.30)');
  const cls = (ok, w) => (ok ? 'b2-p' : w ? 'b2-w' : 'b2-n');
  const kpi = (lb, val, cl) => `<div class="b2-k">${lb}<br><b class="${cl}">${val}</b></div>`;

  function renderBody(rep, cured) {
    const v = rep.verdict, b = rep.base, c = rep.cfg, sL = rep.pureTrail ? 'TR' : 'TP';
    const hm = '<div></div>' + GD.map((d) => `<div class="b2-m">${sL} ${d >= 0 ? '+' : ''}${Math.round(d * 100)}%</div>`).join('') +
      rep.grid.map((row, ri) => `<div class="b2-m">SL ${GD[ri] >= 0 ? '+' : ''}${Math.round(GD[ri] * 100)}%</div>` +
        row.map((cl) => `<div class="b2-cl ${cl.isCenter ? 'b2-ctr' : ''}" style="background:${cBg(cl.pf, cl.netPct)}" title="PF ${r2(cl.pf)} | Neto ${sgn(cl.netPct)} | ${cl.trades}t | DD ${r1(cl.maxDD)}%">${r2(cl.pf)}<div style="font-size:9px">${sgn(cl.netPct)}</div></div>`).join('')).join('');
    const wfR = rep.wf.rows.map((r) => `<tr><td><b>${esc(r.label)}</b></td><td>${r.trades}</td><td>${r1(r.wr)}%</td><td class="${cls(r.pf >= 1.1, r.pf >= 1)}">${r2(r.pf)}</td><td class="${cls(r.netPct >= 0, 0)}">${sgn(r.netPct)}</td><td>${r1(r.maxDD)}%</td></tr>`).join('');
    const spR = [['Base ×1.0', b], ['Estrés ×1.5', rep.sp15], ['Extremo ×2.0', rep.sp20]].map(([lb, m]) => `<tr><td>${lb}</td><td>${m.trades}</td><td class="${cls(m.pf > 1.05, m.pf >= 1)}"><b>${r2(m.pf)}</b></td><td>${sgn(m.netPct)}</td><td>${r1(m.maxDD)}%</td></tr>`).join('');
    const cmp = cured?.report ? (() => {
      const cr = cured.report, cc = cured.cfg, ds = cr.score - rep.score;
      return `<div class="b2-2 b2-cmp"><div><div class="b2-m"><b>ANTES</b></div><b>SL ${c.sl}p · TP ${c.tp}p · Trail ${c.ts}p</b><div class="b2-m">Score <b>${rep.score}</b> · PF <b>${r2(b.pf)}</b> · Neto <b>${sgn(b.netPct)}</b> · DD <b>${r1(b.maxDD)}%</b> · Sp1.5 <b>${r2(rep.sp15.pf)}</b></div></div><div><div class="b2-p b2-m"><b>🩺 CURADO CENTRO DE MESETA (${ds >= 0 ? '+' : ''}${ds} pts)</b></div><b class="b2-p">SL ${cc.sl}p · TP ${cc.tp}p · Trail ${cc.ts}p</b><div class="b2-m">Score <b>${cr.score}</b> ${cr.verdict.icon} · PF <b>${r2(cr.base.pf)}</b> · Neto <b>${sgn(cr.base.netPct)}</b> · DD <b>${r1(cr.base.maxDD)}%</b> · Sp1.5 <b>${r2(cr.sp15.pf)}</b></div></div><div class="b2-acts"><button class="b2-b b2-ok" data-act="apply">✅ Aplicar Curado</button><button class="b2-b b2-bt" data-act="backtest">🚀 Curado → Backtest M4</button><button class="b2-b" data-act="vault">💾 Guardar en Mis Bots</button></div></div>`;
    })() : '';
    return `<div class="b2-f b2-ban" style="border-color:${v.color}"><div><div style="font-size:15px;font-weight:800;color:${v.color}">${v.icon} ${v.label} — Score ${rep.score}/100</div><div class="b2-m" style="color:#cbd5e1">SL <b>${c.sl}p</b> · TP <b>${c.tp}p</b> · Trail <b>${c.ts}p</b> · ${esc(c.riskMode)} · <b>${b.trades}</b>t (WR ${r1(b.wr)}% · PF ${r2(b.pf)} · ${sgn(b.netPct)} · DD ${r1(b.maxDD)}%) · Tr/Param: <b class="${cls(rep.trPerParam >= 25, rep.trPerParam >= 15)}">${r1(rep.trPerParam)}</b></div></div><button class="b2-b b2-ok" data-act="cure">🩺 Curar Bot (Centro de Meseta)</button></div>
      <div class="b2-g">
        <div class="b2-c"><div class="b2-t"><span>1. Meseta vs Aguja (±20% SL/${sL})</span><span>${rep.sub.plateau}/100</span></div><div class="b2-hm">${hm}</div><div class="b2-m" style="margin-top:6px">Vecinos rentables: <b>${r1(rep.profPct)}%</b> · PF medio: <b>${r2(rep.avgPF)}</b> · Caída: <b class="${cls(rep.dropPct <= 18, rep.dropPct <= 30)}">${r1(rep.dropPct)}%</b></div></div>
        <div class="b2-c"><div class="b2-t"><span>2. Walk-Forward Multi-Año</span><span>WFE ${Math.round(rep.wf.wfe)}% · ${rep.wf.posBlocks}/${rep.wf.activeCount} pos</span></div><table class="b2-tb"><thead><tr><th>Periodo</th><th>Tr</th><th>WR</th><th>PF</th><th>Neto</th><th>DD</th></tr></thead><tbody>${wfR}</tbody></table></div>
        <div class="b2-c"><div class="b2-t"><span>3. Estrés de Costos (Spread M4)</span><span>${rep.sub.cost}/100</span></div><table class="b2-tb"><thead><tr><th>Escenario</th><th>Tr</th><th>PF</th><th>Neto</th><th>MaxDD</th></tr></thead><tbody>${spR}</tbody></table></div>
        <div class="b2-c"><div class="b2-t"><span>4. Monte Carlo 500× (Perm + 10% Omit.)</span><span>${rep.sub.mc}/100</span></div><div class="b2-2">${kpi('Mediana Neto', sgn(rep.mc.medianNet), cls(rep.mc.medianNet >= 0, 0))}${kpi('Peor 5% (p5)', sgn(rep.mc.p5Net), cls(rep.mc.p5Net >= 0, rep.mc.p5Net > -10))}${kpi('MaxDD p95', r1(rep.mc.p95DD) + '%', cls(rep.mc.p95DD <= 18, rep.mc.p95DD <= 25))}${kpi('Prob. Pérd/DD>25%', r1(rep.mc.ruinProb) + '%', cls(rep.mc.ruinProb <= 10, rep.mc.ruinProb <= 25))}</div></div>
      </div>${cmp}<div id="sv5-l62b-status" class="b2-m" style="margin-top:8px"></div>`;
  }

  function closeModal() { $id(MID)?.remove(); }

  function handleCure() {
    if (S.busy || !S.fb || !S.baseRep) return;
    S.busy = true; const st = $id('sv5-l62b-status'); if (st) st.textContent = '🩺 Buscando Centro de Meseta estable...';
    setTimeout(() => {
      try {
        const res = cureBot(S.fb, S.baseRep.cfg, S.ctx.nParams, S.baseRep);
        S.curedRep = res.report; S.curedCfg = res.cfg;
        const body = $id('sv5-l62b-body'); if (body) body.innerHTML = renderBody(S.baseRep, res);
        const st2 = $id('sv5-l62b-status'); if (st2) st2.textContent = res.improved ? '✅ Centro de Meseta hallado. Aplica o envía directo a Backtest M4.' : 'ℹ️ El Bot original ya está en el punto óptimo de su meseta.';
      } finally { S.busy = false; }
    }, 20);
  }

  function openModal() {
    injectCSS(); closeModal();
    const ctx = resolveContext(); S.ctx = ctx; S.curedRep = null; S.curedCfg = null;
    const ov = document.createElement('div'); ov.id = MID;
    ov.innerHTML = `<div class="b2-box"><div class="b2-f b2-hdr"><div><div style="font-size:15px;font-weight:800">🛡️ Escudo &amp; Cura Anti-Overfitting <span class="b2-p b2-m">${VER}</span></div><div class="b2-m">${esc(ctx.title)} · ${esc(ctx.symbol)} ${esc(ctx.tf)} · ${ctx.bars.length.toLocaleString()} velas M4 · ${ctx.signals.length} señales</div></div><button class="b2-b" data-act="close">✕ Cerrar</button></div><div id="sv5-l62b-body" class="b2-m" style="padding:18px;text-align:center">⏳ Auditando en paridad 1:1 Módulo 4...</div></div>`;
    ov.addEventListener('click', (e) => {
      if (e.target === ov) return closeModal();
      const a = e.target.closest('[data-act]')?.getAttribute('data-act');
      if (a === 'close') closeModal(); else if (a === 'cure') handleCure(); else if (a === 'apply' || a === 'backtest' || a === 'vault') applyCured(a);
    });
    document.body.appendChild(ov);
    setTimeout(() => {
      const body = $id('sv5-l62b-body'); if (!body) return;
      if (!ctx.bars.length || !ctx.signals.length) { body.innerHTML = '<div class="b2-w" style="padding:12px">⚠️ Sin velas M4 o señales activas. Ejecuta primero <b>🤖 Crear Bot</b> o carga datos en Backtest.</div>'; return; }
      S.fb = buildFastBars(ctx.bars, ctx.signals, ctx.symbol); S.baseRep = runAudit(S.fb, ctx.cfg, ctx.nParams);
      body.innerHTML = renderBody(S.baseRep, null);
    }, 20);
  }

  function mountButton() {
    if (typeof document === 'undefined') return false;
    injectCSS();
    const acts = document.querySelector('#sv5-l62-sup .sv5-l62-acts') || document.querySelector('#sv5-l62-panel .sv5-l62-acts');
    if (!acts) return false;
    if ($id(BID)) return true;
    const btn = document.createElement('button');
    btn.id = BID; btn.type = 'button'; btn.textContent = '🛡️ Anti-Overfit & Curar';
    btn.title = 'Auditar Meseta, Walk-Forward, Estrés, Monte Carlo y Curar Overfitting';
    btn.addEventListener('click', openModal);
    acts.appendChild(btn); return true;
  }

  function startObs() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const attach = () => {
      const p = $id('sv5-l62-panel'); if (!p || S.pObs) return false;
      let t = null; S.pObs = new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; mountButton(); }, 120); });
      S.pObs.observe(p, { childList: true, subtree: true });
      S.obs?.disconnect(); S.obs = null; mountButton(); return true;
    };
    if (attach()) return;
    let t = null; S.obs = new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; if (!attach()) mountButton(); }, 250); });
    S.obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  root.SV5M3BotAntiOvf = { __loaded: true, version: VER, buildFastBars, simM4, runAudit, cureBot, openModal, closeModal, applyCured, mountButton };
  if (typeof document !== 'undefined') document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', startObs) : startObs();
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-antiovf.js