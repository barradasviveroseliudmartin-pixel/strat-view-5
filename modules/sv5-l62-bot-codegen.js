// ============================================================================
// StratView-5 — L6-2 Módulo 3/4: Generador de Código Bot + Entrega M3 (vL6-2.0)
// Archivo: modules/sv5-l62-bot-codegen.js
// Expone: window.SV5M3BotCodegen
// Genera código StratScript profesional (StratScript o Indicador TV puenteado
// en Base64 seguro) compatible 100% con Módulo 3, SV5BotVault (Mis Bots),
// SV5UniversalOpt (Optimizador/Escáner) y SV5MQ5Exporter (.mq5).
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.0';
  const BLOCK_START = '// === SV5_L62_BOT_MGMT_START ===';
  const BLOCK_END = '// === SV5_L62_BOT_MGMT_END ===';

  function round(v, d) { const p = Math.pow(10, d || 2); return Math.round((Number(v) || 0) * p) / p; }

  function utf8ToB64(str) {
    const s = String(str || '');
    if (typeof Buffer !== 'undefined') return Buffer.from(s, 'utf8').toString('base64');
    return btoa(unescape(encodeURIComponent(s)));
  }

  function hashStr(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  function computeM3Params(pkg) {
    const chosen = pkg && pkg.chosen;
    const best = chosen && chosen.best;
    const cfg = best && best.config;
    const sup = pkg && pkg.supreme;
    if (!cfg) return { tp: 150, sl: 50, ts: 0, lots: 0.2, riskMode: 'pct_1.0' };

    const sl = Math.max(1, round(cfg.slPips, 1));
    const tp = Math.max(1, round(cfg.tpPips, 1));
    let ts = 0;
    if (cfg.strategy === 'BREAKEVEN' || cfg.strategy === 'STEPPED') {
      ts = Math.max(5, Math.round(cfg.beTriggerR * sl));
    } else if (cfg.strategy === 'TRAILING') {
      ts = Math.max(5, Math.round(cfg.trailStepR * sl));
    } else if (cfg.strategy === 'PARTIALS') {
      ts = (cfg.restMode === 'be' || cfg.restMode === 'trailing') ? Math.max(5, Math.round(cfg.partial1R * sl)) : 0;
    } else if (cfg.strategy === 'UNIFIED') {
      if (cfg.subMode === 'be') ts = Math.max(5, Math.round(cfg.beTriggerR * sl));
      else if (cfg.subMode === 'trailing') ts = Math.max(5, Math.round(cfg.trailStepR * sl));
    }

    const useSupRisk = sup && chosen.agentId === sup.winnerId && sup.recommendedRiskMode;
    const riskMode = useSupRisk ? sup.recommendedRiskMode : (cfg.riskMode || 'pct_1.0');
    const lots = (root.SV5M3BotSim && root.SV5M3BotSim.suggestLots)
      ? root.SV5M3BotSim.suggestLots(riskMode, sl, 10000, cfg.fixedLots)
      : (best.suggestedLots || 0.2);

    return { tp, sl, ts, lots, riskMode };
  }

  function buildSuggestedBotTitle(pkg) {
    const sym = (pkg && pkg.market && pkg.market.symbol) || 'BOT';
    const tf = (pkg && pkg.market && pkg.market.tf) || 'M15';
    const strat = (pkg && pkg.chosen && pkg.chosen.strategy) || 'AUTO';
    const rr = (pkg && pkg.chosen && pkg.chosen.best && pkg.chosen.best.config && pkg.chosen.best.config.rr) || 2;
    return `L6 ${sym} ${tf} [${strat} 1:${rr}]`;
  }

  function buildManagementBlock(pkg, m3) {
    const chosen = pkg.chosen, best = chosen.best, cfg = best.config;
    const mkt = pkg.market || { symbol: 'EURUSD', tf: 'M15', barCount: 0 };
    const oosTxt = (best.oos && best.oos.trades >= 4)
      ? `OOS(${best.oos.trades}t): PF ${best.oos.pf} | ${best.oos.netR >= 0 ? '+' : ''}${best.oos.netR}R`
      : 'Consolidado';

    const lines = [
      BLOCK_START,
      `// [STRATVIEW-5 FÁBRICA L6-2 · BOT GENERADO POR AGENTE SUPREMO (${VERSION})]`,
      `// Activo: ${mkt.symbol} ${mkt.tf} (${mkt.barCount || 0} velas) | Origen: ${pkg.originLabel || pkg.sourceType || 'Editor'}`,
      `// Variante Elegida: ${chosen.icon || '🤖'} ${chosen.title} (${cfg.strategy})`,
      `// Gestión: ${chosen.description || ''}`,
      `// Métricas: Score ${best.score} | Exp ${best.avgR >= 0 ? '+' : ''}${best.avgR}R | PF ${best.profitFactor} | WR ${best.winRate}% | Neto ${best.netProfitPct >= 0 ? '+' : ''}${best.netProfitPct}% | MaxDD ${best.maxDDPct}% | ${oosTxt}`,
      `// Parámetros M3 Sincronizados: SL=${m3.sl}p | TP=${m3.tp}p (RR 1:${cfg.rr}) | TS=${m3.ts}p | Riesgo=${m3.riskMode} | LoteSug=${m3.lots}`,
      `const sv5SlPips = ${m3.sl};`,
      `const sv5TpPips = ${m3.tp};`,
      `const sv5RrRatio = ${cfg.rr};`,
      `const sv5TsPips = ${m3.ts};`,
      `const sv5BeOffsetPips = ${cfg.beOffsetPips};`
    ];

    if (cfg.strategy === 'STEPPED') {
      lines.push(`const sv5Step1TriggerR = ${cfg.step1TriggerR};`, `const sv5Step1SlRatio = ${cfg.step1SlRatio};`, `const sv5BeTriggerR = ${cfg.beTriggerR};`);
    } else if (cfg.strategy === 'BREAKEVEN' || (cfg.strategy === 'UNIFIED' && cfg.subMode === 'be')) {
      lines.push(`const sv5BeTriggerR = ${cfg.beTriggerR};`);
    } else if (cfg.strategy === 'TRAILING' || (cfg.strategy === 'UNIFIED' && cfg.subMode === 'trailing')) {
      lines.push(`const sv5TrailStartR = ${cfg.trailStartR};`, `const sv5TrailStepR = ${cfg.trailStepR};`, `const sv5TrailDistR = ${cfg.trailDistR};`);
    } else if (cfg.strategy === 'PARTIALS') {
      lines.push(`const sv5Partial1R = ${cfg.partial1R};`, `const sv5Partial1Pct = ${cfg.partial1Pct};`);
      if (cfg.partial2Pct > 0) lines.push(`const sv5Partial2R = ${cfg.partial2R};`, `const sv5Partial2Pct = ${cfg.partial2Pct};`);
      lines.push(`const sv5RestMode = "${cfg.restMode}";`);
    }

    const specObj = {
      version: VERSION, symbol: mkt.symbol, tf: mkt.tf, strategy: cfg.strategy,
      slPips: m3.sl, tpPips: m3.tp, rr: cfg.rr, tsPips: m3.ts,
      riskMode: m3.riskMode, suggestedLots: m3.lots, beOffsetPips: cfg.beOffsetPips,
      step1TriggerR: cfg.step1TriggerR, step1SlRatio: cfg.step1SlRatio, beTriggerR: cfg.beTriggerR,
      trailStartR: cfg.trailStartR, trailStepR: cfg.trailStepR, trailDistR: cfg.trailDistR,
      partial1R: cfg.partial1R, partial1Pct: cfg.partial1Pct, partial2R: cfg.partial2R,
      partial2Pct: cfg.partial2Pct, restMode: cfg.restMode, subMode: cfg.subMode
    };
    lines.push(`const SV5_BOT_MGMT = ${JSON.stringify(specObj)};`);
    lines.push(BLOCK_END);
    return lines.join('\n');
  }

  function stripExistingMgmtBlock(src) {
    const s = String(src || '');
    const i1 = s.indexOf(BLOCK_START);
    const i2 = s.indexOf(BLOCK_END);
    if (i1 !== -1 && i2 !== -1 && i2 > i1) {
      return (s.slice(0, i1) + s.slice(i2 + BLOCK_END.length)).replace(/^\s*\n/, '');
    }
    return s;
  }

  function generateBotCode(pkg) {
    if (!pkg || !pkg.chosen || !pkg.chosen.best) {
      return { ok: false, error: 'No hay variante ganadora seleccionada para generar el Bot.' };
    }
    const m3 = computeM3Params(pkg);
    const header = buildManagementBlock(pkg, m3);
    const rawSrc = String(pkg.sourceCode || '').trim();
    const isTV = pkg.mode === 'tv_indicator' || (typeof root.isSV5IndicatorCode === 'function' && root.isSV5IndicatorCode(rawSrc));
    const title = buildSuggestedBotTitle(pkg);

    let botCode = '';
    if (!isTV) {
      const cleanBody = stripExistingMgmtBlock(rawSrc);
      botCode = header + '\n\n' + cleanBody + '\n';
    } else {
      const b64 = utf8ToB64(rawSrc);
      const sigKey = 'tv_' + hashStr(rawSrc);
      const tag = `L6 ${pkg.chosen.strategy} 1:${pkg.chosen.best.config.rr}`;
      const bridgeLines = [
        header,
        '',
        `// Puente Nativo StratScript ← Indicador TV Optimizado (100% ejecutable en M3 + Optimizador + Mis Bots)`,
        `const _sv5BotKey = "${sigKey}";`,
        `const _sv5EntryTag = "${tag}";`,
        `const _sv5TvB64 = "${b64}";`,
        `const _sv5Cache = (typeof window !== 'undefined' ? (window.__sv5L62SigCache = window.__sv5L62SigCache || {}) : {});`,
        `const _sv5FirstT = bars.length ? (bars[0].time || 0) : 0;`,
        `const _sv5LastT = bars.length ? (bars[bars.length - 1].time || 0) : 0;`,
        `const _sv5DataKey = _sv5BotKey + '_' + bars.length + '_' + _sv5FirstT + '_' + _sv5LastT;`,
        `let _sv5Sigs = _sv5Cache[_sv5DataKey];`,
        `if (!_sv5Sigs) {`,
        `  _sv5Sigs = [];`,
        `  try {`,
        `    const _sv5Raw = decodeURIComponent(escape(atob(_sv5TvB64)));`,
        `    if (typeof SV5IndicatorEngine !== 'undefined' && typeof SV5M3IndConfigSandbox !== 'undefined') {`,
        `      const _sv5Comp = SV5IndicatorEngine.compile(_sv5Raw, { bars: bars });`,
        `      if (_sv5Comp && _sv5Comp.ok) {`,
        `        _sv5Sigs = SV5M3IndConfigSandbox.extractSignalsFromTVCompiled(_sv5Comp, bars) || [];`,
        `      }`,
        `    }`,
        `  } catch (_sv5Err) {}`,
        `  _sv5Cache[_sv5DataKey] = _sv5Sigs;`,
        `}`,
      `for (let _sv5K = 0; _sv5K < _sv5Sigs.length; _sv5K++) {`,
        `  const _sv5S = _sv5Sigs[_sv5K];`,
        `  const _sv5Idx = _sv5S ? (_sv5S.index != null ? _sv5S.index : _sv5S.idx) : -1;`,
        `  if (!_sv5S || _sv5Idx < 1 || _sv5Idx >= bars.length) continue;`,
        `  if (_sv5S.dir > 0) strategy.entry(_sv5Idx, LONG, _sv5EntryTag + ' BUY');`,
        `  else if (_sv5S.dir < 0) strategy.entry(_sv5Idx, SHORT, _sv5EntryTag + ' SELL');`,
        `}`,
        ''
      ];
      botCode = bridgeLines.join('\n');
    }

    return { ok: true, code: botCode, m3Params: m3, title, isTVBridge: isTV };
  }

  function setInputVal(id, val) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(id);
    if (!el) return;
    el.value = String(val);
    try { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
  }

  function applyBotToEditor(pkg) {
    const gen = generateBotCode(pkg);
    if (!gen.ok) return gen;
    if (typeof document !== 'undefined') {
      const ed = document.getElementById('stratscript-editor');
      if (ed) {
        ed.value = gen.code;
        try { ed.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      }
      setInputVal('inp-sl', gen.m3Params.sl);
      setInputVal('inp-tp', gen.m3Params.tp);
      setInputVal('inp-ts', gen.m3Params.ts);
      setInputVal('inp-lots', gen.m3Params.lots);
      setInputVal('inp-risk-mode', gen.m3Params.riskMode);
    }
    if (typeof root.updateIdeLineNumbers === 'function') { try { root.updateIdeLineNumbers(); } catch (e) {} }
    if (typeof root.logToIdeConsole === 'function') {
      try { root.logToIdeConsole(`🤖 Bot L6-2 aplicado: ${gen.title} | SL ${gen.m3Params.sl}p · TP ${gen.m3Params.tp}p · TS ${gen.m3Params.ts}p · Riesgo ${gen.m3Params.riskMode}`, 'ok'); } catch (e) {}
    }
    return gen;
  }

  function saveBotToVault(pkg) {
    const gen = applyBotToEditor(pkg);
    if (!gen.ok) return gen;
    const vault = root.SV5BotVault;
    if (!vault || typeof vault.saveCurrentBot !== 'function') {
      return { ok: false, error: 'SV5BotVault no está disponible.' };
    }
    if (typeof vault.detachActiveBot === 'function') {
      try { vault.detachActiveBot(); } catch (e) {}
    }
    if (typeof root.logToIdeConsole === 'function') {
      try { root.logToIdeConsole(`💾 Sugerencia de nombre para Mis Bots: "${gen.title}"`, 'info'); } catch (e) {}
    }
    vault.saveCurrentBot();
    return gen;
  }

  function runInBacktest(pkg) {
    const gen = applyBotToEditor(pkg);
    if (!gen.ok) return gen;
    if (typeof root.compileAndRunStrategy === 'function') {
      try { root.compileAndRunStrategy(false); } catch (e) { return { ok: false, error: e.message }; }
    }
    return gen;
  }

  function openInOptimizer(pkg) {
    const gen = applyBotToEditor(pkg);
    if (!gen.ok) return gen;
    if (root.SV5UniversalOpt && typeof root.SV5UniversalOpt.open === 'function') {
      try { root.SV5UniversalOpt.open('opt'); } catch (e) {}
    }
    return gen;
  }

  function exportToMQ5(pkg) {
    const gen = applyBotToEditor(pkg);
    if (!gen.ok) return gen;
    if (root.SV5MQ5Exporter && typeof root.SV5MQ5Exporter.exportM3Active === 'function') {
      try { root.SV5MQ5Exporter.exportM3Active(); } catch (e) {}
    }
    return gen;
  }

  root.SV5M3BotCodegen = {
    __loaded: true,
    version: VERSION,
    computeM3Params,
    buildSuggestedBotTitle,
    generateBotCode,
    applyBotToEditor,
    saveBotToVault,
    runInBacktest,
    openInOptimizer,
    exportToMQ5
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-codegen.js