/* ============================================================================
 * STRATVIEW-5 · FASE L6-5 · TRANSPILADOR 1:1 + SUPER-AGENTE IA (vL6-5.13)
 * - Paridad Visual & Lógica 1:1 con TradingView (defval exactos, color(na), box.delete)
 * - Escudo Anti-Tapado + Anti-xloc.bar_time (solo índices 0..len-1, cero time[i])
 * - Auditor Universal (CHoCH/BMS/SMS/BOS/MSS, Forex 5-dec, <=250 cajas si box.delete)
 * - Offset vertical ±0.25*ATR + kebab-case en plotTable + presupuesto por módulo
 * - Gemini en vivo (cascada + backoff 2.2s en 503/429) + 3 rondas Sandbox (48KB)
 * ============================================================================ */
(function (global) {
  'use strict';

  const VERSION = 'vL6-5.13';
  const AI_CFG_KEY = 'sv5_l65_ai_cfg_v1';
  const PROVIDERS = {
    gemini: {
      name: 'Google Gemini (Gratis)', defaultModel: 'gemini-3.8-flash',
      fallbackModels: ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', maxTokens: 16384
    },
    groq: { name: 'Groq Llama 3.3 (Gratis)', defaultModel: 'llama-3.3-70b-versatile', endpoint: 'https://api.groq.com/openai/v1/chat/completions', maxTokens: 8192 },
    openai: { name: 'OpenAI (GPT-4.1 / GPT-4o)', defaultModel: 'gpt-4.1-mini', endpoint: 'https://api.openai.com/v1/chat/completions', maxTokens: 12000 },
    deepseek: { name: 'DeepSeek Coder / Chat', defaultModel: 'deepseek-chat', endpoint: 'https://api.deepseek.com/v1/chat/completions', maxTokens: 8192 },
    custom: { name: 'Custom / Ollama (OpenAI API)', defaultModel: 'qwen2.5-coder:14b', endpoint: 'http://localhost:11434/v1/chat/completions', maxTokens: 8192 }
  };

  function getAIConfig() {
    const def = { provider: 'gemini', model: PROVIDERS.gemini.defaultModel, apiKey: '', customUrl: '' };
    try {
      const s = JSON.parse(localStorage.getItem(AI_CFG_KEY) || 'null');
      if (!s || typeof s !== 'object') return def;
      const p = PROVIDERS[s.provider] ? s.provider : 'gemini';
      let model = String(s.model || PROVIDERS[p].defaultModel).trim();
      if (p === 'gemini' && /^(?:gemini-2\.5-flash|gemini-2\.0-flash|gemini-3\.5-flash-lite)$/i.test(model)) model = PROVIDERS.gemini.defaultModel;
      return { provider: p, model, apiKey: String(s.apiKey || '').trim(), customUrl: String(s.customUrl || '').trim() };
    } catch (_) { return def; }
  }

  function saveAIConfig(cfg) {
    const cur = getAIConfig(), p = PROVIDERS[cfg?.provider] ? cfg.provider : cur.provider;
    const next = { provider: p, model: String(cfg?.model || PROVIDERS[p].defaultModel).trim(), apiKey: cfg?.apiKey !== undefined ? String(cfg.apiKey).trim() : cur.apiKey, customUrl: cfg?.customUrl !== undefined ? String(cfg.customUrl).trim() : cur.customUrl };
    try { localStorage.setItem(AI_CFG_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function detectLanguage(raw) {
    const s = String(raw || '').trim();
    if (!s) return { lang: 'unknown', label: 'Vacío', confidence: 0 };
    if (/\/\/@version\s*=\s*[2-6]|\b(?:indicator|study)\s*\([^)]*(?:overlay\s*=|shorttitle\s*=)|\bta\.(?:ema|sma|rma|rsi|atr|macd|crossover|pivothigh)|plotshape\s*\(|input\.(?:int|float|bool|source)\s*\(/i.test(s) && !/\bconst\s+\w+\s*=\s*(?:input|ema|sma)\b/.test(s)) return { lang: 'pine', label: 'TradingView Pine Script', confidence: 99 };
    if (/#property\s+indicator_|\bOnCalculate\s*\(|\bSetIndexBuffer\s*\(|\biMA\s*\(|\biATR\s*\(/i.test(s)) return { lang: 'mql', label: 'MetaTrader MQL5/MQL4', confidence: 96 };
    if (/^\s*(?:import\s+(?:pandas|numpy|talib)|def\s+\w+\s*\()/m.test(s) && /\bdf\[['"](?:close|high|low|open)['"]\]/i.test(s)) return { lang: 'python', label: 'Python (Pandas/TA)', confidence: 92 };
    if (/\bindicator\s*\(\s*['"][^'"]+['"]\s*(?:,\s*\{|\))/.test(s) && /\b(?:plot|plotShape|plotLabel|plotLine|plotBox|plotTable|plotFill)\s*\(/.test(s)) return { lang: 'sv5', label: 'StratView-5 Nativo (JS)', confidence: 98 };
    return { lang: 'pine', label: 'Pine / Script Genérico', confidence: 65 };
  }

  function extractTitle(raw) {
    const s = String(raw || ''), m1 = s.match(/(?:indicator|study|strategy)\s*\(\s*["']([^"']{2,90})["']/i);
    if (m1) return m1[1].trim();
    const m2 = s.match(/#property\s+description\s+"([^"]{2,80})"/i);
    return m2 ? m2[1].trim() : 'Indicador Importado TV';
  }

  function analyzeComplexity(raw, lang) {
    const s = String(raw || ''), features = [];
    if (lang === 'sv5') return { isAdvanced: false, features: [] };
    if (lang === 'mql' || lang === 'python') return { isAdvanced: true, features: [lang === 'mql' ? 'MQL5/MQL4 OnCalculate' : 'Python Pandas/NumPy'] };
    const checks = [
      [/\bline\.new\s*\(/, 'line.new (líneas dinámicas)'], [/\blabel\.new\s*\(/, 'label.new (etiquetas dinámicas)'],
      [/\bbox\.new\s*\(/, 'box.new (cajas/zonas SMC/Fib)'], [/\btable\.new\s*\(/, 'table.new (tablas dashboard)'],
      [/\bpolyline\.new\s*\(/, 'polyline.new'], [/\barray\.(?:new|push|get|set|from|shift|pop)\b/, 'array.* (estructuras dinámicas)'],
      [/\b(?:matrix|map)\./, 'matrix/map'], [/^\s*import\s+[\w/]+/m, 'import (bibliotecas Pine)'],
      [/^\s*(?:export\s+)?(?:type|method)\s+\w+/m, 'type/method (objetos Pine v5/v6)'], [/\brequest\.security\b/, 'request.security (multi-TF)'],
      [/^\s*\w+\s*\([^)]*\)\s*=>\s*$/m, 'funciones multilínea custom'], [/^\s*(?:for|while|switch)\b/m, 'bucles for/while/switch']
    ];
    for (const [rx, label] of checks) if (rx.test(s)) features.push(label);
    return { isAdvanced: features.length > 0, features };
  }

  function joinContinuationLines(src) {
    const lines = String(src || '').split(/\r?\n/), out = [];
    let cur = '';
    for (const rawLine of lines) {
      const clean = rawLine.replace(/\/\/.*$/, '');
      if (!clean.trim()) continue;
      if (/^\s+/.test(rawLine) && cur) cur += ' ' + clean.trim();
      else { if (cur) out.push(cur); cur = clean.trim(); }
    }
    if (cur) out.push(cur);
    return out;
  }

  function mapPineColor(txt) {
    const s = String(txt || '').toLowerCase(), hex = s.match(/#[0-9a-f]{6}/i);
    if (hex) return hex[0];
    const tbl = { green: '#10b981', lime: '#22c55e', red: '#ef4444', maroon: '#dc2626', blue: '#38bdf8', aqua: '#06b6d4', yellow: '#eab308', orange: '#f97316', purple: '#a855f7', fuchsia: '#d946ef', white: '#f8fafc', gray: '#94a3b8', teal: '#14b8a6' };
    for (const [k, v] of Object.entries(tbl)) if (s.includes(k)) return v;
    return '#38bdf8';
  }

  function translateSimplePineExpr(expr) {
    return String(expr || '').trim()
      .replace(/\bta\.(ema|sma|rma|wma|hma|vwma|atr|rsi|stdev|highest|lowest|pivothigh|pivotlow|change|crossover|crossunder)\s*\(/g, '$1(')
      .replace(/\bmath\.(abs|max|min|sqrt|pow|round|floor|ceil|log)\s*\(/g, 'Math.$1(')
      .replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\s+/g, '!').replace(/\bna\b/g, 'NaN');
  }

  function transpileLocal(raw) {
    const src = String(raw || '').trim();
    if (!src) return { ok: false, error: 'Pega el código del indicador primero.', code: '' };
    const det = detectLanguage(src), title = extractTitle(src);
    if (det.lang === 'sv5') {
      const cleaned = global.SV5L65IndRuntime?.sanitizeVisualCode ? global.SV5L65IndRuntime.sanitizeVisualCode(src) : src;
      const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(cleaned, { name: title }) : null;
      return { ok: !val || val.ok, mode: 'native', lang: det, title, code: cleaned, validation: val, warnings: [], needsAI: false };
    }
    const cx = analyzeComplexity(src, det.lang);
    if (cx.isAdvanced) {
      return { ok: false, needsAI: true, mode: 'needs_ai', lang: det, title, code: '', detectedFeatures: cx.features, error: `Indicador con ${det.label} avanzado (${cx.features.slice(0, 5).join(', ')}). Usa 🤖 Super-Agente IA o 📋 Prompt IA para fidelidad 1:1.` };
    }
    const overlayMatch = src.match(/overlay\s*=\s*(true|false)/i), overlay = overlayMatch ? overlayMatch[1].toLowerCase() === 'true' : true;
    const stmts = joinContinuationLines(src);
    const header = [`// [SV5-L65 TRANSPILADOR FIEL ${VERSION}] ${det.label} -> StratView-5`, `indicator(${JSON.stringify(title)}, { overlay: ${overlay} });`, `const _ext = (typeof window !== 'undefined' && window.SV5L65IndRuntime) ? window.SV5L65IndRuntime.ext(bars) : null;`];
    const body = [], declared = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'time', 'bars', 'len']), warnings = [];
    const safeName = (k) => k.replace(/[^a-zA-Z0-9_$]/g, '_'), isJsValid = (line) => { try { new Function(line); return true; } catch (_) { return false; } };
    for (const st of stmts) {
      if (/^(?:\/\/@version|indicator\s*\(|study\s*\(|strategy\s*\(|barcolor\s*\()/.test(st)) continue;
      const mIn = st.match(/^(?:(?:var|int|float|bool|string)\s+)?([a-zA-Z_]\w*)\s*=\s*input(?:\.(int|float|bool|string|source))?\s*\((.*)\)\s*$/);
      if (mIn) {
        const vName = safeName(mIn[1]), kind = mIn[2] || 'float', args = mIn[3], firstArg = args.split(',')[0].replace(/defval\s*=\s*/i, '').trim() || (kind === 'bool' ? 'true' : '14'), tM = args.match(/(?:title\s*=\s*)?["']([^"']+)["']/);
        const line = `const ${vName} = input.${kind}(${translateSimplePineExpr(firstArg)}, ${JSON.stringify(tM ? tM[1] : vName)});`;
        if (!declared.has(vName) && isJsValid(line)) { declared.add(vName); body.push(line); }
        continue;
      }
      const mHl = st.match(/^hline\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mHl) { const line = `plotHLine(${translateSimplePineExpr(mHl[1])}, { color: '${mapPineColor(mHl[2] || '#64748b')}', lineStyle: 'dashed' });`; if (isJsValid(line)) body.push(line); continue; }
      const mSh = st.match(/^plotshape\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mSh) {
        const cond = translateSimplePineExpr(mSh[1]), rest = mSh[2] || '', txtM = rest.match(/text\s*=\s*["']([^"']+)["']/i), isDn = /abovebar|triangledown|labeldown|red/i.test(rest);
        const line = `plotShape(${cond}, { style: '${isDn ? 'triangleDown' : 'triangleUp'}', location: '${isDn ? 'abovebar' : 'belowbar'}', size: 'small', color: '${mapPineColor(rest || (isDn ? 'red' : 'green'))}', text: ${JSON.stringify(txtM ? txtM[1] : '')} });`;
        if (isJsValid(line)) body.push(line);
        continue;
      }
      const mPl = st.match(/^(?:[a-zA-Z_]\w*\s*=\s*)?plot\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mPl) { const rest = mPl[2] || '', tM = rest.match(/title\s*=\s*["']([^"']+)["']/i), line = `plot(${translateSimplePineExpr(mPl[1])}, { title: ${JSON.stringify(tM ? tM[1] : 'Plot')}, color: '${mapPineColor(rest)}', lineWidth: 2 });`; if (isJsValid(line)) body.push(line); continue; }
      const mAs = st.match(/^(?:(?:var|int|float|bool|string|series)\s+)?([a-zA-Z_]\w*)\s*=\s*(.+)$/);
      if (mAs && !/^\s*(?:if|for|while|switch)\b/.test(mAs[2])) {
        const vName = safeName(mAs[1]), expr = translateSimplePineExpr(mAs[2]), line = declared.has(vName) ? `${vName} = ${expr};` : `let ${vName} = ${expr};`;
        if (isJsValid(line)) { declared.add(vName); body.push(line); } else warnings.push(`Expresión compleja omitida: ${st.slice(0, 60)}`);
      }
    }
    const code = header.concat(body).join('\n');
    const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(code, { name: title }) : null;
    if (val && (!val.ok || val.chartVisualCount === 0)) {
      return { ok: false, needsAI: true, mode: 'needs_ai', lang: det, title, code: '', detectedFeatures: warnings.length ? warnings.slice(0, 4) : ['Lógica Pine no directa'], error: `El traductor rápido 0ms no pudo reproducir 1:1 (${val.error || '0 dibujos'}). Usa 🤖 Super-Agente IA o 📋 Prompt IA.` };
    }
    return { ok: true, needsAI: false, mode: 'local', lang: det, title, code, warnings, validation: val };
  }

  function unwrapFunctionWrapper(code) {
    let s = String(code || '').trim();
    const m = s.match(/^\(\s*function\s*\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*\)\s*;?$/);
    const m2 = !m ? s.match(/^(?:export\s+default\s+)?function\s+\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/) : null;
    const inner = m ? m[1] : (m2 ? m2[1] : null);
    if (inner && /\b(?:indicator|plot|plotLabel|plotLine|plotBox|plotShape|plotTable)\s*\(/.test(inner)) {
      s = inner.replace(/^\s*['"]use strict['"]\s*;?\s*/m, '').replace(/^\s*(?:const|let|var)\s*\{[^}]*\}\s*=\s*\w+\s*;?\s*$/gm, '').trim();
    }
    return s;
  }

  function stripCodeFences(text) {
    let s = String(text || '').trim();
    const fenced = s.match(/```(?:javascript|js|stratscript)?\s*([\s\S]*?)```/i);
    if (fenced) s = fenced[1].trim();
    s = unwrapFunctionWrapper(s.replace(/^`+|`+$/g, '').trim()).replace(/(['"])(top|bottom)_(left|right)\1/g, '$1$2-$3$1');
    return global.SV5L65IndRuntime?.sanitizeVisualCode ? global.SV5L65IndRuntime.sanitizeVisualCode(s) : s;
  }

  function buildMasterPrompt(rawCode, langLabel) {
    return [
      `Eres un compilador experto 1:1 de ${langLabel || 'TradingView Pine Script'} a StratView-5 JavaScript nativo.`,
      `OBJETIVO: Traduce TODOS los módulos, fórmulas, máquinas de estado, inputs y elementos visuales del código ORIGINAL con FIDELIDAD VISUAL Y LÓGICA 1:1 EXACTA a TradingView.`,
      `=== REGLA #0 (CRÍTICA): CÓDIGO DIRECTO + DEFAULTS EXACTOS DE INPUTS ===`,
      `- EMPIEZA LA LÍNEA 1 CON: indicator("Nombre Exacto", { overlay: true }); — PROHIBIDO envolver en IIFE/function/export.`,
      `- RESPETA 100% EL defval EXACTO DE CADA input.bool / input.string / input.int DEL ORIGINAL. Si en Pine un módulo viene en false (ej. Show Swings HH/HL, Premium/Discount, Dashboard, Auto Fib), DEBE quedar en false por defecto. PROHIBIDO activar etiquetas o módulos apagados en el original.`,
      `=== REGLA #1 (CRÍTICA — VELAS VISIBLES, ZERO BOX-SPAM, COORDENADAS X SOLO ÍNDICES 0..len-1) ===`,
      `- PROHIBIDO traducir barcolor(...) a plotBg(...). Para bgcolor(...) real usa rgba(r,g,b,0.10) (alpha<=0.16) o null.`,
      `- barToX(idx) SOLO acepta índices enteros [0, len-1]. PROHIBIDO xloc.bar_time o timestamps Unix time[i] (>1e7) en plotLabel/plotLine/plotBox: convierte SIEMPRE a índice entero de barra i.`,
      `- RESPETA box.delete/line.delete/label.delete Y MITIGACIÓN: gestiona los arrays en memoria durante el bucle y llama plotBox/plotLine/plotLabel AL FINAL solo con los elementos que SOBREVIVEN (NUNCA emitas cientos de FVG/OB mitigados que el original borra). Si en Pine border_color es na/transparente, pon borderColor: "rgba(0,0,0,0)", borderWidth: 0 y bgColor "rgba(r,g,b,0.16)".`,
      `=== API VERIFICADA DE SV5IndicatorEngine (YA INYECTADA) ===`,
      `- Series ('len'): bars, len, time, open, high, low, close, volume, hl2, hlc3, ohlc4, _Symbol`,
      `- Funciones serie (Float64Array(len) con NaN): ema, sma, rma, wma, hma, vwma, dema, tema, tr, atr, rsi, stdev, bb, macd, highest, lowest, linreg, supertrend, donchian, keltner, stoch, pivothigh, pivotlow, change, crossover, crossunder, nz, na`,
      `- Inputs: input.int(def,lbl,opts), input.float(def,lbl,opts), input.bool(def,lbl,opts), input.color("#hex",lbl,opts), input.source(close,lbl,opts), input.string(def,lbl,{options:[...]})`,
      `- Primitivas gráficas (PARIDAD VISUAL 1:1 CON TRADINGVIEW):`,
      `  • plot(seriesFloat64, { title: "Nombre", color: "#38bdf8", lineWidth: 2, lineStyle: "solid"|"dashed"|"dotted" });`,
      `  • plotFill(seriesA, seriesB, { color: "rgba(56,189,248,0.14)", bullColor: "rgba(34,197,94,0.16)", bearColor: "rgba(239,68,68,0.16)" });`,
      `  • plotShape(condArrOrIdx, { style: "triangleUp"|"triangleDown"|"arrowUp"|"arrowDown"|"circle"|"diamond"|"cross", location: "belowbar"|"abovebar", size: "tiny"|"small"|"normal", color: "#10b981", text: "", textColor: "#ffffff" }); // camelCase exacto`,
      `  • plotLabel(idx, price, "Texto", { style: "down"|"up"|"center", color: "rgba(0,0,0,0)", textColor: "#10b981", fontSize: 10 });`,
      `    ¡CRÍTICO! SOLO usa globo sólido (style:"down"|"up", color:"#hex") si el Pine original pasa un color de fondo OPACO explícito en label.new. Si Pine usa color=na, color=color(na), color.new(...,100) o label.style_none (ej. BOS, CHoCH, EQH, EQL, Strong High, Weak Low, BMS, SMS, Fib), usa SIEMPRE texto limpio transparente: { style: "center", color: "rgba(0,0,0,0)", textColor: "#...", fontSize: 10 }.`,
      `    ¡CERO TEXTO TACHADO! Si un texto transparente va junto a una línea horizontal en precio 'y', calcula const _atr14 = atr(14) fuera del bucle y ponlo en (y + _atr14[i]*0.25) arriba o (y - _atr14[i]*0.25) abajo.`,
      `  • plotLine(x1, y1, x2, y2, { color: "#10b981", width: 1.2, style: "solid"|"dashed"|"dotted", extendRight: false }); // PROHIBIDO text en plotLine: usa plotLabel(midX, y±atr*0.28)`,
      `  • plotBox(startIdx, topPrice, endIdx, bottomPrice, { bgColor: "rgba(34,197,94,0.16)", borderColor: "rgba(0,0,0,0)", borderWidth: 0, extendRight: true }); // OB activos: endIdx=len-1, extendRight:true`,
      `  • plotHLine(price, { color: "#64748b", lineWidth: 1, lineStyle: "dashed", axisLabelVisible: true });`,
      `  • plotTable("top-right"|"bottom-right"|"bottom-left"|"top-left", [[{ text: "M", color: "#fff" }, ...]], { title: "Stats" }); // SIEMPRE kebab-case y array 2D`,
      `=== REGLAS DE FIDELIDAD LÓGICA 1:1 Y 60 FPS ===`,
      `1. PROHIBIDO O(N²): calcula pivothigh/pivotlow/ema/sma/atr/rsi/highest/lowest UNA vez FUERA de bucles for; usa Number.isFinite(v), NUNCA v !== null.`,
      `2. DECIMALES ADAPTATIVOS FOREX: PROHIBIDO .toFixed(2) fijo en precios de gráfico (trunca EURUSD a 1.08). Usa siempre: const _fmtP = (p) => p.toFixed(Math.abs(p) < 10 ? 5 : (Math.abs(p) < 1000 ? 3 : 2));`,
      `3. PRESUPUESTO INDEPENDIENTE POR MÓDULO + MÁQUINAS DE ESTADO EXACTAS: Si el original define BOS/CHoCH/BMS/SMS/MSS, implementa TODAS sus condiciones y líneas horizontales sin omitirlas; probabilidades en [0%, 100%].`,
      `4. PROHIBIDO MÉTRICAS/TABLAS HARDCODEADAS FALSAS (ej. "Efficiency: 85%"). Calcula cada celda dinámicamente y respeta el toggle del dashboard. Responde SOLO con código JS limpio sin \`\`\`.`,
      `=== CÓDIGO ORIGINAL A CONVERTIR 1:1 ===`,
      String(rawCode || '').trim()
    ].join('\n');
  }

  function auditSemanticParity(val, rawSrc) {
    const issues = [], src = String(rawSrc || ''), compiled = val?.compiled;
    if (!compiled) return issues;
    const texts = [];
    for (const op of (compiled.canvasOps || [])) if (op && typeof op.text === 'string' && op.text.trim()) texts.push(op.text.trim());
    for (const tb of (compiled.tables || [])) {
      for (const row of (tb?.rows || [])) if (Array.isArray(row)) {
        for (const c of row) { const t = typeof c === 'string' ? c : (c && c.text != null ? String(c.text) : ''); if (t.trim()) texts.push(t.trim()); }
      }
    }
    const joined = texts.join(' | '), missingStruct = [];
    for (const tok of ['CHoCH', 'BMS', 'SMS', 'BOS', 'MSS']) {
      if (new RegExp(`["']\\s*${tok}(?:\\s*[:\\-]|\\s*["'])`, 'i').test(src) && !new RegExp(`\\b${tok}\\b`, 'i').test(joined)) missingStruct.push(tok);
    }
    if (missingStruct.length && (val.barCount || 0) >= 800) {
      issues.push(`El script original define las estructuras [${missingStruct.join(', ')}] pero NO se emitió ninguna en el gráfico. Implementa la máquina de estados completa 1:1 (NO omitas ${missingStruct.join('/')}).`);
    }
    for (const t of texts) {
      if (/(?:choch|bms|sms|bos|win|profit|prob)/i.test(t)) {
        const pm = t.match(/(-?\d+(?:\.\d+)?)\s*%/);
        if (pm) {
          const v = parseFloat(pm[1]);
          if (v > 100.01 || v < 0) { issues.push(`Probabilidad/porcentaje imposible detectado ("${t}"). Corrige la fórmula y denominador exactos del original (rango válido 0%..100%).`); break; }
        }
      }
    }
    return issues;
  }

  function needsRepair(val, code, rawSrc) {
    if (!val) return null;
    if (!val.ok) return val.error || 'Error al compilar en Sandbox.';
    if (Array.isArray(val.visualIssues) && val.visualIssues.length) return val.visualIssues.join(' | ');
    if (val.chartVisualCount === 0) return 'El indicador compiló pero generó 0 dibujos visibles en el gráfico.';
    if (val.slowLoop) return `Bucle lento O(N²) detectado (${val.compileMs}ms). Saca pivothigh/pivotlow/ema/sma/atr FUERA del bucle for.`;
    const src = String(rawSrc || ''), gen = String(code || ''), missing = [];
    if (/\b(?:plotLabel|plotLine|plotBox)\s*\(\s*time\s*\[|\b(?:plotLine|plotBox)\s*\([^,\n]+,[^,\n]+,\s*time\s*\[/.test(gen)) missing.push('PROHIBIDO usar time[i] (xloc.bar_time) en plotLabel/plotLine/plotBox: usa SIEMPRE índices enteros en [0, len-1].');
    if (/\b(?:price|lvl|fib|level)\w*\.toFixed\(\s*2\s*\)/i.test(gen)) missing.push('PROHIBIDO .toFixed(2) fijo en precios (trunca EURUSD a 1.08). Usa decimales adaptativos: p.toFixed(Math.abs(p)<10?5:Math.abs(p)<1000?3:2).');
    if (/\bbox\.delete\s*\(/i.test(src) && (val.boxCount || 0) > 250) missing.push(`Emitiste ${val.boxCount} cajas aunque el original usa box.delete() para borrar mitigadas. Gestiona el array en memoria y llama plotBox() AL FINAL solo con cajas activas/sobrevivientes.`);
    if (src.split(/\r?\n/).length > 600 && gen.split(/\r?\n/).length < 180) missing.push('Traducción truncada/incompleta: el script original supera 600 líneas; implementa TODOS los módulos (SMC, Order Blocks extendRight, FVG mitigados, Strong/Weak High/Low, EQH/EQL con ATR200).');
    if (/\bbarcolor\s*\(/i.test(src) && !/\bbgcolor\s*\(/i.test(src) && /\bplotBg\s*\(/.test(gen)) missing.push('ELIMINA plotBg(): el original solo usa barcolor() y NO bgcolor(); usar plotBg tapa las velas.');
    if (/\blabel\.new\s*\(/i.test(src) && (val.labelCount || 0) === 0) missing.push('El original usa label.new() pero no emitiste ningún plotLabel().');
    if (/\bline\.new\s*\(/i.test(src) && (val.lineCount || 0) === 0) missing.push('El original usa line.new() pero no emitiste ningún plotLine().');
    if (/\bbox\.new\s*\(/i.test(src) && (val.boxCount || 0) === 0) missing.push('El original usa box.new() pero no emitiste ningún plotBox() con rgba transparente.');
    if (/\blabel\.new\s*\(/i.test(src) && /\bline\.new\s*\(/i.test(src) && (val.barCount || 0) >= 1000 && ((val.labelCount || 0) + (val.lineCount || 0) < 30 || (val.lineCount || 0) < 10)) {
      missing.push(`Solo emitiste ${val.labelCount} etiquetas y ${val.lineCount} líneas en ${val.barCount} velas. Emite TODAS las líneas estructurales (BOS/CHoCH/S&R) sin omitir módulos.`);
    }
    missing.push(...auditSemanticParity(val, src));
    return missing.length ? missing.join(' | ') : null;
  }

  async function callGemini(cfg, prompt, notify) {
    const prov = PROVIDERS.gemini, queue = [cfg.model].concat(prov.fallbackModels || []).filter((m, i, a) => m && a.indexOf(m) === i);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let lastErr = null;
    for (let idx = 0; idx < queue.length; idx++) {
      const m = queue[idx];
      if (idx > 0) notify(`🔄 Reintentando con modelo respaldo ${m}...`);
      const url = prov.endpoint.replace('{model}', encodeURIComponent(m)) + `?key=${encodeURIComponent(cfg.apiKey)}`;
      const isThinking = /gemini-(?:2\.5|3|4)/i.test(m), genCfg = { temperature: 0.1, maxOutputTokens: prov.maxTokens };
      if (isThinking) genCfg.thinkingConfig = { thinkingLevel: 'MEDIUM', includeThoughts: false };
      const postReq = () => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: genCfg }) });
      let res = await postReq();
      for (const waitMs of (idx === 0 ? [2200, 3500] : [2200])) {
        if (res.status !== 503 && res.status !== 429) break;
        notify(`⏳ Gemini (${m}) HTTP ${res.status}, pausa backoff ${(waitMs / 1000).toFixed(1)}s y reintento...`);
        await sleep(waitMs);
        res = await postReq();
      }
      if (res.status === 400 && isThinking) { delete genCfg.thinkingConfig; res = await postReq(); }
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        lastErr = new Error(`Gemini (${m}) HTTP ${res.status}: ${txt.slice(0, 180)}`);
        if ([404, 429, 500, 503, 504].includes(res.status)) {
          if ((res.status === 503 || res.status === 429) && idx + 1 < queue.length) await sleep(2200);
          continue;
        }
        throw lastErr;
      }
      const data = await res.json(), parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('\n').trim();
      if (text) { cfg.model = m; return stripCodeFences(text); }
      lastErr = new Error(`Gemini (${m}) devolvió respuesta vacía.`);
    }
    throw lastErr || new Error('No se pudo obtener respuesta de Gemini.');
  }

  async function callLLM(cfg, prompt, notify) {
    if (!cfg.apiKey && cfg.provider !== 'custom') throw new Error(`Configura tu API Key en ⚙️ IA para ${PROVIDERS[cfg.provider]?.name || cfg.provider}.`);
    if (cfg.provider === 'gemini') return callGemini(cfg, prompt, notify);
    const prov = PROVIDERS[cfg.provider] || PROVIDERS.openai, url = cfg.provider === 'custom' && cfg.customUrl ? cfg.customUrl : prov.endpoint;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const res = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({ model: cfg.model || prov.defaultModel, temperature: 0.1, max_tokens: prov.maxTokens || 8192, messages: [{ role: 'system', content: 'Devuelve únicamente código JavaScript nativo de StratView-5 sin markdown ni explicaciones.' }, { role: 'user', content: prompt }] })
    });
    if (!res.ok) throw new Error(`${prov.name} HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 180)}`);
    const data = await res.json();
    return stripCodeFences(data?.choices?.[0]?.message?.content || '');
  }

  async function convertWithAI(rawCode, userCfg, onProgress) {
    const src = String(rawCode || '').trim();
    if (!src) return { ok: false, error: 'Pega primero el código del indicador.' };
    const cfg = Object.assign(getAIConfig(), userCfg || {}), det = detectLanguage(src), title = extractTitle(src);
    const notify = (msg) => { try { if (typeof onProgress === 'function') onProgress(msg); } catch (_) {} };
    try {
      notify(`🤖 Enviando a ${PROVIDERS[cfg.provider]?.name || cfg.provider} (${cfg.model})...`);
      let code = await callLLM(cfg, buildMasterPrompt(src, det.label), notify);
      if (!code) return { ok: false, error: 'La IA devolvió una respuesta vacía.' };
      let val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(code, { name: title }) : null;
      let repairs = 0, issue = needsRepair(val, code, src);
      while (issue && repairs < 3) {
        repairs++;
        notify(`🔧 Auto-reparando intento ${repairs}/3 (${issue.slice(0, 82)})...`);
        const fixPrompt = [
          `Tu código JS de StratView-5 falló la auditoría visual/semántica 1:1 en Sandbox:`,
          `PROBLEMAS A CORREGIR: ${issue}`,
          `REGLAS OBLIGATORIAS:`,
          `0. Línea 1: indicator("...", { overlay: true }); — PROHIBIDO IIFE. Respeta el defval EXACTO de cada input.bool (NO enciendas módulos en false).`,
          `1. VELAS VISIBLES + ZERO BOX-SPAM: PROHIBIDO plotBg() para barcolor(). Si hay box.delete(), emite plotBox() AL FINAL solo con cajas activas/no mitigadas (borderWidth:0 si border_color=na).`,
          `2. COORDENADAS X SOLO ÍNDICES [0..len-1]: PROHIBIDO xloc.bar_time / time[i] en plotLabel/plotLine/plotBox.`,
          `3. ESTILOS EXACTOS: plotShape en camelCase. Si Pine usa color=na/color(na) en label.new (BOS/CHoCH/EQH/EQL), usa SIEMPRE texto limpio { style: "center", color: "rgba(0,0,0,0)", textColor: "#..." } con offset ±0.25*ATR (PROHIBIDO globos sólidos inventados).`,
          `4. PARIDAD 1:1: funciones serie FUERA de for, Number.isFinite(v), precios Forex con decimales adaptativos (NUNCA .toFixed(2)), plotTable kebab-case ("top-right") sin métricas falsas, BOS/CHoCH/BMS/SMS completos.`,
          `Devuelve ÚNICAMENTE el código JavaScript corregido completo (sin markdown).`,
          `=== CÓDIGO ACTUAL CON FALLO ===`, code,
          `=== CÓDIGO ORIGINAL DE REFERENCIA (FIDELIDAD 1:1) ===`, src.slice(0, 48000)
        ].join('\n');
        const fixed = await callLLM(cfg, fixPrompt, notify);
        if (fixed) { code = fixed; val = global.SV5L65IndRuntime.validateIndicator(code, { name: title }); issue = needsRepair(val, code, src); }
        else break;
      }
      return { ok: !val || val.ok, mode: 'ai', lang: det, title, code, validation: val, repairs, usedModel: cfg.model, error: val && !val.ok ? val.error : null };
    } catch (e) {
      return { ok: false, mode: 'ai', lang: det, title, code: '', error: e?.message || String(e) };
    }
  }

  global.SV5L65IndTranspiler = {
    VERSION, AI_CFG_KEY, PROVIDERS, getAIConfig, saveAIConfig,
    detectLanguage, extractTitle, analyzeComplexity, transpileLocal,
    buildMasterPrompt, convertWithAI, stripCodeFences, unwrapFunctionWrapper
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l65-ind-transpiler.js