// ============================================================================
// STRATVIEW-5 — MÓDULO L6-3B: FUSIÓN DE BOTS CODEGEN & MQ5 (vL6-3.1)
// Generador StratScript con Namespaces Aislados, Pesos Normalizados 100%,
// TrailStop Inteligente Anti-Asfixia y Exportador .MQ5 Hedging Multi-Bot.
// ============================================================================
(function (global) {
  'use strict';
  const VERSION = 'vL6-3.1', MAX_REC_MQ5 = 15;
  const core = () => global.SV5M3BotFusionCore || {};
  const safeNum = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

  function toB64Safe(str) {
    const c = core();
    if (typeof c.toB64 === 'function') return c.toB64(str);
    return typeof Buffer !== 'undefined' ? Buffer.from(String(str || ''), 'utf8').toString('base64') : '';
  }

  function classify(code) {
    const c = core();
    if (typeof c.classifyBotCode === 'function') return c.classifyBotCode(code);
    const nc = String(code || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    return /(?:^|[^.\w$])indicator\s*\(/.test(nc) ? 'tv_indicator' : 'native';
  }

  function normWeightsFallback(weights, count) {
    const c = core();
    if (typeof c.normalizeWeights === 'function') return c.normalizeWeights(weights, count);
    const n = Math.max(1, count || 1), raw = [];
    let sum = 0;
    for (let i = 0; i < n; i++) { const w = Math.max(0.05, safeNum(weights && weights[i], 1 / n)); raw.push(w); sum += w; }
    return { raw, norm: raw.map(w => w / (sum || 1)), sum };
  }

  function smartParamsFallback(selectedBots, normWeights, riskOverride) {
    const c = core();
    if (typeof c.computeSmartM3Params === 'function') return c.computeSmartM3Params(selectedBots, normWeights, riskOverride);
    const wAvg = (k, d, dec) => Number(selectedBots.reduce((s, b, i) => s + safeNum(b[k], d) * normWeights[i], 0).toFixed(dec));
    const sl = wAvg('sl', 50, 1), tp = wAvg('tp', 120, 1), lots = wAvg('lots', 0.1, 2);
    let wPos = 0, wZero = 0, sPos = 0;
    selectedBots.forEach((b, i) => { const v = Math.max(0, safeNum(b.ts, 0)); if (v > 0) { wPos += normWeights[i]; sPos += v * normWeights[i]; } else wZero += normWeights[i]; });
    const ts = (wPos > wZero && wPos > 0) ? Number(Math.max(sPos / wPos, sl * 0.5).toFixed(1)) : 0;
    return { sl, tp, ts, lots, risk: String(riskOverride || selectedBots[0].risk || 'pct_1.0') };
  }

  function sanitizeLabel(str, maxLen) {
    return String(str || 'Bot').replace(/["\\\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen || 48);
  }

  function generateFusedStratScript(selectedBots, opts) {
    if (!Array.isArray(selectedBots) || selectedBots.length < 2) {
      throw new Error('Se requieren al menos 2 bots para generar el código fusionado.');
    }
    const o = opts || {};
    const mode = ['union', 'consensus', 'weighted'].includes(o.mode) ? o.mode : 'union';
    const minAgree = Math.max(2, Math.min(selectedBots.length, Math.floor(safeNum(o.minAgree, 2))));
    const winBars = Math.max(0, Math.min(20, Math.floor(safeNum(o.windowBars, 2))));
    const threshold = Math.max(0.1, safeNum(o.threshold, 0.5));
    const { norm: normW } = normWeightsFallback(o.weights, selectedBots.length);
    const params = smartParamsFallback(selectedBots, normW, o.risk);
    const title = sanitizeLabel(o.title || ('Fusión ' + selectedBots.length + ' Bots [' + mode.toUpperCase() + ']'), 64);

    let nativeCount = 0, tvCount = 0;
    const blocks = selectedBots.map((bot, idx) => {
      const kind = bot.kind || classify(bot.code), w = Number(normW[idx].toFixed(4));
      const nm = sanitizeLabel(bot.title || ('Bot_' + (idx + 1)), 44);
      if (kind === 'tv_indicator') {
        tvCount++;
        return [
          `// --- SUB-BOT #${idx + 1} [TV BASE64 AISLADO]: ${nm} (Peso Norm ${(w * 100).toFixed(1)}%) ---`,
          `(function __sv5_sub_${idx + 1}() {`,
          `  const __b64 = "${toB64Safe(bot.code)}";`,
          `  const __fc = (typeof window !== "undefined") ? window.SV5M3BotFusionCore : (typeof globalThis !== "undefined" ? globalThis.SV5M3BotFusionCore : null);`,
          `  const __sg = (__fc && typeof __fc.extractTvSignalsFromB64 === "function") ? __fc.extractTvSignalsFromB64(__b64, bars) : [];`,
          `  for (let __k = 0; __k < __sg.length; __k++) __addSig(${idx}, ${w}, "${nm}", __sg[__k].idx, __sg[__k].dir);`,
          `})();`
        ].join('\n');
      }
      if (kind === 'tv_bridge') tvCount++; else nativeCount++;
      const cleanBody = String(bot.code || '').replace(/<\/script>/gi, '<\\/script>');
      return [
        `// --- SUB-BOT #${idx + 1} [NAMESPACE AISLADO]: ${nm} (Peso Norm ${(w * 100).toFixed(1)}%) ---`,
        `(function __sv5_sub_${idx + 1}() {`,
        `  const strategy = __mkSubStrategy(${idx}, ${w}, "${nm}");`,
        `  const OrderSend = (i, d) => strategy.entry(i, d, "${nm}");`,
        `  const TakeProfit = ${safeNum(bot.tp, 120)}, StopLoss = ${safeNum(bot.sl, 50)}, TrailStop = ${safeNum(bot.ts, 0)}, Lots = ${safeNum(bot.lots, 0.1)};`,
        cleanBody,
        `})();`
      ].join('\n');
    }).join('\n\n');

    const code = [
      `// ============================================================================`,
      `// [STRATVIEW-5 L6-3 FUSIÓN DE BOTS ${VERSION} — ${title}]`,
      `// Sub-bots: ${selectedBots.length} (Nativos: ${nativeCount} | TV/Base64: ${tvCount}) | Modo: ${mode.toUpperCase()} | Ventana: ±${winBars} velas`,
      `// Parámetros M3 Inteligentes: SL=${params.sl}p | TP=${params.tp}p | TS=${params.ts}p | Lots=${params.lots} | Risk=${params.risk}`,
      `// ============================================================================`,
      `const __fusionSigs = [];`,
      `const __normDir = (d) => (d === 1 || d === LONG || d === "LONG" || d === "BUY") ? 1 : ((d === -1 || d === SHORT || d === "SHORT" || d === "SELL") ? -1 : 0);`,
      `const __addSig = (botIdx, w, name, idx, dir) => { const d = __normDir(dir); if (d && Number.isFinite(idx)) __fusionSigs.push({ botIdx, w, name, idx: Math.floor(idx), dir: d }); };`,
      `const __mkSubStrategy = (botIdx, w, name) => ({`,
      `  entry: (i, d) => __addSig(botIdx, w, name, i, d),`,
      `  long: (i) => __addSig(botIdx, w, name, i, 1), short: (i) => __addSig(botIdx, w, name, i, -1),`,
      `  buy: (i) => __addSig(botIdx, w, name, i, 1), sell: (i) => __addSig(botIdx, w, name, i, -1),`,
      `  exit: () => {}, close: () => {}`,
      `});`,
      ``,
      blocks,
      ``,
      `// --- ARBITRAJE Y EMISIÓN FUSIONADA (${mode.toUpperCase()}) ---`,
      `const __byBar = new Map();`,
      `for (let __i = 0; __i < __fusionSigs.length; __i++) {`,
      `  const s = __fusionSigs[__i]; if (!__byBar.has(s.idx)) __byBar.set(s.idx, []); __byBar.get(s.idx).push(s);`,
      `}`,
      `const __barsSorted = Array.from(__byBar.keys()).sort((a, b) => a - b);`,
      `for (let __b = 0; __b < __barsSorted.length; __b++) {`,
      `  const barIdx = __barsSorted[__b], seen = new Map();`,
      `  for (let off = -${winBars}; off <= ${winBars}; off++) {`,
      `    const arr = __byBar.get(barIdx + off); if (!arr) continue;`,
      `    for (let k = 0; k < arr.length; k++) { const it = arr[k]; if (off === 0 || !seen.has(it.botIdx)) seen.set(it.botIdx, it); }`,
      `  }`,
      `  let score = 0, bull = 0, bear = 0;`,
      `  seen.forEach((it) => { score += it.dir * it.w; if (it.dir > 0) bull++; else bear++; });`,
      `  let dir = 0;`,
      `  if ("${mode}" === "consensus") { if (bull >= ${minAgree} && bull > bear) dir = 1; else if (bear >= ${minAgree} && bear > bull) dir = -1; }`,
      `  else if ("${mode}" === "weighted") { if (score >= ${threshold}) dir = 1; else if (score <= -${threshold}) dir = -1; }`,
      `  else { if (score > 1e-9) dir = 1; else if (score < -1e-9) dir = -1; }`,
      `  if (dir === 1) strategy.entry(barIdx, LONG, "FUSION LONG (" + bull + ")");`,
      `  else if (dir === -1) strategy.entry(barIdx, SHORT, "FUSION SHORT (" + bear + ")");`,
      `}`
    ].join('\n');

    return { title, code, mode, params, stats: { subBotsCount: selectedBots.length, nativeCount, tvCount, bytes: code.length } };
  }

  function detectNativePattern(code) {
    const s = String(code || '');
    const emaM = s.match(/\bema\s*\(\s*(\d+)\s*\)[\s\S]{0,140}?\bema\s*\(\s*(\d+)\s*\)/i);
    const smaM = !emaM ? s.match(/\bsma\s*\(\s*(\d+)\s*\)[\s\S]{0,140}?\bsma\s*\(\s*(\d+)\s*\)/i) : null;
    const rsiM = s.match(/\brsi\s*\(\s*(\d+)\s*\)/i);
    if (emaM) return { type: 'ma_cross', mode: 'MODE_EMA', fast: parseInt(emaM[1], 10), slow: parseInt(emaM[2], 10), rsi: rsiM ? parseInt(rsiM[1], 10) : 0 };
    if (smaM) return { type: 'ma_cross', mode: 'MODE_SMA', fast: parseInt(smaM[1], 10), slow: parseInt(smaM[2], 10), rsi: rsiM ? parseInt(rsiM[1], 10) : 0 };
    return { type: 'custom' };
  }

  function generateMultiBotMQ5(selectedBots, opts) {
    if (!Array.isArray(selectedBots) || selectedBots.length < 2) {
      throw new Error('Se requieren al menos 2 bots para exportar el .mq5 Multi-Bot.');
    }
    const o = opts || {}, baseMagic = Math.floor(safeNum(o.baseMagic, 55000));
    const eaName = String(o.title || ('SV5_Fusion_' + selectedBots.length + 'Bots')).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 42);
    const tooMany = selectedBots.length > MAX_REC_MQ5;
    const tvBots = selectedBots.filter(b => (b.kind || classify(b.code)) !== 'native');
    const inputs = [], handles = [], inits = [], deinits = [], fns = [], calls = [];

    selectedBots.forEach((bot, i) => {
      const n = i + 1, magic = baseMagic + i, kind = bot.kind || classify(bot.code);
      const nm = sanitizeLabel(bot.title || ('Bot_' + n), 42);
      const rStr = String(bot.risk || '');
      const rPct = rStr.startsWith('pct_') ? safeNum(rStr.slice(4), 1.0) : (rStr === 'pct' ? 1.5 : 0);
      const pat = kind === 'native' ? detectNativePattern(bot.code) : { type: 'tv_skeleton' };

      inputs.push(
        `input group "=== SUB-BOT ${n}: ${nm} [${kind.toUpperCase()}] ==="`,
        `input bool   InpBot${n}_Enable  = true;`,
        `input ulong  InpBot${n}_Magic   = ${magic};`,
        `input double InpBot${n}_SL_Pips = ${safeNum(bot.sl, 50).toFixed(1)};`,
        `input double InpBot${n}_TP_Pips = ${safeNum(bot.tp, 120).toFixed(1)};`,
        `input double InpBot${n}_TS_Pips = ${safeNum(bot.ts, 0).toFixed(1)};`,
        `input double InpBot${n}_RiskPct = ${rPct.toFixed(2)}; // 0 = Fixed Lots`,
        `input double InpBot${n}_Lots    = ${safeNum(bot.lots, 0.1).toFixed(2)};`
      );
      if (pat.type === 'ma_cross') {
        handles.push(`int g_hF_${n}=INVALID_HANDLE, g_hS_${n}=INVALID_HANDLE, g_hR_${n}=INVALID_HANDLE;`);
        inits.push(`   g_hF_${n}=iMA(_Symbol,_Period,${pat.fast},0,${pat.mode},PRICE_CLOSE); g_hS_${n}=iMA(_Symbol,_Period,${pat.slow},0,${pat.mode},PRICE_CLOSE);` +
          (pat.rsi ? ` g_hR_${n}=iRSI(_Symbol,_Period,${pat.rsi},PRICE_CLOSE);` : ''));
        deinits.push(`   if(g_hF_${n}!=INVALID_HANDLE) IndicatorRelease(g_hF_${n}); if(g_hS_${n}!=INVALID_HANDLE) IndicatorRelease(g_hS_${n});` +
          (pat.rsi ? ` if(g_hR_${n}!=INVALID_HANDLE) IndicatorRelease(g_hR_${n});` : ''));
        fns.push(
          `int CheckSignal_Bot${n}() { // Auto-traducido: ${pat.mode}(${pat.fast}/${pat.slow})${pat.rsi ? ' + RSI(' + pat.rsi + ')' : ''}`,
          `   double f[2], s[2], r[1];`,
          `   if(CopyBuffer(g_hF_${n},0,1,2,f)<2 || CopyBuffer(g_hS_${n},0,1,2,s)<2) return 0;`,
          pat.rsi ? `   if(CopyBuffer(g_hR_${n},0,1,1,r)<1) return 0;` : `   r[0] = 50.0;`,
          `   if(f[1] <= s[1] && f[0] > s[0]${pat.rsi ? ' && r[0] > 34.0 && r[0] < 66.0' : ''}) return 1;`,
          `   if(f[1] >= s[1] && f[0] < s[0]${pat.rsi ? ' && r[0] > 34.0 && r[0] < 66.0' : ''}) return -1;`,
          `   return 0;`,
          `}`
        );
      } else {
        const note = kind !== 'native'
          ? `// NOTA HONESTA: Sub-bot origen TradingView/Base64 (${nm}). Exportado como esqueleto Hedging MT5; conecta aquí iCustom() o tu puente de señal (+1 BUY / -1 SELL).`
          : `// Sub-bot StratScript personalizado (${nm}). Inserta aquí tu regla de entrada (+1 BUY / -1 SELL).`;
        fns.push(`int CheckSignal_Bot${n}() {\n   ${note}\n   return 0;\n}`);
      }
      calls.push(`   RunSubBot(${i}, InpBot${n}_Enable, InpBot${n}_Magic, InpBot${n}_SL_Pips, InpBot${n}_TP_Pips, InpBot${n}_TS_Pips, InpBot${n}_RiskPct, InpBot${n}_Lots, CheckSignal_Bot${n}());`);
    });

    const code = [
      `//+------------------------------------------------------------------+`,
      `//| ${eaName}.mq5 — StratView-5 L6-3 Multi-Bot Hedging Portfolio EA  |`,
      `//| Sub-bots paralelos: ${selectedBots.length} (Aislados por MagicNumber)          |`,
      tooMany
        ? `//| AVISO IMPORTANTE: Supera ${MAX_REC_MQ5} sub-bots. Monitorea CPU, margen y límite MT5. |`
        : `//| Carga recomendada OK (<= ${MAX_REC_MQ5} sub-bots paralelos en cuenta Hedging).       |`,
      tvBots.length
        ? `//| NOTA HONESTA TV: ${tvBots.length} sub-bot(s) TV/Base64 exportados como esqueleto MT5.  |`
        : `//| Todos los sub-bots son StratScript nativos.                                |`,
      `//+------------------------------------------------------------------+`,
      `#property strict`,
      `#include <Trade\\Trade.mqh>`,
      ``,
      `input group "=== GESTIÓN GLOBAL PORTFOLIO (CUENTA HEDGING MT5) ==="`,
      `input double InpMaxSpreadPips = 2.5;`,
      `input bool   InpUseEMA200     = true;`,
      `input int    InpCooldownBars  = 6;`,
      `input double InpMaxDailyDDPct = 4.5;`,
      ``,
      inputs.join('\n'),
      ``,
      `CTrade g_trade; int g_hEma200=INVALID_HANDLE, g_curDay=-1, g_lastExit[${selectedBots.length}]; datetime g_lastBar=0; double g_dayEq=0.0;`,
      handles.join('\n'),
      ``,
      `double PipUnit() { return (_Digits == 3 || _Digits == 5) ? _Point * 10.0 : _Point; }`,
      `int CountPosByMagic(ulong m) {`,
      `   int c = 0; for(int i = PositionsTotal()-1; i >= 0; i--)`,
      `      if(PositionGetSymbol(i) == _Symbol && PositionGetInteger(POSITION_MAGIC) == (long)m) c++;`,
      `   return c;`,
      `}`,
      `double CalcLots(double rPct, double fLots, double slP) {`,
      `   double mn=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MIN), mx=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_MAX), st=SymbolInfoDouble(_Symbol,SYMBOL_VOLUME_STEP), l=fLots;`,
      `   if(rPct > 0.0 && slP > 0.0) {`,
      `      double ru=AccountInfoDouble(ACCOUNT_EQUITY)*(rPct/100.0), tv=SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_VALUE), ts=SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_SIZE);`,
      `      double pv = (ts > 0.0) ? (tv * (PipUnit() / ts)) : 10.0; if(pv > 0.0) l = ru / (slP * pv);`,
      `   }`,
      `   return NormalizeDouble(MathMax(mn, MathMin(mx, MathFloor(l / st) * st)), 2);`,
      `}`,
      `void ManageTrailing(ulong m, double tsP) {`,
      `   if(tsP <= 0.0) return;`,
      `   double d=tsP*PipUnit(), bid=SymbolInfoDouble(_Symbol,SYMBOL_BID), ask=SymbolInfoDouble(_Symbol,SYMBOL_ASK);`,
      `   for(int i = PositionsTotal()-1; i >= 0; i--) {`,
      `      if(PositionGetSymbol(i) != _Symbol || PositionGetInteger(POSITION_MAGIC) != (long)m) continue;`,
      `      ulong tk=PositionGetInteger(POSITION_TICKET); long tp=PositionGetInteger(POSITION_TYPE);`,
      `      double op=PositionGetDouble(POSITION_PRICE_OPEN), sl=PositionGetDouble(POSITION_SL), tpx=PositionGetDouble(POSITION_TP);`,
      `      if(tp==POSITION_TYPE_BUY && (bid-op)>=d) { double ns=NormalizeDouble(MathMax(op+2*PipUnit(),bid-d),_Digits); if(ns>sl) g_trade.PositionModify(tk,ns,tpx); }`,
      `      if(tp==POSITION_TYPE_SELL && (op-ask)>=d) { double ns=NormalizeDouble(MathMin(op-2*PipUnit(),ask+d),_Digits); if(sl==0.0||ns<sl) g_trade.PositionModify(tk,ns,tpx); }`,
      `   }`,
      `}`,
      fns.join('\n\n'),
      ``,
      `void RunSubBot(int ix, bool en, ulong mg, double slP, double tpP, double tsP, double rPct, double fL, int sig) {`,
      `   if(!en) return;`,
      `   ManageTrailing(mg, tsP);`,
      `   if(sig == 0 || CountPosByMagic(mg) > 0) return;`,
      `   int cb = iBars(_Symbol, _Period); if(cb - g_lastExit[ix] < InpCooldownBars) return;`,
      `   if(InpUseEMA200) {`,
      `      double e[1]; if(CopyBuffer(g_hEma200,0,1,1,e) < 1) return;`,
      `      double c1 = iClose(_Symbol, _Period, 1); if((sig == 1 && c1 < e[0]) || (sig == -1 && c1 > e[0])) return;`,
      `   }`,
      `   double l=CalcLots(rPct,fL,slP), pu=PipUnit(), ask=SymbolInfoDouble(_Symbol,SYMBOL_ASK), bid=SymbolInfoDouble(_Symbol,SYMBOL_BID);`,
      `   g_trade.SetExpertMagicNumber(mg);`,
      `   if(sig==1 && g_trade.Buy(l,_Symbol,ask,NormalizeDouble(ask-slP*pu,_Digits),NormalizeDouble(ask+tpP*pu,_Digits),"SV5_L63")) g_lastExit[ix]=cb;`,
      `   if(sig==-1 && g_trade.Sell(l,_Symbol,bid,NormalizeDouble(bid+slP*pu,_Digits),NormalizeDouble(bid-tpP*pu,_Digits),"SV5_L63")) g_lastExit[ix]=cb;`,
      `}`,
      `int OnInit() {`,
      `   ArrayInitialize(g_lastExit, -1000); g_hEma200 = iMA(_Symbol, _Period, 200, 0, MODE_EMA, PRICE_CLOSE);`,
      inits.join('\n'),
      `   g_dayEq = AccountInfoDouble(ACCOUNT_EQUITY); return INIT_SUCCEEDED;`,
      `}`,
      `void OnDeinit(const int reason) {`,
      `   if(g_hEma200 != INVALID_HANDLE) IndicatorRelease(g_hEma200);`,
      deinits.join('\n'),
      `}`,
      `void OnTick() {`,
      `   MqlDateTime dt; TimeToStruct(TimeCurrent(), dt);`,
      `   if(dt.day_of_year != g_curDay) { g_curDay = dt.day_of_year; g_dayEq = AccountInfoDouble(ACCOUNT_EQUITY); }`,
      `   if(g_dayEq > 0.0 && ((g_dayEq - AccountInfoDouble(ACCOUNT_EQUITY)) / g_dayEq) * 100.0 >= InpMaxDailyDDPct) return;`,
      `   if((SymbolInfoDouble(_Symbol,SYMBOL_ASK) - SymbolInfoDouble(_Symbol,SYMBOL_BID)) / PipUnit() > InpMaxSpreadPips) return;`,
      `   datetime bt = iTime(_Symbol, _Period, 0); if(bt == g_lastBar) return; g_lastBar = bt;`,
      calls.join('\n'),
      `}`
    ].join('\n');

    return {
      filename: eaName + '.mq5', code,
      warnings: { tooManyBots: tooMany, maxRecommended: MAX_REC_MQ5, tvSkeletonCount: tvBots.length, tvSkeletonTitles: tvBots.map(b => b.title) }
    };
  }

  function applyFusedToM3(fused) {
    if (!fused || !fused.code || typeof document === 'undefined') return false;
    const set = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = String(v); };
    set('stratscript-editor', fused.code);
    if (fused.params) {
      set('inp-sl', fused.params.sl); set('inp-tp', fused.params.tp);
      set('inp-ts', fused.params.ts); set('inp-lots', fused.params.lots); set('inp-risk-mode', fused.params.risk);
    }
    return true;
  }

  function saveFusedToVault(fused) {
    if (!applyFusedToM3(fused) || !global.SV5BotVault) return false;
    try {
      if (typeof global.SV5BotVault.detachActiveBot === 'function') global.SV5BotVault.detachActiveBot();
      if (typeof global.SV5BotVault.saveCurrentBot === 'function') { global.SV5BotVault.saveCurrentBot(fused.title); return true; }
    } catch (_) {}
    return false;
  }

  function runFusedInBacktest(fused) {
    if (!applyFusedToM3(fused)) return false;
    try {
      if (typeof compileAndRunStrategy === 'function') { compileAndRunStrategy(false); return true; }
      if (typeof global.compileAndRunStrategy === 'function') { global.compileAndRunStrategy(false); return true; }
    } catch (_) {}
    return false;
  }

  function downloadMQ5(mq5Obj) {
    if (!mq5Obj || !mq5Obj.code || typeof document === 'undefined') return false;
    const url = URL.createObjectURL(new Blob([mq5Obj.code], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = mq5Obj.filename || 'SV5_Fusion_MultiBot.mq5';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  global.SV5M3BotFusionCodegen = {
    __loaded: true, version: VERSION, MAX_RECOMMENDED_MQ5_BOTS: MAX_REC_MQ5,
    generateFusedStratScript, generateMultiBotMQ5,
    applyFusedToM3, saveFusedToVault, runFusedInBacktest, downloadMQ5
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l63-fusion-codegen.js