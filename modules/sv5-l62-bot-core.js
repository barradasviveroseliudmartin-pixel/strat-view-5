// ============================================================================
// StratView-5 — L6-2 Módulo 2/4: Orquestador 6 Agentes + Agente Supremo (vL6-2.0)
// Archivo: modules/sv5-l62-bot-core.js
// Expone: window.SV5M3BotCreatorCore
// Coordina 6 agentes especialistas en paralelo (60 FPS time-sliced) sobre las
// señales del indicador ganador (L6-1 o Editor), ejecuta el Agente Supremo
// comparativo y persiste el ganador en localStorage (sv5_l62_bot_winner_v1).
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.0';
  const STORAGE_KEY = 'sv5_l62_bot_winner_v1';

  const AGENT_DEFS = [
    { id: 'A1', strategy: 'UNIFIED',   icon: '🎯', title: 'Agente 1 · Unificado',     short: 'SL/TP RR Libre + Lote',   desc: 'Armoniza SL, TP con RR libre sin tope (1:1 a 1:20+) y lotaje óptimo.' },
    { id: 'A2', strategy: 'STATIC',    icon: '🧱', title: 'Agente 2 · SL Estático',   short: 'Todo o Nada Puro',        desc: 'SL y TP fijos puros desde entrada hasta cierre sin mover SL.' },
    { id: 'A3', strategy: 'STEPPED',   icon: '🪜', title: 'Agente 3 · SL Escalonado', short: 'Mitad SL → BE+Comis.',    desc: 'Recorta riesgo a la mitad al avanzar +X% y luego pasa a BE+1–2.5p.' },
    { id: 'A4', strategy: 'BREAKEVEN', icon: '🛡️', title: 'Agente 4 · Solo BE',       short: 'BE+Comisión → TP',        desc: 'Protege entrada +1–2.5 pips para comisiones y deja correr a TP.' },
    { id: 'A5', strategy: 'TRAILING',  icon: '📈', title: 'Agente 5 · Trailing',      short: 'Pasos 0.5R–2.0R',         desc: 'Trailing dinámico por pasos detrás del precio eligiendo cadencia.' },
    { id: 'A6', strategy: 'PARTIALS',  icon: '✂️', title: 'Agente 6 · Parciales',     short: 'Cierres Parciales+Resto', desc: 'Reglas exactas de 1–2 parciales y gestión del resto hasta TP.' }
  ];

  const RR_LADDERS = [1.1, 1.25, 1.5, 1.8, 2.2, 2.8, 3.6, 4.8, 6.5, 9.0, 12.0, 16.0];
  const TRAIL_STEPS = [0.5, 0.7, 1.0, 1.25, 1.5, 2.0];
  const RISK_IDS = ['pct_0.25', 'pct_0.5', 'pct_0.75', 'pct_1.0', 'pct_1.2', 'pct', 'pct_2.0'];

  const _listeners = {};
  let _activeSession = null;

  const on = (ev, fn) => { if (typeof fn === 'function') (_listeners[ev] = _listeners[ev] || []).push(fn); };
  const off = (ev, fn) => { if (_listeners[ev]) _listeners[ev] = _listeners[ev].filter(f => f !== fn); };
  const emit = (ev, payload) => { const l = _listeners[ev]; if (l) for (let i = 0; i < l.length; i++) { try { l[i](payload); } catch (e) {} } };

  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
  const round = (v, d) => { const p = Math.pow(10, d || 2); return Math.round(v * p) / p; };
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const randRange = (a, b) => a + Math.random() * (b - a);
  const jitter = (v, pct, lo, hi, dec) => round(clamp(v * (1 + (Math.random() * 2 - 1) * pct), lo, hi), dec);

  function loadStoredWinner() {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) ? JSON.parse(localStorage.getItem(STORAGE_KEY)) : null; }
    catch (e) { return null; }
  }
  function saveStoredWinner(payload) {
    try { if (typeof localStorage !== 'undefined' && payload) localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch (e) {}
  }
  function clearLastWinner() {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  function resolveSource(opts) {
    const o = opts || {};
    const pref = o.sourceMode || 'auto';
    const paramsMod = root.SV5M3IndConfigParams, coreL61 = root.SV5M3IndConfigCore;
    const sandbox = root.SV5M3IndConfigSandbox, sim = root.SV5M3BotSim;
    if (!sim) return { ok: false, error: 'SV5M3BotSim no está cargado.' };

    const bars = (Array.isArray(o.bars) && o.bars.length) ? o.bars
      : (paramsMod && paramsMod.getBacktestCandles ? paramsMod.getBacktestCandles() : []);
    if (!bars || bars.length < 40) return { ok: false, error: 'Carga al menos 40 velas históricas en Módulo 3 antes de crear un Bot.' };

  const market = Object.assign({}, o.market || (paramsMod && paramsMod.getActiveMarketInfo ? paramsMod.getActiveMarketInfo() : { symbol: 'EURUSD', tf: 'M15' }));
    if (/^mt5_id_/i.test(String(market.symbol || '')) && typeof document !== 'undefined') {
      const sel = document.getElementById('symbolSelect');
      const txt = sel && sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : '';
      const m = String(txt).match(/([A-Z]{3,6}[A-Z0-9]{0,4})/i);
      if (m) market.symbol = m[1].toUpperCase();
    }
    const l61Winner = (coreL61 && coreL61.getLastWinner) ? coreL61.getLastWinner() : null;
    const editorEl = typeof document !== 'undefined' ? document.getElementById('stratscript-editor') : null;
    const editorCode = o.code != null ? String(o.code) : (editorEl ? String(editorEl.value || '') : '');

    let code = editorCode, sourceType = 'editor', originLabel = '📝 Editor Actual', paramsSummary = '', indScore = null;
    if ((pref === 'l61_winner' || pref === 'auto') && l61Winner && l61Winner.optimizedCode && !o.code) {
      code = String(l61Winner.optimizedCode);
      sourceType = 'l61_winner';
      const winSym = /^mt5_id_/i.test(String(l61Winner.symbol || '')) ? market.symbol : (l61Winner.symbol || market.symbol);
      originLabel = `🏆 Ganador L6-1 (${winSym} ${l61Winner.tf || market.tf})`;
      paramsSummary = l61Winner.paramsSummary || '';
      indScore = l61Winner.score != null ? l61Winner.score : null;
    }
    if (!code.trim()) return { ok: false, error: 'El editor está vacío y no hay ganador guardado en Configurar Indicador (L6-1).' };

    const mode = o.mode || (paramsMod && paramsMod.detectCodeMode ? paramsMod.detectCodeMode(code) : 'stratscript');
    let signals = Array.isArray(o.signals) ? o.signals : null, compileMs = 0;
    if (!signals) {
      if (!sandbox || !sandbox.runSandboxCode) return { ok: false, error: 'SV5M3IndConfigSandbox no está disponible.' };
      const t0 = Date.now(), run = sandbox.runSandboxCode(code, bars, mode);
      compileMs = Date.now() - t0;
      if (!run || !run.ok) return { ok: false, error: 'Error al extraer señales: ' + (run && run.error ? run.error : 'desconocido') };
      signals = run.signals || [];
    }

    const normSigs = sim.normalizeSignals(signals, bars.length);
    if (normSigs.length < 6) return { ok: false, error: `Solo se detectaron ${normSigs.length} señales en ${bars.length} velas (mínimo 6).` };

    const spec = sim.detectInstrumentSpec(market.symbol, bars);
    return {
      ok: true, sourceType, originLabel, mode, code, paramsSummary, indScore, compileMs,
      market: { symbol: market.symbol || spec.symbol, tf: market.tf || 'M15', barCount: bars.length },
      spec, bars, signals: normSigs, sigMap: sim.buildSignalIndexMap(normSigs, bars.length)
    };
  }

  function randomConfigFor(strategy, spec, seedIdx) {
    const atr = Math.max(5, spec.medianAtrPips || 15);
    const minSl = Math.max(4, spec.totalCostPips * 2.5), maxSl = Math.max(80, atr * 12);
    let slPips, rr;
    if (seedIdx != null && seedIdx < RR_LADDERS.length) {
      const atrMults = [0.8, 1.2, 1.6, 2.2, 3.0, 4.2];
      slPips = round(clamp(atr * atrMults[seedIdx % atrMults.length], minSl, maxSl), 1);
      rr = RR_LADDERS[seedIdx];
    } else {
      slPips = round(clamp(atr * Math.exp(randRange(Math.log(0.6), Math.log(8.0))), minSl, maxSl), 1);
      rr = round(Math.exp(randRange(Math.log(1.05), Math.log(16.0))), 2);
    }
    const cfg = {
      strategy, slPips, rr,
      riskMode: strategy === 'UNIFIED' ? pick(RISK_IDS) : 'pct_1.0',
      fixedLots: round(randRange(0.05, 1.5), 2),
      beOffsetPips: round(randRange(1.0, 2.5), 1),
      subMode: strategy === 'UNIFIED' ? pick(['static', 'static', 'be', 'trailing']) : 'static',
      step1TriggerR: round(randRange(0.35, Math.min(1.0, rr * 0.45)), 2),
      step1SlRatio: round(randRange(0.3, 0.65), 2),
      beTriggerR: round(randRange(0.6, Math.min(2.2, rr * 0.65)), 2),
      trailStartR: round(randRange(0.6, Math.min(2.5, rr * 0.6)), 2),
      trailStepR: pick(TRAIL_STEPS),
      trailDistR: round(randRange(0.45, 1.6), 2),
      partial1R: round(randRange(0.8, Math.min(3.0, rr * 0.55)), 2),
      partial1Pct: round(randRange(0.25, 0.65), 2),
      partial2Pct: Math.random() < 0.45 ? round(randRange(0.15, 0.3), 2) : 0,
      partial2R: round(randRange(2.0, Math.min(6.0, rr * 0.8)), 2),
      restMode: pick(['be', 'be', 'trailing', 'static'])
    };
    if (strategy === 'STEPPED' && cfg.beTriggerR <= cfg.step1TriggerR + 0.25) cfg.beTriggerR = round(cfg.step1TriggerR + randRange(0.3, 0.9), 2);
    return cfg;
  }

  function mutateConfig(cfg, spec, strength) {
    const s = strength || 0.22, atr = Math.max(5, spec.medianAtrPips || 15);
    const minSl = Math.max(4, spec.totalCostPips * 2.5), maxSl = Math.max(80, atr * 14);
    const out = Object.assign({}, cfg);

    if (Math.random() < 0.75) out.slPips = jitter(out.slPips, s, minSl, maxSl, 1);
    if (Math.random() < 0.80) out.rr = jitter(out.rr, s * 1.15, 1.0, 22.0, 2);
    if (Math.random() < 0.45) out.beOffsetPips = jitter(out.beOffsetPips, 0.3, 1.0, 3.0, 1);

    if (out.strategy === 'UNIFIED') {
      if (Math.random() < 0.35) out.riskMode = pick(RISK_IDS);
      if (Math.random() < 0.25) out.subMode = pick(['static', 'be', 'trailing']);
    }
    if (out.strategy === 'STEPPED') {
      out.step1TriggerR = jitter(out.step1TriggerR, s, 0.25, Math.max(0.6, out.rr * 0.6), 2);
      out.step1SlRatio = jitter(out.step1SlRatio, s, 0.2, 0.75, 2);
      out.beTriggerR = jitter(out.beTriggerR, s, out.step1TriggerR + 0.2, Math.max(out.step1TriggerR + 0.4, out.rr * 0.85), 2);
    }
    if (out.strategy === 'BREAKEVEN' || (out.strategy === 'UNIFIED' && out.subMode === 'be')) {
      out.beTriggerR = jitter(out.beTriggerR, s, 0.4, Math.max(0.9, out.rr * 0.85), 2);
    }
    if (out.strategy === 'TRAILING' || (out.strategy === 'UNIFIED' && out.subMode === 'trailing') || (out.strategy === 'PARTIALS' && out.restMode === 'trailing')) {
      out.trailStartR = jitter(out.trailStartR, s, 0.45, Math.max(1.0, out.rr * 0.8), 2);
      if (Math.random() < 0.4) out.trailStepR = pick(TRAIL_STEPS);
      out.trailDistR = jitter(out.trailDistR, s, 0.35, 2.2, 2);
    }
    if (out.strategy === 'PARTIALS') {
      out.partial1R = jitter(out.partial1R, s, 0.6, Math.max(0.9, out.rr * 0.75), 2);
      out.partial1Pct = jitter(out.partial1Pct, s, 0.2, 0.7, 2);
      if (Math.random() < 0.25) out.restMode = pick(['be', 'trailing', 'static']);
      if (Math.random() < 0.25) out.partial2Pct = out.partial2Pct > 0 ? 0 : round(randRange(0.15, 0.3), 2);
      if (out.partial2Pct > 0) out.partial2R = jitter(Math.max(out.partial2R, out.partial1R + 0.6), s, out.partial1R + 0.4, Math.max(out.partial1R + 0.8, out.rr * 0.9), 2);
    }
    return out;
  }

  function recommendRiskMode(best) {
    if (!best || !best.config) return 'pct_1.0';
    if (best.strategy === 'UNIFIED') return best.config.riskMode;
    const ddR = best.maxDDR || 5;
    if (ddR <= 4.5 && best.profitFactor >= 1.5) return 'pct';
    if (ddR <= 6.5) return 'pct_1.0';
    if (ddR <= 9.5) return 'pct_0.75';
    if (ddR <= 13) return 'pct_0.5';
    return 'pct_0.25';
  }

  function evaluateSupreme(agents, src) {
    const sim = root.SV5M3BotSim;
    const scored = agents.filter(a => a.best && a.best.trades > 0).map(a => {
      const b = a.best;
      let baseScore = b.score;
      if (b.config.riskMode !== 'pct_1.0' && sim) {
        const norm = sim.simulate(src.bars, src.sigMap, Object.assign({}, b.config, { riskMode: 'pct_1.0' }), src.spec);
        const sizingBonus = (b.maxDDPct <= 12 && b.recoveryFactor >= norm.recoveryFactor) ? 2.5 : 0;
        baseScore = norm.score + sizingBonus;
      }
      const oosBonus = (b.oos && b.oos.trades >= 4 && b.oos.pf >= 1.15 && b.oos.netR > 0) ? 4.5 : 0;
      const lowSamplePen = b.trades < 10 ? 15 : 0;
      return { agentId: a.id, strategy: a.strategy, title: a.title, icon: a.icon, supremeScore: round(baseScore + oosBonus - lowSamplePen, 2), best: b };
    }).sort((x, y) => y.supremeScore - x.supremeScore);

    if (!scored.length) return null;
    const win = scored[0], runner = scored[1] || null, b = win.best, cfg = b.config;
    const recRisk = recommendRiskMode(b);
    const recLots = root.SV5M3BotSim.suggestLots(recRisk, cfg.slPips, 10000, cfg.fixedLots);
    const margin = runner ? round(win.supremeScore - runner.supremeScore, 1) : 0;
    const oosTxt = (b.oos && b.oos.trades >= 4) ? `OOS(${b.oos.trades}t): PF ${b.oos.pf}, ${b.oos.netR >= 0 ? '+' : ''}${b.oos.netR}R` : 'Muestra consolidada';
    const verdict = `${win.icon} ${win.title} gana en ${src.market.symbol} ${src.market.tf} `
      + `(Score ${win.supremeScore}${runner ? `, +${margin} sobre ${runner.title.split('·')[1].trim()}` : ''}). `
      + `Exp ${b.avgR >= 0 ? '+' : ''}${b.avgR}R · PF ${b.profitFactor} · WR ${b.winRate}% · RR 1:${cfg.rr} · `
      + `Neto ${b.netProfitPct >= 0 ? '+' : ''}${b.netProfitPct}% · MaxDD ${b.maxDDPct}% · ${oosTxt}.`;

    return {
      winnerId: win.agentId, winnerStrategy: win.strategy, winnerTitle: win.title, winnerIcon: win.icon,
      supremeScore: win.supremeScore, recommendedRiskMode: recRisk, recommendedLots: recLots, margin, verdict,
      ranking: scored.map(s => ({
        agentId: s.agentId, strategy: s.strategy, title: s.title, supremeScore: s.supremeScore,
        netProfitPct: s.best.netProfitPct, profitFactor: s.best.profitFactor, winRate: s.best.winRate, maxDDPct: s.best.maxDDPct, rr: s.best.config.rr
      }))
    };
  }

  function buildPersistableWinner(session) {
    if (!session || !session.supreme) return null;
    const chosenId = session.selectedAgentId || session.supreme.winnerId;
    const ag = session.agents.find(a => a.id === chosenId) || session.agents.find(a => a.id === session.supreme.winnerId);
    if (!ag || !ag.best) return null;
    return {
      version: VERSION, savedAt: Date.now(),
      sourceType: session.source.sourceType, originLabel: session.source.originLabel, mode: session.source.mode,
      market: session.source.market, spec: session.source.spec, sourceCode: session.source.code,
      paramsSummary: session.source.paramsSummary, generation: session.generation, totalEvaluated: session.totalEvaluated,
      selectedAgentId: ag.id, supreme: session.supreme,
      chosen: {
        agentId: ag.id, strategy: ag.strategy, title: ag.title, icon: ag.icon, best: ag.best,
        description: root.SV5M3BotSim.describeConfig(ag.best.config)
      }
    };
  }

  function createSession(opts) {
    const o = opts || {};
    if (_activeSession && _activeSession.running) _activeSession.stop(false);
    const src = resolveSource(o);
    if (!src.ok) return { ok: false, error: src.error };

    const sim = root.SV5M3BotSim;
    const agents = AGENT_DEFS.map(d => Object.assign({}, d, { evaluated: 0, improvements: 0, best: null, last: null, status: 'ready' }));
    const schedule = typeof requestAnimationFrame === 'function' ? (fn => setTimeout(() => requestAnimationFrame(fn), 16)) : (fn => setTimeout(fn, 1));

    const session = {
      ok: true, id: 'sv5_l62_' + Date.now(), source: src, agents, supreme: null, selectedAgentId: null,
      generation: 0, totalEvaluated: 0, staleGens: 0,
      autoStopStaleGens: o.autoStopStaleGens != null ? Number(o.autoStopStaleGens) : 40,
      running: false, paused: false, stopped: false, converged: false, _timer: null,

      setAutoStop(val) { session.autoStopStaleGens = Math.max(0, Number(val) || 0); },
      getWinnerPackage() { return buildPersistableWinner(session); },

      selectAgent(agentId) {
        if (!agents.some(a => a.id === agentId)) return false;
        session.selectedAgentId = agentId;
        const pkg = buildPersistableWinner(session);
        if (pkg) saveStoredWinner(pkg);
        emit('selection_changed', { session, agentId, winnerPackage: pkg });
        return true;
      },

      stepGeneration() {
        session.generation++;
        let anyImproved = false;
        const supAg = session.supreme ? agents.find(a => a.id === session.supreme.winnerId) : null;
        const globalBestCfg = supAg && supAg.best ? supAg.best.config : null;

        for (let idx = 0; idx < agents.length; idx++) {
          const ag = agents[idx]; ag.status = 'running';
          const cands = [];
          if (session.generation <= 6) {
            cands.push(randomConfigFor(ag.strategy, src.spec, (session.generation - 1) * 2));
            cands.push(randomConfigFor(ag.strategy, src.spec, (session.generation - 1) * 2 + 1));
          } else if (ag.best) {
            cands.push(mutateConfig(ag.best.config, src.spec, session.staleGens > 10 ? 0.14 : 0.24));
            if (Math.random() < 0.35 && globalBestCfg) {
              cands.push(mutateConfig(Object.assign(randomConfigFor(ag.strategy, src.spec, null), { slPips: globalBestCfg.slPips, rr: globalBestCfg.rr }), src.spec, 0.18));
            } else {
              cands.push(Math.random() < 0.55 ? mutateConfig(ag.best.config, src.spec, 0.45) : randomConfigFor(ag.strategy, src.spec, null));
            }
          } else { cands.push(randomConfigFor(ag.strategy, src.spec, null)); }

          for (let k = 0; k < cands.length; k++) {
            const res = sim.simulate(src.bars, src.sigMap, cands[k], src.spec);
            ag.evaluated++; session.totalEvaluated++; ag.last = res;
            if (!ag.best || res.score > ag.best.score) {
              ag.best = res; ag.improvements++; anyImproved = true;
              emit('agent_improved', { session, agent: ag, result: res });
            }
          }
        }
        if (anyImproved) session.staleGens = 0; else session.staleGens++;
        session.supreme = evaluateSupreme(agents, src);
        emit('tick', { session, anyImproved });

        if (session.autoStopStaleGens > 0 && session.generation >= 8 && session.staleGens >= session.autoStopStaleGens) {
          session.converged = true; session.stop(true); return false;
        }
        return true;
      },

      _kick() {
        const loop = () => {
          if (!session.running || session.paused) return;
          if (session.stepGeneration() && session.running && !session.paused) session._timer = schedule(loop);
        };
        session._timer = schedule(loop);
      },

      start() {
        if (session.running && !session.paused) return;
        session.running = true; session.paused = false; session.stopped = false; session.converged = false;
        if (session.staleGens >= session.autoStopStaleGens && session.autoStopStaleGens > 0) session.staleGens = 0;
        emit('session_start', { session });
        session._kick();
      },

      pause() {
        if (!session.running || session.paused) return;
        session.paused = true;
        if (session._timer) clearTimeout(session._timer);
        agents.forEach(a => { a.status = 'paused'; });
        emit('paused', { session });
      },

      resume() {
        if (!session.running || !session.paused) return;
        session.paused = false;
        emit('resumed', { session });
        session._kick();
      },

      stop(isConverged) {
        session.running = false; session.paused = false; session.stopped = true;
        if (session._timer) clearTimeout(session._timer);
        agents.forEach(a => { a.status = isConverged ? 'converged' : 'stopped'; });
        session.supreme = evaluateSupreme(agents, src);
        const pkg = buildPersistableWinner(session);
        if (pkg) saveStoredWinner(pkg);
        emit(isConverged ? 'converged' : 'stopped', { session, winnerPackage: pkg });
      }
    };

    _activeSession = session;
    return session;
  }

  root.SV5M3BotCreatorCore = {
    __loaded: true, version: VERSION, STORAGE_KEY, AGENT_DEFS,
    on, off, resolveSource, createSession,
    getActiveSession: () => _activeSession,
    getLastWinner: loadStoredWinner,
    clearLastWinner,
    selectVariant: id => (_activeSession ? _activeSession.selectAgent(id) : false)
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-core.js