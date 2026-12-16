/* ============================================================================
   STRATVIEW-5 — MÓDULO L6-1A: EXTRACTOR UNIVERSAL DE PARÁMETROS + EDITOR QUIRÚRGICO
   Archivo: modules/sv5-l61-ind-config-params.js
   Versión: vL6-1.1 (Filtro visual/sistema TV + Scoping limpio P1 + Rangos int exactos)
   ============================================================================ */
(function (global) {
  'use strict';

  const VISUAL_ONLY_RE = /(?:show|hide|mostrar|ocultar|display|visual|color|colour|col_|transp|alpha|opacity|linewidth|fontsize|font|watermark|dashboard|table|tabla|utc|timezone|tz_|padinput|padding|margin|extend|maxhist|maxlines|maxlabels|maxboxes|maxzones|maxswept|numberob|vprows|vpwidth|lux_offset|baroffset|plot_offset|label_offset|chartsec|lastph|lastpl|bool$|enable_table|enablesweep|deleteonsweep|transparencia|ancho|filas|relleno|borde|máx\.|max\.)/i;

  function normalizeBars(raw) {
    if (!Array.isArray(raw) || !raw.length) return [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const b = raw[i];
      if (!b || typeof b !== 'object') continue;
      const o = +(b.open !== undefined ? b.open : b.o);
      const h = +(b.high !== undefined ? b.high : b.h);
      const l = +(b.low !== undefined ? b.low : b.l);
      const c = +(b.close !== undefined ? b.close : b.c);
      if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
      out.push({
        time: b.time !== undefined ? b.time : (b.t !== undefined ? b.t : i),
        open: o, high: h, low: l, close: c,
        volume: +(b.volume !== undefined ? b.volume : (b.tick_volume !== undefined ? b.tick_volume : (b.v || 0))) || 0
      });
    }
    return out;
  }

  function getBacktestCandles() {
    let raw = null;
    try { if (typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles) && originalFullCandles.length) raw = originalFullCandles; } catch (_) {}
    if (!raw) { try { if (typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles) && rawMT5Candles.length) raw = rawMT5Candles; } catch (_) {} }
    if (!raw) { try { if (typeof allCandles !== 'undefined' && Array.isArray(allCandles) && allCandles.length) raw = allCandles; } catch (_) {} }
    if (!raw && Array.isArray(global.originalFullCandles)) raw = global.originalFullCandles;
    if (!raw && Array.isArray(global.rawMT5Candles)) raw = global.rawMT5Candles;
    if (!raw && Array.isArray(global.allCandles)) raw = global.allCandles;
    return normalizeBars(raw || []);
  }

  function getActiveMarketInfo() {
    let symbol = 'BTCUSD', timeframe = '15m';
    try {
      if (typeof global.resolveSV5AssetAndTf === 'function') {
        const info = global.resolveSV5AssetAndTf();
        if (info) {
          symbol = info.symbol || info.asset || info.pair || symbol;
          timeframe = info.tf || info.timeframe || timeframe;
        }
      }
    } catch (_) {}
    const doc = global.document;
    if (doc) {
      const symEl = doc.getElementById('symbolSelect');
      const tfEl = doc.getElementById('timeframeSelect') || doc.getElementById('win1-tf');
      if (symEl && symEl.value) symbol = String(symEl.value).trim();
      if (tfEl && tfEl.value) timeframe = String(tfEl.value).trim();
    }
    return { symbol, timeframe, tf: timeframe };
  }

  function detectCodeMode(rawCode) {
    const code = String(rawCode || '');
    const hasStrat = /\b(?:strategy\s*\.\s*(?:entry|long|short)|OrderSend)\s*\(/i.test(code);
    const hasTV = /\b(?:indicator|plotShape|plotLabel|plotBox|plotFill|plotTable)\s*\(|\binput\s*\.\s*(?:int|float|bool|string|session|color|source)\s*\(/i.test(code);
    if (hasStrat && hasTV) return 'hybrid';
    if (hasTV) return 'tv_indicator';
    return 'stratscript';
  }

  function stripCommentsPreserveLength(code) {
    let out = '', i = 0, n = code.length, inS = false, q = '';
    while (i < n) {
      const ch = code[i], nx = code[i + 1];
      if (inS) {
        out += ch;
        if (ch === '\\' && i + 1 < n) { out += nx; i += 2; continue; }
        if (ch === q) inS = false;
        i++; continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { inS = true; q = ch; out += ch; i++; continue; }
      if (ch === '/' && nx === '/') {
        while (i < n && code[i] !== '\n') { out += ' '; i++; }
        continue;
      }
      if (ch === '/' && nx === '*') {
        out += '  '; i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) { out += (code[i] === '\n' ? '\n' : ' '); i++; }
        if (i < n) { out += '  '; i += 2; }
        continue;
      }
      out += ch; i++;
    }
    return out;
  }

  function buildLineStarts(code) {
    const starts = [0];
    for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
    return starts;
  }

  function offsetToLine(starts, off) {
    let lo = 0, hi = starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= off) lo = mid + 1; else hi = mid - 1;
    }
    return hi + 1;
  }

  function buildSectionMap(code) {
    const lines = code.split('\n'), map = new Array(lines.length);
    let cur = 'General';
    for (let i = 0; i < lines.length; i++) {
      const m = /^\s*\/\/\s*(?:\d+[\.\)]\s*)?([A-Za-zÁÉÍÓÚÑáéíóúñ0-9][^=*\-]{3,48})/.exec(lines[i]);
      if (m) {
        const txt = m[1].trim().replace(/[=\-*]+$/, '').trim();
        if (txt.length >= 3 && !/^(?:todo|fixme|nota|note|http|www)/i.test(txt)) cur = txt.slice(0, 42);
      }
      map[i] = cur;
    }
    return map;
  }

  function inferRange(hintName, val, rawStr, kind) {
    const isFloat = kind === 'mult' || /\./.test(String(rawStr || '')) || (Math.abs(val) > 0 && Math.abs(val) < 1);
    const type = isFloat ? 'float' : 'int';
    const abs = Math.abs(val);
    let min, max, step;
    if (kind === 'thr_hi') { min = Math.max(50, Math.round(val - 18)); max = Math.min(95, Math.round(val + 18)); step = 1; }
    else if (kind === 'thr_lo') { min = Math.max(5, Math.round(val - 18)); max = Math.min(50, Math.round(val + 18)); step = 1; }
    else if (type === 'float') {
      const dec = (String(rawStr || '').split('.')[1] || '').length;
      step = dec >= 2 ? 0.05 : 0.1;
      if (abs < 0.001) { min = 0; max = 2; }
      else if (abs < 1) { min = +(Math.max(0.01, val * 0.35)).toFixed(3); max = +(val * 2.5).toFixed(3); step = +(Math.max(0.01, abs * 0.1)).toFixed(3); }
      else { min = +(Math.max(0.1, val * 0.4)).toFixed(2); max = +(val * 2.4).toFixed(2); }
    } else {
      step = 1;
      if (val === 0) { min = 0; max = 10; }
      else if (val < 0) { min = Math.round(val * 2); max = 0; }
      else { min = Math.max(1, Math.round(val * 0.4)); max = Math.max(val + 6, Math.round(val * 2.4)); }
      if (/(?:len|per|period|ema|sma|rsi|atr|bb|lookback|swing|pivot|bars)/i.test(hintName)) {
        min = Math.max(2, min);
        if (val >= 50) max = Math.min(300, Math.max(max, val + 60));
      }
    }
    if (type === 'int') { min = Math.round(min); max = Math.round(max); step = Math.max(1, Math.round(step)); }
    if (min > val) min = type === 'int' ? Math.floor(val) : val;
    if (max < val) max = type === 'int' ? Math.ceil(val) : val;
    if (max <= min) max = min + step * 4;
    return { type, min, max, step };
  }

  function extractUniversalParams(rawCode) {
    const code = String(rawCode || '');
    if (!code.trim()) return [];
    const mode = detectCodeMode(code);
    const clean = stripCommentsPreserveLength(code), lineStarts = buildLineStarts(code), sections = buildSectionMap(code);
    const params = [], occ = [], inputSpans = [];
    const used = (s, e) => occ.some(([a, b]) => s < b && e > a);
    const inInputCall = (s, e) => inputSpans.some(([a, b]) => s >= a && e <= b);
    const pushP = (it) => {
      if (used(it.start, it.end)) return;
      occ.push([it.start, it.end]);
      it.line = offsetToLine(lineStarts, it.start);
      it.group = it.group || sections[Math.min(it.line - 1, sections.length - 1)] || 'General';
      it.id = 'p' + params.length + '_' + it.name.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 18);
      params.push(it);
    };
    let m;

    // P1: input.int / input.float / SV5.input / inp(...) (numéricos; excluye visuales y toggles)
    const reIn = /(?:(?:SV5\s*\.\s*)?input(?:\s*\.\s*(int|float|bool|num|number))?|\binp)\s*\(\s*([^)]+)\)/g;
    while ((m = reIn.exec(clean)) !== null) {
      inputSpans.push([m.index, m.index + m[0].length]);
      const sub = (m[1] || '').toLowerCase(), args = m[2], baseOff = m.index + m[0].indexOf('(') + 1;
      if (sub === 'bool') continue;
      const tM = /['"]([^'"]{2,55})['"]/.exec(args), gM = /group\s*[:=]\s*['"]([^'"]{2,45})['"]/i.exec(args);
      const mnM = /min(?:val)?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i.exec(args), mxM = /max(?:val)?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i.exec(args), stM = /step\s*[:=]\s*(\d+(?:\.\d+)?)/i.exec(args);
      const prev = clean.slice(Math.max(0, m.index - 75), m.index);
      const vM = /(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*$/.exec(prev) || /([a-zA-Z_$][\w$]*)\s*[:=]\s*$/.exec(prev);
      const titleStr = tM ? tM[1] : '';
      const name = vM ? vM[1] : (titleStr || 'in_' + params.length);
      if (VISUAL_ONLY_RE.test(name) || VISUAL_ONLY_RE.test(titleStr)) continue;
      const dNum = /(?:^|,\s*|defval\s*[:=]\s*)(-?\d+(?:\.\d+)?)(?=\s*(?:,|$|\)))/.exec(args);
      if (!dNum) continue;
      const raw = dNum[1], val = +raw;
      if (!Number.isFinite(val)) continue;
      const start = baseOff + dNum.index + dNum[0].lastIndexOf(raw);
      const rng = inferRange(name + ' ' + titleStr, val, raw, sub === 'float' ? 'mult' : '');
      if (sub === 'int' || sub === 'float') rng.type = sub;
      if (mnM) rng.min = +mnM[1];
      if (mxM) rng.max = +mxM[1];
      if (stM) rng.step = +stM[1];
      if (rng.type === 'int') {
        rng.min = Math.round(rng.min); rng.max = Math.round(rng.max); rng.step = Math.max(1, Math.round(rng.step));
      }
      if (rng.min > val) rng.min = rng.type === 'int' ? Math.floor(val) : val;
      if (rng.max < val) rng.max = rng.type === 'int' ? Math.ceil(val) : val;
      if (rng.max <= rng.min) rng.max = rng.min + rng.step * 4;
      pushP({ name, label: titleStr || name, group: gM ? gM[1] : '', source: 'input', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...rng });
    }

    // Si es indicador TV con inputs propios (input.int/float), no contaminar con constantes internas del código
    if (mode === 'tv_indicator' && params.length >= 2) {
      return params.sort((a, b) => a.start - b.start);
    }

    // P2: Llamadas directas a funciones técnicas (ema, sma, rsi, bb, macd, atr, etc.)
    const reTA = /\b(?:ta\s*\.\s*)?(ema|sma|wma|rma|hma|vwma|rsi|atr|stdev|bb|bollinger|macd|stoch|highest|lowest|adx|cci|mfi|roc|mom|dmi|supertrend|donchian|keltner|pivothigh|pivotlow|linreg|tsi|cmo|willr|aroon|psar)\s*\(([^()]{1,120})\)/gi;
    while ((m = reTA.exec(clean)) !== null) {
      const fn = m[1].toLowerCase(), args = m[2], baseOff = m.index + m[0].indexOf('(') + 1;
      const vM = /(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*$/.exec(clean.slice(Math.max(0, m.index - 55), m.index));
      const base = vM ? vM[1] : fn.toUpperCase(), numRe = /(?:^|,)\s*(-?\d+(?:\.\d+)?)\s*(?=,|$)/g;
      let nm, aIdx = 0;
      while ((nm = numRe.exec(args)) !== null) {
        aIdx++; const raw = nm[1], val = +raw;
        if (!Number.isFinite(val) || val === 0) continue;
        if (fn === 'linreg' && aIdx >= 2) continue;
        const start = baseOff + nm.index + nm[0].indexOf(raw);
        if (inInputCall(start, start + raw.length)) continue;
        const isMult = /^(?:bb|bollinger|supertrend|keltner)$/.test(fn) && aIdx >= 2;
        const label = aIdx === 1 ? `${base} (${fn})` : `${base}.${aIdx} (${fn})`;
        pushP({ name: `${base}_${fn}_${aIdx}`, label, source: 'ta_call', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...inferRange(label, val, raw, isMult ? 'mult' : 'period') });
      }
    }

    // P3: Declaraciones const/let/var + propiedades de objetos config
    const reDecl = /\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(-?\d+(?:\.\d+)?)\s*(?=[;\n,])/g;
    while ((m = reDecl.exec(clean)) !== null) {
      const vN = m[1], raw = m[2], val = +raw;
      if (!Number.isFinite(val) || VISUAL_ONLY_RE.test(vN)) continue;
      if (/^(?:i|j|k|n|idx|index|count|cnt|sum|total|acc|prev|last|bar|bars|capital|equity|balance|lot|lots|sl|tp|ts|trail|spread|pip|digits|start|end|from|to)$/i.test(vN)) continue;
      if (/(?:idx|index|sec|ms|time|ts)$/i.test(vN)) continue;
      if (/for\s*\(\s*$/.test(clean.slice(Math.max(0, m.index - 14), m.index))) continue;
      if (val === 0 && !/bias|level|zero/i.test(vN)) continue;
      const start = m.index + m[0].lastIndexOf(raw);
      pushP({ name: vN, label: vN, source: 'const', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...inferRange(vN, val, raw, '') });
    }
    const reProp = /\b([a-zA-Z_][\w]{1,28})\s*:\s*(-?\d+(?:\.\d+)?)\s*(?=[,\n}])/g;
    while ((m = reProp.exec(clean)) !== null) {
      const pN = m[1], raw = m[2], val = +raw;
      if (!Number.isFinite(val) || VISUAL_ONLY_RE.test(pN) || /^(?:minval|maxval|min|max|step|defval|precision|decimals|linewidth|zindex|padding|margin)$/i.test(pN)) continue;
      if (!/(?:len|per|period|fast|slow|mid|sig|signal|rsi|ema|sma|wma|rma|atr|bb|mult|dev|ob|os|swing|pivot|lookback|depth|factor|smooth|thresh|zone|gap|fvg|liq|window|bars|sens|upper|lower)/i.test(pN)) continue;
      const start = m.index + m[0].lastIndexOf(raw);
      if (inInputCall(start, start + raw.length)) continue;
      pushP({ name: pN, label: pN, source: 'config_prop', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...inferRange(pN, val, raw, '') });
    }

    // P4: Umbrales de osciladores en comparaciones (excluye guardas de cero como totalVol > 0)
    const reThr = /\b([a-zA-Z_$][\w$]*(?:\[[^\]]+\])?)\s*(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)\b/g;
    while ((m = reThr.exec(clean)) !== null) {
      const lhs = m[1], op = m[2], raw = m[3], val = +raw;
      if (!Number.isFinite(val) || /^(?:i|j|k|idx|bar|bars|len|length|count|open|high|low|close|volume|time)\b/i.test(lhs)) continue;
      if (!/(?:rsi|stoch|adx|cci|mfi|macd|hist|osc|mom|roc|atr|vol|slope|dist|score|str|power|delta|ratio|pct|zscore|bb|wpr|cmo)/i.test(lhs)) continue;
      if (val === 0) continue;
      const start = m.index + m[0].lastIndexOf(raw), base = lhs.replace(/\[[^\]]+\]/, '');
      const hint = /rsi|stoch|mfi/i.test(base) ? (val >= 50 ? 'thr_hi' : 'thr_lo') : '';
      pushP({ name: `${base}_thr_${params.length}`, label: `${base} ${op} ${raw}`, source: 'threshold', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...inferRange(base + '_' + op, val, raw, hint) });
    }
    return params.sort((a, b) => a.start - b.start);
  }

  function formatParamValue(p, val) {
    if (p.type === 'bool') return val ? 'true' : 'false';
    if (p.type === 'int') return String(Math.round(+val));
    const num = +val;
    if (!Number.isFinite(num)) return String(p.rawStr || p.defaultVal || 0);
    const dec = Math.min(4, Math.max(1, (String(p.rawStr || '').split('.')[1] || '').length, (String(p.step || '').split('.')[1] || '').length));
    return String(Number(num.toFixed(dec)));
  }

  function applyParamsToCode(rawCode, params, valuesMap) {
    if (!params || !params.length || !valuesMap) return rawCode;
    const edits = [];
    for (let i = 0; i < params.length; i++) {
      if (params[i].id in valuesMap) edits.push({ start: params[i].start, end: params[i].end, text: formatParamValue(params[i], valuesMap[params[i].id]) });
    }
    edits.sort((a, b) => b.start - a.start);
    let out = String(rawCode);
    for (let i = 0; i < edits.length; i++) out = out.slice(0, edits[i].start) + edits[i].text + out.slice(edits[i].end);
    return out;
  }

  global.SV5M3IndConfigParams = {
    __loaded: true,
    version: 'vL6-1.1',
    normalizeBars,
    getBacktestCandles,
    getActiveMarketInfo,
    detectCodeMode,
    extractUniversalParams,
    applyParamsToCode
  };
  console.log('[SV5 L6-1A Params] Extractor Universal de Parámetros cargado (vL6-1.1 · Filtro TV limpio).');
})(window);
// FIN sv5-l61-ind-config-params.js