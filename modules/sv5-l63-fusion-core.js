// ============================================================================
// STRATVIEW-5 — MÓDULO L6-3A: FUSIÓN DE BOTS CORE (vL6-3.1)
// Extracción Multi-Fuente (StratScript + TV Base64/Indicador), Simulador 1:1
// Módulo 4, Pesos Normalizados 100%, Vista Previa M3 y Correlación Diaria.
// ============================================================================
(function (global) {
  'use strict';
  const VERSION = 'vL6-3.1', STORAGE_KEY = 'sv5_l63_fusion_prefs_v1', MAX_RECOMMENDED_MQ5_BOTS = 15;
  const safeNum = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

  function toB64(str) {
    const s = String(str || '');
    if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      const b = new TextEncoder().encode(s); let bin = '';
      for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
      return btoa(bin);
    }
    return typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : '';
  }

  function fromB64(b64) {
    const s = String(b64 || '');
    if (typeof TextDecoder !== 'undefined' && typeof atob === 'function') {
      const bin = atob(s), b = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(b);
    }
    return typeof Buffer !== 'undefined' ? Buffer.from(s, 'base64').toString('utf8') : '';
  }

  function hashStr(str) {
    let h = 2166136261 >>> 0; const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36);
  }

  function normalizeWeights(weights, count) {
    const n = Math.max(1, count || 1), raw = [];
    let sum = 0;
    for (let i = 0; i < n; i++) { const w = Math.max(0.05, safeNum(weights && weights[i], 1 / n)); raw.push(w); sum += w; }
    return { raw, norm: raw.map(w => w / (sum || 1)), sum };
  }

  function computeSmartM3Params(selectedBots, weights, riskOverride) {
    const list = Array.isArray(selectedBots) ? selectedBots : [], { norm } = normalizeWeights(weights, list.length);
    const wAvg = (k, d, dec) => Number(list.reduce((s, b, i) => s + safeNum(b[k], d) * norm[i], 0).toFixed(dec));
    const sl = wAvg('sl', 50, 1), tp = wAvg('tp', 120, 1), lots = wAvg('lots', 0.1, 2);
    let wPos = 0, wZero = 0, sumPos = 0;
    for (let i = 0; i < list.length; i++) {
      const v = Math.max(0, safeNum(list[i].ts, 0));
      if (v > 0) { wPos += norm[i]; sumPos += v * norm[i]; } else wZero += norm[i];
    }
    const ts = (wPos > wZero && wPos > 0) ? Number(Math.max(sumPos / wPos, sl * 0.5).toFixed(1)) : 0;
    return { sl, tp, ts, lots, risk: String(riskOverride || (list[0] && list[0].risk) || 'pct_1.0') };
  }

  function getCandles(injected) {
    if (Array.isArray(injected) && injected.length) return injected;
    let orig, raw, all;
    try { if (typeof originalFullCandles !== 'undefined') orig = originalFullCandles; } catch (_) {}
    try { if (typeof rawMT5Candles !== 'undefined') raw = rawMT5Candles; } catch (_) {}
    try { if (typeof allCandles !== 'undefined') all = allCandles; } catch (_) {}
    orig = orig || global.originalFullCandles; raw = raw || global.rawMT5Candles; all = all || global.allCandles || [];
    if (Array.isArray(orig) && orig.length > all.length) return orig;
    if (Array.isArray(raw) && raw.length > all.length) return raw;
    return Array.isArray(all) ? all : [];
  }

  function buildFastBars(candles) {
    const n = candles.length, k = 2 / 201;
    const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n);
    const close = new Float64Array(n), volume = new Float64Array(n), time = new Float64Array(n), ema200 = new Float64Array(n);
    let e = n ? (Number(candles[0].close) || 0) : 0;
    for (let i = 0; i < n; i++) {
      const c = candles[i];
      open[i] = Number(c.open) || 0; high[i] = Number(c.high) || 0; low[i] = Number(c.low) || 0;
      close[i] = Number(c.close) || 0; volume[i] = Number(c.volume) || 0; time[i] = Number(c.time) || 0;
      e = i === 0 ? close[0] : (close[i] * k + e * (1 - k)); ema200[i] = e;
    }
    const refPrice = n ? (close[n - 1] || 1) : 1, pipUnit = refPrice < 5 ? 0.0001 : refPrice < 500 ? 0.01 : 1.0;
    const spreadPips = Number.isFinite(global.SV5_SIM_SPREAD_PIPS) ? global.SV5_SIM_SPREAD_PIPS : (refPrice >= 500 ? 0.35 : 1.2);
    return { n, open, high, low, close, volume, time, ema200, refPrice, pipUnit, spreadPips, simSpread: spreadPips * pipUnit, bars: candles };
  }

  function classifyBotCode(rawCode) {
    const code = String(rawCode || ''), nc = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const hasStrat = /(?:^|[^.\w$])(?:strategy\s*\.\s*(?:long|short|entry|exit)|OrderSend)\s*\(/.test(nc);
    const isTV = (/(?:^|[^.\w$])indicator\s*\(/.test(nc) && !/\bfunction\s+indicator\s*\(/.test(nc)) ||
      (/(?:^|[^.\w$])(?:plot|plotHist|plotArea|plotFill|plotShape|plotLabel|plotBox|plotLine|plotHLine|plotBg|plotTable)\s*\(/.test(nc) && !hasStrat);
    if (isTV) return 'tv_indicator';
    if (/__sv5L62SigCache|__sv5L63TvSigCache|SV5_TV_B64|fromBase64|atob\s*\(/i.test(code) && hasStrat) return 'tv_bridge';
    return 'native';
  }

  function listVaultBots() {
    const raw = (global.SV5BotVault && typeof global.SV5BotVault.listBots === 'function') ? global.SV5BotVault.listBots() : [];
    return (Array.isArray(raw) ? raw : []).map((b, i) => ({
      id: b.id || ('bot_' + i), num: b.num || (i + 1), title: String(b.title || ('Bot #' + (i + 1))),
      code: String(b.code || ''), tp: safeNum(b.tp, 120), sl: safeNum(b.sl, 50), ts: safeNum(b.ts, 0),
      lots: safeNum(b.lots, 0.1), risk: String(b.risk || 'pct_1.0'), kind: classifyBotCode(b.code), bytes: String(b.code || '').length
    }));
  }

  function buildTAHelpers(fb) {
    const { n, high, low, close } = fb, isArr = (x) => Array.isArray(x) || ArrayBuffer.isView(x);
    const sl = (a, b, d) => isArr(a) ? [a, Math.max(1, Math.floor(b || d))] : [close, Math.max(1, Math.floor(a || d))];
    const sma = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(NaN); let sm = 0; for (let i = 0; i < n; i++) { sm += s[i]; if (i >= L) sm -= s[i - L]; if (i >= L - 1) o[i] = sm / L; } return o; };
    const ema = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n), k = 2 / (L + 1); let e = n ? s[0] : 0; for (let i = 0; i < n; i++) { e = i === 0 ? s[0] : s[i] * k + e * (1 - k); o[i] = e; } return o; };
    const rma = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(NaN), al = 1 / L; let v = NaN; for (let i = 0; i < n; i++) if (Number.isFinite(s[i])) { v = Number.isFinite(v) ? al * s[i] + (1 - al) * v : s[i]; o[i] = v; } return o; };
    const wma = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(NaN), dn = L * (L + 1) / 2; for (let i = L - 1; i < n; i++) { let sm = 0; for (let k = 0; k < L; k++) sm += s[i - k] * (L - k); o[i] = sm / dn; } return o; };
    const rsi = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(50); let g = 0, l = 0; for (let i = 1; i < n; i++) { const d = s[i] - s[i - 1], gp = d > 0 ? d : 0, lp = d < 0 ? -d : 0; if (i <= L) { g += gp / L; l += lp / L; } else { g = (g * (L - 1) + gp) / L; l = (l * (L - 1) + lp) / L; } if (i >= L) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; };
    const atr = (L) => { const tr = new Float64Array(n); for (let i = 0; i < n; i++) tr[i] = i === 0 ? high[0] - low[0] : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1])); return rma(tr, L || 14); };
    const stdev = (a, b) => { const [s, L] = sl(a, b, 20), o = new Float64Array(n).fill(NaN); for (let i = L - 1; i < n; i++) { let sm = 0, v = 0; for (let k = 0; k < L; k++) sm += s[i - k]; const m = sm / L; for (let k = 0; k < L; k++) { const d = s[i - k] - m; v += d * d; } o[i] = Math.sqrt(v / L); } return o; };
    const highest = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(NaN); for (let i = L - 1; i < n; i++) { let m = -Infinity; for (let k = 0; k < L; k++) if (s[i - k] > m) m = s[i - k]; o[i] = m; } return o; };
    const lowest = (a, b) => { const [s, L] = sl(a, b, 14), o = new Float64Array(n).fill(NaN); for (let i = L - 1; i < n; i++) { let m = Infinity; for (let k = 0; k < L; k++) if (s[i - k] < m) m = s[i - k]; o[i] = m; } return o; };
    const macd = (f, s, g) => { const ef = ema(close, f || 12), es = ema(close, s || 26), ln = new Float64Array(n); for (let i = 0; i < n; i++) ln[i] = ef[i] - es[i]; const sig = ema(ln, g || 9), hist = new Float64Array(n); for (let i = 0; i < n; i++) hist[i] = ln[i] - sig[i]; return { macd: ln, line: ln, signal: sig, hist }; };
    const bb = (L, m) => { const mid = sma(close, L || 20), sd = stdev(close, L || 20), mu = m || 2, upper = new Float64Array(n), lower = new Float64Array(n); for (let i = 0; i < n; i++) { upper[i] = mid[i] + mu * sd[i]; lower[i] = mid[i] - mu * sd[i]; } return { upper, middle: mid, mid, lower }; };
    const va = (x, i) => isArr(x) ? x[i] : x;
    const crossover = (a, b, i) => i > 0 && va(a, i - 1) <= va(b, i - 1) && va(a, i) > va(b, i);
    const crossunder = (a, b, i) => i > 0 && va(a, i - 1) >= va(b, i - 1) && va(a, i) < va(b, i);
    const cross = (a, b, i) => crossover(a, b, i) || crossunder(a, b, i);
    const nz = (v, d) => Number.isFinite(v) ? v : (d === undefined ? 0 : d), na = (v) => !Number.isFinite(v);
    const ta = { sma, ema, rma, wma, rsi, atr, stdev, highest, lowest, macd, bb, crossover, crossunder, cross };
    return { sma, ema, rma, wma, rsi, atr, stdev, highest, lowest, macd, bb, crossover, crossunder, cross, nz, na, ta };
  }

  function normalizeSignals(raw, maxLen) {
    const map = new Map();
    for (let i = 0; i < (raw || []).length; i++) {
      const s = raw[i]; if (!s) continue;
      const idx = Math.floor(s.idx ?? s.index ?? s.barIndex ?? -1);
      if (idx < 0 || idx >= maxLen) continue;
      const d = (s.dir === 1 || /^(long|buy)$/i.test(String(s.dir))) ? 1 : ((s.dir === -1 || /^(short|sell)$/i.test(String(s.dir))) ? -1 : 0);
      if (d) map.set(idx, { idx, dir: d, label: s.label || '' });
    }
    return Array.from(map.values()).sort((a, b) => a.idx - b.idx);
  }

  function runInSandbox(code, fb, extraMap) {
    const ta = buildTAHelpers(fb), noop = () => {};
    const scope = Object.assign({
      bars: fb.bars, candles: fb.bars, open: fb.open, high: fb.high, low: fb.low, close: fb.close, volume: fb.volume, time: fb.time,
      LONG: 'LONG', SHORT: 'SHORT', BUY: 'LONG', SELL: 'SHORT', pipUnit: fb.pipUnit,
      ema: ta.ema, sma: ta.sma, rma: ta.rma, wma: ta.wma, rsi: ta.rsi, atr: ta.atr, stdev: ta.stdev,
      highest: ta.highest, lowest: ta.lowest, macd: ta.macd, bb: ta.bb, crossover: ta.crossover, crossunder: ta.crossunder, cross: ta.cross,
      nz: ta.nz, na: ta.na, ta: ta.ta, plot: noop, plotHist: noop, plotArea: noop, plotFill: noop, plotShape: noop,
      plotLabel: noop, plotBox: noop, plotLine: noop, plotHLine: noop, plotBg: noop, plotTable: noop
    }, extraMap || {});
    const keys = Object.keys(scope);
    (new Function(...keys, code)).apply(null, keys.map(k => scope[k]));
  }

  function extractTvSignalsFromSource(tvCode, fb) {
    const key = hashStr(tvCode) + '_' + fb.n;
    global.__sv5L63TvSigCache = global.__sv5L63TvSigCache || {};
    if (Array.isArray(global.__sv5L63TvSigCache[key])) return global.__sv5L63TvSigCache[key];
    const core = global.SV5M3BotCreatorCore, ed = (typeof document !== 'undefined') ? document.getElementById('stratscript-editor') : null;
    if (core && typeof core.resolveSource === 'function' && ed) {
      const prev = ed.value;
      try {
        ed.value = tvCode;
        const resolved = core.resolveSource(), sigs = normalizeSignals(resolved && resolved.signals ? resolved.signals : [], fb.n);
        if (sigs.length) { global.__sv5L63TvSigCache[key] = sigs; return sigs; }
      } catch (_) {} finally { ed.value = prev; }
    }
    const cap = [], mkIn = (d) => d;
    const input = Object.assign(mkIn, { int: mkIn, float: mkIn, bool: mkIn, string: mkIn, color: mkIn, timeframe: mkIn, source: (d) => d || fb.close });
    const plotShape = (ser, opts) => {
      const o = opts || {}, txt = String((o.text || '') + ' ' + (o.title || '') + ' ' + (o.shape || '') + ' ' + (o.location || '')).toLowerCase();
      const dir = /buy|long|bull|up|▲|triangleup|belowbar/.test(txt) ? 1 : (/sell|short|bear|down|▼|triangledown|abovebar/.test(txt) ? -1 : 0);
      if (!dir) return;
      if (typeof ser === 'number') cap.push({ idx: ser, dir, label: o.text || '' });
      else if (Array.isArray(ser) || ArrayBuffer.isView(ser)) for (let i = 0; i < ser.length; i++) if (ser[i]) cap.push({ idx: i, dir, label: o.text || '' });
    };
    try { runInSandbox('"use strict";\n' + tvCode, fb, { indicator: () => {}, input, plotShape }); } catch (_) {}
    const norm = normalizeSignals(cap, fb.n);
    global.__sv5L63TvSigCache[key] = norm;
    return norm;
  }

  function extractTvSignalsFromB64(b64, bars) {
    return extractTvSignalsFromSource(fromB64(b64), bars && bars.close ? bars : buildFastBars(getCandles(bars)));
  }

  function extractSignalsFromBot(bot, fb) {
    const code = String(bot.code || ''), kind = bot.kind || classifyBotCode(code);
    if (!code.trim()) return { signals: [], kind, error: 'Código vacío' };
    if (kind === 'tv_indicator') {
      const sigs = extractTvSignalsFromSource(code, fb);
      return { signals: sigs, kind, error: sigs.length ? null : 'Indicador TV sin señales detectadas' };
    }
    const raw = [], push = (i, d, l) => { if (Number.isFinite(i)) raw.push({ idx: Math.floor(i), dir: d, label: l || '' }); };
    const strategy = { entry: push, long: (i, l) => push(i, 1, l), short: (i, l) => push(i, -1, l), buy: (i, l) => push(i, 1, l), sell: (i, l) => push(i, -1, l), exit: () => {}, close: () => {} };
    let execCode = code;
    try {
      if (typeof preprocessStrategyCode === 'function') execCode = preprocessStrategyCode(code);
      else if (typeof global.preprocessStrategyCode === 'function') execCode = global.preprocessStrategyCode(code);
    } catch (_) { execCode = code; }
    try {
      runInSandbox(execCode, fb, { strategy, OrderSend: push, TakeProfit: safeNum(bot.tp, 120), StopLoss: safeNum(bot.sl, 50), TrailStop: safeNum(bot.ts, 0), Lots: safeNum(bot.lots, 0.1) });
      return { signals: normalizeSignals(raw, fb.n), kind, error: null };
    } catch (err) { return { signals: [], kind, error: String(err && err.message ? err.message : err) }; }
  }

  function arbitrateSignals(botResults, normWeights, opts) {
    const o = opts || {}, mode = ['union', 'consensus', 'weighted'].includes(o.mode) ? o.mode : 'union';
    const winBars = Math.max(0, Math.min(20, Math.floor(safeNum(o.windowBars, 2))));
    const minAgree = Math.max(2, Math.min(botResults.length, Math.floor(safeNum(o.minAgree, 2))));
    const threshold = Math.max(0.1, safeNum(o.threshold, 0.5)), byBar = new Map();
    for (let k = 0; k < botResults.length; k++) {
      const w = Number(normWeights[k].toFixed(4)), sigs = botResults[k].signals || [];
      for (let i = 0; i < sigs.length; i++) {
        const s = sigs[i]; if (!byBar.has(s.idx)) byBar.set(s.idx, []);
        byBar.get(s.idx).push({ botIdx: k, w, idx: s.idx, dir: s.dir });
      }
    }
    const barsSorted = Array.from(byBar.keys()).sort((a, b) => a - b), out = [];
    for (let b = 0; b < barsSorted.length; b++) {
      const barIdx = barsSorted[b], seen = new Map();
      for (let off = -winBars; off <= winBars; off++) {
        const arr = byBar.get(barIdx + off); if (!arr) continue;
        for (let k = 0; k < arr.length; k++) { const it = arr[k]; if (off === 0 || !seen.has(it.botIdx)) seen.set(it.botIdx, it); }
      }
      let score = 0, bull = 0, bear = 0;
      seen.forEach((it) => { score += it.dir * it.w; if (it.dir > 0) bull++; else bear++; });
      let dir = 0;
      if (mode === 'consensus') { if (bull >= minAgree && bull > bear) dir = 1; else if (bear >= minAgree && bear > bull) dir = -1; }
      else if (mode === 'weighted') { if (score >= threshold) dir = 1; else if (score <= -threshold) dir = -1; }
      else { if (score > 1e-9) dir = 1; else if (score < -1e-9) dir = -1; }
      if (dir) out.push({ idx: barIdx, dir, label: 'FUSION ' + (dir === 1 ? 'LONG' : 'SHORT') });
    }
    return { signals: out, mode, windowBars: winBars, minAgree, threshold };
  }

  function downsampleCurve(trades, initCap, startTime, maxPts) {
    const pts = [{ t: startTime, eq: initCap }], n = trades.length;
    if (!n) return pts;
    const step = Math.max(1, Math.ceil(n / Math.max(20, maxPts || 180)));
    for (let i = 0; i < n; i += step) pts.push({ t: trades[i].exitTime, eq: trades[i].eqAfter });
    const last = trades[n - 1];
    if (pts[pts.length - 1].t !== last.exitTime || pts[pts.length - 1].eq !== last.eqAfter) pts.push({ t: last.exitTime, eq: last.eqAfter });
    return pts;
  }

  function simBotM4(signals, fb, params) {
    const p = params || {}, initCap = safeNum(p.initialCapital, 10000);
    const slDist = Math.max(1, safeNum(p.sl, 50)) * fb.pipUnit, tpDist = Math.max(1, safeNum(p.tp, 120)) * fb.pipUnit;
    const trailDist = Math.max(0, safeNum(p.ts, 0)) * fb.pipUnit, lots = Math.max(0.01, safeNum(p.lots, 0.1));
    const rm = String(p.risk || 'pct_1.0'), isFixed = rm === 'fixed', sp = fb.simSpread;
    const rPct = rm === 'pct' ? 1.5 : (rm.startsWith('pct_') ? safeNum(rm.slice(4), 1.0) : 1.0);
    let eq = initCap, peak = initCap, maxDD = 0, gp = 0, gl = 0, wins = 0, lastExit = -100;
    const trades = [], dailyPnl = Object.create(null);

    for (let s = 0; s < signals.length; s++) {
      const sig = signals[s], si = sig.idx;
      if (si < 0 || si + 1 >= fb.n || si < lastExit + 6) continue;
      if ((sig.dir === 1 && fb.close[si] < fb.ema200[si]) || (sig.dir === -1 && fb.close[si] > fb.ema200[si])) continue;
      const ei = si + 1, dir = sig.dir, entry = dir === 1 ? (fb.open[ei] + sp) : fb.open[ei];
      let slP = dir === 1 ? (entry - slDist) : (entry + slDist), tpP = dir === 1 ? (entry + tpDist) : (entry - tpDist);
      const units = isFixed ? ((lots * initCap / 100) / (fb.refPrice || 1)) : ((eq * (rPct / 100)) / slDist);
      if (!Number.isFinite(units) || units <= 0) continue;
      let xi = fb.n - 1, xp = fb.close[fb.n - 1], reason = 'EOD';
      for (let j = ei; j < fb.n; j++) {
        if (dir === 1) {
          if (fb.low[j] <= slP) { xi = j; xp = slP; reason = 'SL'; break; }
          if (fb.high[j] >= tpP) { xi = j; xp = tpP; reason = 'TP'; break; }
          if (trailDist > 0 && (fb.high[j] - entry) >= trailDist) { const ns = Math.max(entry + 2 * fb.pipUnit, fb.high[j] - trailDist); if (ns > slP) slP = ns; }
        } else {
          const aH = fb.high[j] + sp, aL = fb.low[j] + sp;
          if (aH >= slP) { xi = j; xp = slP; reason = 'SL'; break; }
          if (aL <= tpP) { xi = j; xp = tpP; reason = 'TP'; break; }
          if (trailDist > 0 && (entry - aL) >= trailDist) { const ns = Math.min(entry - 2 * fb.pipUnit, aL + trailDist); if (ns < slP) slP = ns; }
        }
      }
      const eqB = eq, pnlUsd = dir * (xp - entry) * units, retPct = eqB > 0 ? pnlUsd / eqB : 0;
      eq += pnlUsd; if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0; if (dd > maxDD) maxDD = dd;
      if (pnlUsd >= 0) { gp += pnlUsd; wins++; } else gl += Math.abs(pnlUsd);
      lastExit = xi; const xt = fb.time[xi], dk = Math.floor(xt / 86400);
      dailyPnl[dk] = (dailyPnl[dk] || 0) + retPct;
      trades.push({ entryIdx: ei, exitIdx: xi, entryTime: fb.time[ei], exitTime: xt, dir, entry, exitPrice: xp, pnlUsd, retPct, eqBefore: eqB, eqAfter: eq, reason, isFixed });
    }
    const tc = trades.length, netUsd = eq - initCap, netPct = initCap > 0 ? (netUsd / initCap) * 100 : 0;
    const pf = gl > 0 ? gp / gl : (gp > 0 ? 9.99 : 0), winRate = tc ? (wins / tc) * 100 : 0;
    return { initialCapital: initCap, finalEquity: eq, netUsd, netPct, pf, maxDD, winRate, tradesCount: tc, grossProfit: gp, grossLoss: gl, trades, dailyPnl, curve: downsampleCurve(trades, initCap, fb.time[0] || 0, 180) };
  }

  function pearson(a, b) {
    const n = a.length; if (n < 2) return 0;
    let sa = 0, sb = 0, num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; }
    const ma = sa / n, mb = sb / n;
    for (let i = 0; i < n; i++) { const xa = a[i] - ma, xb = b[i] - mb; num += xa * xb; da += xa * xa; db += xb * xb; }
    const den = Math.sqrt(da * db); return den > 1e-12 ? Math.max(-1, Math.min(1, num / den)) : 0;
  }

  function computeCorrelationMatrix(botResults, fb) {
    const m = botResults.length, daySet = new Set();
    for (let i = 0; i < fb.n; i++) { const d = Math.floor(fb.time[i] / 86400); if (d > 0) daySet.add(d); }
    botResults.forEach(r => Object.keys(r.sim.dailyPnl || {}).forEach(k => daySet.add(Number(k))));
    const days = Array.from(daySet).sort((a, b) => a - b), dLen = days.length;
    const vecs = botResults.map(r => { const v = new Float64Array(dLen), mp = r.sim.dailyPnl || {}; for (let i = 0; i < dLen; i++) v[i] = mp[days[i]] || 0; return v; });
    const matrix = Array.from({ length: m }, () => new Array(m).fill(0));
    let sumOff = 0, cntOff = 0;
    for (let i = 0; i < m; i++) {
      matrix[i][i] = 1;
      for (let j = i + 1; j < m; j++) { const c = pearson(vecs[i], vecs[j]); matrix[i][j] = c; matrix[j][i] = c; sumOff += c; cntOff++; }
    }
    return { matrix, avgCorrelation: cntOff ? sumOff / cntOff : 0, tradingDays: dLen };
  }

  function combinePortfolio(botResults, weights, fb, opts) {
    const initCap = safeNum(opts && opts.initialCapital, 10000), events = [];
    const { norm, sum: rawSum } = normalizeWeights(weights, botResults.length);
    let avgDD = 0;
    botResults.forEach((r, k) => { avgDD += r.sim.maxDD * norm[k]; (r.sim.trades || []).forEach(tr => events.push({ w: norm[k], tr })); });
    events.sort((a, b) => (a.tr.exitIdx - b.tr.exitIdx) || (a.tr.entryIdx - b.tr.entryIdx));
    let eq = initCap, peak = initCap, maxDD = 0, gp = 0, gl = 0, wins = 0;
    const comb = [], dRet = Object.create(null);
    for (let i = 0; i < events.length; i++) {
      const { w, tr } = events[i], eqB = eq, pnlUsd = tr.isFixed ? (tr.pnlUsd * w) : (eq * tr.retPct * w);
      eq = Math.max(1, eq + pnlUsd); if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0; if (dd > maxDD) maxDD = dd;
      if (pnlUsd >= 0) { gp += pnlUsd; wins++; } else gl += Math.abs(pnlUsd);
      const dk = Math.floor(tr.exitTime / 86400); dRet[dk] = (dRet[dk] || 0) + (eqB > 0 ? pnlUsd / eqB : 0);
      comb.push({ exitTime: tr.exitTime, eqAfter: eq, pnlUsd });
    }
    const netUsd = eq - initCap, netPct = initCap > 0 ? (netUsd / initCap) * 100 : 0;
    const pf = gl > 0 ? gp / gl : (gp > 0 ? 9.99 : 0), winRate = comb.length ? (wins / comb.length) * 100 : 0;
    const rets = Object.values(dRet), meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const varR = rets.length > 1 ? rets.reduce((a, b) => a + (b - meanR) * (b - meanR), 0) / (rets.length - 1) : 0;
    const sharpe = varR > 1e-12 ? (meanR / Math.sqrt(varR)) * Math.sqrt(252) : 0;
    const ddReductionPct = avgDD > 0.01 ? ((avgDD - maxDD) / avgDD) * 100 : 0;
    return { initialCapital: initCap, finalEquity: eq, netUsd, netPct, pf, maxDD, winRate, tradesCount: comb.length, sharpe, ddReductionPct, rawWeightsSum: rawSum, curve: downsampleCurve(comb, initCap, fb.time[0] || 0, 220) };
  }

  function runFusionAnalysis(selectedBots, opts) {
    const o = opts || {}, candles = getCandles(o.candles);
    if (!candles || candles.length < 50) throw new Error('Se requieren al menos 50 velas cargadas para Fusión L6-3.');
    if (!Array.isArray(selectedBots) || selectedBots.length < 2) throw new Error('Selecciona al menos 2 bots para fusionar.');
    const fb = buildFastBars(candles), initCap = safeNum(o.initialCapital, 10000);
    const { raw, norm } = normalizeWeights(o.weights, selectedBots.length);
    const botResults = selectedBots.map((bot, idx) => {
      const ext = extractSignalsFromBot(bot, fb);
      const sim = simBotM4(ext.signals, fb, { initialCapital: initCap, sl: bot.sl, tp: bot.tp, ts: bot.ts, lots: bot.lots, risk: bot.risk });
      return { bot, idx, weight: raw[idx], normWeight: norm[idx], kind: ext.kind, error: ext.error, signalsCount: ext.signals.length, signals: ext.signals, sim };
    });
    const correlation = computeCorrelationMatrix(botResults, fb);
    const portfolio = combinePortfolio(botResults, norm, fb, { initialCapital: initCap });
    const m3Params = computeSmartM3Params(selectedBots, norm, o.risk);
    const arb = arbitrateSignals(botResults, norm, { mode: o.mode, windowBars: o.windowBars, minAgree: o.minAgree, threshold: o.threshold });
    const m3Sim = simBotM4(arb.signals, fb, Object.assign({ initialCapital: initCap }, m3Params));
    const diversificationScore = Math.round(Math.max(0, Math.min(100,
      Math.max(0, Math.min(50, (1 - Math.max(0, correlation.avgCorrelation)) * 50)) +
      Math.max(0, Math.min(30, 15 + portfolio.ddReductionPct * 0.5)) +
      Math.max(0, Math.min(20, (portfolio.pf - 0.8) * 20))
    )));
    return {
      version: VERSION, candlesCount: fb.n, spreadPips: fb.spreadPips, botResults, correlation, portfolio,
      m3Preview: { mode: arb.mode, windowBars: arb.windowBars, minAgree: arb.minAgree, threshold: arb.threshold, params: m3Params, signalsCount: arb.signals.length, sim: m3Sim },
      diversificationScore, warnings: { tooManyBotsMQ5: selectedBots.length > MAX_RECOMMENDED_MQ5_BOTS, hasTVBridgeBots: botResults.some(r => r.kind !== 'native') }
    };
  }

  global.SV5M3BotFusionCore = {
    __loaded: true, version: VERSION, STORAGE_KEY, MAX_RECOMMENDED_MQ5_BOTS,
    safeNum, toB64, fromB64, hashStr, normalizeWeights, computeSmartM3Params, getCandles, buildFastBars,
    classifyBotCode, listVaultBots, buildTAHelpers, normalizeSignals, extractSignalsFromBot,
    extractTvSignalsFromSource, extractTvSignalsFromB64, arbitrateSignals, simBotM4,
    computeCorrelationMatrix, combinePortfolio, runFusionAnalysis
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l63-fusion-core.js