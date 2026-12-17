/* ============================================================================
 * STRATVIEW-5 — FASE L6 · BLOQUE L6-1D: INTERFAZ MATRIX CONFIGURAR INDICADOR
 * Archivo: modules/sv5-l61-ind-config-ui.js  |  Versión: vL6-1.2
 * Botón M3 + Matrix (20..200) + Marco Amarillo Permanente + Auto-Parada
 * ============================================================================ */
(function (global) {
  'use strict';
  if (global.SV5M3IndConfigUI && global.SV5M3IndConfigUI.__loaded) return;
  const VERSION = 'vL6-1.2', STYLE_ID = 'sv5-l61-styles', FACTORY_BAR_ID = 'sv5-l6-factory-bar';
  const BTN_ID = 'sv5-l61-ind-config-btn', PANEL_ID = 'sv5-l61-matrix-panel';
  let _isOpen = false, _agentCount = 20, _autoStopGens = 40, _selectedIdx = -1;
  let _savedEditorStyle = null, _hiddenOriginals = [], _boundCore = false, _cards = [];
  const getCore = () => global.SV5M3IndConfigCore;
  const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function injectStyles() {
    if (typeof document === 'undefined' || $(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      `#${FACTORY_BAR_ID}{display:inline-flex;flex-wrap:wrap;align-items:center;gap:5px;margin-left:6px;padding-left:6px;border-left:1px solid rgba(56,189,248,.3)}` +
      `#${BTN_ID}{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid rgba(34,211,238,.55);background:linear-gradient(135deg,rgba(8,145,178,.32),rgba(16,185,129,.22));color:#67e8f9;transition:.15s;white-space:nowrap}` +
      `#${BTN_ID}:hover{background:linear-gradient(135deg,rgba(6,182,212,.5),rgba(16,185,129,.38));color:#ecfeff;box-shadow:0 0 10px rgba(34,211,238,.35)}` +
      `#${BTN_ID}.sv5-l61-active{background:linear-gradient(135deg,#0891b2,#059669);color:#fff;border-color:#67e8f9}` +
      `#${PANEL_ID}{display:flex;flex-direction:column;height:100%;min-height:0;background:#070b12;color:#e2e8f0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;overflow:hidden}` +
      `.sv5-l61-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:5px;padding:6px 8px;background:#0d1424;border-bottom:1px solid #1e293b}` +
      `.sv5-l61-row{display:flex;flex-wrap:wrap;align-items:center;gap:5px}` +
      `.sv5-l61-btn{padding:3px 7px;border-radius:5px;font-size:10px;font-weight:700;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer}` +
      `.sv5-l61-btn:hover{filter:brightness(1.18)}.sv5-l61-btn:disabled{opacity:.45;cursor:not-allowed}` +
      `.sv5-l61-go{background:linear-gradient(135deg,#059669,#0d9488);border-color:#34d399;color:#fff}` +
      `.sv5-l61-warn{background:rgba(245,158,11,.2);border-color:#f59e0b;color:#fde68a}` +
      `.sv5-l61-stop{background:rgba(239,68,68,.2);border-color:#ef4444;color:#fecaca}` +
      `.sv5-l61-apply{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#38bdf8;color:#fff}` +
      `.sv5-l61-sel{background:#0f172a;color:#67e8f9;border:1px solid #334155;border-radius:5px;padding:2px 5px;font-size:10px;font-weight:700}` +
      `.sv5-l61-b{padding:1px 6px;border-radius:4px;font-size:9px;font-weight:700;background:#1e293b;color:#94a3b8;border:1px solid #334155}` +
      `.sv5-l61-ldr{padding:6px 8px;background:linear-gradient(90deg,#0f172a,rgba(6,78,59,.28));border-bottom:1px solid rgba(52,211,153,.3);display:flex;flex-direction:column;gap:4px}` +
      `.sv5-l61-chips{display:flex;flex-wrap:wrap;gap:4px;max-height:46px;overflow-y:auto}` +
      `.sv5-l61-chip{padding:1px 5px;border-radius:4px;font-size:9px;background:#0f172a;border:1px solid rgba(56,189,248,.28);color:#bae6fd;white-space:nowrap}` +
      `.sv5-l61-gw{flex:1;min-height:0;overflow-y:auto;padding:7px;background:#060910}` +
      `.sv5-l61-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(124px,1fr));gap:6px}` +
      `.sv5-l61-card{background:#0c1322;border:1px solid #1e293b;border-radius:6px;padding:5px 6px;cursor:pointer;display:flex;flex-direction:column;gap:3px;min-height:82px;transition:border-color .15s,box-shadow .15s}` +
      `.sv5-l61-card:hover{border-color:#38bdf8}.sv5-l61-card.is-run{border-color:#22d3ee;box-shadow:0 0 9px rgba(34,211,238,.35)}` +
      `.sv5-l61-card.is-ldr{border:2px solid #fbbf24!important;background:linear-gradient(180deg,rgba(251,191,36,.2),#0c1322);box-shadow:0 0 14px rgba(251,191,36,.55),inset 0 0 10px rgba(251,191,36,.14)!important}` +
      `.sv5-l61-card.is-sel{outline:1px solid #38bdf8;outline-offset:1px}` +
      `.sv5-l61-ch{display:flex;align-items:center;justify-content:space-between;font-size:9px;font-weight:700}` +
      `.sv5-l61-role{padding:0 4px;border-radius:3px;font-size:8px;background:#1e293b;color:#94a3b8}` +
      `.sv5-l61-role.is-win{background:rgba(251,191,36,.25);color:#fde68a;border:1px solid rgba(251,191,36,.6)}` +
      `.sv5-l61-svg{width:100%;height:26px;display:block;background:rgba(2,6,23,.65);border-radius:3px}` +
      `.sv5-l61-mg{display:grid;grid-template-columns:1fr 1fr;gap:2px 4px;font-size:9px;color:#cbd5e1}` +
      `.sv5-l61-st{padding:4px 8px;background:#0b1120;border-top:1px solid #1e293b;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between;gap:6px}`;
    document.head.appendChild(st);
  }
  function sparklineSvg(pts, isLdr) {
    if (!Array.isArray(pts) || pts.length < 2) return '<svg class="sv5-l61-svg" viewBox="0 0 100 26"></svg>';
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < pts.length; i++) { if (pts[i] < mn) mn = pts[i]; if (pts[i] > mx) mx = pts[i]; }
    const span = (mx - mn) || 1;
    const poly = pts.map((v, i) => `${((i / (pts.length - 1)) * 96 + 2).toFixed(1)},${(23 - ((v - mn) / span) * 20).toFixed(1)}`).join(' ');
    const col = isLdr ? '#fbbf24' : (pts[pts.length - 1] >= 0 ? '#34d399' : '#f87171');
    return `<svg class="sv5-l61-svg" viewBox="0 0 100 26" preserveAspectRatio="none"><polyline fill="none" stroke="${col}" stroke-width="1.6" points="${poly}"/></svg>`;
  }
  function ensureFactoryBar() {
    if (typeof document === 'undefined') return null;
    let bar = $(FACTORY_BAR_ID);
    if (bar) return bar;
    const delBtn = $('sv5-vault-del');
    if (!delBtn || !delBtn.parentElement) return null;
    bar = document.createElement('span');
    bar.id = FACTORY_BAR_ID;
    delBtn.insertAdjacentElement('afterend', bar);
    return bar;
  }
  function mountButton() {
    injectStyles();
    const bar = ensureFactoryBar();
    if (!bar || $(BTN_ID)) return Boolean(bar);
    const btn = document.createElement('button');
    btn.id = BTN_ID; btn.type = 'button';
    btn.title = 'Enjambre Matrix Universal (20..100+ agentes) con Auto-Parada inteligente y marco amarillo ganador';
    btn.innerHTML = '<span>⚙️</span><span>Configurar Indicador</span>';
    btn.addEventListener('click', togglePanel);
    bar.appendChild(btn);
    return true;
  }
  function setStatus(msg, tone) {
    const el = $('sv5-l61-msg');
    if (!el) return;
    el.textContent = msg;
    el.style.color = tone === 'err' ? '#fca5a5' : (tone === 'ok' ? '#6ee7b7' : (tone === 'win' ? '#fde68a' : '#94a3b8'));
  }
  function renderChips(list, limit) {
    if (!Array.isArray(list) || !list.length) return '<span class="sv5-l61-chip">Sin parámetros detectados</span>';
    const maxN = limit || 24;
    const html = list.slice(0, maxN).map((p) => {
      const val = ('value' in p) ? p.value : p.defaultVal, chg = ('value' in p && String(p.value) !== String(p.defaultVal));
      return `<span class="sv5-l61-chip" style="${chg ? 'border-color:#34d399;color:#a7f3d0' : ''}" title="${esc(p.group || 'General')} · Base=${esc(p.defaultVal)}"><b>${esc(p.label)}</b>=${esc(val)}</span>`;
    }).join('');
    return html + (list.length > maxN ? `<span class="sv5-l61-chip">+${list.length - maxN} más...</span>` : '');
  }
  function updateLeaderBox(ldr, base, gen, totalEval, stale, maxStale) {
    const hdr = $('sv5-l61-ldr-stats'), chips = $('sv5-l61-ldr-chips'), app = $('sv5-l61-apply-btn');
    if (!hdr || !chips) return;
    if (!ldr || !ldr.metrics) {
      hdr.innerHTML = '<span style="color:#94a3b8">Agente Líder en espera · Pulsa <b>▶ Iniciar</b> para buscar y seleccionar automáticamente la mejor config.</span>';
      if (app) app.disabled = true;
      return;
    }
    const m = ldr.metrics, bS = base && base.metrics ? base.metrics.score : null;
    const dStr = bS !== null ? ` (${m.score - bS >= 0 ? '+' : ''}${(m.score - bS).toFixed(1)} vs Base)` : '';
    const cB = maxStale > 0 ? `<span class="sv5-l61-b" style="color:#fde68a;border-color:rgba(251,191,36,.45)">Conv:${stale || 0}/${maxStale}g</span>` : '';
    hdr.innerHTML =
      `<span style="color:#fbbf24;font-weight:800">👑 LÍDER #A${ldr.agentId} (G${ldr.generation}·${esc(ldr.role)})</span>` +
      `<span class="sv5-l61-b" style="color:#34d399;border-color:#059669">Rep:${m.repeatabilityPct}%</span>` +
      `<span class="sv5-l61-b" style="color:#67e8f9">Score:${m.score}${dStr}</span>` +
      `<span class="sv5-l61-b">WR:${m.winRate}%</span><span class="sv5-l61-b">PF:${m.profitFactor}</span>` +
      `<span class="sv5-l61-b" style="color:${m.netR >= 0 ? '#34d399' : '#f87171'}">Net:${m.netR >= 0 ? '+' : ''}${m.netR}R</span>` +
      `<span class="sv5-l61-b">DD:${m.maxDDR}R</span><span class="sv5-l61-b">T:${m.trades}</span>` +
      `<span class="sv5-l61-b" style="color:#c4b5fd">Gen ${gen}·Eval ${totalEval}</span>` + cB;
    chips.innerHTML = renderChips(ldr.paramsSummary, 28);
    if (app) app.disabled = false;
  }
  function updateCard(idx, ag, ldr, isFin) {
    const card = _cards[idx];
    if (!card || !ag) return;
    const isLdr = Boolean(ldr && ldr.agentId === ag.agentId && ldr.metrics && ldr.metrics.score > -900);
    const m = isLdr ? ldr.metrics : ag.metrics;
    card.classList.toggle('is-run', !isLdr && ag.status === 'running');
    card.classList.toggle('is-ldr', isLdr);
    card.classList.toggle('is-sel', idx === _selectedIdx);
    const dot = isLdr ? '👑' : (ag.status === 'running' ? '⚡' : (ag.status === 'error' ? '⚠️' : (ag.status === 'done' ? '●' : '○')));
    const col = isLdr ? '#fbbf24' : (ag.status === 'running' ? '#22d3ee' : (ag.status === 'error' ? '#f87171' : (m && m.netR >= 0 ? '#34d399' : '#94a3b8')));
    const roleTxt = isLdr ? (isFin ? '🏆 GANADOR' : '👑 LÍDER') : (ag.role || 'WAIT');
    if (!m) {
      card.innerHTML = `<div class="sv5-l61-ch"><span style="color:${col}">${dot} A#${ag.agentId}</span><span class="sv5-l61-role">${esc(roleTxt)}</span></div>` +
        `<div style="height:26px;display:flex;align-items:center;justify-content:center;font-size:9px;color:#475569;background:rgba(2,6,23,.5);border-radius:3px">${ag.status === 'running' ? 'Analizando...' : 'En cola'}</div>` +
        `<div class="sv5-l61-mg"><span>Rep:--</span><span>WR:--</span><span>PF:--</span><span>Net:--</span></div>`;
      return;
    }
    card.innerHTML = `<div class="sv5-l61-ch"><span style="color:${col}">${dot} A#${ag.agentId}</span><span class="sv5-l61-role${isLdr ? ' is-win' : ''}">${esc(roleTxt)}</span></div>` +
      sparklineSvg(m.equityPoints, isLdr) +
      `<div class="sv5-l61-mg"><span>Rep:<b style="color:${m.repeatabilityPct >= 60 ? '#34d399' : '#e2e8f0'}">${m.repeatabilityPct}%</b></span><span>WR:<b>${m.winRate}%</b></span><span>PF:<b>${m.profitFactor}</b></span><span style="color:${m.netR >= 0 ? '#34d399' : '#f87171'}"><b>${m.netR >= 0 ? '+' : ''}${m.netR}R</b></span></div>`;
  }
  function focusWinnerCard(ldr, scroll) {
    const core = getCore(), s = core && core.getActiveSession(), fin = Boolean(s && s.stopped);
    if (s && Array.isArray(s.agents)) for (let i = 0; i < s.agents.length; i++) updateCard(i, s.agents[i], ldr, fin);
    if (ldr && ldr.agentId >= 1 && _cards[ldr.agentId - 1]) {
      const c = _cards[ldr.agentId - 1];
      c.classList.add('is-ldr');
      if (scroll && typeof c.scrollIntoView === 'function') { try { c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {} }
    }
  }
  function rebuildGrid(count, agents, ldr, isFin) {
    const grid = $('sv5-l61-grid');
    if (!grid) return;
    grid.innerHTML = ''; _cards = new Array(count);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const c = document.createElement('div'); c.className = 'sv5-l61-card';
      c.addEventListener('click', () => inspectAgent(i)); _cards[i] = c; frag.appendChild(c);
    }
    grid.appendChild(frag);
    for (let i = 0; i < count; i++) updateCard(i, (agents && agents[i]) || { agentId: i + 1, status: 'idle', role: i === 0 ? 'BASE' : 'WAIT', metrics: null }, ldr, isFin);
  }
  function applyCodeToEditor(newCode, msg, tone) {
    const ta = $('stratscript-editor');
    if (!ta || !newCode) return;
    ta.value = newCode;
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { if (typeof global.updateIdeLineNumbers === 'function') global.updateIdeLineNumbers(); } catch (_) {}
    setStatus(msg || '✅ Mejor configuración aplicada al código (líneas intactas).', tone || 'ok');
  }
  function inspectAgent(idx) {
    const core = getCore(), sess = core && core.getActiveSession();
    if (!sess || !sess.agents[idx] || !sess.agents[idx].values) return;
    if (_selectedIdx >= 0 && _cards[_selectedIdx]) _cards[_selectedIdx].classList.remove('is-sel');
    _selectedIdx = idx;
    if (_cards[idx]) _cards[idx].classList.add('is-sel');
    const ag = sess.agents[idx], bar = $('sv5-l61-inspect');
    if (!bar) return;
    const sum = sess.params.map((p) => ({ label: p.label, group: p.group, defaultVal: p.defaultVal, value: ag.values[p.id] }));
    bar.style.display = 'flex';
    bar.innerHTML =
      `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><span style="color:#67e8f9;font-weight:700">🔎 Agente #${ag.agentId} (Gen ${ag.generation} · Score ${ag.metrics ? ag.metrics.score : '--'} · T:${ag.metrics ? ag.metrics.trades : 0})</span>` +
      `<div class="sv5-l61-row"><button type="button" class="sv5-l61-btn sv5-l61-apply" id="sv5-l61-app-sel">Aplicar #A${ag.agentId}</button><button type="button" class="sv5-l61-btn" id="sv5-l61-cls-sel">✕</button></div></div>` +
      `<div class="sv5-l61-chips">${renderChips(sum, 20)}</div>`;
    const bA = $('sv5-l61-app-sel'); if (bA) bA.onclick = () => applyCodeToEditor(core.applyParamsToCode(sess.rawCode, sess.params, ag.values), `✅ Configuración de Agente #${ag.agentId} aplicada.`);
    const bC = $('sv5-l61-cls-sel'); if (bC) bC.onclick = () => { bar.style.display = 'none'; if (_cards[_selectedIdx]) _cards[_selectedIdx].classList.remove('is-sel'); _selectedIdx = -1; };
  }
  function scanCurrentEditor() {
    const core = getCore(), ta = $('stratscript-editor');
    if (!core || !ta) return;
    const code = ta.value || '', mode = core.detectCodeMode(code), params = core.extractUniversalParams(code);
    const bars = core.getBacktestCandles(), info = core.getActiveMarketInfo(bars), grps = new Set(params.map((p) => p.group));
    const meta = $('sv5-l61-meta');
    if (meta) {
      const mLbl = mode === 'tv_indicator' ? 'TV Indicator' : (mode === 'hybrid' ? 'Híbrido TV+Bot' : 'StratScript');
      meta.innerHTML = `<span class="sv5-l61-b" style="color:#67e8f9;border-color:#0891b2">${mLbl}</span><span class="sv5-l61-b">${esc(info.symbol)} ${esc(info.tf)}·${bars.length}v</span><span class="sv5-l61-b" style="color:#fde68a">${params.length} params·${grps.size} grp</span>`;
    }
    const chips = $('sv5-l61-ldr-chips');
    if (chips) chips.innerHTML = renderChips(params, 24);
    setStatus(`Escaneado: ${params.length} parámetro(s) en ${grps.size} grupo(s) · ${bars.length} velas reales.`, params.length ? 'ok' : 'err');
  }
  function syncControls() {
    const sess = getCore() && getCore().getActiveSession();
    const run = Boolean(sess && sess.running && !sess.stopped), pau = Boolean(sess && sess.paused);
    const bS = $('sv5-l61-start'), bP = $('sv5-l61-pause'), bX = $('sv5-l61-stop');
    if (bS) { bS.style.display = run ? 'none' : 'inline-flex'; bS.textContent = _autoStopGens > 0 ? '▶ Iniciar Auto' : '▶ Iniciar ∞'; }
    if (bP) { bP.style.display = run ? 'inline-flex' : 'none'; bP.textContent = pau ? '▶ Reanudar' : '⏸ Pausar'; }
    if (bX) bX.style.display = run ? 'inline-flex' : 'none';
  }

  function bindCoreEvents() {
    if (_boundCore || !getCore()) return;
    const core = getCore(); _boundCore = true;
    core.on('swarm_resized', (e) => { const s = core.getActiveSession(); rebuildGrid(e.agentCount, e.agents, s && s.leaderBest, Boolean(s && s.stopped)); setStatus(`Matrix ajustado en vivo a ${e.agentCount} ventanas.`, 'ok'); });
    core.on('generation_started', (e) => {
      const s = core.getActiveSession(), ldr = s && s.leaderBest;
      if (_cards.length !== e.agentCount) rebuildGrid(e.agentCount, e.agents, ldr, false);
      else for (let i = 0; i < e.agentCount; i++) updateCard(i, e.agents[i], ldr, false);
    });
    core.on('agent_running', (e) => { const s = core.getActiveSession(); if (s && s.agents[e.index]) updateCard(e.index, s.agents[e.index], s.leaderBest, false); });
    core.on('agent_done', (e) => {
      updateCard(e.index, e.agent, e.leaderBest, false);
      if (e.isNewLeader) focusWinnerCard(e.leaderBest, false);
      updateLeaderBox(e.leaderBest, e.baseline, e.generation, e.totalEvaluated, e.staleGens, e.autoStopStaleGens);
    });
    core.on('generation_complete', (e) => {
      if (e.autoStopStaleGens > 0 && e.leaderBest && e.leaderBest.metrics) {
        setStatus(`🎯 Auto-Convergencia · Gen ${e.generation} · Sin mejora: ${e.staleGens}/${e.autoStopStaleGens}g · Líder #A${e.leaderBest.agentId} (Rep ${e.leaderBest.metrics.repeatabilityPct}% · Score ${e.leaderBest.metrics.score})`, 'info');
      }
    });
    core.on('swarm_converged', (e) => {
      const w = e.leaderBest;
      updateLeaderBox(w, e.baseline, e.generation, e.totalEvaluated, e.staleGens, e.autoStopStaleGens);
      focusWinnerCard(w, true); syncControls();
      if (w && w.optimizedCode) applyCodeToEditor(w.optimizedCode, `🏆 Auto-Parada completada (Gen ${e.generation} · ${e.staleGens}/${e.autoStopStaleGens}g): #A${w.agentId} marcado en amarillo y aplicado automáticamente.`, 'win');
    });
    core.on('swarm_error', (e) => setStatus('⚠️ ' + e.message, 'err'));
    core.on('swarm_paused', (e) => setStatus(`⏸ Pausado en Gen ${e.generation} (${e.totalEvaluated} evaluadas).`, 'info'));
    core.on('swarm_stopped', (e) => {
      if (e.leaderBest) focusWinnerCard(e.leaderBest, true);
      setStatus(`⏹ Detenido · ${e.totalEvaluated} evals${e.leaderBest ? ` · Ganador #A${e.leaderBest.agentId} marcado en amarillo` : ''}.`, 'info');
      syncControls();
    });
  }

  function buildPanel() {
    const w = document.createElement('div'); w.id = PANEL_ID;
    w.innerHTML =
      `<div class="sv5-l61-top"><div class="sv5-l61-row"><span style="color:#67e8f9;font-weight:800">⚙️ CONFIGURAR INDICADOR</span><span id="sv5-l61-meta" class="sv5-l61-row"></span></div>` +
      `<div class="sv5-l61-row"><select id="sv5-l61-count" class="sv5-l61-sel"><option value="20" selected>20 Ventanas</option><option value="30">30 Ventanas</option><option value="40">40 Ventanas</option><option value="50">50 Ventanas</option><option value="80">80 Ventanas</option><option value="100">100 Ventanas</option></select>` +
      `<button type="button" class="sv5-l61-btn" id="sv5-l61-p10" title="Sumar +10 ventanas">+10</button>` +
      `<select id="sv5-l61-mode" class="sv5-l61-sel" title="Auto-parada inteligente cuando el Súper Agente converge"><option value="40" selected>🎯 Auto (40g)</option><option value="20">⚡ Rápido (20g)</option><option value="80">🎯 Profundo (80g)</option><option value="0">∞ Infinito</option></select>` +
      `<button type="button" class="sv5-l61-btn" id="sv5-l61-scan">🔄 Escanear</button>` +
      `<button type="button" class="sv5-l61-btn sv5-l61-go" id="sv5-l61-start">▶ Iniciar Auto</button>` +
      `<button type="button" class="sv5-l61-btn sv5-l61-warn" id="sv5-l61-pause" style="display:none">⏸ Pausar</button>` +
      `<button type="button" class="sv5-l61-btn sv5-l61-stop" id="sv5-l61-stop" style="display:none">⏹ Detener</button>` +
      `<button type="button" class="sv5-l61-btn" id="sv5-l61-close">↩ Operaciones</button></div></div>` +
      `<div class="sv5-l61-ldr"><div class="sv5-l61-row" style="justify-content:space-between"><div id="sv5-l61-ldr-stats" class="sv5-l61-row"></div>` +
      `<button type="button" class="sv5-l61-btn sv5-l61-apply" id="sv5-l61-apply-btn" disabled>✅ Aplicar Mejor Config</button></div><div id="sv5-l61-ldr-chips" class="sv5-l61-chips"></div></div>` +
      `<div id="sv5-l61-inspect" style="display:none;flex-direction:column;gap:4px;padding:5px 8px;background:#0f172a;border-bottom:1px solid #1e293b"></div>` +
      `<div class="sv5-l61-gw"><div id="sv5-l61-grid" class="sv5-l61-grid"></div></div>` +
      `<div class="sv5-l61-st"><span id="sv5-l61-msg">Listo · Pulsa ▶ Iniciar Auto para buscar, marcar en amarillo y entregar automáticamente la mejor config.</span><span style="color:#475569">L6-1 Matrix (${VERSION})</span></div>`;
    return w;
  }
  function wirePanel() {
    const core = getCore(), sel = $('sv5-l61-count'), mSel = $('sv5-l61-mode');
    const setCnt = (n) => {
      _agentCount = Math.max(4, Math.min(200, Math.round(n)));
      if (sel) {
        if (!Array.from(sel.options).some((o) => +o.value === _agentCount)) { const o = document.createElement('option'); o.value = String(_agentCount); o.textContent = `${_agentCount} Ventanas`; sel.appendChild(o); }
        sel.value = String(_agentCount);
      }
      const s = core && core.getActiveSession();
      if (s) s.setAgentCount(_agentCount); else rebuildGrid(_agentCount, null, null, false);
    };
    if (sel) sel.onchange = () => setCnt(+sel.value);
    if (mSel) mSel.onchange = () => {
      _autoStopGens = Math.max(0, Math.round(+mSel.value || 0));
      const s = core && core.getActiveSession();
      if (s && typeof s.setAutoStop === 'function') s.setAutoStop(_autoStopGens);
      syncControls();
    };
    if ($('sv5-l61-p10')) $('sv5-l61-p10').onclick = () => setCnt(_agentCount + 10);
    if ($('sv5-l61-scan')) $('sv5-l61-scan').onclick = scanCurrentEditor;
    if ($('sv5-l61-close')) $('sv5-l61-close').onclick = closePanel;
    if ($('sv5-l61-start')) $('sv5-l61-start').onclick = () => {
      const ta = $('stratscript-editor'); if (!core || !ta) return;
      scanCurrentEditor();
      const res = core.createSwarmSession({ code: ta.value || '', agentCount: _agentCount, autoStopStaleGens: _autoStopGens }).start();
      if (res.ok) {
        const mTxt = _autoStopGens > 0 ? `Auto-Convergencia (${_autoStopGens}g)` : 'Infinito ∞';
        setStatus(`🚀 Buscando [${mTxt}] (${_agentCount} agentes · ${res.paramsCount} params · ${res.barsCount} velas)...`, 'ok');
        syncControls();
      }
    };
    if ($('sv5-l61-pause')) $('sv5-l61-pause').onclick = () => { const s = core && core.getActiveSession(); if (!s) return; if (s.paused) s.resume(); else s.pause(); syncControls(); };
    if ($('sv5-l61-stop')) $('sv5-l61-stop').onclick = () => { const s = core && core.getActiveSession(); if (s) s.stop(); };
    if ($('sv5-l61-apply-btn')) $('sv5-l61-apply-btn').onclick = () => {
      const s = core && core.getActiveSession(), win = (s && s.leaderBest) || (core && core.getLastWinner());
      if (!win || !win.optimizedCode) return;
      focusWinnerCard(win, true);
      applyCodeToEditor(win.optimizedCode, `🏆 Config ganadora (#A${win.agentId || '?'} · Rep ${win.metrics ? win.metrics.repeatabilityPct : win.repeatabilityPct}%) marcada en amarillo y aplicada.`, 'win');
    };
  }

  function openPanel() {
    const right = $('ide-console-pane'), editor = $('ide-editor-pane');
    if (!right || !editor || _isOpen) return;
    _isOpen = true; injectStyles(); bindCoreEvents();
    _savedEditorStyle = { width: editor.style.width, flex: editor.style.flex };
    editor.style.width = '34%'; editor.style.flex = '0 0 34%';
    _hiddenOriginals = [];
    for (const ch of Array.from(right.children)) { if (ch.id === PANEL_ID) continue; _hiddenOriginals.push({ el: ch, display: ch.style.display }); ch.style.display = 'none'; }
    let panel = $(PANEL_ID);
    if (!panel) { panel = buildPanel(); right.appendChild(panel); wirePanel(); }
    else panel.style.display = 'flex';
    const btn = $(BTN_ID); if (btn) btn.classList.add('sv5-l61-active');
    const core = getCore(), s = core && core.getActiveSession();
    rebuildGrid(_agentCount, s && s.agents, s && s.leaderBest, Boolean(s && s.stopped));
    scanCurrentEditor();
    if (s && s.leaderBest) { updateLeaderBox(s.leaderBest, s.baseline, s.generation, s.totalEvaluated, s.staleGens, s.autoStopStaleGens); focusWinnerCard(s.leaderBest, false); }
    syncControls();
  }
  function closePanel() {
    if (!_isOpen) return;
    _isOpen = false;
    const editor = $('ide-editor-pane'), panel = $(PANEL_ID);
    if (panel) panel.style.display = 'none';
    for (const it of _hiddenOriginals) it.el.style.display = it.display;
    _hiddenOriginals = [];
    if (editor && _savedEditorStyle) { editor.style.width = _savedEditorStyle.width; editor.style.flex = _savedEditorStyle.flex; }
    const btn = $(BTN_ID); if (btn) btn.classList.remove('sv5-l61-active');
  }
  function togglePanel() { if (_isOpen) closePanel(); else openPanel(); }
  function initMount() { if (mountButton()) return; let t = 0; const iv = setInterval(() => { if (mountButton() || ++t > 40) clearInterval(iv); }, 350); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMount); else initMount(); }

  global.SV5M3IndConfigUI = { __loaded: true, version: VERSION, openPanel, closePanel, togglePanel, scanCurrentEditor, focusWinnerCard, mountButton, ensureFactoryBar, isOpen: () => _isOpen };
  console.log(`[SV5 L6-1D UI] Interfaz Matrix Configurar Indicador montada (${VERSION} · Marco Ganador + Auto-Parada).`);
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l61-ind-config-ui.js