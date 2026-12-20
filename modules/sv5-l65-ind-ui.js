/* ============================================================================
 * StratView-5 — Módulo L6-5D: UI Pro Convertir & Fusionar Indicadores
 * Archivo: modules/sv5-l65-ind-ui.js | vL6-5.2
 * Icono 5 en #sv5-l6-factory-bar + Detector M3 + Modal Conversor & Fusionador N
 * ============================================================================ */
(function (global) {
  'use strict';
  const VERSION = 'vL6-5.2', BTN_ID = 'sv5-l65-btn', MODAL_ID = 'sv5-l65-modal', STYLE_ID = 'sv5-l65-css', BANNER_ID = 'sv5-l65-ed-banner';

  const st = {
    tab: 'convert', showAICfg: false, busy: false, status: '',
    srcCode: '', outCode: '', outName: '', convRes: null, aiHint: '',
    selectedIds: [], weights: {}, mode: 'QUORUM', windowBars: 3, quorum: 2,
    weightThreshold: 60, cooldownBars: 2, showSubPlots: true, showSubShapes: false,
    fusionName: '', fusionRes: null, extraItems: [], dismissedBannerSig: ''
  };
  let _modal = null, _edWired = false;

  const esc = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const RT = () => global.SV5L65IndRuntime, TR = () => global.SV5L65IndTranspiler, FU = () => global.SV5L65IndFusion;

  function statusColor(msg) {
    if (!msg) return '#94a3b8';
    if (msg.startsWith('✅') || msg.startsWith('💾') || msg.startsWith('📈')) return '#4ade80';
    if (msg.startsWith('❌')) return '#fda4af';
    if (msg.startsWith('⚠️')) return '#fde047';
    if (msg.startsWith('🤖') || msg.startsWith('🔑')) return '#c4b5fd';
    return '#38bdf8';
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const el = document.createElement('style'); el.id = STYLE_ID;
    el.textContent =
      `#${BTN_ID}{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,#0f766e,#0e7490);border:1px solid #2dd4bf;color:#f0fdfa}` +
      `#${BTN_ID}:hover{filter:brightness(1.12)}#${BANNER_ID}{display:none;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:6px 12px;background:#0b2538;border-bottom:1px solid #38bdf8;color:#e0f2fe;font-size:11.5px}#${BANNER_ID}.show{display:flex}` +
      `#${MODAL_ID}{position:fixed;inset:0;z-index:99993;background:rgba(2,6,23,.82);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:14px;font-family:ui-sans-serif,system-ui,sans-serif;color:#e2e8f0}#${MODAL_ID}.open{display:flex}` +
      `.l65-box{width:min(1180px,96vw);max-height:92vh;display:flex;flex-direction:column;background:#0b1220;border:1px solid #24344d;border-radius:12px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.6)}` +
      `.l65-hd,.l65-tabs{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px;background:#0f172a;border-bottom:1px solid #1e293b;flex-wrap:wrap}.l65-tabs{justify-content:flex-start;background:#0c1424}` +
      `.l65-tab{padding:6px 12px;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #334155;background:#131d31;color:#cbd5e1}.l65-tab.act{background:#0e7490;border-color:#22d3ee;color:#fff}` +
      `.l65-bd{padding:12px 14px;overflow:auto;flex:1}.l65-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:860px){.l65-grid{grid-template-columns:1fr}}` +
      `.l65-card{background:#0f172a;border:1px solid #1e293b;border-radius:9px;padding:10px;display:flex;flex-direction:column;gap:8px}` +
      `.l65-ta{width:100%;min-height:255px;resize:vertical;background:#060b14;color:#e2e8f0;border:1px solid #26354d;border-radius:7px;padding:8px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;line-height:1.42;box-sizing:border-box}` +
      `.l65-btn{border-radius:6px;padding:5px 9px;font-size:11.5px;font-weight:700;cursor:pointer;border:1px solid #334155;background:#1e293b;color:#e2e8f0}` +
      `.l65-btn:disabled{opacity:.55;cursor:wait}.l65-btn.pri{background:#059669;border-color:#10b981;color:#fff}.l65-btn.ai{background:#6d28d9;border-color:#a78bfa;color:#fff}.l65-btn.sky{background:#0369a1;border-color:#38bdf8;color:#fff}.l65-btn.amb{background:#b45309;border-color:#f59e0b;color:#fff}` +
      `.l65-in{background:#060b14;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:12px}.l65-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.l65-sp{justify-content:space-between}` +
      `.l65-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid #1e293b;border-radius:7px;background:#0b1322;font-size:12px}.l65-item.sel{border-color:#22d3ee;background:#0c2233}` +
      `.l65-val{padding:7px 9px;border-radius:7px;border:1px solid;font-size:11.5px;line-height:1.45}.l65-val.ok{background:#063327;border-color:#10b981;color:#a7f3d0}.l65-val.vis{background:#1e293b;border-color:#38bdf8;color:#bae6fd}.l65-val.err{background:#3f1520;border-color:#f43f5e;color:#fecdd3}.l65-val.ai{background:#1e1338;border-color:#8b5cf6;color:#ddd6fe}`;
    document.head.appendChild(el);
  }

  function mountFactoryButton() {
    if (typeof document === 'undefined') return false;
    injectStyles();
    const bar = document.getElementById('sv5-l6-factory-bar'); if (!bar) return false;
    if (!document.getElementById(BTN_ID)) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.id = BTN_ID;
      btn.title = 'Convertir (Pine/MQL5/Python) & Fusionar N Indicadores sin límites';
      btn.innerHTML = '⚗️ Indicadores';
      btn.addEventListener('click', () => openModal());
      const newsBtn = document.getElementById('sv5-l64-btn');
      if (newsBtn && newsBtn.parentElement === bar) newsBtn.insertAdjacentElement('afterend', btn);
      else bar.appendChild(btn);
    }
    return true;
  }

  function checkEditorForExternalCode() {
    if (typeof document === 'undefined' || !TR()) return;
    const ed = document.getElementById('stratscript-editor'); if (!ed) return;
    let ban = document.getElementById(BANNER_ID);
    if (!ban) { ban = document.createElement('div'); ban.id = BANNER_ID; ed.parentElement?.insertBefore(ban, ed); }
    const val = ed.value || '', sig = val.slice(0, 120) + '|' + val.length, det = TR().detectLanguage(val);
    if (!det.needsConversion || val.length < 25 || sig === st.dismissedBannerSig) { ban.classList.remove('show'); return; }
    ban.classList.add('show');
    ban.innerHTML = `<span>⚗️ <b>Detectado ${esc(det.label)}</b> (${det.confidence}%) en Editor M3</span><div class="l65-row"><button type="button" class="l65-btn pri" data-edact="quick">⚡ Convertir Ahora</button><button type="button" class="l65-btn ai" data-edact="open">🤖 Conversor Pro / IA</button><button type="button" class="l65-btn" data-edact="dismiss">✕</button></div>`;
    ban.onclick = (ev) => {
      const a = ev.target?.dataset?.edact; if (!a) return;
      if (a === 'dismiss') { st.dismissedBannerSig = sig; ban.classList.remove('show'); }
      else if (a === 'open') { st.srcCode = val; st.tab = 'convert'; openModal(); }
      else if (a === 'quick') {
        const res = TR().convertLocal(val);
        if (res.ok && res.code) {
          RT()?.loadCodeToM3Editor(res.code, `⚗️ [L6-5] Convertido (${det.label}) | Plots:${res.validation?.plotsCount || 0} · ${res.validation?.buyCount || 0}▲/${res.validation?.sellCount || 0}▼`);
          ban.classList.remove('show');
        } else { st.srcCode = val; st.convRes = res; st.tab = 'convert'; openModal(); }
      }
    };
  }

  function wireEditorDetector() {
    if (typeof document === 'undefined' || _edWired) return;
    const ed = document.getElementById('stratscript-editor'); if (!ed) return;
    _edWired = true; let t = null;
    const sched = () => { clearTimeout(t); t = setTimeout(checkEditorForExternalCode, 220); };
    ed.addEventListener('input', sched); ed.addEventListener('paste', sched);
    checkEditorForExternalCode();
  }

  function getAllFusionCandidates() {
    const base = RT()?.listLibraryIndicators ? RT().listLibraryIndicators() : [], seen = new Set(base.map((x) => x.id));
    return [...base, ...st.extraItems.filter((x) => !seen.has(x.id))];
  }

  function renderValidationBadge(val, warnings, aiHint) {
    if (aiHint) return `<div class="l65-val ai">${aiHint}</div>`;
    if (!val && !(warnings && warnings.length)) return '';
    const ok = val ? val.ok : true, cls = !ok ? 'err' : (val?.health === 'READY_FULL' ? 'ok' : 'vis');
    const main = !val ? '' : (ok
      ? `✅ <b>0 errores</b> (${val.compileMs}ms · ${val.barsTested} velas) · Plots:${val.plotsCount} · Inputs:${val.inputsCount} · Señales: <b>${val.buyCount} BUY</b> / <b>${val.sellCount} SELL</b>`
      : `❌ <b>Error (${esc(val.stage)}):</b> ${esc(val.error)}`);
    const warns = (warnings || []).map((w) => `<div style="color:#fde68a;margin-top:3px">⚠️ ${esc(w)}</div>`).join('');
    return `<div class="l65-val ${cls}">${main}${warns}</div>`;
  }

  const pipeBtns = (sfx) => `<div class="l65-row">${sfx === 'conv' ? '<button type="button" class="l65-btn" data-act="val-out" title="Validar en Sandbox">✅ Validar</button>' : ''}<button type="button" class="l65-btn pri" data-act="save-${sfx}">💾 Guardar</button><button type="button" class="l65-btn sky" data-act="to-m3-${sfx}">📝 Editor M3</button><button type="button" class="l65-btn" data-act="mount-${sfx}">📈 Gráfico</button><button type="button" class="l65-btn amb" data-act="go-l61-${sfx}">⚙️ L6-1</button><button type="button" class="l65-btn ai" data-act="go-l62-${sfx}">🤖 L6-2</button></div>`;

  function renderConvertTab() {
    const det = TR()?.detectLanguage ? TR().detectLanguage(st.srcCode) : { label: 'Listo', confidence: 0 };
    const ai = TR()?.getAIConfig ? TR().getAIConfig() : { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '', endpoint: '' };
    const provs = TR()?.AI_PROVIDERS || { gemini: { label: 'Google Gemini (Gratis)' }, groq: { label: 'Groq Cloud (Rápido/Gratis)' }, openai: { label: 'OpenAI' }, deepseek: { label: 'DeepSeek' }, custom: { label: 'Custom / Ollama' } };
    const provOpts = Object.entries(provs).map(([k, v]) => `<option value="${k}" ${ai.provider === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
    const aiPanel = st.showAICfg ? `<div class="l65-card" style="background:#0c162b;border-color:#8b5cf6;margin-bottom:10px"><div class="l65-row l65-sp"><b style="color:#c4b5fd">⚙️ Ajustes Super-Agente IA (guardado solo en tu navegador)</b><span style="font-size:11px;color:#94a3b8">Gratis: Google Gemini (aistudio.google.com/apikey) · Groq (console.groq.com/keys)</span></div><div class="l65-row"><select class="l65-in" id="l65-ai-prov">${provOpts}</select><input class="l65-in" id="l65-ai-model" value="${esc(ai.model)}" placeholder="Modelo" style="flex:1;min-width:140px"><input class="l65-in" id="l65-ai-key" name="sv5_l65_apikey_nofill" type="text" autocomplete="off" spellcheck="false" data-lpignore="true" value="${esc(ai.apiKey)}" placeholder="Pega aquí tu API Key..." style="flex:1;min-width:160px;-webkit-text-security:disc">${ai.provider === 'custom' ? `<input class="l65-in" id="l65-ai-ep" value="${esc(ai.endpoint)}" placeholder="Endpoint URL" style="flex:1;min-width:170px">` : ''}<button type="button" class="l65-btn pri" data-act="save-ai">💾 Guardar</button></div></div>` : '';
    return `${aiPanel}<div class="l65-grid">
      <div class="l65-card">
        <div class="l65-row l65-sp"><b>1. Pega tu Indicador (Pine / MQL5 / Python / JS)</b><span style="font-size:11px;color:#38bdf8">${esc(det.label)}${det.confidence ? ` (${det.confidence}%)` : ''}</span></div>
        <textarea class="l65-ta" id="l65-src" placeholder="// Pega aquí cualquier indicador de TradingView Pine Script, MQL5, Python o JS...">${esc(st.srcCode)}</textarea>
        <div class="l65-row"><button type="button" class="l65-btn pri" data-act="conv-local" ${st.busy ? 'disabled' : ''}>⚡ Convertir Local (0ms)</button><button type="button" class="l65-btn ai" data-act="conv-ai" ${st.busy ? 'disabled' : ''}>${st.busy ? '⏳ IA Trabajando...' : '🤖 Super-Agente IA'}</button><button type="button" class="l65-btn" data-act="copy-prompt">📋 Prompt IA</button><button type="button" class="l65-btn" data-act="pull-m3">📥 Editor M3</button><button type="button" class="l65-btn" data-act="toggle-ai">⚙️ IA ${ai.apiKey ? '✓' : ''}</button></div>
      </div>
      <div class="l65-card">
        <div class="l65-row l65-sp"><b>2. Nativo StratView-5 (L6-1 & L6-2)</b><input class="l65-in" id="l65-out-name" value="${esc(st.outName)}" placeholder="Nombre indicador..." style="width:195px"></div>
        <textarea class="l65-ta" id="l65-out" placeholder="Código nativo validado 0-errores (o pega aquí el resultado de Prompt IA y pulsa ✅ Validar)...">${esc(st.outCode)}</textarea>
        ${renderValidationBadge(st.convRes?.validation, st.convRes?.warnings, st.aiHint)}${pipeBtns('conv')}
      </div>
    </div>`;
  }

  function renderFusionTab() {
    const items = getAllFusionCandidates(), modes = FU()?.MODES || [], selSet = new Set(st.selectedIds);
    const ordered = [...st.selectedIds.map((id) => items.find((x) => x.id === id)).filter(Boolean), ...items.filter((x) => !selSet.has(x.id))];
    const listHtml = ordered.length ? ordered.map((it) => {
      const idx = st.selectedIds.indexOf(it.id), isSel = idx >= 0, w = st.weights[it.id] || 1;
      const badge = it.isFusion ? '<span style="color:#a78bfa;font-size:10px;border:1px solid #7c3aed;border-radius:4px;padding:1px 4px">FUSIÓN</span>' : '<span style="color:#38bdf8;font-size:10px">IND</span>';
      return `<div class="l65-item ${isSel ? 'sel' : ''}"><label style="display:flex;align-items:center;gap:7px;cursor:pointer;flex:1"><input type="checkbox" data-fsel="${esc(it.id)}" ${isSel ? 'checked' : ''}><span>${isSel ? `<b style="color:#22d3ee">#${idx + 1}</b> ` : ''}${esc(it.name)} ${badge} <span style="color:#64748b">(${it.lines}L)</span></span></label><div class="l65-row">${isSel && st.mode === 'WEIGHTED' ? `<input type="number" min="1" max="100" value="${w}" data-fw="${esc(it.id)}" class="l65-in" style="width:50px" title="Peso">` : ''}${isSel && idx > 0 ? `<button type="button" class="l65-btn" data-fup="${esc(it.id)}">↑</button>` : ''}${it.source === 'l65' ? `<button type="button" class="l65-btn" data-fdel="${esc(it.id)}">🗑</button>` : ''}</div></div>`;
    }).join('') : '<div style="color:#94a3b8;font-size:12px;padding:10px">Convierte un indicador en Pestaña 1 o añade el del Editor M3.</div>';
    const subStats = st.fusionRes?.subStats ? `<div class="l65-row" style="font-size:11px">${st.fusionRes.subStats.map((s, i) => `<span style="padding:3px 7px;border-radius:5px;background:#0b1322;border:1px solid ${s.ok ? '#1e293b' : '#f43f5e'}"><b>#${i + 1} ${esc(s.name)}:</b> ${s.ok ? `${s.buyCount}▲/${s.sellCount}▼` : 'ERR'}</span>`).join('')}</div>` : '';
    return `<div class="l65-grid">
      <div class="l65-card">
        <div class="l65-row l65-sp"><b>1. Selecciona N Indicadores (${st.selectedIds.length} activos)</b><div class="l65-row"><button type="button" class="l65-btn sky" data-act="add-m3-cand">➕ Editor M3</button><button type="button" class="l65-btn" data-act="sel-all">Todos</button><button type="button" class="l65-btn" data-act="sel-none">Ninguno</button></div></div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:305px;overflow:auto">${listHtml}</div>
      </div>
      <div class="l65-card">
        <b>2. Configurar Fusión 0-Lookahead</b>
        <div class="l65-row"><select class="l65-in" id="l65-fmode" style="flex:1">${modes.map((m) => `<option value="${m.id}" ${st.mode === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select><input class="l65-in" id="l65-fname" value="${esc(st.fusionName)}" placeholder="Nombre fusión..." style="flex:1"></div>
        <div style="font-size:11px;color:#94a3b8">${esc((modes.find((m) => m.id === st.mode) || {}).desc || '')}</div>
        <div class="l65-row"><label style="font-size:11.5px">Ventana W <input type="number" class="l65-in" id="l65-fwin" min="0" max="30" value="${st.windowBars}" style="width:50px"></label>${st.mode === 'QUORUM' ? `<label style="font-size:11.5px">Quórum K <input type="number" class="l65-in" id="l65-fquo" min="1" max="50" value="${st.quorum}" style="width:50px"></label>` : ''}${st.mode === 'WEIGHTED' ? `<label style="font-size:11.5px">Umbral % <input type="number" class="l65-in" id="l65-fth" min="10" max="100" value="${st.weightThreshold}" style="width:54px"></label>` : ''}<label style="font-size:11.5px">Cooldown <input type="number" class="l65-in" id="l65-fcd" min="0" max="50" value="${st.cooldownBars}" style="width:50px"></label></div>
        <div class="l65-row" style="font-size:11.5px"><label><input type="checkbox" id="l65-fplots" ${st.showSubPlots ? 'checked' : ''}> Líneas sub-ind</label><label><input type="checkbox" id="l65-fshapes" ${st.showSubShapes ? 'checked' : ''}> Flechas individuales</label></div>
        <div class="l65-row"><button type="button" class="l65-btn pri" data-act="run-fusion">🧪 Fusionar & Validar en Sandbox</button></div>
        ${subStats}${renderValidationBadge(st.fusionRes?.validation, st.fusionRes && !st.fusionRes.ok && !st.fusionRes.validation ? [st.fusionRes.error] : [])}${st.fusionRes?.code ? pipeBtns('fus') : ''}
      </div>
    </div>`;
  }

  function renderModal() {
    if (!_modal) return;
    const msg = st.status || 'Pine v4–v6 / MQL5 / Python → Nativo StratView-5 · Fusión N sin límites · L6-1 & L6-2';
    _modal.innerHTML = `<div class="l65-box"><div class="l65-hd"><div><b style="font-size:14px">⚗️ Convertir & Fusionar Indicadores Pro <span style="color:#2dd4bf;font-size:11px">${VERSION}</span></b><div style="font-size:12px;font-weight:600;color:${statusColor(st.status)}">${esc(msg)}</div></div><button type="button" class="l65-btn" data-act="close">✕ Cerrar</button></div><div class="l65-tabs"><button type="button" class="l65-tab ${st.tab === 'convert' ? 'act' : ''}" data-tab="convert">⚡ 1. Conversor Universal + IA</button><button type="button" class="l65-tab ${st.tab === 'fusion' ? 'act' : ''}" data-tab="fusion">🧬 2. Fusionador Infinito (N Indicadores)</button></div><div class="l65-bd">${st.tab === 'convert' ? renderConvertTab() : renderFusionTab()}</div></div>`;
  }

  function sendToPipeline(code, name, next) {
    if (!code) { st.status = '⚠️ Primero genera o valida un indicador.'; renderModal(); return; }
    RT()?.loadCodeToM3Editor(code, `⚗️ [L6-5] Cargado en M3: ${name || 'Indicador L6-5'}`);
    if (next === 'chart') { const r = RT()?.mountOnChart('l65_' + Date.now(), name || 'Indicador L6-5', code); st.status = r?.ok ? `📈 Montado en Chart1: ${name}` : `⚠️ ${r?.error || 'Error montando.'}`; renderModal(); return; }
    closeModal();
    if (next === 'l61') global.SV5M3IndConfigUI?.open?.(); else if (next === 'l62') global.SV5M3BotCreatorUI?.open?.();
  }

  function wireModalEvents() {
    if (!_modal || _modal.__wired) return;
    _modal.__wired = true;
    _modal.addEventListener('click', async (ev) => {
      if (ev.target === _modal) { closeModal(); return; }
      const el = ev.target.closest('button'); if (!el) return;
      if (el.dataset.tab) { st.tab = el.dataset.tab; renderModal(); return; }
      if (el.dataset.fup) { const i = st.selectedIds.indexOf(el.dataset.fup); if (i > 0) { [st.selectedIds[i - 1], st.selectedIds[i]] = [st.selectedIds[i], st.selectedIds[i - 1]]; renderModal(); } return; }
      if (el.dataset.fdel) { RT()?.deleteCustomIndicator(el.dataset.fdel); st.selectedIds = st.selectedIds.filter((x) => x !== el.dataset.fdel); st.status = '🗑 Eliminado de biblioteca L6-5.'; renderModal(); return; }
      const act = el.dataset.act; if (!act) return;
      if (act === 'close') return closeModal();
      if (act === 'toggle-ai') { st.showAICfg = !st.showAICfg; return renderModal(); }
      if (act === 'save-ai') {
        TR()?.setAIConfig({ provider: _modal.querySelector('#l65-ai-prov')?.value, model: _modal.querySelector('#l65-ai-model')?.value, apiKey: _modal.querySelector('#l65-ai-key')?.value, endpoint: _modal.querySelector('#l65-ai-ep')?.value || '' });
        st.aiHint = ''; st.status = '✅ Ajustes IA guardados localmente. Ya puedes pulsar 🤖 Super-Agente IA.'; st.showAICfg = false; return renderModal();
      }
      if (act === 'pull-m3') { st.srcCode = document.getElementById('stratscript-editor')?.value || ''; st.aiHint = ''; st.status = '📥 Código traído desde Editor M3.'; return renderModal(); }
      if (act === 'copy-prompt') {
        try { await navigator.clipboard.writeText(TR()?.buildAIPromptForClipboard(st.srcCode) || ''); st.status = '✅ Prompt Maestro copiado. Pégalo en tu IA y trae el JS al cuadro derecho → pulsa ✅ Validar.'; }
        catch (_) { st.status = '⚠️ No se pudo copiar al portapapeles.'; }
        return renderModal();
      }
      if (act === 'val-out') {
        st.aiHint = '';
        if (!st.outCode.trim()) { st.status = '⚠️ El cuadro derecho está vacío.'; return renderModal(); }
        const val = RT()?.validateIndicator ? RT().validateIndicator(st.outCode, { name: st.outName || 'Indicador L6-5' }) : null;
        st.convRes = { ok: !!val?.ok, code: st.outCode, validation: val, warnings: [] };
        if (val?.title && !st.outName) st.outName = val.title;
        st.status = val?.ok ? `✅ Código validado en Sandbox (${val.plotsCount} plots · ${val.buyCount}▲/${val.sellCount}▼).` : `❌ Error (${val?.stage || 'sandbox'}): ${val?.error || 'Revisa código.'}`;
        return renderModal();
      }
      if (act === 'conv-local') {
        st.aiHint = '';
        const res = TR()?.convertLocal(st.srcCode, { name: st.outName }); st.convRes = res;
        if (res?.code) { st.outCode = res.code; if (!st.outName) st.outName = res.title || 'Indicador L6-5'; }
        st.status = res?.ok ? `✅ Convertido en 0 ms (${res.detected?.label}) y validado en Sandbox.` : `❌ ${res?.error || res?.validation?.error || 'Revisa Sandbox.'}`;
        return renderModal();
      }
      if (act === 'conv-ai') {
        if (!st.srcCode.trim()) { st.status = '⚠️ Pega primero el indicador en el cuadro izquierdo.'; return renderModal(); }
        const cfg = TR()?.getAIConfig ? TR().getAIConfig() : { provider: 'gemini', apiKey: '' };
        if (!String(cfg.apiKey || '').trim() && cfg.provider !== 'custom') {
          st.showAICfg = true;
          st.status = '🔑 Falta tu API Key para Super-Agente IA (panel abierto arriba) o usa 📋 Prompt IA gratis.';
          st.aiHint = '<b>🤖 Super-Agente IA necesita 1 paso (solo la primera vez):</b><br>• <b>Opción 1 (1-clic automático):</b> Pega tu API Key gratuita de <b>Google Gemini</b> o <b>Groq</b> en el panel morado de arriba y pulsa <b>💾 Guardar</b>.<br>• <b>Opción 2 (100% gratis sin API Key):</b> Pulsa <b>📋 Prompt IA</b>, pégalo en tu chat IA, pega el JS devuelto aquí arriba y pulsa <b>✅ Validar</b>.';
          renderModal();
          setTimeout(() => _modal.querySelector('#l65-ai-key')?.focus(), 40);
          return;
        }
        st.busy = true; st.aiHint = ''; st.status = `🤖 Super-Agente IA (${cfg.provider}) trabajando...`; renderModal();
        try {
          const res = await TR()?.convertWithAI(st.srcCode, { name: st.outName, onProgress: (m) => { st.status = m; renderModal(); } });
          st.convRes = res; if (res?.code) { st.outCode = res.code; if (!st.outName) st.outName = res.title || 'Indicador IA L6-5'; }
          st.status = res?.ok ? `✅ Super-Agente IA completó en ${res.attempts} intento(s) con 0 errores.` : `⚠️ ${res?.error || 'Falló validación.'}`;
        } catch (e) {
          if (e?.code === 'NO_API_KEY') st.showAICfg = true;
          st.convRes = { ok: false, validation: { ok: false, stage: 'Super-Agente IA', error: e?.message || String(e) }, warnings: [] };
          st.status = `❌ ${e?.message || e}`;
        } finally { st.busy = false; renderModal(); }
        return;
      }
      if (act === 'save-conv' || act === 'save-fus') {
        const isF = act === 'save-fus', code = String((isF ? st.fusionRes?.code : st.outCode) || '').trim();
        const name = String((isF ? (st.fusionName || st.fusionRes?.name || 'Fusión L6-5') : (st.outName || 'Indicador L6-5'))).trim().slice(0, 80) || 'Indicador L6-5';
        if (!code) { st.status = '⚠️ Código vacío.'; return renderModal(); }
        let savedToFolder = false;
        const sf = global.SV5ScriptFolders;
        if (sf && typeof sf.saveItem === 'function') {
          try {
            const cur = (typeof sf.getItems === 'function' ? sf.getItems('indicators') : []) || [];
            const ex = cur.find((x) => x && x.name === name);
            const now = Date.now(), rec = { id: ex?.id || ('l65_ind_' + now + '_' + Math.random().toString(36).slice(2, 6)), name, code, folder: 'indicators', lines: code.split('\n').length, size: code.length, createdAt: ex?.createdAt || now, updatedAt: now };
            await sf.saveItem('indicators', rec);
            if (typeof sf.refreshAll === 'function') await sf.refreshAll();
            savedToFolder = true;
          } catch (_) {}
        }
        const sv = savedToFolder ? { ok: true, name, savedToFolder: true } : await RT()?.saveIndicatorToLibrary(name, code);
        st.status = sv?.ok ? `💾 Guardado "${sv.name}" (${sv.savedToFolder ? 'Carpeta Indicadores' : 'Biblioteca L6-5'}).` : `❌ ${sv?.error || 'Error.'}`; return renderModal();
      }
      const mPipe = act.match(/^(to-m3|mount|go-l61|go-l62)-(conv|fus)$/);
      if (mPipe) {
        const isF = mPipe[2] === 'fus', map = { 'to-m3': 'm3', mount: 'chart', 'go-l61': 'l61', 'go-l62': 'l62' };
        return sendToPipeline(isF ? st.fusionRes?.code : st.outCode, isF ? (st.fusionName || st.fusionRes?.name) : st.outName, map[mPipe[1]]);
      }
      if (act === 'add-m3-cand') {
        const c = document.getElementById('stratscript-editor')?.value?.trim() || ''; if (!c) { st.status = '⚠️ Editor M3 vacío.'; return renderModal(); }
        const id = 'm3_live_' + Date.now();
        st.extraItems.push({ id, name: 'Editor M3 Actual', code: c, source: 'm3', lines: c.split('\n').length, isFusion: /\[SV5-L65-FUSION\]/.test(c) });
        st.selectedIds.push(id); st.status = '➕ Editor M3 añadido a la lista de fusión.'; return renderModal();
      }
      if (act === 'sel-all') { st.selectedIds = getAllFusionCandidates().map((x) => x.id); return renderModal(); }
      if (act === 'sel-none') { st.selectedIds = []; return renderModal(); }
      if (act === 'run-fusion') {
        const all = getAllFusionCandidates(), picked = st.selectedIds.map((id) => all.find((x) => x.id === id)).filter(Boolean).map((it) => ({ ...it, weight: st.weights[it.id] || 1 }));
        st.fusionRes = FU()?.previewFusion(picked, { name: st.fusionName, mode: st.mode, windowBars: st.windowBars, quorum: st.quorum, weightThreshold: st.weightThreshold, cooldownBars: st.cooldownBars, showSubPlots: st.showSubPlots, showSubShapes: st.showSubShapes });
        st.status = st.fusionRes?.ok ? `✅ Fusión de ${picked.length} indicadores lista (${st.fusionRes.validation?.buyCount || 0}▲ / ${st.fusionRes.validation?.sellCount || 0}▼).` : `❌ ${st.fusionRes?.error || st.fusionRes?.validation?.error || 'Error en fusión.'}`;
        renderModal();
      }
    });
    _modal.addEventListener('input', (ev) => {
      const t = ev.target;
      if (t.id === 'l65-src') st.srcCode = t.value; else if (t.id === 'l65-out') st.outCode = t.value;
      else if (t.id === 'l65-out-name') st.outName = t.value; else if (t.id === 'l65-fname') st.fusionName = t.value;
      else if (t.id === 'l65-fwin') st.windowBars = Number(t.value) || 0; else if (t.id === 'l65-fquo') st.quorum = Math.max(1, Number(t.value) || 1);
      else if (t.id === 'l65-fth') st.weightThreshold = Number(t.value) || 60; else if (t.id === 'l65-fcd') st.cooldownBars = Number(t.value) || 0;
      else if (t.dataset?.fw) st.weights[t.dataset.fw] = Math.max(1, Number(t.value) || 1);
    });
    _modal.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.id === 'l65-fmode') { st.mode = t.value; renderModal(); }
      else if (t.id === 'l65-fplots') st.showSubPlots = t.checked; else if (t.id === 'l65-fshapes') st.showSubShapes = t.checked;
      else if (t.id === 'l65-ai-prov') {
        const p = TR()?.AI_PROVIDERS?.[t.value] || {};
        TR()?.setAIConfig({ provider: t.value, model: p.model || '', endpoint: p.endpoint || '' });
        renderModal();
      } else if (t.dataset?.fsel) {
        const id = t.dataset.fsel;
        st.selectedIds = t.checked ? (st.selectedIds.includes(id) ? st.selectedIds : [...st.selectedIds, id]) : st.selectedIds.filter((x) => x !== id);
        renderModal();
      }
    });
  }

  function openModal(tabOpt) {
    if (typeof document === 'undefined') return;
    injectStyles(); if (tabOpt) st.tab = tabOpt;
    if (!_modal || !_modal.isConnected) { _modal = document.createElement('div'); _modal.id = MODAL_ID; document.body.appendChild(_modal); wireModalEvents(); }
    if (!st.srcCode) { const edVal = document.getElementById('stratscript-editor')?.value || ''; if (edVal && TR()?.detectLanguage(edVal)?.needsConversion) st.srcCode = edVal; }
    _modal.classList.add('open'); renderModal();
  }
  const closeModal = () => { if (_modal) _modal.classList.remove('open'); };

  function init() {
    mountFactoryButton(); wireEditorDetector();
    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined' && !document.__sv5L65Obs) {
      document.__sv5L65Obs = true;
      const obs = new MutationObserver(() => { if (!document.getElementById(BTN_ID)) mountFactoryButton(); if (!_edWired) wireEditorDetector(); });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
    setTimeout(() => { mountFactoryButton(); wireEditorDetector(); }, 900);
  }

  const API = { VERSION, open: openModal, close: closeModal, init, refresh: renderModal };
  global.SV5L65IndUI = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-ui.js