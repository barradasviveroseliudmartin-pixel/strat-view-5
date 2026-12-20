/* ============================================================================
 * STRATVIEW-5 — MÓDULO L6-5.2: DETECTOR, TRANSPILADOR FIEL & SUPER-AGENTE IA 1:1
 * Archivo: modules/sv5-l65-ind-transpiler.js
 * Versión: vL6-5.3 (Cero reemplazos falsos + Super-Agente IA 1:1 con auto-reparación)
 * ============================================================================ */
(function (global) {
  'use strict';

  const VERSION = 'vL6-5.3';
  const AI_CFG_KEY = 'sv5_l65_ai_cfg_v1';

  const PROVIDERS = {
    gemini: { name: 'Google Gemini (Gratis)', defaultModel: 'gemini-2.5-flash', endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent', maxTokens: 16384 },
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
      return { provider: p, model: String(s.model || PROVIDERS[p].defaultModel).trim(), apiKey: String(s.apiKey || '').trim(), customUrl: String(s.customUrl || '').trim() };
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
    if (/#property\s+indicator_|\bOnCalculate\s*\(|\bSetIndexBuffer\s*\(|\biMA\s*\(|\biATR\s*\(/i.test(s)) {
      return { lang: 'mql', label: 'MetaTrader MQL5/MQL4', confidence: 96 };
    }
    if (/^\s*(?:import\s+(?:pandas|numpy|talib)|def\s+\w+\s*\()/m.test(s) && /\bdf\[['"](?:close|high|low|open)['"]\]/i.test(s)) {
      return { lang: 'python', label: 'Python (Pandas/TA)', confidence: 92 };
    }
    if (/\bindicator\s*\(\s*['"][^'"]+['"]\s*(?:,\s*\{|\))/.test(s) && /\b(?:plot|plotShape|plotLabel|plotLine|plotBox|plotTable|plotFill)\s*\(/.test(s)) {
      return { lang: 'sv5', label: 'StratView-5 Nativo (JS)', confidence: 98 };
    }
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
    const s = String(raw || '');
    const features = [];
    if (lang === 'sv5') return { isAdvanced: false, features: [] };
    if (lang === 'mql' || lang === 'python') {
      return { isAdvanced: true, features: [lang === 'mql' ? 'MQL5/MQL4 OnCalculate' : 'Python Pandas/NumPy'] };
    }
    const checks = [
      [/\bline\.new\s*\(/, 'line.new (líneas dinámicas)'],
      [/\blabel\.new\s*\(/, 'label.new (etiquetas dinámicas)'],
      [/\bbox\.new\s*\(/, 'box.new (cajas/zonas SMC/Fib)'],
      [/\btable\.new\s*\(/, 'table.new (tablas dashboard)'],
      [/\bpolyline\.new\s*\(/, 'polyline.new'],
      [/\barray\.(?:new|push|get|set|from|shift|pop)\b/, 'array.* (estructuras dinámicas)'],
      [/\b(?:matrix|map)\./, 'matrix/map'],
      [/^\s*import\s+[\w/]+/m, 'import (bibliotecas Pine)'],
      [/^\s*(?:export\s+)?(?:type|method)\s+\w+/m, 'type/method (objetos Pine v5/v6)'],
      [/\brequest\.security\b/, 'request.security (multi-TF)'],
      [/^\s*\w+\s*\([^)]*\)\s*=>\s*$/m, 'funciones multilínea custom'],
      [/^\s*(?:for|while|switch)\b/m, 'bucles for/while/switch']
    ];
    for (const [rx, label] of checks) if (rx.test(s)) features.push(label);
    return { isAdvanced: features.length > 0, features };
  }

  function stripCodeFences(text) {
    let s = String(text || '').trim();
    const fenced = s.match(/```(?:javascript|js|stratscript)?\s*([\s\S]*?)```/i);
    if (fenced) s = fenced[1].trim();
    return s.replace(/^`+|`+$/g, '').trim();
  }

  function joinContinuationLines(raw) {
    const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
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
    e = e.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\s+/g, '!');
    e = e.replace(/\bna\b/g, 'NaN');
    return e;
  }

  function transpileLocal(raw) {
    const src = String(raw || '').trim();
    if (!src) return { ok: false, error: 'Pega el código del indicador primero.', code: '' };
    const det = detectLanguage(src);
    const title = extractTitle(src);

    if (det.lang === 'sv5') {
      const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(src, { name: title }) : null;
      return { ok: !val || val.ok, mode: 'native', lang: det, title, code: src, validation: val, warnings: [], needsAI: false };
    }

    const cx = analyzeComplexity(src, det.lang);
    if (cx.isAdvanced) {
      return {
        ok: false, needsAI: true, mode: 'needs_ai', lang: det, title, code: '',
        detectedFeatures: cx.features,
        error: `Indicador con ${det.label} avanzado (${cx.features.slice(0, 5).join(', ')}). Para conservarlo 1:1 exacto SIN sustituirlo por otro indicador, usa 🤖 Super-Agente IA o 📋 Prompt IA (100% gratis).`
      };
    }

    const overlayMatch = src.match(/overlay\s*=\s*(true|false)/i);
    const overlay = overlayMatch ? overlayMatch[1].toLowerCase() === 'true' : true;
    const stmts = joinContinuationLines(src);
    const header = [
      `// [SV5-L65 TRANSPILADOR FIEL ${VERSION}] ${det.label} -> StratView-5`,
      `indicator(${JSON.stringify(title)}, { overlay: ${overlay} });`,
      `const _ext = (typeof window !== 'undefined' && window.SV5L65IndRuntime) ? window.SV5L65IndRuntime.ext(bars) : null;`
    ];
    const body = [], declared = new Set(['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4', 'time', 'bars', 'len']);
    const warnings = [];
    const safeName = (k) => k.replace(/[^a-zA-Z0-9_$]/g, '_');
    const isJsValid = (line) => { try { new Function(line); return true; } catch (_) { return false; } };

    for (const st of stmts) {
      if (/^(?:\/\/@version|indicator\s*\(|study\s*\(|strategy\s*\()/.test(st)) continue;
      // Inputs
      const mIn = st.match(/^(?:(?:var|int|float|bool|string)\s+)?([a-zA-Z_]\w*)\s*=\s*input(?:\.(int|float|bool|string|source))?\s*\((.*)\)\s*$/);
      if (mIn) {
        const vName = safeName(mIn[1]), kind = mIn[2] || 'float', args = mIn[3];
        const firstArg = args.split(',')[0].replace(/defval\s*=\s*/i, '').trim() || (kind === 'bool' ? 'true' : '14');
        const tM = args.match(/(?:title\s*=\s*)?["']([^"']+)["']/);
        const label = tM ? tM[1] : vName;
        const line = `const ${vName} = input.${kind}(${translateSimplePineExpr(firstArg)}, ${JSON.stringify(label)});`;
        if (!declared.has(vName) && isJsValid(line)) { declared.add(vName); body.push(line); }
        continue;
      }
      // hline
      const mHl = st.match(/^hline\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mHl) {
        const price = translateSimplePineExpr(mHl[1]), col = mapPineColor(mHl[2] || '#64748b');
        const line = `plotHLine(${price}, { color: '${col}', lineStyle: 'dashed' });`;
        if (isJsValid(line)) body.push(line);
        continue;
      }
      // plotshape
      const mSh = st.match(/^plotshape\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mSh) {
        const cond = translateSimplePineExpr(mSh[1]), rest = mSh[2] || '';
        const txtM = rest.match(/text\s*=\s*["']([^"']+)["']/i);
        const isDn = /abovebar|triangledown|labeldown|red/i.test(rest);
        const col = mapPineColor(rest || (isDn ? 'red' : 'green'));
        const txt = txtM ? txtM[1] : (isDn ? 'SELL' : 'BUY');
        const line = `plotShape(${cond}, { style: '${isDn ? 'triangledown' : 'triangleup'}', location: '${isDn ? 'abovebar' : 'belowbar'}', color: '${col}', text: ${JSON.stringify(txt)} });`;
        if (isJsValid(line)) body.push(line);
        continue;
      }
      // plot
      const mPl = st.match(/^(?:[a-zA-Z_]\w*\s*=\s*)?plot\s*\(\s*([^,)]+)(?:,(.*))?\)\s*$/);
      if (mPl) {
        const series = translateSimplePineExpr(mPl[1]), rest = mPl[2] || '';
        const tM = rest.match(/title\s*=\s*["']([^"']+)["']/i);
        const col = mapPineColor(rest);
        const line = `plot(${series}, { title: ${JSON.stringify(tM ? tM[1] : 'Plot')}, color: '${col}', lineWidth: 2 });`;
        if (isJsValid(line)) body.push(line);
        continue;
      }
      // Simple assignment
      const mAs = st.match(/^(?:(?:var|int|float|bool|string|series)\s+)?([a-zA-Z_]\w*)\s*=\s*(.+)$/);
      if (mAs && !/^\s*(?:if|for|while|switch)\b/.test(mAs[2])) {
        const vName = safeName(mAs[1]), expr = translateSimplePineExpr(mAs[2]);
        const line = declared.has(vName) ? `${vName} = ${expr};` : `let ${vName} = ${expr};`;
        if (isJsValid(line)) { declared.add(vName); body.push(line); }
        else warnings.push(`Expresión compleja omitida: ${st.slice(0, 60)}`);
        continue;
      }
    }

    const code = header.concat(body).join('\n');
    const val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(code, { name: title }) : null;
    if (val && (!val.ok || val.visualCount === 0)) {
      return {
        ok: false, needsAI: true, mode: 'needs_ai', lang: det, title, code: '',
        detectedFeatures: warnings.length ? warnings.slice(0, 4) : ['Lógica Pine no directa (requiere traducción semántica 1:1)'],
        error: `El traductor rápido 0ms no pudo reproducir 1:1 este indicador (${val.error || '0 elementos dibujados'}). Para conservarlo EXACTAMENTE igual a TradingView, usa 🤖 Super-Agente IA o 📋 Prompt IA.`
      };
    }
    return { ok: true, needsAI: false, mode: 'local', lang: det, title, code, warnings, validation: val };
  }

  function buildMasterPrompt(rawCode, langLabel) {
    return [
      `Eres un compilador experto 1:1 de ${langLabel || 'TradingView Pine Script'} a StratView-5 JavaScript nativo.`,
      `OBJETIVO OBLIGATORIO: Traduce el indicador ORIGINAL con FIDELIDAD 1:1 EXACTA (misma matemática, mismos inputs, mismas etiquetas HH/HL/LH/LL/CHoCH/BMS/SMS, mismas líneas, mismas cajas Auto Fib/OB/FVG, misma tabla de estadísticas y mismos colores).`,
      `PROHIBIDO: NO simplifiques, NO inventes otra estrategia, NO agregues flechas BUY/SELL que no existan en el original, NO uses import/export ni bloques markdown.`,
      ``,
      `=== API EXACTA VERIFICADA DE SV5IndicatorEngine (YA INYECTADA EN EL SANDBOX) ===`,
      `- Variables serie de longitud 'len': bars, len, time, open, high, low, close, volume, hl2, hlc3, ohlc4, _Symbol`,
      `- Funciones técnicas nativas: ema(s,p), sma(s,p), rma(s,p), wma(s,p), hma(s,p), vwma(s,p), dema(s,p), tema(s,p), tr(), atr(p), rsi(s,p), stdev(s,p), bb(s,p,m), macd(s,f,sl,sig), highest(s,p), lowest(s,p), linreg(s,p,off), supertrend(m,p), donchian(p), keltner(p,m), stoch(k,d), pivothigh(s,lb,rb), pivotlow(s,lb,rb), change(s,p), crossover(a,b), crossunder(a,b), nz(v,f), na(v)`,
      `- Runtime extra disponible: const _ext = window.SV5L65IndRuntime ? window.SV5L65IndRuntime.ext(bars) : null; (_ext.highestbars, _ext.lowestbars, _ext.valuewhen, _ext.barssince, _ext.shift, _ext.vwap, _ext.cum, _ext.rising, _ext.falling)`,
      `- Encabezado e inputs:`,
      `  indicator("Nombre Exacto", { overlay: true });`,
      `  const p = input.int(14, "Etiqueta", { min: 1, max: 500 });`,
      `  const f = input.float(2.0, "Mult", { min: 0.1, max: 20, step: 0.1 });`,
      `  const b = input.bool(true, "Mostrar");`,
      `  const s = input.source(close, "Fuente");`,
      `  const m = input.string("Auto", "Modo", { options: ["Auto", "Manual"] });`,
      `- Primitivas gráficas EXACTAS (respeta el orden de argumentos):`,
      `  plot(series, { title: "Nombre", color: "#38bdf8", lineWidth: 2, lineStyle: "solid"|"dashed"|"dotted" });`,
      `  plotFill(seriesA, seriesB, { color: "rgba(56,189,248,0.14)", bullColor: "rgba(34,197,94,0.16)", bearColor: "rgba(239,68,68,0.16)" });`,
      `  plotShape(condArrOrIdx, { style: "triangleup"|"triangledown"|"circle"|"cross", location: "belowbar"|"abovebar", color: "#22c55e", text: "BUY", textColor: "#ffffff" });`,
      `  plotLabel(idx, price, "HH", { style: "up"|"down"|"none", color: "#ef4444", textColor: "#ffffff", borderColor: null, fontSize: 11 });`,
      `  plotLine(x1, y1, x2, y2, { color: "#ef4444", width: 1.5, style: "solid"|"dashed"|"dotted", extendRight: false, text: "CHoCH", textColor: "#ef4444" });`,
      `  plotBox(startIdx, topPrice, endIdx, bottomPrice, { bgColor: "rgba(34,197,94,0.16)", borderColor: "rgba(34,197,94,0.7)", borderWidth: 1, borderStyle: "solid" });`,
      `  plotHLine(price, { color: "#64748b", lineWidth: 1, lineStyle: "dashed", axisLabelVisible: true });`,
      `  plotBg(condOrColorArr, "rgba(34,197,94,0.08)");`,
      `  plotTable("top-right"|"top-left"|"bottom-right"|"bottom-left", [{ label: "WIN", value: "80", color: "#22c55e" }], { title: "Stats" });`,
      ``,
      `REGLAS DE EJECUCIÓN SEGURA (0 ERRORES, 60 FPS):`,
      `1. Para lógica con estado (pivotes, estructura HH/HL/LH/LL, CHoCH/BMS/SMS, Auto Fib, contadores WIN/LOSS) usa un bucle determinista 0-lookahead: for (let i = 0; i < len; i++) { ... }`,
      `2. Guarda líneas/etiquetas/cajas en arrays JS y al final del bucle dibuja las más recientes (ej. últimas 150 etiquetas/líneas y zonas Fib activas) para mantener 60 FPS en 20,000 velas.`,
      `3. Nunca accedas a índices < 0 ni >= len; protege siempre con Number.isFinite(...).`,
      `4. Responde ÚNICAMENTE con el código JavaScript ejecutable limpio (sin \`\`\` ni texto fuera del código).`,
      ``,
      `=== CÓDIGO ORIGINAL A CONVERTIR 1:1 ===`,
      String(rawCode || '').trim()
    ].join('\n');
  }

  async function callLLM(cfg, promptText) {
    const p = PROVIDERS[cfg.provider] || PROVIDERS.gemini;
    const model = cfg.model || p.defaultModel;
    const apiKey = String(cfg.apiKey || '').trim();
    if (!apiKey && cfg.provider !== 'custom') throw new Error('Falta tu API Key. Configúrala en ⚙️ IA (Gemini y Groq tienen clave gratis).');
    if (cfg.provider === 'gemini') {
      const url = p.endpoint.replace('{model}', encodeURIComponent(model)) + `?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: p.maxTokens }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      return stripCodeFences(data?.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('\n') || '');
    }
    const endpoint = cfg.provider === 'custom' && cfg.customUrl ? cfg.customUrl : p.endpoint;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ model, temperature: 0.1, max_tokens: p.maxTokens, messages: [{ role: 'system', content: 'Compilador 1:1 Pine/MQL5/Python a StratView-5 JS. Devuelve SOLO código JavaScript ejecutable válido sin markdown.' }, { role: 'user', content: promptText }] }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `API HTTP ${res.status}`);
    return stripCodeFences(data?.choices?.[0]?.message?.content || '');
  }

  async function convertWithAI(rawCode, userCfg, onProgress) {
    const src = String(rawCode || '').trim();
    if (!src) return { ok: false, error: 'Pega primero el código del indicador.' };
    const cfg = Object.assign(getAIConfig(), userCfg || {});
    const det = detectLanguage(src), title = extractTitle(src);
    const notify = (msg) => { try { if (typeof onProgress === 'function') onProgress(msg); } catch (_) {} };
    try {
      notify(`🤖 Enviando a ${PROVIDERS[cfg.provider]?.name || cfg.provider} (${cfg.model})...`);
      let code = await callLLM(cfg, buildMasterPrompt(src, det.label));
      if (!code) return { ok: false, error: 'La IA devolvió una respuesta vacía.' };
      let val = global.SV5L65IndRuntime?.validateIndicator ? global.SV5L65IndRuntime.validateIndicator(code, { name: title }) : null;
      let repairs = 0;
      while (val && (!val.ok || val.visualCount === 0) && repairs < 2) {
        repairs++;
        const errDetail = val.ok ? 'Compiló pero generó 0 dibujos (0 plots, 0 líneas, 0 etiquetas, 0 cajas, 0 tablas).' : `Error en Sandbox (${val.stage}): ${val.error}`;
        notify(`🔧 Auto-reparando intento ${repairs}/2 (${errDetail.slice(0, 70)})...`);
        const fixPrompt = [
          `El código JS de StratView-5 que generaste falló la validación automática en Sandbox:`,
          `FALLO: ${errDetail}`,
          `Corrige el código manteniendo FIDELIDAD 1:1 EXACTA al indicador original (sin simplificar ni sustituir).`,
          `Recuerda usar únicamente las APIs inyectadas: indicator, input.*, plot, plotFill, plotShape, plotLabel, plotLine, plotBox, plotHLine, plotBg, plotTable y _ext.`,
          `Devuelve ÚNICAMENTE el código JavaScript corregido y completo (sin markdown).`,
          ``,
          `=== CÓDIGO CON ERROR ===`,
          code
        ].join('\n');
        const fixed = await callLLM(cfg, fixPrompt);
        if (fixed) {
          code = fixed;
          val = global.SV5L65IndRuntime.validateIndicator(code, { name: title });
        } else break;
      }
      return { ok: !val || val.ok, mode: 'ai', lang: det, title, code, validation: val, repairs, error: val && !val.ok ? val.error : null };
    } catch (e) {
      return { ok: false, mode: 'ai', lang: det, title, code: '', error: e?.message || String(e) };
    }
  }

  global.SV5L65IndTranspiler = {
    VERSION, AI_CFG_KEY, PROVIDERS,
    getAIConfig, saveAIConfig, detectLanguage, extractTitle, analyzeComplexity,
    transpileLocal, buildMasterPrompt, convertWithAI, stripCodeFences
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-transpiler.js