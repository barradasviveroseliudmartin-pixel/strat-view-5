/* ============================================================================
 * STRATVIEW-5 — PASO L4-9 (BLOQUE 2/3 FRONTEND): MOTOR MULTI-COMBO DE VENTANAS
 * Archivo: modules/sv5-l49-multi-core.js
 * Layouts: 1, 2H, 2V, 3L, 3C, 4, 6 y 8 graficos simultaneos.
 * Cero-Reparenting: #sv5-live-chart-container nunca sale del DOM (L1..L4-8 100% intactos).
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiCore && window.SV5MT5MultiCore.__loaded) return;

  const PREFS_KEY = 'sv5_l49_multi_prefs_v1';
  const VALID_TFS = ['M1', 'M2', 'M3', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];
  const LAYOUTS = {
    '1':  { id: '1',  label: '1 Gráfico',   count: 1, cols: 1, rows: 1, special: '' },
    '2H': { id: '2H', label: '2 Columnas',  count: 2, cols: 2, rows: 1, special: '' },
    '2V': { id: '2V', label: '2 Filas',     count: 2, cols: 1, rows: 2, special: '' },
    '3L': { id: '3L', label: '3 (1+2 Der)', count: 3, cols: 2, rows: 2, special: '3L' },
    '3C': { id: '3C', label: '3 Columnas',  count: 3, cols: 3, rows: 1, special: '' },
    '4':  { id: '4',  label: '4 (2×2)',     count: 4, cols: 2, rows: 2, special: '' },
    '6':  { id: '6',  label: '6 (3×2)',     count: 6, cols: 3, rows: 2, special: '' },
    '8':  { id: '8',  label: '8 (4×2)',     count: 8, cols: 4, rows: 2, special: '' }
  };
  const DEFAULT_PANES = {
    p2: { symbol: 'EURUSD', tf: 'H1',  showVol: true, showAsk: true,  barsCount: 300 },
    p3: { symbol: 'EURUSD', tf: 'H4',  showVol: true, showAsk: false, barsCount: 300 },
    p4: { symbol: 'XAUUSD', tf: 'M15', showVol: true, showAsk: true,  barsCount: 300 },
    p5: { symbol: 'GBPUSD', tf: 'M15', showVol: true, showAsk: false, barsCount: 300 },
    p6: { symbol: 'USDJPY', tf: 'M15', showVol: true, showAsk: false, barsCount: 300 },
    p7: { symbol: 'EURUSD', tf: 'M5',  showVol: true, showAsk: false, barsCount: 300 },
    p8: { symbol: 'XAUUSD', tf: 'H1',  showVol: true, showAsk: false, barsCount: 300 }
  };

  function loadPrefs() {
    const base = {
      layout: '1', lastMultiLayout: '4',
      sync: { symbol: false, tf: false, crosshair: true, time: false },
      panes: JSON.parse(JSON.stringify(DEFAULT_PANES))
    };
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') {
        if (p.layout && LAYOUTS[p.layout]) base.layout = p.layout;
        if (p.lastMultiLayout && LAYOUTS[p.lastMultiLayout] && p.lastMultiLayout !== '1') base.lastMultiLayout = p.lastMultiLayout;
        if (p.sync) {
          base.sync.symbol = Boolean(p.sync.symbol);
          base.sync.tf = Boolean(p.sync.tf);
          base.sync.crosshair = p.sync.crosshair !== false;
          base.sync.time = Boolean(p.sync.time);
        }
        if (p.panes) {
          Object.keys(DEFAULT_PANES).forEach((id) => {
            if (p.panes[id]) base.panes[id] = Object.assign({}, DEFAULT_PANES[id], p.panes[id]);
          });
        }
      }
    } catch (_) {}
    return base;
  }

  const prefs = loadPrefs();
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {} }

  let currentLayout = '1', activePaneId = 'p1', maximizedPaneId = null;
  let gridEl = null, slotP1El = null, savedContStyle = null, savedLegendStyle = null;
  let stageObserver = null, geoPending = false;
  let syncingCrosshair = false, syncingTime = false, syncingPrimaryMeta = false;
  let primaryChartHooked = null, primaryCrosshairCb = null, primaryRangeCb = null;
  let primaryLiveEventsWired = false, primaryClickWired = false, bridgeWired = false, lastPrimarySym = '', lastPrimaryTf = '';

  const panes = new Map();
  const listeners = new Map();

  function on(evt, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => off(evt, fn);
  }
  function off(evt, fn) { const s = listeners.get(evt); if (s) s.delete(fn); }
  function emit(evt, payload) {
    const s = listeners.get(evt);
    if (s) s.forEach((fn) => { try { fn(payload); } catch (e) { console.error('[SV5 L4-9 Core]', evt, e); } });
  }

  const getBridge = () => window.SV5MT5MultiBridge || null;
  const getPrimary = () => window.SV5MT5Live || null;
  const getStage = () => document.getElementById('sv5-live-chart-stage');
  const getPrimaryContainer = () => document.getElementById('sv5-live-chart-container');
  const getPrimaryLegend = () => document.getElementById('sv5-live-ohlc-legend');

  function getSidebarWidth() {
    const sb = document.getElementById('sv5-l4-sidebar');
    if (!sb) return 0;
    const st = typeof getComputedStyle === 'function' ? getComputedStyle(sb) : null;
    if (st && (st.display === 'none' || st.visibility === 'hidden')) return 0;
    return sb.offsetWidth || 44;
  }

  function getActivePaneIds(layoutId) {
    const spec = LAYOUTS[layoutId] || LAYOUTS['1'];
    const ids = [];
    for (let i = 2; i <= spec.count; i++) ids.push('p' + i);
    return ids;
  }

  function fmtPrice(v, digits) {
    if (!Number.isFinite(v)) return '--';
    return v.toFixed(Math.max(0, Math.min(Number.isFinite(digits) ? digits : 5, 8)));
  }

  function findBarAtOrBefore(bars, t) {
    if (!bars || !bars.length || !Number.isFinite(t)) return null;
    let lo = 0, hi = bars.length - 1, best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (bars[mid].time <= t) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return best >= 0 ? bars[best] : bars[0];
  }

  function resizePrimaryChart(w, h) {
    const live = getPrimary();
    const ch = live && live.getChart ? live.getChart() : null;
    if (ch && ch.resize && w > 20 && h > 20) { try { ch.resize(Math.floor(w), Math.floor(h)); } catch (_) {} }
    try { if (window.SV5MT5LiveIndicators && window.SV5MT5LiveIndicators.redraw) window.SV5MT5LiveIndicators.redraw(); } catch (_) {}
    try { if (window.SV5DrawingSurface && window.SV5DrawingSurface.requestRender) window.SV5DrawingSurface.requestRender(); } catch (_) {}
  }

  function snapshotPrimaryStyles() {
    const cont = getPrimaryContainer();
    if (cont && !savedContStyle) {
      savedContStyle = {
        left: cont.style.left, top: cont.style.top, right: cont.style.right, bottom: cont.style.bottom,
        marginLeft: cont.style.marginLeft,
        marginLeftPriority: cont.style.getPropertyPriority ? cont.style.getPropertyPriority('margin-left') : '',
        overflow: cont.style.overflow,
        width: cont.style.width, height: cont.style.height, zIndex: cont.style.zIndex, visibility: cont.style.visibility
      };
    }
    const leg = getPrimaryLegend();
    if (leg && !savedLegendStyle) {
      savedLegendStyle = { left: leg.style.left, top: leg.style.top, maxWidth: leg.style.maxWidth, visibility: leg.style.visibility };
    }
  }

  function restorePrimaryStyles() {
    const cont = getPrimaryContainer();
    if (cont && savedContStyle) {
      ['left', 'top', 'right', 'bottom', 'overflow', 'width', 'height', 'zIndex', 'visibility'].forEach((k) => {
        cont.style[k] = savedContStyle[k];
      });
      if (savedContStyle.marginLeft) {
        if (cont.style.setProperty) cont.style.setProperty('margin-left', savedContStyle.marginLeft, savedContStyle.marginLeftPriority || '');
        else cont.style.marginLeft = savedContStyle.marginLeft;
      } else {
        if (cont.style.removeProperty) cont.style.removeProperty('margin-left');
        else cont.style.marginLeft = '';
      }
      savedContStyle = null;
    }
    const leg = getPrimaryLegend();
    if (leg && savedLegendStyle) {
      Object.keys(savedLegendStyle).forEach((k) => { leg.style[k] = savedLegendStyle[k]; });
      savedLegendStyle = null;
    }
    const stage = getStage();
    if (stage && cont) {
      const r = cont.getBoundingClientRect();
      resizePrimaryChart(r.width || (stage.clientWidth - getSidebarWidth()), r.height || stage.clientHeight);
    }
    try { window.dispatchEvent(new Event('resize')); } catch (_) {}
  }

  function updatePrimaryGeometry() {
    if (currentLayout === '1' || !gridEl) return;
    const stage = getStage(), cont = getPrimaryContainer();
    if (!stage || !cont) return;

    const sbW = getSidebarWidth();
    gridEl.style.left = sbW + 'px';
    const stageRect = stage.getBoundingClientRect();
    const leg = getPrimaryLegend();

    if (maximizedPaneId && maximizedPaneId !== 'p1') {
      cont.style.visibility = 'hidden';
      if (leg) leg.style.visibility = 'hidden';
    } else if (maximizedPaneId === 'p1') {
      const w = Math.max(100, stageRect.width - sbW), h = Math.max(100, stageRect.height);
      if (cont.style.setProperty) cont.style.setProperty('margin-left', '0px', 'important');
      else cont.style.marginLeft = '0px';
      Object.assign(cont.style, { visibility: 'visible', left: sbW + 'px', top: '0px', right: 'auto', bottom: 'auto', overflow: 'hidden', width: w + 'px', height: h + 'px', zIndex: '2' });
      if (leg) Object.assign(leg.style, { visibility: 'visible', left: (sbW + 10) + 'px', top: '6px', maxWidth: Math.max(160, w - 95) + 'px' });
      resizePrimaryChart(w, h);
    } else if (slotP1El) {
      const sr = slotP1El.getBoundingClientRect();
      const left = Math.max(sbW, Math.round(sr.left - stageRect.left));
      const top = Math.max(0, Math.round(sr.top - stageRect.top));
      const w = Math.max(80, Math.round(sr.width)), h = Math.max(80, Math.round(sr.height));
      if (cont.style.setProperty) cont.style.setProperty('margin-left', '0px', 'important');
      else cont.style.marginLeft = '0px';
      Object.assign(cont.style, { visibility: 'visible', left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto', overflow: 'hidden', width: w + 'px', height: h + 'px', zIndex: '2' });
      if (leg) Object.assign(leg.style, { visibility: 'visible', left: (left + 8) + 'px', top: (top + 6) + 'px', maxWidth: Math.max(120, w - 90) + 'px' });
      resizePrimaryChart(w, h);
    }

    panes.forEach((pane) => {
      if (!pane.chart || !pane.bodyEl) return;
      const br = pane.bodyEl.getBoundingClientRect();
      if (br.width > 20 && br.height > 20) {
        try { pane.chart.resize(Math.floor(br.width), Math.floor(br.height)); } catch (_) {}
        emit('pane_resized', { paneId: pane.id, width: Math.floor(br.width), height: Math.floor(br.height) });
      }
    });
  }

  function scheduleGeometrySync() {
    if (geoPending) return;
    geoPending = true;
    const sched = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame : (cb) => setTimeout(cb, 16);
    sched(() => { geoPending = false; updatePrimaryGeometry(); });
  }

  function ensureStageObserver() {
    const stage = getStage();
    if (!stage || stageObserver || typeof ResizeObserver === 'undefined') return;
    stageObserver = new ResizeObserver(() => { if (currentLayout !== '1') scheduleGeometrySync(); });
    stageObserver.observe(stage);
  }

  function updatePaneHud(pane, bar, tick) {
    if (!pane || !pane.hudEl) return;
    if (!bar) { pane.hudEl.textContent = pane.statusText || 'Cargando...'; return; }
    const d = pane.digits;
    const col = bar.close >= bar.open ? '#4ade80' : '#f87171';
    const spr = tick && Number.isFinite(tick.spreadPts) ? ` · SPR ${tick.spreadPts}` : '';
    pane.hudEl.innerHTML =
      `<span style="color:#94a3b8">O</span> ${fmtPrice(bar.open, d)} ` +
      `<span style="color:#94a3b8">H</span> ${fmtPrice(bar.high, d)} ` +
      `<span style="color:#94a3b8">L</span> ${fmtPrice(bar.low, d)} ` +
      `<span style="color:#94a3b8">C</span> <b style="color:${col}">${fmtPrice(bar.close, d)}</b>` +
      `<span style="color:#64748b">${spr}</span>`;
  }

  function updateAskLine(pane, askPrice) {
    if (!pane || !pane.candleSeries) return;
    const cfg = prefs.panes[pane.id] || DEFAULT_PANES[pane.id];
    const want = Boolean(cfg && cfg.showAsk) && Number.isFinite(askPrice) && askPrice > 0;
    if (!want) {
      if (pane.askLine) { try { pane.candleSeries.removePriceLine(pane.askLine); } catch (_) {} pane.askLine = null; }
      return;
    }
    if (!pane.askLine) {
      try {
        pane.askLine = pane.candleSeries.createPriceLine({
          price: askPrice, color: '#f59e0b', lineWidth: 1,
          lineStyle: (window.LightweightCharts && window.LightweightCharts.LineStyle) ? window.LightweightCharts.LineStyle.Dashed : 2,
          axisLabelVisible: true, title: 'ASK'
        });
      } catch (_) {}
    } else if (pane.askLine.applyOptions) {
      try { pane.askLine.applyOptions({ price: askPrice }); } catch (_) {}
    }
  }

  function syncCrosshairFrom(sourceId, targetTime) {
    if (!prefs.sync.crosshair || syncingCrosshair) return;
    syncingCrosshair = true;
    try {
      if (sourceId !== 'p1') {
        const live = getPrimary();
        const ch1 = live && live.getChart ? live.getChart() : null;
        const s1 = live && live.getCandleSeries ? live.getCandleSeries() : null;
        if (ch1 && s1) {
          if (Number.isFinite(targetTime)) {
            const b1 = findBarAtOrBefore(live.getCandles ? live.getCandles() : [], targetTime);
            if (b1 && ch1.setCrosshairPosition) { try { ch1.setCrosshairPosition(b1.close, b1.time, s1); } catch (_) {} }
          } else if (ch1.clearCrosshairPosition) {
            try { ch1.clearCrosshairPosition(); } catch (_) {}
          }
        }
      }
      panes.forEach((pane, pid) => {
        if (pid === sourceId || !pane.chart || !pane.candleSeries) return;
        if (Number.isFinite(targetTime)) {
          const b = findBarAtOrBefore(pane.bars, targetTime);
          if (b && pane.chart.setCrosshairPosition) { try { pane.chart.setCrosshairPosition(b.close, b.time, pane.candleSeries); } catch (_) {} }
        } else if (pane.chart.clearCrosshairPosition) {
          try { pane.chart.clearCrosshairPosition(); } catch (_) {}
        }
      });
    } finally { syncingCrosshair = false; }
  }

  function syncTimeRangeFrom(sourceId, range) {
    if (!prefs.sync.time || syncingTime || !range || !Number.isFinite(range.from) || !Number.isFinite(range.to) || range.from >= range.to) return;
    syncingTime = true;
    try {
      if (sourceId !== 'p1') {
        const live = getPrimary();
        const ch1 = live && live.getChart ? live.getChart() : null;
        if (ch1 && ch1.timeScale) { try { ch1.timeScale().setVisibleRange(range); } catch (_) {} }
      }
      panes.forEach((pane, pid) => {
        if (pid === sourceId || !pane.chart || !pane.bars || pane.bars.length < 2) return;
        try { pane.chart.timeScale().setVisibleRange(range); } catch (_) {}
      });
    } finally { syncingTime = false; }
  }

  function hookPrimaryChartSync() {
    const live = getPrimary();
    const ch1 = live && live.getChart ? live.getChart() : null;
    if (!ch1 || ch1 === primaryChartHooked) return;
    if (primaryChartHooked) {
      try { if (primaryCrosshairCb) primaryChartHooked.unsubscribeCrosshairMove(primaryCrosshairCb); } catch (_) {}
      try { if (primaryRangeCb && primaryChartHooked.timeScale) primaryChartHooked.timeScale().unsubscribeVisibleTimeRangeChange(primaryRangeCb); } catch (_) {}
    }
    primaryChartHooked = ch1;
    primaryCrosshairCb = (param) => {
      if (currentLayout === '1' || syncingCrosshair) return;
      syncCrosshairFrom('p1', param && typeof param.time === 'number' ? param.time : NaN);
    };
    primaryRangeCb = (range) => {
      if (currentLayout === '1' || syncingTime) return;
      syncTimeRangeFrom('p1', range);
    };
    try { ch1.subscribeCrosshairMove(primaryCrosshairCb); } catch (_) {}
    try { if (ch1.timeScale) ch1.timeScale().subscribeVisibleTimeRangeChange(primaryRangeCb); } catch (_) {}
  }

  function triggerPrimarySymbolTf(symbol, tf) {
    if (syncingPrimaryMeta) return;
    syncingPrimaryMeta = true;
    try {
      if (symbol) {
        const inp = document.getElementById('sv5-live-symbol-input');
        const btn = document.getElementById('sv5-live-go-sym-btn');
        if (inp && inp.value.trim().toUpperCase() !== symbol.toUpperCase()) { inp.value = symbol; if (btn) btn.click(); }
      }
      if (tf) {
        const tfBar = document.getElementById('sv5-live-tf-bar');
        if (tfBar) {
          const btns = tfBar.querySelectorAll('button');
          for (let i = 0; i < btns.length; i++) {
            if ((btns[i].textContent || '').trim().toUpperCase() === tf.toUpperCase()) { btns[i].click(); break; }
          }
        }
      }
    } finally { setTimeout(() => { syncingPrimaryMeta = false; }, 120); }
  }

  function wirePrimaryClick() {
    if (primaryClickWired) return;
    const cont = getPrimaryContainer();
    if (!cont || !cont.addEventListener) return;
    primaryClickWired = true;
    cont.addEventListener('mousedown', () => {
      if (currentLayout !== '1' && activePaneId !== 'p1') setActivePane('p1');
    });
  }

  function wirePrimaryLiveEvents() {
    wirePrimaryClick();
    if (primaryLiveEventsWired) return;
    const live = getPrimary();
    if (!live || !live.on) return;
    primaryLiveEventsWired = true;
    const onChange = () => {
      const st = live.getState ? live.getState() : null;
      if (!st) return;
      hookPrimaryChartSync();
      const sym = String(st.symbol || '').trim(), tf = String(st.tf || '').trim().toUpperCase();
      const symChanged = sym && sym !== lastPrimarySym, tfChanged = tf && tf !== lastPrimaryTf;
      lastPrimarySym = sym; lastPrimaryTf = tf;
      if (currentLayout === '1' || syncingPrimaryMeta) return;
      if (prefs.sync.symbol && symChanged) syncAllSecondaryField('symbol', sym);
      if (prefs.sync.tf && tfChanged) syncAllSecondaryField('tf', tf);
    };
    live.on('status', onChange);
    live.on('candles_changed', onChange);
  }

  function syncAllSecondaryField(field, val) {
    const br = getBridge();
    getActivePaneIds(currentLayout).forEach((pid) => {
      const cfg = prefs.panes[pid];
      if (!cfg || cfg[field] === val) return;
      cfg[field] = val;
      const pane = panes.get(pid);
      if (pane) {
        if (field === 'symbol' && pane.symInput) pane.symInput.value = val;
        if (field === 'tf' && pane.tfSelect) pane.tfSelect.value = val;
        setPaneStatus(pane, `Cargando ${cfg.symbol} ${cfg.tf}...`);
      }
      if (br) br.subscribePane(pid, cfg.symbol, cfg.tf, cfg.barsCount);
    });
    savePrefs(); emitState();
  }

  function setPaneStatus(pane, msg, isErr) {
    if (!pane) return;
    pane.statusText = msg || '';
    if (pane.overlayEl) {
      pane.overlayEl.textContent = msg || '';
      pane.overlayEl.style.display = msg ? 'flex' : 'none';
      pane.overlayEl.style.color = isErr ? '#fca5a5' : '#94a3b8';
    }
  }

  function createSecondaryPane(pid, indexNum) {
    const cfg = prefs.panes[pid] || Object.assign({}, DEFAULT_PANES[pid] || DEFAULT_PANES.p2);
    prefs.panes[pid] = cfg;

    const cell = document.createElement('div');
    cell.className = 'sv5-l49-cell'; cell.dataset.paneId = pid;
    const header = document.createElement('div'); header.className = 'sv5-l49-pane-hdr';
    const badge = document.createElement('span'); badge.className = 'sv5-l49-pane-num'; badge.textContent = '#' + indexNum;

    const symInput = document.createElement('input');
    symInput.type = 'text'; symInput.className = 'sv5-l49-sym-inp'; symInput.value = cfg.symbol;
    symInput.setAttribute('list', 'sv5-l49-symbols-datalist'); symInput.title = 'Símbolo MT5 (Enter para cargar)';

    const tfSelect = document.createElement('select'); tfSelect.className = 'sv5-l49-tf-sel';
    VALID_TFS.forEach((tf) => {
      const opt = document.createElement('option'); opt.value = tf; opt.textContent = tf;
      if (tf === cfg.tf) opt.selected = true;
      tfSelect.appendChild(opt);
    });

    const hudEl = document.createElement('div'); hudEl.className = 'sv5-l49-pane-hud'; hudEl.textContent = 'Conectando...';
    const mkBtn = (txt, cls, title) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = txt; b.title = title; return b;
    };
    const volBtn = mkBtn('V', 'sv5-l49-mini-btn' + (cfg.showVol ? ' is-on' : ''), 'Volumen (<TICKVOL>)');
    const askBtn = mkBtn('A', 'sv5-l49-mini-btn' + (cfg.showAsk ? ' is-on' : ''), 'Línea Ask');
    const maxBtn = mkBtn('⛶', 'sv5-l49-mini-btn sv5-l49-max-btn', 'Maximizar / Restaurar (Esc)');
    header.append(badge, symInput, tfSelect, hudEl, volBtn, askBtn, maxBtn);

    const bodyEl = document.createElement('div'); bodyEl.className = 'sv5-l49-pane-body';
    const overlayEl = document.createElement('div'); overlayEl.className = 'sv5-l49-pane-overlay';
    overlayEl.textContent = `Cargando ${cfg.symbol} ${cfg.tf}...`;
    bodyEl.appendChild(overlayEl);
    cell.append(header, bodyEl);

    const pane = {
      id: pid, index: indexNum, cellEl: cell, headerEl: header, bodyEl, overlayEl, hudEl, symInput, tfSelect,
      volBtn, askBtn, maxBtn, chart: null, candleSeries: null, volSeries: null, askLine: null,
      bars: [], digits: 5, statusText: ''
    };

    if (window.LightweightCharts && window.LightweightCharts.createChart) {
      const LWC = window.LightweightCharts;
      const chart = LWC.createChart(bodyEl, {
        width: 320, height: 200,
        layout: { background: { type: LWC.ColorType ? LWC.ColorType.Solid : 'solid', color: '#0b101d' }, textColor: '#94a3b8', fontSize: 11 },
        grid: { vertLines: { color: 'rgba(148,163,184,0.06)' }, horzLines: { color: 'rgba(148,163,184,0.06)' } },
        crosshair: { mode: LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0 },
        rightPriceScale: { borderColor: '#1e293b', scaleMargins: { top: 0.08, bottom: 0.16 } },
        timeScale: { borderColor: '#1e293b', timeVisible: true, secondsVisible: false, rightOffset: 6 }
      });
      const candleSeries = chart.addCandlestickSeries({
        upColor: '#22c55e', downColor: '#ef4444', borderUpColor: '#22c55e',
        borderDownColor: '#ef4444', wickUpColor: '#22c55e', wickDownColor: '#ef4444'
      });
      const volSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: '', visible: Boolean(cfg.showVol) });
      try { volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } }); } catch (_) {}

      chart.subscribeCrosshairMove((param) => {
        if (syncingCrosshair) return;
        const t = param && typeof param.time === 'number' ? param.time : NaN;
        if (Number.isFinite(t)) { const b = findBarAtOrBefore(pane.bars, t); if (b) updatePaneHud(pane, b, null); }
        else if (pane.bars.length) updatePaneHud(pane, pane.bars[pane.bars.length - 1], null);
        syncCrosshairFrom(pid, t);
      });
      if (chart.timeScale) chart.timeScale().subscribeVisibleTimeRangeChange((r) => { if (!syncingTime) syncTimeRangeFrom(pid, r); });
      pane.chart = chart; pane.candleSeries = candleSeries; pane.volSeries = volSeries;
    }

    cell.addEventListener('mousedown', () => setActivePane(pid));
    const commitSymbol = () => {
      const nextSym = symInput.value.trim().toUpperCase().replace(/\//g, '');
      if (!nextSym) { symInput.value = cfg.symbol; return; }
      symInput.value = nextSym;
      if (nextSym !== cfg.symbol) setPaneConfig(pid, { symbol: nextSym }, true);
    };
    symInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commitSymbol(); symInput.blur(); } });
    symInput.addEventListener('blur', commitSymbol);
    tfSelect.addEventListener('change', () => setPaneConfig(pid, { tf: tfSelect.value }, true));
    volBtn.addEventListener('click', () => {
      cfg.showVol = !cfg.showVol; volBtn.classList.toggle('is-on', cfg.showVol);
      if (pane.volSeries) { try { pane.volSeries.applyOptions({ visible: cfg.showVol }); } catch (_) {} }
      savePrefs();
    });
    askBtn.addEventListener('click', () => {
      cfg.showAsk = !cfg.showAsk; askBtn.classList.toggle('is-on', cfg.showAsk);
      const d = getBridge() ? getBridge().getPaneData(pid) : null;
      updateAskLine(pane, cfg.showAsk && d && d.tick ? d.tick.ask : NaN);
      savePrefs();
    });
    maxBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleMaximize(pid); });
    return pane;
  }

  function destroyPane(pid) {
    const pane = panes.get(pid);
    if (!pane) return;
    emit('pane_destroyed', { paneId: pid });
    if (pane.chart && pane.chart.remove) { try { pane.chart.remove(); } catch (_) {} }
    if (pane.cellEl && pane.cellEl.parentNode) pane.cellEl.parentNode.removeChild(pane.cellEl);
    panes.delete(pid);
  }

  function destroyAllSecondary() {
    Array.from(panes.keys()).forEach(destroyPane);
    if (gridEl && gridEl.parentNode) gridEl.parentNode.removeChild(gridEl);
    gridEl = null; slotP1El = null; maximizedPaneId = null;
    const br = getBridge(); if (br) br.clearAll();
  }

  function applyPaneData(ev) {
    const pane = panes.get(ev.paneId);
    if (!pane) return;
    if (!ev.ok) { setPaneStatus(pane, ev.error || 'Error cargando símbolo', true); updatePaneHud(pane, null, null); return; }

    pane.digits = Number.isFinite(ev.digits) ? ev.digits : 5;
    pane.bars = Array.isArray(ev.bars) ? ev.bars.slice() : [];
    if (pane.symInput && ev.symbol) { pane.symInput.value = ev.symbol; if (prefs.panes[pane.id]) prefs.panes[pane.id].symbol = ev.symbol; }
    if (pane.candleSeries) {
      try { pane.candleSeries.applyOptions({ priceFormat: { type: 'price', precision: pane.digits, minMove: Math.pow(10, -pane.digits) } }); } catch (_) {}
      try { pane.candleSeries.setData(pane.bars); } catch (_) {}
    }
    if (pane.volSeries) {
      try { pane.volSeries.setData(pane.bars.map((b) => ({ time: b.time, value: b.volume || 0, color: b.close >= b.open ? 'rgba(34,197,94,0.32)' : 'rgba(239,68,68,0.32)' }))); } catch (_) {}
    }
    if (pane.chart) {
      try {
        const ps = pane.chart.priceScale ? pane.chart.priceScale('right') : null;
        if (ps && ps.applyOptions) ps.applyOptions({ autoScale: true });
      } catch (_) {}
      try {
        const ts = pane.chart.timeScale ? pane.chart.timeScale() : null;
        if (ts && ts.scrollToRealTime) ts.scrollToRealTime();
      } catch (_) {}
    }
    if (ev.tick && Number.isFinite(ev.tick.ask)) updateAskLine(pane, ev.tick.ask);
    setPaneStatus(pane, '', false);
    updatePaneHud(pane, pane.bars.length ? pane.bars[pane.bars.length - 1] : null, ev.tick ? { spreadPts: ev.tick.spread_pts } : null);
    emit('pane_data', { paneId: pane.id, symbol: (prefs.panes[pane.id] && prefs.panes[pane.id].symbol) || ev.symbol || '', tf: (prefs.panes[pane.id] && prefs.panes[pane.id].tf) || '', bars: pane.bars, digits: pane.digits });
    scheduleGeometrySync();
  }

  function applyPaneTick(ev) {
    const pane = panes.get(ev.paneId);
    if (!pane || !ev.bar) return;
    const b = ev.bar, len = pane.bars.length;
    if (!len) pane.bars.push(b);
    else if (pane.bars[len - 1].time === b.time) pane.bars[len - 1] = b;
    else if (b.time > pane.bars[len - 1].time) { pane.bars.push(b); if (pane.bars.length > 2500) pane.bars.splice(0, pane.bars.length - 2500); }
    if (pane.candleSeries) { try { pane.candleSeries.update(b); } catch (_) {} }
    if (pane.volSeries) { try { pane.volSeries.update({ time: b.time, value: b.volume || 0, color: b.close >= b.open ? 'rgba(34,197,94,0.32)' : 'rgba(239,68,68,0.32)' }); } catch (_) {} }
    if (Number.isFinite(ev.ask)) updateAskLine(pane, ev.ask);
    updatePaneHud(pane, b, { spreadPts: ev.spreadPts });
    emit('pane_tick', { paneId: pane.id, bar: b, bars: pane.bars, symbol: (prefs.panes[pane.id] && prefs.panes[pane.id].symbol) || '', tf: (prefs.panes[pane.id] && prefs.panes[pane.id].tf) || '', ask: ev.ask, bid: ev.bid, spreadPts: ev.spreadPts });
  }

  function wireBridgeEvents() {
    if (bridgeWired) return;
    const br = getBridge();
    if (!br) return;
    bridgeWired = true;
    br.on('pane_data', applyPaneData);
    br.on('pane_tick', applyPaneTick);
    br.on('status', (st) => {
      if (!st.connected && currentLayout !== '1') {
        panes.forEach((p) => { if (!p.bars.length) setPaneStatus(p, st.error || 'Reconectando Puente MT5...', true); });
      }
      emit('bridge_status', st);
    });
    br.on('bridge_legacy', () => {
      panes.forEach((p) => setPaneStatus(p, 'Actualiza sv5_mt5_bridge.py a v1.1 para Multi-Combo', true));
    });
  }

  function applyGridTemplate(layoutId) {
    if (!gridEl) return;
    const spec = LAYOUTS[layoutId] || LAYOUTS['1'];
    gridEl.style.gridTemplateColumns = `repeat(${spec.cols}, minmax(0, 1fr))`;
    gridEl.style.gridTemplateRows = `repeat(${spec.rows}, minmax(0, 1fr))`;
    if (slotP1El) slotP1El.style.gridRow = spec.special === '3L' ? '1 / span 2' : '';
  }

  function applyMaximizeVisuals() {
    if (!gridEl) return;
    panes.forEach((pane, pid) => {
      const isMax = maximizedPaneId === pid;
      pane.cellEl.classList.toggle('sv5-l49-maximized', isMax);
      pane.cellEl.style.display = (maximizedPaneId && !isMax) ? 'none' : 'flex';
      if (pane.maxBtn) pane.maxBtn.textContent = isMax ? '❐' : '⛶';
    });
    if (slotP1El) {
      const p1Btn = slotP1El.querySelector('.sv5-l49-p1-max');
      if (p1Btn) p1Btn.textContent = maximizedPaneId === 'p1' ? '❐' : '⛶';
      slotP1El.classList.toggle('sv5-l49-p1-is-max', maximizedPaneId === 'p1');
    }
    scheduleGeometrySync(); emitState();
  }

  function setActivePane(pid) {
    activePaneId = pid || 'p1';
    if (slotP1El) slotP1El.classList.toggle('is-active', activePaneId === 'p1');
    panes.forEach((p, id) => p.cellEl.classList.toggle('is-active', id === activePaneId));
    emitState();
  }

  function setLayout(layoutId) {
    const nextId = LAYOUTS[layoutId] ? layoutId : '1';
    const stage = getStage();
    if (!stage) return getState();
    wireBridgeEvents(); wirePrimaryLiveEvents(); hookPrimaryChartSync(); ensureStageObserver();

    if (nextId === '1') {
      currentLayout = '1'; prefs.layout = '1'; savePrefs();
      destroyAllSecondary(); restorePrimaryStyles(); emitState();
      return getState();
    }

    snapshotPrimaryStyles();
    currentLayout = nextId; maximizedPaneId = null; prefs.layout = nextId; prefs.lastMultiLayout = nextId; savePrefs();

    if (!gridEl) {
      gridEl = document.createElement('div');
      gridEl.id = 'sv5-l49-grid'; gridEl.className = 'sv5-l49-grid';
      slotP1El = document.createElement('div');
      slotP1El.id = 'sv5-l49-slot-p1'; slotP1El.className = 'sv5-l49-slot-p1 is-active';
      slotP1El.innerHTML =
        '<div class="sv5-l49-p1-badge"><span>#1 MAESTRO</span>' +
        '<button type="button" class="sv5-l49-mini-btn sv5-l49-p1-max" title="Maximizar / Restaurar Panel #1">⛶</button></div>';
      const p1MaxBtn = slotP1El.querySelector('.sv5-l49-p1-max');
      if (p1MaxBtn) p1MaxBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleMaximize('p1'); });
      gridEl.appendChild(slotP1El);
      stage.appendChild(gridEl);
    }

    applyGridTemplate(nextId);
    const neededIds = getActivePaneIds(nextId), neededSet = new Set(neededIds);
    Array.from(panes.keys()).forEach((pid) => { if (!neededSet.has(pid)) destroyPane(pid); });

    const channels = [];
    neededIds.forEach((pid, idx) => {
      if (!panes.has(pid)) {
        const p = createSecondaryPane(pid, idx + 2);
        panes.set(pid, p);
        gridEl.appendChild(p.cellEl);
        emit('pane_created', { paneId: pid, index: idx + 2 });
      }
      const cfg = prefs.panes[pid];
      channels.push({ paneId: pid, symbol: cfg.symbol, tf: cfg.tf, count: cfg.barsCount || 300 });
    });

    const br = getBridge();
    if (br) { br.setPanes(channels); br.requestSymbols('', false); }
    applyMaximizeVisuals(); scheduleGeometrySync(); setTimeout(scheduleGeometrySync, 90); emitState();
    return getState();
  }

  function setPaneConfig(pid, patch, propagateSync) {
    if (!pid || !prefs.panes[pid] || !patch) return false;
    const cfg = prefs.panes[pid];
    const nextSym = patch.symbol ? String(patch.symbol).trim().toUpperCase().replace(/\//g, '') : '';
    const nextTf = patch.tf ? String(patch.tf).toUpperCase() : '';
    const symChanged = Boolean(nextSym && nextSym !== cfg.symbol);
    const tfChanged = Boolean(nextTf && VALID_TFS.includes(nextTf) && nextTf !== cfg.tf);

    if (nextSym) cfg.symbol = nextSym;
    if (nextTf && VALID_TFS.includes(nextTf)) cfg.tf = nextTf;
    if (typeof patch.showVol === 'boolean') cfg.showVol = patch.showVol;
    if (typeof patch.showAsk === 'boolean') cfg.showAsk = patch.showAsk;

    const pane = panes.get(pid);
    if (pane) {
      if (pane.symInput) pane.symInput.value = cfg.symbol;
      if (pane.tfSelect) pane.tfSelect.value = cfg.tf;
      if (symChanged || tfChanged) setPaneStatus(pane, `Cargando ${cfg.symbol} ${cfg.tf}...`, false);
    }
    const br = getBridge();
    if (br && (symChanged || tfChanged)) br.subscribePane(pid, cfg.symbol, cfg.tf, cfg.barsCount || 300);

    if (propagateSync) {
      if (symChanged && prefs.sync.symbol) { syncAllSecondaryField('symbol', cfg.symbol); triggerPrimarySymbolTf(cfg.symbol, null); }
      if (tfChanged && prefs.sync.tf) { syncAllSecondaryField('tf', cfg.tf); triggerPrimarySymbolTf(null, cfg.tf); }
    }
    savePrefs(); emitState(); return true;
  }

  function setSync(key, val) {
    if (!Object.prototype.hasOwnProperty.call(prefs.sync, key)) return getSync();
    prefs.sync[key] = Boolean(val); savePrefs();
    if (currentLayout !== '1' && prefs.sync[key] && (key === 'symbol' || key === 'tf')) syncFromPrimary(key);
    emitState(); return getSync();
  }

  function syncFromPrimary(onlyField) {
    const live = getPrimary();
    const st = live && live.getState ? live.getState() : null;
    if (!st) return;
    if ((!onlyField || onlyField === 'symbol') && st.symbol) syncAllSecondaryField('symbol', String(st.symbol));
    if ((!onlyField || onlyField === 'tf') && st.tf) syncAllSecondaryField('tf', String(st.tf).toUpperCase());
  }

  function toggleMaximize(pid) {
    if (currentLayout === '1') return null;
    maximizedPaneId = maximizedPaneId === pid ? null : pid;
    applyMaximizeVisuals();
    return maximizedPaneId;
  }

  function clearMaximize() { if (maximizedPaneId) { maximizedPaneId = null; applyMaximizeVisuals(); } }

  function applyPreset(presetName) {
    const live = getPrimary();
    const sym = (live && live.getState && live.getState().symbol) || 'EURUSD';
    if (presetName === 'mtf4') {
      Object.assign(prefs.panes.p2, { symbol: sym, tf: 'M5' });
      Object.assign(prefs.panes.p3, { symbol: sym, tf: 'H1' });
      Object.assign(prefs.panes.p4, { symbol: sym, tf: 'H4' });
      setLayout('4');
    } else if (presetName === 'majors4') {
      Object.assign(prefs.panes.p2, { symbol: 'GBPUSD', tf: 'M15' });
      Object.assign(prefs.panes.p3, { symbol: 'XAUUSD', tf: 'M15' });
      Object.assign(prefs.panes.p4, { symbol: 'USDJPY', tf: 'M15' });
      setLayout('4');
    } else if (presetName === 'desk6') {
      Object.assign(prefs.panes.p2, { symbol: sym, tf: 'H1' });
      Object.assign(prefs.panes.p3, { symbol: sym, tf: 'H4' });
      Object.assign(prefs.panes.p4, { symbol: 'XAUUSD', tf: 'M15' });
      Object.assign(prefs.panes.p5, { symbol: 'GBPUSD', tf: 'M15' });
      Object.assign(prefs.panes.p6, { symbol: 'USDJPY', tf: 'M15' });
      setLayout('6');
    }
    savePrefs(); emitState();
  }

  const getSync = () => Object.assign({}, prefs.sync);
  function getState() {
    return {
      layout: currentLayout, layoutSpec: LAYOUTS[currentLayout] || LAYOUTS['1'],
      lastMultiLayout: prefs.lastMultiLayout, activePaneId, maximizedPaneId,
      sync: getSync(), paneCount: (LAYOUTS[currentLayout] || LAYOUTS['1']).count,
      panes: JSON.parse(JSON.stringify(prefs.panes))
    };
  }
  function emitState() { emit('state', getState()); }

  function getPaneRuntime(pid) {
    const p = panes.get(pid);
    if (!p) return null;
    const cfg = prefs.panes[pid] || {};
    return {
      id: p.id, index: p.index, cellEl: p.cellEl, headerEl: p.headerEl, bodyEl: p.bodyEl,
      volBtn: p.volBtn, chart: p.chart, candleSeries: p.candleSeries, volSeries: p.volSeries,
      bars: p.bars, digits: p.digits, symbol: cfg.symbol || '', tf: cfg.tf || ''
    };
  }

  window.SV5MT5MultiCore = {
    __loaded: true, version: 'L4-9.2', LAYOUTS, VALID_TFS,
    getState, getLayout: () => currentLayout, getActivePaneIds: () => getActivePaneIds(currentLayout),
    getPaneRuntime, setLayout, getSync, setSync,
    setPaneConfig, setActivePane, toggleMaximize, clearMaximize, syncFromPrimary,
    refreshLayoutGeometry: scheduleGeometrySync, applyPreset, destroyAllSecondary, on, off
  };
  console.log('[SV5 L4-9 Core] Motor Multi-Combo 1/2/3/4/6/8 cargado (vL4-9.2).');
})();