// ============================================================================
// STRATVIEW-5 — MÓDULO L6-4 (4/4): INTERFAZ ICONO 4 `📰 Noticias & Sesiones`
// Archivo: modules/sv5-l64-news-ui.js | Versión: vL6-4.1
// Botón #sv5-l64-btn en #sv5-l6-factory-bar + Modal Pro A/B + Explorador 2023–26
// ============================================================================
(function (global) {
  'use strict';

  const VERSION = 'vL6-4.1', BTN_ID = 'sv5-l64-btn', MODAL_ID = 'sv5-l64-modal', STYLE_ID = 'sv5-l64-css';
  let _modal = null, _abResult = null, _activeTab = 'audit', _statusMsg = '';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fmtPct = (v) => (v >= 0 ? '+' : '') + Number(v || 0).toFixed(2) + '%';
  const fmtDateUtc = (ts) => {
    const d = new Date(ts * 1000), p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      `#${BTN_ID}{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid rgba(245,158,11,.55);background:linear-gradient(135deg,rgba(120,53,15,.55),rgba(30,41,59,.9));color:#fef3c7;transition:.18s}` +
      `#${BTN_ID}:hover{filter:brightness(1.15);transform:translateY(-1px)}` +
      `#${BTN_ID}.sv5-l64-shield{border-color:#ef4444;background:linear-gradient(135deg,rgba(153,27,27,.8),rgba(30,41,59,.95));color:#fee2e2;box-shadow:0 0 10px rgba(239,68,68,.35)}` +
      `.sv5-l64-tag{padding:1px 5px;border-radius:4px;font-size:10px;font-weight:800}` +
      `#${MODAL_ID}{position:fixed;inset:0;z-index:99992;background:rgba(2,6,23,.78);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:14px;font-family:ui-sans-serif,system-ui,sans-serif;color:#e2e8f0}` +
      `#${MODAL_ID}.open{display:flex}` +
      `.sv5-l64-box{width:min(1160px,96vw);max-height:94vh;background:#0b1220;border:1px solid #26354d;border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.65);display:flex;flex-direction:column;overflow:hidden}` +
      `.sv5-l64-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 14px;background:#0f172a;border-bottom:1px solid #1e293b;flex-wrap:wrap}` +
      `.sv5-l64-sw{display:inline-flex;background:#020617;border:1px solid #334155;border-radius:9px;padding:3px;gap:3px}` +
      `.sv5-l64-swb{padding:6px 12px;border-radius:7px;font-size:12px;font-weight:700;border:none;cursor:pointer;background:transparent;color:#94a3b8}` +
      `.sv5-l64-swb.on-w{background:#0284c7;color:#fff}.sv5-l64-swb.on-s{background:#dc2626;color:#fff;box-shadow:0 0 12px rgba(220,38,38,.4)}` +
      `.sv5-l64-body{display:grid;grid-template-columns:335px 1fr;gap:10px;padding:10px 12px;overflow:auto;flex:1}` +
      `@media(max-width:920px){.sv5-l64-body{grid-template-columns:1fr}}` +
      `.sv5-l64-col{display:flex;flex-direction:column;gap:7px;min-width:0}` +
      `.sv5-l64-card{background:#111a2e;border:1px solid #1f2e47;border-radius:10px;padding:7px 10px}` +
      `.sv5-l64-ttl{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#93c5fd;margin-bottom:5px;display:flex;justify-content:space-between;align-items:center}` +
      `.sv5-l64-row{display:flex;gap:5px;flex-wrap:wrap;align-items:center}.sv5-l64-mb{margin-bottom:5px}` +
      `.sv5-l64-chip{padding:3px 7px;border-radius:6px;font-size:11px;font-weight:600;border:1px solid #334155;background:#0f172a;color:#cbd5e1;cursor:pointer}` +
      `.sv5-l64-chip.on{background:#1e3a8a;border-color:#38bdf8;color:#fff}` +
      `.sv5-l64-inp{background:#09101d;border:1px solid #334155;color:#f8fafc;border-radius:6px;padding:4px 7px;font-size:12px}` +
      `.sv5-l64-btn{padding:5px 10px;border-radius:7px;font-size:12px;font-weight:700;border:1px solid #334155;background:#1e293b;color:#f1f5f9;cursor:pointer}` +
      `.sv5-l64-btn:hover{filter:brightness(1.12)}.sv5-l64-pri{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#38bdf8;color:#fff}` +
      `.sv5-l64-ok{background:linear-gradient(135deg,#059669,#10b981);border-color:#34d399;color:#fff}.sv5-l64-amb{background:linear-gradient(135deg,#b45309,#d97706);border-color:#fbbf24;color:#fff}` +
      `.sv5-l64-ab{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sv5-l64-kpi{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}` +
      `.sv5-l64-kb{background:#0b1220;border:1px solid #1e293b;border-radius:7px;padding:6px 8px}.sv5-l64-kb b{display:block;font-size:14px;margin-top:2px}.sv5-l64-kb span{font-size:10px;color:#94a3b8}` +
      `.sv5-l64-tbl{width:100%;border-collapse:collapse;font-size:11.5px}.sv5-l64-tbl th{text-align:left;padding:5px 6px;color:#94a3b8;border-bottom:1px solid #1e293b;font-size:10.5px}` +
      `.sv5-l64-tbl td{padding:5px 6px;border-bottom:1px solid rgba(30,41,59,.6)}.sv5-l64-tabs{display:flex;gap:6px;border-bottom:1px solid #1e293b;padding-bottom:8px}` +
      `.sv5-l64-tab{padding:5px 11px;border-radius:7px;font-size:12px;font-weight:700;border:1px solid #334155;background:#0f172a;color:#94a3b8;cursor:pointer}.sv5-l64-tab.on{background:#1d4ed8;border-color:#60a5fa;color:#fff}` +
      `.sv5-l64-pos{color:#34d399}.sv5-l64-neg{color:#f87171}.sv5-l64-dim{color:#94a3b8}.sv5-l64-scr{max-height:330px;overflow:auto}.sv5-l64-lbl{font-size:11.5px;cursor:pointer}`;
    document.head.appendChild(st);
  }

  function updateFactoryButton() {
    const btn = document.getElementById(BTN_ID), core = global.SV5M3NewsCore;
    if (!btn || !core) return;
    const cfg = core.getConfig();
    btn.classList.toggle('sv5-l64-shield', core.isBacktestFilterActive(cfg));
    btn.innerHTML = cfg.mode === 'WITHOUT_NEWS'
      ? `🛡️ Noticias <span class="sv5-l64-tag" style="background:#ef4444;color:#fff">SIN ±${cfg.preMinutes}m</span>`
      : (cfg.sessionFilterEnabled ? `📰 Noticias <span class="sv5-l64-tag" style="background:#f59e0b;color:#0b1220">SESIONES</span>` : `📰 Noticias & Sesiones`);
  }

  function mountFactoryButton() {
    const bar = document.getElementById('sv5-l6-factory-bar');
    if (!bar) { setTimeout(mountFactoryButton, 600); return; }
    injectStyles();
    if (!document.getElementById(BTN_ID)) {
      const btn = document.createElement('button');
      btn.id = BTN_ID; btn.type = 'button';
      btn.title = 'L6-4 Noticias Económicas 2023–2026 & Sesiones (CON / SIN Noticias 1:1 M4)';
      btn.addEventListener('click', openModal);
      bar.appendChild(btn);
    }
    updateFactoryButton();
  }

  function downloadText(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function applyToRealBacktest() {
    const core = global.SV5M3NewsCore;
    if (core) core.installBacktestHook();
    if (global.SV5M3NewsChart) global.SV5M3NewsChart.redraw();
    if (typeof global.compileAndRunStrategy === 'function') {
      global.compileAndRunStrategy(false);
      const st = core ? core.getLastRunStats() : null, cfg = core ? core.getConfig() : null;
      _statusMsg = cfg && core.isBacktestFilterActive(cfg)
        ? `✅ Backtest M3/M4 aplicado [${cfg.mode === 'WITHOUT_NEWS' ? 'SIN Noticias' : 'Sesiones'}]: ${st.blockedNews} bloqueadas por noticias, ${st.blockedSession} por sesión.`
        : '✅ Backtest M3/M4 ejecutado en modo CON Noticias (sin filtro).';
      renderModal();
    }
  }

  function runAudit() {
    const core = global.SV5M3NewsCore; if (!core) return;
    _abResult = core.runComparisonAB();
    _statusMsg = _abResult.ok
      ? `✅ Auditoría 1:1 M4 lista (${_abResult.candlesCount.toLocaleString()} velas · ${_abResult.totalSignals} señales · ${_abResult.blockedNews} noticias evitadas).`
      : `⚠️ ${_abResult.error}`;
    renderModal();
  }

  function renderAuditTab(cfg) {
    const ab = _abResult;
    if (!ab || !ab.ok) {
      return `<div class="sv5-l64-card" style="text-align:center;padding:28px 16px"><div style="margin-bottom:10px">Pulsa <b>⚡ Auditar CON vs SIN Noticias</b> para comparar 1:1 M4 el bot actual del Editor.</div><button class="sv5-l64-btn sv5-l64-pri" data-act="audit">⚡ Auditar CON vs SIN Noticias 1:1 M4</button></div>`;
    }
    const a = ab.withNews, b = ab.withoutNews, d = ab.delta;
    const maxAbs = Math.max(1, ...ab.sessions.map((s) => Math.abs(s.netPct)));
    const sessRows = ab.sessions.map((s) => {
      const bw = Math.min(100, Math.round((Math.abs(s.netPct) / maxAbs) * 100));
      const col = s.netPct >= 0 ? '#10b981' : '#ef4444', on = cfg.sessions[s.id];
      return `<tr><td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:5px"></span><b>${esc(s.label)}</b> <span class="sv5-l64-dim">${s.range}</span></td>` +
        `<td>${s.trades}</td><td>${s.winRate.toFixed(1)}%</td><td>${s.pf.toFixed(2)}</td>` +
        `<td class="${s.netPct >= 0 ? 'sv5-l64-pos' : 'sv5-l64-neg'}"><b>${fmtPct(s.netPct)}</b></td>` +
        `<td style="width:86px"><div style="height:6px;background:#0b1220;border-radius:4px;overflow:hidden"><div style="width:${bw}%;height:100%;background:${col}"></div></div></td>` +
        `<td class="${on ? 'sv5-l64-pos' : 'sv5-l64-neg'}">${on ? 'ON' : 'OFF'}</td></tr>`;
    }).join('');
    const dayPills = ab.days.map((dy) => `<div class="sv5-l64-kb" style="text-align:center"><span>${dy.name} (${dy.trades})</span><b class="${dy.netPct >= 0 ? 'sv5-l64-pos' : 'sv5-l64-neg'}" style="font-size:12px">${fmtPct(dy.netPct)}</b></div>`).join('');

    return `<div class="sv5-l64-ab">
      <div class="sv5-l64-card" style="border-color:rgba(56,189,248,.4)">
        <div class="sv5-l64-ttl"><span>📰 Escenario A: CON Noticias (Base)</span><span class="sv5-l64-dim">${a.trades} tr</span></div>
        <div class="sv5-l64-kpi">
          <div class="sv5-l64-kb"><span>Neto</span><b class="${a.netPct >= 0 ? 'sv5-l64-pos' : 'sv5-l64-neg'}">${fmtPct(a.netPct)}</b></div>
          <div class="sv5-l64-kb"><span>Profit Factor</span><b>${a.pf.toFixed(2)}</b></div>
          <div class="sv5-l64-kb"><span>Max DD</span><b class="sv5-l64-neg">${a.maxDdPct.toFixed(2)}%</b></div>
        </div>
      </div>
      <div class="sv5-l64-card" style="border-color:rgba(239,68,68,.5)">
        <div class="sv5-l64-ttl"><span>🛡️ Escenario B: SIN Noticias${cfg.sessionFilterEnabled ? ' + Sesiones' : ''}</span><span class="sv5-l64-dim">${b.trades} tr (-${ab.blockedNews} news${ab.blockedSession ? ` / -${ab.blockedSession} ses` : ''})</span></div>
        <div class="sv5-l64-kpi">
          <div class="sv5-l64-kb"><span>Neto (${fmtPct(d.netPct)})</span><b class="${b.netPct >= 0 ? 'sv5-l64-pos' : 'sv5-l64-neg'}">${fmtPct(b.netPct)}</b></div>
          <div class="sv5-l64-kb"><span>PF (${d.pf >= 0 ? '+' : ''}${d.pf.toFixed(2)})</span><b>${b.pf.toFixed(2)}</b></div>
          <div class="sv5-l64-kb"><span>Max DD (${d.ddPct >= 0 ? '+' : ''}${d.ddPct.toFixed(2)}%)</span><b class="${d.ddPct <= 0 ? 'sv5-l64-pos' : 'sv5-l64-neg'}">${b.maxDdPct.toFixed(2)}%</b></div>
        </div>
      </div>
    </div>
    <div class="sv5-l64-card">
      <div class="sv5-l64-ttl"><span>🕒 Desempeño por Sesión (Base 1:1 M4)</span><button class="sv5-l64-chip on" data-act="auto-sessions">✨ Auto-Sesiones Rentables</button></div>
      <table class="sv5-l64-tbl"><thead><tr><th>Sesión</th><th>Tr</th><th>WR</th><th>PF</th><th>Neto</th><th>Barra</th><th>Est.</th></tr></thead><tbody>${sessRows}</tbody></table>
    </div>
    <div class="sv5-l64-card">
      <div class="sv5-l64-ttl"><span>📆 Desempeño por Día (UTC)</span></div>
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${dayPills}</div>
    </div>`;
  }

  function renderExplorerTab(cfg) {
    const db = global.SV5M3NewsDB, core = global.SV5M3NewsCore; if (!db || !core) return '';
    const yr = (_modal && _modal.dataset.yr) || '2026', imp = (_modal && _modal.dataset.imp) || 'ALL', q = (_modal && _modal.dataset.q) || '';
    const tMin = yr === 'ALL' ? 0 : Math.floor(Date.UTC(+yr, 0, 1) / 1000);
    const tMax = yr === 'ALL' ? 4102444800 : Math.floor(Date.UTC(+yr, 11, 31, 23, 59, 59) / 1000);
    const evs = db.getEventsInRange(tMin, tMax, { impacts: imp === 'ALL' ? null : { [imp]: true }, currencies: core.getActiveCurrencies(cfg), search: q.trim().toLowerCase() });
    const rows = evs.slice(-140).reverse().map((e) => {
      const col = e.impact === 'HIGH' ? '#ef4444' : (e.impact === 'MEDIUM' ? '#f59e0b' : '#38bdf8');
      const vals = (e.actual || e.forecast) ? `<span class="sv5-l64-dim"> (${esc(e.actual || '-')}/${esc(e.forecast || '-')})</span>` : '';
      return `<tr><td style="font-family:monospace;white-space:nowrap">${fmtDateUtc(e.time)}</td><td><b>${esc(e.currency)}</b></td>` +
        `<td style="color:${col};font-weight:700">● ${e.impact}</td><td>${esc(e.title)}${vals}</td>` +
        `<td><button class="sv5-l64-chip" data-jump="${e.time}">🎯 Ir</button></td></tr>`;
    }).join('');
    return `<div class="sv5-l64-card">
      <div class="sv5-l64-row sv5-l64-mb">
        <select class="sv5-l64-inp" data-exp="yr">${['2026', '2025', '2024', '2023', 'ALL'].map((y) => `<option value="${y}"${yr === y ? ' selected' : ''}>${y === 'ALL' ? 'Todos (2023–2026)' : 'Año ' + y}</option>`).join('')}</select>
        <select class="sv5-l64-inp" data-exp="imp"><option value="ALL"${imp === 'ALL' ? ' selected' : ''}>Todos impactos</option><option value="HIGH"${imp === 'HIGH' ? ' selected' : ''}>🔴 Alto</option><option value="MEDIUM"${imp === 'MEDIUM' ? ' selected' : ''}>🟠 Medio</option><option value="LOW"${imp === 'LOW' ? ' selected' : ''}>🔵 Bajo</option></select>
        <input class="sv5-l64-inp" style="flex:1;min-width:120px" data-exp="q" placeholder="Buscar NFP, CPI, FOMC, ECB..." value="${esc(q)}">
        <span class="sv5-l64-dim" style="font-size:11px">${evs.length} ev</span>
      </div>
      <div class="sv5-l64-scr"><table class="sv5-l64-tbl"><thead><tr><th>Fecha UTC</th><th>Div.</th><th>Impacto</th><th>Evento</th><th>Gráfico</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="sv5-l64-dim">Sin eventos.</td></tr>'}</tbody></table></div>
    </div>`;
  }

  function renderModal() {
    if (!_modal || !global.SV5M3NewsCore || !global.SV5M3NewsDB) return;
    const core = global.SV5M3NewsCore, db = global.SV5M3NewsDB, cfg = core.getConfig(), stats = db.getStats(), sym = core.detectActiveSymbol();
    const isShield = cfg.mode === 'WITHOUT_NEWS';
    const presetBtns = Object.entries(core.PRESETS).map(([k, p]) => `<button class="sv5-l64-chip ${cfg.preset === k && isShield ? 'on' : ''}" data-preset="${k}">${esc(p.name)}</button>`).join('');
    const sessBtns = core.SESSIONS.map((s) => `<button class="sv5-l64-chip ${cfg.sessions[s.id] ? 'on' : ''}" data-ses="${s.id}" style="border-left:3px solid ${s.color}">${esc(s.label)} <span style="opacity:.7">${s.range.slice(0, 5)}</span></button>`).join('');
    const dayBtns = core.DAYS.map((d) => `<button class="sv5-l64-chip ${cfg.days[d.id] ? 'on' : ''}" data-day="${d.id}">${d.short}</button>`).join('');

    _modal.innerHTML = `<div class="sv5-l64-box">
      <div class="sv5-l64-hd">
        <div>
          <div style="font-size:15px;font-weight:800">📰 Noticias Económicas & Sesiones 1:1 M4 <span style="font-size:11px;color:#38bdf8">${VERSION}</span></div>
          <div class="sv5-l64-dim" style="font-size:11.5px;margin-top:2px">${esc(_statusMsg || `Activo: ${sym.symbol} (${sym.currencies.join('+')}) · Base IndexedDB: ${stats.total} eventos (2023–2026)`)}</div>
        </div>
        <div class="sv5-l64-row">
          <div class="sv5-l64-sw">
            <button class="sv5-l64-swb ${!isShield ? 'on-w' : ''}" data-mode="WITH_NEWS">📰 CON Noticias</button>
            <button class="sv5-l64-swb ${isShield ? 'on-s' : ''}" data-mode="WITHOUT_NEWS">🛡️ SIN Noticias</button>
          </div>
          <button class="sv5-l64-btn sv5-l64-ok" data-act="apply-bt">▶️ Aplicar al Backtest M3/M4</button>
          <button class="sv5-l64-btn" data-act="close">✕ Cerrar</button>
        </div>
      </div>
      <div class="sv5-l64-body">
        <div class="sv5-l64-col">
          <div class="sv5-l64-card"><div class="sv5-l64-ttl"><span>1. Presets Prop Firm 1-Clic</span></div><div class="sv5-l64-row">${presetBtns}</div></div>
          <div class="sv5-l64-card">
            <div class="sv5-l64-ttl"><span>2. Blackout Noticias & Zona Horaria</span></div>
            <div class="sv5-l64-row sv5-l64-mb">
              <label class="sv5-l64-lbl">Antes (m) <input class="sv5-l64-inp" style="width:52px" type="number" min="0" max="240" data-cfg="preMinutes" value="${cfg.preMinutes}"></label>
              <label class="sv5-l64-lbl">Después (m) <input class="sv5-l64-inp" style="width:52px" type="number" min="0" max="240" data-cfg="postMinutes" value="${cfg.postMinutes}"></label>
            </div>
            <div class="sv5-l64-row sv5-l64-mb">
              <label class="sv5-l64-lbl"><input type="checkbox" data-imp="HIGH"${cfg.impacts.HIGH ? ' checked' : ''}> 🔴 Alto</label>
              <label class="sv5-l64-lbl"><input type="checkbox" data-imp="MEDIUM"${cfg.impacts.MEDIUM ? ' checked' : ''}> 🟠 Medio</label>
              <label class="sv5-l64-lbl"><input type="checkbox" data-imp="LOW"${cfg.impacts.LOW ? ' checked' : ''}> 🔵 Bajo</label>
            </div>
            <div class="sv5-l64-row">
              <select class="sv5-l64-inp" style="flex:1" data-cfg="currencyScope"><option value="AUTO"${cfg.currencyScope === 'AUTO' ? ' selected' : ''}>Auto (${sym.currencies.join('+')})</option><option value="ALL"${cfg.currencyScope === 'ALL' ? ' selected' : ''}>Todas divisas</option></select>
              <select class="sv5-l64-inp" data-cfg="brokerOffsetHours"><option value="0"${cfg.brokerOffsetHours === 0 ? ' selected' : ''}>Velas UTC</option><option value="2"${cfg.brokerOffsetHours === 2 ? ' selected' : ''}>GMT+2</option><option value="3"${cfg.brokerOffsetHours === 3 ? ' selected' : ''}>GMT+3</option><option value="-5"${cfg.brokerOffsetHours === -5 ? ' selected' : ''}>NY -5</option></select>
            </div>
          </div>
          <div class="sv5-l64-card">
            <div class="sv5-l64-ttl"><span>3. Sesiones & Gráfico</span><label class="sv5-l64-lbl" style="color:#e2e8f0;text-transform:none"><input type="checkbox" data-cfg="sessionFilterEnabled"${cfg.sessionFilterEnabled ? ' checked' : ''}> Filtrar BT</label></div>
            <div class="sv5-l64-row sv5-l64-mb">${sessBtns}</div>
            <div class="sv5-l64-row sv5-l64-mb"><span class="sv5-l64-dim" style="font-size:11px">Días:</span>${dayBtns}</div>
            <div class="sv5-l64-row">
              <label class="sv5-l64-lbl"><input type="checkbox" data-cfg="showNewsOnChart"${cfg.showNewsOnChart ? ' checked' : ''}> Ver Noticias</label>
              <label class="sv5-l64-lbl"><input type="checkbox" data-cfg="showSessionsOnChart"${cfg.showSessionsOnChart ? ' checked' : ''}> Bandas Sesiones</label>
            </div>
          </div>
          <div class="sv5-l64-card">
            <div class="sv5-l64-ttl"><span>4. Calendario IndexedDB (${stats.total} ev)</span></div>
            <div class="sv5-l64-row">
              <button class="sv5-l64-btn" data-act="import">📥 Importar CSV/JSON</button>
              <button class="sv5-l64-btn sv5-l64-amb" data-act="dl-mq5">📜 Script MT5</button>
              <button class="sv5-l64-btn" data-act="reset-db">↺ Base</button>
              <input id="sv5-l64-file" type="file" accept=".csv,.json,.txt" style="display:none">
            </div>
          </div>
        </div>
        <div class="sv5-l64-col">
          <div class="sv5-l64-tabs">
            <button class="sv5-l64-tab ${_activeTab === 'audit' ? 'on' : ''}" data-tab="audit">📊 Auditoría A/B & Sesiones 1:1 M4</button>
            <button class="sv5-l64-tab ${_activeTab === 'explorer' ? 'on' : ''}" data-tab="explorer">📅 Explorador Calendario 2023–2026</button>
            <button class="sv5-l64-btn sv5-l64-pri" style="margin-left:auto" data-act="audit">⚡ Recalcular A/B</button>
          </div>
          ${_activeTab === 'audit' ? renderAuditTab(cfg) : renderExplorerTab(cfg)}
        </div>
      </div>
    </div>`;
    updateFactoryButton();
  }

  function wireEvents() {
    if (!_modal || _modal.__wired) return;
    _modal.__wired = true;
    _modal.addEventListener('click', (ev) => {
      if (ev.target === _modal) { closeModal(); return; }
      const el = ev.target.closest('[data-act],[data-mode],[data-preset],[data-ses],[data-day],[data-tab],[data-jump]');
      if (!el) return;
      const core = global.SV5M3NewsCore, db = global.SV5M3NewsDB;
      if (el.dataset.mode) { core.setConfig({ mode: el.dataset.mode }); renderModal(); return; }
      if (el.dataset.preset) { core.applyPreset(el.dataset.preset); renderModal(); return; }
      if (el.dataset.ses) { const k = el.dataset.ses; core.setConfig({ sessions: { [k]: !core.getConfig().sessions[k] } }); renderModal(); return; }
      if (el.dataset.day) { const k = Number(el.dataset.day); core.setConfig({ days: { [k]: !core.getConfig().days[k] } }); renderModal(); return; }
      if (el.dataset.tab) { _activeTab = el.dataset.tab; renderModal(); return; }
      if (el.dataset.jump && global.SV5M3NewsChart) {
        const res = global.SV5M3NewsChart.jumpToEvent(Number(el.dataset.jump));
        if (res.ok) closeModal();
        else { _statusMsg = `ℹ️ Evento fuera de velas visibles (${fmtDateUtc(res.minT || 0)} a ${fmtDateUtc(res.maxT || 0)}). Sí aplica al Backtest 97k.`; renderModal(); }
        return;
      }
      const act = el.dataset.act;
      if (act === 'close') closeModal();
      else if (act === 'audit') runAudit();
      else if (act === 'apply-bt') applyToRealBacktest();
      else if (act === 'import') { const fi = _modal.querySelector('#sv5-l64-file'); if (fi) fi.click(); }
      else if (act === 'dl-mq5' && db) { downloadText('SV5_Export_News_Calendar.mq5', db.getMT5ExporterScript()); _statusMsg = '📜 Script MT5 descargado: compila en MQL5/Scripts y arrastra al chart.'; renderModal(); }
      else if (act === 'reset-db' && db) { db.resetToBase().then((n) => { _statusMsg = `✅ Base 2023–2026 restaurada (${n} eventos en IndexedDB).`; renderModal(); }); }
      else if (act === 'auto-sessions' && _abResult && _abResult.ok) {
        const next = {}; _abResult.sessions.forEach((s) => { next[s.id] = s.netPct > 0 || s.trades === 0; });
        core.setConfig({ sessionFilterEnabled: true, sessions: next }); runAudit();
      }
    });

    _modal.addEventListener('change', (ev) => {
      const t = ev.target, core = global.SV5M3NewsCore, db = global.SV5M3NewsDB;
      if (t.id === 'sv5-l64-file' && t.files && t.files[0] && db) {
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const p = db.parseImportText(String(reader.result || ''), { tzOffsetHours: 0 });
            if (!p.events.length) { _statusMsg = '⚠️ Sin eventos válidos en el archivo.'; renderModal(); return; }
            const r = await db.importEvents(p.events, false);
            _statusMsg = `✅ Importados ${r.imported} eventos (${p.format}) → Total IndexedDB: ${r.total}.`; renderModal();
          } catch (e) { _statusMsg = `❌ Error importando: ${e.message}`; renderModal(); }
        };
        reader.readAsText(t.files[0]); return;
      }
      if (t.dataset.cfg) {
        const k = t.dataset.cfg;
        core.setConfig({ [k]: t.type === 'checkbox' ? t.checked : (t.type === 'number' || k === 'brokerOffsetHours' ? Number(t.value) : t.value) });
        renderModal(); return;
      }
      if (t.dataset.imp) { core.setConfig({ impacts: { [t.dataset.imp]: t.checked } }); renderModal(); return; }
      if (t.dataset.exp) { _modal.dataset[t.dataset.exp] = t.value; renderModal(); }
    });

    _modal.addEventListener('input', (ev) => {
      if (ev.target && ev.target.dataset.exp === 'q') {
        _modal.dataset.q = ev.target.value; renderModal();
        const inp = _modal.querySelector('[data-exp="q"]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });
  }

  function openModal() {
    if (!_modal || !_modal.isConnected) { _modal = document.createElement('div'); _modal.id = MODAL_ID; document.body.appendChild(_modal); wireEvents(); }
    _modal.classList.add('open'); renderModal();
    if (!_abResult) runAudit();
  }
  const closeModal = () => { if (_modal) _modal.classList.remove('open'); };

  function init() {
    if (global.SV5M3NewsDB) global.SV5M3NewsDB.init();
    if (global.SV5M3NewsCore) { global.SV5M3NewsCore.installBacktestHook(); global.SV5M3NewsCore.onChange(() => updateFactoryButton()); }
    if (typeof document !== 'undefined') mountFactoryButton();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 300));
    else setTimeout(init, 300);
  }

  global.SV5M3NewsUI = { VERSION, open: openModal, close: closeModal, init, refresh: renderModal };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l64-news-ui.js