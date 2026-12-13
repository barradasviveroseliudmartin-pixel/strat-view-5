/* ============================================================================
 * STRATVIEW-5 · PASO L4-8 (BLOQUE 3/3): BAR REPLAY UI + CORTADOR VISUAL
 * Archivo: modules/sv5-l48-replay-ui.js
 * Interfaz institucional TradingView 100% aislada a #sv5-mt5live-overlay.
 * - Botón "✂️ Bar Replay" montado junto a #sv5-live-ind-btn (fx Indicadores TV).
 * - Capa visual de tijeras sobre el gráfico con sombreado de futuro y tooltip.
 * - Barra flotante arrastrable (Cortar, Aleatorio, -5/-1/Play/+1/+5, Velocidad,
 *   OHLC Ticks, Scrubber, Paper Drawer y Salir a VIVO con contador +N velas).
 * - Atajos aislados a MT5 Live: Shift+R, Space, ←/→, Esc.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5LiveReplayUI && window.SV5MT5LiveReplayUI.__loaded) return;

  const STYLE_ID = 'sv5-l48-replay-styles';
  const BTN_ID = 'sv5-l48-replay-btn';
  const BAR_ID = 'sv5-l48-bar';
  const SCISSORS_ID = 'sv5-l48-scissors-layer';
  const TOAST_ID = 'sv5-l48-toast';

  let mounted = false;
  let paperOpen = false;
  let historyOpen = false;
  let hoveredIdx = -1;
  let toastTimer = null;
  let dragState = null;

  const els = {};

  function getReplay() { return window.SV5MT5LiveReplay || null; }
  function getPaper() { return window.SV5MT5LiveReplayPaper || null; }
  function getLive() { return window.SV5MT5Live || null; }

  function isOverlayOpen() {
    const ov = document.getElementById('sv5-mt5live-overlay');
    return !!(ov && ov.classList.contains('sv5-open'));
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      #${BTN_ID}{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:8px;border:1px solid rgba(56,189,248,.38);background:rgba(14,165,233,.14);color:#7dd3fc;font-size:12px;font-weight:700;cursor:pointer;transition:all .15s;white-space:nowrap}
      #${BTN_ID}:hover{background:rgba(14,165,233,.28);border-color:#38bdf8;color:#fff}
      #${BTN_ID}.is-picking{background:#0284c7;border-color:#7dd3fc;color:#fff;box-shadow:0 0 12px rgba(56,189,248,.55)}
      #${BTN_ID}.is-active{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#7dd3fc;color:#fff;box-shadow:0 0 14px rgba(37,99,235,.5)}
      #${SCISSORS_ID}{position:absolute;inset:0;z-index:48;display:none;cursor:crosshair;user-select:none;overflow:hidden}
      #${SCISSORS_ID}.is-open{display:block}
      .sv5-l48-banner{position:absolute;top:10px;left:50%;transform:translateX(-50%);background:rgba(2,132,199,.94);color:#fff;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;box-shadow:0 6px 20px rgba(0,0,0,.45);display:flex;align-items:center;gap:10px;pointer-events:auto;z-index:4}
      .sv5-l48-banner button{background:rgba(15,23,42,.55);color:#e2e8f0;border:1px solid rgba(255,255,255,.25);border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700;cursor:pointer}
      .sv5-l48-veil{position:absolute;top:0;bottom:0;right:0;background:rgba(2,6,23,.58);border-left:2px dashed #38bdf8;pointer-events:none;z-index:2}
      .sv5-l48-cutpill{position:absolute;top:52px;transform:translateX(-50%);background:rgba(15,23,42,.95);border:1px solid #38bdf8;color:#e0f2fe;padding:4px 10px;border-radius:7px;font-size:11px;font-weight:700;white-space:nowrap;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.55);z-index:3}
      #${BAR_ID}{position:fixed;bottom:28px;left:50%;transform:translateX(-50%);z-index:120;display:none;flex-direction:column;align-items:center;gap:6px;font-family:Inter,system-ui,-apple-system,sans-serif;user-select:none}
      #${BAR_ID}.is-visible{display:flex}
      .sv5-l48-dock{display:flex;align-items:center;gap:5px;padding:6px 10px;background:rgba(15,23,42,.95);backdrop-filter:blur(10px);border:1px solid rgba(56,189,248,.38);border-radius:12px;box-shadow:0 12px 34px rgba(0,0,0,.65);color:#e2e8f0;flex-wrap:nowrap}
      .sv5-l48-grip{cursor:grab;color:#64748b;padding:2px 4px;font-size:14px;line-height:1}
      .sv5-l48-grip:active{cursor:grabbing;color:#38bdf8}
      .sv5-l48-btn{background:rgba(30,41,59,.9);color:#e2e8f0;border:1px solid rgba(148,163,184,.22);border-radius:7px;padding:5px 8px;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;transition:all .12s}
      .sv5-l48-btn:hover{background:#334155;border-color:#38bdf8;color:#fff}
      .sv5-l48-btn.primary{background:#0284c7;border-color:#38bdf8;color:#fff;min-width:34px;justify-content:center}
      .sv5-l48-btn.primary.playing{background:#f59e0b;border-color:#fde68a;color:#0f172a}
      .sv5-l48-btn.on{background:rgba(14,165,233,.28);border-color:#38bdf8;color:#7dd3fc}
      .sv5-l48-btn.danger{background:rgba(220,38,38,.2);border-color:rgba(248,113,113,.45);color:#fca5a5}
      .sv5-l48-btn.danger:hover{background:#dc2626;color:#fff}
      .sv5-l48-sep{width:1px;height:20px;background:rgba(148,163,184,.2);margin:0 2px}
      .sv5-l48-sel{background:#0f172a;color:#7dd3fc;border:1px solid rgba(56,189,248,.35);border-radius:7px;padding:4px 6px;font-size:11.5px;font-weight:700;cursor:pointer;outline:none}
      .sv5-l48-scrubwrap{display:flex;align-items:center;gap:6px;padding:0 4px}
      .sv5-l48-scrub{width:118px;accent-color:#38bdf8;cursor:pointer}
      .sv5-l48-meta{font-size:11px;color:#94a3b8;font-variant-numeric:tabular-nums;white-space:nowrap}
      .sv5-l48-meta b{color:#e2e8f0}
      .sv5-l48-paper{width:min(760px,94vw);background:rgba(15,23,42,.97);backdrop-filter:blur(12px);border:1px solid rgba(56,189,248,.35);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.7);padding:9px 12px;color:#e2e8f0;display:none;flex-direction:column;gap:8px}
      .sv5-l48-paper.is-open{display:flex}
      .sv5-l48-pmetrics{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;border-bottom:1px solid rgba(148,163,184,.16);padding-bottom:6px}
      .sv5-l48-pmetrics .m{display:inline-flex;align-items:center;gap:4px;color:#94a3b8}
      .sv5-l48-pmetrics .m b{color:#f8fafc;font-variant-numeric:tabular-nums}
      .sv5-l48-porder{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
      .sv5-l48-buy{background:#16a34a;color:#fff;border:none;border-radius:7px;padding:6px 14px;font-size:12px;font-weight:800;cursor:pointer}
      .sv5-l48-buy:hover{background:#22c55e}
      .sv5-l48-sell{background:#dc2626;color:#fff;border:none;border-radius:7px;padding:6px 14px;font-size:12px;font-weight:800;cursor:pointer}
      .sv5-l48-sell:hover{background:#ef4444}
      .sv5-l48-field{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:#94a3b8;background:rgba(30,41,59,.8);border:1px solid rgba(148,163,184,.2);border-radius:7px;padding:3px 7px}
      .sv5-l48-field input{width:52px;background:transparent;border:none;color:#f8fafc;font-size:11.5px;font-weight:700;outline:none;text-align:right}
      .sv5-l48-poslist{display:flex;flex-direction:column;gap:4px;max-height:112px;overflow-y:auto}
      .sv5-l48-posrow{display:flex;align-items:center;justify-content:space-between;gap:6px;background:rgba(30,41,59,.72);border:1px solid rgba(148,163,184,.16);border-radius:7px;padding:4px 8px;font-size:11.5px}
      .sv5-l48-hist{max-height:125px;overflow-y:auto;border-top:1px solid rgba(148,163,184,.16);padding-top:5px;font-size:11px}
      .sv5-l48-hist table{width:100%;border-collapse:collapse}
      .sv5-l48-hist th,.sv5-l48-hist td{padding:3px 5px;text-align:left;border-bottom:1px solid rgba(148,163,184,.1)}
      .sv5-l48-hist th{color:#94a3b8;font-weight:700}
      #${TOAST_ID}{position:fixed;top:66px;left:50%;transform:translateX(-50%);z-index:160;background:rgba(15,23,42,.96);border:1px solid #38bdf8;color:#f0f9ff;padding:7px 14px;border-radius:9px;font-size:12px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.55);display:none;pointer-events:none}
      #${TOAST_ID}.show{display:block}
    `;
    document.head.appendChild(st);
  }

  function showToast(msg, ms) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (els.toast) els.toast.classList.remove('show'); }, ms || 2200);
  }

  function mountHeaderButton() {
    if (document.getElementById(BTN_ID)) { els.headerBtn = document.getElementById(BTN_ID); return true; }
    const indBtn = document.getElementById('sv5-live-ind-btn');
    if (!indBtn || !indBtn.parentElement) return false;

    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.title = 'Cortador de Gráfico / Bar Replay exclusivo MT5 Live (Atajo: Shift+R)';
    btn.innerHTML = '✂️ Bar Replay';
    btn.addEventListener('click', () => {
      const R = getReplay();
      if (!R) return;
      const st = R.getState();
      if (st.mode === 'picking') { R.cancelPickMode(); return; }
      if (!st.active) {
        const res = R.startPickMode();
        if (!res.ok) showToast('⚠️ ' + (res.error || 'No se pudo iniciar Bar Replay'), 3000);
      } else if (els.bar) {
        els.bar.classList.toggle('is-visible');
      }
    });
    indBtn.insertAdjacentElement('afterend', btn);
    els.headerBtn = btn;
    return true;
  }

  function resolveIndexFromClientX(clientX) {
    const R = getReplay(), live = getLive();
    const cont = document.getElementById('sv5-live-chart-container');
    if (!R || !live || !cont) return -1;
    const candles = R.getFullCandles();
    if (!candles.length) return -1;
    const rect = cont.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const chart = live.getChart && live.getChart();
    if (chart && typeof chart.timeScale === 'function') {
      const ts = chart.timeScale();
      try {
        if (typeof ts.coordinateToLogical === 'function') {
          const log = ts.coordinateToLogical(x);
          if (log !== null && Number.isFinite(log)) {
            return Math.max(1, Math.min(candles.length - 1, Math.round(log)));
          }
        }
        if (typeof ts.coordinateToTime === 'function') {
          const t = ts.coordinateToTime(x);
          if (t !== null && Number.isFinite(Number(t))) {
            const idx = R.findIndexByTime(Number(t));
            if (idx >= 0) return Math.max(1, idx);
          }
        }
      } catch (_) {}
    }
    const ratio = rect.width > 0 ? x / rect.width : 0.5;
    return Math.max(1, Math.min(candles.length - 1, Math.round(ratio * (candles.length - 1))));
  }

  function buildScissorsLayer() {
    const cont = document.getElementById('sv5-live-chart-container');
    if (!cont || document.getElementById(SCISSORS_ID)) return;
    if (getComputedStyle(cont).position === 'static') cont.style.position = 'relative';

    const layer = document.createElement('div');
    layer.id = SCISSORS_ID;
    layer.innerHTML =
      `<div class="sv5-l48-banner">` +
        `<span>✂️ MODO CORTADOR — Haz clic en la vela donde deseas cortar el gráfico</span>` +
        `<button type="button" data-act="rand">🎲 Aleatorio</button>` +
        `<button type="button" data-act="cancel">Esc · Cancelar</button>` +
      `</div>` +
      `<div class="sv5-l48-veil"></div>` +
      `<div class="sv5-l48-cutpill">✂️ Mueve el cursor sobre las velas...</div>`;

    const veil = layer.querySelector('.sv5-l48-veil');
    const pill = layer.querySelector('.sv5-l48-cutpill');

    layer.querySelector('[data-act="cancel"]').addEventListener('click', (e) => {
      e.stopPropagation();
      const R = getReplay(); if (R) R.cancelPickMode();
    });
    layer.querySelector('[data-act="rand"]').addEventListener('click', (e) => {
      e.stopPropagation();
      const R = getReplay();
      if (R) {
        const res = R.cutRandom();
        if (res.ok) showToast(`🎲 Corte aleatorio en vela #${res.cutIndex + 1}`);
      }
    });

    layer.addEventListener('mousemove', (e) => {
      const R = getReplay();
      if (!R || R.getState().mode !== 'picking') return;
      const rect = layer.getBoundingClientRect();
      const x = Math.max(10, Math.min(rect.width - 10, e.clientX - rect.left));
      const idx = resolveIndexFromClientX(e.clientX);
      hoveredIdx = idx;
      veil.style.left = x + 'px';
      const candles = R.getFullCandles();
      const c = candles[idx];
      if (c) {
        const st = R.getState();
        pill.textContent = `✂️ Cortar aquí · Vela #${idx + 1}/${candles.length} · ${R.fmtTimeUTC(c.time)} · C:${c.close.toFixed(st.digits)}`;
      }
      pill.style.left = Math.max(150, Math.min(rect.width - 150, x)) + 'px';
    });

    layer.addEventListener('click', (e) => {
      if (e.target.closest('.sv5-l48-banner')) return;
      e.preventDefault();
      e.stopPropagation();
      const R = getReplay();
      if (!R || R.getState().mode !== 'picking') return;
      const idx = hoveredIdx >= 1 ? hoveredIdx : resolveIndexFromClientX(e.clientX);
      if (idx >= 1) {
        const res = R.cutAtIndex(idx);
        if (res.ok) showToast(`✂️ Gráfico cortado en vela #${idx + 1} (${R.fmtTimeUTC(res.state.currentCandle.time)})`);
      }
    });

    layer.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const R = getReplay(); if (R) R.cancelPickMode();
    });

    cont.appendChild(layer);
    els.scissors = layer;
  }

  function buildTransportBar() {
    const ov = document.getElementById('sv5-mt5live-overlay');
    if (!ov || document.getElementById(BAR_ID)) return;

    const R = getReplay();
    const speeds = (R && R.VALID_SPEEDS) || [0.25, 0.5, 1, 2, 3, 5, 10, 20];
    const speedOpts = speeds.map((s) => `<option value="${s}">${s}x</option>`).join('');

    const bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.innerHTML = `
      <div class="sv5-l48-paper" id="sv5-l48-paper-panel">
        <div class="sv5-l48-pmetrics" data-el="pmetrics"></div>
        <div class="sv5-l48-porder">
          <button type="button" class="sv5-l48-buy" data-act="buy">🟢 BUY</button>
          <button type="button" class="sv5-l48-sell" data-act="sell">🔴 SELL</button>
          <label class="sv5-l48-field">Lot <input type="number" step="0.01" min="0.01" max="100" data-in="lot"></label>
          <label class="sv5-l48-field">SL(pips) <input type="number" step="1" min="0" max="5000" data-in="slPips"></label>
          <label class="sv5-l48-field">TP(pips) <input type="number" step="1" min="0" max="10000" data-in="tpPips"></label>
          <label class="sv5-l48-field">Spr(pts) <input type="number" step="1" min="0" max="500" data-in="spreadPts"></label>
          <button type="button" class="sv5-l48-btn" data-act="toggle-hist">📜 Historial (0)</button>
          <button type="button" class="sv5-l48-btn" data-act="csv">⬇ CSV</button>
          <button type="button" class="sv5-l48-btn danger" data-act="reset-paper">↻ Reset</button>
        </div>
        <div class="sv5-l48-poslist" data-el="poslist"></div>
        <div class="sv5-l48-hist" data-el="hist" style="display:none;"></div>
      </div>
      <div class="sv5-l48-dock">
        <span class="sv5-l48-grip" data-el="grip" title="Arrastrar barra">⋮⋮</span>
        <button type="button" class="sv5-l48-btn" data-act="pick" title="Elegir nuevo punto de corte (Shift+R)">✂️ Cortar</button>
        <button type="button" class="sv5-l48-btn" data-act="rand" title="Corte aleatorio ciego">🎲</button>
        <span class="sv5-l48-sep"></span>
        <button type="button" class="sv5-l48-btn" data-act="back5" title="Retroceder 5 velas">⏮</button>
        <button type="button" class="sv5-l48-btn" data-act="back1" title="Retroceder 1 vela (←)">⏪</button>
        <button type="button" class="sv5-l48-btn primary" data-act="play" title="Reproducir / Pausar (Space)">▶</button>
        <button type="button" class="sv5-l48-btn" data-act="fwd1" title="Avanzar 1 vela (→)">⏩</button>
        <button type="button" class="sv5-l48-btn" data-act="fwd5" title="Avanzar 5 velas">⏭</button>
        <span class="sv5-l48-sep"></span>
        <select class="sv5-l48-sel" data-el="speed" title="Velocidad (velas/seg)">${speedOpts}</select>
        <button type="button" class="sv5-l48-btn" data-act="ticks" title="Animación intrabar OHLC (4 micro-ticks/vela)">⚡ Ticks</button>
        <div class="sv5-l48-scrubwrap">
          <input type="range" class="sv5-l48-scrub" data-el="scrub" min="1" max="100" value="50">
          <span class="sv5-l48-meta" data-el="meta"><b>0/0</b> · --</span>
        </div>
        <span class="sv5-l48-sep"></span>
        <button type="button" class="sv5-l48-btn" data-act="paper" title="Simulador Paper Trading Replay">💼 Paper</button>
        <button type="button" class="sv5-l48-btn danger" data-act="exit" title="Salir de Replay y restaurar MT5 VIVO">🔴 VIVO</button>
      </div>
    `;

    ov.appendChild(bar);
    els.bar = bar;
    els.paperPanel = bar.querySelector('#sv5-l48-paper-panel');
    els.pmetrics = bar.querySelector('[data-el="pmetrics"]');
    els.poslist = bar.querySelector('[data-el="poslist"]');
    els.hist = bar.querySelector('[data-el="hist"]');
    els.speedSel = bar.querySelector('[data-el="speed"]');
    els.scrub = bar.querySelector('[data-el="scrub"]');
    els.meta = bar.querySelector('[data-el="meta"]');
    els.playBtn = bar.querySelector('[data-act="play"]');
    els.ticksBtn = bar.querySelector('[data-act="ticks"]');
    els.paperBtn = bar.querySelector('[data-act="paper"]');
    els.exitBtn = bar.querySelector('[data-act="exit"]');
    els.histBtn = bar.querySelector('[data-act="toggle-hist"]');

    // Toast
    const toast = document.createElement('div');
    toast.id = TOAST_ID;
    ov.appendChild(toast);
    els.toast = toast;

    // Restaurar posición guardada de la barra
    const savedPos = R && R.getPrefs ? R.getPrefs().barPos : null;
    if (savedPos && Number.isFinite(savedPos.x) && Number.isFinite(savedPos.y)) {
      bar.style.left = Math.max(12, Math.min(window.innerWidth - 260, savedPos.x)) + 'px';
      bar.style.top = Math.max(50, Math.min(window.innerHeight - 70, savedPos.y)) + 'px';
      bar.style.bottom = 'auto';
      bar.style.transform = 'none';
    }

    // Drag de la barra flotante
    const grip = bar.querySelector('[data-el="grip"]');
    grip.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const r = bar.getBoundingClientRect();
      dragState = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      bar.style.left = r.left + 'px';
      bar.style.top = r.top + 'px';
      bar.style.bottom = 'auto';
      bar.style.transform = 'none';
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragState || !els.bar) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 180, e.clientX - dragState.dx));
      const ny = Math.max(46, Math.min(window.innerHeight - 54, e.clientY - dragState.dy));
      els.bar.style.left = nx + 'px';
      els.bar.style.top = ny + 'px';
    });
    window.addEventListener('mouseup', () => {
      if (!dragState || !els.bar) return;
      const r = els.bar.getBoundingClientRect();
      const R2 = getReplay();
      if (R2 && R2.saveBarPosition) R2.saveBarPosition({ x: Math.round(r.left), y: Math.round(r.top) });
      dragState = null;
    });

    // Acciones de la barra
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      const R2 = getReplay(), P = getPaper();
      if (!R2) return;

      if (act === 'pick') R2.startPickMode();
      else if (act === 'rand') { const r = R2.cutRandom(); if (r.ok) showToast(`🎲 Corte aleatorio en vela #${r.cutIndex + 1}`); }
      else if (act === 'back5') R2.stepBack(5);
      else if (act === 'back1') R2.stepBack(1);
      else if (act === 'play') R2.togglePlay();
      else if (act === 'fwd1') R2.stepForward(1);
      else if (act === 'fwd5') R2.stepForward(5);
      else if (act === 'ticks') R2.setSubBarMode(R2.getState().subBarMode === 'ticks' ? 'bar' : 'ticks');
      else if (act === 'paper') { paperOpen = !paperOpen; renderPaper(); }
      else if (act === 'exit') {
        const n = R2.getState().newLiveBarsCount;
        R2.exitToLive();
        showToast(n > 0 ? `🔴 Restaurado a MT5 VIVO (+${n} velas nuevas)` : '🔴 Restaurado a MT5 VIVO');
      } else if (P && act === 'buy') {
        const res = P.openOrder({ side: 'BUY' });
        if (res.ok) showToast(`🟢 BUY ${res.position.lot.toFixed(2)} @ ${res.position.entryPrice.toFixed(res.position.digits)}`);
      } else if (P && act === 'sell') {
        const res = P.openOrder({ side: 'SELL' });
        if (res.ok) showToast(`🔴 SELL ${res.position.lot.toFixed(2)} @ ${res.position.entryPrice.toFixed(res.position.digits)}`);
      } else if (P && act === 'toggle-hist') {
        historyOpen = !historyOpen; renderPaper();
      } else if (P && act === 'csv') {
        if (!P.downloadCSV()) showToast('⚠️ Sin trades cerrados para exportar.');
      } else if (P && act === 'reset-paper') {
        P.resetSession(); showToast('↻ Sesión Paper Replay reiniciada.');
      } else if (P && act === 'pos-be') {
        P.moveSLToBreakeven(Number(btn.getAttribute('data-id')));
        showToast('🛡️ SL movido a Breakeven');
      } else if (P && act === 'pos-half') {
        P.closePosition(Number(btn.getAttribute('data-id')), { pct: 0.5 });
        showToast('✂️ Cierre parcial 50% ejecutado');
      } else if (P && act === 'pos-close') {
        P.closePosition(Number(btn.getAttribute('data-id')));
      } else if (P && act === 'close-all') {
        P.closeAllPositions('CLOSE_ALL');
      }
    });

    els.speedSel.addEventListener('change', () => {
      const R2 = getReplay(); if (R2) R2.setSpeed(Number(els.speedSel.value));
    });

    els.scrub.addEventListener('input', () => {
      const R2 = getReplay(); if (R2) R2.jumpToIndex(Number(els.scrub.value));
    });

    // Inputs Paper config
    bar.querySelectorAll('[data-in]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const P = getPaper(); if (!P) return;
        const k = inp.getAttribute('data-in');
        const cfg = {}; cfg[k] = Number(inp.value);
        P.setConfig(cfg);
      });
    });
  }

  function renderState() {
    const R = getReplay();
    if (!R) return;
    const st = R.getState();

    if (els.headerBtn) {
      els.headerBtn.classList.toggle('is-picking', st.mode === 'picking');
      els.headerBtn.classList.toggle('is-active', st.active && st.mode !== 'picking');
      els.headerBtn.innerHTML = st.mode === 'picking'
        ? '✂️ Elige vela...'
        : (st.active ? '✂️ Replay ACTIVO' : '✂️ Bar Replay');
    }

    if (els.scissors) {
      els.scissors.classList.toggle('is-open', st.mode === 'picking');
    }

    if (els.bar) {
      els.bar.classList.toggle('is-visible', st.active && st.mode !== 'picking');
      if (els.playBtn) {
        const playing = st.mode === 'playing';
        els.playBtn.textContent = playing ? '⏸' : '▶';
        els.playBtn.classList.toggle('playing', playing);
      }
      if (els.speedSel) els.speedSel.value = String(st.speed);
      if (els.ticksBtn) els.ticksBtn.classList.toggle('on', st.subBarMode === 'ticks');
      if (els.scrub && st.totalCandles > 1) {
        els.scrub.max = String(st.totalCandles - 1);
        els.scrub.value = String(Math.max(1, st.cutIndex));
      }
      if (els.meta) {
        els.meta.innerHTML = `<b>${st.cutIndex + 1}/${st.totalCandles}</b> · ${st.currentTimeText}`;
      }
      if (els.exitBtn) {
        els.exitBtn.textContent = st.newLiveBarsCount > 0 ? `🔴 VIVO (+${st.newLiveBarsCount})` : '🔴 VIVO';
      }
    }
    renderPaper();
  }

  function renderPaper() {
    const P = getPaper();
    if (!P || !els.paperPanel) return;
    const st = P.getStats();

    if (els.paperBtn) {
      els.paperBtn.classList.toggle('on', paperOpen);
      els.paperBtn.textContent = st.openCount > 0 ? `💼 Paper (${st.openCount})` : '💼 Paper';
    }
    els.paperPanel.classList.toggle('is-open', paperOpen);
    if (!paperOpen) return;

    const flCol = st.floatingPnl >= 0 ? '#22c55e' : '#f43f5e';
    const netCol = st.netPnl >= 0 ? '#22c55e' : '#f43f5e';
    els.pmetrics.innerHTML =
      `<span class="m">Bal:<b>$${st.balance.toFixed(2)}</b></span>` +
      `<span class="m">Eq:<b>$${st.equity.toFixed(2)}</b></span>` +
      `<span class="m">Flot:<b style="color:${flCol}">${st.floatingPnl >= 0 ? '+' : ''}$${st.floatingPnl.toFixed(2)}</b></span>` +
      `<span class="m">Neto:<b style="color:${netCol}">${st.netPnl >= 0 ? '+' : ''}$${st.netPnl.toFixed(2)} (${st.returnPct}%)</b></span>` +
      `<span class="m">WR:<b>${st.winRate}%</b></span>` +
      `<span class="m">PF:<b>${st.profitFactor}</b></span>` +
      `<span class="m">DD:<b>${st.maxDrawdownPct}%</b></span>`;

    const setIn = (k, v) => {
      const el = els.paperPanel.querySelector(`[data-in="${k}"]`);
      if (el && document.activeElement !== el) el.value = String(v);
    };
    setIn('lot', st.lot); setIn('slPips', st.slPips); setIn('tpPips', st.tpPips); setIn('spreadPts', st.spreadPts);
    if (els.histBtn) els.histBtn.textContent = `📜 Historial (${st.totalTrades})`;

    // Posiciones abiertas
    if (st.openPositions.length) {
      const rows = st.openPositions.map((p) => {
        const col = p.floatingPnl >= 0 ? '#22c55e' : '#f43f5e';
        const sCol = p.side === 'BUY' ? '#22c55e' : '#ef4444';
        return `<div class="sv5-l48-posrow">` +
          `<span><b style="color:${sCol}">${p.side}</b> ${p.lot.toFixed(2)} @ ${p.entryPrice.toFixed(p.digits)} ` +
          `<span style="color:#94a3b8;">SL:${p.sl ?? '-'} TP:${p.tp ?? '-'}</span></span>` +
          `<span style="color:${col};font-weight:800;">${p.floatingPnl >= 0 ? '+' : ''}$${p.floatingPnl.toFixed(2)} (${p.floatingPips}p)</span>` +
          `<span style="display:inline-flex;gap:4px;">` +
            `<button type="button" class="sv5-l48-btn" data-act="pos-be" data-id="${p.id}" title="Mover SL a Breakeven">BE</button>` +
            `<button type="button" class="sv5-l48-btn" data-act="pos-half" data-id="${p.id}" title="Cerrar 50%">50%</button>` +
            `<button type="button" class="sv5-l48-btn danger" data-act="pos-close" data-id="${p.id}" title="Cerrar completa">✕</button>` +
          `</span></div>`;
      }).join('');
      const closeAll = st.openPositions.length > 1
        ? `<div style="text-align:right;"><button type="button" class="sv5-l48-btn danger" data-act="close-all">Cerrar Todas (${st.openPositions.length})</button></div>`
        : '';
      els.poslist.innerHTML = rows + closeAll;
    } else {
      els.poslist.innerHTML = '';
    }

    // Historial de trades cerrados
    els.hist.style.display = historyOpen ? 'block' : 'none';
    if (historyOpen) {
      if (!st.closedTrades.length) {
        els.hist.innerHTML = '<div style="color:#64748b;padding:4px;">Aún no hay operaciones cerradas en esta sesión Replay.</div>';
      } else {
        const last = st.closedTrades.slice(-12).reverse();
        const trs = last.map((t) => {
          const c = t.pnl >= 0 ? '#22c55e' : '#f43f5e';
          return `<tr><td>#${t.id}</td><td style="color:${t.side === 'BUY' ? '#22c55e' : '#ef4444'};font-weight:700;">${t.side}</td>` +
            `<td>${t.lot.toFixed(2)}</td><td>${t.entryPrice}</td><td>${t.exitPrice}</td>` +
            `<td>${t.pips}p</td><td style="color:${c};font-weight:700;">${t.pnl >= 0 ? '+' : ''}$${t.pnl.toFixed(2)}</td><td>${t.reason}</td></tr>`;
        }).join('');
        els.hist.innerHTML = `<table><thead><tr><th>ID</th><th>Lado</th><th>Lot</th><th>Entrada</th><th>Salida</th><th>Pips</th><th>PnL</th><th>Motivo</th></tr></thead><tbody>${trs}</tbody></table>`;
      }
    }
  }

  function bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (!isOverlayOpen()) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;

      const R = getReplay();
      if (!R) return;
      const st = R.getState();

      if (e.shiftKey && !e.ctrlKey && !e.altKey && (e.key === 'R' || e.key === 'r')) {
        e.preventDefault();
        if (st.mode === 'picking') R.cancelPickMode();
        else { const r = R.startPickMode(); if (!r.ok) showToast('⚠️ ' + (r.error || 'Error')); }
        return;
      }
      if (st.mode === 'picking' && e.key === 'Escape') {
        e.preventDefault();
        R.cancelPickMode();
        return;
      }
      if (!st.active) return;

      if (e.code === 'Space' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        R.togglePlay();
      } else if (e.key === 'ArrowRight' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        R.stepForward(e.shiftKey ? 5 : 1);
      } else if (e.key === 'ArrowLeft' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        R.stepBack(e.shiftKey ? 5 : 1);
      }
    });
  }

  function init() {
    if (mounted) return;
    if (!document.getElementById('sv5-mt5live-overlay') || !document.getElementById('sv5-live-ind-btn')) {
      setTimeout(init, 350);
      return;
    }
    mounted = true;
    injectStyles();
    mountHeaderButton();
    buildScissorsLayer();
    buildTransportBar();
    bindKeyboard();

    const R = getReplay();
    const P = getPaper();
    if (P && typeof P.bindToReplay === 'function') P.bindToReplay();
    if (R) {
      R.on('state', renderState);
      R.on('pick', renderState);
      R.on('ended', () => showToast('🏁 Fin del historial Replay alcanzado'));
    }
    if (P) {
      P.on('change', renderPaper);
      P.on('trade_closed', (t) => {
        if (t && (t.reason === 'TP' || t.reason === 'SL')) {
          showToast(t.reason === 'TP' ? `🎯 TP alcanzado +$${t.pnl.toFixed(2)}` : `🛑 SL alcanzado -$${Math.abs(t.pnl).toFixed(2)}`);
        }
      });
    }
    renderState();
    console.log('[SV5 L4-8 UI] Interfaz Bar Replay + Cortador montada (vL4-8.3).');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SV5MT5LiveReplayUI = {
    __loaded: true, version: 'L4-8.3',
    renderState, renderPaper, showToast,
    togglePaperPanel: () => { paperOpen = !paperOpen; renderPaper(); }
  };
})();