// ============================================================================
// StratView-5 — L6-2 Módulo 2/4: Orquestador 6 Agentes + Supremo M4 1:1 (vL6-2.2)
// Archivo: modules/sv5-l62-bot-core.js
// Expone: window.SV5M3BotCreatorCore
// Usa las mismas velas completas de Módulo 3/4 (originalFullCandles /
// rawMT5Candles), precomputa TypedArrays+EMA200 una sola vez y coordina 6
// agentes especialistas en paralelo + Agente Supremo con paridad 1:1 M4.
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.2';
  const STORAGE_KEY = 'sv5_l62_bot_winner_v1';

  const AGENT_DEFS = [
    { id: 'A1', strategy: 'UNIFIED',   icon: '🎯', title: 'Agente 1 · Unificado',     short: 'SL/TP RR Libre + Lote [M4 1:1]', desc: 'Armoniza SL, TP RR libre, Trail M3 y lotaje en paridad 1:1 M4.' },
    { id: 'A2', strategy: 'STATIC',    icon: '🧱', title: 'Agente 2 · SL Estático',   short: 'Todo o Nada Puro [M4 1:1]',      desc: 'SL y TP fijos puros sin Trail en paridad exacta 1:1 con M4.' },
    { id: 'A3', strategy: 'STEPPED',   icon: '🪜', title: 'Agente 3 · SL Escalonado', short: 'Mitad SL → BE+Comis. [Sim+]',    desc: 'Recorta SL a la mitad al avanzar +X% y luego pasa a BE+2p.' },
    { id: 'A4', strategy: 'BREAKEVEN', icon: '🛡️', title: 'Agente 4 · Solo BE',       short: 'BE+Comisión → TP [Sim+]',        desc: 'Protege entrada +2 pips para comisiones y deja correr a TP.' },
    { id: 'A5', strategy: 'TRAILING',  icon: '📈', title: 'Agente 5 · Trailing M4',   short: 'Trail BE+2p Nativo [M4 1:1]',    desc: 'Trailing Stop nativo BE+2p en paridad exacta 1:1 con Módulo 4.' },
    { id: 'A6', strategy: 'PARTIALS',  icon: '✂️', title: 'Agente 6 · Parciales',     short: 'Cierres Parciales+Resto [Sim+]', desc: 'Reglas exactas de 1–2 parciales y gestión del resto hasta TP.' }
  ];

  const RR_LADDERS = [1.1, 1.25, 1.5, 1.8, 2.2, 2.8, 3.6, 4.8, 6.5, 9.0, 12.0, 16.0];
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

  function getExactM4Bars() {
    try {
      const all = (typeof allCandles !== 'undefined' && Array.isArray(allCandles)) ? allCandles : [];
      if (typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles) && originalFullCandles.length > all.length) return originalFullCandles;
      if (typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles) && rawMT5Candles.length > all.length) return rawMT5Candles;
      if (all.length) return all;
    } catch (e) {}
    const paramsMod = root.SV5M3IndConfigParams;
    return (paramsMod && paramsMod.getBacktestCandles) ? paramsMod.getBacktestCandles() : [];
  }

  function resolveSource(opts) {
    const o = opts || {};
    const pref = o.sourceMode || 'auto';
    const paramsMod = root.SV5M3IndConfigParams, coreL61 = root.SV5M3IndConfigCore;
    const sandbox = root.SV5M3IndConfigSandbox, sim = root.SV5M3BotSim;
    if (!sim) return { ok: false, error: 'SV5M3BotSim no está cargado.' };

    const bars = (Array.isArray(o.bars) && o.bars.length) ? o.bars : getExactM4Bars();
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
    const fastData = sim.prepareFastData(bars, normSigs);
    return {
      ok: true, sourceType, originLabel, mode, code, paramsSummary, indScore, compileMs,
      market: { symbol: market.symbol || spec.symbol, tf: market.tf || 'M15', barCount: bars.length },
      spec, bars, signals: normSigs, sigMap: fastData.sigMap, fastData
    };
  }

  function randomConfigFor(strategy, spec, seedIdx) {
    const atr = Math.max(5, spec.medianAtrPips || 15);
    const minSl = Math.max(6, spec.spreadPips * 3.2), maxSl = Math.max(150, atr * 22);
    let slPips, rr;
    if (seedIdx != null && seedIdx < RR_LADDERS.length) {
      const atrMults = [1.5, 2.5, 4.0, 6.0, 9.0, 14.0];
      slPips = round(clamp(atr * atrMults[seedIdx % atrMults.length], minSl, maxSl), 1);
      rr = RR_LADDERS[seedIdx];
    } else {
      slPips = round(clamp(atr * Math.exp(randRange(Math.log(1.0), Math.log(18.0))), minSl, maxSl), 1);
      rr = round(Math.exp(randRange(Math.log(1.05), Math.log(16.0))), 2);
    }
    const subMode = strategy === 'UNIFIED' ? pick(['static', 'static', 'trailing']) : 'static';
    const trailStartR = round(randRange(0.5, Math.min(3.0, rr * 0.85)), 2);
    const trailPips = (strategy === 'TRAILING' || (strategy === 'UNIFIED' && subMode === 'trailing'))
      ? round(clamp(slPips * trailStartR, Math.max(6, slPips * 0.4), Math.max(15, slPips * rr * 0.92)), 1)
      : 0;
    const cfg = {
      strategy, slPips, rr, subMode, trailPips, trailStartR,
      riskMode: strategy === 'UNIFIED' ? pick(RISK_IDS) : 'pct_1.0',
      fixedLots: round(randRange(0.05, 1.5), 2),
      beOffsetPips: round(randRange(1.5, 2.5), 1),
      step1TriggerR: round(randRange(0.35, Math.min(1.0, rr * 0.45)), 2),
      step1SlRatio: round(randRange(0.3, 0.65), 2),
      beTriggerR: round(randRange(0.6, Math.min(2.2, rr * 0.65)), 2),
      trailStepR: round(trailPips / slPips, 2),
      trailDistR: round(randRange(0.5, 1.8), 2),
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
    const minSl = Math.max(6, spec.spreadPips * 3.2), maxSl = Math.max(200, atr * 26);
    const out = Object.assign({}, cfg);

    if (Math.random() < 0.75) out.slPips = jitter(out.slPips, s, minSl, maxSl, 1);
    if (Math.random() < 0.80) out.rr = jitter(out.rr, s * 1.15, 1.0, 22.0, 2);
    if (Math.random() < 0.45) out.beOffsetPips = jitter(out.beOffsetPips, 0.25, 1.0, 3.0, 1);

    if (out.strategy === 'UNIFIED') {
      if (Math.random() < 0.35) out.riskMode = pick(RISK_IDS);
      if (Math.random() < 0.25) out.subMode = pick(['static', 'trailing']);
    }
    if (out.strategy === 'TRAILING' || (out.strategy === 'UNIFIED' && out.subMode === 'trailing')) {
      const baseTrail = out.trailPips > 0 ? out.trailPips : (out.slPips * 0.9);
      out.trailPips = jitter(baseTrail, s * 1.2, Math.max(6, out.slPips * 0.4), Math.max(15, out.slPips * out.rr * 0.95), 1);
    } else { out.trailPips = 0; }
    if (out.strategy === 'STEPPED') {
      out.step1TriggerR = jitter(out.step1TriggerR, s, 0.25, Math.max(0.6, out.rr * 0.6), 2);
      out.step1SlRatio = jitter(out.step1SlRatio, s, 0.2, 0.75, 2);
      out.beTriggerR = jitter(out.beTriggerR, s, out.step1TriggerR + 0.2, Math.max(out.step1TriggerR + 0.4, out.rr * 0.85), 2);
    }
    if (out.strategy === 'BREAKEVEN') {
      out.beTriggerR = jitter(out.beTriggerR, s, 0.4, Math.max(0.9, out.rr * 0.85), 2);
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

  function evaluateSupreme(agents, src) {
    const sim = root.SV5M3BotSim;
    const scored = agents.filter(a => a.best && a.best.trades > 0).map(a => {
      const b = a.best;
      let baseScore = b.score;
      if (b.config.riskMode !== 'pct_1.0' && sim) {
        const norm = sim.simulate(src.fastData, src.fastData.sigMap, Object.assign({}, b.config, { riskMode: 'pct_1.0' }), src.spec);
        const sizingBonus = (b.maxDDPct <= 14 && b.recoveryFactor >= norm.recoveryFactor) ? 2.5 : 0;
        baseScore = norm.score + sizingBonus;
      }
      const oosBonus = (b.oos && b.oos.trades >= 4 && b.oos.pf >= 1.15 && b.oos.netR > 0) ? 4.5 : 0;
      const nativeM4Bonus = b.isM4Native ? 6.0 : 0;
      const lowSamplePen = b.trades < 12 ? 15 : 0;
      return { agentId: a.id, strategy: a.strategy, title: a.title, icon: a.icon, supremeScore: round(baseScore + oosBonus + nativeM4Bonus - lowSamplePen, 2), best: b };
    }).sort((x, y) => y.supremeScore - x.supremeScore);

    if (!scored.length) return null;
    const win = scored[0], runner = scored[1] || null, b = win.best, cfg = b.config;
    const recRisk = cfg.riskMode || 'pct_1.0';
    const recLots = sim.suggestLots(recRisk, cfg.slPips, 10000, cfg.fixedLots);
    const margin = runner ? round(win.supremeScore - runner.supremeScore, 1) : 0;
    const oosTxt = (b.oos && b.oos.trades >= 4) ? `OOS(${b.oos.trades}t): PF ${b.oos.pf}, ${b.oos.netR >= 0 ? '+' : ''}${b.oos.netR}R` : 'Muestra consolidada';
    const parTag = b.isM4Native ? '✓ Paridad M4 1:1' : '⚙️ Sim Avanzada';
    const verdict = `${win.icon} ${win.title} [${parTag}] gana en ${src.market.symbol} ${src.market.tf} (${src.market.barCount}v) `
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
        const candsPerAg = src.fastData.n > 40000 ? 1 : 2;

        for (let idx = 0; idx < agents.length; idx++) {
          const ag = agents[idx]; ag.status = 'running';
          const cands = [];
          if (session.generation <= 12 && candsPerAg === 1) {
            cands.push(randomConfigFor(ag.strategy, src.spec, session.generation - 1));
          } else if (session.generation <= 6) {
            cands.push(randomConfigFor(ag.strategy, src.spec, (session.generation - 1) * 2));
            cands.push(randomConfigFor(ag.strategy, src.spec, (session.generation - 1) * 2 + 1));
          } else if (ag.best) {
            cands.push(mutateConfig(ag.best.config, src.spec, session.staleGens > 10 ? 0.14 : 0.24));
            if (candsPerAg > 1) {
              if (Math.random() < 0.35 && globalBestCfg) {
                cands.push(mutateConfig(Object.assign(randomConfigFor(ag.strategy, src.spec, null), { slPips: globalBestCfg.slPips, rr: globalBestCfg.rr }), src.spec, 0.18));
              } else {
                cands.push(Math.random() < 0.55 ? mutateConfig(ag.best.config, src.spec, 0.45) : randomConfigFor(ag.strategy, src.spec, null));
              }
            } else if (Math.random() < 0.25 && globalBestCfg) {
              cands[0] = mutateConfig(Object.assign(randomConfigFor(ag.strategy, src.spec, null), { slPips: globalBestCfg.slPips, rr: globalBestCfg.rr }), src.spec, 0.2);
            }
          } else { cands.push(randomConfigFor(ag.strategy, src.spec, null)); }

          for (let k = 0; k < cands.length; k++) {
            const res = sim.simulate(src.fastData, src.fastData.sigMap, cands[k], src.spec);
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

        if (session.autoStopStaleGens > 0 && session.generation >= 12 && session.staleGens >= session.autoStopStaleGens) {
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