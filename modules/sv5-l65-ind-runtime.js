/* ============================================================================
 * StratView-5 — Módulo L6-5A: Runtime Técnico Extendido + Sandbox + Biblioteca
 * Archivo: modules/sv5-l65-ind-runtime.js
 * Versión: vL6-5.0 | Compatible 1:1 con SV5IndicatorEngine, L6-1, L6-2 y M3
 * ============================================================================ */
(function (global) {
  'use strict';
  const VERSION = 'vL6-5.0', CUSTOM_LIB_KEY = 'sv5_l65_custom_indicators_v1';

  function getBars(maxBars) {
    let raw = null;
    try { if (typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles) && originalFullCandles.length) raw = originalFullCandles; } catch (_) {}
    if (!raw) { try { if (typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles) && rawMT5Candles.length) raw = rawMT5Candles; } catch (_) {} }
    if (!raw) { try { if (typeof allCandles !== 'undefined' && Array.isArray(allCandles) && allCandles.length) raw = allCandles; } catch (_) {} }
    if (!raw && global.SV5M3IndConfigParams?.getBacktestCandles) { try { raw = global.SV5M3IndConfigParams.getBacktestCandles(); } catch (_) {} }
    if (!Array.isArray(raw) || !raw.length) return [];
    const cap = Number(maxBars) > 0 ? Math.min(raw.length, Math.round(maxBars)) : raw.length, start = raw.length - cap, out = new Array(cap);
    for (let i = 0; i < cap; i++) {
      const b = raw[start + i];
      out[i] = {
        time: b.time !== undefined ? b.time : (b.t !== undefined ? b.t : i),
        open: +(b.open !== undefined ? b.open : b.o), high: +(b.high !== undefined ? b.high : b.h),
        low: +(b.low !== undefined ? b.low : b.l), close: +(b.close !== undefined ? b.close : b.c),
        volume: +(b.volume !== undefined ? b.volume : (b.tick_volume !== undefined ? b.tick_volume : (b.v || 0))) || 0
      };
    }
    return out;
  }

  function makeExtLib(bars) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n);
    const close = new Float64Array(n), volume = new Float64Array(n), time = new Array(n);
    for (let i = 0; i < n; i++) {
      const b = bars[i] || {};
      open[i] = +b.open; high[i] = +b.high; low[i] = +b.low; close[i] = +b.close;
      volume[i] = +(b.volume || b.tick_volume || 0) || 0; time[i] = b.time;
    }
    const toArr = (s) => (s && typeof s.length === 'number') ? s : close;
    const nz = (v, f) => (Number.isFinite(v) ? v : (f || 0));
    const normSL = (a, b, d) => (typeof a === 'number' ? [close, Math.max(1, Math.round(a))] : [toArr(a), Math.max(1, Math.round(b || d || 14))]);

    function shift(src, off) {
      const s = toArr(src), k = Math.max(0, Math.round(Number(off) || 0)), out = new Float64Array(n).fill(NaN);
      for (let i = k; i < n; i++) out[i] = s[i - k];
      return out;
    }
    function fixnan(src) {
      const s = toArr(src), out = new Float64Array(n).fill(NaN); let last = NaN;
      for (let i = 0; i < n; i++) { if (Number.isFinite(s[i])) last = s[i]; out[i] = last; }
      return out;
    }
    function cum(src) {
      const s = toArr(src), out = new Float64Array(n); let acc = 0;
      for (let i = 0; i < n; i++) { if (Number.isFinite(s[i])) acc += s[i]; out[i] = acc; }
      return out;
    }
    function rmaArr(src, len) {
      const l = Math.max(1, Math.round(len || 14)), out = new Float64Array(n).fill(NaN);
      let sum = 0, cnt = 0, prev = NaN;
      for (let i = 0; i < n; i++) {
        const v = src[i]; if (!Number.isFinite(v)) continue;
        if (!Number.isFinite(prev)) { sum += v; cnt++; if (cnt === l) { prev = sum / l; out[i] = prev; } }
        else { prev = (prev * (l - 1) + v) / l; out[i] = prev; }
      }
      return out;
    }
    function emaArr(src, len) {
      const l = Math.max(1, Math.round(len || 14)), out = new Float64Array(n).fill(NaN), k = 2 / (l + 1);
      let prev = NaN;
      for (let i = 0; i < n; i++) {
        const v = src[i]; if (!Number.isFinite(v)) continue;
        prev = Number.isFinite(prev) ? (v * k + prev * (1 - k)) : v;
        if (i >= l - 1) out[i] = prev;
      }
      return out;
    }
    function cci(src, len) {
      const [s, l] = normSL(src, len, 20), out = new Float64Array(n).fill(NaN);
      for (let i = l - 1; i < n; i++) {
        let sum = 0, md = 0;
        for (let j = i - l + 1; j <= i; j++) sum += s[j];
        const mean = sum / l;
        for (let j = i - l + 1; j <= i; j++) md += Math.abs(s[j] - mean);
        md /= l; out[i] = md > 1e-12 ? (s[i] - mean) / (0.015 * md) : 0;
      }
      return out;
    }
    function dmi(diLen, adxLen) {
      const dl = Math.max(1, Math.round(diLen || 14)), al = Math.max(1, Math.round(adxLen || dl));
      const trA = new Float64Array(n), pdm = new Float64Array(n), mdm = new Float64Array(n);
      for (let i = 1; i < n; i++) {
        const up = high[i] - high[i - 1], dn = low[i - 1] - low[i];
        pdm[i] = (up > dn && up > 0) ? up : 0; mdm[i] = (dn > up && dn > 0) ? dn : 0;
        trA[i] = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
      }
      const trS = rmaArr(trA, dl), pS = rmaArr(pdm, dl), mS = rmaArr(mdm, dl);
      const plusDI = new Float64Array(n).fill(NaN), minusDI = new Float64Array(n).fill(NaN), dx = new Float64Array(n).fill(NaN);
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(trS[i]) || trS[i] <= 1e-12) continue;
        plusDI[i] = 100 * pS[i] / trS[i]; minusDI[i] = 100 * mS[i] / trS[i];
        const s = plusDI[i] + minusDI[i]; dx[i] = s > 1e-12 ? (100 * Math.abs(plusDI[i] - minusDI[i]) / s) : 0;
      }
      return { plusDI, minusDI, adx: rmaArr(dx, al) };
    }
    const adx = (len) => dmi(len || 14, len || 14).adx;

    function mfi(len) {
      const l = Math.max(1, Math.round(len || 14)), out = new Float64Array(n).fill(NaN);
      const tp = new Float64Array(n), pos = new Float64Array(n), neg = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        tp[i] = (high[i] + low[i] + close[i]) / 3;
        if (i > 0) { const mf = tp[i] * Math.max(volume[i], 1); if (tp[i] > tp[i - 1]) pos[i] = mf; else if (tp[i] < tp[i - 1]) neg[i] = mf; }
      }
      for (let i = l; i < n; i++) {
        let p = 0, g = 0; for (let j = i - l + 1; j <= i; j++) { p += pos[j]; g += neg[j]; }
        out[i] = g <= 1e-12 ? 100 : (100 - 100 / (1 + p / g));
      }
      return out;
    }
    function obv() {
      const out = new Float64Array(n);
      for (let i = 1; i < n; i++) { const v = volume[i] || 1; out[i] = out[i - 1] + (close[i] > close[i - 1] ? v : (close[i] < close[i - 1] ? -v : 0)); }
      return out;
    }
    function vwap() {
      const out = new Float64Array(n).fill(NaN); let pv = 0, vv = 0, lastDay = -1;
      for (let i = 0; i < n; i++) {
        const ts = Number(time[i]), day = Number.isFinite(ts) ? Math.floor((ts > 1e12 ? ts / 1000 : ts) / 86400) : -1;
        if (day !== lastDay) { pv = 0; vv = 0; lastDay = day; }
        const v = Math.max(volume[i], 1); pv += ((high[i] + low[i] + close[i]) / 3) * v; vv += v; out[i] = pv / vv;
      }
      return out;
    }
    function sar(start, inc, maxAf) {
      const s0 = Number(start) || 0.02, step = Number(inc) || 0.02, mx = Number(maxAf) || 0.2, out = new Float64Array(n).fill(NaN);
      if (n < 2) return out;
      let bull = close[1] >= close[0], af = s0, ep = bull ? high[1] : low[1], ps = bull ? low[0] : high[0];
      out[1] = ps;
      for (let i = 2; i < n; i++) {
        ps += af * (ep - ps);
        if (bull) {
          ps = Math.min(ps, low[i - 1], low[i - 2]);
          if (low[i] < ps) { bull = false; ps = ep; ep = low[i]; af = s0; }
          else if (high[i] > ep) { ep = high[i]; af = Math.min(mx, af + step); }
        } else {
          ps = Math.max(ps, high[i - 1], high[i - 2]);
          if (high[i] > ps) { bull = true; ps = ep; ep = high[i]; af = s0; }
          else if (low[i] < ep) { ep = low[i]; af = Math.min(mx, af + step); }
        }
        out[i] = ps;
      }
      return out;
    }
    function willr(len) {
      const l = Math.max(1, Math.round(len || 14)), out = new Float64Array(n).fill(NaN);
      for (let i = l - 1; i < n; i++) {
        let hh = -Infinity, ll = Infinity;
        for (let j = i - l + 1; j <= i; j++) { if (high[j] > hh) hh = high[j]; if (low[j] < ll) ll = low[j]; }
        out[i] = (hh - ll) > 1e-12 ? (-100 * (hh - close[i]) / (hh - ll)) : -50;
      }
      return out;
    }
    function roc(src, len) {
      const [s, l] = normSL(src, len, 9), out = new Float64Array(n).fill(NaN);
      for (let i = l; i < n; i++) out[i] = Math.abs(s[i - l]) > 1e-12 ? (100 * (s[i] - s[i - l]) / s[i - l]) : 0;
      return out;
    }
    function mom(src, len) {
      const [s, l] = normSL(src, len, 10), out = new Float64Array(n).fill(NaN);
      for (let i = l; i < n; i++) out[i] = s[i] - s[i - l];
      return out;
    }
    function zlema(src, len) {
      const [s, l] = normSL(src, len, 14), lag = Math.floor((l - 1) / 2), adj = new Float64Array(n).fill(NaN);
      for (let i = lag; i < n; i++) adj[i] = 2 * s[i] - s[i - lag];
      return emaArr(adj, l);
    }
    function alma(src, len, offset, sigma) {
      const [s, l] = normSL(src, len, 9), off = Number(offset ?? 0.85), sig = Math.max(0.1, Number(sigma ?? 6));
      const m = off * (l - 1), d = l / sig, w = new Float64Array(l); let ws = 0;
      for (let k = 0; k < l; k++) { w[k] = Math.exp(-((k - m) * (k - m)) / (2 * d * d)); ws += w[k]; }
      const out = new Float64Array(n).fill(NaN);
      for (let i = l - 1; i < n; i++) { let acc = 0; for (let k = 0; k < l; k++) acc += s[i - l + 1 + k] * w[k]; out[i] = acc / ws; }
      return out;
    }
    function rising(src, len) {
      const s = toArr(src), l = Math.max(1, Math.round(len || 1)), out = new Uint8Array(n);
      for (let i = l; i < n; i++) { let ok = 1; for (let k = 0; k < l; k++) if (!(s[i - k] > s[i - k - 1])) { ok = 0; break; } out[i] = ok; }
      return out;
    }
    function falling(src, len) {
      const s = toArr(src), l = Math.max(1, Math.round(len || 1)), out = new Uint8Array(n);
      for (let i = l; i < n; i++) { let ok = 1; for (let k = 0; k < l; k++) if (!(s[i - k] < s[i - k - 1])) { ok = 0; break; } out[i] = ok; }
      return out;
    }
    function barssince(cond) {
      const out = new Float64Array(n).fill(NaN); let c = NaN;
      for (let i = 0; i < n; i++) { if (cond && cond[i]) c = 0; else if (Number.isFinite(c)) c++; out[i] = c; }
      return out;
    }
    function valuewhen(cond, src, occ) {
      const s = toArr(src), target = Math.max(0, Math.round(occ || 0)), out = new Float64Array(n).fill(NaN), hist = [];
      for (let i = 0; i < n; i++) { if (cond && cond[i]) hist.push(s[i]); if (hist.length > target) out[i] = hist[hist.length - 1 - target]; }
      return out;
    }
    function heikinAshi() {
      const haO = new Float64Array(n), haH = new Float64Array(n), haL = new Float64Array(n), haC = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        haC[i] = (open[i] + high[i] + low[i] + close[i]) * 0.25;
        haO[i] = i === 0 ? (open[0] + close[0]) * 0.5 : (haO[i - 1] + haC[i - 1]) * 0.5;
        haH[i] = Math.max(high[i], haO[i], haC[i]); haL[i] = Math.min(low[i], haO[i], haC[i]);
      }
      return { open: haO, high: haH, low: haL, close: haC };
    }
    return { shift, fixnan, cum, nz, cci, dmi, adx, mfi, obv, vwap, sar, willr, roc, mom, zlema, alma, rising, falling, barssince, valuewhen, heikinAshi };
  }

  function extractSignalsFromCompiled(compiled) {
    const buySet = new Set(), sellSet = new Set();
    for (const op of (Array.isArray(compiled?.canvasOps) ? compiled.canvasOps : [])) {
      if (!op || op.type !== 'shape' || !Array.isArray(op.indices)) continue;
      const st = String(op.style || '').toLowerCase(), loc = String(op.location || '').toLowerCase();
      const txt = String(op.text || '').toLowerCase(), col = String(op.color || '').toLowerCase();
      const isBuy = st.includes('up') || loc === 'belowbar' || /\b(buy|long|bull|compra)\b/.test(txt) || /10b981|22c55e|34d399/.test(col);
      const isSell = st.includes('down') || loc === 'abovebar' || /\b(sell|short|bear|venta)\b/.test(txt) || /f43f5e|ef4444|fb7185/.test(col);
      for (const idx of op.indices) { if (isBuy && !isSell) buySet.add(idx); else if (isSell && !isBuy) sellSet.add(idx); }
    }
    const buyIdx = Array.from(buySet).sort((a, b) => a - b), sellIdx = Array.from(sellSet).sort((a, b) => a - b);
    return { buyIdx, sellIdx, buyCount: buyIdx.length, sellCount: sellIdx.length };
  }

  function calcFiniteRatio(plots) {
    if (!Array.isArray(plots) || !plots.length) return 0;
    let total = 0, fin = 0;
    for (const p of plots) {
      const arr = p?.values || p?.data || p;
      if (!arr || typeof arr.length !== 'number') continue;
      for (let i = 0; i < arr.length; i++) { total++; if (Number.isFinite(arr[i])) fin++; }
    }
    return total ? +(fin / total).toFixed(3) : 0;
  }

  function validateIndicator(code, opts) {
    const src = String(code || '').trim();
    if (!src) return { ok: false, stage: 'empty', error: 'Código vacío.', health: 'ERROR' };
    const bars = (opts && Array.isArray(opts.bars) && opts.bars.length) ? opts.bars : getBars(opts?.maxBars || 2500);
    if (!bars.length) return { ok: false, stage: 'bars', error: 'Sin velas cargadas para validar.', health: 'ERROR' };
    if (!global.SV5IndicatorEngine?.compile) return { ok: false, stage: 'engine', error: 'SV5IndicatorEngine no disponible.', health: 'ERROR' };
    const res = global.SV5IndicatorEngine.compile(src, { name: opts?.name || 'L6-5 Test', bars, symbol: opts?.symbol || 'EURUSD', overrides: opts?.overrides || {} });
    if (!res || !res.ok) return { ok: false, stage: res?.stage || 'runtime', error: res?.error || 'Error compilando indicador.', health: 'ERROR' };
    const sigs = extractSignalsFromCompiled(res);
    const plotsCount = Array.isArray(res.plots) ? res.plots.length : 0, hlinesCount = Array.isArray(res.hlines) ? res.hlines.length : 0;
    const canvasCount = Array.isArray(res.canvasOps) ? res.canvasOps.length : 0, tablesCount = Array.isArray(res.tables) ? res.tables.length : 0;
    const inputsCount = Array.isArray(res.inputDefs) ? res.inputDefs.length : 0, finitePlotRatio = calcFiniteRatio(res.plots);
    const hasVisuals = (plotsCount + hlinesCount + canvasCount + tablesCount) > 0, hasSignals = (sigs.buyCount + sigs.sellCount) > 0;
    const health = !hasVisuals ? 'EMPTY_OUTPUT' : (hasSignals ? 'READY_FULL' : 'READY_VISUAL');
    return {
      ok: true, health, compileMs: res.compileMs || 0, barsTested: bars.length,
      title: res.indicatorMeta?.title || opts?.name || 'Indicador', overlay: res.indicatorMeta?.overlay !== false,
      plotsCount, hlinesCount, canvasCount, tablesCount, inputsCount,
      inputDefs: res.inputDefs || [], finitePlotRatio, ...sigs, compiled: res
    };
  }

  function loadCustomLib() {
    try { const arr = JSON.parse(global.localStorage?.getItem(CUSTOM_LIB_KEY) || '[]'); return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.code) : []; }
    catch (_) { return []; }
  }
  function saveCustomLib(arr) { try { global.localStorage?.setItem(CUSTOM_LIB_KEY, JSON.stringify(arr.slice(0, 120))); return true; } catch (_) { return false; } }

  function listLibraryIndicators() {
    const out = [], seen = new Set();
    const pushItem = (it, source) => {
      if (!it || !it.code || !String(it.code).trim()) return;
      const id = String(it.id || `${source}_${out.length}`); if (seen.has(id)) return; seen.add(id);
      const code = String(it.code);
      out.push({ id, name: String(it.name || it.title || 'Indicador TV'), code, source, lines: code.split('\n').length, isFusion: /\[SV5-L65-FUSION\]|FUSI[ÓO]N DE INDICADORES/i.test(code), savedAt: it.savedAt || Date.now() });
    };
    try { if (global.SV5ScriptFolders?.getItems) (global.SV5ScriptFolders.getItems('indicators') || []).forEach((it) => pushItem(it, 'folder')); } catch (_) {}
    loadCustomLib().forEach((it) => pushItem(it, 'l65'));
    return out;
  }

  async function saveIndicatorToLibrary(name, code) {
    const cleanName = String(name || 'Indicador L6-5').trim().slice(0, 80) || 'Indicador L6-5', cleanCode = String(code || '').trim();
    if (!cleanCode) return { ok: false, error: 'Código vacío.' };
    let savedToFolder = false, savedId = 'l65_ind_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const sf = global.SV5ScriptFolders;
    if (sf) {
      for (const m of ['saveItem', 'addItem', 'createItem', 'upsertItem', 'saveIndicator']) {
        if (typeof sf[m] !== 'function') continue;
        try { const r = await sf[m]('indicators', { name: cleanName, code: cleanCode }); if (r !== false) { savedToFolder = true; if (r?.id) savedId = r.id; break; } }
        catch (_) { try { const r2 = await sf[m]({ folder: 'indicators', type: 'indicators', name: cleanName, code: cleanCode }); if (r2 !== false) { savedToFolder = true; if (r2?.id) savedId = r2.id; break; } } catch (_) {} }
      }
      if (savedToFolder && typeof sf.refreshAll === 'function') { try { await sf.refreshAll(); } catch (_) {} }
    }
    if (!savedToFolder) {
      const lib = loadCustomLib().filter((x) => x.name !== cleanName);
      lib.unshift({ id: savedId, name: cleanName, code: cleanCode, savedAt: Date.now() });
      saveCustomLib(lib);
    }
    return { ok: true, id: savedId, name: cleanName, savedToFolder };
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
    try { const res = global.SV5IndicatorEngine.mount(id || ('l65_' + Date.now()), name || 'Indicador L6-5', code); return { ok: res !== false, res }; }
    catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }

  const API = {
    VERSION, CUSTOM_LIB_KEY, getBars, ext: makeExtLib, extractSignalsFromCompiled,
    validateIndicator, listLibraryIndicators, saveIndicatorToLibrary, deleteCustomIndicator,
    loadCodeToM3Editor, mountOnChart
  };
  global.SV5L65IndRuntime = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-runtime.js