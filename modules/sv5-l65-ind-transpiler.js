/* ============================================================================
 * StratView-5 — Módulo L6-5B: Detector + Transpilador Universal + Super-Agente IA
 * Archivo: modules/sv5-l65-ind-transpiler.js | vL6-5.0
 * ============================================================================ */
(function (global) {
  'use strict';
  const VERSION = 'vL6-5.0', AI_CFG_KEY = 'sv5_l65_ai_cfg_v1';
  const PINE_COLORS = {
    green: '#10b981', lime: '#22c55e', teal: '#14b8a6', red: '#f43f5e', maroon: '#be123c', blue: '#38bdf8',
    aqua: '#06b6d4', navy: '#1d4ed8', orange: '#f59e0b', yellow: '#eab308', purple: '#a855f7', fuchsia: '#d946ef',
    white: '#f8fafc', silver: '#cbd5e1', gray: '#94a3b8', black: '#0f172a'
  };

  function detectLanguage(raw) {
    const c = String(raw || '').trim();
    if (!c) return { lang: 'empty', label: 'Vacío', confidence: 0, needsConversion: false };
    const hasJS = /\b(?:const|let)\s+[a-zA-Z_$]|=>|new\s+(?:Float64Array|Uint8Array|Array)|function\s*\(/.test(c);
    const pineHard = (/@version\s*=\s*[3-6]/.test(c) ? 6 : 0) + (/:=/.test(c) ? 3 : 0) + (/\b(?:plotshape|alertcondition|color\.new|barstate\.|request\.security|shape\.triangle)/.test(c) ? 4 : 0)
      + (/\b(?:study|indicator|strategy)\s*\([^)]*(?:overlay|shorttitle)\s*=/.test(c) ? 4 : 0);
    const pS = pineHard + (!hasJS && /\b(?:ta\.\w+|input\.(?:int|float|bool|string|source))/.test(c) ? 3 : 0) + (!hasJS && /\b(?:and|or|not)\b/.test(c) && !/&&|\|\|/.test(c) ? 2 : 0);
    const mS = (/#property\s+(?:indicator_|copyright|strict)/.test(c) ? 4 : 0) + (/\b(?:OnCalculate|OnInit|SetIndexBuffer|PlotIndexSet|CopyBuffer|IndicatorSet)\b/.test(c) ? 4 : 0)
      + (/\b(?:iMA|iRSI|iATR|iBands|iMACD|iStochastic|iCCI|iADX|iSAR)\s*\(/.test(c) ? 3 : 0) + (/\binput\s+(?:int|double|bool|string|ENUM_)\b/.test(c) ? 3 : 0);
    const yS = (/^\s*(?:import|from)\s+(?:pandas|numpy|talib|ta|pandas_ta)/m.test(c) ? 5 : 0) + (/\bdef\s+\w+\s*\([^)]*\)\s*:/.test(c) ? 3 : 0)
      + (/\bdf\[['"](?:close|open|high|low)['"]\]/.test(c) ? 3 : 0) + (/\.(?:rolling|ewm|shift)\s*\(/.test(c) ? 2 : 0);
    const isSv5Ind = /\b(?:plotShape|plotFill|plotTable|plotHist|plotHLine|plotLabel)\s*\(/.test(c) || (/\bindicator\s*\(\s*['"][^'"]+['"]\s*,\s*\{/.test(c) && hasJS);
    const isSv5Bot = /\b(?:strategy\.(?:long|short|entry|exit)|OrderSend)\s*\(/.test(c) && hasJS && pineHard === 0;
    if (isSv5Ind && pineHard === 0 && mS < 3 && yS < 3) return { lang: 'sv5_indicator', label: 'Indicador Nativo StratView-5', confidence: 98, needsConversion: false };
    if (isSv5Bot) return { lang: 'sv5_bot', label: 'Bot StratScript M3', confidence: 95, needsConversion: false };
    const top = [{ lang: 'pine', label: 'TradingView Pine Script', s: pS }, { lang: 'mql', label: 'MetaTrader MQL5 / MQL4', s: mS }, { lang: 'python', label: 'Python (Pandas / TA-Lib)', s: yS }].sort((a, b) => b.s - a.s)[0];
    return top.s >= 2 ? { lang: top.lang, label: top.label, confidence: Math.min(99, 55 + top.s * 8), needsConversion: true } : { lang: 'generic', label: 'Código Externo / Genérico', confidence: 40, needsConversion: true };
  }

  function mapPineColor(raw, fb) {
    const s = String(raw || '').trim(), hex = s.match(/#[0-9a-fA-F]{6,8}/);
    if (hex) return hex[0];
    const m = s.match(/color\.(\w+)/i) || s.match(/^(\w+)$/);
    return (m && PINE_COLORS[m[1].toLowerCase()]) || fb || '#38bdf8';
  }

  function sanitizeIdent(name, idx) {
    let id = String(name || '').replace(/[^a-zA-Z0-9_$]/g, '_').replace(/^(\d)/, '_$1');
    if (!id || /^(?:const|let|var|if|else|for|while|return|function|true|false|null|close|open|high|low|volume|time|len|bars|ta|input|plot|indicator)$/.test(id)) id = 'v_' + (id || idx);
    return id;
  }

  function buildVecHelpers() {
    return [
      'const _ext = (typeof window !== "undefined" && window.SV5L65IndRuntime) ? window.SV5L65IndRuntime.ext(bars) : null;',
      'const _at = (x, i) => (x && typeof x.length === "number") ? x[i] : x;',
      'const _vCmp = (a, b, f) => { const o = new Uint8Array(len); for (let i = 0; i < len; i++) { const x = _at(a, i), y = _at(b, i); o[i] = (Number.isFinite(x) && Number.isFinite(y) && f(x, y)) ? 1 : 0; } return o; };',
      'const _vAnd = (a, b) => { const o = new Uint8Array(len); for (let i = 0; i < len; i++) o[i] = (_at(a, i) && _at(b, i)) ? 1 : 0; return o; };',
      'const _vOr  = (a, b) => { const o = new Uint8Array(len); for (let i = 0; i < len; i++) o[i] = (_at(a, i) || _at(b, i)) ? 1 : 0; return o; };',
      'const _vNot = (a) => { const o = new Uint8Array(len); for (let i = 0; i < len; i++) o[i] = _at(a, i) ? 0 : 1; return o; };',
      'const _vShift = (a, k) => _ext ? _ext.shift(a, k) : (() => { const o = new Float64Array(len).fill(NaN); for (let i = k; i < len; i++) o[i] = _at(a, i - k); return o; })();',
      'const _vRise = (a, b) => { const o = new Uint8Array(len); for (let i = 1; i < len; i++) o[i] = (_at(a, i - 1) <= _at(b, i - 1) && _at(a, i) > _at(b, i)) ? 1 : 0; return o; };',
      'const _vFall = (a, b) => { const o = new Uint8Array(len); for (let i = 1; i < len; i++) o[i] = (_at(a, i - 1) >= _at(b, i - 1) && _at(a, i) < _at(b, i)) ? 1 : 0; return o; };'
    ].join('\n');
  }

  function translatePineCmp(s) {
    const t = s.trim().replace(/^\((.+)\)$/, '$1').trim();
    if (/^not\s+/.test(t)) return `_vNot(${translatePineCmp(t.replace(/^not\s+/, ''))})`;
    const m = t.match(/^([^<>=!]+?)\s*(>=|<=|==|!=|>|<)\s*([^<>=!]+)$/);
    return m ? `_vCmp(${m[1].trim()}, ${m[3].trim()}, (x, y) => x ${m[2]} y)` : t;
  }

  function translatePineExpr(expr) {
    let e = String(expr || '').trim();
    if (!e) return 'close';
    e = e.replace(/\bmath\.(abs|max|min|sqrt|log|exp|pow|round|floor|ceil|sin|cos)\b/g, 'Math.$1')
      .replace(/\b(?:ta\.)?crossover\s*\(([^,]+),([^)]+)\)/g, '_vRise($1, $2)')
      .replace(/\b(?:ta\.)?crossunder\s*\(([^,]+),([^)]+)\)/g, '_vFall($1, $2)')
      .replace(/\b(?:ta\.)?(ema|sma|rma|wma|hma|vwma|dema|tema|tr|atr|rsi|stdev|highest|lowest|linreg|pivothigh|pivotlow|change)\s*\(/g, 'ta.$1(')
      .replace(/\b(?:ta\.)?(cci|adx|mfi|obv|vwap|sar|willr|roc|mom|zlema|alma|rising|falling|barssince|valuewhen|fixnan|cum)\s*\(/g, '_ext.$1(')
      .replace(/\b(open|high|low|close|volume|hl2|hlc3|ohlc4|[a-zA-Z_]\w*)\s*\[\s*(\d+)\s*\]/g, '_vShift($1, $2)')
      .replace(/\bnz\s*\(/g, 'ta.nz(');
    if (/\b(?:and|or)\b/.test(e) && !/[?{;]/.test(e)) {
      return e.split(/\s+or\s+/).map((p) => p.split(/\s+and\s+/).map((x) => translatePineCmp(x.trim())).reduce((a, b) => (a ? `_vAnd(${a}, ${b})` : b), '')).reduce((a, b) => (a ? `_vOr(${a}, ${b})` : b), '');
    }
    return translatePineCmp(e);
  }

  const mkSig = (expr, dn, col, txt) => `plotShape(${expr}, { style: '${dn ? 'triangleDown' : 'triangleUp'}', location: '${dn ? 'abovebar' : 'belowbar'}', color: '${col || (dn ? '#f43f5e' : '#10b981')}', text: '${txt || (dn ? 'SELL' : 'BUY')}' });`;

  function transpilePineToSV5(rawCode, opts) {
    const raw = String(rawCode || '').replace(/\r\n/g, '\n'), lines = raw.split('\n');
    let title = opts?.name || 'Indicador TradingView (L6-5)', overlay = true, cIdx = 0;
    const decls = [], plots = [], shapes = [], hlines = [], warnings = [], pal = ['#38bdf8', '#f59e0b', '#a855f7', '#10b981', '#f43f5e', '#eab308'];
    const declared = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'time', 'len', 'bars']);
    const hm = raw.match(/\b(?:indicator|study|strategy)\s*\(\s*['"]([^'"]+)['"]([^)]*)\)/);
    if (hm) { title = hm[1].trim(); if (/overlay\s*=\s*false/i.test(hm[2] || '')) overlay = false; }
    const bindT = (tmp, vars, fs) => fs.forEach((f, k) => { if (vars[k] && vars[k] !== '_') { decls.push(`const ${vars[k]} = ${tmp}.${f};`); declared.add(vars[k]); } });

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].replace(/\/\/.*$/, '').trim();
      if (!line || /^(?:indicator|study|strategy|@version)\b/.test(line)) continue;

      const tup = line.match(/^\[\s*([^\]]+)\s*\]\s*=\s*(.+)$/);
      if (tup) {
        const vars = tup[1].split(',').map((v, k) => sanitizeIdent(v.trim(), li * 10 + k)), rhs = tup[2].trim(), tmp = `_tup_${li}`;
        const mM = rhs.match(/(?:ta\.)?macd\s*\(([^)]+)\)/), mB = rhs.match(/(?:ta\.)?bb\s*\(([^)]+)\)/), mS = rhs.match(/(?:ta\.)?supertrend\s*\(([^)]+)\)/), mD = rhs.match(/(?:ta\.)?dmi\s*\(([^)]+)\)/);
        if (mM) { decls.push(`const ${tmp} = ta.macd(${mM[1]});`); bindT(tmp, vars, ['macd', 'signal', 'hist']); continue; }
        if (mB) { decls.push(`const ${tmp} = ta.bb(${mB[1]});`); bindT(tmp, vars, ['basis', 'upper', 'lower']); continue; }
        if (mS) { const a = mS[1].split(',').map((x) => x.trim()); decls.push(`const ${tmp} = ta.supertrend(${a.length >= 2 ? `${a[1]}, ${a[0]}` : (a[0] || '10, 3')});`); bindT(tmp, vars, ['line || ' + tmp + '.supertrend', 'dir || ' + tmp + '.direction']); continue; }
        if (mD) { decls.push(`const ${tmp} = _ext.dmi(${mD[1]});`); bindT(tmp, vars, ['plusDI', 'minusDI', 'adx']); continue; }
      }

      const inpM = line.match(/^(?:(?:int|float|bool|string|series)\s+)?([a-zA-Z_]\w*)\s*=\s*input(?:\.(int|float|bool|string|source))?\s*\(([^)]*)\)/);
      if (inpM) {
        const vN = sanitizeIdent(inpM[1], li), rt = (inpM[2] || '').toLowerCase(), args = inpM[3].split(',').map((s) => s.trim());
        const def = (args[0] || '14').replace(/^defval\s*=\s*/i, '').trim();
        const tR = (args.find((a) => /^title\s*=/.test(a)) || args[1] || `"${vN}"`).replace(/^title\s*=\s*/i, '').trim(), tC = /^['"]/.test(tR) ? tR : `"${vN}"`;
        let call = `input.int(${parseInt(def, 10) || 14}, ${tC})`;
        if (rt === 'source' || /^(?:close|open|high|low|hl2|hlc3|ohlc4)$/.test(def)) call = `input.source(${/^(?:close|open|high|low|hl2|hlc3|ohlc4)$/.test(def) ? def : 'close'}, ${tC})`;
        else if (rt === 'bool' || /^(?:true|false)$/.test(def)) call = `input.bool(${def === 'true'}, ${tC})`;
        else if (rt === 'string' || /^['"]/.test(def)) call = `input.string(${/^['"]/.test(def) ? def : `"${def}"`}, ${tC})`;
        else if (rt === 'float' || /\./.test(def)) call = `input.float(${Number(def) || 2.0}, ${tC})`;
        decls.push(`const ${vN} = ${call};`); declared.add(vN); continue;
      }

      const hlM = line.match(/^hline\s*\(([^)]+)\)/);
      if (hlM) { const p = hlM[1].split(',').map((s) => s.trim()), v = parseFloat(p[0]); if (Number.isFinite(v)) hlines.push(`plotHLine(${v}, { title: ${p[1] && /^['"]/.test(p[1]) ? p[1] : `"Nivel ${v}"`}, color: 'rgba(148,163,184,0.45)', lineStyle: 'dashed' });`); continue; }

      const psM = line.match(/^plotshape\s*\(([^)]+)\)/i);
      if (psM) {
        const b = psM[1], f = b.split(',')[0].replace(/^series\s*=\s*/i, '').trim(), dn = /triangledown|arrowdown|abovebar|sell|short|bear|red|maroon/i.test(b);
        shapes.push(mkSig(translatePineExpr(f), dn, mapPineColor((b.match(/color\s*=\s*([^,)]+)/i) || [])[1], dn ? '#f43f5e' : '#10b981'), (b.match(/text\s*=\s*['"]([^'"]+)['"]/i) || [])[1])); continue;
      }

      const acM = line.match(/^alertcondition\s*\(([^,]+),\s*(?:title\s*=\s*)?['"]([^'"]+)['"]/i);
      if (acM) { shapes.push(mkSig(translatePineExpr(acM[1]), /sell|short|bear|bajista|venta/i.test(acM[2]))); continue; }

      const plM = line.match(/^plot\s*\(([^)]+)\)/);
      if (plM) {
        const b = plM[1], args = b.split(',').map((s) => s.trim()), ser = translatePineExpr(args[0].replace(/^series\s*=\s*/i, '').trim());
        const tM = b.match(/title\s*=\s*['"]([^'"]+)['"]/i) || (args[1] && /^['"]([^'"]+)['"]$/.test(args[1]) ? [null, args[1].slice(1, -1)] : null);
        const col = mapPineColor((b.match(/color\s*=\s*([^,)]+)/i) || [])[1], pal[cIdx++ % pal.length]), pT = (tM ? tM[1] : `Linea ${plots.length + 1}`).replace(/'/g, ''), lw = Number((b.match(/linewidth\s*=\s*(\d+(?:\.\d+)?)/i) || [])[1] || 2);
        plots.push(/style_histogram|style_columns/i.test(b) ? `plotHist(${ser}, { title: '${pT}', color: '${col}' });` : `plot(${ser}, { title: '${pT}', color: '${col}', lineWidth: ${lw} });`); continue;
      }

      const asg = line.match(/^(?:(?:var|int|float|bool|series)\s+)?([a-zA-Z_]\w*)\s*=\s*(.+)$/);
      if (asg && !/^[=!<>]/.test(asg[2])) {
        const vN = sanitizeIdent(asg[1], li);
        if (!declared.has(vN) && !/input\.|color\.|table\.|line\.new|box\.new|label\.new|array\.|matrix\./.test(asg[2])) { decls.push(`const ${vN} = ${translatePineExpr(asg[2])};`); declared.add(vN); }
      }
    }

    if (!shapes.length && opts?.autoSignals !== false) {
      const sers = decls.map((d) => d.match(/^const\s+(\w+)\s*=\s*(?:ta\.|_ext\.)/)?.[1]).filter(Boolean);
      if (sers.length >= 2) { shapes.push(mkSig(`ta.crossover(${sers[0]}, ${sers[1]})`, false), mkSig(`ta.crossunder(${sers[0]}, ${sers[1]})`, true)); warnings.push(`Señales BUY/SELL generadas por cruce (${sers[0]}/${sers[1]}).`); }
      else if (sers.length === 1 && overlay) { shapes.push(mkSig(`ta.crossover(close, ${sers[0]})`, false), mkSig(`ta.crossunder(close, ${sers[0]})`, true)); warnings.push(`Señales BUY/SELL por cruce con ${sers[0]}.`); }
    }
    if (!plots.length && !shapes.length) {
      decls.push('const fast = ta.ema(close, input.int(9, "EMA Rapida"));', 'const slow = ta.ema(close, input.int(21, "EMA Lenta"));');
      plots.push("plot(fast, { title: 'EMA Rapida', color: '#38bdf8', lineWidth: 2 });", "plot(slow, { title: 'EMA Lenta', color: '#f59e0b', lineWidth: 2 });");
      shapes.push(mkSig('ta.crossover(fast, slow)', false), mkSig('ta.crossunder(fast, slow)', true));
      warnings.push('Script Pine complejo: usa "🤖 Super-Agente IA" para traducción 1:1 avanzada.');
    }
    return { code: [`// [SV5-L65 TRANSPILADOR] Pine -> StratView-5`, `indicator(${JSON.stringify(title)}, { overlay: ${overlay} });`, buildVecHelpers(), '', ...decls, '', ...hlines, ...plots, ...shapes].join('\n'), title, overlay, lang: 'pine', warnings };
  }

  function transpileMQLorPythonToSV5(rawCode, lang, opts) {
    const raw = String(rawCode || ''), title = opts?.name || (lang === 'mql' ? 'Indicador MQL5 (L6-5)' : 'Indicador Python (L6-5)');
    const decls = [], plots = [], shapes = [], hlines = [], warnings = [], nums = [];
    let overlay = true;
    const addInp = (name, def, isF) => { const id = sanitizeIdent(name, nums.length); if (nums.includes(id)) return id; nums.push(id); decls.push(`const ${id} = input.${isF ? 'float' : 'int'}(${def}, ${JSON.stringify(id)});`); return id; };

    if (lang === 'mql') {
      const re = /input\s+(int|double|bool)\s+(\w+)\s*=\s*([^;]+);/g; let m;
      while ((m = re.exec(raw)) && nums.length < 10) {
        const v = m[3].trim();
        if (m[1] === 'bool') decls.push(`const ${sanitizeIdent(m[2], nums.length)} = input.bool(${/true/i.test(v)}, ${JSON.stringify(m[2])});`);
        else addInp(m[2], m[1] === 'double' ? (parseFloat(v) || 2.0) : (parseInt(v, 10) || 14), m[1] === 'double');
      }
    }
    const h = { ema: /\b(?:iMA\([^)]*MODE_EMA|ewm\(|talib\.EMA|ta\.ema)/i.test(raw), sma: /\b(?:iMA\([^)]*MODE_SMA|rolling\([^)]+\)\.mean|talib\.SMA|ta\.sma)/i.test(raw), rsi: /\b(?:iRSI|talib\.RSI|ta\.rsi)/i.test(raw), macd: /\b(?:iMACD|talib\.MACD|ta\.macd)/i.test(raw), bb: /\b(?:iBands|talib\.BBANDS|ta\.bb)/i.test(raw), atr: /\b(?:iATR|talib\.ATR|ta\.atr)/i.test(raw), adx: /\b(?:iADX|talib\.ADX|ta\.adx)/i.test(raw), cci: /\b(?:iCCI|talib\.CCI|ta\.cci)/i.test(raw) };

    if (h.ema || h.sma || (!h.rsi && !h.macd && !h.bb && !h.adx && !h.cci)) {
      const f = addInp('fastLen', 9, false), s = addInp('slowLen', 21, false), fn = h.sma && !h.ema ? 'ta.sma' : 'ta.ema';
      decls.push(`const maFast = ${fn}(close, ${f});`, `const maSlow = ${fn}(close, ${s});`);
      plots.push("plot(maFast, { title: 'MA Rapida', color: '#38bdf8', lineWidth: 2 });", "plot(maSlow, { title: 'MA Lenta', color: '#f59e0b', lineWidth: 2 });");
      shapes.push(mkSig('ta.crossover(maFast, maSlow)', false), mkSig('ta.crossunder(maFast, maSlow)', true));
    }
    if (h.bb) {
      decls.push(`const bbRes = ta.bb(close, ${addInp('bbLen', 20, false)}, ${addInp('bbMult', 2.0, true)});`);
      plots.push("plot(bbRes.upper, { title: 'BB Sup', color: '#94a3b8', lineWidth: 1, lineStyle: 'dashed' });", "plot(bbRes.lower, { title: 'BB Inf', color: '#94a3b8', lineWidth: 1, lineStyle: 'dashed' });", "plotFill(bbRes.upper, bbRes.lower, { color: 'rgba(56,189,248,0.10)' });");
    }
    if (h.rsi && !h.ema && !h.sma && !h.bb) {
      overlay = false; const rl = addInp('rsiLen', 14, false), ob = addInp('rsiOB', 70, false), os = addInp('rsiOS', 30, false);
      decls.push(`const rsiVal = ta.rsi(close, ${rl});`); plots.push("plot(rsiVal, { title: 'RSI', color: '#a855f7', lineWidth: 2 });");
      hlines.push(`plotHLine(${ob}, { title: 'OB', color: '#f43f5e', lineStyle: 'dashed' });`, `plotHLine(${os}, { title: 'OS', color: '#10b981', lineStyle: 'dashed' });`);
      shapes.push(mkSig(`_vRise(rsiVal, ${os})`, false), mkSig(`_vFall(rsiVal, ${ob})`, true));
    }
    if (h.macd && !h.ema && !h.sma && !h.bb) {
      overlay = false; decls.push(`const macdRes = ta.macd(close, ${addInp('macdFast', 12, false)}, ${addInp('macdSlow', 26, false)}, ${addInp('macdSig', 9, false)});`);
      plots.push("plotHist(macdRes.hist, { title: 'MACD Hist', color: '#38bdf8' });", "plot(macdRes.macd, { title: 'MACD', color: '#10b981', lineWidth: 2 });", "plot(macdRes.signal, { title: 'Signal', color: '#f59e0b', lineWidth: 1.5 });");
      shapes.push(mkSig('ta.crossover(macdRes.macd, macdRes.signal)', false), mkSig('ta.crossunder(macdRes.macd, macdRes.signal)', true));
    }
    if (h.atr) decls.push(`const atrVal = ta.atr(${addInp('atrLen', 14, false)});`);
    if (h.adx) decls.push(`const adxVal = _ext.adx(${addInp('adxLen', 14, false)});`);
    if (h.cci) decls.push(`const cciVal = _ext.cci(close, ${addInp('cciLen', 20, false)});`);
    if (lang === 'generic') warnings.push('Plantilla base generada. Para lógica 1:1 compleja usa "🤖 Super-Agente IA".');
    return { code: [`// [SV5-L65 TRANSPILADOR] ${lang.toUpperCase()} -> StratView-5`, `indicator(${JSON.stringify(title)}, { overlay: ${overlay} });`, buildVecHelpers(), '', ...decls, '', ...hlines, ...plots, ...shapes].join('\n'), title, overlay, lang, warnings };
  }

  function convertLocal(rawCode, opts) {
    const det = detectLanguage(rawCode);
    if (det.lang === 'empty') return { ok: false, error: 'Pega primero el código del indicador.', detected: det };
    if (det.lang === 'sv5_indicator') {
      const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(rawCode, opts) : null;
      return { ok: true, alreadyNative: true, detected: det, code: String(rawCode).trim(), title: val?.title || opts?.name || 'Indicador Nativo', warnings: ['Ya está en formato nativo de StratView-5.'], validation: val };
    }
    const res = det.lang === 'pine' ? transpilePineToSV5(rawCode, opts) : transpileMQLorPythonToSV5(rawCode, det.lang, opts);
    const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(res.code, { name: res.title, bars: opts?.bars }) : null;
    return { ok: !val || val.ok, detected: det, ...res, validation: val };
  }

  function getAIConfig() {
    const def = { provider: 'openai', model: 'gpt-4o-mini', apiKey: '', endpoint: '' };
    try { return Object.assign(def, JSON.parse(global.localStorage?.getItem(AI_CFG_KEY) || '{}')); } catch (_) { return def; }
  }
  function setAIConfig(patch) { const next = Object.assign(getAIConfig(), patch || {}); try { global.localStorage?.setItem(AI_CFG_KEY, JSON.stringify(next)); } catch (_) {} return next; }

  function buildSystemPrompt() {
    return [
      'Convierte el indicador a JS 100% nativo para StratView-5 (SV5IndicatorEngine). Responde SOLO con código JS válido sin markdown extra.',
      'Globales YA inyectadas (NO redeclarar): bars, len, time, open, high, low, close, volume, hl2, hlc3, ohlc4, _Symbol, ta, input, indicator, color.',
      'Nativas: indicator(title,{overlay}), input.int/float/bool/string/source(def,title), ta.ema/sma/rma/wma/hma/vwma/dema/tema/tr/atr/rsi/stdev/bb/macd/highest/lowest/linreg/supertrend/donchian/keltner/stoch/pivothigh/pivotlow/change/crossover/crossunder/nz/na.',
      'Extras vía const _ext = window.SV5L65IndRuntime.ext(bars): cci, dmi, adx, mfi, obv, vwap, sar, willr, roc, mom, zlema, alma, rising, falling, barssince, valuewhen, heikinAshi, shift, fixnan, cum.',
      'Dibujo: plot(arr,{title,color,lineWidth,lineStyle}), plotHist, plotArea, plotFill, plotShape(boolArr,{style:"triangleUp"|"triangleDown",location:"belowbar"|"abovebar",color,text}), plotLabel, plotHLine, plotBg, plotTable.',
      'Expón parámetros con input.*, dibuja plots y emite señales BUY/SELL con plotShape para L6-1/L6-2. Cero lookahead, 0 errores.'
    ].join('\n');
  }

  const buildAIPromptForClipboard = (rawCode) => `${buildSystemPrompt()}\n\n--- CÓDIGO ORIGEN (${detectLanguage(rawCode).label}) ---\n${String(rawCode || '').trim()}`;
  const extractJSFromReply = (txt) => { const s = String(txt || '').trim(), f = s.match(/```(?:javascript|js)?\s*\n([\s\S]*?)```/i); return (f ? f[1] : s).trim(); };

  async function callAIProvider(cfg, messages) {
    const prov = cfg.provider || 'openai', key = String(cfg.apiKey || '').trim();
    if (!key && prov !== 'custom') throw new Error('Configura tu API Key en Ajustes IA (o usa Conversor Local / Copiar Prompt).');
    if (prov === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(key)}`;
      const prompt = messages.map((m) => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n');
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.1 } }) });
      const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || `Gemini HTTP ${r.status}`);
      return j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }
    const url = (prov === 'custom' && cfg.endpoint) ? cfg.endpoint : 'https://api.openai.com/v1/chat/completions';
    const headers = { 'Content-Type': 'application/json' }; if (key) headers.Authorization = `Bearer ${key}`;
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ model: cfg.model || 'gpt-4o-mini', temperature: 0.1, messages }) });
    const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || `AI HTTP ${r.status}`);
    return j?.choices?.[0]?.message?.content || '';
  }

  async function convertWithAI(rawCode, opts) {
    const cfg = Object.assign(getAIConfig(), opts?.aiCfg || {}), det = detectLanguage(rawCode);
    const messages = [{ role: 'system', content: buildSystemPrompt() }, { role: 'user', content: `Convierte este indicador (${det.label}) a StratView-5 nativo:\n\n${String(rawCode || '').trim()}` }];
    let lastCode = '', lastVal = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      opts?.onProgress?.(`🤖 Super-Agente IA — Intento ${attempt}/3...`);
      lastCode = extractJSFromReply(await callAIProvider(cfg, messages));
      lastVal = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(lastCode, { bars: opts?.bars, name: opts?.name || 'IA L6-5' }) : { ok: true };
      if (lastVal && lastVal.ok && lastVal.health !== 'EMPTY_OUTPUT') return { ok: true, attempts: attempt, detected: det, code: lastCode, title: lastVal.title || opts?.name || 'Indicador IA L6-5', validation: lastVal, warnings: [] };
      messages.push({ role: 'assistant', content: lastCode }, { role: 'user', content: `Falló validación (${lastVal?.stage || 'runtime'}): ${lastVal?.error || 'Sin plots ni señales'}. Corrige y devuelve SOLO el JS completo.` });
    }
    return { ok: false, attempts: 3, detected: det, code: lastCode, error: lastVal?.error || 'No superó validación tras 3 intentos.', validation: lastVal };
  }

  const API = { VERSION, AI_CFG_KEY, detectLanguage, convertLocal, convertWithAI, transpilePineToSV5, transpileMQLorPythonToSV5, getAIConfig, setAIConfig, buildSystemPrompt, buildAIPromptForClipboard };
  global.SV5L65IndTranspiler = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-transpiler.js