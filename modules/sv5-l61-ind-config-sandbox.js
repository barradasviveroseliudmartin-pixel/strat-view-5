/* ============================================================================
 * STRATVIEW-5 — FASE L6 · BLOQUE L6-1B: LIBRERÍA TÉCNICA + SANDBOX DUAL TV/SS
 * Archivo: modules/sv5-l61-ind-config-sandbox.js  |  Versión: vL6-1.0
 * ============================================================================ */
(function (global) {
  'use strict';
  if (global.SV5M3IndConfigSandbox && global.SV5M3IndConfigSandbox.__loaded) return;

  const VERSION = 'vL6-1.0';

  function makeTechLib(bars) {
    const n = bars.length, open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n);
    const close = new Float64Array(n), volume = new Float64Array(n), time = new Float64Array(n);
    for (let i = 0; i < n; i++) { open[i] = bars[i].open; high[i] = bars[i].high; low[i] = bars[i].low; close[i] = bars[i].close; volume[i] = bars[i].volume || 0; time[i] = bars[i].time; }
    const asSer = (s) => (Array.isArray(s) || ArrayBuffer.isView(s) ? s : close);
    const resSL = (a, b) => (typeof a === 'number' ? { src: close, len: Math.max(1, Math.round(a)) } : { src: asSer(a), len: Math.max(1, Math.round(+b || 14)) });

    function sma(a, b) {
      const { src, len } = resSL(a, b), out = new Array(n).fill(NaN); let s = 0, v = 0;
      for (let i = 0; i < n; i++) { const x = +src[i]; if (Number.isFinite(x)) { s += x; v++; } if (i >= len) { const o = +src[i - len]; if (Number.isFinite(o)) { s -= o; v--; } } if (i >= len - 1 && v === len) out[i] = s / len; }
      return out;
    }
    function ema(a, b) {
      const { src, len } = resSL(a, b), out = new Array(n).fill(NaN), k = 2 / (len + 1); let p = NaN;
      for (let i = 0; i < n; i++) { const x = +src[i]; if (!Number.isFinite(x)) continue; p = Number.isFinite(p) ? (x - p) * k + p : x; out[i] = p; }
      return out;
    }
    function wma(a, b) {
      const { src, len } = resSL(a, b), out = new Array(n).fill(NaN), den = (len * (len + 1)) / 2;
      for (let i = len - 1; i < n; i++) { let s = 0, ok = true; for (let j = 0; j < len; j++) { const x = +src[i - j]; if (!Number.isFinite(x)) { ok = false; break; } s += x * (len - j); } if (ok) out[i] = s / den; }
      return out;
    }
    function rma(a, b) {
      const { src, len } = resSL(a, b), out = new Array(n).fill(NaN), al = 1 / len; let p = NaN;
      for (let i = 0; i < n; i++) { const x = +src[i]; if (!Number.isFinite(x)) continue; p = Number.isFinite(p) ? al * x + (1 - al) * p : x; out[i] = p; }
      return out;
    }
    function rsi(a, b) {
      const { src, len } = resSL(a, b), out = new Array(n).fill(NaN); let ag = 0, al = 0;
      for (let i = 1; i < n; i++) {
        const d = src[i] - src[i - 1], g = d > 0 ? d : 0, l = d < 0 ? -d : 0;
        if (i <= len) { ag += g; al += l; if (i === len) { ag /= len; al /= len; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } }
        else { ag = (ag * (len - 1) + g) / len; al = (al * (len - 1) + l) / len; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); }
      }
      return out;
    }
    function atr(lenArg) {
      const len = Math.max(1, Math.round(+lenArg || 14)), tr = new Float64Array(n); tr[0] = high[0] - low[0];
      for (let i = 1; i < n; i++) tr[i] = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
      return rma(tr, len);
    }
    function stdev(a, b) {
      const { src, len } = resSL(a, b), avg = sma(src, len), out = new Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { if (!Number.isFinite(avg[i])) continue; let s = 0; for (let j = 0; j < len; j++) { const d = src[i - j] - avg[i]; s += d * d; } out[i] = Math.sqrt(s / len); }
      return out;
    }
    function bb(a, b, c) {
      const src = typeof a === 'number' ? close : asSer(a), len = Math.max(2, Math.round(typeof a === 'number' ? a : (+b || 20))), mult = typeof a === 'number' ? (+b || 2) : (+c || 2);
      const mid = sma(src, len), sd = stdev(src, len), upper = new Array(n).fill(NaN), lower = new Array(n).fill(NaN);
      for (let i = 0; i < n; i++) if (Number.isFinite(mid[i]) && Number.isFinite(sd[i])) { upper[i] = mid[i] + mult * sd[i]; lower[i] = mid[i] - mult * sd[i]; }
      return { upper, middle: mid, mid, basis: mid, lower };
    }
    function macd(fast = 12, slow = 26, sig = 9) {
      const f = ema(close, fast), s = ema(close, slow), line = f.map((v, i) => v - s[i]), signal = ema(line, sig), hist = line.map((v, i) => v - signal[i]);
      return { macd: line, line, signal, hist, histogram: hist };
    }
    function highest(a, b) {
      const { src, len } = typeof a === 'number' ? { src: high, len: Math.max(1, Math.round(a)) } : resSL(a, b), out = new Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { let mx = -Infinity; for (let j = 0; j < len; j++) if (src[i - j] > mx) mx = src[i - j]; out[i] = mx; }
      return out;
    }
    function lowest(a, b) {
      const { src, len } = typeof a === 'number' ? { src: low, len: Math.max(1, Math.round(a)) } : resSL(a, b), out = new Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { let mn = Infinity; for (let j = 0; j < len; j++) if (src[i - j] < mn) mn = src[i - j]; out[i] = mn; }
      return out;
    }
    function stoch(kLen = 14, smK = 3, dLen = 3) {
      const hh = highest(high, kLen), ll = lowest(low, kLen), rk = new Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { const d = hh[i] - ll[i]; if (Number.isFinite(d) && d > 0) rk[i] = ((close[i] - ll[i]) / d) * 100; }
      const k = sma(rk, Math.max(1, smK)); return { k, d: sma(k, Math.max(1, dLen)) };
    }
    const at = (x, i) => (Array.isArray(x) || ArrayBuffer.isView(x) ? x[i] : x);
    const crossover = (a, b, i) => i >= 1 && Number.isFinite(at(a, i)) && Number.isFinite(at(b, i)) && at(a, i - 1) <= at(b, i - 1) && at(a, i) > at(b, i);
    const crossunder = (a, b, i) => i >= 1 && Number.isFinite(at(a, i)) && Number.isFinite(at(b, i)) && at(a, i - 1) >= at(b, i - 1) && at(a, i) < at(b, i);
    const nz = (v, r = 0) => (v === null || v === undefined || Number.isNaN(v) ? r : v);
    return { open, high, low, close, volume, time, sma, ema, wma, rma, rsi, atr, stdev, bb, macd, stoch, highest, lowest, crossover, crossunder, nz };
  }

  function extractSignalsFromTVCompiled(comp, bars) {
    if (!comp || typeof comp !== 'object') return [];
    const n = bars.length, sigs = [], used = new Set();
    const pushS = (idx, dir, reason) => { if (idx >= 5 && idx < n - 2 && !used.has(idx)) { used.add(idx); sigs.push({ index: idx, dir, reason }); } };
    const bullRe = /\b(buy|long|bull|up|demand|bos\s*\+|choch\s*\+|alcista|compra)\b|▲|⬆|↑|🟢/i;
    const bearRe = /\b(sell|short|bear|down|supply|bos\s*-|choch\s*-|bajista|venta)\b|▼|⬇|↓|🔴/i;

    for (const s of (comp.shapes || comp.markers || [])) {
      if (!s) continue;
      const idx = Number.isInteger(s.index) ? s.index : (Number.isInteger(s.barIndex) ? s.barIndex : -1);
      const txt = String(s.text || s.title || s.label || ''), shp = String(s.shape || s.style || s.position || ''), col = String(s.color || '');
      if (bullRe.test(txt) || /arrowUp|triangleUp|belowBar/i.test(shp) || /#00|#089|#22c|#26a|#10b|green|lime|emerald/i.test(col)) pushS(idx, 1, 'tv_shape');
      else if (bearRe.test(txt) || /arrowDown|triangleDown|aboveBar/i.test(shp) || /#f23|#ef4|#dc2|#e11|#ff|red|rose/i.test(col)) pushS(idx, -1, 'tv_shape');
    }
    for (const lb of (comp.labels || [])) {
      if (!lb) continue;
      const idx = Number.isInteger(lb.index) ? lb.index : (Number.isInteger(lb.x) ? lb.x : -1), txt = String(lb.text || '');
      if (bullRe.test(txt)) pushS(idx, 1, 'tv_label'); else if (bearRe.test(txt)) pushS(idx, -1, 'tv_label');
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    for (const bx of (comp.boxes || [])) {
      if (!bx) continue;
      const x1 = Number.isInteger(bx.x1) ? bx.x1 : (Number.isInteger(bx.left) ? bx.left : -1), x2 = Number.isInteger(bx.x2) ? bx.x2 : Math.min(n - 1, x1 + 60);
      const y1 = +(bx.top ?? bx.y1), y2 = +(bx.bottom ?? bx.y2);
      if (x1 < 0 || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
      const hi = Math.max(y1, y2), lo = Math.min(y1, y2), col = String(bx.bgColor || bx.bgcolor || bx.borderColor || bx.color || ''), txt = String(bx.text || '');
      const isB = bullRe.test(txt) || /#00|#089|#22c|#26a|#10b|green|teal|emerald|38,\s*166/i.test(col);
      const isS = bearRe.test(txt) || /#f23|#ef4|#dc2|#e11|red|rose|239,|242,/i.test(col);
      if (!isB && !isS) continue;
      for (let i = x1 + 1; i <= Math.min(x2, n - 2); i++) {
        const b = bars[i];
        if (isB && b.low <= hi && b.close >= lo && b.close > b.open) { pushS(i, 1, 'tv_box'); break; }
        if (isS && b.high >= lo && b.close <= hi && b.close < b.open) { pushS(i, -1, 'tv_box'); break; }
      }
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    const series = [];
    for (const pl of (comp.plots || []).concat(comp.hists || [])) {
      const arr = pl && (pl.values || pl.data || pl.series);
      if (!Array.isArray(arr) || arr.length < 20) continue;
      const vals = new Float64Array(n).fill(NaN); let mn = Infinity, mx = -Infinity, cnt = 0;
      for (let i = 0; i < arr.length && i < n; i++) { const v = (arr[i] && typeof arr[i] === 'object') ? +arr[i].value : +arr[i]; if (Number.isFinite(v)) { vals[i] = v; if (v < mn) mn = v; if (v > mx) mx = v; cnt++; } }
      if (cnt >= 20 && mx > mn) { const midPx = bars[n >> 1].close; series.push({ vals, mn, mx, isPx: mn > midPx * 0.45 && mx < midPx * 1.85 }); }
    }
    const pxPlots = series.filter((s) => s.isPx);
    if (pxPlots.length >= 2) {
      const a = pxPlots[0].vals, b = pxPlots[1].vals;
      for (let i = 10; i < n - 2; i++) if (Number.isFinite(a[i - 1]) && Number.isFinite(b[i - 1]) && Number.isFinite(a[i]) && Number.isFinite(b[i])) {
        if (a[i - 1] <= b[i - 1] && a[i] > b[i]) pushS(i, 1, 'tv_cross'); else if (a[i - 1] >= b[i - 1] && a[i] < b[i]) pushS(i, -1, 'tv_cross');
      }
    } else if (pxPlots.length === 1) {
      const a = pxPlots[0].vals;
      for (let i = 10; i < n - 2; i++) if (Number.isFinite(a[i - 1]) && Number.isFinite(a[i])) {
        if (bars[i - 1].close <= a[i - 1] && bars[i].close > a[i]) pushS(i, 1, 'tv_px'); else if (bars[i - 1].close >= a[i - 1] && bars[i].close < a[i]) pushS(i, -1, 'tv_px');
      }
    } else if (series.length >= 1) {
      const o = series[0], a = o.vals, mid = (o.mn <= 0 && o.mx >= 0) ? 0 : (o.mn + o.mx) * 0.5;
      for (let i = 10; i < n - 2; i++) if (Number.isFinite(a[i - 1]) && Number.isFinite(a[i])) {
        if (a[i - 1] <= mid && a[i] > mid) pushS(i, 1, 'tv_osc'); else if (a[i - 1] >= mid && a[i] < mid) pushS(i, -1, 'tv_osc');
      }
    }
    return sigs.sort((a, b) => a.index - b.index);
  }

  function runSandboxCode(code, bars, tech, mode) {
    if ((mode === 'tv_indicator' || mode === 'hybrid') && global.SV5IndicatorEngine && typeof global.SV5IndicatorEngine.compile === 'function') {
      try {
        const comp = global.SV5IndicatorEngine.compile(code, bars, {});
        const tvSigs = extractSignalsFromTVCompiled(comp, bars);
        if (tvSigs.length) return { ok: true, signals: tvSigs, source: 'SV5IndicatorEngine' };
      } catch (_) {}
    }
    const signals = [], used = new Set(), plots = [], shapes = [], labels = [], boxes = [];
    const strategy = {
      entry(idx, dir, lbl) {
        const i = +idx;
        if (!Number.isInteger(i) || i < 2 || i >= bars.length - 1 || used.has(i)) return;
        used.add(i);
        signals.push({ index: i, dir: (dir === 1 || /^long|buy$/i.test(String(dir))) ? 1 : -1, reason: String(lbl || 'entry') });
      },
      long(i, l) { strategy.entry(i, 1, l || 'LONG'); },
      short(i, l) { strategy.entry(i, -1, l || 'SHORT'); },
      close() {}, exit() {}
    };
    const input = Object.assign((d) => d, { int: (d) => d, float: (d) => d, bool: (d) => d, string: (d) => d, color: (d) => d });
    const ta = { sma: tech.sma, ema: tech.ema, wma: tech.wma, rma: tech.rma, rsi: tech.rsi, atr: tech.atr, stdev: tech.stdev, bb: tech.bb, macd: tech.macd, stoch: tech.stoch, highest: tech.highest, lowest: tech.lowest, crossover: tech.crossover, crossunder: tech.crossunder };
    const noop = () => {};
    try {
      let prep = code;
      if (mode === 'stratscript' && typeof global.preprocessStrategyCode === 'function') { try { prep = global.preprocessStrategyCode(code); } catch (_) { prep = code; } }
      const fn = new Function(
        'bars', 'candles', 'open', 'high', 'low', 'close', 'volume', 'time', 'LONG', 'SHORT', 'BUY', 'SELL', 'strategy', 'OrderSend',
        'sma', 'ema', 'wma', 'rma', 'rsi', 'atr', 'stdev', 'bb', 'macd', 'stoch', 'highest', 'lowest', 'crossover', 'crossunder', 'nz', 'ta',
        'indicator', 'input', 'SV5', 'plot', 'plotHist', 'plotArea', 'plotShape', 'plotLabel', 'plotBox', 'plotLine', 'plotHLine', 'plotFill', 'plotBg', 'plotTable',
        prep
      );
      fn(
        bars, bars, tech.open, tech.high, tech.low, tech.close, tech.volume, tech.time, 1, -1, 1, -1, strategy, (i, d, l) => strategy.entry(i, d, l),
        tech.sma, tech.ema, tech.wma, tech.rma, tech.rsi, tech.atr, tech.stdev, tech.bb, tech.macd, tech.stoch, tech.highest, tech.lowest, tech.crossover, tech.crossunder, tech.nz, ta,
        noop, input, { input },
        (v, t, o) => plots.push({ values: v, title: t, ...(o || {}) }),
        (v, t, o) => plots.push({ values: v, title: t, type: 'hist', ...(o || {}) }),
        (v, t, o) => plots.push({ values: v, title: t, type: 'area', ...(o || {}) }),
        (x, o) => { if (Array.isArray(x)) x.forEach((v, i) => { if (v) shapes.push({ index: i, ...(o || {}) }); }); else if (Number.isInteger(x)) shapes.push({ index: x, ...(o || {}) }); },
        (i, y, t, o) => labels.push({ index: i, y, text: t, ...(o || {}) }),
        (x1, top, x2, bottom, o) => boxes.push({ x1, top, x2, bottom, ...(o || {}) }),
        noop, noop, noop, noop, noop
      );
    } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err), signals: [] }; }
    if (signals.length) return { ok: true, signals: signals.sort((a, b) => a.index - b.index), source: 'sandbox_strategy' };
    return { ok: true, signals: extractSignalsFromTVCompiled({ plots, shapes, labels, boxes }, bars), source: 'sandbox_tv' };
  }

  global.SV5M3IndConfigSandbox = {
    __loaded: true, version: VERSION,
    makeTechLib, extractSignalsFromTVCompiled, runSandboxCode
  };

  console.log(`[SV5 L6-1B Sandbox] Librería Técnica 0-Lookahead + Ejecutor Dual cargado (${VERSION}).`);
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l61-ind-config-sandbox.js