/* ============================================================================
 * STRATVIEW-5 — MÓDULO L6-5.2: DETECTOR, TRANSPILADOR FIEL & SUPER-AGENTE IA 1:1
 * Archivo: modules/sv5-l65-ind-transpiler.js
 * Versión: vL6-5.7 (Auditoría de Paridad Visual 1:1 label/line/box/table + anti-resumen + cascada 503)
 * ============================================================================ */
(function (global) {
  'use strict';

  const VERSION = 'vL6-5.7';
  const AI_CFG_KEY = 'sv5_l65_ai_cfg_v1';

  const PROVIDERS = {
    gemini: { name: 'Google Gemini (Gratis)', defaultModel: 'gemini-3.8-flash', fallbackModels: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'], endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', maxTokens: 16384 },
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
    const cur = getAIConfig();
    const p = PROVIDERS[cfg?.provider] ? cfg.provider : cur.provider;
    const next = { provider: p, model: String(cfg?.model || PROVIDERS[p].defaultModel).trim(), apiKey: cfg?.apiKey !== undefined ? String(cfg.apiKey).trim() : cur.apiKey, customUrl: cfg?.customUrl !== undefined ? String(cfg.customUrl).trim() : cur.customUrl };
    try { localStorage.setItem(AI_CFG_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function detectLanguage(raw) {
    const s = String(raw || '').trim();
    if (!s) return { lang: 'unknown', label: 'Vacío', confidence: 0 };
    if (/\/\/@version\s*=\s*[2-6]|\b(?:indicator|study)\s*\([^)]*(?:overlay\s*=|shorttitle\s*=)|\bta\.(?:ema|sma|rma|rsi|atr|macd|crossover|pivothigh)|plotshape\s*\(|input\.(?:int|float|bool|source)\s*\(/i.test(s) && !/\bconst\s+\w+\s*=\s*(?:input|ema|sma)\b/.test(s)) {
      return { lang: 'pine', label: 'TradingView Pine Script', confidence: 99 };
    }
    if (/#property\s+indicator_|\bOnCalculate\s*\(|\bSetIndexBuffer\s*\(|\biMA\s*\(|\biATR\s*\(/i.test(s)) return { lang: 'mql', label: 'MetaTrader MQL5/MQL4', confidence: 96 };
    if (/^\s*(?:import\s+(?:pandas|numpy|talib)|def\s+\w+\s*\()/m.test(s) && /\bdf\[['"](?:close|high|low|open)['"]\]/i.test(s)) return { lang: 'python', label: 'Python (Pandas/TA)', confidence: 92 };
    if (/\bindicator\s*\(\s*['"][^'"]+['"]\s*(?:,\s*\{|\))/.test(s) && /\b(?:plot|plotShape|plotLabel|plotLine|plotBox|plotTable|plotFill)\s*\(/.test(s)) return { lang: 'sv5', label: 'StratView-5 Nativo (JS)', confidence: 98 };
    return { lang: 'pine', label: 'Pine / Script Genérico', confidence: 65 };
  }

  function extractTitle(raw) {
    const s = String(raw || '');
    const m1 = s.match(/(?:indicator|study|strategy)\s*\(\s*["']([^"']{2,90})["']/i);
    if (m1) return m1[1].trim();
    const m2 = s.match(/#property\s+description\s+"([^"]{2,80})"/i);
    if (m2) return m2[1].trim();
    return 'Indicador Importado TV';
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

  function unwrapFunctionWrapper(code) {
    let s = String(code || '').trim();
    // Si la IA envolvió todo en (function(ctx) { ... }) sin llamarla, desenvolverla al nivel superior
    const m = s.match(/^\(\s*function\s*\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*\)\s*;?$/);
    const m2 = !m ? s.match(/^(?:export\s+default\s+)?function\s+\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/) : null;
    const inner = m ? m[1] : (m2 ? m2[1] : null);
    if (inner && /\b(?:indicator|plot|plotLabel|plotLine|plotBox|plotShape|plotTable)\s*\(/.test(inner)) {
      s = inner.replace(/^\s*['"]use strict['"]\s*;?\s*/m, '')
        .replace(/^\s*(?:const|let|var)\s*\{[^}]*\}\s*=\s*\w+\s*;?\s*$/gm, '')
        .trim();
    }
    return s;
  }

  function stripCodeFences(text) {
    let s = String(text || '').trim();
    const fenced = s.match(/```(?:javascript|js|stratscript)?\s*([\s\S]*?)```/i);
    if (fenced) s = fenced[1].trim();
    s = s.replace(/^`+|`+$/g, '').trim();
    return unwrapFunctionWrapper(s);
  }

  function joinContinuationLines(raw) {
    const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n'), out = [];
    let buf = '', depth = 0;
    for (const rawLine of lines) {
      const noCom = rawLine.replace(/\/\/.*$/, '');
      if (!noCom.trim()) { if (buf && depth <= 0) { out.push(buf); buf = ''; } continue; }
      const opens = (noCom.match(/[(\[{]/g) || []).length, closes = (noCom.match(/[)\]}]/g) || []).length;
      if (buf) { buf += ' ' + noCom.trim(); depth += opens - closes; }
      else if (opens > closes) { buf = noCom.trim(); depth = opens - closes; }
      else { out.push(noCom.trim()); continue; }
      if (depth <= 0) { out.push(buf); buf = ''; depth = 0; }
    }
    if (buf) out.push(buf);
    return out;
  }

  function mapPineColor(raw) {
    const c = String(raw || '').toLowerCase();
    if (/green|lime|teal|aqua/.test(c)) return '#22c55e'; if (/red|maroon|fuchsia/.test(c)) return '#ef4444';
    if (/blue|navy/.test(c)) return '#38bdf8'; if (/yellow|orange/.test(c)) return '#f59e0b';
    if (/purple/.test(c)) return '#a855f7'; if (/white/.test(c)) return '#f8fafc';
    if (/gray|silver/.test(c)) return '#94a3b8';
    const hex = String(raw || '').match(/#[0-9a-fA-F]{6}/); return hex ? hex[0] : '#38bdf8';
  }

  function translateSimplePineExpr(expr) {
    let e = String(expr || '').trim();
    e = e.replace(/\bcolor\.new\s*\(\s*([^,]+),\s*[^)]+\)/g, (_, col) => `'${mapPineColor(col)}'`);
    e = e.replace(/\bcolor\.(\w+)/g, (_, col) => `'${mapPineColor(col)}'`);
    e = e.replace(/\bmath\.(abs|max|min|sqrt|pow|log|round|floor|ceil)\b/g, 'Math.$1');
    e = e.replace(/\bta\.(ema|sma|rma|wma|hma|vwma|rsi|atr|stdev|highest|lowest|pivothigh|pivotlow|change|crossover|crossunder|linreg|supertrend|stoch|bb|macd)\b/g, '$1');
    e = e.replace(/\bta\.(highestbars|lowestbars|valuewhen|barssince|cum|rising|falling|vwap)\b/g, '_ext.$1');
    return e.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\s+/g, '!').replace(/\bna\b/g, 'NaN');
  }

  function transpileLocal(raw) {
    const src = String(raw || '').trim();
    if (!src) return { ok: false, error: 'Pega el código del indicador primero.', code: '' };
    const det = detectLanguage(src), title = extractTitle(src);
    if (det.lang === 'sv5') {
      const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(src, { name: title }) : null;
      return { ok: !val || val.ok, mode: 'native', lang: det, title, code: src, validation: val, warnings: [], needsAI: false };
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
      if (/^(?:\/\/@version|indicator\s*\(|study\s*\(|strategy\s*\()/.test(st)) continue;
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
        const line = `plotShape(${cond}, { style: '${isDn ? 'triangledown' : 'triangleup'}', location: '${isDn ? 'abovebar' : 'belowbar'}', color: '${mapPineColor(rest || (isDn ? 'red' : 'green'))}', text: ${JSON.stringify(txtM ? txtM[1] : (isDn ? 'SELL' : 'BUY'))} });`;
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

  function buildMasterPrompt(rawCode, langLabel) {
    return [
      `Eres un compilador experto 1:1 de ${langLabel || 'TradingView Pine Script'} a StratView-5 JavaScript nativo.`,
      `OBJETIVO: Traduce TODOS los módulos del indicador ORIGINAL con FIDELIDAD 1:1 EXACTA (mismos inputs, pivotes HH/HL/LH/LL, líneas S/R, Twin Range Filter, zonas/cajas Auto Fib 0%-100%, SMC CHoCH/BMS/SMS con probabilidades, Premium/Discount y tabla WIN/LOSS).`,
      ``,
      `=== REGLA #0 (CRÍTICA): CÓDIGO DIRECTO DE NIVEL SUPERIOR ===`,
      `- EMPIEZA LA LÍNEA 1 DIRECTAMENTE CON: indicator("Nombre Exacto", { overlay: true });`,
      `- PROHIBIDO envolver el código en (function(ctx){...}), function run(){...}, IIFE o export default.`,
      `- TODAS las variables y funciones ya existen en el ámbito global del Sandbox.`,
      ``,
      `=== API VERIFICADA DE SV5IndicatorEngine (YA INYECTADA) ===`,
      `- Series (longitud 'len'): bars, len, time, open, high, low, close, volume, hl2, hlc3, ohlc4, _Symbol`,
      `- Funciones serie (devuelven Float64Array(len) con NaN donde no hay valor): ema(s,p), sma(s,p), rma(s,p), wma(s,p), hma(s,p), vwma(s,p), dema(s,p), tema(s,p), tr(), atr(p), rsi(s,p), stdev(s,p), bb(s,p,m), macd(s,f,sl,sig), highest(s,p), lowest(s,p), linreg(s,p,off), supertrend(m,p), donchian(p), keltner(p,m), stoch(k,d), pivothigh(s,lb,rb), pivotlow(s,lb,rb), change(s,p), crossover(a,b), crossunder(a,b), nz(v,f), na(v)`,
      `- Inputs: input.int(def,lbl,opts), input.float(def,lbl,opts), input.bool(def,lbl), input.color("#hex",lbl), input.source(close,lbl), input.string(def,lbl,{options:[...]})`,
      `- Primitivas gráficas:`,
      `  plot(seriesFloat64, { title: "Nombre", color: "#38bdf8", lineWidth: 2, lineStyle: "solid"|"dashed"|"dotted" });`,
      `  plotFill(seriesA, seriesB, { color: "rgba(56,189,248,0.14)", bullColor: "rgba(34,197,94,0.16)", bearColor: "rgba(239,68,68,0.16)" });`,
      `  plotShape(condArrOrIdx, { style: "triangleup"|"triangledown"|"circle"|"cross", location: "belowbar"|"abovebar", color: "#22c55e", text: "BUY", textColor: "#ffffff" });`,
      `  plotLabel(idx, price, "HH", { style: "up"|"down"|"none", color: "#ef4444", textColor: "#ffffff", fontSize: 11 });`,
      `  plotLine(x1, y1, x2, y2, { color: "#ef4444", width: 1.5, style: "solid"|"dashed"|"dotted", extendRight: false, text: "CHoCH", textColor: "#ef4444" });`,
      `  plotBox(startIdx, topPrice, endIdx, bottomPrice, { bgColor: "rgba(34,197,94,0.16)", borderColor: "rgba(34,197,94,0.7)", borderWidth: 1, extendRight: true });`,
      `  plotHLine(price, { color: "#64748b", lineWidth: 1, lineStyle: "dashed", axisLabelVisible: true });`,
      `  plotBg(colorArrayDeLongitudLen);`,
      `  plotTable("top-right", [ [{ text: "WIN", color: "#22c55e" }, { text: "80", color: "#22c55e" }], ["LOSS", "59"] ], { title: "Stats" });`,
      ``,
      `=== 5 REGLAS ANTI-ERRORES Y 60 FPS ===`,
      `1. PROHIBIDO O(N²): NUNCA llames pivothigh/pivotlow/ema/sma/atr/rsi/highest/lowest DENTRO de un for. Calcúlalos UNA vez ANTES del bucle.`,
      `2. NaN NO ES null: comprueba SIEMPRE con Number.isFinite(ph[i]), NUNCA con ph[i] !== null.`,
      `3. plotTable EXIGE ARRAY 2D de filas: [[celda1, celda2], ...]. NUNCA [{label, value}].`,
      `4. plotBg EXIGE 1 solo array de longitud len al final (NUNCA dentro del for).`,
      `5. PROHIBIDO RESUMIR O RECORTAR: si el Pine tiene múltiples bloques (ej. HH/HL/LH/LL + S/R, TRF, Auto Fib con cajas/niveles 0%-100%, SMC CHoCH/BMS/SMS y tabla), DEBES traducir TODOS los bloques completos y emitir plotLabel, plotLine, plotBox y plotTable reales (mínimo últimas 150 estructuras + zonas Fib activas). Responde SOLO con código JS limpio sin \`\`\`.`,
      ``,
      `=== CÓDIGO ORIGINAL A CONVERTIR 1:1 ===`,
      String(rawCode || '').trim()
    ].join('\n');
  }

  async function callGeminiModel(apiKey, model, maxTokens, promptText, skipThinking) {
    const url = PROVIDERS.gemini.endpoint.replace('{model}', encodeURIComponent(model)) + `?key=${encodeURIComponent(apiKey)}`;
    const genCfg = { maxOutputTokens: maxTokens };
    if (!skipThinking && /gemini-[34]/i.test(model)) genCfg.thinkingConfig = { thinkingLevel: 'MEDIUM', includeThoughts: false };
    if (!/3\.5-flash-lite/i.test(model)) genCfg.temperature = 0.1;
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: promptText }] }], generationConfig: genCfg }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Gemini HTTP ${res.status}`;
      if (!skipThinking && res.status === 400 && /thinking/i.test(msg)) return callGeminiModel(apiKey, model, maxTokens, promptText, true);
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return stripCodeFences(data?.candidates?.[0]?.content?.parts?.filter((x) => !x.thought).map((x) => x.text || '').join('\n') || '');
  }

  async function callLLM(cfg, promptText, notify) {
    const p = PROVIDERS[cfg.provider] || PROVIDERS.gemini;
    const model = cfg.model || p.defaultModel;
    const apiKey = String(cfg.apiKey || '').trim();
    if (!apiKey && cfg.provider !== 'custom') throw new Error('Falta tu API Key. Configúrala en ⚙️ IA.');
    if (cfg.provider === 'gemini') {
      const chain = [model].concat((p.fallbackModels || []).filter((m) => m !== model));
      let lastErr = null;
      for (let i = 0; i < chain.length; i++) {
        const m = chain[i];
        try {
          if (i > 0 && typeof notify === 'function') notify(`⚡ ${chain[i - 1]} saturado/no disp. → probando ${m}...`);
          const out = await callGeminiModel(apiKey, m, p.maxTokens, promptText, false);
          cfg.model = m;
          return out;
        } catch (err) {
          lastErr = err;
          const retryable = [403, 404, 429, 500, 502, 503, 504].includes(err.status) || /high demand|overloaded|unavailable|not found|no longer available|quota|rate/i.test(err.message);
          if (!retryable) throw err;
        }
      }
      throw lastErr || new Error('Todos los modelos Gemini están saturados en este momento. Intenta en 30s o usa Groq gratis.');
    }
    const endpoint = cfg.provider === 'custom' && cfg.customUrl ? cfg.customUrl : p.endpoint;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ model, temperature: 0.1, max_tokens: p.maxTokens, messages: [{ role: 'system', content: 'Compilador 1:1 Pine/MQL5/Python a StratView-5 JS. Empieza en línea 1 con indicator(...). Sin wrapper de función ni markdown.' }, { role: 'user', content: promptText }] }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `API HTTP ${res.status}`);
    return stripCodeFences(data?.choices?.[0]?.message?.content || '');
  }

  function needsRepair(val, code, rawSrc) {
    if (!val) return null;
    if (!val.ok) return `Error en Sandbox (${val.stage}): ${val.error}`;
    if (val.chartVisualCount === 0) {
      if (/^\s*\(?function\b/.test(String(code || ''))) return 'Envolviste el código en una función sin ejecutar (function(ctx){...}). Quita ese wrapper y empieza la línea 1 directamente con indicator(...).';
      return 'Compiló pero dibujó 0 elementos en el gráfico (0 plots, 0 líneas, 0 etiquetas, 0 cajas). Revisa Number.isFinite(ph[i]) en vez de !== null, sin wrapper de función, y emite plotLabel/plotLine/plotBox/plot reales.';
    }
    if (val.slowLoop) return `Código lento (${val.compileMs.toFixed(0)}ms${val.hasNestedSeriesCall ? ' — pivothigh/ema/sma(...)[i] DENTRO de un for' : ''}). Saca todas las llamadas de serie FUERA del bucle for.`;
    const src = String(rawSrc || ''), missing = [];
    if (/\blabel\.new\s*\(/.test(src) && !val.labelCount) missing.push('etiquetas plotLabel (el Pine original usa label.new para HH/HL/LH/LL/CHoCH/BMS/SMS/niveles)');
    if (/\bline\.new\s*\(/.test(src) && !val.lineCount) missing.push('líneas plotLine (el Pine original usa line.new para S/R, CHoCH/BMS/SMS o Auto Fib)');
    if (/\bbox\.new\s*\(/.test(src) && !val.boxCount && !val.fillCount) missing.push('cajas/zonas plotBox (el Pine original usa box.new para zonas Fib o Premium/Discount)');
    if (/\btable\.new\s*\(/.test(src) && !val.tableCount) missing.push('tabla plotTable en formato array 2D');
    if (missing.length) return `Conversión incompleta — omitiste elementos gráficos del Pine original: ${missing.join('; ')}. Implementa TODOS los módulos del Pine original y emite realmente esos dibujos en el gráfico.`;
    return null;
  }

  async function convertWithAI(rawCode, userCfg, onProgress) {
    const src = String(rawCode || '').trim();
    if (!src) return { ok: false, error: 'Pega primero el código del indicador.' };
    const cfg = Object.assign(getAIConfig(), userCfg || {});
    const det = detectLanguage(src), title = extractTitle(src);
    const notify = (msg) => { try { if (typeof onProgress === 'function') onProgress(msg); } catch (_) {} };
    try {
      notify(`🤖 Enviando a ${PROVIDERS[cfg.provider]?.name || cfg.provider} (${cfg.model})...`);
      let code = await callLLM(cfg, buildMasterPrompt(src, det.label), notify);
      if (!code) return { ok: false, error: 'La IA devolvió una respuesta vacía.' };
      let val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(code, { name: title }) : null;
      let repairs = 0, issue = needsRepair(val, code, src);
      while (issue && repairs < 2) {
        repairs++;
        notify(`🔧 Auto-reparando intento ${repairs}/2 (${issue.slice(0, 72)})...`);
        const fixPrompt = [
          `Tu código JS de StratView-5 falló la auditoría automática en Sandbox:`,
          `PROBLEMA: ${issue}`,
          `REGLAS OBLIGATORIAS:`,
          `0. Empieza la línea 1 directamente con indicator("...", { overlay: true }); — PROHIBIDO envolver en (function(ctx){...}).`,
          `1. Saca pivothigh/pivotlow/ema/sma/atr FUERA de todo bucle for.`,
          `2. Usa Number.isFinite(val) en lugar de val !== null.`,
          `3. plotTable(pos, rows, cfg) exige ARRAY 2D de filas: [["WIN", "80"], ["LOSS", "59"]].`,
          `4. Emite realmente los plotLabel / plotLine / plotBox / plot del indicador original.`,
          `Devuelve ÚNICAMENTE el código JavaScript corregido completo (sin markdown).`,
          ``,
          `=== CÓDIGO ACTUAL INCOMPLETO/CON FALLO ===`,
          code,
          ``,
          `=== PINE ORIGINAL DE REFERENCIA (NO OMITIR NINGÚN MÓDULO) ===`,
          src.slice(0, 14000)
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
    VERSION, AI_CFG_KEY, PROVIDERS,
    getAIConfig, saveAIConfig, detectLanguage, extractTitle, analyzeComplexity,
    transpileLocal, buildMasterPrompt, convertWithAI, stripCodeFences, unwrapFunctionWrapper
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-transpiler.js