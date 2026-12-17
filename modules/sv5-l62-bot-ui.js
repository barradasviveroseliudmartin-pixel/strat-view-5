// ============================================================================
// StratView-5 — L6-2 Módulo 4/4: Interfaz Visual Creador de Bots (vL6-2.0)
// Archivo: modules/sv5-l62-bot-ui.js
// Expone: window.SV5M3BotCreatorUI
// Monta Icono 2 (`🤖 Crear Bot`) en #sv5-l6-factory-bar, alterna limpiamente
// con Icono 1 (`⚙️ Configurar Indicador`) manteniendo el editor al 34%, muestra
// 6 agentes especialistas en vivo con sparklines HiDPI + marco amarillo ganador
// + panel del Agente Supremo con entrega directa a M3 / Mis Bots / Opt / .mq5.
// ============================================================================
(function (root) {
  'use strict';

  const VERSION = 'vL6-2.0', FACTORY_BAR_ID = 'sv5-l6-factory-bar';
  const BTN_ID = 'sv5-l62-btn', PANEL_ID = 'sv5-l62-panel', STYLE_ID = 'sv5-l62-style';

  let _isOpen = false, _savedEditorStyle = null, _hiddenOriginals = [];
  let _boundCore = false, _sourceMode = 'auto', _autoStopVal = 40, _lastRenderTs = 0;

  const $ = id => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  function injectStyles() {
    if (typeof document === 'undefined' || $(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `#${BTN_ID}{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;margin-left:5px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid rgba(16,185,129,.45);background:linear-gradient(135deg,rgba(6,78,59,.85),rgba(15,23,42,.95));color:#6ee7b7;transition:all .15s;white-space:nowrap}#${BTN_ID}:hover{border-color:#34d399;color:#ecfdf5;box-shadow:0 0 10px rgba(16,185,129,.35)}#${BTN_ID}.sv5-l62-active{background:linear-gradient(135deg,#059669,#047857);color:#fff;border-color:#6ee7b7;box-shadow:0 0 12px rgba(16,185,129,.55)}#${PANEL_ID}{display:flex;flex-direction:column;gap:8px;height:100%;width:100%;padding:8px 10px;background:#0b1120;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;overflow:hidden;box-sizing:border-box}.sv5-l62-hdr{display:flex;flex-direction:column;gap:6px;padding:7px 9px;background:#111827;border:1px solid #1e293b;border-radius:8px;flex-shrink:0}.sv5-l62-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.sv5-l62-title{font-size:12px;font-weight:800;color:#6ee7b7}.sv5-l62-pill{font-size:10px;padding:2px 7px;border-radius:99px;background:#1e293b;color:#cbd5e1;border:1px solid #334155}.sv5-l62-sel{background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:5px;font-size:11px;padding:3px 6px}.sv5-l62-b{padding:4px 9px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid #334155;background:#1e293b;color:#e2e8f0;transition:all .12s}.sv5-l62-b:hover:not(:disabled){filter:brightness(1.15)}.sv5-l62-b:disabled{opacity:.42;cursor:not-allowed}.sv5-l62-b.go{background:#059669;border-color:#34d399;color:#fff}.sv5-l62-b.warn{background:#b45309;border-color:#f59e0b;color:#fff}.sv5-l62-b.stop{background:#991b1b;border-color:#f87171;color:#fff}.sv5-l62-b.gold{background:linear-gradient(135deg,#ca8a04,#a16207);border-color:#fde047;color:#fff}.sv5-l62-b.blue{background:#1d4ed8;border-color:#60a5fa;color:#fff}.sv5-l62-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(225px,1fr));gap:7px;overflow-y:auto;padding-right:2px;flex:1;min-height:0;align-content:start}.sv5-l62-card{display:flex;flex-direction:column;gap:4px;padding:7px 8px;background:#0f172a;border:1px solid #1e293b;border-radius:8px;cursor:pointer;transition:border-color .15s,box-shadow .15s}.sv5-l62-card:hover{border-color:#475569}.sv5-l62-card.sv5-l62-winner{border:2px solid #facc15!important;background:linear-gradient(180deg,rgba(250,204,21,.10),#0f172a 42%);box-shadow:0 0 0 1px rgba(250,204,21,.35),0 0 16px rgba(250,204,21,.16)}.sv5-l62-card.sv5-l62-selected:not(.sv5-l62-winner){border-color:#38bdf8;box-shadow:0 0 10px rgba(56,189,248,.22)}.sv5-l62-ch{display:flex;justify-content:space-between;align-items:center;gap:4px}.sv5-l62-ct{font-size:11px;font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sv5-l62-badge{font-size:9px;font-weight:800;padding:1px 6px;border-radius:99px;background:#1e293b;color:#94a3b8;white-space:nowrap}.sv5-l62-badge.gold{background:#facc15;color:#111827}.sv5-l62-badge.cyan{background:#0284c7;color:#fff}.sv5-l62-sub{font-size:10px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sv5-l62-cv{width:100%;height:42px;display:block;border-radius:4px;background:#070d19}.sv5-l62-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;font-size:10px}.sv5-l62-k{background:#111827;border-radius:4px;padding:2px 4px;text-align:center}.sv5-l62-kl{display:block;font-size:8.5px;color:#64748b;text-transform:uppercase}.sv5-l62-kv{font-weight:700;color:#e2e8f0}.sv5-l62-kv.pos{color:#4ade80}.sv5-l62-kv.neg{color:#f87171}.sv5-l62-kv.gold{color:#fde047}.sv5-l62-desc{font-size:9.5px;color:#cbd5e1;background:#090f1d;border:1px solid #1e293b;border-radius:4px;padding:3px 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sv5-l62-sup{flex-shrink:0;padding:8px 10px;background:linear-gradient(135deg,rgba(250,204,21,.10),#111827 55%);border:1px solid rgba(250,204,21,.55);border-radius:8px;display:flex;flex-direction:column;gap:6px}.sv5-l62-sup-t{font-size:11.5px;font-weight:800;color:#fde047;display:flex;justify-content:space-between;align-items:center;gap:6px}.sv5-l62-sup-v{font-size:10.5px;color:#e2e8f0;line-height:1.35}.sv5-l62-acts{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.sv5-l62-msg{font-size:10px;color:#94a3b8;margin-left:auto}`;
    document.head.appendChild(st);
  }

  function ensureFactoryBar() {
    if (root.SV5M3IndConfigUI && typeof root.SV5M3IndConfigUI.ensureFactoryBar === 'function') {
      const b = root.SV5M3IndConfigUI.ensureFactoryBar();
      if (b) return b;
    }
    let bar = $(FACTORY_BAR_ID);
    if (bar) return bar;
    const delBtn = $('sv5-vault-del');
    if (!delBtn || !delBtn.parentElement) return null;
    bar = document.createElement('span');
    bar.id = FACTORY_BAR_ID;
    delBtn.insertAdjacentElement('afterend', bar);
    return bar;
  }

  function bindMutualExclusion(bar) {
    if (!bar || bar.__sv5L62CapBound) return;
    bar.__sv5L62CapBound = true;
    bar.addEventListener('click', ev => {
      const t = ev.target && ev.target.closest ? ev.target.closest('#sv5-l61-btn') : null;
      if (t && _isOpen) closePanel();
    }, true);
  }

  function mountButton() {
    if (typeof document === 'undefined') return false;
    injectStyles();
    const bar = ensureFactoryBar();
    if (!bar) return false;
    bindMutualExclusion(bar);
    if ($(BTN_ID)) return true;
    const btn = document.createElement('button');
    btn.id = BTN_ID; btn.type = 'button';
    btn.title = 'Fábrica de Bots M3 PRO (L6-2): 6 Agentes Especialistas + Agente Supremo';
    btn.textContent = '🤖 Crear Bot';
    btn.addEventListener('click', togglePanel);
    bar.appendChild(btn);
    return true;
  }

  function setStatus(msg, isErr) {
    const el = $('sv5-l62-status');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isErr ? '#f87171' : '#94a3b8';
  }

  function drawSparkline(canvas, curve, netPct) {
    if (!canvas || !canvas.getContext) return;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const w = Math.max(120, canvas.clientWidth || 200), h = 42;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!Array.isArray(curve) || curve.length < 2) {
      ctx.fillStyle = '#334155'; ctx.font = '10px sans-serif'; ctx.fillText('Esperando simulaciones...', 8, 24);
      return;
    }
    let lo = curve[0], hi = curve[0];
    for (let i = 1; i < curve.length; i++) { if (curve[i] < lo) lo = curve[i]; if (curve[i] > hi) hi = curve[i]; }
    const span = Math.max(1, hi - lo), pad = 4, toY = v => pad + (1 - (v - lo) / span) * (h - pad * 2);
    const baseY = toY(curve[0]);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, baseY); ctx.lineTo(w, baseY); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = netPct > 1 ? '#4ade80' : (netPct < -1 ? '#f87171' : '#fbbf24');
    ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * (w - 4) + 2, y = toY(curve[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function buildPanel() {
    const p = document.createElement('div');
    p.id = PANEL_ID;
    p.innerHTML = `<div class="sv5-l62-hdr"><div class="sv5-l62-row"><span class="sv5-l62-title">🤖 Fábrica de Bots L6-2 · 6 Especialistas + Supremo</span><span id="sv5-l62-origin" class="sv5-l62-pill">Sin escanear</span><select id="sv5-l62-src-sel" class="sv5-l62-sel"><option value="auto">Origen: Auto (L6-1 → Editor)</option><option value="l61_winner">Solo 🏆 Ganador L6-1</option><option value="editor">Solo 📝 Editor Actual</option></select><button id="sv5-l62-scan" class="sv5-l62-b" type="button">🔄 Escanear</button><button id="sv5-l62-close" class="sv5-l62-b" type="button" style="margin-left:auto">✕</button></div><div class="sv5-l62-row"><button id="sv5-l62-start" class="sv5-l62-b go" type="button">▶ Crear Bot (Iniciar)</button><button id="sv5-l62-pause" class="sv5-l62-b warn" type="button" disabled>⏸ Pausar</button><button id="sv5-l62-stop" class="sv5-l62-b stop" type="button" disabled>⏹ Detener</button><select id="sv5-l62-conv" class="sv5-l62-sel"><option value="20">⚡ Rápido (20g)</option><option value="40" selected>🎯 Auto (40g)</option><option value="80">🔬 Profundo (80g)</option><option value="0">∞ Infinito</option></select><span id="sv5-l62-meta" class="sv5-l62-pill" style="margin-left:auto">Gen 0 · Eval 0</span></div></div><div id="sv5-l62-grid" class="sv5-l62-grid"></div><div id="sv5-l62-sup" class="sv5-l62-sup"><div class="sv5-l62-sup-t"><span>👑 Agente Supremo · Creador del Bot</span><span id="sv5-l62-m3sync" class="sv5-l62-pill">SL/TP/TS pendientes</span></div><div id="sv5-l62-verdict" class="sv5-l62-sup-v">Pulsa <b>▶ Crear Bot (Iniciar)</b> para enfrentar las 6 arquitecturas de gestión sobre tu indicador y elegir automáticamente la ganadora estadística.</div><div class="sv5-l62-acts"><button id="sv5-l62-act-apply" class="sv5-l62-b gold" type="button" disabled>📥 Aplicar al Editor</button><button id="sv5-l62-act-vault" class="sv5-l62-b go" type="button" disabled>💾 Guardar en Mis Bots</button><button id="sv5-l62-act-bt" class="sv5-l62-b blue" type="button" disabled>▶ Compilar y Backtest</button><button id="sv5-l62-act-opt" class="sv5-l62-b" type="button" disabled>⚡ Optimizar</button><button id="sv5-l62-act-mq5" class="sv5-l62-b" type="button" disabled>⚡ Exportar .mq5</button><span id="sv5-l62-status" class="sv5-l62-msg"></span></div></div>`;
    return p;
  }

  function renderAgentCards(session) {
    const grid = $('sv5-l62-grid');
    if (!grid) return;
    const core = root.SV5M3BotCreatorCore, sim = root.SV5M3BotSim;
    const agents = session ? session.agents : (core ? core.AGENT_DEFS.map(d => Object.assign({}, d, { best: null, evaluated: 0 })) : []);
    const sup = session ? session.supreme : null;
    const rankMap = {};
    if (sup && sup.ranking) sup.ranking.forEach((r, idx) => { rankMap[r.agentId] = idx + 1; });
    const winId = sup ? sup.winnerId : null, selId = session ? (session.selectedAgentId || winId) : null;

    if (grid.children.length !== agents.length) {
      grid.innerHTML = agents.map(a => `<div class="sv5-l62-card" data-ag="${a.id}" title="Clic para elegir esta variante en el generador"><div class="sv5-l62-ch"><span class="sv5-l62-ct">${esc(a.icon)} ${esc(a.title)}</span><span class="sv5-l62-badge" data-role="badge">Listo</span></div><div class="sv5-l62-sub">${esc(a.short)}</div><canvas class="sv5-l62-cv" data-role="cv"></canvas><div class="sv5-l62-kpis" data-role="kpis"></div><div class="sv5-l62-desc" data-role="desc">${esc(a.desc)}</div></div>`).join('');
      Array.from(grid.querySelectorAll('.sv5-l62-card')).forEach(card => {
        card.addEventListener('click', () => {
          const s = root.SV5M3BotCreatorCore && root.SV5M3BotCreatorCore.getActiveSession();
          if (s && s.selectAgent(card.dataset.ag)) setStatus(`Variante activa: ${card.dataset.ag} (el marco amarillo permanece en el ganador Supremo).`);
        });
      });
    }

    agents.forEach((a, i) => {
      const card = grid.children[i];
      if (!card) return;
      const isWin = !!(winId && a.id === winId), isSel = !!(selId && a.id === selId), b = a.best;
      card.classList.toggle('sv5-l62-winner', isWin);
      card.classList.toggle('sv5-l62-selected', isSel);

      const badge = card.querySelector('[data-role="badge"]');
      if (isWin) { badge.className = 'sv5-l62-badge gold'; badge.textContent = session && session.stopped ? '🏆 GANADOR' : '👑 LÍDER'; }
      else if (isSel) { badge.className = 'sv5-l62-badge cyan'; badge.textContent = `★ ELEGIDO #${rankMap[a.id] || '-'}`; }
      else { badge.className = 'sv5-l62-badge'; badge.textContent = b ? `#${rankMap[a.id] || '-'} · ${a.evaluated}ev` : 'Listo'; }

      drawSparkline(card.querySelector('[data-role="cv"]'), b ? b.equityCurve : null, b ? b.netProfitPct : 0);
      const kpis = card.querySelector('[data-role="kpis"]');
      if (b) {
        const nc = b.netProfitPct >= 0 ? 'pos' : 'neg', ec = b.avgR >= 0 ? 'pos' : 'neg';
        const oosV = b.oos && b.oos.trades >= 4 ? `PF ${b.oos.pf}` : `${b.trades}t`;
        kpis.innerHTML = `<div class="sv5-l62-k"><span class="sv5-l62-kl">Neto %</span><span class="sv5-l62-kv ${nc}">${b.netProfitPct >= 0 ? '+' : ''}${b.netProfitPct}%</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">RR</span><span class="sv5-l62-kv gold">1:${b.config.rr}</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">PF/WR</span><span class="sv5-l62-kv">${b.profitFactor}/${b.winRate}%</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">MaxDD</span><span class="sv5-l62-kv">${b.maxDDPct}%</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">Exp R</span><span class="sv5-l62-kv ${ec}">${b.avgR >= 0 ? '+' : ''}${b.avgR}R</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">Score</span><span class="sv5-l62-kv">${b.score}</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">Trades</span><span class="sv5-l62-kv">${b.trades}</span></div><div class="sv5-l62-k"><span class="sv5-l62-kl">OOS</span><span class="sv5-l62-kv">${oosV}</span></div>`;
        card.querySelector('[data-role="desc"]').textContent = sim ? sim.describeConfig(b.config) : '';
      } else { kpis.innerHTML = ''; card.querySelector('[data-role="desc"]').textContent = a.desc; }
    });
  }

  function getActivePackage() {
    const core = root.SV5M3BotCreatorCore;
    if (!core) return null;
    const s = core.getActiveSession();
    return (s && s.getWinnerPackage()) || core.getLastWinner();
  }

  function renderSupreme(pkg, session) {
    const vEl = $('sv5-l62-verdict'), syncEl = $('sv5-l62-m3sync');
    const ready = !!(pkg && pkg.chosen && pkg.chosen.best);
    ['sv5-l62-act-apply', 'sv5-l62-act-vault', 'sv5-l62-act-bt', 'sv5-l62-act-opt', 'sv5-l62-act-mq5']
      .forEach(id => { const el = $(id); if (el) el.disabled = !ready; });
    if (!ready) return;

    const cg = root.SV5M3BotCodegen, m3 = cg ? cg.computeM3Params(pkg) : null;
    if (syncEl && m3) syncEl.textContent = `SL ${m3.sl}p · TP ${m3.tp}p · TS ${m3.ts}p · ${m3.riskMode} (${m3.lots}L)`;
    if (vEl) {
      const diff = (pkg.supreme && pkg.chosen.agentId !== pkg.supreme.winnerId)
        ? ` <b style="color:#38bdf8">[Selección manual: ${esc(pkg.chosen.title)}]</b>` : '';
      vEl.innerHTML = esc(pkg.supreme ? pkg.supreme.verdict : '') + diff;
    }
    const meta = $('sv5-l62-meta');
    if (meta && session) {
      const lim = session.autoStopStaleGens > 0 ? ` · Est ${session.staleGens}/${session.autoStopStaleGens}` : ' · ∞';
      meta.textContent = `Gen ${session.generation} · Eval ${session.totalEvaluated}${lim}`;
    }
  }

  function syncButtons(session) {
    const st = $('sv5-l62-start'), pa = $('sv5-l62-pause'), sp = $('sv5-l62-stop');
    if (!st || !pa || !sp) return;
    const run = !!(session && session.running), pau = !!(session && session.paused);
    st.disabled = run && !pau;
    st.textContent = pau ? '▶ Reanudar' : (session && session.stopped ? '▶ Nueva Evolución' : '▶ Crear Bot (Iniciar)');
    pa.disabled = !run || pau;
    sp.disabled = !run;
  }

  function scanSource() {
    const core = root.SV5M3BotCreatorCore;
    if (!core) return null;
    const res = core.resolveSource({ sourceMode: _sourceMode });
    const orig = $('sv5-l62-origin');
    if (!res.ok) { if (orig) orig.textContent = '⚠️ ' + res.error.slice(0, 55); setStatus(res.error, true); return null; }
    if (orig) orig.textContent = `${res.originLabel} · ${res.market.symbol} ${res.market.tf} · ${res.signals.length} señ. (${res.market.barCount}v)`;
    setStatus(`Listo: ${res.signals.length} señales en ${res.market.barCount} velas (ATR≈${res.spec.medianAtrPips}p, costo ${res.spec.totalCostPips}p).`);
    return res;
  }

  function bindCoreEvents() {
    if (_boundCore || !root.SV5M3BotCreatorCore) return;
    _boundCore = true;
    const core = root.SV5M3BotCreatorCore;
    const refresh = (session, force) => {
      if (!_isOpen) return;
      const now = Date.now();
      if (!force && now - _lastRenderTs < 70) return;
      _lastRenderTs = now;
      renderAgentCards(session); renderSupreme(session.getWinnerPackage(), session); syncButtons(session);
    };
    core.on('tick', e => refresh(e.session, false));
    core.on('session_start', e => { refresh(e.session, true); setStatus('6 Agentes Especialistas evolucionando en paralelo...'); });
    core.on('paused', e => { refresh(e.session, true); setStatus('Sesión pausada.'); });
    core.on('resumed', e => { refresh(e.session, true); setStatus('Sesión reanudada.'); });
    core.on('selection_changed', e => refresh(e.session, true));
    core.on('stopped', e => { refresh(e.session, true); setStatus('Sesión detenida. Ganador guardado y listo para aplicar.'); });
    core.on('converged', e => { refresh(e.session, true); setStatus(`🏆 Convergencia en Gen ${e.session.generation}. ¡Bot ganador listo!`); });
  }

  function wirePanel() {
    const core = root.SV5M3BotCreatorCore, cg = root.SV5M3BotCodegen;
    $('sv5-l62-close')?.addEventListener('click', closePanel);
    $('sv5-l62-src-sel')?.addEventListener('change', e => { _sourceMode = e.target.value; scanSource(); });
    $('sv5-l62-conv')?.addEventListener('change', e => { _autoStopVal = Number(e.target.value) || 0; core?.getActiveSession()?.setAutoStop(_autoStopVal); });
    $('sv5-l62-scan')?.addEventListener('click', scanSource);
    $('sv5-l62-start')?.addEventListener('click', () => {
      if (!core) return;
      let s = core.getActiveSession();
      if (s && s.running && s.paused) { s.resume(); return; }
      if (!s || s.stopped) {
        s = core.createSession({ sourceMode: _sourceMode, autoStopStaleGens: _autoStopVal });
        if (!s.ok) return setStatus(s.error, true);
        const orig = $('sv5-l62-origin');
        if (orig) orig.textContent = `${s.source.originLabel} · ${s.source.market.symbol} ${s.source.market.tf} · ${s.source.signals.length} señ.`;
      }
      s.setAutoStop(_autoStopVal); s.start();
    });
    $('sv5-l62-pause')?.addEventListener('click', () => core?.getActiveSession()?.pause());
    $('sv5-l62-stop')?.addEventListener('click', () => core?.getActiveSession()?.stop(false));

    const runAct = (fn, okMsg) => {
      const pkg = getActivePackage();
      if (!pkg || !cg) return setStatus('Ejecuta primero los 6 agentes para generar un Bot.', true);
      const r = fn(pkg);
      setStatus(r && r.ok ? `${okMsg} (${r.title})` : (r && r.error ? r.error : 'Error ejecutando acción'), !(r && r.ok));
    };
    $('sv5-l62-act-apply')?.addEventListener('click', () => runAct(cg.applyBotToEditor, '📥 Bot cargado al editor e inputs M3'));
    $('sv5-l62-act-vault')?.addEventListener('click', () => runAct(cg.saveBotToVault, '💾 Guardado en Mis Bots'));
    $('sv5-l62-act-bt')?.addEventListener('click', () => runAct(cg.runInBacktest, '▶ Compilado y marcado en gráfico'));
    $('sv5-l62-act-opt')?.addEventListener('click', () => runAct(cg.openInOptimizer, '⚡ Enviado al Optimizador M3'));
    $('sv5-l62-act-mq5')?.addEventListener('click', () => runAct(cg.exportToMQ5, '⚡ Enviado a Exportar .mq5'));
  }

  function openPanel() {
    if (typeof document === 'undefined' || _isOpen) return;
    if (root.SV5M3IndConfigUI && typeof root.SV5M3IndConfigUI.isOpen === 'function' && root.SV5M3IndConfigUI.isOpen()) {
      root.SV5M3IndConfigUI.closePanel();
    }
    const right = $('ide-console-pane'), editor = $('ide-editor-pane');
    if (!right || !editor) return;
    _isOpen = true; injectStyles(); bindCoreEvents();
    _savedEditorStyle = { width: editor.style.width, flex: editor.style.flex };
    editor.style.width = '34%'; editor.style.flex = '0 0 34%';
    _hiddenOriginals = [];
    for (const ch of Array.from(right.children)) {
      if (ch.id === PANEL_ID) continue;
      _hiddenOriginals.push({ el: ch, display: ch.style.display });
      ch.style.display = 'none';
    }
    let panel = $(PANEL_ID);
    if (!panel) { panel = buildPanel(); right.appendChild(panel); wirePanel(); }
    else panel.style.display = 'flex';
    $(BTN_ID)?.classList.add('sv5-l62-active');
    const s = root.SV5M3BotCreatorCore && root.SV5M3BotCreatorCore.getActiveSession();
    renderAgentCards(s); renderSupreme(getActivePackage(), s); syncButtons(s); scanSource();
  }

  function closePanel() {
    if (!_isOpen) return;
    _isOpen = false;
    const editor = $('ide-editor-pane'), panel = $(PANEL_ID);
    if (panel) panel.style.display = 'none';
    for (const it of _hiddenOriginals) it.el.style.display = it.display;
    _hiddenOriginals = [];
    if (editor && _savedEditorStyle) { editor.style.width = _savedEditorStyle.width; editor.style.flex = _savedEditorStyle.flex; }
    $(BTN_ID)?.classList.remove('sv5-l62-active');
  }

  function togglePanel() { if (_isOpen) closePanel(); else openPanel(); }

  (function boot() {
    let tries = 0;
    const attempt = () => { if (mountButton() || ++tries > 20) return; setTimeout(attempt, 300); };
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attempt);
      else attempt();
    }
  })();

  root.SV5M3BotCreatorUI = {
    __loaded: true, version: VERSION,
    openPanel, closePanel, togglePanel, mountButton, scanSource,
    isOpen: () => _isOpen
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l62-bot-ui.js