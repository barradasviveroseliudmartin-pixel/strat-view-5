/* ============================================================================
 * STRATVIEW-5 — FASE L5 / PASO L5-3 (BLOQUE 2/2): UI BOVEDA MULTI-VENTANA
 * Archivo: modules/sv5-l53-multi-storage-ui.js (vL5-3.0)
 * Inyecta boton 💾 Multi-DB en topbar MT5 Live + Modal Gestor (z-index 9670)
 * para Precargar/Rellenar Hueco 8x, ventana RAM 60 FPS, CSV MT5 y Disco.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiStorage && window.SV5MT5MultiStorage.__loaded) return;

  const STYLE_ID = 'sv5-l53-style';
  const MODAL_ID = 'sv5-l53-modal-backdrop';
  const TOPBAR_BTN_ID = 'sv5-l53-vault-btn';

  const CSS_TEXT = `
    #${TOPBAR_BTN_ID}{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:7px;border:1px solid rgba(56,189,248,0.45);background:rgba(14,165,233,0.14);color:#7dd3fc;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;transition:all .15s;}
    #${TOPBAR_BTN_ID}:hover{background:rgba(14,165,233,0.28);color:#fff;border-color:#38bdf8;}
    #${TOPBAR_BTN_ID} .sv5-l53-badge{padding:1px 6px;border-radius:99px;background:rgba(16,185,129,0.22);color:#6ee7b7;font-size:10px;font-weight:800;}
    #${MODAL_ID}{position:fixed;inset:0;z-index:9670;background:rgba(2,6,23,0.74);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;}
    .sv5-l53-modal{width:min(740px,95vw);max-height:86vh;display:flex;flex-direction:column;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.82);color:#e2e8f0;overflow:hidden;}
    .sv5-l53-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;background:#111827;border-bottom:1px solid #1e293b;}
    .sv5-l53-title{font-size:13.5px;font-weight:800;color:#f8fafc;display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
    .sv5-l53-pill{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:rgba(56,189,248,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.4);}
    .sv5-l53-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:9px 14px;background:#0b1220;border-bottom:1px solid #1e293b;}
    .sv5-l53-btn{height:27px;padding:0 9px;border-radius:6px;font-size:11px;font-weight:700;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer;white-space:nowrap;}
    .sv5-l53-btn:hover{border-color:#38bdf8;color:#fff;background:#1e3a5f;}
    .sv5-l53-btn.ok{border-color:rgba(16,185,129,0.55);background:rgba(16,185,129,0.18);color:#6ee7b7;}
    .sv5-l53-btn.ok:hover{background:rgba(16,185,129,0.34);color:#fff;}
    .sv5-l53-btn.sky{border-color:rgba(56,189,248,0.55);background:rgba(14,165,233,0.18);color:#7dd3fc;}
    .sv5-l53-btn.sky:hover{background:rgba(14,165,233,0.34);color:#fff;}
    .sv5-l53-btn.warn{border-color:rgba(245,158,11,0.55);background:rgba(245,158,11,0.16);color:#fde047;}
    .sv5-l53-btn.warn:hover{background:rgba(245,158,11,0.3);color:#fff;}
    .sv5-l53-btn.danger{border-color:rgba(239,68,68,0.5);background:rgba(239,68,68,0.15);color:#fca5a5;}
    .sv5-l53-btn.danger:hover{background:rgba(239,68,68,0.3);color:#fff;}
    .sv5-l53-sel{height:27px;padding:0 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:11px;font-weight:700;outline:none;}
    .sv5-l53-body{flex:1;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:7px;}
    .sv5-l53-status{font-size:11px;color:#7dd3fc;min-height:16px;}
    .sv5-l53-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:8px;border:1px solid #1e293b;background:#111827;}
    .sv5-l53-row-info{min-width:0;flex:1;}
    .sv5-l53-row-name{font-size:12.5px;font-weight:800;color:#f8fafc;display:flex;align-items:center;gap:6px;}
    .sv5-l53-row-meta{font-size:10.5px;color:#94a3b8;margin-top:2px;}
    .sv5-l53-row-acts{display:flex;align-items:center;gap:5px;flex-shrink:0;}
    .sv5-l53-ftr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px;background:#111827;border-top:1px solid #1e293b;font-size:11px;color:#94a3b8;}
  `;

  const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const getSCore = () => window.SV5MT5MultiStorageCore || null;

  function fmtNum(n) {
    const v = Number(n) || 0;
    return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v);
  }
  function fmtDate(ts) {
    if (!ts) return '-';
    const d = new Date(ts * 1000), p = (x) => (x < 10 ? `0${x}` : `${x}`);
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style'); st.id = STYLE_ID; st.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(st);
  }

  function updateTopbarBadge() {
    const btn = document.getElementById(TOPBAR_BTN_ID), sc = getSCore();
    if (!btn || !sc) return;
    const st = sc.getSummaryStats();
    const badge = btn.querySelector('.sv5-l53-badge');
    if (badge) badge.textContent = st.pairs > 0 ? `${st.pairs}p · ${fmtNum(st.totalBars)}v` : '0v';
  }

  function ensureTopbarButton() {
    if (document.getElementById(TOPBAR_BTN_ID)) { updateTopbarBadge(); return true; }
    const anchor = document.getElementById('sv5-l49-multi-btn') || document.getElementById('sv5-l48-replay-btn') || document.getElementById('sv5-live-ind-btn');
    if (!anchor || !anchor.parentNode) return false;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.id = TOPBAR_BTN_ID;
    btn.title = 'Bóveda Ilimitada Multi-Ventana (IndexedDB/Disco) + Precarga y Hueco 8×';
    btn.innerHTML = '💾 Multi-DB <span class="sv5-l53-badge">0v</span>';
    btn.addEventListener('click', (e) => { e.stopPropagation(); openVaultModal(); });
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);
    updateTopbarBadge();
    return true;
  }

  function openVaultModal() {
    const sc = getSCore(); if (!sc) return;
    const prev = document.getElementById(MODAL_ID); if (prev) prev.remove();
    const pf = sc.getPrefs(), st = sc.getSummaryStats();

    const backdrop = document.createElement('div'); backdrop.id = MODAL_ID;
    backdrop.innerHTML =
      '<div class="sv5-l53-modal">' +
        `<div class="sv5-l53-hdr"><div class="sv5-l53-title">💾 Bóveda Ilimitada Multi-Combo <span class="sv5-l53-pill" id="sv5-l53-summary">${st.pairs} pares · ${st.totalBars.toLocaleString()} velas</span></div><button type="button" class="sv5-l53-btn" id="sv5-l53-close">✕ Cerrar</button></div>` +
        '<div class="sv5-l53-bar">' +
          '<button type="button" class="sv5-l53-btn sky" id="sv5-l53-pre-all">📥 Precargar TODAS (#1..#8)</button>' +
          '<button type="button" class="sv5-l53-btn ok" id="sv5-l53-gap-all">🩹 Rellenar Hueco TODAS (#1..#8)</button>' +
          '<button type="button" class="sv5-l53-btn warn" id="sv5-l53-disk-all">📁 Respaldar Disco (CSV MT5)</button>' +
          '<button type="button" class="sv5-l53-btn" id="sv5-l53-flush">💾 Guardar Ahora</button>' +
        '</div>' +
        '<div class="sv5-l53-bar">' +
          `<button type="button" class="sv5-l53-btn${pf.autoRecord ? ' ok' : ''}" id="sv5-l53-rec-btn">⏺ Grabación Ilimitada: ${pf.autoRecord ? 'ON' : 'OFF'}</button>` +
          '<span style="font-size:11px;color:#94a3b8;margin-left:4px;">Ventana RAM (60 FPS):</span>' +
          `<select class="sv5-l53-sel" id="sv5-l53-ram-sel"><option value="500"${pf.ramWindow === 500 ? ' selected' : ''}>500 velas</option><option value="1000"${pf.ramWindow === 1000 ? ' selected' : ''}>1000 velas</option><option value="1500"${pf.ramWindow === 1500 ? ' selected' : ''}>1500 velas</option><option value="2000"${pf.ramWindow === 2000 ? ' selected' : ''}>2000 velas</option></select>` +
          '<span class="sv5-l53-status" id="sv5-l53-status"></span>' +
        '</div>' +
        '<div class="sv5-l53-body" id="sv5-l53-list"></div>' +
        '<div class="sv5-l53-ftr"><span>IndexedDB ilimitado por (Símbolo, TF) · RAM acotada para 60 FPS permanentes.</span><button type="button" class="sv5-l53-btn" id="sv5-l53-done">Listo</button></div>' +
      '</div>';

    (document.body || document.documentElement).appendChild(backdrop);
    const close = () => { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); };
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
    ['#sv5-l53-close', '#sv5-l53-done'].forEach((s) => { const el = backdrop.querySelector(s); if (el) el.addEventListener('click', close); });

    const listEl = backdrop.querySelector('#sv5-l53-list');
    const statusEl = backdrop.querySelector('#sv5-l53-status');
    const summaryEl = backdrop.querySelector('#sv5-l53-summary');
    const setStatus = (msg) => { if (statusEl) statusEl.textContent = msg; };

    const refreshList = async () => {
      const metas = await sc.getAllMeta();
      const s2 = sc.getSummaryStats();
      if (summaryEl) summaryEl.textContent = `${s2.pairs} pares · ${s2.totalBars.toLocaleString()} velas`;
      updateTopbarBadge();
      if (!listEl || !backdrop.isConnected) return;
      if (!metas.length) {
        listEl.innerHTML = '<div style="text-align:center;padding:24px;color:#94a3b8;font-size:12px;">Aún no hay velas guardadas. Pulsa "Precargar TODAS" o navega tus ventanas Multi-Combo.</div>';
        return;
      }
      listEl.innerHTML = '';
      metas.forEach((m) => {
        const row = document.createElement('div'); row.className = 'sv5-l53-row';
        row.innerHTML =
          `<div class="sv5-l53-row-info"><div class="sv5-l53-row-name">${escHtml(m.symbol)} <span class="sv5-l53-pill">${escHtml(m.tf)}</span> <span style="color:#6ee7b7;font-size:11px;">${Number(m.count || 0).toLocaleString()} velas</span></div>` +
          `<div class="sv5-l53-row-meta">Rango UTC: ${escHtml(fmtDate(m.firstTime))} → ${escHtml(fmtDate(m.lastTime))}</div></div>` +
          '<div class="sv5-l53-row-acts"><button type="button" class="sv5-l53-btn sky" data-act="csv">⬇ CSV MT5</button><button type="button" class="sv5-l53-btn danger" data-act="del">🗑️</button></div>';
        const csvBtn = row.querySelector('[data-act="csv"]');
        if (csvBtn) csvBtn.addEventListener('click', async () => {
          setStatus(`Exportando ${m.symbol} ${m.tf}...`);
          const r = await sc.exportPairCsv(m.symbol, m.tf, false);
          setStatus(r.ok ? `✅ Exportado ${r.filename} (${r.count} velas)` : '⚠ Sin velas');
        });
        const delBtn = row.querySelector('[data-act="del"]');
        if (delBtn) delBtn.addEventListener('click', async () => {
          await sc.deletePair(m.symbol, m.tf);
          setStatus(`🗑️ Eliminado ${m.symbol} ${m.tf}`);
          refreshList();
        });
        listEl.appendChild(row);
      });
    };

    const bind = (sel, fn) => { const el = backdrop.querySelector(sel); if (el) el.addEventListener('click', fn); };
    bind('#sv5-l53-pre-all', () => { sc.triggerAllWindowsAction('preload'); setStatus('📥 Precarga lanzada en TODAS las ventanas (#1..#8)...'); setTimeout(refreshList, 1800); });
    bind('#sv5-l53-gap-all', () => { sc.triggerAllWindowsAction('fillgap'); setStatus('🩹 Rellenar Hueco lanzado en TODAS las ventanas (#1..#8)...'); setTimeout(refreshList, 1800); });
    bind('#sv5-l53-flush', async () => { const n = await sc.flushPendingNow(); setStatus(`💾 Guardado inmediato (${n} velas sincronizadas).`); refreshList(); });
    bind('#sv5-l53-disk-all', async () => {
      setStatus('📁 Selecciona carpeta destino...');
      const r = await sc.backupAllPairsToDisk();
      setStatus(r.ok ? `✅ Respaldo Disco listo: ${r.savedFiles} archivos (${r.totalBars.toLocaleString()} velas)` : `⚠ ${r.error || 'Cancelado'}`);
    });
    const recBtn = backdrop.querySelector('#sv5-l53-rec-btn');
    if (recBtn) recBtn.addEventListener('click', () => {
      const nxt = !sc.getPrefs().autoRecord; sc.setAutoRecord(nxt);
      recBtn.classList.toggle('ok', nxt); recBtn.textContent = `⏺ Grabación Ilimitada: ${nxt ? 'ON' : 'OFF'}`;
    });
    const ramSel = backdrop.querySelector('#sv5-l53-ram-sel');
    if (ramSel) ramSel.addEventListener('change', () => {
      sc.setRamWindow(Number(ramSel.value));
      setStatus(`⚡ Ventana RAM ajustada a ${ramSel.value} velas (IndexedDB sigue ilimitado).`);
    });

    refreshList();
  }

  let wired = false, waitTimer = null;
  function tryWire() {
    const sc = getSCore();
    const btnOk = ensureTopbarButton();
    if (!wired && sc && sc.on) {
      wired = true;
      sc.on('stats', updateTopbarBadge);
      updateTopbarBadge();
    }
    if (wired && btnOk && waitTimer) { clearInterval(waitTimer); waitTimer = null; }
  }

  function init() {
    injectStyle();
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        const m = document.getElementById(MODAL_ID);
        if (m && m.parentNode) { m.parentNode.removeChild(m); ev.stopPropagation(); ev.preventDefault(); }
      }
    }, true);
    tryWire();
    if (!wired || !document.getElementById(TOPBAR_BTN_ID)) waitTimer = setInterval(tryWire, 400);
    console.log('[SV5 L5-3 UI] Interfaz Boveda Multi-Ventana montada (vL5-3.0).');
  }

  window.SV5MT5MultiStorage = {
    __loaded: true, version: 'L5-3.0', openModal: openVaultModal,
    preloadAll: (...a) => getSCore()?.triggerAllWindowsAction('preload', ...a),
    fillGapAll: () => getSCore()?.triggerAllWindowsAction('fillgap'),
    getSummaryStats: () => getSCore()?.getSummaryStats() || { pairs: 0, totalBars: 0 },
    exportPairCsv: (...a) => getSCore()?.exportPairCsv(...a)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();