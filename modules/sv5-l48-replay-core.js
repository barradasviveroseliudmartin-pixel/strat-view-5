/* ============================================================================
 * STRATVIEW-5 · PASO L4-8 (BLOQUE 1/3): BAR REPLAY CORE (CORTADOR DE GRÁFICO)
 * Archivo: modules/sv5-l48-replay-core.js
 * Motor soberano de Bar Replay 100% aislado a la ventana MT5 Live.
 * - Escudo no destructivo: grabación Live (IndexedDB + Bots Paper Live) sigue
 *   intacta en segundo plano mientras el gráfico muestra el corte Replay.
 * - Sincronización 0-lookahead con Indicadores L3-A (recompileAll + caché
 *   anti-tick Live + throttle adaptativo 60 FPS) y Dibujos L4-1..L4-7.
 * - Corte interactivo, re-corte sin pérdida, avance/retroceso, salto, aleatorio
 *   y modo intrabar OHLC (4 micro-ticks realistas por vela).
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5LiveReplay && window.SV5MT5LiveReplay.__loaded) return;

  const PREFS_KEY = 'sv5_l48_replay_prefs_v1';
  const VALID_SPEEDS = [0.25, 0.5, 1, 2, 3, 5, 10, 20];
  const MIN_CANDLES = 5;

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
  }

  function fastStrHash(str) {
    const s = String(str || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return s.length + ':' + (h >>> 0).toString(36);
  }

  let compileNonce = 0;
  function safeOptsKey(args) {
    if (!args || !args.length) return '';
    try {
      return JSON.stringify(args, (_k, v) => (typeof v === 'function' ? '[fn]' : v));
    } catch (_) {
      return '__nocache_' + (++compileNonce);
    }
  }

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return {
        speed: VALID_SPEEDS.includes(Number(p.speed)) ? Number(p.speed) : 1,
        subBarMode: p.subBarMode === 'ticks' ? 'ticks' : 'bar',
        autoScroll: p.autoScroll !== false,
        barPos: p.barPos && typeof p.barPos.x === 'number' ? p.barPos : null
      };
    } catch (_) {
      return { speed: 1, subBarMode: 'bar', autoScroll: true, barPos: null };
    }
  }
  function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (_) {} }

  function cloneCandle(c) {
    return {
      time: Number(c.time), open: Number(c.open), high: Number(c.high),
      low: Number(c.low), close: Number(c.close),
      volume: Number(c.volume || 0), spread: Number(c.spread || 0)
    };
  }

  function fmtTimeUTC(unixSec) {
    if (!Number.isFinite(unixSec)) return '--';
    const d = new Date(unixSec * 1000);
    const z = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}.${z(d.getUTCMonth() + 1)}.${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`;
  }

  function buildSubBarFrames(c) {
    const { time, open: o, high: h, low: l, close: cl, spread } = c;
    const v = Math.max(0, Math.round(c.volume || 0));
    const bull = cl >= o;
    return [
      { time, open: o, high: o, low: o, close: o, volume: Math.round(v * 0.12), spread },
      bull
        ? { time, open: o, high: o, low: l, close: l, volume: Math.round(v * 0.38), spread }
        : { time, open: o, high: h, low: o, close: h, volume: Math.round(v * 0.38), spread },
      bull
        ? { time, open: o, high: h, low: l, close: h, volume: Math.round(v * 0.76), spread }
        : { time, open: o, high: h, low: l, close: l, volume: Math.round(v * 0.76), spread },
      cloneCandle(c)
    ];
  }

  const prefs = loadPrefs();
  const listeners = new Map();
  const state = {
    mode: 'idle',                 // 'idle' | 'picking' | 'paused' | 'playing'
    active: false,
    symbol: '', tf: '', digits: 5,
    fullCandles: [],
    cutIndex: -1, startCutIndex: -1, prevPickCutIndex: -1,
    speed: prefs.speed,
    subBarMode: prefs.subBarMode, // 'bar' | 'ticks'
    subTickStage: 3,              // 0..3 durante animación OHLC
    formingBar: null,
    autoScroll: prefs.autoScroll,
    newLiveBarsCount: 0,
    lastLiveTime: 0
  };

  const sh = {
    installed: false,
    series: null, hadOwnSetData: false, origSetData: null, hadOwnUpdate: false, origUpdate: null,
    internalWrite: false,
    liveObj: null, origGetCandles: null, sliceCandlesFlag: false,
    indObj: null, origIndToggleVis: null,
    indEngine: null, origIndCompile: null,
    compileCache: new Map(), compileCacheSig: '',
    drawSurf: null, hadOwnDrawRender: false, origDrawRender: null,
    onLiveStatus: null, onLiveBarClosed: null, onLiveBarUpdate: null,
    stageClickEl: null, onStageClick: null,
    savedLegendHtml: null
  };

  let playTimer = null;
  let indTimer = null;
  let lastIndSyncTs = 0;
  let lastIndSyncDurationMs = 0;
  let lastIndSyncedSig = '';
  let indPendingFlush = false;

  function emit(ev, payload) {
    const set = listeners.get(ev);
    if (!set) return;
    set.forEach((fn) => { try { fn(payload); } catch (e) { console.warn('[SV5 L4-8 Core]', e); } });
  }
  function on(ev, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!listeners.has(ev)) listeners.set(ev, new Set());
    listeners.get(ev).add(fn);
    return () => off(ev, fn);
  }
  function off(ev, fn) { const s = listeners.get(ev); if (s) s.delete(fn); }
  function getLive() { return window.SV5MT5Live || null; }

  function getVisibleCandles() {
    if (!state.active || state.cutIndex < 0) {
      const live = getLive();
      return live && typeof live.getCandles === 'function' ? live.getCandles() : [];
    }
    const slice = state.fullCandles.slice(0, state.cutIndex + 1);
    if (state.formingBar && slice.length > 0 && state.subTickStage < 3) slice[slice.length - 1] = state.formingBar;
    return slice;
  }

  function getCurrentCandle() {
    if (!state.active || state.cutIndex < 0 || state.cutIndex >= state.fullCandles.length) return null;
    return (state.formingBar && state.subTickStage < 3) ? state.formingBar : state.fullCandles[state.cutIndex];
  }

  function getCurrentSliceSignature() {
    if (!state.active || state.cutIndex < 0) return '';
    const cur = getCurrentCandle();
    if (!cur) return '';
    return `${state.symbol}|${state.tf}|${state.cutIndex + 1}|${state.subTickStage}|${cur.time}|${cur.open}|${cur.high}|${cur.low}|${cur.close}|${cur.volume || 0}`;
  }

  function isMatchingReplayBars(bars) {
    if (!state.active || state.cutIndex < 0 || !Array.isArray(bars) || bars.length !== state.cutIndex + 1) return false;
    const cur = getCurrentCandle();
    const last = bars[bars.length - 1];
    if (!cur || !last) return false;
    return Number(last.time) === cur.time &&
      Number(last.close) === cur.close &&
      Number(last.high) === cur.high &&
      Number(last.low) === cur.low &&
      Number(last.open) === cur.open &&
      Number(last.volume || 0) === (cur.volume || 0);
  }

  function getMountedIndicatorsList() {
    const ind = sh.indObj || window.SV5MT5LiveIndicators;
    if (!ind || typeof ind.getMounted !== 'function') return [];
    try {
      const list = ind.getMounted();
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function hasVisibleIndicators() {
    const list = getMountedIndicatorsList();
    return list.some((m) => m && m.visible);
  }

  function hasOutOfSyncVisibleIndicator() {
    if (!state.active || state.cutIndex < 0) return false;
    const expectedLen = state.cutIndex + 1;
    const list = getMountedIndicatorsList();
    return list.some((m) => m && m.visible && Number(m.barCount) !== expectedLen);
  }

  function getPublicState() {
    const cur = getCurrentCandle();
    const total = state.fullCandles.length;
    return {
      mode: state.mode, active: state.active,
      symbol: state.symbol, tf: state.tf, digits: state.digits,
      cutIndex: state.cutIndex, startCutIndex: state.startCutIndex,
      totalCandles: total,
      remainingCandles: total > 0 && state.cutIndex >= 0 ? Math.max(0, total - 1 - state.cutIndex) : 0,
      progress: total > 1 && state.cutIndex >= 0 ? state.cutIndex / (total - 1) : 0,
      speed: state.speed, subBarMode: state.subBarMode, subTickStage: state.subTickStage,
      autoScroll: state.autoScroll, newLiveBarsCount: state.newLiveBarsCount,
      currentCandle: cur ? cloneCandle(cur) : null,
      currentTimeText: cur ? fmtTimeUTC(cur.time) : '--'
    };
  }

  function installShields() {
    if (sh.installed) return;
    const live = getLive();
    if (!live) return;

    const series = typeof live.getCandleSeries === 'function' ? live.getCandleSeries() : null;
    if (series) {
      sh.series = series;
      sh.hadOwnSetData = Object.prototype.hasOwnProperty.call(series, 'setData');
      sh.origSetData = series.setData;
      sh.hadOwnUpdate = Object.prototype.hasOwnProperty.call(series, 'update');
      sh.origUpdate = series.update;
      series.setData = function sv5ReplaySetDataGuard() {
        if (sh.internalWrite || !state.active) return sh.origSetData.apply(this, arguments);
      };
      series.update = function sv5ReplayUpdateGuard() {
        if (sh.internalWrite || !state.active) return sh.origUpdate.apply(this, arguments);
      };
    }

    // Bots Paper Live siguen leyendo velas reales en segundo plano (getLiveCandles);
    // Indicadores L3-A (runCompileForEntry) y Dibujos L4-1..L4-7 reciben el corte Replay (0-lookahead).
    if (typeof live.getCandles === 'function') {
      sh.liveObj = live;
      sh.origGetCandles = live.getCandles;
      live.getCandles = function sv5ReplayGetCandlesGuard() {
        if (!state.active) return sh.origGetCandles.apply(this, arguments);
        if (sh.sliceCandlesFlag) return getVisibleCandles();
        try {
          const st = String((new Error()).stack || '');
          if (st.includes('runCompileForEntry')) return getVisibleCandles();
          if (st.includes('getLiveCandles') || st.includes('onLiveBarClosed') || st.includes('onLiveTick')) {
            return sh.origGetCandles.apply(this, arguments);
          }
        } catch (_) {}
        return getVisibleCandles();
      };
    }

    const ind = window.SV5MT5LiveIndicators;
    if (ind) {
      sh.indObj = ind;
      if (typeof ind.toggleVisibility === 'function') {
        sh.origIndToggleVis = ind.toggleVisibility;
        ind.toggleVisibility = function sv5ReplayToggleVisGuard() {
          const res = sh.origIndToggleVis.apply(this, arguments);
          if (state.active && (indPendingFlush || hasOutOfSyncVisibleIndicator())) {
            syncIndicatorsNow({ skipIfAllHidden: false });
          }
          return res;
        };
      }
    }

    // Caché de compilación por frame Replay: evita recompilar en vano por ticks Live en segundo plano
    const indEng = window.SV5IndicatorEngine;
    if (indEng && typeof indEng.compile === 'function') {
      sh.indEngine = indEng;
      sh.origIndCompile = indEng.compile;
      sh.compileCache.clear();
      sh.compileCacheSig = '';
      indEng.compile = function sv5ReplayIndCompileGuard(code, bars) {
        if (!state.active || !isMatchingReplayBars(bars)) {
          return sh.origIndCompile.apply(this, arguments);
        }
        const sig = getCurrentSliceSignature();
        if (sig !== sh.compileCacheSig) {
          sh.compileCache.clear();
          sh.compileCacheSig = sig;
        }
        const extraArgs = arguments.length > 2 ? Array.prototype.slice.call(arguments, 2) : [];
        const key = fastStrHash(code) + '|' + safeOptsKey(extraArgs);
        if (sh.compileCache.has(key)) return sh.compileCache.get(key);
        const compiled = sh.origIndCompile.apply(this, arguments);
        if (sh.compileCache.size > 32) sh.compileCache.clear();
        sh.compileCache.set(key, compiled);
        return compiled;
      };
    }

    const surf = window.SV5MT5LiveDrawings && window.SV5MT5LiveDrawings.getSurface ? window.SV5MT5LiveDrawings.getSurface() : null;
    if (surf && typeof surf.render === 'function') {
      sh.drawSurf = surf;
      sh.hadOwnDrawRender = Object.prototype.hasOwnProperty.call(surf, 'render');
      sh.origDrawRender = surf.render;
      surf.render = function sv5ReplayDrawRenderGuard() {
        if (!state.active) return sh.origDrawRender.apply(this, arguments);
        const prev = sh.sliceCandlesFlag;
        sh.sliceCandlesFlag = true;
        try { return sh.origDrawRender.apply(this, arguments); } finally { sh.sliceCandlesFlag = prev; }
      };
    }

    if (typeof live.on === 'function') {
      sh.onLiveStatus = (st) => {
        if (state.active && st && ((st.symbol && st.symbol !== state.symbol) || (st.tf && st.tf !== state.tf))) {
          exitToLive({ skipRestoreData: true, reason: 'symbol_or_tf_changed' });
        }
      };
      const trackLiveBar = (bar) => {
        if (!state.active || !bar) return;
        const t = Number(bar.time);
        if (Number.isFinite(t) && t > state.lastLiveTime) {
          state.lastLiveTime = t;
          state.newLiveBarsCount += 1;
          emit('live_tick', { newLiveBarsCount: state.newLiveBarsCount, bar });
          emit('state', getPublicState());
        }
      };
      sh.onLiveBarClosed = trackLiveBar;
      sh.onLiveBarUpdate = trackLiveBar;
      live.on('status', sh.onLiveStatus);
      live.on('bar_closed', sh.onLiveBarClosed);
      live.on('bar_update', sh.onLiveBarUpdate);
    }

    // Detecta clics en botones internos de leyenda/modal L3-A (ej. ojo de visibilidad) para sincronizar al instante
    if (typeof document !== 'undefined') {
      const stage = document.getElementById('sv5-mt5live-overlay') || document.getElementById('sv5-live-chart-stage');
      if (stage && typeof stage.addEventListener === 'function') {
        sh.stageClickEl = stage;
        sh.onStageClick = () => {
          if (!state.active) return;
          setTimeout(() => {
            if (state.active && (indPendingFlush || hasOutOfSyncVisibleIndicator())) {
              syncIndicatorsNow({ skipIfAllHidden: false });
            }
          }, 0);
        };
        stage.addEventListener('click', sh.onStageClick, false);
      }
      const leg = document.getElementById('sv5-live-ohlc-legend');
      if (leg && sh.savedLegendHtml === null) sh.savedLegendHtml = leg.innerHTML;
    }

    sh.installed = true;
  }

  function uninstallShields() {
    if (!sh.installed) return;
    if (sh.series) {
      if (sh.hadOwnSetData) sh.series.setData = sh.origSetData; else delete sh.series.setData;
      if (sh.hadOwnUpdate) sh.series.update = sh.origUpdate; else delete sh.series.update;
    }
    if (sh.liveObj && sh.origGetCandles) sh.liveObj.getCandles = sh.origGetCandles;
    if (sh.indObj && sh.origIndToggleVis) sh.indObj.toggleVisibility = sh.origIndToggleVis;
    if (sh.indEngine && sh.origIndCompile) sh.indEngine.compile = sh.origIndCompile;
    sh.compileCache.clear();
    sh.compileCacheSig = '';
    if (sh.drawSurf && sh.origDrawRender) {
      if (sh.hadOwnDrawRender) sh.drawSurf.render = sh.origDrawRender; else delete sh.drawSurf.render;
    }
    if (sh.stageClickEl && sh.onStageClick && typeof sh.stageClickEl.removeEventListener === 'function') {
      sh.stageClickEl.removeEventListener('click', sh.onStageClick, false);
    }
    const live = sh.liveObj || getLive();
    if (live && typeof live.off === 'function') {
      if (sh.onLiveStatus) live.off('status', sh.onLiveStatus);
      if (sh.onLiveBarClosed) live.off('bar_closed', sh.onLiveBarClosed);
      if (sh.onLiveBarUpdate) live.off('bar_update', sh.onLiveBarUpdate);
    }
    Object.assign(sh, {
      installed: false, series: null, origSetData: null, origUpdate: null,
      liveObj: null, origGetCandles: null, sliceCandlesFlag: false,
      indObj: null, origIndToggleVis: null,
      indEngine: null, origIndCompile: null,
      drawSurf: null, origDrawRender: null,
      onLiveStatus: null, onLiveBarClosed: null, onLiveBarUpdate: null,
      stageClickEl: null, onStageClick: null
    });
  }

  function writeSeries(method, arg) {
    const live = getLive();
    const series = sh.series || (live && live.getCandleSeries && live.getCandleSeries());
    if (!series) return;
    sh.internalWrite = true;
    try {
      const fn = (method === 'setData' ? sh.origSetData : sh.origUpdate) || series[method];
      if (typeof fn === 'function') fn.call(series, arg);
    } finally { sh.internalWrite = false; }
  }

  function syncIndicatorsNow(opts) {
    const o = opts || {};
    const ind = sh.indObj || window.SV5MT5LiveIndicators;
    if (!ind) return;
    const mounted = getMountedIndicatorsList();
    if (o.skipIfAllHidden && mounted.length > 0 && !mounted.some((m) => m && m.visible)) {
      indPendingFlush = true;
      return;
    }
    const fn = typeof ind.recompileAll === 'function'
      ? () => ind.recompileAll(false)
      : (typeof ind.redraw === 'function' ? () => ind.redraw() : null);
    if (!fn) return;

    const prev = sh.sliceCandlesFlag;
    sh.sliceCandlesFlag = true;
    const t0 = nowMs();
    const done = () => {
      sh.sliceCandlesFlag = prev;
      lastIndSyncDurationMs = Math.max(0, nowMs() - t0);
      lastIndSyncTs = nowMs();
      lastIndSyncedSig = getCurrentSliceSignature();
      indPendingFlush = false;
    };
    try {
      const res = fn();
      if (res && typeof res.then === 'function') res.then(done, done); else done();
    } catch (e) { done(); console.warn('[SV5 L4-8 Core] ind sync:', e); }
  }

  function getAdaptiveIndThrottleMs() {
    const spd = state.speed;
    if (spd <= 2) return 0;
    if (spd <= 3) return lastIndSyncDurationMs > 90 ? Math.min(260, Math.round(lastIndSyncDurationMs * 2)) : 0;
    if (spd <= 5) return Math.max(120, Math.min(340, Math.round(lastIndSyncDurationMs * 3)));
    if (spd <= 10) return Math.max(180, Math.min(440, Math.round(lastIndSyncDurationMs * 4)));
    return Math.max(240, Math.min(540, Math.round(lastIndSyncDurationMs * 5)));
  }

  function scheduleIndSync(immediate) {
    if (immediate) {
      if (indTimer) { clearTimeout(indTimer); indTimer = null; }
      syncIndicatorsNow({ skipIfAllHidden: false });
      return;
    }
    const mounted = getMountedIndicatorsList();
    if (mounted.length > 0 && !mounted.some((m) => m && m.visible)) {
      indPendingFlush = true;
      return;
    }
    const minGap = getAdaptiveIndThrottleMs();
    const elapsed = nowMs() - lastIndSyncTs;
    if (minGap <= 0 || elapsed >= minGap) {
      if (indTimer) { clearTimeout(indTimer); indTimer = null; }
      syncIndicatorsNow({ skipIfAllHidden: true });
    } else if (!indTimer) {
      indPendingFlush = true;
      indTimer = setTimeout(() => {
        indTimer = null;
        if (state.active) syncIndicatorsNow({ skipIfAllHidden: true });
      }, Math.max(24, Math.round(minGap - elapsed)));
    }
  }

  function syncDrawingsNow() {
    const surf = sh.drawSurf || (window.SV5MT5LiveDrawings && window.SV5MT5LiveDrawings.getSurface && window.SV5MT5LiveDrawings.getSurface());
    if (surf && typeof surf.requestRender === 'function') surf.requestRender();
  }

  function updateLegend() {
    if (typeof document === 'undefined') return;
    const leg = document.getElementById('sv5-live-ohlc-legend');
    const c = getCurrentCandle();
    if (!leg || !c) return;
    const d = state.digits, col = c.close >= c.open ? '#22c55e' : '#ef4444';
    leg.innerHTML =
      `<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">` +
      `<span style="background:#0284c7;color:#fff;font-weight:700;padding:1px 6px;border-radius:4px;font-size:10px;">✂️ REPLAY</span>` +
      `<span style="color:#e2e8f0;font-weight:700;">${state.symbol} · ${state.tf}</span>` +
      `<span style="color:#94a3b8;">O:<b style="color:${col}">${c.open.toFixed(d)}</b></span>` +
      `<span style="color:#94a3b8;">H:<b style="color:${col}">${c.high.toFixed(d)}</b></span>` +
      `<span style="color:#94a3b8;">L:<b style="color:${col}">${c.low.toFixed(d)}</b></span>` +
      `<span style="color:#94a3b8;">C:<b style="color:${col}">${c.close.toFixed(d)}</b></span>` +
      `<span style="color:#a78bfa;">V:<b>${Math.round(c.volume || 0)}</b></span>` +
      `<span style="color:#64748b;font-size:11px;">${fmtTimeUTC(c.time)}</span></span>`;
  }

  function scrollToCut() {
    if (!state.autoScroll) return;
    const live = getLive(), ch = live && live.getChart && live.getChart();
    if (!ch || typeof ch.timeScale !== 'function') return;
    try {
      const ts = ch.timeScale(), r = ts.getVisibleLogicalRange && ts.getVisibleLogicalRange();
      if (r && Number.isFinite(r.from) && Number.isFinite(r.to)) {
        const span = Math.max(20, r.to - r.from);
        const to = state.cutIndex + Math.max(6, Math.min(20, Math.round(span * 0.14)));
        ts.setVisibleLogicalRange({ from: to - span, to });
      }
    } catch (_) {}
  }

  function applyFullSlice(immediateInd) {
    writeSeries('setData', getVisibleCandles());
    scrollToCut();
    scheduleIndSync(!!immediateInd);
    syncDrawingsNow();
    updateLegend();
  }

  function stopTimer() { if (playTimer) { clearTimeout(playTimer); playTimer = null; } }

  function checkIntegrity() {
    const live = getLive(), st = live && live.getState && live.getState();
    if (!st) return false;
    if (state.active && ((st.symbol && st.symbol !== state.symbol) || (st.tf && st.tf !== state.tf))) {
      exitToLive({ skipRestoreData: true, reason: 'symbol_or_tf_changed' });
      return false;
    }
    return true;
  }

  function prepareSnapshot() {
    const live = getLive();
    if (!live || typeof live.getCandles !== 'function') return { ok: false, error: 'SV5MT5Live no disponible.' };
    const raw = sh.origGetCandles ? sh.origGetCandles.call(live) : live.getCandles();
    if (!Array.isArray(raw) || raw.length < MIN_CANDLES) {
      return { ok: false, error: `Se necesitan al menos ${MIN_CANDLES} velas cargadas para Bar Replay.` };
    }
    const st = (live.getState && live.getState()) || {};
    state.symbol = st.symbol || 'SYMBOL';
    state.tf = st.tf || 'M15';
    state.digits = Number.isFinite(Number(st.digits)) ? Number(st.digits) : 5;
    state.fullCandles = raw.map(cloneCandle);
    state.lastLiveTime = state.fullCandles[state.fullCandles.length - 1].time;
    state.newLiveBarsCount = 0;
    return { ok: true, count: state.fullCandles.length };
  }

  // ==================== API PÚBLICA ====================
  function startPickMode() {
    stopTimer();
    const snap = prepareSnapshot();
    if (!snap.ok) return snap;
    if (state.active) {
      // Al re-cortar, mostrar temporalmente el historial completo para elegir cualquier vela
      state.prevPickCutIndex = state.cutIndex;
      writeSeries('setData', state.fullCandles);
    } else {
      state.prevPickCutIndex = -1;
    }
    state.mode = 'picking';
    emit('pick', { picking: true, totalCandles: state.fullCandles.length });
    emit('state', getPublicState());
    return { ok: true, mode: 'picking', totalCandles: state.fullCandles.length };
  }

  function cancelPickMode() {
    if (state.mode !== 'picking') return { ok: true };
    if (state.active && state.prevPickCutIndex >= 1) {
      state.cutIndex = Math.min(state.prevPickCutIndex, state.fullCandles.length - 1);
      state.mode = 'paused';
      applyFullSlice(true);
    } else {
      state.mode = 'idle';
    }
    state.prevPickCutIndex = -1;
    emit('pick', { picking: false });
    emit('state', getPublicState());
    return { ok: true, mode: state.mode };
  }

  function cutAtIndex(idx) {
    stopTimer();
    if (!state.active) {
      if (!state.fullCandles.length) {
        const snap = prepareSnapshot();
        if (!snap.ok) return snap;
      }
      state.active = true;
      installShields();
    }
    const clamped = Math.max(1, Math.min(state.fullCandles.length - 1, Math.floor(Number(idx))));
    state.cutIndex = clamped; state.startCutIndex = clamped; state.prevPickCutIndex = -1;
    state.subTickStage = 3; state.formingBar = null; state.mode = 'paused';
    lastIndSyncedSig = ''; indPendingFlush = false;
    applyFullSlice(true);
    const pub = getPublicState();
    emit('pick', { picking: false });
    emit('cut', { cutIndex: clamped, candle: pub.currentCandle, state: pub });
    emit('step', { direction: 'cut', index: clamped, candle: pub.currentCandle, isBarClose: true, state: pub });
    emit('state', pub);
    return { ok: true, cutIndex: clamped, state: pub };
  }

  function findIndexByTime(unixSec) {
    const arr = state.fullCandles;
    if (!arr.length || !Number.isFinite(unixSec)) return -1;
    let lo = 0, hi = arr.length - 1, best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].time <= unixSec) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return best;
  }

  function cutAtTime(unixSec) {
    if (!state.active && !state.fullCandles.length) {
      const snap = prepareSnapshot();
      if (!snap.ok) return snap;
    }
    const idx = findIndexByTime(Number(unixSec));
    return idx < 0 ? { ok: false, error: 'Timestamp fuera de rango.' } : cutAtIndex(idx);
  }

  function cutRandom() {
    if (!state.active) {
      const snap = prepareSnapshot();
      if (!snap.ok) return snap;
    }
    const n = state.fullCandles.length;
    const minI = Math.max(10, Math.floor(n * 0.18));
    const maxI = Math.max(minI + 1, Math.floor(n * 0.80));
    return cutAtIndex(Math.min(n - 2, minI + Math.floor(Math.random() * (maxI - minI))));
  }

  function stepForward(count) {
    if (!state.active || !checkIntegrity()) return { ok: false, error: 'Replay no activo.' };
    const steps = Math.max(1, Math.floor(Number(count) || 1));
    const maxIdx = state.fullCandles.length - 1;

    if (steps === 1 && state.subTickStage < 3 && state.cutIndex <= maxIdx) {
      const bar = cloneCandle(state.fullCandles[state.cutIndex]);
      state.subTickStage = 3; state.formingBar = null;
      writeSeries('update', bar);
      scheduleIndSync(false); syncDrawingsNow(); updateLegend();
      const pub = getPublicState();
      emit('step', { direction: 'forward', index: state.cutIndex, candle: bar, isBarClose: true, state: pub });
      emit('state', pub);
      return { ok: true, index: state.cutIndex, reachedEnd: state.cutIndex >= maxIdx };
    }
    if (state.cutIndex >= maxIdx) {
      pause(); emit('ended', getPublicState());
      return { ok: false, reachedEnd: true, index: state.cutIndex };
    }

    const prevIdx = state.cutIndex;
    const nextIdx = Math.min(maxIdx, state.cutIndex + steps);
    state.cutIndex = nextIdx; state.subTickStage = 3; state.formingBar = null;

    if (steps === 1) {
      const bar = cloneCandle(state.fullCandles[nextIdx]);
      writeSeries('update', bar);
      scrollToCut(); scheduleIndSync(nextIdx >= maxIdx); syncDrawingsNow(); updateLegend();
      const pub = getPublicState();
      emit('step', { direction: 'forward', index: nextIdx, candle: bar, isBarClose: true, state: pub });
      emit('state', pub);
    } else {
      applyFullSlice(true);
      for (let i = prevIdx + 1; i <= nextIdx; i++) {
        emit('step', {
          direction: 'forward', index: i, candle: cloneCandle(state.fullCandles[i]),
          isBarClose: true, batch: i < nextIdx, state: getPublicState()
        });
      }
      emit('state', getPublicState());
    }
    if (nextIdx >= maxIdx && state.mode === 'playing') { pause(); emit('ended', getPublicState()); }
    return { ok: true, index: nextIdx, reachedEnd: nextIdx >= maxIdx };
  }

  function stepSubTick() {
    if (!state.active || !checkIntegrity()) return { ok: false };
    const maxIdx = state.fullCandles.length - 1;
    if (state.subTickStage >= 3) {
      if (state.cutIndex >= maxIdx) { pause(); emit('ended', getPublicState()); return { ok: false, reachedEnd: true }; }
      state.cutIndex += 1; state.subTickStage = 0;
    } else state.subTickStage += 1;

    const fullBar = state.fullCandles[state.cutIndex];
    const frame = buildSubBarFrames(fullBar)[state.subTickStage];
    const isClose = state.subTickStage === 3;
    state.formingBar = isClose ? null : frame;

    writeSeries('update', frame);
    if (state.subTickStage === 0) scrollToCut();
    if (isClose) {
      scheduleIndSync(state.cutIndex >= maxIdx);
      syncDrawingsNow();
    } else if (state.speed <= 1 && lastIndSyncDurationMs < 45 && hasVisibleIndicators()) {
      scheduleIndSync(false);
    }
    updateLegend();

    const pub = getPublicState();
    if (isClose) {
      emit('step', { direction: 'forward', index: state.cutIndex, candle: cloneCandle(fullBar), isBarClose: true, state: pub });
      emit('state', pub);
      if (state.cutIndex >= maxIdx) { pause(); emit('ended', pub); }
    } else {
      emit('subtick', { index: state.cutIndex, stage: state.subTickStage, candle: frame, isBarClose: false, state: pub });
    }
    return { ok: true, index: state.cutIndex, stage: state.subTickStage };
  }

  function stepBack(count) {
    if (!state.active || !checkIntegrity()) return { ok: false, error: 'Replay no activo.' };
    stopTimer();
    if (state.mode === 'playing') state.mode = 'paused';
    state.cutIndex = Math.max(1, state.cutIndex - Math.max(1, Math.floor(Number(count) || 1)));
    state.subTickStage = 3; state.formingBar = null;
    applyFullSlice(true);
    const pub = getPublicState();
    emit('step', { direction: 'back', index: state.cutIndex, candle: pub.currentCandle, isBarClose: true, state: pub });
    emit('state', pub);
    return { ok: true, index: state.cutIndex };
  }

  function jumpToIndex(idx) {
    if (!state.active || !checkIntegrity()) return { ok: false, error: 'Replay no activo.' };
    stopTimer();
    if (state.mode === 'playing') state.mode = 'paused';
    const clamped = Math.max(1, Math.min(state.fullCandles.length - 1, Math.floor(Number(idx))));
    const dir = clamped >= state.cutIndex ? 'jump_forward' : 'jump_back';
    state.cutIndex = clamped; state.subTickStage = 3; state.formingBar = null;
    applyFullSlice(true);
    const pub = getPublicState();
    emit('step', { direction: dir, index: clamped, candle: pub.currentCandle, isBarClose: true, state: pub });
    emit('state', pub);
    return { ok: true, index: clamped };
  }

  function jumpToPercent(pct) {
    if (!state.active || !state.fullCandles.length) return { ok: false };
    return jumpToIndex(Math.max(1, Math.round(Math.max(0, Math.min(1, Number(pct) || 0)) * (state.fullCandles.length - 1))));
  }

  function scheduleNext() {
    stopTimer();
    if (state.mode !== 'playing' || !state.active) return;
    const useTicks = state.subBarMode === 'ticks' && state.speed <= 5;
    const barMs = Math.max(40, Math.round(1000 / state.speed));
    playTimer = setTimeout(() => {
      playTimer = null;
      if (state.mode !== 'playing' || !state.active) return;
      const res = useTicks ? stepSubTick() : stepForward(1);
      if (res && res.ok && state.mode === 'playing') scheduleNext();
    }, useTicks ? Math.max(35, Math.round(barMs / 4)) : barMs);
  }

  function play() {
    if (!state.active || !checkIntegrity()) return { ok: false, error: 'Replay no activo.' };
    if (state.cutIndex >= state.fullCandles.length - 1) return { ok: false, error: 'Ya llegaste a la última vela.' };
    state.mode = 'playing'; emit('state', getPublicState()); scheduleNext();
    return { ok: true, mode: 'playing' };
  }

  function pause() {
    stopTimer();
    if (!state.active) return { ok: true, mode: state.mode };
    state.mode = 'paused';
    if (indTimer || indPendingFlush || lastIndSyncedSig !== getCurrentSliceSignature()) {
      scheduleIndSync(true);
    }
    emit('state', getPublicState());
    return { ok: true, mode: 'paused' };
  }

  function setSpeed(mult) {
    const val = Number(mult);
    if (!VALID_SPEEDS.includes(val)) return { ok: false, error: 'Velocidad inválida.' };
    state.speed = val; prefs.speed = val; savePrefs(prefs);
    if (state.mode === 'playing') scheduleNext();
    emit('state', getPublicState());
    return { ok: true, speed: val };
  }

  function setSubBarMode(mode) {
    const m = mode === 'ticks' ? 'ticks' : 'bar';
    state.subBarMode = m; prefs.subBarMode = m; savePrefs(prefs);
    if (state.mode === 'playing') scheduleNext();
    emit('state', getPublicState());
    return { ok: true, subBarMode: m };
  }

  function setAutoScroll(enabled) {
    state.autoScroll = !!enabled; prefs.autoScroll = state.autoScroll; savePrefs(prefs);
    emit('state', getPublicState());
    return { ok: true, autoScroll: state.autoScroll };
  }

  function exitToLive(opts) {
    const o = opts || {};
    stopTimer();
    if (indTimer) { clearTimeout(indTimer); indTimer = null; }
    lastIndSyncedSig = ''; indPendingFlush = false; lastIndSyncDurationMs = 0; lastIndSyncTs = 0;
    const wasActive = state.active;
    const savedLegend = sh.savedLegendHtml;
    const prevSeries = sh.series;

    state.active = false; state.mode = 'idle'; state.formingBar = null; state.subTickStage = 3; state.prevPickCutIndex = -1;
    uninstallShields();

    if (wasActive && !o.skipRestoreData) {
      const live = getLive();
      const series = prevSeries || (live && live.getCandleSeries && live.getCandleSeries());
      const fresh = (live && live.getCandles && live.getCandles()) || state.fullCandles;
      if (series && Array.isArray(fresh) && fresh.length > 0) {
        try { series.setData(fresh); } catch (e) { console.warn('[SV5 L4-8 Core] restore:', e); }
      }
      try { const ch = live && live.getChart && live.getChart(); if (ch && ch.timeScale) ch.timeScale().scrollToRealTime(); } catch (_) {}
      try {
        const ind = window.SV5MT5LiveIndicators;
        if (ind && typeof ind.recompileAll === 'function') ind.recompileAll(false);
        else if (ind && typeof ind.redraw === 'function') ind.redraw();
      } catch (e) { console.warn('[SV5 L4-8 Core] ind restore:', e); }
      syncDrawingsNow();
      if (typeof document !== 'undefined' && savedLegend !== null) {
        const leg = document.getElementById('sv5-live-ohlc-legend');
        if (leg) leg.innerHTML = savedLegend;
      }
    }

    sh.savedLegendHtml = null;
    state.fullCandles = []; state.cutIndex = -1; state.startCutIndex = -1; state.newLiveBarsCount = 0;
    const pub = getPublicState();
    emit('exit', { reason: o.reason || 'user', state: pub });
    emit('state', pub);
    return { ok: true, state: pub };
  }

  window.SV5MT5LiveReplay = {
    __loaded: true, version: 'L4-8.2', VALID_SPEEDS,
    startPickMode, cancelPickMode, cutAtIndex, cutAtTime, cutRandom,
    play, pause, togglePlay: () => (state.mode === 'playing' ? pause() : play()),
    stepForward, stepBack, jumpToIndex, jumpToPercent,
    setSpeed, setSubBarMode, setAutoScroll, exitToLive,
    getState: getPublicState, getVisibleCandles,
    getFullCandles: () => state.fullCandles.slice(),
    getCurrentCandle, findIndexByTime, fmtTimeUTC,
    getPrefs: () => Object.assign({}, prefs),
    saveBarPosition: (pos) => { prefs.barPos = pos; savePrefs(prefs); },
    on, off
  };
  console.log('[SV5 L4-8 Core] Motor Bar Replay cargado (vL4-8.2 · TV Indicators 0-Lookahead Sync).');
})();