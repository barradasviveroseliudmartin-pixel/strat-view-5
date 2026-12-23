/* ============================================================================
 * StratView-5 — Módulo L6-5C: Fusionador Infinito de N Indicadores (Sin Límites)
 * Archivo: modules/sv5-l65-ind-fusion.js | vL6-5.1
 * 5 Modos: QUORUM (K de N), AND, OR, WEIGHTED, MASTER_FILTER | 0-Lookahead
 * - Soporta input.color + votos desde plotShape, plotLabel (BOS/CHoCH/BMS/BUY/SELL) y sesgo plot
 * ============================================================================ */
(function (global) {
  'use strict';
  const VERSION = 'vL6-5.1';

  const MODES = [
    { id: 'QUORUM', label: '🤝 Consenso (K de N)', desc: 'Dispara si al menos K indicadores coinciden en ventana W velas.' },
    { id: 'AND', label: '🔒 Confluencia Total (AND)', desc: 'Dispara solo cuando TODOS los indicadores confirman en ventana W.' },
    { id: 'OR', label: '⚡ Unión (OR)', desc: 'Dispara cuando cualquiera de los indicadores emite señal.' },
    { id: 'WEIGHTED', label: '⚖️ Puntaje Ponderado', desc: 'Suma pesos normalizados por indicador y dispara si supera el umbral %.' },
    { id: 'MASTER_FILTER', label: '🧭 Maestro (#1) + Filtros', desc: 'El #1 da el gatillo y los demás confirman por señal o tendencia.' }
  ];

  function sanitizeSubCode(code) {
    return String(code || '')
      .replace(/^\uFEFF/, '')
      .replace(/['"]use strict['"];?/g, '')
      .trim();
  }

  function normalizeItems(items) {
    if (!Array.isArray(items)) return [];
    return items
      .filter((it) => it && String(it.code || '').trim().length > 0)
      .map((it, idx) => ({
        id: String(it.id || `ind_${idx + 1}`),
        name: String(it.name || `Indicador ${idx + 1}`).replace(/[\r\n"']/g, ' ').trim().slice(0, 56),
        code: sanitizeSubCode(it.code),
        weight: Math.max(0.1, Math.min(100, Number(it.weight) || 1)),
        showPlots: it.showPlots !== false
      }));
  }

  function buildFusionCode(rawItems, opts) {
    const items = normalizeItems(rawItems);
    if (items.length < 2) return { ok: false, error: 'Selecciona al menos 2 indicadores para fusionar.' };

    const cfg = opts && typeof opts === 'object' ? opts : {};
    const mode = MODES.some((m) => m.id === cfg.mode) ? cfg.mode : 'QUORUM';
    const n = items.length;
    const winDef = Math.max(0, Math.min(30, Math.round(Number(cfg.windowBars ?? 5))));
    const quorumDef = Math.max(1, Math.min(n, Math.round(Number(cfg.quorum ?? cfg.minAgree ?? Math.min(2, n)))));
    const threshDef = Math.max(10, Math.min(100, Math.round(Number(cfg.weightThreshold ?? 60))));
    const coolDef = Math.max(0, Math.min(50, Math.round(Number(cfg.cooldownBars ?? 2))));
    const showSubPlots = cfg.showSubPlots !== false;
    const showSubShapes = !!cfg.showSubShapes;
    const showHud = cfg.showHud !== false;
    const overlay = cfg.overlay !== false;
    const fusionName = String(cfg.name || `Fusión ${n} Indicadores (${mode})`).replace(/[\r\n"']/g, ' ').trim().slice(0, 72);

    const totalW = items.reduce((a, b) => a + b.weight, 0) || n;
    const weightsNorm = items.map((it) => +(it.weight / totalW).toFixed(4));
    const namesArr = items.map((it) => it.name);

    const header = [
      `// ============================================================================`,
      `// [SV5-L65-FUSION] FUSIÓN DE INDICADORES ${VERSION} — ${n} Sub-Indicadores [${mode}]`,
      `// Sub-indicadores: ${namesArr.map((nm, i) => `#${i + 1} ${nm}`).join(' | ')}`,
      `// Compatible 1:1 con Chart1, Multi-Chart L5-1, L6-1 Configurar y L6-2 Crear Bot`,
      `// ============================================================================`,
      `indicator(${JSON.stringify(fusionName)}, { overlay: ${overlay} });`,
      ``,
      `// --- PARÁMETROS GLOBALES DE FUSIÓN (Optimizables en L6-1) ---`,
      `const __fWindow   = input.int(${winDef}, "FUSION: Ventana Confluencia (velas)");`,
      `const __fCooldown = input.int(${coolDef}, "FUSION: Cooldown entre señales (velas)");`,
      mode === 'QUORUM' ? `const __fQuorum   = input.int(${quorumDef}, "FUSION: Quórum Mínimo (K de ${n})");` : `const __fQuorum   = ${quorumDef};`,
      mode === 'WEIGHTED' ? `const __fThresh   = input.int(${threshDef}, "FUSION: Umbral Puntaje (%)");` : `const __fThresh   = ${threshDef};`,
      `const __fMode     = ${JSON.stringify(mode)};`,
      `const __fCount    = ${n};`,
      `const __fWeights  = ${JSON.stringify(weightsNorm)};`,
      `const __fNames    = ${JSON.stringify(namesArr)};`,
      `const __subBuy    = Array.from({ length: __fCount }, () => new Uint8Array(len));`,
      `const __subSell   = Array.from({ length: __fCount }, () => new Uint8Array(len));`,
      `const __subBias   = Array.from({ length: __fCount }, () => new Int8Array(len));`,
      `const __subHasSig = new Uint8Array(__fCount);`,
      `const __subLineOk = new Uint8Array(__fCount);`,
      ``,
      `function __mkSubEnv(k, allowPlots) {`,
      `  const pfx = "[I" + (k + 1) + "] ";`,
      `  const wrapIn = (fn) => (typeof fn === "function") ? ((def, t, ex) => fn(def, typeof t === "string" ? (pfx + t) : (t && typeof t === "object" ? Object.assign({}, t, { title: pfx + (t.title || "Param") }) : pfx + "Param"), ex)) : ((def) => def);`,
      `  const sInput = { int: wrapIn(input.int), float: wrapIn(input.float), bool: wrapIn(input.bool), string: wrapIn(input.string), source: wrapIn(input.source), color: wrapIn(input.color) };`,
      `  const sIndicator = () => {};`,
      `  const isBullHex = (col) => /089981|10b981|22c55e|34d399|00ff|26a69a|4caf50|00e676|38bdf8|2962ff/i.test(String(col || ""));`,
      `  const isBearHex = (col) => /f23645|f43f5e|ef4444|fb7185|dc2626|ff00|ff5252|e91e63|f77c80|b22833/i.test(String(col || ""));`,
      `  const recBias = (arr) => {`,
      `    if (__subLineOk[k] || !arr || typeof arr.length !== "number") return;`,
      `    let fin = 0, nearPrice = 0;`,
      `    for (let i = Math.max(0, len - 200); i < len; i++) { const v = arr[i]; if (Number.isFinite(v)) { fin++; if (close[i] > 0 && Math.abs(v - close[i]) / close[i] < 0.35) nearPrice++; } }`,
      `    if (fin > 5 && nearPrice > fin * 0.5) {`,
      `      __subLineOk[k] = 1;`,
      `      for (let i = 0; i < len; i++) { const v = arr[i]; if (Number.isFinite(v)) __subBias[k][i] = close[i] > v ? 1 : (close[i] < v ? -1 : 0); }`,
      `    }`,
      `  };`,
      `  const sPlot = (arr, cfg) => { recBias(arr); if (allowPlots && typeof plot === "function") plot(arr, Object.assign({}, cfg || {}, { title: pfx + ((cfg && cfg.title) || "Linea") })); };`,
      `  const sPlotHist = (arr, cfg) => { if (allowPlots && typeof plotHist === "function") plotHist(arr, Object.assign({}, cfg || {}, { title: pfx + ((cfg && cfg.title) || "Hist") })); };`,
      `  const sPlotArea = (arr, cfg) => { recBias(arr); if (allowPlots && typeof plotArea === "function") plotArea(arr, cfg); };`,
      `  const sPlotFill = (a, b, cfg) => { if (allowPlots && typeof plotFill === "function") plotFill(a, b, cfg); };`,
      `  const sPlotHLine = (v, cfg) => { if (allowPlots && typeof plotHLine === "function") plotHLine(v, cfg); };`,
      `  const sPlotLine = (x1, y1, x2, y2, cfg) => { if (allowPlots && typeof plotLine === "function") plotLine(x1, y1, x2, y2, cfg); };`,
      `  const sPlotBox = (x1, y1, x2, y2, cfg) => { if (allowPlots && typeof plotBox === "function") plotBox(x1, y1, x2, y2, cfg); };`,
      `  const sPlotBg = () => {};`,
      `  const sPlotTable = () => {};`,
      `  const sPlotLabel = (i, y, txt, cfg) => {`,
      `    const bi = Math.round(Number(i)), t = String(txt || "").trim(), c = cfg || {}, col = (c.textColor || c.color || "");`,
      `    if (bi >= 0 && bi < len && /\\b(?:bos|choch|bms|sms|mss|buy|long|bull|sell|short|bear|compra|venta)\\b/i.test(t)) {`,
      `      const isB = /\\b(?:buy|long|bull|compra)\\b/i.test(t) || (!/\\b(?:sell|short|bear|venta)\\b/i.test(t) && isBullHex(col));`,
      `      const isS = /\\b(?:sell|short|bear|venta)\\b/i.test(t) || (!/\\b(?:buy|long|bull|compra)\\b/i.test(t) && isBearHex(col));`,
      `      if (isB && !isS) { __subBuy[k][bi] = 1; __subHasSig[k] = 1; }`,
      `      else if (isS && !isB) { __subSell[k][bi] = 1; __subHasSig[k] = 1; }`,
      `    }`,
      `    if ((allowPlots || ${showSubShapes}) && typeof plotLabel === "function") plotLabel(i, y, txt, cfg);`,
      `  };`,
      `  const sPlotShape = (cond, cfg) => {`,
      `    const c = cfg || {}, st = String(c.style || "").toLowerCase(), loc = String(c.location || "").toLowerCase(), txt = String(c.text || "").toLowerCase(), col = String(c.color || "").toLowerCase();`,
      `    const isBuy = st.includes("up") || loc === "belowbar" || /\\b(buy|long|bull|compra)\\b/.test(txt) || isBullHex(col);`,
      `    const isSell = st.includes("down") || loc === "abovebar" || /\\b(sell|short|bear|venta)\\b/.test(txt) || isBearHex(col);`,
      `    if (typeof cond === "number") {`,
      `      const bi = Math.round(cond);`,
      `      if (bi >= 0 && bi < len) {`,
      `        if (isBuy && !isSell) { __subBuy[k][bi] = 1; __subHasSig[k] = 1; }`,
      `        else if (isSell && !isBuy) { __subSell[k][bi] = 1; __subHasSig[k] = 1; }`,
      `      }`,
      `    } else if (cond && typeof cond.length === "number") {`,
      `      for (let i = 0; i < len; i++) {`,
      `        if (!cond[i]) continue;`,
      `        if (isBuy && !isSell) { __subBuy[k][i] = 1; __subHasSig[k] = 1; }`,
      `        else if (isSell && !isBuy) { __subSell[k][i] = 1; __subHasSig[k] = 1; }`,
      `      }`,
      `    }`,
      `    if (${showSubShapes} && typeof plotShape === "function") plotShape(cond, Object.assign({}, c, { size: "tiny" }));`,
      `  };`,
      `  return { sIndicator, sInput, sPlot, sPlotHist, sPlotArea, sPlotFill, sPlotShape, sPlotLabel, sPlotBox, sPlotLine, sPlotHLine, sPlotBg, sPlotTable };`,
      `}`
    ];

    const subBlocks = items.map((it, idx) => {
      const k = idx;
      const allowP = showSubPlots && it.showPlots;
      return [
        ``,
        `// --- SUB-INDICADOR #${k + 1} [NAMESPACE AISLADO]: ${it.name} (Peso ${(weightsNorm[k] * 100).toFixed(1)}%) ---`,
        `(function () {`,
        `  const __e = __mkSubEnv(${k}, ${allowP});`,
        `  (function (indicator, input, plot, plotHist, plotArea, plotFill, plotShape, plotLabel, plotBox, plotLine, plotHLine, plotBg, plotTable) {`,
        it.code.split('\n').map((l) => '    ' + l).join('\n'),
        `  })(__e.sIndicator, __e.sInput, __e.sPlot, __e.sPlotHist, __e.sPlotArea, __e.sPlotFill, __e.sPlotShape, __e.sPlotLabel, __e.sPlotBox, __e.sPlotLine, __e.sPlotHLine, __e.sPlotBg, __e.sPlotTable);`,
        `})();`
      ].join('\n');
    });

    const engine = [
      ``,
      `// --- MOTOR DE CONFLUENCIA 0-LOOKAHEAD (VENTANA [i - W .. i]) ---`,
      `for (let k = 0; k < __fCount; k++) {`,
      `  if (!__subHasSig[k] && __subLineOk[k]) {`,
      `    for (let i = 1; i < len; i++) {`,
      `      if (__subBias[k][i - 1] <= 0 && __subBias[k][i] > 0) __subBuy[k][i] = 1;`,
      `      if (__subBias[k][i - 1] >= 0 && __subBias[k][i] < 0) __subSell[k][i] = 1;`,
      `    }`,
      `  }`,
      `  if (!__subLineOk[k] && __subHasSig[k]) {`,
      `    let lastD = 0;`,
      `    for (let i = 0; i < len; i++) { if (__subBuy[k][i]) lastD = 1; else if (__subSell[k][i]) lastD = -1; __subBias[k][i] = lastD; }`,
      `  }`,
      `}`,
      ``,
      `const __fusedBuy  = new Uint8Array(len);`,
      `const __fusedSell = new Uint8Array(len);`,
      `const __win = Math.max(0, Math.round(__fWindow));`,
      `const __cd  = Math.max(0, Math.round(__fCooldown));`,
      `let __lastBuyBar = -999999, __lastSellBar = -999999, __totBuy = 0, __totSell = 0;`,
      ``,
      `function __hasInWin(arr, i, w) { for (let j = Math.max(0, i - w); j <= i; j++) if (arr[j]) return 1; return 0; }`,
      ``,
      `for (let i = 1; i < len; i++) {`,
      `  let bVote = 0, sVote = 0, bW = 0, sW = 0, anyNewB = 0, anyNewS = 0;`,
      `  for (let k = 0; k < __fCount; k++) {`,
      `    if (__subBuy[k][i]) anyNewB = 1;`,
      `    if (__subSell[k][i]) anyNewS = 1;`,
      `    const hb = __hasInWin(__subBuy[k], i, __win), hs = __hasInWin(__subSell[k], i, __win);`,
      `    if (hb) { bVote++; bW += __fWeights[k]; }`,
      `    if (hs) { sVote++; sW += __fWeights[k]; }`,
      `  }`,
      `  let fireB = false, fireS = false;`,
      `  if (__fMode === "OR") { fireB = anyNewB === 1; fireS = anyNewS === 1; }`,
      `  else if (__fMode === "AND") { fireB = (anyNewB === 1 && bVote === __fCount); fireS = (anyNewS === 1 && sVote === __fCount); }`,
      `  else if (__fMode === "QUORUM") { const q = Math.max(1, Math.min(__fCount, Math.round(__fQuorum))); fireB = (anyNewB === 1 && bVote >= q); fireS = (anyNewS === 1 && sVote >= q); }`,
      `  else if (__fMode === "WEIGHTED") { const th = Math.max(1, Math.min(100, __fThresh)) / 100; fireB = (anyNewB === 1 && bW >= th - 1e-6); fireS = (anyNewS === 1 && sW >= th - 1e-6); }`,
      `  else if (__fMode === "MASTER_FILTER") {`,
      `    if (__subBuy[0][i]) { fireB = true; for (let k = 1; k < __fCount; k++) if (!(__hasInWin(__subBuy[k], i, __win) || __subBias[k][i] > 0)) { fireB = false; break; } }`,
      `    if (__subSell[0][i]) { fireS = true; for (let k = 1; k < __fCount; k++) if (!(__hasInWin(__subSell[k], i, __win) || __subBias[k][i] < 0)) { fireS = false; break; } }`,
      `  }`,
      `  if (fireB && !fireS && (i - __lastBuyBar) > __cd) { __fusedBuy[i] = 1; __lastBuyBar = i; __totBuy++; }`,
      `  else if (fireS && !fireB && (i - __lastSellBar) > __cd) { __fusedSell[i] = 1; __lastSellBar = i; __totSell++; }`,
      `}`,
      ``,
      `plotShape(__fusedBuy,  { style: "triangleUp",   location: "belowbar", color: "#10b981", text: "BUY",  size: "normal" });`,
      `plotShape(__fusedSell, { style: "triangleDown", location: "abovebar", color: "#f43f5e", text: "SELL", size: "normal" });`,
      showHud ? [
        `plotTable("bottom-right", [`,
        `  ["🧬 Fusión L6-5", { text: __fCount + " Ind · " + __fMode, color: "#38bdf8" }],`,
        `  ["Señales BUY / SELL", { text: __totBuy + " ▲ / " + __totSell + " ▼", color: "#34d399" }]`,
        `], { title: ${JSON.stringify(fusionName)} });`
      ].join('\n') : ''
    ];

    const code = [...header, ...subBlocks, ...engine].filter((x) => x !== undefined).join('\n');
    return { ok: true, name: fusionName, mode, count: n, code, weights: weightsNorm };
  }

  function previewFusion(rawItems, opts) {
    const built = buildFusionCode(rawItems, opts);
    if (!built.ok) return built;
    const rt = global.SV5L65IndRuntime;
    const bars = (opts && Array.isArray(opts.bars) && opts.bars.length) ? opts.bars : (rt?.getBars ? rt.getBars(opts?.maxBars || 2500) : []);
    const subStats = normalizeItems(rawItems).map((it) => {
      const v = rt?.validateIndicator ? rt.validateIndicator(it.code, { bars, name: it.name }) : null;
      return { id: it.id, name: it.name, ok: v ? v.ok : true, buyCount: v?.buyCount || 0, sellCount: v?.sellCount || 0, plotsCount: v?.plotsCount || 0, error: v?.error || '' };
    });
    const validation = rt?.validateIndicator ? rt.validateIndicator(built.code, { bars, name: built.name }) : null;
    return { ...built, subStats, validation, ok: !validation || validation.ok };
  }

  const API = { VERSION, MODES, normalizeItems, buildFusionCode, fuseIndicators: buildFusionCode, previewFusion };
  global.SV5L65IndFusion = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l65-ind-fusion.js