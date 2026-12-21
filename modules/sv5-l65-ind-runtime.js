/* ============================================================================
 * STRATVIEW-5 — MÓDULO L6-5.1: RUNTIME EXTENDIDO, SANDBOX & CARPETA INDICADORES
 * Archivo: modules/sv5-l65-ind-runtime.js
 * Versión: vL6-5.5 (Dataset más largo en Sandbox 2500 velas + validador 2D plotTable + paridad 1:1)
 * ============================================================================ */
(function (global) {
  'use strict';

  const VERSION = 'vL6-5.5';
  const CUSTOM_LIB_KEY = 'sv5_l65_custom_indicators_v1';

  function getBars(maxBars) {
    const cands = [];
    try { if (typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles) && rawMT5Candles.length) cands.push(rawMT5Candles); } catch (_) {}
    try { if (typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles) && originalFullCandles.length) cands.push(originalFullCandles); } catch (_) {}
    try { if (typeof allCandles !== 'undefined' && Array.isArray(allCandles) && allCandles.length) cands.push(allCandles); } catch (_) {}
    try { const b = global.SV5M3IndConfigParams?.getBacktestCandles?.(); if (Array.isArray(b) && b.length) cands.push(b); } catch (_) {}
    if (!cands.length) return [];
    cands.sort((a, b) => b.length - a.length);
    const raw = cands[0];
    const cap = Number(maxBars) > 0 ? Math.min(raw.length, Number(maxBars)) : raw.length;
    return cap < raw.length ? raw.slice(raw.length - cap) : raw;
  }

  function makeExtLib(bars) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n);
    const close = new Float64Array(n), volume = new Float64Array(n), time = new Array(n);
    const hl2 = new Float64Array(n), hlc3 = new Float64Array(n), ohlc4 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const b = bars[i] || {}, o = +b.open, h = +b.high, l = +b.low, c = +b.close;
      open[i] = o; high[i] = h; low[i] = l; close[i] = c;
      volume[i] = +(b.volume || b.tick_volume || 0) || 0; time[i] = b.time;
      hl2[i] = (h + l) * 0.5; hlc3[i] = (h + l + c) / 3; ohlc4[i] = (o + h + l + c) * 0.25;
    }
    const toArr = (s) => (s && typeof s.length === 'number') ? s : close;
    const nz = (v, f) => (Number.isFinite(v) ? v : (f !== undefined ? f : 0));
    const na = (v) => !Number.isFinite(v);
    const shift = (src, k) => {
      const s = toArr(src), off = Math.max(0, Math.floor(k || 0)), out = new Float64Array(n).fill(NaN);
      for (let i = off; i < n; i++) out[i] = s[i - off];
      return out;
    };
    const sma = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      let sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        if (Number.isFinite(s[i])) { sum += s[i]; cnt++; }
        if (i >= p && Number.isFinite(s[i - p])) { sum -= s[i - p]; cnt--; }
        if (i >= p - 1 && cnt === p) out[i] = sum / p;
      }
      return out;
    };
    const ema = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), k = 2 / (p + 1), out = new Float64Array(n).fill(NaN);
      let prev = NaN;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(s[i])) continue;
        prev = Number.isFinite(prev) ? (s[i] * k + prev * (1 - k)) : s[i];
        out[i] = prev;
      }
      return out;
    };
    const rma = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), a = 1 / p, out = new Float64Array(n).fill(NaN);
      let prev = NaN, sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(s[i])) continue;
        if (!Number.isFinite(prev)) { sum += s[i]; cnt++; if (cnt === p) { prev = sum / p; out[i] = prev; } }
        else { prev = a * s[i] + (1 - a) * prev; out[i] = prev; }
      }
      return out;
    };
    const wma = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), den = (p * (p + 1)) / 2, out = new Float64Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) {
        let sum = 0, ok = true;
        for (let j = 0; j < p; j++) { const v = s[i - j]; if (!Number.isFinite(v)) { ok = false; break; } sum += v * (p - j); }
        if (ok) out[i] = sum / den;
      }
      return out;
    };
    const hma = (src, len) => {
      const p = Math.max(2, Math.floor(len || 14)), w1 = wma(src, Math.max(1, Math.floor(p / 2))), w2 = wma(src, p), d = new Float64Array(n);
      for (let i = 0; i < n; i++) d[i] = 2 * w1[i] - w2[i];
      return wma(d, Math.max(1, Math.round(Math.sqrt(p))));
    };
    const dema = (src, len) => { const e1 = ema(src, len), e2 = ema(e1, len), o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = 2 * e1[i] - e2[i]; return o; };
    const tema = (src, len) => { const e1 = ema(src, len), e2 = ema(e1, len), e3 = ema(e2, len), o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = 3 * (e1[i] - e2[i]) + e3[i]; return o; };
    const vwma = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) {
        let num = 0, den = 0;
        for (let j = 0; j < p; j++) { const v = s[i - j], vol = volume[i - j] || 1; if (Number.isFinite(v)) { num += v * vol; den += vol; } }
        if (den > 0) out[i] = num / den;
      }
      return out;
    };
    const tr = () => {
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const hl = high[i] - low[i];
        out[i] = i === 0 ? hl : Math.max(hl, Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
      }
      return out;
    };
    const atr = (len) => rma(tr(), len || 14);
    const rsi = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), up = new Float64Array(n), dn = new Float64Array(n);
      for (let i = 1; i < n; i++) { const d = s[i] - s[i - 1]; up[i] = d > 0 ? d : 0; dn[i] = d < 0 ? -d : 0; }
      const ru = rma(up, p), rd = rma(dn, p), out = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) if (Number.isFinite(ru[i]) && Number.isFinite(rd[i])) out[i] = rd[i] === 0 ? 100 : (100 - 100 / (1 + ru[i] / rd[i]));
      return out;
    };
    const stdev = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 20)), m = sma(s, p), out = new Float64Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) {
        if (!Number.isFinite(m[i])) continue;
        let ss = 0; for (let j = 0; j < p; j++) { const d = s[i - j] - m[i]; ss += d * d; }
        out[i] = Math.sqrt(ss / p);
      }
      return out;
    };
    const highest = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { let mx = -Infinity; for (let j = Math.max(0, i - p + 1); j <= i; j++) if (s[j] > mx) mx = s[j]; if (mx > -Infinity) out[i] = mx; }
      return out;
    };
    const lowest = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { let mn = Infinity; for (let j = Math.max(0, i - p + 1); j <= i; j++) if (s[j] < mn) mn = s[j]; if (mn < Infinity) out[i] = mn; }
      return out;
    };
    const highestbars = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { let mx = -Infinity, off = 0; for (let j = 0; j < p && i - j >= 0; j++) if (s[i - j] > mx) { mx = s[i - j]; off = -j; } out[i] = off; }
      return out;
    };
    const lowestbars = (src, len) => {
      const s = toArr(src), p = Math.max(1, Math.floor(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { let mn = Infinity, off = 0; for (let j = 0; j < p && i - j >= 0; j++) if (s[i - j] < mn) { mn = s[i - j]; off = -j; } out[i] = off; }
      return out;
    };
    const pivothigh = (src, lb, rb) => {
      const s = toArr(src), L = Math.max(1, Math.floor(lb || 5)), R = Math.max(1, Math.floor(rb || L)), out = new Float64Array(n).fill(NaN);
      for (let i = L + R; i < n; i++) {
        const c = i - R, v = s[c]; if (!Number.isFinite(v)) continue;
        let ok = true; for (let j = c - L; j <= c + R; j++) if (j !== c && s[j] >= v) { ok = false; break; }
        if (ok) out[i] = v;
      }
      return out;
    };
    const pivotlow = (src, lb, rb) => {
      const s = toArr(src), L = Math.max(1, Math.floor(lb || 5)), R = Math.max(1, Math.floor(rb || L)), out = new Float64Array(n).fill(NaN);
      for (let i = L + R; i < n; i++) {
        const c = i - R, v = s[c]; if (!Number.isFinite(v)) continue;
        let ok = true; for (let j = c - L; j <= c + R; j++) if (j !== c && s[j] <= v) { ok = false; break; }
        if (ok) out[i] = v;
      }
      return out;
    };
    const change = (src, len) => { const s = toArr(src), k = Math.max(1, Math.floor(len || 1)), o = new Float64Array(n).fill(NaN); for (let i = k; i < n; i++) o[i] = s[i] - s[i - k]; return o; };
    const rising = (src, len) => { const s = toArr(src), k = Math.max(1, Math.floor(len || 1)), o = new Uint8Array(n); for (let i = k; i < n; i++) { let ok = true; for (let j = 1; j <= k; j++) if (!(s[i] > s[i - j])) { ok = false; break; } o[i] = ok ? 1 : 0; } return o; };
    const falling = (src, len) => { const s = toArr(src), k = Math.max(1, Math.floor(len || 1)), o = new Uint8Array(n); for (let i = k; i < n; i++) { let ok = true; for (let j = 1; j <= k; j++) if (!(s[i] < s[i - j])) { ok = false; break; } o[i] = ok ? 1 : 0; } return o; };
    const crossover = (a, b) => {
      const sa = toArr(a), numB = typeof b === 'number', sb = numB ? null : toArr(b), o = new Uint8Array(n);
      for (let i = 1; i < n; i++) if (sa[i - 1] <= (numB ? b : sb[i - 1]) && sa[i] > (numB ? b : sb[i])) o[i] = 1;
      return o;
    };
    const crossunder = (a, b) => {
      const sa = toArr(a), numB = typeof b === 'number', sb = numB ? null : toArr(b), o = new Uint8Array(n);
      for (let i = 1; i < n; i++) if (sa[i - 1] >= (numB ? b : sb[i - 1]) && sa[i] < (numB ? b : sb[i])) o[i] = 1;
      return o;
    };
    const valuewhen = (cond, src, occ) => {
      const s = toArr(src), k = Math.max(0, Math.floor(occ || 0)), hits = [], o = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) { if (cond && cond[i]) hits.push(s[i]); if (hits.length > k) o[i] = hits[hits.length - 1 - k]; }
      return o;
    };
    const barssince = (cond) => {
      const o = new Float64Array(n).fill(NaN); let last = -1;
      for (let i = 0; i < n; i++) { if (cond && cond[i]) last = i; if (last >= 0) o[i] = i - last; }
      return o;
    };
    const cum = (src) => { const s = toArr(src), o = new Float64Array(n); let acc = 0; for (let i = 0; i < n; i++) { acc += nz(s[i], 0); o[i] = acc; } return o; };
    const vwap = () => {
      const o = new Float64Array(n); let pv = 0, vSum = 0, lastDay = null;
      for (let i = 0; i < n; i++) {
        const t = time[i], day = typeof t === 'number' ? Math.floor(t / 86400) : String(t || '').slice(0, 10);
        if (day !== lastDay) { pv = 0; vSum = 0; lastDay = day; }
        const vol = volume[i] || 1; pv += hlc3[i] * vol; vSum += vol;
        o[i] = vSum > 0 ? pv / vSum : hlc3[i];
      }
      return o;
    };
    const supertrend = (mult, len) => {
      const m = Number(mult) || 3, a = atr(len || 10), line = new Float64Array(n).fill(NaN), dir = new Int8Array(n);
      let up = NaN, dn = NaN, trnd = 1;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(a[i])) continue;
        const bu = hl2[i] - m * a[i], bd = hl2[i] + m * a[i];
        up = (i > 0 && Number.isFinite(up) && close[i - 1] > up) ? Math.max(bu, up) : bu;
        dn = (i > 0 && Number.isFinite(dn) && close[i - 1] < dn) ? Math.min(bd, dn) : bd;
        if (trnd === -1 && close[i] > dn) trnd = 1; else if (trnd === 1 && close[i] < up) trnd = -1;
        dir[i] = trnd; line[i] = trnd === 1 ? up : dn;
      }
      return { line, dir };
    };
    return {
      n, open, high, low, close, volume, time, hl2, hlc3, ohlc4,
      nz, na, shift, sma, ema, rma, wma, hma, dema, tema, vwma,
      tr, atr, rsi, stdev, highest, lowest, highestbars, lowestbars,
      pivothigh, pivotlow, change, rising, falling, crossover, crossunder,
      valuewhen, barssince, cum, vwap, supertrend
    };
  }

  function extractSignalsFromCompiled(compiled) {
    const buySet = new Set(), sellSet = new Set();
    const ops = Array.isArray(compiled?.canvasOps) ? compiled.canvasOps : [];
    let shapeCount = 0, labelCount = 0, lineCount = 0, boxCount = 0, fillCount = 0, bgCount = 0;
    for (const op of ops) {
      if (!op) continue;
      if (op.type === 'label') { labelCount++; continue; }
      if (op.type === 'line') { lineCount++; continue; }
      if (op.type === 'box') { boxCount++; continue; }
      if (op.type === 'fill') { fillCount++; continue; }
      if (op.type === 'bg') { bgCount++; continue; }
      if (op.type !== 'shape' || !Array.isArray(op.indices)) continue;
      shapeCount += op.indices.length;
      const st = String(op.style || '').toLowerCase(), loc = String(op.location || '').toLowerCase();
      const txt = String(op.text || '').toLowerCase(), col = String(op.color || '').toLowerCase();
      const isBuy = st.includes('up') || loc === 'belowbar' || /\b(buy|long|bull|compra)\b/.test(txt) || /10b981|22c55e|34d399|00e676/.test(col);
      const isSell = st.includes('down') || loc === 'abovebar' || /\b(sell|short|bear|venta)\b/.test(txt) || /ef4444|f43f5e|dc2626|ff5252/.test(col);
      for (const idx of op.indices) { if (isBuy && !isSell) buySet.add(idx); else if (isSell && !isBuy) sellSet.add(idx); }
    }
    const buyIdx = Array.from(buySet).sort((a, b) => a - b);
    const sellIdx = Array.from(sellSet).sort((a, b) => a - b);
    return { buyIdx, sellIdx, buyCount: buyIdx.length, sellCount: sellIdx.length, shapeCount, labelCount, lineCount, boxCount, fillCount, bgCount };
  }

  function validateIndicator(code, opts) {
    const src = String(code || '').trim();
    if (!src) return { ok: false, stage: 'empty', error: 'Código vacío.', health: 'ERROR' };
    const bars = (opts && Array.isArray(opts.bars) && opts.bars.length) ? opts.bars : getBars(opts?.maxBars || 2500);
    if (!bars.length) return { ok: false, stage: 'bars', error: 'Sin velas cargadas para validar.', health: 'ERROR' };
    if (!global.SV5IndicatorEngine?.compile) return { ok: false, stage: 'engine', error: 'SV5IndicatorEngine no disponible.', health: 'ERROR' };
    const res = global.SV5IndicatorEngine.compile(src, { name: opts?.name || 'Indicador L6-5', bars, overrides: opts?.overrides || {} });
    if (!res || !res.ok) return { ok: false, stage: res?.stage || 'compile', error: res?.error || 'Error desconocido al compilar.', health: 'ERROR', compileMs: res?.compileMs || 0 };
    if (Array.isArray(res.tables) && res.tables.some((tb) => !tb || !Array.isArray(tb.rows) || tb.rows.some((r) => !Array.isArray(r)))) {
      return { ok: false, stage: 'table', error: 'plotTable(pos, rows) exige un array 2D de filas (ej. [["WIN","80"], ["LOSS","59"]]), no objetos sueltos.', health: 'ERROR', compileMs: Number(res.compileMs || 0) };
    }
    const sig = extractSignalsFromCompiled(res);
    const plotCount = Array.isArray(res.plots) ? res.plots.length : 0;
    const hlineCount = Array.isArray(res.hlines) ? res.hlines.length : 0;
    const tableCount = Array.isArray(res.tables) ? res.tables.length : 0;
    const inputCount = Array.isArray(res.inputDefs) ? res.inputDefs.length : 0;
    const chartVisualCount = plotCount + hlineCount + sig.shapeCount + sig.labelCount + sig.lineCount + sig.boxCount + sig.fillCount;
    const visualCount = chartVisualCount + tableCount;
    const compileMs = Number(res.compileMs || 0);
    const hasNestedSeriesCall = /\b(?:pivothigh|pivotlow|ema|sma|rma|wma|hma|atr|rsi|stdev|highest|lowest|supertrend)\s*\([^)]*\)\s*\[\s*\w+\s*\]/.test(src);
    const slowLoop = compileMs > 250 || hasNestedSeriesCall;
    const health = chartVisualCount === 0 ? 'WARN_EMPTY' : (slowLoop ? 'WARN_SLOW' : 'OK');
    return {
      ok: true, stage: 'ok', error: null, health, slowLoop, hasNestedSeriesCall,
      compileMs, barCount: bars.length,
      title: res.indicatorMeta?.title || opts?.name || 'Indicador L6-5',
      overlay: res.indicatorMeta?.overlay !== false,
      inputCount, plotCount, hlineCount, tableCount, chartVisualCount, visualCount,
      shapeCount: sig.shapeCount, labelCount: sig.labelCount, lineCount: sig.lineCount,
      boxCount: sig.boxCount, fillCount: sig.fillCount,
      buyCount: sig.buyCount, sellCount: sig.sellCount, buyIdx: sig.buyIdx, sellIdx: sig.sellIdx,
      summary: res.summary || '', compiled: res
    };
  }

  function loadCustomLib() {
    try { const arr = JSON.parse(localStorage.getItem(CUSTOM_LIB_KEY) || '[]'); return Array.isArray(arr) ? arr : []; }
    catch (_) { return []; }
  }
  function saveCustomLib(arr) {
    try { localStorage.setItem(CUSTOM_LIB_KEY, JSON.stringify(Array.isArray(arr) ? arr.slice(0, 80) : [])); } catch (_) {}
  }

  function listLibraryIndicators() {
    const out = [], seenIds = new Set(), seenNames = new Set();
    const pushItem = (it, source) => {
      if (!it || !it.code || !String(it.code).trim()) return;
      const code = String(it.code), name = String(it.name || it.title || 'Indicador TV').trim();
      const id = String(it.id || `${source}_${out.length}`), nKey = name.toLowerCase();
      if (seenIds.has(id) || (source !== 'folder' && seenNames.has(nKey))) return;
      seenIds.add(id); seenNames.add(nKey);
      out.push({
        id, name, code, source, lines: Number(it.lines) || code.split(/\r?\n/).length,
        isFusion: /\[SV5-L65-FUSION\]|FUSI[ÓO]N DE INDICADORES/i.test(code),
        savedAt: it.updatedAt || it.savedAt || it.createdAt || Date.now()
      });
    };
    try { const items = global.SV5ScriptFolders?.getItems?.('indicators'); if (Array.isArray(items)) items.forEach((it) => pushItem(it, 'folder')); } catch (_) {}
    loadCustomLib().forEach((it) => pushItem(it, 'l65'));
    return out;
  }

  async function saveIndicatorToLibrary(name, code) {
    const cleanName = String(name || 'Indicador L6-5').trim().slice(0, 80) || 'Indicador L6-5';
    const cleanCode = String(code || '').trim();
    if (!cleanCode) return { ok: false, error: 'Código vacío.' };
    const now = Date.now(), lines = cleanCode.split(/\r?\n/).length, chars = cleanCode.length;
    let savedToFolder = false, updated = false, folderError = null;
    let savedId = 'ind_' + now + '_' + Math.random().toString(36).slice(2, 7);
    const sf = global.SV5ScriptFolders;
    if (sf && typeof sf.saveItem === 'function') {
      try {
        const current = typeof sf.getItems === 'function' ? (sf.getItems('indicators') || []) : [];
        const existing = Array.isArray(current)
          ? current.find((x) => x && String(x.name || '').trim().toLowerCase() === cleanName.toLowerCase()) : null;
        if (existing && existing.id) { savedId = String(existing.id); updated = true; }
        const record = { id: savedId, name: cleanName, code: cleanCode, lines, chars, createdAt: existing?.createdAt || now, updatedAt: now };
        await sf.saveItem('indicators', record);
        if (typeof sf.refreshAll === 'function') { try { await sf.refreshAll(); } catch (_) {} }
        savedToFolder = true;
      } catch (err) { folderError = err?.message || String(err); }
    }
    if (savedToFolder) {
      saveCustomLib(loadCustomLib().filter((x) => String(x?.name || '').trim().toLowerCase() !== cleanName.toLowerCase()));
    } else {
      const lib = loadCustomLib().filter((x) => String(x?.name || '').trim().toLowerCase() !== cleanName.toLowerCase());
      lib.unshift({ id: savedId, name: cleanName, code: cleanCode, lines, chars, createdAt: now, updatedAt: now, savedAt: now });
      saveCustomLib(lib);
    }
    return { ok: true, id: savedId, name: cleanName, savedToFolder, updated, folderError, lines, chars };
  }

  function deleteCustomIndicator(id) {
    const lib = loadCustomLib(), next = lib.filter((x) => x.id !== id);
    if (next.length === lib.length) return false;
    saveCustomLib(next); return true;
  }

  function loadCodeToM3Editor(code, msg) {
    if (typeof document === 'undefined') return false;
    const ed = document.getElementById('stratscript-editor'); if (!ed) return false;
    ed.value = String(code || '');
    try { global.handleEditorInput?.(); } catch (_) {}
    try { ed.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    if (msg) { try { global.logToIdeConsole?.(msg, 'info'); } catch (_) {} }
    return true;
  }

  function mountOnChart(id, name, code) {
    if (!global.SV5IndicatorEngine?.mount) return { ok: false, error: 'SV5IndicatorEngine.mount no disponible.' };
    try { const res = global.SV5IndicatorEngine.mount(id || ('ind_' + Date.now()), name || 'Indicador L6-5', code); return { ok: res !== false, res }; }
    catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }

  global.SV5L65IndRuntime = {
    VERSION, CUSTOM_LIB_KEY, getBars, ext: makeExtLib,
    extractSignalsFromCompiled, validateIndicator,
    listLibraryIndicators, saveIndicatorToLibrary, deleteCustomIndicator,
    loadCodeToM3Editor, mountOnChart
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-runtime.js