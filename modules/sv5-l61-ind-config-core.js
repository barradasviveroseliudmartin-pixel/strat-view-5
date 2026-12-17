/* ============================================================================
 * STRATVIEW-5 — FASE L6 · BLOQUE L6-1C: ENJAMBRE MATRIX & AGENTE LÍDER
 * Archivo: modules/sv5-l61-ind-config-core.js  |  Versión: vL6-1.2
 * Requiere: sv5-l61-ind-config-params.js + sv5-l61-ind-config-sandbox.js
 * Novedades vL6-1.2:
 *  - Protección del Slot Ganador (Elitismo visual: ventana líder nunca se borra)
 *  - Auto-Parada Inteligente por Convergencia (20g / 40g / 80g / Infinito 0)
 *  - Evento swarm_converged para entrega y aplicación automática del ganador
 * ============================================================================ */
(function (global) {
  'use strict';
  if (global.SV5M3IndConfigCore && global.SV5M3IndConfigCore.__loaded) return;

  const VERSION = 'vL6-1.2';
  const STORAGE_WINNER_KEY = 'sv5_l61_ind_winner_v1';

  // 1. Event Bus
  const _ls = new Map();
  const on = (ev, fn) => { if (typeof fn !== 'function') return () => {}; if (!_ls.has(ev)) _ls.set(ev, new Set()); _ls.get(ev).add(fn); return () => off(ev, fn); };
  const off = (ev, fn) => { const s = _ls.get(ev); if (s) s.delete(fn); };
  const emit = (ev, d) => { const s = _ls.get(ev); if (s) s.forEach((fn) => { try { fn(d); } catch (e) { console.warn('[SV5 L6-1 Core]', e); } }); };

  const getP = () => global.SV5M3IndConfigParams;
  const getSB = () => global.SV5M3IndConfigSandbox;

  // 2. Scoring de Patrones Repetitivos en el Tiempo (4 bloques + OOS, 0-Lookahead)
  function scoreSignals(signals, bars, atrArr, opts) {
    const n = bars.length, rr = (opts && opts.rrTarget) || 1.6, slM = (opts && opts.slAtrMult) || 1.5;
    const maxHold = (opts && opts.maxHold) || 36, spreadR = (opts && opts.spreadCostR) || 0.04;
    if (!signals || signals.length < 4) {
      return { score: -999, trades: signals ? signals.length : 0, wins: 0, losses: 0, winRate: 0, profitFactor: 0, netR: 0, maxDDR: 0, repeatabilityPct: 0, oosR: 0, edgeRatio: 0, equityPoints: [0, 0] };
    }
    const blkLen = Math.max(1, Math.floor(n / 4));
    const blks = [{ t: 0, r: 0 }, { t: 0, r: 0 }, { t: 0, r: 0 }, { t: 0, r: 0 }];
    let eq = 0, peak = 0, maxDD = 0, gw = 0, gl = 0, wins = 0, losses = 0, mfe = 0, mae = 0, nextIdx = 0;
    const curve = [0];

    for (let s = 0; s < signals.length; s++) {
      const sig = signals[s], eIdx = sig.index + 1;
      if (eIdx < nextIdx || eIdx >= n - 1) continue;
      const entry = bars[eIdx].open;
      const atrV = Number.isFinite(atrArr[sig.index]) && atrArr[sig.index] > 0 ? atrArr[sig.index] : Math.max(bars[sig.index].high - bars[sig.index].low, entry * 0.001);
      const risk = atrV * slM;
      if (risk <= 0) continue;
      const sl = sig.dir === 1 ? entry - risk : entry + risk;
      const tp = sig.dir === 1 ? entry + risk * rr : entry - risk * rr;
      let xIdx = Math.min(n - 1, eIdx + maxHold), resR = 0, bF = 0, wA = 0, closed = false;
      for (let j = eIdx; j <= xIdx; j++) {
        const b = bars[j];
        if (sig.dir === 1) {
          bF = Math.max(bF, (b.high - entry) / risk); wA = Math.max(wA, (entry - b.low) / risk);
          if (b.low <= sl) { resR = -1; xIdx = j; closed = true; break; }
          if (b.high >= tp) { resR = rr; xIdx = j; closed = true; break; }
        } else {
          bF = Math.max(bF, (entry - b.low) / risk); wA = Math.max(wA, (b.high - entry) / risk);
          if (b.high >= sl) { resR = -1; xIdx = j; closed = true; break; }
          if (b.low <= tp) { resR = rr; xIdx = j; closed = true; break; }
        }
      }
      if (!closed) resR = sig.dir === 1 ? (bars[xIdx].close - entry) / risk : (entry - bars[xIdx].close) / risk;
      resR -= spreadR; nextIdx = xIdx + 1;
      mfe += bF; mae += Math.max(0.05, wA);
      eq += resR; if (eq > peak) peak = eq; maxDD = Math.max(maxDD, peak - eq);
      curve.push(+eq.toFixed(2));
      if (resR > 0) { wins++; gw += resR; } else { losses++; gl += Math.abs(resR); }
      const bi = Math.min(3, Math.floor(eIdx / blkLen));
      blks[bi].t++; blks[bi].r += resR;
    }

    const trades = wins + losses;
    if (trades < 4) return { score: -900 + trades * 10, trades, wins, losses, winRate: 0, profitFactor: 0, netR: +eq.toFixed(2), maxDDR: +maxDD.toFixed(2), repeatabilityPct: 0, oosR: 0, edgeRatio: 0, equityPoints: [0, +eq.toFixed(2)] };
    const winRate = (wins / trades) * 100;
    const pf = gl > 0 ? Math.min(9.99, gw / gl) : (gw > 0 ? 9.99 : 0);
    const edge = mae > 0 ? mfe / mae : 1;
    let actB = 0, posB = 0;
    for (let i = 0; i < 4; i++) if (blks[i].t >= 2) { actB++; if (blks[i].r > 0) posB++; }
    const repPct = Math.round(Math.max(0, Math.min(100, (posB / 4) * 65 + (actB / 4) * 20 + Math.min(15, (Math.min(edge, 2.2) / 2.2) * 15))));
    const oosR = blks[3].r;
    const sf = trades < 10 ? trades / 10 : (trades > 450 ? Math.max(0.65, 450 / trades) : 1);
    const score = ((repPct * 0.45) + (Math.min(pf, 4.0) * 14) + Math.max(-15, Math.min(40, eq * 1.1)) + Math.max(-8, Math.min(15, oosR * 1.6)) - (maxDD * 2.2) + (eq / trades) * 18) * sf;
    const pts = curve.length <= 24 ? curve.slice() : Array.from({ length: 24 }, (_, k) => curve[Math.min(curve.length - 1, Math.round((k * (curve.length - 1)) / 23))]);
    return { score: +score.toFixed(2), trades, wins, losses, winRate: +winRate.toFixed(1), profitFactor: +pf.toFixed(2), netR: +eq.toFixed(2), maxDDR: +maxDD.toFixed(2), repeatabilityPct: repPct, oosR: +oosR.toFixed(2), edgeRatio: +edge.toFixed(2), equityPoints: pts };
  }

  // 3. Generador evolutivo del Agente Líder
  function quantize(p, raw) {
    if (p.type === 'bool') return Boolean(raw >= 0.5 || raw === true);
    const st = p.type === 'int' ? Math.max(1, Math.round(p.step || 1)) : (p.step || 0.1);
    let v = p.min + Math.round((Math.max(p.min, Math.min(p.max, +raw)) - p.min) / st) * st;
    v = Math.max(p.min, Math.min(p.max, v));
    return p.type === 'int' ? Math.round(v) : +v.toFixed(p.decimals || 2);
  }
  const baseValues = (ps) => Object.fromEntries(ps.map((p) => [p.id, p.defaultVal]));
  const randValues = (ps) => Object.fromEntries(ps.map((p) => [p.id, p.type === 'bool' ? Math.random() >= 0.5 : quantize(p, p.min + Math.random() * (p.max - p.min))]));
  function mutateValues(ps, par, inten) {
    const out = {}, prob = ps.length > 12 ? Math.max(0.25, 6 / ps.length) : 0.75; let changed = false;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], cur = par[p.id];
      if (Math.random() > prob && i < ps.length - 1) { out[p.id] = cur; continue; }
      changed = true;
      out[p.id] = p.type === 'bool' ? (Math.random() < inten ? !cur : cur) : quantize(p, +cur + (Math.random() * 2 - 1) * (p.max - p.min) * inten);
    }
    if (!changed && ps.length) { const p = ps[Math.floor(Math.random() * ps.length)]; out[p.id] = p.type === 'bool' ? !par[p.id] : quantize(p, p.min + Math.random() * (p.max - p.min)); }
    return out;
  }
  function crossValues(ps, a, b) {
    const out = {};
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], r = Math.random();
      out[p.id] = p.type === 'bool' ? (r < 0.5 ? a[p.id] : b[p.id]) : (r < 0.42 ? a[p.id] : (r < 0.84 ? b[p.id] : quantize(p, (+a[p.id] + +b[p.id]) * 0.5)));
    }
    return out;
  }
  const valSig = (ps, vm) => ps.map((p) => String(vm[p.id])).join('|');

  // 4. Sesión del Enjambre Matrix (Auto-Parada por Convergencia o Infinito)
  let _activeSession = null, _lastWinner = null;
  function loadSavedWinner() {
    try { if (typeof localStorage !== 'undefined') { const r = localStorage.getItem(STORAGE_WINNER_KEY); if (r) _lastWinner = JSON.parse(r); } } catch (_) {}
    return _lastWinner;
  }
  function saveWinner(w) {
    _lastWinner = w;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_WINNER_KEY, JSON.stringify({
          savedAt: Date.now(), agentId: w.agentId, generation: w.generation, role: w.role,
          symbol: w.symbol, tf: w.tf, mode: w.mode,
          score: w.metrics.score, repeatabilityPct: w.metrics.repeatabilityPct, winRate: w.metrics.winRate,
          profitFactor: w.metrics.profitFactor, netR: w.metrics.netR, maxDDR: w.metrics.maxDDR, trades: w.metrics.trades,
          values: w.values, paramsSummary: w.paramsSummary, optimizedCode: w.optimizedCode
        }));
      }
    } catch (_) {}
  }

  function createSwarmSession(opts) {
    const P = getP(), SB = getSB();
    if (!P || !SB) throw new Error('Falta cargar params/sandbox de L6-1');
    if (_activeSession && _activeSession.running) _activeSession.stop();

    const rawCode = String((opts && opts.code) || '');
    const candles = (opts && Array.isArray(opts.candles) && opts.candles.length) ? P.normalizeBars(opts.candles) : P.getBacktestCandles();
    const initCount = Math.max(4, Math.min(200, Math.round(+(opts && opts.agentCount) || 20)));
    const rawAuto = (opts && opts.autoStopStaleGens !== undefined) ? +opts.autoStopStaleGens : 40;
    const initAutoStop = Number.isFinite(rawAuto) ? Math.max(0, Math.min(500, Math.round(rawAuto))) : 40;
    const stepDelay = (opts && Number.isFinite(+opts.stepDelayMs)) ? Math.max(0, +opts.stepDelayMs) : 8;
    const mode = P.detectCodeMode(rawCode), params = P.extractUniversalParams(rawCode), market = P.getActiveMarketInfo(candles);
    const tech = candles.length ? SB.makeTechLib(candles) : null, atrArr = tech ? tech.atr(14) : [];

    const s = {
      id: 'sw_' + Date.now(), rawCode, mode, params, candles, market, agentCount: initCount,
      autoStopStaleGens: initAutoStop, staleGens: 0, lastImproveGen: 0, completedByConvergence: false,
      generation: 0, totalEvaluated: 0, running: false, paused: false, stopped: false,
      seenSigs: new Set(), agents: [], elite: [], baseline: null, leaderBest: null, _timer: null, _cursor: 0,

      setAutoStop(n) {
        s.autoStopStaleGens = Number.isFinite(+n) ? Math.max(0, Math.min(500, Math.round(+n))) : 40;
        return s.autoStopStaleGens;
      },

      _pinLeaderSlot() {
        const ldr = s.leaderBest;
        const winIdx = (ldr && ldr.metrics && ldr.metrics.score > -900) ? (ldr.agentId - 1) : -1;
        for (let i = 0; i < s.agents.length; i++) {
          if (s.agents[i]) s.agents[i].isPinnedLeader = (i === winIdx);
        }
        if (winIdx >= 0 && winIdx < s.agents.length) {
          s.agents[winIdx] = Object.assign(s.agents[winIdx] || { agentId: winIdx + 1 }, {
            agentId: winIdx + 1, status: 'done', role: ldr.role || 'LÍDER',
            generation: ldr.generation, values: Object.assign({}, ldr.values),
            metrics: ldr.metrics, error: null, isPinnedLeader: true
          });
        }
        return winIdx;
      },

      setAgentCount(n) {
        const c = Math.max(4, Math.min(200, Math.round(+n || 20)));
        s.agentCount = c;
        while (s.agents.length < c) { const i = s.agents.length; s.agents.push({ agentId: i + 1, status: 'idle', role: i === 0 ? 'BASE' : 'EXPLORE', generation: s.generation, values: null, metrics: null, error: null, isPinnedLeader: false }); }
        if (s.agents.length > c) { s.agents.length = c; if (s.leaderBest && s.leaderBest.agentId > c) s.leaderBest.agentId = c; }
        s._pinLeaderSlot();
        emit('swarm_resized', { agentCount: c, agents: s.agents });
        return c;
      },

      _assignGeneration() {
        s.generation++; s._cursor = 0;
        const c = s.agentCount, el = s.elite;
        const winIdx = s._pinLeaderSlot();
        for (let i = 0; i < c; i++) {
          if (i === winIdx) continue; // Proteger ventana ganadora con su curva y marco amarillo
          let vals = null, role = 'EXPLORE';
          if (s.generation === 1 && i === 0) { vals = baseValues(params); role = 'BASE'; }
          else {
            for (let att = 0; att < 18; att++) {
              if (s.generation === 1 || !el.length) {
                vals = {};
                for (let pi = 0; pi < params.length; pi++) {
                  const p = params[pi];
                  vals[p.id] = p.type === 'bool' ? (((i + pi) % 2 === 0) ? Math.random() < 0.7 : Math.random() >= 0.7) : quantize(p, p.min + Math.min(0.999, Math.max(0, (((i + pi * 7) % c) + Math.random()) / c)) * (p.max - p.min));
                }
                role = 'LHS';
              } else {
                const r = i / c;
                if (r < 0.42) { vals = mutateValues(params, el[i % Math.min(el.length, 4)].values, Math.max(0.08, 0.35 / Math.sqrt(s.generation))); role = 'MUTATE'; }
                else if (r < 0.76 && el.length >= 2) { vals = mutateValues(params, crossValues(params, el[i % Math.min(el.length, 5)].values, el[(i + 1 + Math.floor(Math.random() * Math.min(el.length, 5))) % el.length].values), 0.12); role = 'CROSS'; }
                else { vals = randValues(params); role = 'EXPLORE'; }
              }
              const sig = valSig(params, vals);
              if (!s.seenSigs.has(sig)) { s.seenSigs.add(sig); break; }
            }
          }
          if (!s.agents[i]) s.agents[i] = { agentId: i + 1 };
          Object.assign(s.agents[i], { status: 'queued', role, generation: s.generation, values: vals, error: null, isPinnedLeader: false });
        }
        emit('generation_started', { generation: s.generation, agentCount: c, agents: s.agents, staleGens: s.staleGens, autoStopStaleGens: s.autoStopStaleGens });
      },

      _stepOne() {
        if (!s.running || s.paused || s.stopped) return;
        while (s._cursor < s.agentCount && s.agents[s._cursor] && s.agents[s._cursor].isPinnedLeader) s._cursor++;

        if (s._cursor >= s.agentCount) {
          const hasValidLeader = Boolean(s.leaderBest && s.leaderBest.metrics && s.leaderBest.metrics.score > -900);
          if (hasValidLeader && s.generation > s.lastImproveGen) s.staleGens++;
          emit('generation_complete', {
            generation: s.generation, totalEvaluated: s.totalEvaluated,
            staleGens: s.staleGens, autoStopStaleGens: s.autoStopStaleGens,
            leaderBest: s.leaderBest, baseline: s.baseline
          });
          if (s.autoStopStaleGens > 0 && hasValidLeader && s.staleGens >= s.autoStopStaleGens) {
            s.running = false; s.paused = false; s.stopped = true; s.completedByConvergence = true;
            if (s._timer) { clearTimeout(s._timer); s._timer = null; }
            s._pinLeaderSlot();
            saveWinner(s.leaderBest);
            emit('swarm_converged', {
              generation: s.generation, totalEvaluated: s.totalEvaluated,
              staleGens: s.staleGens, autoStopStaleGens: s.autoStopStaleGens,
              leaderBest: s.leaderBest, baseline: s.baseline
            });
            return;
          }
          s._assignGeneration();
          while (s._cursor < s.agentCount && s.agents[s._cursor] && s.agents[s._cursor].isPinnedLeader) s._cursor++;
          if (s._cursor >= s.agentCount) return;
        }

        const idx = s._cursor++, ag = s.agents[idx];
        if (!ag) return;
        ag.status = 'running';
        emit('agent_running', { agentId: ag.agentId, index: idx, generation: s.generation });

        const candCode = P.applyParamsToCode(rawCode, params, ag.values);
        const res = SB.runSandboxCode(candCode, candles, tech, mode);
        let metrics;
        if (!res.ok) { ag.status = 'error'; ag.error = res.error; metrics = { score: -999, trades: 0, wins: 0, losses: 0, winRate: 0, profitFactor: 0, netR: 0, maxDDR: 0, repeatabilityPct: 0, oosR: 0, edgeRatio: 0, equityPoints: [0, 0] }; }
        else { metrics = scoreSignals(res.signals, candles, atrArr, {}); ag.status = 'done'; ag.signalSource = res.source; }
        ag.metrics = metrics; s.totalEvaluated++;

        const snap = {
          agentId: ag.agentId, generation: s.generation, role: ag.role, symbol: market.symbol, tf: market.tf, mode,
          values: Object.assign({}, ag.values),
          paramsSummary: params.map((p) => ({ id: p.id, name: p.name, label: p.label, group: p.group, defaultVal: p.defaultVal, value: ag.values[p.id] })),
          metrics, optimizedCode: candCode
        };
        if (s.generation === 1 && idx === 0) s.baseline = snap;
        if (metrics.score > -900) { s.elite.push(snap); s.elite.sort((a, b) => b.metrics.score - a.metrics.score); if (s.elite.length > 16) s.elite.length = 16; }
        let isNewLeader = false;
        if (!s.leaderBest || metrics.score > s.leaderBest.metrics.score) {
          s.leaderBest = snap; isNewLeader = true;
          if (metrics.score > -900) { s.staleGens = 0; s.lastImproveGen = s.generation; s._pinLeaderSlot(); }
          saveWinner(snap);
        }
        emit('agent_done', {
          agentId: ag.agentId, index: idx, agent: ag, isNewLeader,
          leaderBest: s.leaderBest, baseline: s.baseline,
          totalEvaluated: s.totalEvaluated, generation: s.generation,
          staleGens: s.staleGens, autoStopStaleGens: s.autoStopStaleGens
        });
        if (s.running && !s.paused && !s.stopped) s._timer = setTimeout(() => s._stepOne(), stepDelay);
      },

      start() {
        if (candles.length < 40) { const e = 'Carga al menos 40 velas en el gráfico de Backtest primero.'; emit('swarm_error', { message: e }); return { ok: false, error: e }; }
        if (!params.length) { const e = 'No se detectaron parámetros configurables en el código actual.'; emit('swarm_error', { message: e }); return { ok: false, error: e }; }
        s.running = true; s.paused = false; s.stopped = false; s.staleGens = 0; s.lastImproveGen = 0; s.completedByConvergence = false;
        s.setAgentCount(s.agentCount); s._assignGeneration();
        emit('swarm_started', { mode, market, paramsCount: params.length, agentCount: s.agentCount, autoStopStaleGens: s.autoStopStaleGens });
        s._timer = setTimeout(() => s._stepOne(), stepDelay);
        return { ok: true, paramsCount: params.length, barsCount: candles.length, autoStopStaleGens: s.autoStopStaleGens };
      },
      pause() { s.paused = true; if (s._timer) { clearTimeout(s._timer); s._timer = null; } emit('swarm_paused', { generation: s.generation, totalEvaluated: s.totalEvaluated, staleGens: s.staleGens }); },
      resume() { if (!s.running || s.stopped || !s.paused) return; s.paused = false; emit('swarm_resumed', { generation: s.generation }); s._timer = setTimeout(() => s._stepOne(), stepDelay); },
      stop() {
        s.running = false; s.paused = false; s.stopped = true;
        if (s._timer) { clearTimeout(s._timer); s._timer = null; }
        s._pinLeaderSlot();
        emit('swarm_stopped', { generation: s.generation, totalEvaluated: s.totalEvaluated, staleGens: s.staleGens, leaderBest: s.leaderBest });
      }
    };
    s.setAgentCount(initCount);
    _activeSession = s;
    return s;
  }

  loadSavedWinner();

  global.SV5M3IndConfigCore = {
    __loaded: true, version: VERSION, on, off,
    getBacktestCandles: () => getP() ? getP().getBacktestCandles() : [],
    getActiveMarketInfo: (c) => getP() ? getP().getActiveMarketInfo(c) : { symbol: 'ASSET', tf: '15m', pipSize: 0.0001, digits: 5, barsCount: 0 },
    detectCodeMode: (code) => getP() ? getP().detectCodeMode(code) : 'stratscript',
    extractUniversalParams: (code) => getP() ? getP().extractUniversalParams(code) : [],
    applyParamsToCode: (c, p, v) => getP() ? getP().applyParamsToCode(c, p, v) : c,
    scoreSignals, createSwarmSession,
    getActiveSession: () => _activeSession,
    getLastWinner: () => _lastWinner || loadSavedWinner()
  };

  console.log(`[SV5 L6-1C Core] Enjambre Matrix + Agente Líder cargado (${VERSION} · Auto-Convergencia + Marco Ganador).`);
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l61-ind-config-core.js