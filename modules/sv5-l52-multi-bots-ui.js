/* ============================================================================
 * STRATVIEW-5 — FASE L5 / PASO L5-2 (BLOQUE 2/2): INTERFAZ BOTS MULTI-COMBO
 * Archivo: modules/sv5-l52-multi-bots-ui.js (vL5-2.0)
 * Inyecta boton 🤖 en headers #2..#8, HUD compacto in-place (60 FPS sin
 * parpadeo), lineas Entry/SL/Trailing SL/TP en vivo y Modal Gestor z-index 9660.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiBots && window.SV5MT5MultiBots.__loaded) return;

  const STYLE_ID = 'sv5-l52-style';
  const MODAL_ID = 'sv5-l52-picker-backdrop';
  const CSS_TEXT = `
    .sv5-l52-bot-btn{height:19px;min-width:24px;padding:0 5px;border-radius:4px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:800;cursor:pointer;flex-shrink:0;display:inline-flex;align-items:center;gap:3px;}
    .sv5-l52-bot-btn:hover{border-color:#10b981;color:#6ee7b7;background:#064e3b;}
    .sv5-l52-bot-btn.has-bot{background:rgba(16,185,129,0.22);border-color:#10b981;color:#6ee7b7;}
    .sv5-l52-hud{position:absolute;top:6px;left:6px;z-index:5;display:flex;flex-direction:column;gap:4px;pointer-events:none;max-width:calc(100% - 78px);}
    .sv5-l52-chip{pointer-events:auto;display:inline-flex;align-items:center;gap:5px;padding:3px 7px;border-radius:6px;background:rgba(15,23,42,0.88);border:1px solid rgba(16,185,129,0.45);color:#e2e8f0;font-family:ui-sans-serif,system-ui,sans-serif;font-size:10px;backdrop-filter:blur(4px);box-shadow:0 4px 12px rgba(0,0,0,0.42);flex-wrap:wrap;}
    .sv5-l52-chip-name{font-weight:800;color:#6ee7b7;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}
    .sv5-l52-chip-pos{padding:1px 5px;border-radius:4px;font-weight:800;font-size:9.5px;}
    .sv5-l52-chip-pos.long{background:rgba(16,185,129,0.22);color:#6ee7b7;border:1px solid rgba(16,185,129,0.5);}
    .sv5-l52-chip-pos.short{background:rgba(239,68,68,0.22);color:#fca5a5;border:1px solid rgba(239,68,68,0.5);}
    .sv5-l52-chip-pos.flat{background:rgba(100,116,139,0.2);color:#94a3b8;border:1px solid rgba(100,116,139,0.4);}
    .sv5-l52-chip-pnl.pos{color:#34d399;font-weight:800;}
    .sv5-l52-chip-pnl.neg{color:#f87171;font-weight:800;}
    .sv5-l52-chip-act{height:17px;padding:0 5px;border-radius:4px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:9.5px;font-weight:700;cursor:pointer;}
    .sv5-l52-chip-act:hover{border-color:#38bdf8;color:#fff;}
    .sv5-l52-chip-act.close{border-color:rgba(239,68,68,0.55);color:#fca5a5;}
    .sv5-l52-chip-act.close:hover{background:rgba(239,68,68,0.3);color:#fff;}
    #${MODAL_ID}{position:fixed;inset:0;z-index:9660;background:rgba(2,6,23,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;}
    .sv5-l52-modal{width:min(640px,95vw);max-height:85vh;display:flex;flex-direction:column;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.8);color:#e2e8f0;overflow:hidden;}
    .sv5-l52-m-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;background:#111827;border-bottom:1px solid #1e293b;}
    .sv5-l52-m-title{font-size:13.5px;font-weight:800;color:#f8fafc;display:flex;align-items:center;gap:8px;}
    .sv5-l52-pill{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:rgba(16,185,129,0.16);color:#6ee7b7;border:1px solid rgba(16,185,129,0.4);}
    .sv5-l52-m-sub{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:9px 14px;border-bottom:1px solid #1e293b;background:#0b1220;}
    .sv5-l52-search{flex:1;min-width:140px;height:28px;padding:0 9px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:12px;outline:none;}
    .sv5-l52-search:focus{border-color:#10b981;}
    .sv5-l52-btn{height:27px;padding:0 9px;border-radius:6px;font-size:11px;font-weight:700;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer;white-space:nowrap;}
    .sv5-l52-btn:hover{border-color:#38bdf8;color:#fff;background:#1e3a5f;}
    .sv5-l52-btn.ok{border-color:rgba(16,185,129,0.55);background:rgba(16,185,129,0.18);color:#6ee7b7;}
    .sv5-l52-btn.ok:hover{background:rgba(16,185,129,0.34);color:#fff;}
    .sv5-l52-btn.all{border-color:rgba(245,158,11,0.55);background:rgba(245,158,11,0.16);color:#fde047;}
    .sv5-l52-btn.all:hover{background:rgba(245,158,11,0.3);color:#fff;}
    .sv5-l52-btn.danger{border-color:rgba(239,68,68,0.5);background:rgba(239,68,68,0.15);color:#fca5a5;}
    .sv5-l52-btn.danger:hover{background:rgba(239,68,68,0.3);color:#fff;}
    .sv5-l52-btn.is-on{border-color:#10b981;background:rgba(16,185,129,0.22);color:#6ee7b7;}
    .sv5-l52-m-body{flex:1;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:8px;}
    .sv5-l52-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:8px;border:1px solid #1e293b;background:#111827;}
    .sv5-l52-row.is-active{border-color:rgba(16,185,129,0.55);background:rgba(16,185,129,0.08);}
    .sv5-l52-row-info{min-width:0;flex:1;}
    .sv5-l52-row-name{font-size:12.5px;font-weight:700;color:#f8fafc;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .sv5-l52-row-meta{font-size:10.5px;color:#94a3b8;margin-top:2px;line-height:1.35;}
    .sv5-l52-row-acts{display:flex;align-items:center;gap:5px;flex-shrink:0;flex-wrap:wrap;}
    .sv5-l52-m-ftr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px;background:#111827;border-top:1px solid #1e293b;font-size:11px;color:#94a3b8;}
  `;

  const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const getMultiCore = () => window.SV5MT5MultiCore || null;
  const getBotCore = () => window.SV5MT5MultiBotsCore || null;
  const lwcStyle = (st) => {
    if (!window.LightweightCharts || !window.LightweightCharts.LineStyle) return 0;
    const LS = window.LightweightCharts.LineStyle;
    return st === 'dashed' ? LS.Dashed : (st === 'dotted' ? LS.Dotted : LS.Solid);
  };

  const uiStates = new Map();
  let wired = false, waitTimer = null;

  function getUiState(pid) {
    let us = uiStates.get(pid);
    if (!us) { us = { botBtn: null, hudEl: null, chipEls: new Map(), priceLines: [] }; uiStates.set(pid, us); }
    return us;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style'); st.id = STYLE_ID; st.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(st);
  }

  function updateBotButton(pid) {
    const us = uiStates.get(pid), bc = getBotCore();
    if (!us || !us.botBtn || !bc) return;
    const m = bc.getLiveBotsMap(pid), count = m ? m.size : 0;
    us.botBtn.classList.toggle('has-bot', count > 0);
    us.botBtn.textContent = count > 0 ? `🤖 ${count}` : '🤖';
    us.botBtn.title = count > 0 ? `Bots Paper Live activos (${count}) — Clic para gestionar` : 'Montar Bots Paper Live en esta ventana (opcional)';
  }

  function ensureBotButton(pid) {
    const mc = getMultiCore(), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
    if (!rt || !rt.headerEl) return null;
    const us = getUiState(pid);
    if (us.botBtn && us.botBtn.isConnected) { updateBotButton(pid); return us.botBtn; }
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sv5-l52-bot-btn'; btn.dataset.paneId = pid; btn.textContent = '🤖';
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openPickerForPane(pid); });
    if (rt.volBtn && rt.volBtn.parentNode === rt.headerEl) rt.headerEl.insertBefore(btn, rt.volBtn);
    else rt.headerEl.appendChild(btn);
    us.botBtn = btn; updateBotButton(pid);
    return btn;
  }

  function ensureHud(pid) {
    const mc = getMultiCore(), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
    if (!rt || !rt.bodyEl) return null;
    const us = getUiState(pid);
    if (!us.hudEl || !us.hudEl.isConnected) {
      const h = document.createElement('div'); h.className = 'sv5-l52-hud';
      rt.bodyEl.appendChild(h); us.hudEl = h; us.chipEls.clear();
    }
    return us.hudEl;
  }

  function clearPaneLines(pid) {
    const us = uiStates.get(pid); if (!us) return;
    const mc = getMultiCore(), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
    if (rt && rt.candleSeries && us.priceLines.length) us.priceLines.forEach((pl) => { try { rt.candleSeries.removePriceLine(pl); } catch (_) {} });
    us.priceLines = [];
  }

  function updateHudValues(pid) {
    const us = uiStates.get(pid), bc = getBotCore();
    if (!us || !bc) return;
    const bots = bc.getLiveBotsMap(pid);
    if (!bots || !bots.size) return;
    if (us.chipEls.size !== bots.size) { rebuildHud(pid); return; }
    bots.forEach((bot) => {
      const refs = us.chipEls.get(bot.id); if (!refs) return;
      const p = bot.openPos, eq = bot.balance + (p ? p.floatingPnl : 0);
      const netPct = ((eq - bot.config.initialCapital) / Math.max(1, bot.config.initialCapital)) * 100;
      refs.pnlEl.className = `sv5-l52-chip-pnl ${netPct >= 0 ? 'pos' : 'neg'}`;
      refs.pnlEl.textContent = `$${eq.toFixed(0)} (${netPct >= 0 ? '+' : ''}${netPct.toFixed(1)}%)`;
      refs.posEl.className = `sv5-l52-chip-pos ${p ? (p.dir === 'LONG' ? 'long' : 'short') : 'flat'}`;
      refs.posEl.textContent = p ? `${p.dir} ${p.floatingPnl >= 0 ? '+' : ''}$${p.floatingPnl.toFixed(2)} (${p.floatingPips >= 0 ? '+' : ''}${p.floatingPips}p)` : 'SIN POS';
      refs.closeBtn.style.display = p ? '' : 'none';
    });
  }

  function rebuildHud(pid) {
    const us = getUiState(pid), bc = getBotCore(); if (!bc) return;
    const bots = bc.getLiveBotsMap(pid);
    us.chipEls.clear();
    if (!bots || !bots.size) { if (us.hudEl) us.hudEl.innerHTML = ''; return; }
    const hud = ensureHud(pid); if (!hud) return;
    hud.innerHTML = '';
    bots.forEach((bot) => {
      const chip = document.createElement('div'); chip.className = 'sv5-l52-chip'; chip.dataset.botId = bot.id;
      const nm = document.createElement('span'); nm.className = 'sv5-l52-chip-name'; nm.textContent = `🤖 ${bot.title}`; nm.title = bot.title;
      nm.addEventListener('click', () => openPickerForPane(pid));
      const pnlEl = document.createElement('span'); pnlEl.className = 'sv5-l52-chip-pnl pos';
      const posEl = document.createElement('span'); posEl.className = 'sv5-l52-chip-pos flat';
      const closeBtn = document.createElement('button'); closeBtn.type = 'button'; closeBtn.className = 'sv5-l52-chip-act close'; closeBtn.textContent = '✖'; closeBtn.title = 'Cerrar posición manual';
      closeBtn.addEventListener('click', (e) => { e.stopPropagation(); bc.closeManualForPane(pid, bot.id); });
      const gearBtn = document.createElement('button'); gearBtn.type = 'button'; gearBtn.className = 'sv5-l52-chip-act'; gearBtn.textContent = '⚙'; gearBtn.title = 'Gestionar bots';
      gearBtn.addEventListener('click', (e) => { e.stopPropagation(); openPickerForPane(pid); });
      chip.appendChild(nm); chip.appendChild(pnlEl); chip.appendChild(posEl); chip.appendChild(closeBtn); chip.appendChild(gearBtn);
      hud.appendChild(chip);
      us.chipEls.set(bot.id, { chip, pnlEl, posEl, closeBtn });
    });
    updateHudValues(pid);
  }

  function syncPaneVisuals(pid) {
    const bc = getBotCore(), mc = getMultiCore(); if (!bc) return;
    ensureBotButton(pid);
    const us = getUiState(pid), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
    const bots = bc.getLiveBotsMap(pid);
    clearPaneLines(pid);
    if (rt && rt.candleSeries) {
      const markers = [];
      if (bots && bots.size && bc.isShowLines(pid)) {
        bots.forEach((bot) => {
          const p = bot.openPos;
          if (p) {
            try {
              us.priceLines.push(rt.candleSeries.createPriceLine({ price: p.entryPrice, color: '#38bdf8', lineWidth: 1.5, lineStyle: lwcStyle('solid'), axisLabelVisible: true, title: `${p.dir} ${bot.title.slice(0, 12)}` }));
              if (p.slPrice != null) us.priceLines.push(rt.candleSeries.createPriceLine({ price: p.slPrice, color: p.trailingActive ? '#f59e0b' : '#ef4444', lineWidth: p.trailingActive ? 2 : 1.5, lineStyle: lwcStyle(p.trailingActive ? 'solid' : 'dashed'), axisLabelVisible: true, title: p.trailingActive ? 'TRAILING SL' : 'SL' }));
              if (p.tpPrice != null) us.priceLines.push(rt.candleSeries.createPriceLine({ price: p.tpPrice, color: '#10b981', lineWidth: 1.5, lineStyle: lwcStyle('dashed'), axisLabelVisible: true, title: 'TP' }));
            } catch (_) {}
            markers.push({ time: p.entryTime, position: p.dir === 'LONG' ? 'belowBar' : 'aboveBar', color: p.dir === 'LONG' ? '#10b981' : '#ef4444', shape: p.dir === 'LONG' ? 'arrowUp' : 'arrowDown', text: p.dir === 'LONG' ? 'BUY' : 'SELL' });
          }
          bot.trades.slice(-12).forEach((tr) => {
            markers.push({ time: tr.entryTime, position: tr.dir === 'LONG' ? 'belowBar' : 'aboveBar', color: tr.dir === 'LONG' ? '#38bdf8' : '#f97316', shape: tr.dir === 'LONG' ? 'arrowUp' : 'arrowDown', text: tr.dir === 'LONG' ? 'B' : 'S' });
          });
        });
      }
      markers.sort((a, b) => a.time - b.time);
      try { if (typeof rt.candleSeries.setMarkers === 'function') rt.candleSeries.setMarkers(markers); } catch (_) {}
    }
    rebuildHud(pid);
    updateBotButton(pid);
  }

  function cleanupPaneUi(pid) {
    clearPaneLines(pid);
    const us = uiStates.get(pid);
    if (us) { if (us.hudEl && us.hudEl.parentNode) us.hudEl.parentNode.removeChild(us.hudEl); us.chipEls.clear(); uiStates.delete(pid); }
  }

  function openPickerForPane(pid) {
    const bc = getBotCore(); if (!bc) return;
    const prev = document.getElementById(MODAL_ID); if (prev) prev.remove();
    const mc = getMultiCore(), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
    const catalog = bc.listCatalogBots();
    const symLabel = rt ? `#${rt.index} ${rt.symbol} ${rt.tf}` : pid;
    const modeNow = bc.getDefaultMode();

    const backdrop = document.createElement('div'); backdrop.id = MODAL_ID;
    backdrop.innerHTML =
      '<div class="sv5-l52-modal">' +
        `<div class="sv5-l52-m-hdr"><div class="sv5-l52-m-title">🤖 Bots Paper Live <span class="sv5-l52-pill">Ventana ${escHtml(symLabel)}</span></div><button type="button" class="sv5-l52-btn" id="sv5-l52-close">✕ Cerrar</button></div>` +
        `<div class="sv5-l52-m-sub"><input type="text" class="sv5-l52-search" id="sv5-l52-search" placeholder="🔍 Buscar bot del Vault..." /><button type="button" class="sv5-l52-btn${modeNow === 'presim' ? ' is-on' : ''}" id="sv5-l52-mode-btn">${modeNow === 'presim' ? '⚡ Pre-Sim + Live' : '🟢 Solo Live'}</button><button type="button" class="sv5-l52-btn${bc.isShowLines(pid) ? ' is-on' : ''}" id="sv5-l52-lines-btn">📏 Líneas: ${bc.isShowLines(pid) ? 'ON' : 'OFF'}</button><button type="button" class="sv5-l52-btn danger" id="sv5-l52-clear-one">🧹 Quitar aquí (0)</button><button type="button" class="sv5-l52-btn danger" id="sv5-l52-clear-all">🧹 Quitar #2..#8</button></div>` +
        '<div class="sv5-l52-m-body" id="sv5-l52-list"></div>' +
        '<div class="sv5-l52-m-ftr"><span>Paper Live 0-Lookahead con Entry/SL/TP y Trailing Stop · 0% CPU en ventanas vacías.</span><button type="button" class="sv5-l52-btn" id="sv5-l52-done">Listo</button></div>' +
      '</div>';

    (document.body || document.documentElement).appendChild(backdrop);
    const close = () => { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); };
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    ['#sv5-l52-close', '#sv5-l52-done'].forEach((s) => { const el = backdrop.querySelector(s); if (el) el.addEventListener('click', close); });

    const searchEl = backdrop.querySelector('#sv5-l52-search'), listEl = backdrop.querySelector('#sv5-l52-list');
    const modeBtn = backdrop.querySelector('#sv5-l52-mode-btn'), linesBtn = backdrop.querySelector('#sv5-l52-lines-btn');
    const clearOneBtn = backdrop.querySelector('#sv5-l52-clear-one'), clearAllBtn = backdrop.querySelector('#sv5-l52-clear-all');

    const drawList = () => {
      const q = (searchEl && searchEl.value || '').trim().toLowerCase();
      const liveMap = bc.getLiveBotsMap(pid);
      if (clearOneBtn) clearOneBtn.textContent = `🧹 Quitar aquí (${liveMap ? liveMap.size : 0})`;
      if (!listEl) return;
      const filtered = catalog.filter((b) => !q || b.title.toLowerCase().includes(q));
      if (!filtered.length) { listEl.innerHTML = `<div style="text-align:center;padding:24px;color:#94a3b8;font-size:12px;">${catalog.length ? 'Sin coincidencias.' : 'Tu SV5 Bot Vault está vacío.'}</div>`; return; }
      listEl.innerHTML = '';
      filtered.forEach((b) => {
        const live = liveMap ? liveMap.get(b.id) : null, isActive = Boolean(live);
        let meta = `SL ${b.sl}p · TP ${b.tp}p · TS ${b.ts}p · Riesgo ${b.risk}`;
        if (isActive) {
          const p = live.openPos, eq = live.balance + (p ? p.floatingPnl : 0);
          const wins = live.trades.filter((t) => t.pnl > 0).length;
          const wr = live.trades.length ? Math.round((wins / live.trades.length) * 100) : 0;
          meta = live.lastError ? `⚠ ${live.lastError}` : `💵 Equity $${eq.toFixed(2)} · Trades ${live.trades.length} (${wr}% WR) · ${p ? `${p.dir} ${p.floatingPnl >= 0 ? '+' : ''}$${p.floatingPnl.toFixed(2)}` : 'Sin pos'} · ⚡ ${live.compileMs}ms`;
        }
        const row = document.createElement('div'); row.className = `sv5-l52-row${isActive ? ' is-active' : ''}`;
        row.innerHTML =
          `<div class="sv5-l52-row-info"><div class="sv5-l52-row-name">${isActive ? '✅ ' : '🤖 '}${escHtml(b.title)}</div><div class="sv5-l52-row-meta">${escHtml(meta)}</div></div>` +
          `<div class="sv5-l52-row-acts">${isActive && live.openPos ? '<button type="button" class="sv5-l52-btn danger" data-act="closepos">✖ Cerrar Pos</button>' : ''}${isActive ? '<button type="button" class="sv5-l52-btn" data-act="reset" title="Reiniciar">↺</button>' : ''}<button type="button" class="sv5-l52-btn ${isActive ? 'danger' : 'ok'}" data-act="toggle">${isActive ? '🗑️ Quitar' : '➕ Montar aquí'}</button><button type="button" class="sv5-l52-btn all" data-act="all">🌐 En #2..#8</button></div>`;
        const bind = (sel, fn) => { const el = row.querySelector(sel); if (el) el.addEventListener('click', () => { fn(); drawList(); }); };
        bind('[data-act="toggle"]', () => { if (isActive) bc.unmountBotFromPane(pid, b.id); else bc.mountBotOnPane(pid, b, { mode: bc.getDefaultMode() }); });
        bind('[data-act="all"]', () => bc.mountBotOnAllSecondary(b, { mode: bc.getDefaultMode() }));
        bind('[data-act="closepos"]', () => bc.closeManualForPane(pid, b.id));
        bind('[data-act="reset"]', () => bc.resetBotOnPane(pid, b.id));
        listEl.appendChild(row);
      });
    };

    if (modeBtn) modeBtn.addEventListener('click', () => { const nxt = bc.getDefaultMode() === 'presim' ? 'live' : 'presim'; bc.setDefaultMode(nxt); modeBtn.classList.toggle('is-on', nxt === 'presim'); modeBtn.textContent = nxt === 'presim' ? '⚡ Pre-Sim + Live' : '🟢 Solo Live'; });
    if (linesBtn) linesBtn.addEventListener('click', () => { const nxt = !bc.isShowLines(pid); bc.setShowLines(pid, nxt); linesBtn.classList.toggle('is-on', nxt); linesBtn.textContent = `📏 Líneas: ${nxt ? 'ON' : 'OFF'}`; });
    if (clearOneBtn) clearOneBtn.addEventListener('click', () => { bc.unmountAllBotsFromPane(pid); drawList(); });
    if (clearAllBtn) clearAllBtn.addEventListener('click', () => { bc.unmountAllBotsEverywhere(); drawList(); });
    if (searchEl) { searchEl.addEventListener('input', drawList); searchEl.focus(); }
    drawList();
  }

  function wireBotCore() {
    if (wired) return true;
    const bc = getBotCore(), mc = getMultiCore();
    if (!bc || !bc.on) return false;
    wired = true;
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }
    bc.on('pane_ready', ({ paneId }) => { ensureBotButton(paneId); syncPaneVisuals(paneId); });
    bc.on('visuals', ({ paneId }) => syncPaneVisuals(paneId));
    bc.on('hud_tick', ({ paneId }) => updateHudValues(paneId));
    bc.on('pane_cleaned', ({ paneId }) => cleanupPaneUi(paneId));
    if (mc && mc.getActivePaneIds) mc.getActivePaneIds().forEach((pid) => { ensureBotButton(pid); syncPaneVisuals(pid); });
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
    if (!wireBotCore()) waitTimer = setInterval(() => { wireBotCore(); }, 250);
    console.log('[SV5 L5-2 UI] Interfaz Bots Paper Live Multi-Combo montada (vL5-2.0).');
  }

  window.SV5MT5MultiBots = {
    __loaded: true, version: 'L5-2.0', openPicker: openPickerForPane,
    mountBotOnPane: (...a) => getBotCore()?.mountBotOnPane(...a),
    unmountBotFromPane: (...a) => getBotCore()?.unmountBotFromPane(...a),
    unmountAllBotsFromPane: (...a) => getBotCore()?.unmountAllBotsFromPane(...a),
    mountBotOnAllSecondary: (...a) => getBotCore()?.mountBotOnAllSecondary(...a),
    unmountAllBotsEverywhere: (...a) => getBotCore()?.unmountAllBotsEverywhere(...a),
    closeManualForPane: (...a) => getBotCore()?.closeManualForPane(...a),
    resetBotOnPane: (...a) => getBotCore()?.resetBotOnPane(...a),
    getMountedBotsForPane: (...a) => getBotCore()?.getMountedBotsForPane(...a) || [],
    listCatalogBots: () => getBotCore()?.listCatalogBots() || []
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();