/* ============================================================================
 * STRATVIEW-5 — FASE L5 / PASO L5-1: INDICADORES TV OPCIONALES EN MULTI-COMBO
 * Archivo: modules/sv5-l51-multi-indicators.js
 * Monta/quita Indicadores TV (de SV5ScriptFolders) de forma manual y opcional
 * en cualquier ventana secundaria (#2..#8) o en TODAS (#1..#8) al mismo tiempo,
 * compilando cada ventana con sus propias velas reales. 0% CPU en vacias.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiIndicators && window.SV5MT5MultiIndicators.__loaded) return;

  const STYLE_ID = 'sv5-l51-style';
  const MODAL_ID = 'sv5-l51-picker-backdrop';
  const PREFS_KEY = 'sv5_l51_multi_ind_v1';
  const SHARED_INPUTS_KEY = 'sv5_ind_inputs_v1';

  const CSS_TEXT = `
    .sv5-l51-fx-btn { height: 19px; min-width: 24px; padding: 0 5px; border-radius: 4px; border: 1px solid #334155; background: #1e293b; color: #cbd5e1; font-size: 10px; font-weight: 800; cursor: pointer; flex-shrink: 0; display: inline-flex; align-items: center; gap: 3px; }
    .sv5-l51-fx-btn:hover { border-color: #f59e0b; color: #fde047; background: #292524; }
    .sv5-l51-fx-btn.has-ind { background: rgba(245,158,11,0.2); border-color: #f59e0b; color: #fde047; }
    .sv5-l51-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
    .sv5-l51-tables-host { position: absolute; inset: 0; pointer-events: none; z-index: 4; overflow: hidden; }
    .sv5-l51-tbl-box { position: absolute; background: rgba(15,23,42,0.88); border: 1px solid rgba(56,189,248,0.35); border-radius: 6px; padding: 3px 5px; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 9.5px; color: #e2e8f0; backdrop-filter: blur(4px); max-width: 65%; max-height: 55%; overflow: hidden; }
    .sv5-l51-tbl-title { font-size: 9.5px; font-weight: 700; color: #7dd3fc; margin-bottom: 2px; border-bottom: 1px solid rgba(148,163,184,0.2); padding-bottom: 1px; }
    .sv5-l51-tbl-box table { border-collapse: collapse; width: 100%; }
    .sv5-l51-tbl-box td { padding: 1px 4px; border: 1px solid rgba(51,65,85,0.45); white-space: nowrap; font-size: 9.5px; line-height: 1.25; }
    #${MODAL_ID} { position: fixed; inset: 0; z-index: 9650; background: rgba(2,6,23,0.72); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; }
    .sv5-l51-modal { width: min(560px, 94vw); max-height: 82vh; display: flex; flex-direction: column; background: #0f172a; border: 1px solid #334155; border-radius: 12px; box-shadow: 0 24px 64px rgba(0,0,0,0.78); color: #e2e8f0; overflow: hidden; }
    .sv5-l51-m-hdr { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 11px 14px; background: #111827; border-bottom: 1px solid #1e293b; }
    .sv5-l51-m-title { font-size: 13.5px; font-weight: 800; color: #f8fafc; display: flex; align-items: center; gap: 8px; }
    .sv5-l51-pill { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: rgba(56,189,248,0.16); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.4); }
    .sv5-l51-m-sub { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 9px 14px; border-bottom: 1px solid #1e293b; background: #0b1220; }
    .sv5-l51-search { flex: 1; min-width: 150px; height: 28px; padding: 0 9px; border-radius: 6px; border: 1px solid #334155; background: #1e293b; color: #f8fafc; font-size: 12px; outline: none; }
    .sv5-l51-search:focus { border-color: #38bdf8; }
    .sv5-l51-btn { height: 27px; padding: 0 9px; border-radius: 6px; font-size: 11px; font-weight: 700; border: 1px solid #334155; background: #1e293b; color: #e2e8f0; cursor: pointer; white-space: nowrap; }
    .sv5-l51-btn:hover { border-color: #38bdf8; color: #ffffff; background: #1e3a5f; }
    .sv5-l51-btn.ok { border-color: rgba(16,185,129,0.55); background: rgba(16,185,129,0.18); color: #6ee7b7; }
    .sv5-l51-btn.ok:hover { background: rgba(16,185,129,0.32); color: #ffffff; }
    .sv5-l51-btn.all { border-color: rgba(245,158,11,0.55); background: rgba(245,158,11,0.16); color: #fde047; }
    .sv5-l51-btn.all:hover { background: rgba(245,158,11,0.3); color: #ffffff; }
    .sv5-l51-btn.danger { border-color: rgba(239,68,68,0.5); background: rgba(239,68,68,0.15); color: #fca5a5; }
    .sv5-l51-btn.danger:hover { background: rgba(239,68,68,0.3); color: #ffffff; }
    .sv5-l51-btn.is-on { border-color: #38bdf8; background: rgba(14,165,233,0.22); color: #7dd3fc; }
    .sv5-l51-m-body { flex: 1; overflow-y: auto; padding: 10px 14px; display: flex; flex-direction: column; gap: 7px; }
    .sv5-l51-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 8px; border: 1px solid #1e293b; background: #111827; }
    .sv5-l51-row.is-active { border-color: rgba(245,158,11,0.55); background: rgba(245,158,11,0.08); }
    .sv5-l51-row-info { min-width: 0; flex: 1; }
    .sv5-l51-row-name { font-size: 12.5px; font-weight: 700; color: #f8fafc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sv5-l51-row-meta { font-size: 10.5px; color: #94a3b8; margin-top: 2px; }
    .sv5-l51-row-acts { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
    .sv5-l51-m-ftr { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 14px; background: #111827; border-top: 1px solid #1e293b; font-size: 11px; color: #94a3b8; }
  `;

  const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const getCore = () => window.SV5MT5MultiCore || null;

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') {
        return {
          panes: (p.panes && typeof p.panes === 'object') ? p.panes : {},
          showTables: (p.showTables && typeof p.showTables === 'object') ? p.showTables : {}
        };
      }
    } catch (_) {}
    return { panes: {}, showTables: {} };
  }
  const prefs = loadPrefs();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {} };
  const isShowTables = (pid) => prefs.showTables[pid] !== false;

  function loadSharedInputs(indId) {
    try {
      const all = JSON.parse(localStorage.getItem(SHARED_INPUTS_KEY) || '{}');
      const rec = all && all[indId];
      if (!rec) return {};
      return (rec.inputs && typeof rec.inputs === 'object') ? rec.inputs : (typeof rec === 'object' ? rec : {});
    } catch (_) { return {}; }
  }

  function resolveLwcLineStyle(style) {
    if (!window.LightweightCharts || !window.LightweightCharts.LineStyle) return 0;
    const LS = window.LightweightCharts.LineStyle;
    if (typeof style === 'number') return style;
    const s = String(style || 'solid').toLowerCase().replace(/_/g, '');
    if (s === 'dotted' || s === 'sparsedotted') return LS.Dotted;
    if (s === 'dashed' || s === 'largedashed') return LS.Dashed;
    return LS.Solid;
  }

  function setDashByStyle(ctx, style) {
    const s = String(style || 'solid').toLowerCase().replace(/_/g, '');
    if (s === 'dashed' || s === 'largedashed') ctx.setLineDash([6, 4]);
    else if (s === 'dotted' || s === 'sparsedotted') ctx.setLineDash([2, 3]);
    else ctx.setLineDash([]);
  }

  function buildPlotPoints(bars, seriesArr, opts) {
    const out = [], len = bars.length, offset = Number(opts && opts.offset) || 0, isColorArr = Array.isArray(opts && opts.color);
    for (let i = 0; i < len; i++) {
      const srcIdx = i - offset, t = bars[i].time;
      if (srcIdx < 0 || srcIdx >= seriesArr.length) { out.push({ time: t }); continue; }
      const raw = seriesArr[srcIdx];
      const v = (raw && typeof raw === 'object') ? Number(raw.value) : Number(raw);
      if (!Number.isFinite(v)) { out.push({ time: t }); continue; }
      const pt = { time: t, value: v };
      if (raw && typeof raw === 'object' && raw.color) pt.color = raw.color;
      else if (isColorArr && opts.color[srcIdx]) pt.color = opts.color[srcIdx];
      out.push(pt);
    }
    return out;
  }

  function getCatalogSync() {
    const items = [], seen = new Set();
    try {
      if (window.SV5ScriptFolders && typeof window.SV5ScriptFolders.getItems === 'function') {
        (window.SV5ScriptFolders.getItems('indicators') || []).forEach((it) => {
          if (it && it.id && it.code && !seen.has(it.id)) {
            seen.add(it.id);
            items.push({ id: it.id, name: it.name || 'Indicador TV', code: it.code });
          }
        });
      }
    } catch (_) {}
    return items;
  }

  async function getCatalogAsync() {
    try {
      if (window.SV5ScriptFolders && typeof window.SV5ScriptFolders.refreshAll === 'function') {
        await window.SV5ScriptFolders.refreshAll();
      }
    } catch (_) {}
    return getCatalogSync();
  }

  const findCatalogItem = (indId) => getCatalogSync().find((x) => x.id === indId) || null;

  const paneStates = new Map();
  let oscCounter = 0, coreWired = false, waitTimer = null;

  function getPaneState(pid) {
    let ps = paneStates.get(pid);
    if (!ps) {
      ps = {
        paneId: pid, fxBtn: null, mounted: new Map(), canvasEl: null, tablesEl: null,
        rafId: 0, tickTimer: null, lastCompileTs: 0, wiredChart: null, rangeCb: null,
        bodyListenersWired: false, dragging: false
      };
      paneStates.set(pid, ps);
    }
    return ps;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID; st.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(st);
  }

  function updateFxButton(pid) {
    const ps = paneStates.get(pid);
    if (!ps || !ps.fxBtn) return;
    const count = ps.mounted.size;
    ps.fxBtn.classList.toggle('has-ind', count > 0);
    ps.fxBtn.textContent = count > 0 ? `fx ${count}` : 'fx';
    ps.fxBtn.title = count > 0 ? `Indicadores TV activos (${count}) — Clic para gestionar` : 'Añadir Indicadores TV a esta ventana (opcional)';
  }

  function ensureFxButton(pid) {
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    if (!rt || !rt.headerEl) return null;
    const ps = getPaneState(pid);
    if (ps.fxBtn && ps.fxBtn.isConnected) { updateFxButton(pid); return ps.fxBtn; }
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sv5-l51-fx-btn'; btn.dataset.paneId = pid; btn.textContent = 'fx';
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openPickerForPane(pid); });
    if (rt.volBtn && rt.volBtn.parentNode === rt.headerEl) rt.headerEl.insertBefore(btn, rt.volBtn);
    else rt.headerEl.appendChild(btn);
    ps.fxBtn = btn; updateFxButton(pid);
    return btn;
  }

  function ensurePaneOverlayLayers(pid) {
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    if (!rt || !rt.bodyEl || !rt.chart) return null;
    const ps = getPaneState(pid);
    if (!ps.canvasEl || !ps.canvasEl.isConnected) {
      const cv = document.createElement('canvas'); cv.className = 'sv5-l51-canvas';
      rt.bodyEl.appendChild(cv); ps.canvasEl = cv;
    }
    if (!ps.tablesEl || !ps.tablesEl.isConnected) {
      const th = document.createElement('div'); th.className = 'sv5-l51-tables-host';
      rt.bodyEl.appendChild(th); ps.tablesEl = th;
    }
    if (ps.wiredChart !== rt.chart && rt.chart.timeScale) {
      if (ps.wiredChart && ps.rangeCb && ps.wiredChart.timeScale) {
        try { ps.wiredChart.timeScale().unsubscribeVisibleLogicalRangeChange(ps.rangeCb); } catch (_) {}
      }
      ps.wiredChart = rt.chart;
      ps.rangeCb = () => { if (ps.mounted.size > 0) schedulePaneCanvasRedraw(pid); };
      try { rt.chart.timeScale().subscribeVisibleLogicalRangeChange(ps.rangeCb); } catch (_) {}
    }
    if (!ps.bodyListenersWired) {
      ps.bodyListenersWired = true;
      rt.bodyEl.addEventListener('pointerdown', () => { ps.dragging = true; }, { passive: true });
      rt.bodyEl.addEventListener('pointerup', () => { if (ps.dragging) { ps.dragging = false; if (ps.mounted.size > 0) schedulePaneCanvasRedraw(pid); } }, { passive: true });
      rt.bodyEl.addEventListener('pointermove', (ev) => { if ((ps.dragging || ev.buttons === 1) && ps.mounted.size > 0) schedulePaneCanvasRedraw(pid); }, { passive: true });
      rt.bodyEl.addEventListener('wheel', () => { if (ps.mounted.size > 0) schedulePaneCanvasRedraw(pid); }, { passive: true });
    }
    return ps;
  }

  function clearEntryPrimitives(rt, entry) {
    if (!entry) return;
    if (rt && rt.chart && Array.isArray(entry.seriesHandles)) {
      entry.seriesHandles.forEach((h) => { try { rt.chart.removeSeries(h.series); } catch (_) {} });
    }
    entry.seriesHandles = [];
    if (rt && rt.candleSeries && Array.isArray(entry.hlineHandles)) {
      entry.hlineHandles.forEach((pl) => { try { rt.candleSeries.removePriceLine(pl); } catch (_) {} });
    }
    entry.hlineHandles = [];
  }

  function applyCompiledToPane(rt, entry, compiled, forceRecreate) {
    if (!rt || !rt.chart || !rt.candleSeries || !compiled) return;
    const plots = compiled.plots || [], bars = compiled.bars || [];

    let canReuse = !forceRecreate && Array.isArray(entry.seriesHandles) && entry.seriesHandles.length === plots.length;
    if (canReuse) {
      for (let i = 0; i < plots.length; i++) {
        const p = plots[i], h = entry.seriesHandles[i];
        if (!h || h.kind !== ((p.opts && p.opts.kind) || 'line') || h.isOverlay !== (!(p.opts && p.opts.overlay === false))) { canReuse = false; break; }
      }
    }

    if (!canReuse) {
      clearEntryPrimitives(rt, entry);
      if (!entry.oscScaleId) { oscCounter += 1; entry.oscScaleId = `sv5-l51-osc-${oscCounter}`; }
      let usedOsc = false;
      for (let i = 0; i < plots.length; i++) {
        const p = plots[i], o = p.opts || {}, kind = o.kind || 'line', isOverlay = o.overlay !== false;
        const visible = entry.visible !== false, priceScaleId = isOverlay ? 'right' : entry.oscScaleId;
        if (!isOverlay) usedOsc = true;
        let s = null;
        try {
          if (kind === 'histogram') {
            s = rt.chart.addHistogramSeries({ color: typeof o.color === 'string' ? o.color : '#10b981', priceLineVisible: !!o.priceLineVisible, lastValueVisible: o.lastValueVisible !== false, priceScaleId, visible });
          } else if (kind === 'area') {
            s = rt.chart.addAreaSeries({ lineColor: o.lineColor || (typeof o.color === 'string' ? o.color : '#38bdf8'), topColor: o.topColor || 'rgba(56,189,248,0.28)', bottomColor: o.bottomColor || 'rgba(56,189,248,0.02)', lineWidth: Number(o.lineWidth || 2), lineStyle: resolveLwcLineStyle(o.lineStyle || 'solid'), priceLineVisible: !!o.priceLineVisible, lastValueVisible: o.lastValueVisible !== false, crosshairMarkerVisible: o.crosshairMarkerVisible !== false, priceScaleId, visible });
          } else {
            s = rt.chart.addLineSeries({ color: typeof o.color === 'string' ? o.color : '#38bdf8', lineWidth: Number(o.lineWidth || 2), lineStyle: resolveLwcLineStyle(o.lineStyle || 'solid'), priceLineVisible: !!o.priceLineVisible, lastValueVisible: o.lastValueVisible !== false, crosshairMarkerVisible: o.crosshairMarkerVisible !== false, priceScaleId, visible });
          }
          if (s) { s.setData(buildPlotPoints(bars, p.series, o)); entry.seriesHandles.push({ series: s, kind, isOverlay }); }
        } catch (_) {}
      }
      if (usedOsc) { try { rt.chart.priceScale(entry.oscScaleId).applyOptions({ scaleMargins: { top: 0.72, bottom: 0.02 }, borderVisible: false }); } catch (_) {} }
    } else {
      for (let i = 0; i < plots.length; i++) {
        const p = plots[i], o = p.opts || {}, h = entry.seriesHandles[i], visible = entry.visible !== false;
        try {
          if (h.kind === 'histogram') h.series.applyOptions({ color: typeof o.color === 'string' ? o.color : '#10b981', visible });
          else if (h.kind === 'area') h.series.applyOptions({ lineColor: o.lineColor || (typeof o.color === 'string' ? o.color : '#38bdf8'), lineWidth: Number(o.lineWidth || 2), lineStyle: resolveLwcLineStyle(o.lineStyle || 'solid'), visible });
          else h.series.applyOptions({ color: typeof o.color === 'string' ? o.color : '#38bdf8', lineWidth: Number(o.lineWidth || 2), lineStyle: resolveLwcLineStyle(o.lineStyle || 'solid'), visible });
          h.series.setData(buildPlotPoints(bars, p.series, o));
        } catch (_) {}
      }
    }

    if (Array.isArray(entry.hlineHandles)) entry.hlineHandles.forEach((pl) => { try { rt.candleSeries.removePriceLine(pl); } catch (_) {} });
    entry.hlineHandles = [];
    if (entry.visible !== false && Array.isArray(compiled.hlines)) {
      compiled.hlines.forEach((hl) => {
        try {
          entry.hlineHandles.push(rt.candleSeries.createPriceLine({
            price: Number(hl.price), color: hl.color || '#64748b', lineWidth: hl.lineWidth || 1,
            lineStyle: resolveLwcLineStyle(hl.lineStyle), axisLabelVisible: hl.axisLabelVisible !== false, title: hl.title || ''
          }));
        } catch (_) {}
      });
    }
  }

  function renderPaneTables(pid) {
    const ps = paneStates.get(pid);
    if (!ps || !ps.tablesEl) return;
    ps.tablesEl.innerHTML = '';
    if (!ps.mounted.size || !isShowTables(pid)) return;

    const posStyle = (pos) => {
      const p = String(pos || 'bottom-right').toLowerCase().replace(/_/g, '-');
      if (p === 'top-left') return 'top:6px;left:6px;';
      if (p === 'top-center') return 'top:6px;left:50%;transform:translateX(-50%);';
      if (p === 'top-right') return 'top:6px;right:64px;';
      if (p === 'middle-left') return 'top:50%;left:6px;transform:translateY(-50%);';
      if (p === 'middle-right') return 'top:50%;right:64px;transform:translateY(-50%);';
      if (p === 'bottom-left') return 'bottom:28px;left:6px;';
      if (p === 'bottom-center') return 'bottom:28px;left:50%;transform:translateX(-50%);';
      return 'bottom:28px;right:64px;';
    };

    ps.mounted.forEach((entry) => {
      if (!entry.visible || !entry.compiled || !Array.isArray(entry.compiled.tables)) return;
      entry.compiled.tables.forEach((tb) => {
        if (!tb || !Array.isArray(tb.rows) || !tb.rows.length) return;
        const box = document.createElement('div');
        box.className = 'sv5-l51-tbl-box';
        box.setAttribute('style', posStyle(tb.position));
        let html = tb.title ? `<div class="sv5-l51-tbl-title">${escHtml(tb.title)}</div>` : '';
        html += '<table><tbody>';
        tb.rows.forEach((row) => {
          const cells = Array.isArray(row) ? row : (row && Array.isArray(row.cells) ? row.cells : [row]);
          html += '<tr>';
          cells.forEach((c) => {
            if (c && typeof c === 'object') {
              const txt = c.text != null ? c.text : (c.value != null ? c.value : (c.label != null ? c.label : ''));
              const st = `${(c.textColor || c.color) ? `color:${c.textColor || c.color};` : ''}${(c.bgColor || c.bg || c.background) ? `background:${c.bgColor || c.bg || c.background};` : ''}${c.align ? `text-align:${c.align};` : ''}${(c.bold || c.fontWeight === 'bold') ? 'font-weight:700;' : (c.fontWeight ? `font-weight:${c.fontWeight};` : '')}`;
              html += `<td${c.colspan ? ` colspan="${Number(c.colspan)}"` : ''}${st ? ` style="${st}"` : ''}>${escHtml(txt)}</td>`;
            } else html += `<td>${escHtml(c)}</td>`;
          });
          html += '</tr>';
        });
        html += '</tbody></table>';
        box.innerHTML = html;
        ps.tablesEl.appendChild(box);
      });
    });
  }

  function schedulePaneCanvasRedraw(pid) {
    const ps = paneStates.get(pid);
    if (!ps || ps.rafId) return;
    const sched = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame : (cb) => setTimeout(cb, 16);
    ps.rafId = sched(() => { ps.rafId = 0; drawPaneCanvasNow(pid); });
  }

  function drawPaneCanvasNow(pid) {
    const ps = paneStates.get(pid);
    if (!ps || !ps.canvasEl) return;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    if (!rt || !rt.bodyEl || !rt.chart || !rt.candleSeries) return;

    const w = rt.bodyEl.clientWidth || 0, h = rt.bodyEl.clientHeight || 0;
    if (w < 10 || h < 10) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (ps.canvasEl.width !== tw || ps.canvasEl.height !== th) { ps.canvasEl.width = tw; ps.canvasEl.height = th; }
    const ctx = ps.canvasEl.getContext ? ps.canvasEl.getContext('2d') : null;
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!ps.mounted.size) return;

    const ts = rt.chart.timeScale();
    let rightAxisW = 62, bottomAxisH = 26;
    try {
      const psc = rt.chart.priceScale('right');
      if (psc && typeof psc.width === 'function') { const pw = psc.width(); if (pw > 10 && pw < w * 0.45) rightAxisW = pw; }
      if (ts && typeof ts.height === 'function') { const th2 = ts.height(); if (th2 > 10 && th2 < h * 0.45) bottomAxisH = th2; }
    } catch (_) {}

    const plotW = Math.max(10, w - rightAxisW), plotH = Math.max(10, h - bottomAxisH);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, plotW, plotH); ctx.clip();

    const visRange = ts.getVisibleLogicalRange ? ts.getVisibleLogicalRange() : null;
    const visFrom = visRange ? Math.floor(visRange.from) - 5 : 0;
    const visTo = visRange ? Math.ceil(visRange.to) + 5 : 999999;

    ps.mounted.forEach((entry) => {
      if (!entry.visible || !entry.compiled) return;
      const bars = entry.compiled.bars || [], ops = entry.compiled.canvasOps || [];
      if (!bars.length || !ops.length) return;

      const xOf = (idx) => {
        if (!Number.isFinite(idx)) return null;
        const i = Math.round(idx);
        if (i >= 0 && i < bars.length) { const c = ts.timeToCoordinate(bars[i].time); if (c != null) return c; }
        try { const lc = ts.logicalToCoordinate(idx); return lc != null ? lc : null; } catch (_) { return null; }
      };
      const yOf = (price) => {
        if (!Number.isFinite(price)) return null;
        const c = rt.candleSeries.priceToCoordinate(price); return c != null ? c : null;
      };

      let barStep = 7;
      if (bars.length >= 2) {
        const x1 = xOf(bars.length - 1), x0 = xOf(bars.length - 2);
        if (x1 !== null && x0 !== null && Math.abs(x1 - x0) > 0.5) barStep = Math.abs(x1 - x0);
      }
      const iStart = Math.max(0, visFrom), iEnd = Math.min(bars.length - 1, visTo);

      for (let oi = 0; oi < ops.length; oi++) {
        const op = ops[oi]; if (!op || !op.type) continue;

        if (op.type === 'bg' && op.colors) {
          const bw = Math.max(2, barStep);
          for (let i = iStart; i <= iEnd; i++) {
            const col = op.colors[i]; if (!col) continue;
            const x = xOf(i); if (x === null) continue;
            ctx.fillStyle = col; ctx.fillRect(x - bw * 0.5, 0, bw, plotH);
          }
        } else if (op.type === 'fill' && op.seriesA && op.seriesB) {
          let ptsTop = [], ptsBot = [], segColor = null;
          const flushFill = () => {
            if (ptsTop.length >= 2 && segColor) {
              ctx.beginPath(); ctx.moveTo(ptsTop[0].x, ptsTop[0].y);
              for (let k = 1; k < ptsTop.length; k++) ctx.lineTo(ptsTop[k].x, ptsTop[k].y);
              for (let k = ptsBot.length - 1; k >= 0; k--) ctx.lineTo(ptsBot[k].x, ptsBot[k].y);
              ctx.closePath(); ctx.fillStyle = segColor; ctx.fill();
            }
            ptsTop = []; ptsBot = [];
          };
          for (let i = iStart; i <= iEnd; i++) {
            const rawA = op.seriesA[i], rawB = op.seriesB[i];
            if (rawA == null || rawB == null) { flushFill(); segColor = null; continue; }
            const va = Number(rawA), vb = Number(rawB);
            if (!Number.isFinite(va) || !Number.isFinite(vb)) { flushFill(); segColor = null; continue; }
            const x = xOf(i), ya = yOf(va), yb = yOf(vb);
            if (x === null || ya === null || yb === null) { flushFill(); segColor = null; continue; }
            let col = Array.isArray(op.color) ? op.color[i] : (typeof op.color === 'string' && op.color ? op.color : (op.bullColor && op.bearColor ? (va >= vb ? op.bullColor : op.bearColor) : (va >= vb ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.18)')));
            if (!col || typeof col !== 'string') { flushFill(); segColor = null; continue; }
            if (segColor !== null && col !== segColor) { ptsTop.push({ x, y: ya }); ptsBot.push({ x, y: yb }); flushFill(); }
            segColor = col; ptsTop.push({ x, y: ya }); ptsBot.push({ x, y: yb });
          }
          flushFill();
        } else if (op.type === 'box') {
          const x1 = xOf(op.startIdx), x2 = op.extendRight ? plotW : xOf(op.endIdx);
          const y1 = yOf(Number(op.top)), y2 = yOf(Number(op.bottom));
          if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
          const rx = Math.min(x1, x2), ry = Math.min(y1, y2), rw = Math.max(2, Math.abs(x2 - x1)), rh = Math.max(2, Math.abs(y2 - y1));
          if (rx + rw < 0 || rx > plotW || ry + rh < 0 || ry > plotH) continue;
          if (op.bgColor) { ctx.fillStyle = op.bgColor; ctx.fillRect(rx, ry, rw, rh); }
          if (op.borderWidth > 0 && op.borderColor) { ctx.save(); ctx.strokeStyle = op.borderColor; ctx.lineWidth = op.borderWidth; setDashByStyle(ctx, op.borderStyle); ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1); ctx.restore(); }
          if (op.text) { ctx.save(); ctx.font = `600 ${Math.min(op.textSize || 10, 11)}px system-ui,sans-serif`; ctx.fillStyle = op.textColor || '#e2e8f0'; ctx.textBaseline = 'middle'; const align = op.textAlign || 'center'; ctx.textAlign = align; const tx = align === 'left' ? rx + 5 : (align === 'right' ? rx + rw - 5 : rx + rw * 0.5); ctx.fillText(String(op.text), tx, ry + rh * 0.5); ctx.restore(); }
        } else if (op.type === 'line') {
          let x1 = xOf(op.x1), y1 = yOf(Number(op.y1)), x2 = xOf(op.x2), y2 = yOf(Number(op.y2));
          if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
          const dx = x2 - x1, dy = y2 - y1;
          if (op.extendRight) { if (Math.abs(dx) > 0.001) y2 = y1 + (dy / dx) * (plotW - x1); x2 = plotW; }
          if (op.extendLeft && Math.abs(dx) > 0.001) { y1 = y2 + (dy / dx) * (0 - x2); x1 = 0; }
          ctx.save(); ctx.strokeStyle = op.color || '#f59e0b'; ctx.lineWidth = op.width || 1.4; setDashByStyle(ctx, op.style);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          if (op.text) { ctx.setLineDash([]); ctx.font = '700 9.5px system-ui,sans-serif'; ctx.fillStyle = op.textColor || op.color || '#f59e0b'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(String(op.text), Math.min(x2 - 4, plotW - 4), y2 - 2); }
          ctx.restore();
        } else if (op.type === 'shape' && Array.isArray(op.indices)) {
          const r = ({ tiny: 3.5, small: 4.8, normal: 6, large: 7.5, huge: 9 })[op.size] || 5.5;
          const st = String(op.style || 'triangleUp').toLowerCase().replace(/_/g, '');
          for (let k = 0; k < op.indices.length; k++) {
            const idx = op.indices[k];
            if (idx < iStart || idx > iEnd || idx < 0 || idx >= bars.length) continue;
            const x = xOf(idx); if (x === null) continue;
            const b = bars[idx]; let y = null;
            if (op.prices && Number.isFinite(Number(op.prices[idx]))) y = yOf(Number(op.prices[idx]));
            else if (op.location === 'abovebar') { const yh = yOf(b.high); y = yh !== null ? yh - r - 4 : null; }
            else if (op.location === 'top') y = 14;
            else if (op.location === 'bottom') y = plotH - 14;
            else { const yl = yOf(b.low); y = yl !== null ? yl + r + 4 : null; }
            if (y === null) continue;
            const col = Array.isArray(op.color) ? (op.color[idx] || '#10b981') : (op.color || '#10b981');
            ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.beginPath();
            if (st === 'triangledown' || st === 'arrowdown' || st === 'labeldown') { ctx.moveTo(x, y + r); ctx.lineTo(x - r, y - r * 0.85); ctx.lineTo(x + r, y - r * 0.85); ctx.closePath(); ctx.fill(); }
            else if (st === 'triangleup' || st === 'arrowup' || st === 'labelup') { ctx.moveTo(x, y - r); ctx.lineTo(x - r, y + r * 0.85); ctx.lineTo(x + r, y + r * 0.85); ctx.closePath(); ctx.fill(); }
            else if (st === 'circle') { ctx.arc(x, y, r * 0.7, 0, Math.PI * 2); ctx.fill(); }
            else if (st === 'diamond') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); }
            else if (st === 'cross' || st === 'xcross') { ctx.lineWidth = 1.8; ctx.moveTo(x - r * 0.7, y - r * 0.7); ctx.lineTo(x + r * 0.7, y + r * 0.7); ctx.moveTo(x + r * 0.7, y - r * 0.7); ctx.lineTo(x - r * 0.7, y + r * 0.7); ctx.stroke(); }
            else ctx.fillRect(x - r * 0.65, y - r * 0.65, r * 1.3, r * 1.3);
            if (op.text) { ctx.font = '700 9.5px system-ui,sans-serif'; ctx.fillStyle = op.textColor || col; ctx.textAlign = 'center'; ctx.textBaseline = op.location === 'abovebar' ? 'bottom' : 'top'; ctx.fillText(String(op.text), x, op.location === 'abovebar' ? y - r - 2 : y + r + 2); }
            ctx.restore();
          }
        } else if (op.type === 'label') {
          if (op.idx < iStart - 2 || op.idx > iEnd + 2) continue;
          const x = xOf(op.idx), y = yOf(Number(op.price));
          if (x === null || y === null) continue;
          ctx.save(); const fs = Math.min(op.fontSize || 10, 11); ctx.font = `700 ${fs}px system-ui,sans-serif`;
          const lines = String(op.text || '').split('\n'), padX = 5, padY = 3, lh = fs + 3;
          let maxW = 0; lines.forEach((ln) => { maxW = Math.max(maxW, ctx.measureText(ln).width); });
          const bw = maxW + padX * 2, bh = lines.length * lh + padY * 2 - 2, tail = 5;
          const bx = x - bw * 0.5, by = op.style === 'down' ? (y - bh - tail - 2) : (op.style === 'center' ? y - bh * 0.5 : y + tail + 2);
          ctx.fillStyle = op.color || '#0284c7'; ctx.fillRect(bx, by, bw, bh);
          if (op.borderColor) { ctx.strokeStyle = op.borderColor; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1); }
          ctx.fillStyle = op.textColor || '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          lines.forEach((ln, li) => ctx.fillText(ln, bx + bw * 0.5, by + padY + lh * li + lh * 0.45));
          ctx.restore();
        }
      }
    });
    ctx.restore();
  }

  function compileEntryForPane(pid, entry, forceRecreate) {
    if (!window.SV5IndicatorEngine || typeof window.SV5IndicatorEngine.compile !== 'function') { entry.error = 'Motor SV5IndicatorEngine no disponible'; return false; }
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    if (!rt) return false;
    const bars = Array.isArray(rt.bars) ? rt.bars : [];
    if (!bars.length) { entry.compiled = null; entry.error = null; entry.compileMs = 0; entry.barCount = 0; clearEntryPrimitives(rt, entry); return true; }

    const res = window.SV5IndicatorEngine.compile(entry.code, { name: entry.name, bars, symbol: rt.symbol || 'EURUSD', overrides: loadSharedInputs(entry.id) });
    if (!res || !res.ok) { entry.error = (res && res.error) ? String(res.error) : 'Error compilando indicador'; entry.compiled = null; clearEntryPrimitives(rt, entry); return false; }

    entry.error = null; entry.compiled = res; entry.compileMs = res.compileMs || 0; entry.barCount = bars.length;
    applyCompiledToPane(rt, entry, res, !!forceRecreate);
    return true;
  }

  function recompilePane(pid, forceRecreate) {
    const ps = paneStates.get(pid);
    if (!ps || !ps.mounted.size) return;
    ensurePaneOverlayLayers(pid);
    ps.mounted.forEach((entry) => compileEntryForPane(pid, entry, !!forceRecreate));
    renderPaneTables(pid); schedulePaneCanvasRedraw(pid);
  }

  function schedulePaneTickRecompile(pid) {
    const ps = paneStates.get(pid);
    if (!ps || !ps.mounted.size) return;
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const minGap = 360, elapsed = now - ps.lastCompileTs;
    if (elapsed >= minGap) { ps.lastCompileTs = now; recompilePane(pid, false); }
    else if (!ps.tickTimer) {
      ps.tickTimer = setTimeout(() => {
        ps.tickTimer = null;
        ps.lastCompileTs = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        recompilePane(pid, false);
      }, Math.max(50, minGap - elapsed));
    }
  }

  function persistPaneIds(pid) {
    const ps = paneStates.get(pid), ids = ps ? Array.from(ps.mounted.keys()) : [];
    if (ids.length) prefs.panes[pid] = ids; else delete prefs.panes[pid];
    savePrefs();
  }

  function mountOnPane(pid, id, name, code, opts) {
    if (!pid || !id || !code) return false;
    const ps = getPaneState(pid);
    ensureFxButton(pid); ensurePaneOverlayLayers(pid);
    let entry = ps.mounted.get(id);
    if (entry) { entry.name = name || entry.name; entry.code = code; entry.visible = true; }
    else { entry = { id, name: name || 'Indicador TV', code, visible: true, compiled: null, error: null, compileMs: 0, barCount: 0, seriesHandles: [], hlineHandles: [], oscScaleId: '' }; ps.mounted.set(id, entry); }
    const ok = compileEntryForPane(pid, entry, true);
    if (!opts || !opts.skipPersist) persistPaneIds(pid);
    updateFxButton(pid); renderPaneTables(pid); schedulePaneCanvasRedraw(pid);
    return ok;
  }

  function unmountFromPane(pid, id, opts) {
    const ps = paneStates.get(pid); if (!ps) return false;
    const entry = ps.mounted.get(id); if (!entry) return false;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    clearEntryPrimitives(rt, entry); ps.mounted.delete(id);
    if (!opts || !opts.skipPersist) persistPaneIds(pid);
    updateFxButton(pid); renderPaneTables(pid); schedulePaneCanvasRedraw(pid);
    return true;
  }

  function unmountAllFromPane(pid, opts) {
    const ps = paneStates.get(pid); if (!ps) return;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    ps.mounted.forEach((entry) => clearEntryPrimitives(rt, entry));
    ps.mounted.clear();
    if (!opts || !opts.skipPersist) persistPaneIds(pid);
    updateFxButton(pid); renderPaneTables(pid); schedulePaneCanvasRedraw(pid);
  }

  function mountOnAllPanes(id, name, code) {
    if (!id || !code) return 0;
    let total = 0;
    try {
      if (window.SV5MT5LiveIndicators && typeof window.SV5MT5LiveIndicators.mount === 'function') {
        const m1 = window.SV5MT5LiveIndicators.getMounted ? window.SV5MT5LiveIndicators.getMounted() : [];
        if (!Array.isArray(m1) || !m1.some((x) => x.id === id)) window.SV5MT5LiveIndicators.mount(id, name, code, { silent: true });
        total += 1;
      }
    } catch (_) {}
    const core = getCore();
    (core && core.getActivePaneIds ? core.getActivePaneIds() : []).forEach((pid) => { if (mountOnPane(pid, id, name, code)) total += 1; });
    return total;
  }

function unmountAllEverywhere() {
    try { if (window.SV5MT5LiveIndicators && window.SV5MT5LiveIndicators.unmountAll) window.SV5MT5LiveIndicators.unmountAll(); } catch (_) {}
    paneStates.forEach((_, pid) => unmountAllFromPane(pid, { skipPersist: true }));
    prefs.panes = {};
    savePrefs();
  }

  function cleanupPaneRuntime(pid) {
    const ps = paneStates.get(pid); if (!ps) return;
    if (ps.tickTimer) { clearTimeout(ps.tickTimer); ps.tickTimer = null; }
    if (ps.wiredChart && ps.rangeCb && ps.wiredChart.timeScale) { try { ps.wiredChart.timeScale().unsubscribeVisibleLogicalRangeChange(ps.rangeCb); } catch (_) {} }
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    ps.mounted.forEach((entry) => clearEntryPrimitives(rt, entry));
    ps.mounted.clear();
    paneStates.delete(pid);
  }

  async function restorePersistedForPane(pid) {
    const savedIds = prefs.panes[pid];
    if (!Array.isArray(savedIds) || !savedIds.length) return;
    let items = getCatalogSync();
    if (!items.length) items = await getCatalogAsync();
    const byId = new Map(); items.forEach((it) => byId.set(it.id, it));
    savedIds.forEach((id) => {
      const it = byId.get(id);
      if (it && !getPaneState(pid).mounted.has(id)) mountOnPane(pid, it.id, it.name, it.code, { skipPersist: true });
    });
  }

  function openPickerForPane(pid) {
    const prev = document.getElementById(MODAL_ID); if (prev) prev.remove();
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    const ps = getPaneState(pid);
    let items = getCatalogSync(), refreshing = items.length === 0;
    const symLabel = rt ? `#${rt.index} ${rt.symbol} ${rt.tf}` : pid;

    const backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.innerHTML =
      '<div class="sv5-l51-modal">' +
        `<div class="sv5-l51-m-hdr"><div class="sv5-l51-m-title">📈 Indicadores TV <span class="sv5-l51-pill">Ventana ${escHtml(symLabel)}</span></div><button type="button" class="sv5-l51-btn" id="sv5-l51-close">✕ Cerrar</button></div>` +
        `<div class="sv5-l51-m-sub"><input type="text" class="sv5-l51-search" id="sv5-l51-search" placeholder="🔍 Buscar indicador TV..." /><button type="button" class="sv5-l51-btn${isShowTables(pid) ? ' is-on' : ''}" id="sv5-l51-tbl-toggle">📋 Tablas: ${isShowTables(pid) ? 'ON' : 'OFF'}</button><button type="button" class="sv5-l51-btn danger" id="sv5-l51-clear-one">🧹 Quitar aquí (${ps.mounted.size})</button><button type="button" class="sv5-l51-btn danger" id="sv5-l51-clear-all">🧹 Quitar TODAS</button></div>` +
        '<div class="sv5-l51-m-body" id="sv5-l51-list"></div>' +
        '<div class="sv5-l51-m-ftr"><span>Cada ventana compila con sus propias velas reales · 0% CPU en vacías.</span><button type="button" class="sv5-l51-btn" id="sv5-l51-done">Listo</button></div>' +
      '</div>';

    (document.body || document.documentElement).appendChild(backdrop);
    const close = () => { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); };
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    ['#sv5-l51-close', '#sv5-l51-done'].forEach((s) => { const el = backdrop.querySelector(s); if (el) el.addEventListener('click', close); });

    const searchEl = backdrop.querySelector('#sv5-l51-search'), listEl = backdrop.querySelector('#sv5-l51-list');
    const clearOneBtn = backdrop.querySelector('#sv5-l51-clear-one'), clearAllBtn = backdrop.querySelector('#sv5-l51-clear-all');
    const tblToggleBtn = backdrop.querySelector('#sv5-l51-tbl-toggle');

    const drawList = () => {
      const q = (searchEl && searchEl.value || '').trim().toLowerCase();
      if (clearOneBtn) clearOneBtn.textContent = `🧹 Quitar aquí (${ps.mounted.size})`;
      const filtered = items.filter((it) => !q || String(it.name || '').toLowerCase().includes(q));
      if (!listEl) return;
      if (!filtered.length) { listEl.innerHTML = `<div style="text-align:center;padding:24px;color:#94a3b8;font-size:12px;">${items.length ? 'Sin coincidencias.' : (refreshing ? '⏳ Cargando tu Carpeta TV de Indicadores...' : 'Tu Carpeta TV de Indicadores está vacía.')}</div>`; return; }
      listEl.innerHTML = '';
      filtered.forEach((it) => {
        const entry = ps.mounted.get(it.id), isActive = Boolean(entry);
        const meta = isActive ? (entry.error ? `⚠ ${entry.error}` : `⚡ ${entry.compileMs}ms · ${entry.barCount} velas`) : `${String(it.code || '').split('\n').length} líneas JS`;
        const row = document.createElement('div');
        row.className = `sv5-l51-row${isActive ? ' is-active' : ''}`;
        row.innerHTML =
          `<div class="sv5-l51-row-info"><div class="sv5-l51-row-name">${isActive ? '✅ ' : '📈 '}${escHtml(it.name)}</div><div class="sv5-l51-row-meta">${escHtml(meta)}</div></div>` +
          `<div class="sv5-l51-row-acts"><button type="button" class="sv5-l51-btn ${isActive ? 'danger' : 'ok'}" data-act="toggle">${isActive ? '🗑️ Quitar aquí' : '➕ Activar aquí'}</button><button type="button" class="sv5-l51-btn all" data-act="all">🌐 En todas</button></div>`;
        const tBtn = row.querySelector('[data-act="toggle"]');
        if (tBtn) tBtn.addEventListener('click', () => { if (ps.mounted.has(it.id)) unmountFromPane(pid, it.id); else mountOnPane(pid, it.id, it.name, it.code); drawList(); });
        const aBtn = row.querySelector('[data-act="all"]');
        if (aBtn) aBtn.addEventListener('click', () => { mountOnAllPanes(it.id, it.name, it.code); drawList(); });
        listEl.appendChild(row);
      });
    };

    if (tblToggleBtn) tblToggleBtn.addEventListener('click', () => {
      const next = !isShowTables(pid); prefs.showTables[pid] = next; savePrefs();
      tblToggleBtn.classList.toggle('is-on', next); tblToggleBtn.textContent = `📋 Tablas: ${next ? 'ON' : 'OFF'}`;
      renderPaneTables(pid);
    });
    if (clearOneBtn) clearOneBtn.addEventListener('click', () => { unmountAllFromPane(pid); drawList(); });
    if (clearAllBtn) clearAllBtn.addEventListener('click', () => { unmountAllEverywhere(); drawList(); });
    if (searchEl) { searchEl.addEventListener('input', drawList); searchEl.focus(); }
    drawList();
    getCatalogAsync().then((fresh) => {
      refreshing = false;
      if (!backdrop.isConnected) return;
      const prevSig = items.map((x) => x.id + ':' + x.name).join('|');
      const nextSig = fresh.map((x) => x.id + ':' + x.name).join('|');
      items = fresh;
      if (prevSig !== nextSig || !prevSig) drawList();
    }).catch(() => {
      refreshing = false;
      if (backdrop.isConnected && !items.length) drawList();
    });
  }

  function wireCore() {
    if (coreWired) return true;
    const core = getCore(); if (!core || !core.on) return false;
    coreWired = true;
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }

    core.on('pane_created', ({ paneId }) => { ensureFxButton(paneId); restorePersistedForPane(paneId); });
    core.on('pane_destroyed', ({ paneId }) => cleanupPaneRuntime(paneId));
    core.on('pane_data', ({ paneId }) => {
      ensureFxButton(paneId);
      const ps = paneStates.get(paneId);
      if (ps && ps.mounted.size) recompilePane(paneId, true);
      else if (Array.isArray(prefs.panes[paneId]) && prefs.panes[paneId].length) restorePersistedForPane(paneId);
    });
    core.on('pane_tick', ({ paneId }) => schedulePaneTickRecompile(paneId));
    core.on('pane_resized', ({ paneId }) => { const ps = paneStates.get(paneId); if (ps && ps.mounted.size) schedulePaneCanvasRedraw(paneId); });
    if (core.getActivePaneIds) core.getActivePaneIds().forEach((pid) => { ensureFxButton(pid); restorePersistedForPane(pid); });
    return true;
  }

  function init() {
    injectStyle();
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        const m = document.getElementById(MODAL_ID);
        if (m && m.parentNode) { m.parentNode.removeChild(m); ev.stopPropagation(); ev.preventDefault(); }
      }
    }, true);
    if (!wireCore()) waitTimer = setInterval(() => { wireCore(); }, 250);
    console.log('[SV5 L5-1 Multi-Indicators] Indicadores TV opcionales para ventanas #2..#8 cargado (vL5-1.1).');
  }

  function getMountedForPane(pid) {
    const ps = paneStates.get(pid);
    return ps ? Array.from(ps.mounted.values()).map((e) => ({ id: e.id, name: e.name, visible: e.visible, compileMs: e.compileMs, barCount: e.barCount, error: e.error })) : [];
  }

  window.SV5MT5MultiIndicators = {
    __loaded: true, version: 'L5-1.1', openPicker: openPickerForPane,
    mountOnPane, unmountFromPane, unmountAllFromPane, mountOnAllPanes,
    unmountAllEverywhere, recompilePane, getMountedForPane, findCatalogItem
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();