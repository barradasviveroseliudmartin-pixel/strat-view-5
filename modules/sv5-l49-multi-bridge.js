/* ============================================================================
 * STRATVIEW-5 — PASO L4-9 (BLOQUE 1/3 FRONTEND): MULTIPLEXOR WS BRIDGE
 * Archivo: modules/sv5-l49-multi-bridge.js
 * Dependencias: ninguna (100% aislado del Backtest y de SV5MT5Live L1..L4-8)
 * Protocolo: ws://127.0.0.1:8765 (sv5_mt5_bridge.py v1.1 Multiplexor L4-9)
 * ============================================================================ */
(function () {
  'use strict';

  if (window.SV5MT5MultiBridge && window.SV5MT5MultiBridge.__loaded) return;

  const DEFAULT_WS_URL = 'ws://127.0.0.1:8765';
  const MAX_BARS_PER_PANE = 2500;
  const RECONNECT_DELAYS = [1000, 2000, 3500, 5000];
  const IDLE_CLOSE_MS = 2500;

  let ws = null;
  let wsUrl = DEFAULT_WS_URL;
  let connected = false;
  let connecting = false;
  let multiplexReady = false;
  let bridgeVersion = '';
  let lastError = '';
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let idleCloseTimer = null;
  let manualClosed = false;

  // paneId -> { paneId, symbol, tf, count }
  const desiredPanes = new Map();
  // paneId -> { paneId, ok, symbol, tf, tfSec, digits, point, bars, tick, lastTickPayload, error }
  const paneStore = new Map();

  // Coalescing 60 FPS para ticks entrantes
  const pendingTicks = new Map(); // paneId -> tickEventPayload
  let rafId = 0;

  // Listeners por evento
  const listeners = new Map();
  let cachedSymbols = [];

  function on(evt, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => off(evt, fn);
  }

  function off(evt, fn) {
    const set = listeners.get(evt);
    if (set) set.delete(fn);
  }

  function emit(evt, payload) {
    const set = listeners.get(evt);
    if (!set || set.size === 0) return;
    set.forEach((fn) => {
      try { fn(payload); } catch (e) { console.error('[SV5 L4-9 Bridge]', evt, e); }
    });
  }

  function getStatus() {
    return {
      connected,
      connecting,
      multiplex: multiplexReady,
      bridgeVersion,
      activePanes: desiredPanes.size,
      url: wsUrl,
      error: lastError
    };
  }

  function emitStatus() {
    emit('status', getStatus());
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (idleCloseTimer) { clearTimeout(idleCloseTimer); idleCloseTimer = null; }
  }

  function safeSend(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch (_) {
      return false;
    }
  }

  function normalizeBar(b) {
    if (!b || typeof b.time !== 'number') return null;
    return {
      time: Math.floor(b.time),
      open: Number(b.open),
      high: Number(b.high),
      low: Number(b.low),
      close: Number(b.close),
      volume: Number(b.volume || 0),
      spread: Number(b.spread || 0)
    };
  }

  function upsertBar(bars, rawBar) {
    const bar = normalizeBar(rawBar);
    if (!bar) return null;
    const len = bars.length;
    if (len === 0) {
      bars.push(bar);
      return bar;
    }
    const last = bars[len - 1];
    if (bar.time === last.time) {
      bars[len - 1] = bar;
    } else if (bar.time > last.time) {
      bars.push(bar);
      if (bars.length > MAX_BARS_PER_PANE) {
        bars.splice(0, bars.length - MAX_BARS_PER_PANE);
      }
    } else {
      // Actualizacion de vela previa (cierre tardio)
      for (let i = len - 1; i >= Math.max(0, len - 4); i--) {
        if (bars[i].time === bar.time) {
          bars[i] = bar;
          break;
        }
      }
    }
    return bar;
  }

  function scheduleFlushTicks() {
    if (rafId) return;
    const sched = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function')
      ? window.requestAnimationFrame
      : (cb) => setTimeout(cb, 16);
    rafId = sched(() => {
      rafId = 0;
      if (pendingTicks.size === 0) return;
      const items = Array.from(pendingTicks.values());
      pendingTicks.clear();
      for (let i = 0; i < items.length; i++) {
        emit('pane_tick', items[i]);
      }
    });
  }

  function handlePaneSnapshot(msg) {
    const pid = String(msg.pane_id || '');
    if (!pid || !desiredPanes.has(pid)) return;

    if (!msg.ok) {
      const errObj = {
        paneId: pid,
        ok: false,
        symbol: (desiredPanes.get(pid) || {}).symbol || '',
        tf: (desiredPanes.get(pid) || {}).tf || 'M15',
        tfSec: 900,
        digits: 5,
        point: 0.00001,
        bars: [],
        tick: null,
        error: msg.error || 'Error cargando panel'
      };
      paneStore.set(pid, errObj);
      emit('pane_data', errObj);
      return;
    }

    const rawBars = Array.isArray(msg.bars) ? msg.bars : [];
    const bars = [];
    for (let i = 0; i < rawBars.length; i++) {
      const nb = normalizeBar(rawBars[i]);
      if (nb) bars.push(nb);
    }
    if (bars.length > MAX_BARS_PER_PANE) {
      bars.splice(0, bars.length - MAX_BARS_PER_PANE);
    }

    const entry = {
      paneId: pid,
      ok: true,
      symbol: msg.symbol || '',
      tf: msg.tf || 'M15',
      tfSec: Number(msg.tf_sec || 900),
      digits: Number.isFinite(msg.digits) ? msg.digits : 5,
      point: Number(msg.point || 0.00001),
      bars,
      tick: msg.tick || null,
      lastTickPayload: null,
      error: ''
    };
    paneStore.set(pid, entry);
    emit('pane_data', entry);
  }

  function handleTickBatch(msg) {
    const closed = Array.isArray(msg.closed) ? msg.closed : [];
    for (let i = 0; i < closed.length; i++) {
      const c = closed[i];
      const pid = String(c.pane_id || '');
      const entry = paneStore.get(pid);
      if (!entry || !desiredPanes.has(pid)) continue;
      const bar = upsertBar(entry.bars, c.bar);
      if (bar) {
        emit('pane_bar_closed', {
          paneId: pid,
          symbol: c.symbol || entry.symbol,
          tf: c.tf || entry.tf,
          bar
        });
      }
    }

    const updates = Array.isArray(msg.updates) ? msg.updates : [];
    if (updates.length === 0) return;

    for (let i = 0; i < updates.length; i++) {
      const u = updates[i];
      const pid = String(u.pane_id || '');
      const entry = paneStore.get(pid);
      if (!entry || !desiredPanes.has(pid)) continue;
      const bar = upsertBar(entry.bars, u.bar);
      if (!bar) continue;

      const tickPayload = {
        paneId: pid,
        symbol: u.symbol || entry.symbol,
        tf: u.tf || entry.tf,
        digits: Number.isFinite(u.digits) ? u.digits : entry.digits,
        bar,
        bid: Number(u.bid),
        ask: Number(u.ask),
        spreadPts: Number(u.spread_pts || 0),
        tickTime: Number(u.tick_time || 0),
        secsLeft: Number(u.secs_left || 0)
      };
      entry.tick = {
        bid: tickPayload.bid,
        ask: tickPayload.ask,
        spread_pts: tickPayload.spreadPts,
        time: tickPayload.tickTime
      };
      entry.lastTickPayload = tickPayload;
      pendingTicks.set(pid, tickPayload);
    }

    if (pendingTicks.size > 0) scheduleFlushTicks();
  }

  function handleMessage(raw) {
    let msg = null;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'status':
        bridgeVersion = String(msg.bridge_version || '1.0.0');
        multiplexReady = Boolean(msg.multiplex);
        lastError = multiplexReady ? '' : 'Puente MT5 v1.0 detectado: actualiza sv5_mt5_bridge.py a v1.1';
        emitStatus();
        if (!multiplexReady) {
          emit('bridge_legacy', { bridgeVersion });
        } else if (desiredPanes.size > 0) {
          sendAllDesired();
        }
        break;

      case 'multi_pane_data':
        handlePaneSnapshot(msg);
        break;

      case 'multi_subscribed_batch':
        if (Array.isArray(msg.panes)) {
          for (let i = 0; i < msg.panes.length; i++) {
            handlePaneSnapshot(msg.panes[i]);
          }
        }
        break;

      case 'multi_tick_batch':
        handleTickBatch(msg);
        break;

      case 'symbols':
        cachedSymbols = Array.isArray(msg.items) ? msg.items : [];
        emit('symbols', { items: cachedSymbols, total: Number(msg.total || cachedSymbols.length) });
        break;

      case 'error':
        lastError = String(msg.message || 'Error del puente MT5');
        emitStatus();
        break;

      default:
        break;
    }
  }

  function sendAllDesired() {
    if (!connected || !multiplexReady) return false;
    if (desiredPanes.size === 0) {
      return safeSend({ cmd: 'multi_clear' });
    }
    const channels = [];
    desiredPanes.forEach((p) => {
      channels.push({
        pane_id: p.paneId,
        symbol: p.symbol,
        tf: p.tf,
        count: p.count
      });
    });
    return safeSend({ cmd: 'multi_subscribe', channels });
  }

  function scheduleReconnect() {
    if (manualClosed || desiredPanes.size === 0 || reconnectTimer) return;
    const delay = RECONNECT_DELAYS[Math.min(reconnectAttempt, RECONNECT_DELAYS.length - 1)];
    reconnectAttempt++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!manualClosed && desiredPanes.size > 0 && !connected && !connecting) {
        connect(wsUrl);
      }
    }, delay);
  }

  function scheduleIdleClose() {
    if (idleCloseTimer) clearTimeout(idleCloseTimer);
    if (desiredPanes.size > 0) return;
    idleCloseTimer = setTimeout(() => {
      idleCloseTimer = null;
      if (desiredPanes.size === 0 && ws) {
        manualClosed = true;
        try { ws.close(); } catch (_) {}
        ws = null;
        connected = false;
        connecting = false;
        emitStatus();
      }
    }, IDLE_CLOSE_MS);
  }

  function connect(customUrl) {
    if (customUrl) wsUrl = String(customUrl);
    if (connected || connecting) return getStatus();
    if (typeof WebSocket === 'undefined') {
      lastError = 'WebSocket no disponible en este entorno';
      emitStatus();
      return getStatus();
    }

    clearTimers();
    manualClosed = false;
    connecting = true;
    lastError = '';
    emitStatus();

    try {
      const sock = new WebSocket(wsUrl);
      ws = sock;

      sock.onopen = () => {
        if (ws !== sock) return;
        connected = true;
        connecting = false;
        reconnectAttempt = 0;
        lastError = '';
        emitStatus();
      };

      sock.onmessage = (ev) => {
        if (ws !== sock) return;
        handleMessage(ev.data);
      };

      sock.onerror = () => {
        if (ws !== sock) return;
        lastError = 'Sin conexion con el Puente Local MT5 (ws://127.0.0.1:8765)';
        emitStatus();
      };

      sock.onclose = () => {
        if (ws !== sock) return;
        ws = null;
        connected = false;
        connecting = false;
        multiplexReady = false;
        emitStatus();
        if (!manualClosed && desiredPanes.size > 0) {
          scheduleReconnect();
        }
      };
    } catch (e) {
      connecting = false;
      connected = false;
      lastError = String((e && e.message) || e || 'Error abriendo WebSocket');
      emitStatus();
      scheduleReconnect();
    }
    return getStatus();
  }

  function disconnect() {
    clearTimers();
    manualClosed = true;
    pendingTicks.clear();
    if (ws) {
      try {
        if (ws.readyState === 1) safeSend({ cmd: 'multi_clear' });
        ws.close();
      } catch (_) {}
      ws = null;
    }
    connected = false;
    connecting = false;
    multiplexReady = false;
    emitStatus();
  }

  function ensureConnected() {
    if (idleCloseTimer) { clearTimeout(idleCloseTimer); idleCloseTimer = null; }
    if (!connected && !connecting) connect(wsUrl);
  }

  function subscribePane(paneId, symbol, tf, count) {
    const pid = String(paneId || '').trim();
    if (!pid) return false;
    const cfg = {
      paneId: pid,
      symbol: String(symbol || 'EURUSD').trim() || 'EURUSD',
      tf: String(tf || 'M15').toUpperCase(),
      count: Math.max(50, Math.min(Number(count || 300), 2000))
    };
    desiredPanes.set(pid, cfg);
    ensureConnected();
    if (connected && multiplexReady) {
      safeSend({
        cmd: 'multi_sub_pane',
        pane_id: cfg.paneId,
        symbol: cfg.symbol,
        tf: cfg.tf,
        count: cfg.count
      });
    }
    emitStatus();
    return true;
  }

  function unsubscribePane(paneId) {
    const pid = String(paneId || '').trim();
    if (!pid) return false;
    desiredPanes.delete(pid);
    paneStore.delete(pid);
    pendingTicks.delete(pid);
    if (connected && multiplexReady) {
      safeSend({ cmd: 'multi_unsub_pane', pane_id: pid });
    }
    if (desiredPanes.size === 0) scheduleIdleClose();
    emitStatus();
    return true;
  }

  function setPanes(list) {
    const nextIds = new Set();
    const arr = Array.isArray(list) ? list : [];
    desiredPanes.clear();
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!item || !item.paneId) continue;
      const pid = String(item.paneId).trim();
      nextIds.add(pid);
      desiredPanes.set(pid, {
        paneId: pid,
        symbol: String(item.symbol || 'EURUSD').trim() || 'EURUSD',
        tf: String(item.tf || 'M15').toUpperCase(),
        count: Math.max(50, Math.min(Number(item.count || 300), 2000))
      });
    }
    Array.from(paneStore.keys()).forEach((pid) => {
      if (!nextIds.has(pid)) {
        paneStore.delete(pid);
        pendingTicks.delete(pid);
      }
    });

    if (desiredPanes.size === 0) {
      if (connected && multiplexReady) safeSend({ cmd: 'multi_clear' });
      scheduleIdleClose();
    } else {
      ensureConnected();
      if (connected && multiplexReady) sendAllDesired();
    }
    emitStatus();
  }

  function clearAll() {
    setPanes([]);
  }

  function getPaneData(paneId) {
    return paneStore.get(String(paneId || '')) || null;
  }

  function requestSymbols(query, onlyVisible) {
    ensureConnected();
    if (connected) {
      safeSend({
        cmd: 'list_symbols',
        query: String(query || ''),
        only_visible: Boolean(onlyVisible)
      });
      return true;
    }
    return false;
  }

  window.SV5MT5MultiBridge = {
    __loaded: true,
    version: 'L4-9.0',
    getStatus,
    connect,
    disconnect,
    setPanes,
    subscribePane,
    unsubscribePane,
    clearAll,
    getPaneData,
    getCachedSymbols: () => cachedSymbols.slice(),
    requestSymbols,
    on,
    off
  };

  console.log('[SV5 L4-9 Bridge] Cliente Multiplexor Multi-Combo cargado (vL4-9.0).');
})();