/* ============================================================================
   STRATVIEW-5 — MÓDULO L6-1B: LIBRERÍA TÉCNICA 0-LOOKAHEAD + SANDBOX DUAL
   Archivo: modules/sv5-l61-ind-config-sandbox.js
   Versión: vL6-1.1 (Fix SV5IndicatorEngine.compile({bars}) + canvasOps + Float64Array)
   ============================================================================ */
(function (global) {
  'use strict';

  function makeTechLib(bars) {
    const n = bars.length;
    const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n);
    const close = new Float64Array(n), volume = new Float64Array(n), time = new Array(n);
    const hl2 = new Float64Array(n), hlc3 = new Float64Array(n), ohlc4 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      open[i] = b.open; high[i] = b.high; low[i] = b.low; close[i] = b.close;
      volume[i] = b.volume || 0; time[i] = b.time;
      hl2[i] = (b.high + b.low) * 0.5;
      hlc3[i] = (b.high + b.low + b.close) / 3;
      ohlc4[i] = (b.open + b.high + b.low + b.close) * 0.25;
    }
    const toSrc = (s) => (s && typeof s.length === 'number') ? s : close;
    const normA = (a, b, d) => (typeof a === 'number') ? [close, Math.max(1, Math.round(a))] : [toSrc(a), Math.max(1, Math.round(b || d || 14))];
    const nz = (v, f) => (Number.isFinite(v) ? v : (f || 0));

    function sma(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN);
      let sum = 0;
      for (let i = 0; i < n; i++) { sum += src[i]; if (i >= len) sum -= src[i - len]; if (i >= len - 1) out[i] = sum / len; }
      return out;
    }
    function ema(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN), k = 2 / (len + 1);
      let prev = NaN;
      for (let i = 0; i < n; i++) {
        const v = src[i]; if (!Number.isFinite(v)) continue;
        prev = Number.isFinite(prev) ? (v * k + prev * (1 - k)) : v;
        if (i >= len - 1) out[i] = prev;
      }
      return out;
    }
    function wma(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN), den = (len * (len + 1)) / 2;
      for (let i = len - 1; i < n; i++) { let s = 0; for (let j = 0; j < len; j++) s += src[i - j] * (len - j); out[i] = s / den; }
      return out;
    }
    function rma(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN);
      let prev = NaN;
      for (let i = 0; i < n; i++) {
        const v = src[i]; if (!Number.isFinite(v)) continue;
        prev = Number.isFinite(prev) ? ((prev * (len - 1) + v) / len) : v;
        if (i >= len - 1) out[i] = prev;
      }
      return out;
    }
    function rsi(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN);
      let ag = 0, al = 0;
      for (let i = 1; i < n; i++) {
        const d = src[i] - src[i - 1], g = d > 0 ? d : 0, l = d < 0 ? -d : 0;
        if (i <= len) { ag += g; al += l; if (i === len) { ag /= len; al /= len; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } }
        else { ag = (ag * (len - 1) + g) / len; al = (al * (len - 1) + l) / len; out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); }
      }
      return out;
    }
    function atr(lenIn) {
      const len = Math.max(1, Math.round(lenIn || 14)), out = new Float64Array(n).fill(NaN);
      let prev = NaN;
      for (let i = 0; i < n; i++) {
        const tr = i === 0 ? (high[i] - low[i]) : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
        prev = Number.isFinite(prev) ? ((prev * (len - 1) + tr) / len) : tr;
        if (i >= len - 1) out[i] = prev;
      }
      return out;
    }
    function stdev(a, b) {
      const [src, len] = normA(a, b, 20), m = sma(src, len), out = new Float64Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { let s = 0; for (let j = 0; j < len; j++) { const d = src[i - j] - m[i]; s += d * d; } out[i] = Math.sqrt(s / len); }
      return out;
    }
    function bb(a, b, c) {
      let src = close, len = 20, mult = 2;
      if (typeof a === 'number') { len = Math.max(2, Math.round(a)); mult = Number.isFinite(b) ? b : 2; }
      else { src = toSrc(a); len = Math.max(2, Math.round(b || 20)); mult = Number.isFinite(c) ? c : 2; }
      const mid = sma(src, len), sd = stdev(src, len), upper = new Float64Array(n).fill(NaN), lower = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) if (Number.isFinite(mid[i]) && Number.isFinite(sd[i])) { upper[i] = mid[i] + sd[i] * mult; lower[i] = mid[i] - sd[i] * mult; }
      return { upper, middle: mid, mid, basis: mid, lower };
    }
    function macd(a, b, c, d) {
      let src = close, f = 12, s = 26, sg = 9;
      if (typeof a === 'number') { f = a; s = b || 26; sg = c || 9; } else { src = toSrc(a); f = b || 12; s = c || 26; sg = d || 9; }
      const ef = ema(src, f), es = ema(src, s), line = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) if (Number.isFinite(ef[i]) && Number.isFinite(es[i])) line[i] = ef[i] - es[i];
      const signal = ema(line, sg), hist = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) if (Number.isFinite(line[i]) && Number.isFinite(signal[i])) hist[i] = line[i] - signal[i];
      return { macd: line, line, signal, hist, histogram: hist };
    }
    function highest(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { let mx = -Infinity; for (let j = 0; j < len; j++) if (src[i - j] > mx) mx = src[i - j]; out[i] = mx; }
      return out;
    }
    function lowest(a, b) {
      const [src, len] = normA(a, b, 14), out = new Float64Array(n).fill(NaN);
      for (let i = len - 1; i < n; i++) { let mn = Infinity; for (let j = 0; j < len; j++) if (src[i - j] < mn) mn = src[i - j]; out[i] = mn; }
      return out;
    }
    function stoch(kLen, dLen) {
      const kl = Math.max(2, Math.round(kLen || 14)), dl = Math.max(1, Math.round(dLen || 3));
      const hh = highest(high, kl), ll = lowest(low, kl), k = new Float64Array(n).fill(NaN);
      for (let i = kl - 1; i < n; i++) { const rng = hh[i] - ll[i]; k[i] = rng > 0 ? ((close[i] - ll[i]) / rng) * 100 : 50; }
      return { k, d: sma(k, dl) };
    }
    const crossover = (a, b, i) => {
      if (i < 1) return false;
      const a0 = typeof a === 'number' ? a : a[i], a1 = typeof a === 'number' ? a : a[i - 1];
      const b0 = typeof b === 'number' ? b : b[i], b1 = typeof b === 'number' ? b : b[i - 1];
      return Number.isFinite(a0) && Number.isFinite(a1) && Number.isFinite(b0) && Number.isFinite(b1) && a1 <= b1 && a0 > b0;
    };
    const crossunder = (a, b, i) => {
      if (i < 1) return false;
      const a0 = typeof a === 'number' ? a : a[i], a1 = typeof a === 'number' ? a : a[i - 1];
      const b0 = typeof b === 'number' ? b : b[i], b1 = typeof b === 'number' ? b : b[i - 1];
      return Number.isFinite(a0) && Number.isFinite(a1) && Number.isFinite(b0) && Number.isFinite(b1) && a1 >= b1 && a0 < b0;
    };
    return { open, high, low, close, volume, time, hl2, hlc3, ohlc4, nz, sma, ema, wma, rma, rsi, atr, stdev, bb, macd, stoch, highest, lowest, crossover, crossunder };
  }

  function classifyColor(col) {
    if (!col || typeof col !== 'string') return 0;
    const s = col.trim().toLowerCase();
    if (!s || s === 'transparent' || s === 'none') return 0;
    let r = -1, g = -1, b = -1, a = 1;
    const hx = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
    if (hx) {
      const h = hx[1];
      if (h.length === 3) { r = parseInt(h[0] + h[0], 16); g = parseInt(h[1] + h[1], 16); b = parseInt(h[2] + h[2], 16); }
      else { r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255; }
    } else {
      const rg = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(s);
      if (rg) { r = +rg[1]; g = +rg[2]; b = +rg[3]; a = rg[4] !== undefined ? +rg[4] : 1; }
    }
    if (r >= 0) {
      if (a <= 0.02) return 0;
      if (g > r * 1.25 && g >= b * 0.88 && g >= 90) return 1;
      if (r > g * 1.35 && r >= 130) return -1;
      return 0;
    }
    if (/green|lime|teal|emerald|mint|spring/i.test(s)) return 1;
    if (/red|rose|crimson|maroon|coral|magenta|fuchsia/i.test(s)) return -1;
    return 0;
  }

  function extractSignalsFromTVCompiled(comp, bars) {
    if (!comp || typeof comp !== 'object' || !Array.isArray(bars) || !bars.length) return [];
    const n = bars.length, sigs = [], used = new Set();
    const pushS = (idx, dir, reason) => {
      if (Number.isInteger(idx) && idx >= 5 && idx < n - 2 && !used.has(idx) && (dir === 1 || dir === -1)) {
        used.add(idx); sigs.push({ index: idx, dir, reason });
      }
    };
    const bullRe = /\b(buy|long|bull|up|demand|alcista|compra)\b|▲|⬆|↑|🟢/i;
    const bearRe = /\b(sell|short|bear|down|supply|bajista|venta)\b|▼|⬇|↓|🔴/i;
    const structRe = /\b(choch|bos|msb|mss|sweep|liq|ob|fvg)\b/i;

    const ops = Array.isArray(comp.canvasOps) ? comp.canvasOps : [];
    const shapes = ops.filter((o) => o && o.type === 'shape').concat(comp.shapes || comp.markers || []);
    const labels = ops.filter((o) => o && o.type === 'label').concat(comp.labels || []);
    const boxes = ops.filter((o) => o && o.type === 'box').concat(comp.boxes || []);
    const fills = ops.filter((o) => o && o.type === 'fill');

    // 1) Señales explícitas plotShape (incluye op.indices[] nativo de SV5IndicatorEngine)
    for (let k = 0; k < shapes.length; k++) {
      const s = shapes[k]; if (!s) continue;
      const txt = String(s.text || s.title || s.label || ''), shp = String(s.shape || s.style || s.location || s.position || '');
      let dir = bullRe.test(txt) ? 1 : (bearRe.test(txt) ? -1 : 0);
      if (!dir && /arrowUp|triangleUp|labelUp|belowBar/i.test(shp)) dir = 1;
      else if (!dir && /arrowDown|triangleDown|labelDown|aboveBar/i.test(shp)) dir = -1;
      if (!dir) dir = classifyColor(s.color) || classifyColor(s.textColor);
      if (!dir) continue;
      if (Array.isArray(s.indices)) { for (let j = 0; j < s.indices.length; j++) pushS(s.indices[j], dir, 'tv_shape'); }
      else { pushS(Number.isInteger(s.idx) ? s.idx : (Number.isInteger(s.index) ? s.index : (Number.isInteger(s.barIndex) ? s.barIndex : -1)), dir, 'tv_shape'); }
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    // 2) Labels (Buy/Sell/CHoCH/BoS/MSB por texto o color)
    for (let k = 0; k < labels.length; k++) {
      const lb = labels[k]; if (!lb) continue;
      const idx = Number.isInteger(lb.idx) ? lb.idx : (Number.isInteger(lb.index) ? lb.index : (Number.isInteger(lb.x) ? lb.x : -1));
      const txt = String(lb.text || '');
      let dir = bullRe.test(txt) ? 1 : (bearRe.test(txt) ? -1 : 0);
      if (!dir && structRe.test(txt)) dir = classifyColor(lb.textColor) || classifyColor(lb.color);
      if (dir) pushS(idx, dir, 'tv_label');
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    // 3) Cajas (Order Blocks / FVG / Zonas de Liquidez)
    for (let k = 0; k < boxes.length; k++) {
      const bx = boxes[k]; if (!bx) continue;
      const x1 = Number.isInteger(bx.startIdx) ? bx.startIdx : (Number.isInteger(bx.x1) ? bx.x1 : (Number.isInteger(bx.left) ? bx.left : -1));
      const x2 = Number.isInteger(bx.endIdx) ? bx.endIdx : (Number.isInteger(bx.x2) ? bx.x2 : Math.min(n - 1, x1 + 60));
      const y1 = +(bx.top !== undefined ? bx.top : bx.y1), y2 = +(bx.bottom !== undefined ? bx.bottom : bx.y2);
      if (x1 < 0 || !Number.isFinite(y1) || !Number.isFinite(y2)) continue;
      const hi = Math.max(y1, y2), lo = Math.min(y1, y2), txt = String(bx.text || '');
      const dir = bullRe.test(txt) ? 1 : (bearRe.test(txt) ? -1 : (classifyColor(bx.bgColor || bx.bgcolor) || classifyColor(bx.borderColor || bx.color)));
      if (!dir) continue;
      for (let i = x1 + 1; i <= Math.min(x2, n - 2); i++) {
        const b = bars[i];
        if (dir === 1 && b.low <= hi && b.close >= lo && b.close > b.open) { pushS(i, 1, 'tv_box'); break; }
        if (dir === -1 && b.high >= lo && b.close <= hi && b.close < b.open) { pushS(i, -1, 'tv_box'); break; }
      }
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    // 4) Cambios de color por barra en plots de tendencia o fills (Market Bias / Supertrend)
    const colorArrays = [];
    for (let k = 0; k < (comp.plots || []).length; k++) {
      const pl = comp.plots[k];
      if (pl && pl.opts && Array.isArray(pl.opts.color) && pl.opts.color.length >= 20) colorArrays.push(pl.opts.color);
    }
    for (let k = 0; k < fills.length; k++) if (fills[k] && Array.isArray(fills[k].color) && fills[k].color.length >= 20) colorArrays.push(fills[k].color);
    for (let k = 0; k < colorArrays.length && sigs.length < 8; k++) {
      const ca = colorArrays[k]; let prev = 0;
      for (let i = 10; i < Math.min(ca.length, n - 2); i++) {
        const d = classifyColor(ca[i]);
        if (d && prev && d !== prev) pushS(i, d, 'tv_color_flip');
        if (d) prev = d;
      }
    }
    if (sigs.length >= 8) return sigs.sort((a, b) => a.index - b.index);

    // 5) Fallback por series numéricas (soporta Array y Float64Array/TypedArray)
    const series = [], allPlots = (comp.plots || []).concat(comp.hists || []);
    for (let k = 0; k < allPlots.length; k++) {
      const pl = allPlots[k], arr = pl && (pl.series || pl.values || pl.data);
      if (!arr || (!Array.isArray(arr) && !ArrayBuffer.isView(arr)) || arr.length < 20) continue;
      const vals = new Float64Array(n).fill(NaN); let mn = Infinity, mx = -Infinity, cnt = 0;
      for (let i = 0; i < arr.length && i < n; i++) {
        const raw = arr[i], v = (raw && typeof raw === 'object') ? +raw.value : +raw;
        if (Number.isFinite(v)) { vals[i] = v; if (v < mn) mn = v; if (v > mx) mx = v; cnt++; }
      }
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
    if (typeof tech === 'string') { mode = tech; tech = null; }
    if (!Array.isArray(bars) || !bars.length) return { ok: false, error: 'Sin velas para evaluar.', signals: [] };
    if (!tech || !tech.close) tech = makeTechLib(bars);

    if ((mode === 'tv_indicator' || mode === 'hybrid') && global.SV5IndicatorEngine && typeof global.SV5IndicatorEngine.compile === 'function') {
      try {
        const comp = global.SV5IndicatorEngine.compile(code, { bars });
        if (comp && comp.ok) {
          const tvSigs = extractSignalsFromTVCompiled(comp, bars);
          if (tvSigs.length || mode === 'tv_indicator') {
            return { ok: true, signals: tvSigs, source: 'SV5IndicatorEngine', compileMs: comp.compileMs || 0 };
          }
        } else if (mode === 'tv_indicator' && comp && comp.error) {
          return { ok: false, error: String(comp.error), signals: [] };
        }
      } catch (err) {
        if (mode === 'tv_indicator') return { ok: false, error: err && err.message ? err.message : String(err), signals: [] };
      }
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
    const input = Object.assign((d) => d, {
      int: (d) => d, float: (d) => d, bool: (d) => d, string: (d) => d, color: (d) => d,
      session: (d) => d, timeframe: (d) => d, source: (d) => d, symbol: (d) => d, text_area: (d) => d, price: (d) => d, time: (d) => d
    });
    const ta = {
      sma: tech.sma, ema: tech.ema, wma: tech.wma, rma: tech.rma, rsi: tech.rsi, atr: tech.atr, stdev: tech.stdev,
      bb: tech.bb, macd: tech.macd, stoch: tech.stoch, highest: tech.highest, lowest: tech.lowest,
      crossover: tech.crossover, crossunder: tech.crossunder
    };
    const noop = () => {};
    try {
      let prep = code;
      if (mode === 'stratscript' && typeof global.preprocessStrategyCode === 'function') {
        try { prep = global.preprocessStrategyCode(code); } catch (_) { prep = code; }
      }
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
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err), signals: [] };
    }
    if (signals.length) return { ok: true, signals: signals.sort((a, b) => a.index - b.index), source: 'sandbox_strategy' };
    return { ok: true, signals: extractSignalsFromTVCompiled({ plots, shapes, labels, boxes }, bars), source: 'sandbox_tv' };
  }

  global.SV5M3IndConfigSandbox = {
    __loaded: true,
    version: 'vL6-1.1',
    makeTechLib,
    classifyColor,
    extractSignalsFromTVCompiled,
    runSandboxCode
  };
  console.log('[SV5 L6-1B Sandbox] Librería Técnica 0-Lookahead + Ejecutor Dual cargado (vL6-1.1 · TV canvasOps+Float64Array).');
})(window);
// FIN sv5-l61-ind-config-sandbox.js