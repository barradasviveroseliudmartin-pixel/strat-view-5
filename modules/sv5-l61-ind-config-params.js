/* ============================================================================
 * STRATVIEW-5 — FASE L6 · BLOQUE L6-1A: VELAS + EXTRACTOR UNIVERSAL PARAMS
 * Archivo: modules/sv5-l61-ind-config-params.js  |  Versión: vL6-1.0
 * Universal sin límite de líneas ni de indicadores fusionados (TV + StratScript)
 * ============================================================================ */
(function (global) {
  'use strict';
  if (global.SV5M3IndConfigParams && global.SV5M3IndConfigParams.__loaded) return;

  const VERSION = 'vL6-1.0';
  const VISUAL_ONLY_RE = /^(?:show|display|draw|color|col|bg|alpha|opacity|width|linewidth|font|size|table|hud|panel|pos|position|offset_y|text|label_size)/i;

  // 1. Lectura de velas reales del Backtest e info del activo
  function normalizeBars(raw) {
    if (!Array.isArray(raw) || !raw.length) return [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const b = raw[i];
      if (!b || typeof b !== 'object') continue;
      const o = +b.open, h = +b.high, l = +b.low, c = +b.close;
      if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
      const t = +b.time;
      out.push({
        time: Number.isFinite(t) ? t : i * 900,
        open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c,
        volume: +(b.volume ?? b.tickvol ?? b.tick_volume ?? 0) || 0
      });
    }
    return out;
  }

  function getBacktestCandles() {
    let src = null;
    try {
      /* global originalFullCandles, rawMT5Candles, allCandles */
      const hO = typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles) && originalFullCandles.length > 0;
      const hR = typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles) && rawMT5Candles.length > 0;
      const hA = typeof allCandles !== 'undefined' && Array.isArray(allCandles) && allCandles.length > 0;
      const aL = hA ? allCandles.length : 0;
      if (hO && originalFullCandles.length >= aL) src = originalFullCandles;
      else if (hR && rawMT5Candles.length >= aL) src = rawMT5Candles;
      else if (hA) src = allCandles;
    } catch (_) {}
    if ((!src || !src.length) && global.SV5MT5Live && typeof global.SV5MT5Live.getCandles === 'function') {
      try { const lv = global.SV5MT5Live.getCandles(); if (Array.isArray(lv) && lv.length) src = lv; } catch (_) {}
    }
    return normalizeBars(src || []);
  }

  function getActiveMarketInfo(candles) {
    let symbol = 'ASSET', tf = '15m';
    try {
      if (typeof global.resolveSV5AssetAndTf === 'function') {
        const r = global.resolveSV5AssetAndTf();
        if (r && r.symbol) symbol = String(r.symbol);
        if (r && (r.tf || r.timeframe)) tf = String(r.tf || r.timeframe);
      }
    } catch (_) {}
    try {
      if (symbol === 'ASSET' && typeof document !== 'undefined') {
        const sEl = document.getElementById('symbolSelect'), tEl = document.getElementById('timeframeSelect');
        if (sEl && sEl.value) symbol = String(sEl.value);
        if (tEl && tEl.value) tf = String(tEl.value);
      }
    } catch (_) {}
    const up = symbol.toUpperCase();
    let pipSize = 0.0001, digits = 5;
    if (/JPY/.test(up)) { pipSize = 0.01; digits = 3; }
    else if (/XAU|GOLD/.test(up)) { pipSize = 0.1; digits = 2; }
    else if (/XAG|SILVER/.test(up)) { pipSize = 0.01; digits = 3; }
    else if (/BTC|ETH|US30|NAS|US100|SPX|US500|GER|DAX/.test(up)) { pipSize = 1.0; digits = 2; }
    else if (candles && candles.length) {
      const px = candles[candles.length - 1].close;
      if (px > 1000) { pipSize = 1.0; digits = 2; } else if (px > 50) { pipSize = 0.01; digits = 3; }
    }
    return { symbol, tf, pipSize, digits, barsCount: candles ? candles.length : 0 };
  }

  // 2. Limpieza de comentarios preservando offsets + detección TV vs StratScript
  function stripCommentsPreserveLength(code) {
    let out = '', i = 0, inStr = null;
    const n = code.length;
    while (i < n) {
      const ch = code[i], nx = i + 1 < n ? code[i + 1] : '';
      if (inStr) {
        out += ch;
        if (ch === '\\' && i + 1 < n) { out += nx; i += 2; continue; }
        if (ch === inStr) inStr = null;
        i++; continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; out += ch; i++; continue; }
      if (ch === '/' && nx === '/') { out += '  '; i += 2; while (i < n && code[i] !== '\n') { out += ' '; i++; } continue; }
      if (ch === '/' && nx === '*') {
        out += '  '; i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) { out += code[i] === '\n' ? '\n' : ' '; i++; }
        if (i < n) { out += '  '; i += 2; }
        continue;
      }
      out += ch; i++;
    }
    return out;
  }

  function detectCodeMode(rawCode) {
    const clean = stripCommentsPreserveLength(String(rawCode || ''));
    const hasStrat = /(?:^|[^.\w$])(?:strategy\s*\.\s*(?:long|short|entry|exit|close)|OrderSend)\s*\(/.test(clean);
    const hasTV = (/(?:^|[^.\w$])indicator\s*\(/.test(clean) && !/\bfunction\s+indicator\s*\(/.test(clean)) ||
      /(?:^|[^.\w$])(?:plot|plotHist|plotArea|plotFill|plotShape|plotLabel|plotBox|plotLine|plotHLine|plotBg|plotTable)\s*\(/.test(clean);
    return hasTV && hasStrat ? 'hybrid' : (hasTV ? 'tv_indicator' : 'stratscript');
  }

  // 3. Extractor Universal de Parámetros (sin límite de líneas ni indicadores)
  function buildLineStarts(code) {
    const a = [0];
    for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) a.push(i + 1);
    return a;
  }
  function offsetToLine(st, off) {
    let lo = 0, hi = st.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (st[m] <= off) lo = m + 1; else hi = m - 1; }
    return Math.max(1, hi + 1);
  }
  function buildSectionMap(code) {
    const lines = code.split('\n'), out = []; let cur = 'General';
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (/^\/\/\s*(?:={2,}|-{2,}|\[?\d+[\].):-]|\#{1,3})/.test(ln)) {
        const lbl = ln.replace(/^\/\/\s*/, '').replace(/[=\-#*]+/g, '').trim();
        if (lbl.length >= 3 && lbl.length <= 46 && !/^módulo|^reglas|^mejor mercado/i.test(lbl)) cur = lbl;
      } else if (/^\/\/\s*(?:EMA|SMA|RSI|MACD|BB|BOLLINGER|ATR|STOCH|SUPERTREND|ORDER\s*BLOCK|OB|FVG|IMBALANCE|LIQUID|SMC|BOS|CHOCH|VWAP|ICHIMOKU|ADX|PIVOT|SWING|KELTNER|DONCHIAN|VOLUME|FILTRO)/i.test(ln)) {
        cur = ln.replace(/^\/\/\s*/, '').trim().slice(0, 40);
      }
      out.push(cur);
    }
    return out;
  }

  function inferRange(name, val, rawStr, hint) {
    if (typeof val === 'boolean') return { type: 'bool', min: 0, max: 1, step: 1 };
    const nm = String(name || '').toLowerCase(), isF = rawStr.includes('.') || !Number.isInteger(val);
    if (/overbought|\bob\b|rsi.*(?:hi|high|top|upper|max|sell)|stoch.*(?:hi|ob)/.test(nm) || (hint === 'thr_hi' && val >= 50 && val <= 95))
      return { type: 'int', min: Math.max(52, Math.round(val - 18)), max: Math.min(95, Math.round(val + 18)), step: 1 };
    if (/oversold|\bos\b|rsi.*(?:lo|low|bot|lower|min|buy)|stoch.*(?:lo|os)/.test(nm) || (hint === 'thr_lo' && val >= 5 && val <= 50))
      return { type: 'int', min: Math.max(5, Math.round(val - 18)), max: Math.min(48, Math.round(val + 18)), step: 1 };
    if (isF || /mult|dev|factor|ratio|std|coeff|scale|band|offset|pct|perc|thresh/.test(nm) || hint === 'mult') {
      const dec = rawStr.includes('.') ? Math.min(3, rawStr.split('.')[1].length) : 1, step = dec >= 2 ? 0.05 : 0.1;
      const lo = val >= 0 ? Math.max(step, +(val * 0.4).toFixed(dec)) : +(val * 1.8).toFixed(dec);
      const hi = val >= 0 ? Math.max(lo + step * 5, +(Math.abs(val) === 0 ? 3 : val * 2.4).toFixed(dec)) : +(val * 0.3).toFixed(dec);
      return { type: 'float', min: lo, max: hi, step, decimals: dec };
    }
    const v = Math.round(val);
    if (v <= 0) return { type: 'int', min: 1, max: 30, step: 1 };
    if (v <= 5) return { type: 'int', min: 2, max: Math.max(14, v * 4), step: 1 };
    if (v <= 50) return { type: 'int', min: Math.max(2, Math.round(v * 0.35)), max: Math.min(200, Math.round(v * 2.6)), step: 1 };
    if (v <= 300) return { type: 'int', min: Math.max(10, Math.round(v * 0.4)), max: Math.min(500, Math.round(v * 2.2)), step: v >= 100 ? 5 : 2 };
    return { type: 'int', min: Math.max(10, Math.round(v * 0.4)), max: Math.round(v * 2.0), step: Math.max(5, Math.round(v * 0.05)) };
  }

  function extractUniversalParams(rawCode) {
    const code = String(rawCode || '');
    if (!code.trim()) return [];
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

    // P1: input.int / input.float / input.bool / SV5.input / inp(...)
    const reIn = /(?:(?:SV5\s*\.\s*)?input(?:\s*\.\s*(int|float|bool|num|number))?|\binp)\s*\(\s*([^)]+)\)/g;
    while ((m = reIn.exec(clean)) !== null) {
      inputSpans.push([m.index, m.index + m[0].length]);
      const sub = (m[1] || '').toLowerCase(), args = m[2], baseOff = m.index + m[0].indexOf('(') + 1;
      const tM = /['"]([^'"]{2,45})['"]/.exec(args), gM = /group\s*[:=]\s*['"]([^'"]{2,40})['"]/i.exec(args);
      const mnM = /min(?:val)?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i.exec(args), mxM = /max(?:val)?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i.exec(args), stM = /step\s*[:=]\s*(\d+(?:\.\d+)?)/i.exec(args);
      const prev = clean.slice(Math.max(0, m.index - 70), m.index);
      const vM = /(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*$/.exec(prev) || /([a-zA-Z_$][\w$]*)\s*[:=]\s*$/.exec(prev);
      const name = vM ? vM[1] : (tM ? tM[1] : 'in_' + params.length);
      if (VISUAL_ONLY_RE.test(name)) continue;
      const dNum = /(?:^|,\s*|defval\s*[:=]\s*)(-?\d+(?:\.\d+)?)(?=\s*(?:,|$|\)))/.exec(args);
      const dBool = sub === 'bool' ? /(?:^|,\s*|defval\s*[:=]\s*)(true|false)(?=\s*(?:,|$|\)))/.exec(args) : null;
      if (dNum) {
        const raw = dNum[1], val = +raw; if (!Number.isFinite(val)) continue;
        const start = baseOff + dNum.index + dNum[0].lastIndexOf(raw);
        const rng = inferRange(name + ' ' + (tM ? tM[1] : ''), val, raw, sub === 'float' ? 'mult' : '');
        if (sub === 'int' || sub === 'float') rng.type = sub;
        if (mnM) rng.min = +mnM[1]; if (mxM) rng.max = +mxM[1]; if (stM) rng.step = +stM[1];
        pushP({ name, label: tM ? tM[1] : name, group: gM ? gM[1] : '', source: 'input', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...rng });
      } else if (dBool) {
        const raw = dBool[1], start = baseOff + dBool.index + dBool[0].lastIndexOf(raw);
        pushP({ name, label: tM ? tM[1] : name, group: gM ? gM[1] : '', source: 'input', defaultVal: raw === 'true', rawStr: raw, start, end: start + raw.length, type: 'bool', min: 0, max: 1, step: 1 });
      }
    }

    // P2: Llamadas directas a funciones técnicas (ema, sma, rsi, bb, macd, atr, etc.)
    const reTA = /\b(?:ta\s*\.\s*)?(ema|sma|wma|rma|hma|vwma|rsi|atr|stdev|bb|bollinger|macd|stoch|highest|lowest|adx|cci|mfi|roc|mom|dmi|supertrend|donchian|keltner|pivothigh|pivotlow|linreg|tsi|cmo|willr|aroon|psar)\s*\(([^()]{1,120})\)/gi;
    while ((m = reTA.exec(clean)) !== null) {
      const fn = m[1].toLowerCase(), args = m[2], baseOff = m.index + m[0].indexOf('(') + 1;
      const vM = /(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*$/.exec(clean.slice(Math.max(0, m.index - 55), m.index));
      const base = vM ? vM[1] : fn.toUpperCase(), numRe = /(?:^|,)\s*(-?\d+(?:\.\d+)?)\s*(?=,|$)/g;
      let nm, aIdx = 0;
      while ((nm = numRe.exec(args)) !== null) {
        aIdx++; const raw = nm[1], val = +raw; if (!Number.isFinite(val)) continue;
        const start = baseOff + nm.index + nm[0].indexOf(raw);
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
      if (/for\s*\(\s*$/.test(clean.slice(Math.max(0, m.index - 14), m.index))) continue;
      if (val === 0 && !/offset|shift|bias|level|zero/i.test(vN)) continue;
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

    // P4: Umbrales de osciladores en comparaciones
    const reThr = /\b([a-zA-Z_$][\w$]*(?:\[[^\]]+\])?)\s*(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)\b/g;
    while ((m = reThr.exec(clean)) !== null) {
      const lhs = m[1], op = m[2], raw = m[3], val = +raw;
      if (!Number.isFinite(val) || /^(?:i|j|k|idx|bar|bars|len|length|count|open|high|low|close|volume|time)\b/i.test(lhs)) continue;
      if (!/(?:rsi|stoch|adx|cci|mfi|macd|hist|osc|mom|roc|atr|vol|slope|dist|score|str|power|delta|ratio|pct|zscore|bb|wpr|cmo)/i.test(lhs)) continue;
      if (val === 0 && /macd|hist|slope|mom|roc|delta/i.test(lhs)) continue;
      const start = m.index + m[0].lastIndexOf(raw), base = lhs.replace(/\[[^\]]+\]/, '');
      const hint = /rsi|stoch|mfi/i.test(base) ? (val >= 50 ? 'thr_hi' : 'thr_lo') : '';
      pushP({ name: `${base}_thr_${params.length}`, label: `${base} ${op} ${raw}`, source: 'threshold', defaultVal: val, rawStr: raw, start, end: start + raw.length, ...inferRange(base + '_' + op, val, raw, hint) });
    }
    return params.sort((a, b) => a.start - b.start);
  }

  function formatParamValue(p, val) {
    if (p.type === 'bool') return val ? 'true' : 'false';
    if (p.type === 'int') return String(Math.round(+val));
    return (+val).toFixed(p.decimals || 2).replace(/\.?0+$/, (x) => (x.startsWith('.') ? '.0' : ''));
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
    __loaded: true, version: VERSION,
    normalizeBars, getBacktestCandles, getActiveMarketInfo,
    detectCodeMode, extractUniversalParams, applyParamsToCode
  };

  console.log(`[SV5 L6-1A Params] Extractor Universal de Parámetros cargado (${VERSION}).`);
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l61-ind-config-params.js