/* ============================================================================
 * STRATVIEW-5 · PASO L4-8 (BLOQUE 2/3): SIMULADOR PAPER TRADING EN BAR REPLAY
 * Archivo: modules/sv5-l48-replay-paper.js
 * Simulador discrecional 100% aislado de Bots Paper Live (L3-B1/L3-B2).
 * - Órdenes BUY/SELL al cierre de vela Replay con paridad Bid/Ask (spread).
 * - Evaluación automática vela-a-vela de SL/TP (regla conservadora institucional).
 * - Breakeven 1-clic, cierre parcial 50%, líneas de precio y marcadores limpios.
 * - Métricas en tiempo real (Balance, Equity, Flotante, WR%, PF, MaxDD%) + CSV.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5LiveReplayPaper && window.SV5MT5LiveReplayPaper.__loaded) return;

  const PREFS_KEY = 'sv5_l48_paper_prefs_v1';

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return {
        initialBalance: Math.max(100, Number(p.initialBalance) || 10000),
        lot: Math.max(0.01, Math.min(100, Number(p.lot) || 0.10)),
        slPips: Math.max(0, Number(p.slPips ?? 20)),
        tpPips: Math.max(0, Number(p.tpPips ?? 40)),
        spreadPts: Math.max(0, Number(p.spreadPts ?? 10))
      };
    } catch (_) {
      return { initialBalance: 10000, lot: 0.10, slPips: 20, tpPips: 40, spreadPts: 10 };
    }
  }
  function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch (_) {} }

  function getSymbolSpec(symbol, digits, refPrice) {
    const sym = String(symbol || 'EURUSD').toUpperCase();
    const d = Number.isFinite(Number(digits)) ? Number(digits) : 5;
    const px = Number(refPrice) > 0 ? Number(refPrice) : 1;
    const point = Math.pow(10, -d);

    if (sym.includes('XAU') || sym.includes('GOLD')) {
      return { pipSize: 0.10, point, pipValuePerLot: 10 };
    }
    if (sym.includes('XAG') || sym.includes('SILVER')) {
      return { pipSize: 0.01, point, pipValuePerLot: 50 };
    }
    if (/US30|NAS100|USTEC|NDX|SPX|US500|GER40|DAX|UK100|JP225/.test(sym)) {
      return { pipSize: 1.0, point, pipValuePerLot: 1 };
    }
    if (/BTC|ETH|SOL|XRP|LTC|BNB/.test(sym)) {
      return { pipSize: 1.0, point, pipValuePerLot: 1 };
    }
    if (sym.includes('JPY') || d === 3 || d === 2) {
      const pipSize = 0.01;
      const pipValuePerLot = px > 10 ? (1000 / px) : 10;
      return { pipSize, point, pipValuePerLot };
    }
    return { pipSize: 0.0001, point, pipValuePerLot: 10 };
  }

  const prefs = loadPrefs();
  const listeners = new Map();

  const state = {
    initialBalance: prefs.initialBalance,
    balance: prefs.initialBalance,
    peakEquity: prefs.initialBalance,
    maxDrawdownPct: 0,
    lot: prefs.lot,
    slPips: prefs.slPips,
    tpPips: prefs.tpPips,
    spreadPts: prefs.spreadPts,
    nextId: 1,
    openPositions: [],
    closedTrades: [],
    replayMarkers: [],
    savedLiveMarkers: null,
    priceLines: new Map(), // posId -> { entry, sl, tp }
    boundReplay: false
  };

  function emit(ev, payload) {
    const s = listeners.get(ev);
    if (!s) return;
    s.forEach((fn) => { try { fn(payload); } catch (e) { console.warn('[SV5 L4-8 Paper]', e); } });
  }
  function on(ev, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!listeners.has(ev)) listeners.set(ev, new Set());
    listeners.get(ev).add(fn);
    return () => off(ev, fn);
  }
  function off(ev, fn) { const s = listeners.get(ev); if (s) s.delete(fn); }

  function getReplay() { return window.SV5MT5LiveReplay || null; }
  function getSeries() {
    const live = window.SV5MT5Live;
    return live && typeof live.getCandleSeries === 'function' ? live.getCandleSeries() : null;
  }

  function getContext() {
    const R = getReplay();
    const st = R && R.getState ? R.getState() : null;
    if (!st || !st.active || !st.currentCandle) return null;
    const c = st.currentCandle;
    const spec = getSymbolSpec(st.symbol, st.digits, c.close);
    const spreadPrice = state.spreadPts * spec.point;
    return { st, candle: c, spec, spreadPrice, digits: st.digits };
  }

  function calcPosPnl(pos, bidClose, spec, spreadPrice) {
    const exitRef = pos.side === 'BUY' ? bidClose : (bidClose + spreadPrice);
    const diff = pos.side === 'BUY' ? (exitRef - pos.entryPrice) : (pos.entryPrice - exitRef);
    const pips = diff / spec.pipSize;
    const pnl = pips * spec.pipValuePerLot * pos.lot;
    return { exitRef, pips, pnl };
  }

  // ==================== VISUALES EN GRÁFICO ====================
  function clearPositionLines(posId) {
    const series = getSeries();
    const rec = state.priceLines.get(posId);
    if (rec && series && typeof series.removePriceLine === 'function') {
      ['entry', 'sl', 'tp'].forEach((k) => {
        if (rec[k]) { try { series.removePriceLine(rec[k]); } catch (_) {} }
      });
    }
    state.priceLines.delete(posId);
  }

  function clearAllChartVisuals(restoreMarkers) {
    Array.from(state.priceLines.keys()).forEach((id) => clearPositionLines(id));
    const series = getSeries();
    if (restoreMarkers && series && typeof series.setMarkers === 'function') {
      try {
        series.setMarkers(Array.isArray(state.savedLiveMarkers) ? state.savedLiveMarkers : []);
      } catch (_) {}
      state.savedLiveMarkers = null;
    }
  }

  function syncPositionLines(pos, ctx) {
    const series = getSeries();
    if (!series || typeof series.createPriceLine !== 'function') return;
    clearPositionLines(pos.id);
    const c = ctx || getContext();
    if (!c) return;
    const { pnl } = calcPosPnl(pos, c.candle.close, c.spec, c.spreadPrice);
    const pnlStr = (pnl >= 0 ? '+$' : '-$') + Math.abs(pnl).toFixed(2);
    const isBuy = pos.side === 'BUY';
    const rec = {};
    try {
      rec.entry = series.createPriceLine({
        price: pos.entryPrice,
        color: isBuy ? '#22c55e' : '#ef4444',
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: `${pos.side} ${pos.lot.toFixed(2)} (${pnlStr})`
      });
      if (Number.isFinite(pos.sl) && pos.sl > 0) {
        rec.sl = series.createPriceLine({
          price: pos.sl, color: '#f43f5e', lineWidth: 1, lineStyle: 2,
          axisLabelVisible: true, title: `SL #${pos.id}`
        });
      }
      if (Number.isFinite(pos.tp) && pos.tp > 0) {
        rec.tp = series.createPriceLine({
          price: pos.tp, color: '#10b981', lineWidth: 1, lineStyle: 2,
          axisLabelVisible: true, title: `TP #${pos.id}`
        });
      }
      state.priceLines.set(pos.id, rec);
    } catch (_) {}
  }

  function syncAllPositionLines(ctx) {
    const c = ctx || getContext();
    if (!c) return;
    state.openPositions.forEach((pos) => syncPositionLines(pos, c));
  }

  function syncReplayMarkers() {
    const series = getSeries();
    if (!series || typeof series.setMarkers !== 'function') return;
    if (state.savedLiveMarkers === null && typeof series.markers === 'function') {
      try { state.savedLiveMarkers = (series.markers() || []).slice(); } catch (_) { state.savedLiveMarkers = []; }
    }
    const R = getReplay();
    const cur = R && R.getCurrentCandle ? R.getCurrentCandle() : null;
    const maxTime = cur ? Number(cur.time) : Infinity;
    const visible = state.replayMarkers
      .filter((m) => Number(m.time) <= maxTime)
      .sort((a, b) => Number(a.time) - Number(b.time));
    try { series.setMarkers(visible); } catch (_) {}
  }

  // ==================== OPERACIONES PAPER ====================
  function openOrder(opts) {
    const ctx = getContext();
    if (!ctx) return { ok: false, error: 'Activa Bar Replay (corta el gráfico) antes de operar.' };
    const o = opts || {};
    const side = String(o.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const lot = Math.max(0.01, Math.min(100, Number(o.lot || state.lot)));
    const slPips = o.slPips !== undefined ? Math.max(0, Number(o.slPips)) : state.slPips;
    const tpPips = o.tpPips !== undefined ? Math.max(0, Number(o.tpPips)) : state.tpPips;

    // Paridad MT5: BUY entra a Ask (close + spread); SELL entra a Bid (close)
    const entryPrice = side === 'BUY' ? (ctx.candle.close + ctx.spreadPrice) : ctx.candle.close;
    let sl = Number(o.slPrice);
    if (!Number.isFinite(sl) || sl <= 0) {
      sl = slPips > 0 ? (side === 'BUY' ? entryPrice - slPips * ctx.spec.pipSize : entryPrice + slPips * ctx.spec.pipSize) : null;
    }
    let tp = Number(o.tpPrice);
    if (!Number.isFinite(tp) || tp <= 0) {
      tp = tpPips > 0 ? (side === 'BUY' ? entryPrice + tpPips * ctx.spec.pipSize : entryPrice - tpPips * ctx.spec.pipSize) : null;
    }

    const pos = {
      id: state.nextId++,
      symbol: ctx.st.symbol,
      tf: ctx.st.tf,
      digits: ctx.digits,
      side,
      lot: Number(lot.toFixed(2)),
      origLot: Number(lot.toFixed(2)),
      entryPrice,
      entryTime: ctx.candle.time,
      entryIndex: ctx.st.cutIndex,
      sl: sl ? Number(sl.toFixed(ctx.digits)) : null,
      tp: tp ? Number(tp.toFixed(ctx.digits)) : null,
      floatingPnl: 0,
      floatingPips: 0,
      comment: String(o.comment || '')
    };

    const { pnl, pips } = calcPosPnl(pos, ctx.candle.close, ctx.spec, ctx.spreadPrice);
    pos.floatingPnl = pnl;
    pos.floatingPips = pips;
    state.openPositions.push(pos);

    state.replayMarkers.push({
      time: ctx.candle.time,
      position: side === 'BUY' ? 'belowBar' : 'aboveBar',
      color: side === 'BUY' ? '#22c55e' : '#ef4444',
      shape: side === 'BUY' ? 'arrowUp' : 'arrowDown',
      text: `${side} ${pos.lot.toFixed(2)}`
    });

    syncPositionLines(pos, ctx);
    syncReplayMarkers();
    updateEquityMetrics(ctx);
    emit('change', getStats());
    return { ok: true, position: Object.assign({}, pos) };
  }

  function closePosition(id, opts) {
    const idx = state.openPositions.findIndex((p) => p.id === Number(id));
    if (idx < 0) return { ok: false, error: 'Posición no encontrada.' };
    const pos = state.openPositions[idx];
    const ctx = getContext();
    const o = opts || {};
    const pct = Math.max(0.1, Math.min(1, Number(o.pct) || 1));
    const closeLot = pct < 0.999 ? Math.max(0.01, Number((pos.lot * pct).toFixed(2))) : pos.lot;
    const isPartial = closeLot < pos.lot - 0.001;

    const spec = ctx ? ctx.spec : getSymbolSpec(pos.symbol, pos.digits, pos.entryPrice);
    const spreadPrice = ctx ? ctx.spreadPrice : (state.spreadPts * spec.point);
    const bidClose = ctx ? ctx.candle.close : pos.entryPrice;
    const exitPrice = Number.isFinite(Number(o.price))
      ? Number(o.price)
      : (pos.side === 'BUY' ? bidClose : (bidClose + spreadPrice));
    const exitTime = Number.isFinite(Number(o.time)) ? Number(o.time) : (ctx ? ctx.candle.time : pos.entryTime);
    const diff = pos.side === 'BUY' ? (exitPrice - pos.entryPrice) : (pos.entryPrice - exitPrice);
    const pips = diff / spec.pipSize;
    const pnl = pips * spec.pipValuePerLot * closeLot;

    state.balance = Number((state.balance + pnl).toFixed(2));
    const trade = {
      id: pos.id,
      symbol: pos.symbol,
      tf: pos.tf,
      side: pos.side,
      lot: closeLot,
      entryPrice: pos.entryPrice,
      exitPrice: Number(exitPrice.toFixed(pos.digits)),
      entryTime: pos.entryTime,
      exitTime,
      sl: pos.sl,
      tp: pos.tp,
      pips: Number(pips.toFixed(1)),
      pnl: Number(pnl.toFixed(2)),
      reason: o.reason || (isPartial ? 'PARTIAL' : 'MANUAL'),
      partial: isPartial
    };
    state.closedTrades.push(trade);

    if (isPartial) {
      pos.lot = Number((pos.lot - closeLot).toFixed(2));
      if (ctx) syncPositionLines(pos, ctx);
    } else {
      state.openPositions.splice(idx, 1);
      clearPositionLines(pos.id);
    }

    state.replayMarkers.push({
      time: exitTime,
      position: pos.side === 'BUY' ? 'aboveBar' : 'belowBar',
      color: pnl >= 0 ? '#10b981' : '#f43f5e',
      shape: 'circle',
      text: `${trade.reason} ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(0)}`
    });
    syncReplayMarkers();
    updateEquityMetrics(ctx);
    emit('trade_closed', trade);
    emit('change', getStats());
    return { ok: true, trade };
  }

  function closeAllPositions(reason) {
    const ids = state.openPositions.map((p) => p.id);
    ids.forEach((id) => closePosition(id, { reason: reason || 'CLOSE_ALL' }));
    return { ok: true, closed: ids.length };
  }

  function moveSLToBreakeven(id) {
    const pos = state.openPositions.find((p) => p.id === Number(id));
    if (!pos) return { ok: false, error: 'Posición no encontrada.' };
    pos.sl = Number(pos.entryPrice.toFixed(pos.digits));
    syncPositionLines(pos);
    emit('change', getStats());
    return { ok: true, sl: pos.sl };
  }

  function modifyPosition(id, patch) {
    const pos = state.openPositions.find((p) => p.id === Number(id));
    if (!pos) return { ok: false, error: 'Posición no encontrada.' };
    if (patch && patch.sl !== undefined) pos.sl = patch.sl ? Number(Number(patch.sl).toFixed(pos.digits)) : null;
    if (patch && patch.tp !== undefined) pos.tp = patch.tp ? Number(Number(patch.tp).toFixed(pos.digits)) : null;
    syncPositionLines(pos);
    emit('change', getStats());
    return { ok: true, position: Object.assign({}, pos) };
  }

  // ==================== EVALUACIÓN AUTOMÁTICA SL / TP ====================
  function evaluateCandle(candle, evaluateStops) {
    if (!candle || !state.openPositions.length) {
      updateEquityMetrics();
      emit('change', getStats());
      return;
    }
    const R = getReplay();
    const st = R && R.getState ? R.getState() : { symbol: 'EURUSD', digits: 5 };
    const spec = getSymbolSpec(st.symbol, st.digits, candle.close);
    const spreadPrice = state.spreadPts * spec.point;
    const toClose = [];

    for (let i = 0; i < state.openPositions.length; i++) {
      const pos = state.openPositions[i];
      if (evaluateStops) {
        if (pos.side === 'BUY') {
          const hitSL = pos.sl !== null && candle.low <= pos.sl;
          const hitTP = pos.tp !== null && candle.high >= pos.tp;
          if (hitSL) {
            const fill = candle.open <= pos.sl ? candle.open : pos.sl;
            toClose.push({ id: pos.id, price: fill, reason: 'SL', time: candle.time });
            continue;
          }
          if (hitTP) {
            const fill = candle.open >= pos.tp ? candle.open : pos.tp;
            toClose.push({ id: pos.id, price: fill, reason: 'TP', time: candle.time });
            continue;
          }
        } else {
          const askHigh = candle.high + spreadPrice;
          const askLow = candle.low + spreadPrice;
          const askOpen = candle.open + spreadPrice;
          const hitSL = pos.sl !== null && askHigh >= pos.sl;
          const hitTP = pos.tp !== null && askLow <= pos.tp;
          if (hitSL) {
            const fill = askOpen >= pos.sl ? askOpen : pos.sl;
            toClose.push({ id: pos.id, price: fill, reason: 'SL', time: candle.time });
            continue;
          }
          if (hitTP) {
            const fill = askOpen <= pos.tp ? askOpen : pos.tp;
            toClose.push({ id: pos.id, price: fill, reason: 'TP', time: candle.time });
            continue;
          }
        }
      }
      const { pnl, pips } = calcPosPnl(pos, candle.close, spec, spreadPrice);
      pos.floatingPnl = Number(pnl.toFixed(2));
      pos.floatingPips = Number(pips.toFixed(1));
    }

    toClose.forEach((c) => closePosition(c.id, { price: c.price, reason: c.reason, time: c.time }));
    syncAllPositionLines({ st, candle, spec, spreadPrice, digits: st.digits });
    updateEquityMetrics({ st, candle, spec, spreadPrice, digits: st.digits });
    emit('change', getStats());
  }

  function updateEquityMetrics(ctx) {
    const c = ctx || getContext();
    let floating = 0;
    if (c) {
      state.openPositions.forEach((pos) => {
        const r = calcPosPnl(pos, c.candle.close, c.spec, c.spreadPrice);
        pos.floatingPnl = Number(r.pnl.toFixed(2));
        pos.floatingPips = Number(r.pips.toFixed(1));
        floating += pos.floatingPnl;
      });
    } else {
      state.openPositions.forEach((p) => { floating += p.floatingPnl || 0; });
    }
    const equity = Number((state.balance + floating).toFixed(2));
    if (equity > state.peakEquity) state.peakEquity = equity;
    if (state.peakEquity > 0) {
      const dd = ((state.peakEquity - equity) / state.peakEquity) * 100;
      if (dd > state.maxDrawdownPct) state.maxDrawdownPct = Number(dd.toFixed(2));
    }
    return { floating: Number(floating.toFixed(2)), equity };
  }

  function getStats() {
    const { floating, equity } = updateEquityMetrics();
    const trades = state.closedTrades;
    let wins = 0, losses = 0, be = 0, grossWin = 0, grossLoss = 0;
    for (let i = 0; i < trades.length; i++) {
      const p = trades[i].pnl;
      if (p > 0.01) { wins++; grossWin += p; }
      else if (p < -0.01) { losses++; grossLoss += Math.abs(p); }
      else be++;
    }
    const total = trades.length;
    const realizedPnl = Number((state.balance - state.initialBalance).toFixed(2));
    const netPnl = Number((equity - state.initialBalance).toFixed(2));
    const returnPct = state.initialBalance > 0 ? Number(((netPnl / state.initialBalance) * 100).toFixed(2)) : 0;
    const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0;
    const profitFactor = grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : (grossWin > 0 ? 99.99 : 0);
    return {
      initialBalance: state.initialBalance,
      balance: state.balance,
      equity,
      floatingPnl: floating,
      realizedPnl,
      netPnl,
      returnPct,
      totalTrades: total,
      wins, losses, breakevens: be,
      winRate, profitFactor,
      avgWin: wins > 0 ? Number((grossWin / wins).toFixed(2)) : 0,
      avgLoss: losses > 0 ? Number((grossLoss / losses).toFixed(2)) : 0,
      maxDrawdownPct: state.maxDrawdownPct,
      lot: state.lot, slPips: state.slPips, tpPips: state.tpPips, spreadPts: state.spreadPts,
      openCount: state.openPositions.length,
      openPositions: state.openPositions.map((p) => Object.assign({}, p)),
      closedTrades: state.closedTrades.slice()
    };
  }

  function setConfig(cfg) {
    const c = cfg || {};
    if (c.lot !== undefined) state.lot = Math.max(0.01, Math.min(100, Number(c.lot) || 0.10));
    if (c.slPips !== undefined) state.slPips = Math.max(0, Number(c.slPips) || 0);
    if (c.tpPips !== undefined) state.tpPips = Math.max(0, Number(c.tpPips) || 0);
    if (c.spreadPts !== undefined) state.spreadPts = Math.max(0, Number(c.spreadPts) || 0);
    if (c.initialBalance !== undefined) {
      const nb = Math.max(100, Number(c.initialBalance) || 10000);
      if (state.closedTrades.length === 0 && state.openPositions.length === 0) {
        state.balance = nb; state.peakEquity = nb;
      }
      state.initialBalance = nb;
    }
    Object.assign(prefs, {
      initialBalance: state.initialBalance, lot: state.lot,
      slPips: state.slPips, tpPips: state.tpPips, spreadPts: state.spreadPts
    });
    savePrefs(prefs);
    emit('change', getStats());
    return { ok: true };
  }

  function resetSession(newInitialBalance) {
    clearAllChartVisuals(false);
    if (newInitialBalance !== undefined) state.initialBalance = Math.max(100, Number(newInitialBalance) || 10000);
    state.balance = state.initialBalance;
    state.peakEquity = state.initialBalance;
    state.maxDrawdownPct = 0;
    state.openPositions = [];
    state.closedTrades = [];
    state.replayMarkers = [];
    state.nextId = 1;
    syncReplayMarkers();
    emit('change', getStats());
    return { ok: true, stats: getStats() };
  }

  function exportCSV() {
    const R = getReplay();
    const fmt = R && R.fmtTimeUTC ? R.fmtTimeUTC : (t) => String(t);
    const header = 'ID,Symbol,TF,Side,Lot,EntryTime,EntryPrice,ExitTime,ExitPrice,SL,TP,Pips,PnL_USD,Reason';
    const rows = state.closedTrades.map((t) => [
      t.id, t.symbol, t.tf, t.side, t.lot.toFixed(2),
      fmt(t.entryTime), t.entryPrice, fmt(t.exitTime), t.exitPrice,
      t.sl ?? '', t.tp ?? '', t.pips, t.pnl, t.reason
    ].join(','));
    return [header].concat(rows).join('\n');
  }

  function downloadCSV() {
    if (typeof document === 'undefined' || !state.closedTrades.length) return false;
    const csv = exportCSV();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SV5_Replay_Paper_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  function bindToReplay() {
    if (state.boundReplay) return;
    const R = getReplay();
    if (!R || typeof R.on !== 'function') return;
    state.boundReplay = true;

    R.on('step', (ev) => {
      if (!ev || !ev.candle) return;
      if (ev.direction === 'forward') evaluateCandle(ev.candle, true);
      else {
        evaluateCandle(ev.candle, false);
        syncReplayMarkers();
      }
    });
    R.on('subtick', (ev) => {
      if (ev && ev.candle) evaluateCandle(ev.candle, false);
    });
    R.on('exit', () => {
      clearAllChartVisuals(true);
      emit('change', getStats());
    });
  }

  bindToReplay();

  window.SV5MT5LiveReplayPaper = {
    __loaded: true, version: 'L4-8.2',
    openOrder, closePosition, closeAllPositions, moveSLToBreakeven, modifyPosition,
    getStats, setConfig, resetSession, exportCSV, downloadCSV,
    getSymbolSpec, bindToReplay, on, off
  };
  console.log('[SV5 L4-8 Paper] Simulador Paper Replay cargado (vL4-8.2).');
})();