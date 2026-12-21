/* ============================================================================
 * STRATVIEW-5 — PASO L4-9 (BLOQUE 3/3 FRONTEND): INTERFAZ MULTI-COMBO SOBERANA
 * Archivo: modules/sv5-l49-multi-ui.js
 * Inyecta boton #sv5-l49-multi-btn + popover visual 1/2/3/4/6/8 + sync toggles
 * + presets 1-clic + datalist de simbolos MT5. 100% aislado del Backtest.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiUI && window.SV5MT5MultiUI.__loaded) return;

  const STYLE_ID = 'sv5-l49-style';
  const BTN_ID = 'sv5-l49-multi-btn';
  const POP_ID = 'sv5-l49-popover';
  const DATALIST_ID = 'sv5-l49-symbols-datalist';

  const LAYOUT_ORDER = ['1', '2H', '2V', '3L', '3C', '4', '6', '8'];

  const SVG_ICONS = {
    '1':  '<rect x="2" y="2" width="24" height="16" rx="1.5"/>',
    '2H': '<rect x="2" y="2" width="11" height="16" rx="1.2"/><rect x="15" y="2" width="11" height="16" rx="1.2"/>',
    '2V': '<rect x="2" y="2" width="24" height="7" rx="1.2"/><rect x="2" y="11" width="24" height="7" rx="1.2"/>',
    '3L': '<rect x="2" y="2" width="12" height="16" rx="1.2"/><rect x="16" y="2" width="10" height="7" rx="1.2"/><rect x="16" y="11" width="10" height="7" rx="1.2"/>',
    '3C': '<rect x="2" y="2" width="7" height="16" rx="1.2"/><rect x="10.5" y="2" width="7" height="16" rx="1.2"/><rect x="19" y="2" width="7" height="16" rx="1.2"/>',
    '4':  '<rect x="2" y="2" width="11" height="7" rx="1.2"/><rect x="15" y="2" width="11" height="7" rx="1.2"/><rect x="2" y="11" width="11" height="7" rx="1.2"/><rect x="15" y="11" width="11" height="7" rx="1.2"/>',
    '6':  '<rect x="2" y="2" width="7" height="7" rx="1"/><rect x="10.5" y="2" width="7" height="7" rx="1"/><rect x="19" y="2" width="7" height="7" rx="1"/><rect x="2" y="11" width="7" height="7" rx="1"/><rect x="10.5" y="11" width="7" height="7" rx="1"/><rect x="19" y="11" width="7" height="7" rx="1"/>',
    '8':  '<rect x="2" y="2" width="5" height="7" rx="1"/><rect x="8.3" y="2" width="5" height="7" rx="1"/><rect x="14.6" y="2" width="5" height="7" rx="1"/><rect x="21" y="2" width="5" height="7" rx="1"/><rect x="2" y="11" width="5" height="7" rx="1"/><rect x="8.3" y="11" width="5" height="7" rx="1"/><rect x="14.6" y="11" width="5" height="7" rx="1"/><rect x="21" y="11" width="5" height="7" rx="1"/>'
  };

  const CSS_TEXT = `
    #${BTN_ID} {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;
      border: 1px solid #334155; background: #1e293b; color: #e2e8f0;
      cursor: pointer; transition: all 0.15s ease; white-space: nowrap;
    }
    #${BTN_ID}:hover { border-color: #38bdf8; color: #f8fafc; background: #1e3a5f; }
    #${BTN_ID}.is-active {
      background: linear-gradient(135deg, #0284c7, #0ea5e9);
      border-color: #7dd3fc; color: #ffffff; box-shadow: 0 0 12px rgba(14,165,233,0.4);
    }

    #${POP_ID} {
      position: fixed; z-index: 960; width: 318px; display: none;
      background: #0f172a; border: 1px solid #334155; border-radius: 10px;
      box-shadow: 0 18px 48px rgba(0,0,0,0.72); color: #e2e8f0;
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
      padding: 10px 12px; user-select: none;
    }
    #${POP_ID}.is-open { display: block; }
    .sv5-l49-pop-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid #1e293b;
    }
    .sv5-l49-pop-title { font-size: 12px; font-weight: 700; color: #f8fafc; letter-spacing: 0.2px; }
    .sv5-l49-bridge-pill {
      font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 99px;
      background: #1e293b; color: #94a3b8; border: 1px solid #334155;
    }
    .sv5-l49-bridge-pill.is-ok { background: rgba(16,185,129,0.16); color: #34d399; border-color: rgba(16,185,129,0.45); }
    .sv5-l49-bridge-pill.is-err { background: rgba(239,68,68,0.16); color: #fca5a5; border-color: rgba(239,68,68,0.45); }

    .sv5-l49-sec-lbl {
      font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;
      color: #64748b; margin: 8px 0 6px;
    }
    .sv5-l49-layout-grid {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;
    }
    .sv5-l49-lay-btn {
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 6px 4px; border-radius: 7px; border: 1px solid #1e293b;
      background: #111827; color: #94a3b8; cursor: pointer; transition: all 0.12s;
    }
    .sv5-l49-lay-btn svg { width: 28px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.5; }
    .sv5-l49-lay-btn span { font-size: 10px; font-weight: 600; }
    .sv5-l49-lay-btn:hover { border-color: #38bdf8; color: #e2e8f0; background: #172554; }
    .sv5-l49-lay-btn.is-active {
      border-color: #38bdf8; background: rgba(14,165,233,0.18); color: #7dd3fc;
      box-shadow: inset 0 0 0 1px rgba(56,189,248,0.4);
    }

    .sv5-l49-sync-grid {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px;
    }
    .sv5-l49-sync-btn {
      display: flex; align-items: center; justify-content: space-between;
      padding: 5px 8px; border-radius: 6px; font-size: 11px; font-weight: 600;
      border: 1px solid #1e293b; background: #111827; color: #94a3b8; cursor: pointer;
    }
    .sv5-l49-sync-btn:hover { border-color: #475569; color: #e2e8f0; }
    .sv5-l49-sync-btn.is-on {
      border-color: rgba(56,189,248,0.55); background: rgba(14,165,233,0.15); color: #7dd3fc;
    }
    .sv5-l49-dot {
      width: 7px; height: 7px; border-radius: 50%; background: #334155;
    }
    .sv5-l49-sync-btn.is-on .sv5-l49-dot { background: #38bdf8; box-shadow: 0 0 6px #38bdf8; }

    .sv5-l49-preset-row {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;
    }
    .sv5-l49-preset-btn {
      padding: 5px 6px; border-radius: 6px; font-size: 10.5px; font-weight: 600;
      border: 1px solid #1e293b; background: #111827; color: #cbd5e1; cursor: pointer;
    }
    .sv5-l49-preset-btn:hover { border-color: #38bdf8; background: #1e293b; color: #ffffff; }
    .sv5-l49-reset-btn {
      margin-top: 8px; width: 100%; padding: 6px 8px; border-radius: 6px;
      font-size: 11px; font-weight: 700; cursor: pointer;
      border: 1px solid rgba(239,68,68,0.4); background: rgba(239,68,68,0.12); color: #fca5a5;
    }
    .sv5-l49-reset-btn:hover { background: rgba(239,68,68,0.24); color: #ffffff; }

    /* Grilla Multi-Combo dentro de #sv5-live-chart-stage */
    .sv5-l49-grid {
      position: absolute; top: 0; right: 0; bottom: 0; left: 44px;
      display: grid; gap: 3px; background: transparent;
      pointer-events: none; z-index: 4; box-sizing: border-box;
    }
    .sv5-l49-slot-p1 {
      position: relative; pointer-events: none; background: transparent;
      border: 1px solid rgba(56,189,248,0.28); border-radius: 3px; box-sizing: border-box;
    }
    .sv5-l49-slot-p1.is-active { border-color: rgba(56,189,248,0.75); }
    .sv5-l49-slot-p1.sv5-l49-p1-is-max {
      position: absolute; inset: 0; z-index: 16; border-color: #38bdf8;
    }
    .sv5-l49-p1-badge {
      position: absolute; top: 5px; right: 68px; pointer-events: auto;
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 6px; border-radius: 5px; font-size: 10px; font-weight: 700;
      background: rgba(15,23,42,0.86); border: 1px solid rgba(56,189,248,0.45);
      color: #7dd3fc; backdrop-filter: blur(4px); z-index: 6;
    }

    .sv5-l49-cell {
      position: relative; pointer-events: auto; display: flex; flex-direction: column;
      background: #0b101d; border: 1px solid #1e293b; border-radius: 3px;
      overflow: hidden; min-width: 0; min-height: 0; box-sizing: border-box;
    }
    .sv5-l49-cell.is-active { border-color: #38bdf8; }
    .sv5-l49-cell.sv5-l49-maximized {
      position: absolute !important; inset: 0; z-index: 15; border-color: #38bdf8;
    }

    .sv5-l49-pane-hdr {
      display: flex; align-items: center; gap: 4px; height: 26px; padding: 0 5px;
      background: #0f172a; border-bottom: 1px solid #1e293b; flex-shrink: 0;
      font-family: ui-sans-serif, system-ui, sans-serif;
    }
    .sv5-l49-pane-num {
      font-size: 10px; font-weight: 800; color: #38bdf8; padding: 1px 4px;
      background: rgba(56,189,248,0.12); border-radius: 4px; flex-shrink: 0;
    }
    .sv5-l49-sym-inp {
      width: 72px; height: 19px; padding: 0 5px; border-radius: 4px;
      background: #1e293b; border: 1px solid #334155; color: #f8fafc;
      font-size: 11px; font-weight: 700; text-transform: uppercase; outline: none;
    }
    .sv5-l49-sym-inp:focus { border-color: #38bdf8; background: #0f172a; }
    .sv5-l49-tf-sel {
      height: 19px; padding: 0 3px; border-radius: 4px;
      background: #1e293b; border: 1px solid #334155; color: #cbd5e1;
      font-size: 10.5px; font-weight: 700; cursor: pointer; outline: none;
    }
    .sv5-l49-pane-hud {
      flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, monospace;
      color: #cbd5e1; padding: 0 4px;
    }
    .sv5-l49-mini-btn {
      height: 19px; min-width: 20px; padding: 0 4px; border-radius: 4px;
      border: 1px solid #334155; background: #1e293b; color: #94a3b8;
      font-size: 10px; font-weight: 700; cursor: pointer; flex-shrink: 0;
    }
    .sv5-l49-mini-btn:hover { border-color: #38bdf8; color: #ffffff; }
    .sv5-l49-mini-btn.is-on { background: rgba(14,165,233,0.22); border-color: #38bdf8; color: #7dd3fc; }

    .sv5-l49-pane-body {
      flex: 1; position: relative; min-height: 0; width: 100%; overflow: hidden;
    }
    .sv5-l49-pane-overlay {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
      background: rgba(11,16,29,0.78); color: #94a3b8; font-size: 11.5px; font-weight: 600;
      text-align: center; padding: 10px; z-index: 4; pointer-events: none;
    }
  `;

  let btnEl = null;
  let popEl = null;
  let datalistEl = null;
  let popOpen = false;
  let mounted = false;
  let waitObserver = null;
  let waitTimer = null;

  const getCore = () => window.SV5MT5MultiCore || null;
  const getBridge = () => window.SV5MT5MultiBridge || null;

  function isOverlayOpen() {
    const ov = document.getElementById('sv5-mt5live-overlay');
    return Boolean(ov && ov.classList && ov.classList.contains('sv5-open'));
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(st);
  }

  function ensureDatalist() {
    if (document.getElementById(DATALIST_ID)) {
      datalistEl = document.getElementById(DATALIST_ID);
      return;
    }
    datalistEl = document.createElement('datalist');
    datalistEl.id = DATALIST_ID;
    const defaults = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'US30', 'NAS100', 'EURJPY', 'GBPJPY', 'USDCAD', 'AUDUSD'];
    defaults.forEach((sym) => {
      const opt = document.createElement('option');
      opt.value = sym;
      datalistEl.appendChild(opt);
    });
    (document.body || document.documentElement).appendChild(datalistEl);
  }

  function populateSymbols(items) {
    if (!datalistEl || !Array.isArray(items) || items.length === 0) return;
    datalistEl.innerHTML = '';
    const max = Math.min(items.length, 250);
    for (let i = 0; i < max; i++) {
      const opt = document.createElement('option');
      opt.value = items[i].name;
      datalistEl.appendChild(opt);
    }
  }

  function buildPopover() {
    if (document.getElementById(POP_ID)) {
      popEl = document.getElementById(POP_ID);
      return;
    }
    const core = getCore();
    const layouts = (core && core.LAYOUTS) || {};

    popEl = document.createElement('div');
    popEl.id = POP_ID;

    let layoutButtonsHtml = '';
    LAYOUT_ORDER.forEach((id) => {
      const spec = layouts[id] || { id, label: id };
      layoutButtonsHtml +=
        `<button type="button" class="sv5-l49-lay-btn" data-layout="${id}" title="${spec.label}">` +
          `<svg viewBox="0 0 28 20">${SVG_ICONS[id] || ''}</svg>` +
          `<span>${id}</span>` +
        `</button>`;
    });

    popEl.innerHTML =
      '<div class="sv5-l49-pop-hdr">' +
        '<span class="sv5-l49-pop-title">⊞ Multi-Combo Soberano</span>' +
        '<span class="sv5-l49-bridge-pill" id="sv5-l49-bridge-pill">En espera</span>' +
      '</div>' +
      '<div class="sv5-l49-sec-lbl">Diseño de Ventanas (1 a 8)</div>' +
      `<div class="sv5-l49-layout-grid">${layoutButtonsHtml}</div>` +
      '<div class="sv5-l49-sec-lbl">Sincronización TradingView</div>' +
      '<div class="sv5-l49-sync-grid">' +
        '<button type="button" class="sv5-l49-sync-btn" data-sync="symbol"><span>🔗 Símbolo</span><span class="sv5-l49-dot"></span></button>' +
        '<button type="button" class="sv5-l49-sync-btn" data-sync="tf"><span>⏱️ Temporalidad</span><span class="sv5-l49-dot"></span></button>' +
        '<button type="button" class="sv5-l49-sync-btn" data-sync="crosshair"><span>✛ Crosshair</span><span class="sv5-l49-dot"></span></button>' +
        '<button type="button" class="sv5-l49-sync-btn" data-sync="time"><span>📅 Tiempo</span><span class="sv5-l49-dot"></span></button>' +
      '</div>' +
      '<div class="sv5-l49-sec-lbl">Presets Rápidos 1-Clic</div>' +
      '<div class="sv5-l49-preset-row">' +
        '<button type="button" class="sv5-l49-preset-btn" data-preset="mtf4">📊 MTF 4×</button>' +
        '<button type="button" class="sv5-l49-preset-btn" data-preset="majors4">🌍 Majors 4×</button>' +
        '<button type="button" class="sv5-l49-preset-btn" data-preset="desk6">🖥️ Mesa 6×</button>' +
      '</div>' +
      '<button type="button" class="sv5-l49-reset-btn" id="sv5-l49-reset-1" style="display:none">↩️ Volver a 1 Gráfico Clásico</button>';

    const ov = document.getElementById('sv5-mt5live-overlay') || document.body;
    ov.appendChild(popEl);

    popEl.addEventListener('click', (ev) => {
      const c = getCore();
      if (!c) return;
      const layBtn = ev.target.closest ? ev.target.closest('[data-layout]') : null;
      if (layBtn) {
        c.setLayout(layBtn.dataset.layout);
        closePopover();
        return;
      }
      const syncBtn = ev.target.closest ? ev.target.closest('[data-sync]') : null;
      if (syncBtn) {
        const key = syncBtn.dataset.sync;
        const cur = c.getSync();
        c.setSync(key, !cur[key]);
        return;
      }
      const preBtn = ev.target.closest ? ev.target.closest('[data-preset]') : null;
      if (preBtn) {
        c.applyPreset(preBtn.dataset.preset);
        closePopover();
        return;
      }
      if (ev.target && ev.target.id === 'sv5-l49-reset-1') {
        c.setLayout('1');
        closePopover();
      }
    });
  }

  function positionPopover() {
    if (!popEl || !btnEl) return;
    const r = btnEl.getBoundingClientRect();
    const popW = 318;
    const vw = window.innerWidth || 1280;
    const left = Math.max(8, Math.min(r.left, vw - popW - 10));
    const top = Math.max(40, r.bottom + 6);
    popEl.style.left = left + 'px';
    popEl.style.top = top + 'px';
  }

  function openPopover() {
    if (!popEl) buildPopover();
    popOpen = true;
    positionPopover();
    popEl.classList.add('is-open');
    renderUI();
  }

  function closePopover() {
    popOpen = false;
    if (popEl) popEl.classList.remove('is-open');
  }

  function togglePopover() {
    if (popOpen) closePopover(); else openPopover();
  }

  function renderBridgePill(st) {
    const pill = document.getElementById('sv5-l49-bridge-pill');
    if (!pill) return;
    pill.classList.remove('is-ok', 'is-err');
    if (!st || st.activePanes === 0) {
      pill.textContent = 'Modo 1 · 0% CPU';
    } else if (st.connected && st.multiplex) {
      pill.textContent = `Multiplex v${st.bridgeVersion || '1.1'} OK`;
      pill.classList.add('is-ok');
    } else if (st.connected && !st.multiplex) {
      pill.textContent = 'Bridge v1.0 (Actualizar)';
      pill.classList.add('is-err');
    } else if (st.connecting) {
      pill.textContent = 'Conectando...';
    } else {
      pill.textContent = 'Sin puente MT5';
      pill.classList.add('is-err');
    }
  }

  function renderUI() {
    const core = getCore();
    if (!core) return;
    const st = core.getState();

    if (btnEl) {
      const isMulti = st.layout !== '1';
      btnEl.classList.toggle('is-active', isMulti);
      btnEl.textContent = isMulti ? `⊞ Multi ${st.paneCount}×` : '⊞ Multi-Combo';
    }

    if (popEl) {
      const layBtns = popEl.querySelectorAll('[data-layout]');
      for (let i = 0; i < layBtns.length; i++) {
        layBtns[i].classList.toggle('is-active', layBtns[i].dataset.layout === st.layout);
      }
      const syncBtns = popEl.querySelectorAll('[data-sync]');
      for (let i = 0; i < syncBtns.length; i++) {
        const k = syncBtns[i].dataset.sync;
        syncBtns[i].classList.toggle('is-on', Boolean(st.sync[k]));
      }
      const resetBtn = document.getElementById('sv5-l49-reset-1');
      if (resetBtn) resetBtn.style.display = st.layout !== '1' ? 'block' : 'none';
    }

    const br = getBridge();
    if (br) renderBridgePill(br.getStatus());
  }

  function mountButton() {
    if (document.getElementById(BTN_ID)) {
      btnEl = document.getElementById(BTN_ID);
      return true;
    }
    const anchor = document.getElementById('sv5-l48-replay-btn') || document.getElementById('sv5-live-ind-btn');
    if (!anchor || !anchor.parentNode) return false;

    btnEl = document.createElement('button');
    btnEl.id = BTN_ID;
    btnEl.type = 'button';
    btnEl.textContent = '⊞ Multi-Combo';
    btnEl.title = 'Multi-Combo de Ventanas Soberano (1, 2, 3, 4, 6 y 8 gráficos simultáneos)';

    if (anchor.nextSibling) {
      anchor.parentNode.insertBefore(btnEl, anchor.nextSibling);
    } else {
      anchor.parentNode.appendChild(btnEl);
    }

    btnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      togglePopover();
    });
    return true;
  }

  function wireGlobalEvents() {
    document.addEventListener('mousedown', (ev) => {
      if (!popOpen || !popEl) return;
      if (popEl.contains(ev.target) || (btnEl && btnEl.contains(ev.target))) return;
      closePopover();
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || !isOverlayOpen()) return;
      const tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (popOpen) {
        closePopover();
        return;
      }
      const core = getCore();
      if (core && core.getState().maximizedPaneId) {
        core.clearMaximize();
      }
    });

    const ov = document.getElementById('sv5-mt5live-overlay');
    if (ov && typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(() => {
        if (isOverlayOpen()) {
          const core = getCore();
          if (core && core.getLayout() !== '1') {
            setTimeout(() => core.refreshLayoutGeometry(), 60);
          }
        } else {
          closePopover();
        }
      });
      mo.observe(ov, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function stopWaiters() {
    if (waitObserver) {
      try { waitObserver.disconnect(); } catch (_) {}
      waitObserver = null;
    }
    if (waitTimer) {
      try { clearInterval(waitTimer); } catch (_) {}
      waitTimer = null;
    }
  }

  function tryMount() {
    if (mounted) return true;
    injectStyle();
    ensureDatalist();

    if (!mountButton()) return false;

    mounted = true;
    stopWaiters();
    buildPopover();
    wireGlobalEvents();

    const core = getCore();
    if (core && core.on) {
      core.on('state', renderUI);
      core.on('bridge_status', renderBridgePill);
    }
    const br = getBridge();
    if (br && br.on) {
      br.on('status', renderBridgePill);
      br.on('symbols', (d) => populateSymbols(d && d.items));
    }

    renderUI();
    console.log('[SV5 L4-9 UI] Interfaz Multi-Combo Soberano montada (vL4-9.3).');
    return true;
  }

  function loadL5Extensions() {
 const exts = [
      { id: 'sv5-l51-script', src: './modules/sv5-l51-multi-indicators.js?v=1', globalKey: 'SV5MT5MultiIndicators' },
      { id: 'sv5-l52-core-script', src: './modules/sv5-l52-multi-bots-core.js?v=1', globalKey: 'SV5MT5MultiBotsCore' },
      { id: 'sv5-l52-ui-script', src: './modules/sv5-l52-multi-bots-ui.js?v=1', globalKey: 'SV5MT5MultiBots' },
      { id: 'sv5-l53-core-script', src: './modules/sv5-l53-multi-storage-core.js?v=1', globalKey: 'SV5MT5MultiStorageCore' },
      { id: 'sv5-l53-ui-script', src: './modules/sv5-l53-multi-storage-ui.js?v=1', globalKey: 'SV5MT5MultiStorage' }
    ];
    exts.forEach((ext) => {
      if (window[ext.globalKey] || document.getElementById(ext.id)) return;
      try {
        const s = document.createElement('script');
        s.id = ext.id;
        s.src = ext.src;
        s.async = false;
        (document.body || document.head || document.documentElement).appendChild(s);
      } catch (_) {}
    });
  }
function loadL6Extensions() {
    if (typeof document === 'undefined' || !document.head) return;
   const files = [
      { key: 'SV5M3IndConfigParams', src: './modules/sv5-l61-ind-config-params.js?v=2' },
      { key: 'SV5M3IndConfigSandbox', src: './modules/sv5-l61-ind-config-sandbox.js?v=2' },
      { key: 'SV5M3IndConfigCore', src: './modules/sv5-l61-ind-config-core.js?v=2' },
      { key: 'SV5M3IndConfigUI', src: './modules/sv5-l61-ind-config-ui.js?v=2' },
      { key: 'SV5M3BotSim', src: './modules/sv5-l62-bot-sim.js?v=5' },
      { key: 'SV5M3BotCreatorCore', src: './modules/sv5-l62-bot-core.js?v=5' },
      { key: 'SV5M3BotCodegen', src: './modules/sv5-l62-bot-codegen.js?v=5' },
      { key: 'SV5M3BotCreatorUI', src: './modules/sv5-l62-bot-ui.js?v=5' },
      { key: 'SV5M3BotAntiOvf', src: './modules/sv5-l62-bot-antiovf.js?v=7' },
      { key: 'SV5M3BotFusionCore', src: './modules/sv5-l63-fusion-core.js?v=9' },
    { key: 'SV5M3BotFusionCodegen', src: './modules/sv5-l63-fusion-codegen.js?v=9' },
    { key: 'SV5M3BotFusionUI', src: './modules/sv5-l63-fusion-ui.js?v=9' },
    { key: 'SV5M3NewsDB',    src: './modules/sv5-l64-news-db.js?v=11' },
      { key: 'SV5M3NewsCore',  src: './modules/sv5-l64-news-core.js?v=11' },
      { key: 'SV5M3NewsChart', src: './modules/sv5-l64-news-chart.js?v=11' },
      { key: 'SV5M3NewsUI',    src: './modules/sv5-l64-news-ui.js?v=11' },
      { key: 'SV5M3NewsExport', src: './modules/sv5-l64-news-export.js?v=13' },
      { key: 'SV5L65IndRuntime', src: './modules/sv5-l65-ind-runtime.js?v=18' },
      { key: 'SV5L65IndTranspiler', src: './modules/sv5-l65-ind-transpiler.js?v=20' },
      { key: 'SV5L65IndFusion', src: './modules/sv5-l65-ind-fusion.js?v=18' },
      { key: 'SV5L65IndUI', src: './modules/sv5-l65-ind-ui.js?v=18' }
    ];
    function next(i) {
      if (i >= files.length) return;
      const item = files[i];
      if (window[item.key] || document.querySelector(`script[src="${item.src}"]`)) { next(i + 1); return; }
      try {
        const s = document.createElement('script');
        s.src = item.src;
        s.async = false;
        s.onload = () => next(i + 1);
        s.onerror = () => next(i + 1);
        document.head.appendChild(s);
      } catch (_) { next(i + 1); }
    }
    next(0);
  }
  function init() {
    loadL5Extensions();
    loadL6Extensions();
    if (tryMount()) return;

    if (typeof MutationObserver !== 'undefined' && !waitObserver) {
      const root = document.body || document.documentElement;
      if (root) {
        waitObserver = new MutationObserver(() => { tryMount(); });
        try { waitObserver.observe(root, { childList: true, subtree: true }); } catch (_) {}
      }
    }
    if (!waitTimer) {
      waitTimer = setInterval(() => { tryMount(); }, 500);
    }
    try {
      if (window.SV5MT5Live && window.SV5MT5Live.on) {
        window.SV5MT5Live.on('status', () => { if (!mounted) tryMount(); });
      }
    } catch (_) {}
  }

  window.SV5MT5MultiUI = {
    __loaded: true,
    version: 'L4-9.3',
    mount: tryMount,
    openPopover,
    closePopover,
    togglePopover,
    render: renderUI
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();