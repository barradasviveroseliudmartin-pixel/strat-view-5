/* ============================================================================
 * STRATVIEW-5 — MÓDULO L6-5.4: INTERFAZ PRO CONVERSOR 1:1 & FUSIONADOR INFINITO
 * Archivo: modules/sv5-l65-ind-ui.js
 * Versión: vL6-5.3 (Botón fijo a la derecha de Noticias + 1:1 sin reemplazos falsos)
 * ============================================================================ */
(function (global) {
  'use strict';

  const VERSION = 'vL6-5.3';
  const BTN_ID = 'sv5-l65-btn', MODAL_ID = 'sv5-l65-modal', BANNER_ID = 'sv5-l65-detect-banner';
  const R = () => global.SV5L65IndRuntime, T = () => global.SV5L65IndTranspiler, F = () => global.SV5L65IndFusion;
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);

  let state = { tab: 'convert', lastOutCode: '', lastOutName: '', lastVal: null, selectedIds: new Set(), weights: {}, aiPanelOpen: false };

  function injectStyles() {
    if ($('sv5-l65-styles')) return;
    const st = document.createElement('style');
    st.id = 'sv5-l65-styles';
    st.textContent = [
      `#${BTN_ID}{order:99!important;background:linear-gradient(135deg,#0ea5e9,#10b981);color:#fff;border:1px solid rgba(56,189,248,.55);border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 10px rgba(14,165,233,.25);transition:transform .12s,filter .12s}#${BTN_ID}:hover{filter:brightness(1.1);transform:translateY(-1px)}`,
      `#${BANNER_ID}{display:none;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin:6px 0;border-radius:8px;background:rgba(14,165,233,.14);border:1px solid rgba(56,189,248,.45);color:#e2e8f0;font-size:12px}`,
      `#${MODAL_ID}{position:fixed;inset:0;z-index:99980;background:rgba(2,6,23,.82);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:14px;font-family:system-ui,-apple-system,sans-serif;color:#e2e8f0}#${MODAL_ID}.open{display:flex}`,
      `.l65-card{width:min(1260px,96vw);max-height:92vh;background:#0b1220;border:1px solid #1e293b;border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.65)}`,
      `.l65-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#0f172a;border-bottom:1px solid #1e293b;gap:12px}.l65-body{padding:14px 16px;overflow:auto;display:flex;flex-direction:column;gap:12px}`,
      `.l65-tabs{display:flex;gap:8px;flex-wrap:wrap}.l65-tab{background:#111c33;color:#94a3b8;border:1px solid #1e293b;border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer}.l65-tab.active{background:linear-gradient(135deg,#0284c7,#0d9488);color:#fff;border-color:#38bdf8}`,
      `.l65-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:920px){.l65-grid{grid-template-columns:1fr}}.l65-box{background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:9px}`,
      `.l65-ta{width:100%;height:285px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:10px;font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical;box-sizing:border-box}`,
      `.l65-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.l65-in{background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:7px;padding:6px 9px;font-size:12px}`,
      `.l65-btn{background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:7px;padding:7px 11px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px}.l65-btn:hover{filter:brightness(1.12)}.l65-btn:disabled{opacity:.55;cursor:wait}`,
      `.l65-btn.green{background:#059669;border-color:#10b981;color:#fff}.l65-btn.purple{background:#7c3aed;border-color:#a855f7;color:#fff}.l65-btn.blue{background:#0284c7;border-color:#38bdf8;color:#fff}.l65-btn.orange{background:#d97706;border-color:#f59e0b;color:#fff}`,
      `.l65-val{padding:9px 11px;border-radius:8px;font-size:12px;line-height:1.45;background:#020617;border:1px solid #334155}.l65-val.ok{background:rgba(16,185,129,.12);border-color:rgba(16,185,129,.5);color:#a7f3d0}.l65-val.warn{background:rgba(245,158,11,.13);border-color:rgba(245,158,11,.55);color:#fde68a}.l65-val.err{background:rgba(239,68,68,.13);border-color:rgba(239,68,68,.55);color:#fecaca}`,
      `.l65-ai-panel{display:none;padding:10px 12px;border-radius:10px;background:rgba(124,58,237,.12);border:1px solid rgba(168,85,247,.5);flex-direction:column;gap:8px}.l65-ai-panel.open{display:flex}`,
      `.l65-list{max-height:260px;overflow:auto;display:flex;flex-direction:column;gap:6px}.l65-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:8px;background:#020617;border:1px solid #1e293b;font-size:12px}`
    ].join('\n');
    document.head.appendChild(st);
  }

  function keepButtonRight(bar, btn) {
    if (!bar || !btn) return;
    btn.style.order = '99';
    if (btn.parentNode === bar && btn.nextElementSibling) bar.appendChild(btn);
  }

  function ensureButton() {
    if (typeof document === 'undefined') return null;
    injectStyles();
    const bar = $('sv5-l6-factory-bar'); if (!bar) return null;
    let btn = $(BTN_ID);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = BTN_ID; btn.type = 'button';
      btn.title = 'L6-5: Convertir indicadores TradingView/MQL5/Python 1:1 y Fusionar N Indicadores';
      btn.innerHTML = '⚗️ Indicadores';
      btn.addEventListener('click', () => openModal('convert'));
      bar.appendChild(btn);
    }
    keepButtonRight(bar, btn);
    if (!bar.dataset.l65OrderObs && typeof MutationObserver !== 'undefined') {
      bar.dataset.l65OrderObs = '1';
      new MutationObserver(() => { const b = $(BTN_ID); if (b && b.nextElementSibling) keepButtonRight(bar, b); }).observe(bar, { childList: true });
    }
    return btn;
  }

  function hookM3EditorDetector() {
    const ed = $('stratscript-editor');
    if (!ed || ed.dataset.l65Hooked) return;
    ed.dataset.l65Hooked = '1';
    let ban = $(BANNER_ID);
    if (!ban && ed.parentElement) {
      ban = document.createElement('div'); ban.id = BANNER_ID;
      ban.innerHTML = `<span id="l65-ban-txt"></span><button type="button" class="l65-btn blue" id="l65-ban-go">⚗️ Abrir en Conversor 1:1</button>`;
      ed.parentElement.insertBefore(ban, ed);
      ban.querySelector('#l65-ban-go').addEventListener('click', () => { openModal('convert', ed.value); ban.style.display = 'none'; });
    }
    let timer = null;
    const check = () => {
      const det = T()?.detectLanguage?.(ed.value || '');
      if (ban && det && (det.lang === 'pine' || det.lang === 'mql' || det.lang === 'python') && det.confidence >= 90) {
        ban.querySelector('#l65-ban-txt').textContent = `🔎 Detectado ${det.label} en el Editor M3. Conviértelo 1:1 a StratView-5 en L6-5.`;
        ban.style.display = 'flex';
      } else if (ban) ban.style.display = 'none';
    };
    ed.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 260); });
  }

  function setStatus(msg, color) { const el = $('l65-status'); if (el) { el.textContent = msg; el.style.color = color || '#38bdf8'; } }

  function formatValidationSummary(v) {
    if (!v) return '';
    const p = [];
    if (v.plotCount) p.push(`Plots:${v.plotCount}`);
    if (v.lineCount) p.push(`Líneas:${v.lineCount}`);
    if (v.labelCount) p.push(`Etiquetas:${v.labelCount}`);
    if (v.boxCount) p.push(`Cajas:${v.boxCount}`);
    if (v.fillCount) p.push(`Rellenos:${v.fillCount}`);
    if (v.tableCount) p.push(`Tablas:${v.tableCount}`);
    if (v.hlineCount) p.push(`HLines:${v.hlineCount}`);
    p.push(`Inputs:${v.inputCount || 0}`);
    if (v.buyCount || v.sellCount) p.push(`Señales: ${v.buyCount} BUY / ${v.sellCount} SELL`);
    return p.join(' · ');
  }

  function renderValBox(v, extraHtml) {
    const box = $('l65-val-box'); if (!box) return;
    if (!v) { box.className = 'l65-val'; box.innerHTML = extraHtml || 'Pega un indicador a la izquierda y convierte 1:1 (o pega JS nativo arriba y pulsa ✅ Validar).'; return; }
    if (!v.ok) { box.className = 'l65-val err'; box.innerHTML = `❌ <b>Error (${esc(v.stage)}):</b> ${esc(v.error)}${extraHtml ? '<div style="margin-top:6px">' + extraHtml + '</div>' : ''}`; return; }
    box.className = `l65-val ${v.health === 'OK' ? 'ok' : 'warn'}`;
    box.innerHTML = `<b>${v.health === 'OK' ? '✅ 0 errores' : '⚠️ 0 errores pero 0 dibujos'}</b> (${Number(v.compileMs || 0).toFixed(1)}ms · ${v.barCount} velas) · ${esc(formatValidationSummary(v))}${extraHtml ? '<div style="margin-top:6px">' + extraHtml + '</div>' : ''}`;
  }

  function syncAiInputs() {
    const cfg = T()?.getAIConfig?.() || { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: '', customUrl: '' };
    if ($('l65-ai-prov')) $('l65-ai-prov').value = cfg.provider;
    if ($('l65-ai-model')) $('l65-ai-model').value = cfg.model;
    if ($('l65-ai-key')) $('l65-ai-key').value = cfg.apiKey || '';
    if ($('l65-ai-url')) { $('l65-ai-url').value = cfg.customUrl || ''; $('l65-ai-url').style.display = cfg.provider === 'custom' ? 'inline-block' : 'none'; }
  }

  function toggleAiPanel(forceOpen) {
    state.aiPanelOpen = typeof forceOpen === 'boolean' ? forceOpen : !state.aiPanelOpen;
    $('l65-ai-panel')?.classList.toggle('open', state.aiPanelOpen);
    if (state.aiPanelOpen) { syncAiInputs(); const k = $('l65-ai-key'); if (k && !k.value) setTimeout(() => { k.removeAttribute('readonly'); k.focus(); }, 60); }
  }

  function applyOutputCode(code, titleHint, valObj, extraHtml) {
    const clean = T()?.stripCodeFences ? T().stripCodeFences(code) : String(code || '').trim();
    const outTa = $('l65-out'), titleIn = $('l65-title');
    if (outTa) outTa.value = clean;
    const detectedTitle = titleHint || T()?.extractTitle?.(clean) || 'Indicador L6-5';
    if (titleIn && (!titleIn.value.trim() || titleIn.value === 'Indicador Importado TV' || titleHint)) titleIn.value = detectedTitle;
    state.lastOutCode = clean; state.lastOutName = titleIn?.value?.trim() || detectedTitle;
    state.lastVal = valObj || (clean && R()?.validateIndicator ? R().validateIndicator(clean, { name: state.lastOutName }) : null);
    renderValBox(state.lastVal, extraHtml);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok;
    }
  }

  function runLocalConvert() {
    const res = T()?.transpileLocal?.($('l65-src')?.value || '');
    if (!res) return;
    if (res.needsAI) {
      const feats = (res.detectedFeatures || []).slice(0, 6).map((x) => `<span style="background:rgba(168,85,247,.25);padding:1px 6px;border-radius:4px;margin-right:4px;display:inline-block">${esc(x)}</span>`).join('');
      const box = $('l65-val-box');
      if (box) {
        box.className = 'l65-val warn';
        box.innerHTML = `<b>🛡️ Protección 1:1 activada — No se inventó otro indicador</b><br>Pine avanzado detectado: <div style="margin:5px 0">${feats}</div>Para convertirlo <b>EXACTAMENTE igual a TradingView</b> (etiquetas, líneas, Auto Fib, tabla):<br>• <b>Opción 1 (1-clic):</b> Pulsa <b>🤖 Super-Agente IA</b> (clave gratis Gemini/Groq + auto-reparación).<br>• <b>Opción 2 (100% gratis sin API Key):</b> Pulsa <b>📋 Prompt IA</b> → pégalo en tu chat IA (o aquí conmigo) → pega el JS a la derecha → <b>✅ Validar</b>.`;
      }
      if ($('l65-title') && res.title) $('l65-title').value = res.title;
      setStatus('🛡️ Pine avanzado detectado: usa 🤖 Super-Agente IA o 📋 Prompt IA para fidelidad 1:1.', '#fbbf24');
      return;
    }
    if (!res.ok) { renderValBox({ ok: false, stage: 'local', error: res.error }); setStatus('❌ ' + res.error, '#f87171'); return; }
    applyOutputCode(res.code, res.title, res.validation);
    setStatus(`✅ Convertido fielmente en 0ms (${res.lang?.label || 'Pine'}) y validado en Sandbox.`, '#34d399');
  }

  async function runAIConvert() {
    const src = $('l65-src')?.value || '';
    if (!src.trim()) { setStatus('⚠️ Pega tu indicador a la izquierda primero.', '#fbbf24'); return; }
    const cfg = T()?.getAIConfig?.();
    if (!cfg || (!cfg.apiKey && cfg.provider !== 'custom')) {
      toggleAiPanel(true);
      setStatus('🔑 Falta tu API Key para Super-Agente IA (panel abierto arriba) o usa 📋 Prompt IA gratis.', '#fbbf24');
      const box = $('l65-val-box');
      if (box) { box.className = 'l65-val warn'; box.innerHTML = `<b>🤖 Super-Agente IA (solo la 1ª vez):</b><br>• <b>1-clic automático:</b> Saca tu clave gratis en <b>aistudio.google.com/apikey</b> (Gemini) o <b>console.groq.com/keys</b> (Groq), pégala arriba y pulsa 💾 Guardar.<br>• <b>Gratis sin API Key:</b> Pulsa <b>📋 Prompt IA</b>, pégalo en tu chat IA, trae el JS aquí y pulsa <b>✅ Validar</b>.`; }
      return;
    }
    const btn = $('l65-btn-ai'); if (btn) btn.disabled = true;
    try {
      const res = await T().convertWithAI(src, cfg, (msg) => setStatus(msg, '#c084fc'));
      if (!res.ok && !res.code) { setStatus('❌ ' + (res.error || 'Error IA'), '#f87171'); renderValBox({ ok: false, stage: 'ai', error: res.error }); return; }
      applyOutputCode(res.code, res.title, res.validation, res.repairs > 0 ? `🔧 Auto-reparado en ${res.repairs} ronda(s) Sandbox.` : '');
      setStatus(res.ok ? `✅ Conversión 1:1 lista por Super-Agente IA (${cfg.model}).` : `⚠️ Generado con aviso: ${res.error}`, res.ok ? '#34d399' : '#fbbf24');
    } finally { if (btn) btn.disabled = false; }
  }

  async function runCopyPrompt() {
    const src = $('l65-src')?.value || '';
    if (!src.trim()) { setStatus('⚠️ Pega tu indicador en el panel izquierdo primero.', '#fbbf24'); return; }
    const ok = await copyText(T().buildMasterPrompt(src, T()?.detectLanguage?.(src)?.label));
    setStatus(ok ? '📋 Prompt 1:1 copiado (con API exacta de StratView-5). Pégalo en tu chat IA y trae el JS a la derecha → ✅ Validar.' : '⚠️ No se pudo copiar.', ok ? '#38bdf8' : '#fbbf24');
  }

  function runValidateRight() {
    const raw = $('l65-out')?.value || '';
    if (!raw.trim()) { setStatus('⚠️ No hay código JS en el panel derecho para validar.', '#fbbf24'); return; }
    applyOutputCode(raw, null, null);
    setStatus(state.lastVal?.ok ? `✅ Validado en Sandbox: ${formatValidationSummary(state.lastVal)}` : `❌ ${state.lastVal?.error || 'Error'}`, state.lastVal?.ok ? '#34d399' : '#f87171');
  }

  async function runSaveOutput(codeArg, nameArg) {
    const code = String(codeArg ?? $('l65-out')?.value ?? '').trim();
    const name = String(nameArg ?? $('l65-title')?.value ?? '').trim() || T()?.extractTitle?.(code) || 'Indicador L6-5';
    if (!code) { setStatus('⚠️ No hay código convertido para guardar.', '#fbbf24'); return null; }
    const res = await R().saveIndicatorToLibrary(name, code);
    if (!res.ok) { setStatus('❌ ' + res.error, '#f87171'); return null; }
    renderFusionList();
    setStatus(res.savedToFolder ? `✅ ${res.updated ? 'Actualizado' : 'Guardado'} en 📁 Carpeta de Indicadores: "${res.name}" (${res.lines} líneas).` : `⚠️ Guardado en caché local L6-5 (${res.folderError || 'Carpeta no lista'}).`, res.savedToFolder ? '#34d399' : '#fbbf24');
    return res;
  }

  function renderFusionList() {
    const box = $('l65-fus-list'); if (!box) return;
    const items = R()?.listLibraryIndicators?.() || [];
    if (!items.length) { box.innerHTML = '<div style="color:#94a3b8;font-size:12px">No hay indicadores guardados todavía. Guarda uno en la pestaña 1.</div>'; return; }
    box.innerHTML = items.map((it) => `<label class="l65-item"><span style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="l65-fus-chk" data-id="${esc(it.id)}" ${state.selectedIds.has(it.id) ? 'checked' : ''}><b>${esc(it.name)}</b><span style="color:#64748b">${it.source === 'folder' ? '📁 Carpeta' : '💾 L6-5'} · ${it.lines}L</span></span><span style="display:flex;align-items:center;gap:5px"><span style="color:#94a3b8">Peso</span><input type="number" class="l65-in l65-fus-w" data-id="${esc(it.id)}" value="${state.weights[it.id] || 1}" min="0.1" max="10" step="0.1" style="width:58px"></span></label>`).join('');
    box.querySelectorAll('.l65-fus-chk').forEach((el) => el.addEventListener('change', () => { if (el.checked) state.selectedIds.add(el.dataset.id); else state.selectedIds.delete(el.dataset.id); }));
    box.querySelectorAll('.l65-fus-w').forEach((el) => el.addEventListener('input', () => { state.weights[el.dataset.id] = Math.max(0.1, Number(el.value) || 1); }));
  }

  function runFuse() {
    const items = (R()?.listLibraryIndicators?.() || []).filter((it) => state.selectedIds.has(it.id));
    if (items.length < 2) { setStatus('⚠️ Selecciona al menos 2 indicadores para fusionar.', '#fbbf24'); return; }
    const mode = $('l65-fus-mode')?.value || 'QUORUM', minAgree = Number($('l65-fus-q')?.value || 2);
    const name = $('l65-fus-name')?.value?.trim() || `Fusión ${items.length}-en-1 (${mode})`;
    const res = F()?.fuseIndicators?.(items.map((it) => ({ id: it.id, name: it.name, code: it.code, weight: state.weights[it.id] || 1 })), { mode, minAgree, name });
    if (!res || !res.ok) { setStatus('❌ ' + (res?.error || 'Error al fusionar'), '#f87171'); return; }
    if ($('l65-fus-out')) $('l65-fus-out').value = res.code;
    const val = R().validateIndicator(res.code, { name }), fb = $('l65-fus-val');
    if (fb) { fb.className = `l65-val ${val.ok ? 'ok' : 'err'}`; fb.textContent = val.ok ? `✅ Fusión válida (${val.compileMs.toFixed(1)}ms) · ${formatValidationSummary(val)}` : `❌ ${val.error}`; }
    setStatus(`🧬 Fusión ${items.length}-en-1 generada y validada en Sandbox.`, '#34d399');
  }

  function sendToL6(which, codeArg, nameArg) {
    const code = String(codeArg ?? $('l65-out')?.value ?? '').trim(), name = String(nameArg ?? $('l65-title')?.value ?? '').trim() || 'Indicador L6-5';
    if (!code) { setStatus('⚠️ No hay código convertido.', '#fbbf24'); return; }
    R().loadCodeToM3Editor(code, `[L6-5] Cargado "${name}" en Editor M3`);
    closeModal();
    setTimeout(() => { if (which === 'l61') $('sv5-l61-ind-config-btn')?.click(); if (which === 'l62') $('sv5-l62-btn')?.click(); }, 120);
  }

  function buildModal() {
    let m = $(MODAL_ID); if (m) return m;
    injectStyles();
    m = document.createElement('div'); m.id = MODAL_ID;
    const provOpts = Object.entries(T()?.PROVIDERS || {}).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
    m.innerHTML = `<div class="l65-card"><div class="l65-head"><div><div style="font-size:15px;font-weight:800">⚗️ Convertir & Fusionar Indicadores Pro <span style="color:#38bdf8;font-size:12px">${VERSION}</span></div><div id="l65-status" style="font-size:12px;color:#38bdf8;margin-top:2px">Conversión 1:1 fiel a TradingView · Guardado directo en 📁 Carpeta de Indicadores.</div></div><button type="button" class="l65-btn" id="l65-close">✕ Cerrar</button></div><div class="l65-body"><div class="l65-tabs"><button type="button" class="l65-tab active" data-tab="convert">⚡ 1. Conversor Universal 1:1 + IA</button><button type="button" class="l65-tab" data-tab="fusion">🧬 2. Fusionador Infinito (N Indicadores)</button></div><div id="l65-ai-panel" class="l65-ai-panel"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px"><b style="font-size:12px;color:#e9d5ff">⚙️ Ajustes Super-Agente IA (guardado solo en tu navegador)</b><span style="font-size:11px;color:#cbd5e1">Gratis: Gemini (aistudio.google.com/apikey) · Groq (console.groq.com/keys)</span></div><div class="l65-row"><select id="l65-ai-prov" class="l65-in">${provOpts}</select><input id="l65-ai-model" class="l65-in" style="min-width:190px" placeholder="Modelo"><input id="l65-ai-url" class="l65-in" style="min-width:210px;display:none" placeholder="URL OpenAI/Ollama"><input id="l65-ai-key" class="l65-in" type="password" autocomplete="new-password" readonly style="flex:1;min-width:200px" placeholder="Pega aquí tu API Key..."><button type="button" class="l65-btn green" id="l65-ai-save">💾 Guardar</button></div></div><div id="l65-pane-convert" class="l65-grid"><div class="l65-box"><div style="display:flex;justify-content:space-between;align-items:center"><b>1. Pega tu Indicador (Pine / MQL5 / Python / JS)</b><span id="l65-lang-badge" style="font-size:11px;color:#38bdf8"></span></div><textarea id="l65-src" class="l65-ta" placeholder="Pega aquí tu código Pine Script (v3–v6), MQL5/4, Python o StratView-5..."></textarea><div class="l65-row"><button type="button" class="l65-btn green" id="l65-btn-local">⚡ Convertir Local (0ms)</button><button type="button" class="l65-btn purple" id="l65-btn-ai">🤖 Super-Agente IA</button><button type="button" class="l65-btn" id="l65-btn-prompt">📋 Prompt IA</button><button type="button" class="l65-btn" id="l65-btn-from-m3">📥 Editor M3</button><button type="button" class="l65-btn" id="l65-btn-aicfg">⚙️ IA</button></div></div><div class="l65-box"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>2. Nativo StratView-5 (L6-1 & L6-2)</b><input id="l65-title" class="l65-in" style="min-width:190px" placeholder="Nombre en Carpeta de Indicadores"></div><textarea id="l65-out" class="l65-ta" placeholder="Aquí aparecerá el código 1:1 (o pega aquí la respuesta de tu chat IA y pulsa ✅ Validar)..."></textarea><div id="l65-val-box" class="l65-val">Listo para convertir 1:1 sin alterar la lógica original.</div><div class="l65-row"><button type="button" class="l65-btn" id="l65-btn-val">✅ Validar</button><button type="button" class="l65-btn green" id="l65-btn-save">💾 Guardar</button><button type="button" class="l65-btn blue" id="l65-btn-m3">📝 Editor M3</button><button type="button" class="l65-btn" id="l65-btn-chart">📈 Gráfico</button><button type="button" class="l65-btn orange" id="l65-btn-l61">⚙️ L6-1</button><button type="button" class="l65-btn purple" id="l65-btn-l62">🤖 L6-2</button></div></div></div><div id="l65-pane-fusion" style="display:none" class="l65-grid"><div class="l65-box"><div style="display:flex;justify-content:space-between;align-items:center"><b>1. Elige N Indicadores (sin límite)</b><button type="button" class="l65-btn" id="l65-fus-ref">🔄 Refrescar</button></div><div id="l65-fus-list" class="l65-list"></div><div class="l65-row"><select id="l65-fus-mode" class="l65-in"><option value="QUORUM">QUORUM (M de N)</option><option value="AND">AND (Todos)</option><option value="OR">OR (Cualquiera)</option><option value="WEIGHTED">WEIGHTED (Pesos)</option><option value="MASTER_FILTER">MASTER + FILTROS</option></select><input id="l65-fus-q" class="l65-in" type="number" value="2" min="1" max="50" style="width:65px" title="Quórum mínimo"><input id="l65-fus-name" class="l65-in" style="flex:1;min-width:140px" placeholder="Nombre fusión"><button type="button" class="l65-btn purple" id="l65-btn-fuse">🧬 Fusionar</button></div></div><div class="l65-box"><b>2. Indicador Fusionado Nativo (0-Lookahead)</b><textarea id="l65-fus-out" class="l65-ta" placeholder="El código fusionado aparecerá aquí..."></textarea><div id="l65-fus-val" class="l65-val">Selecciona 2 o más indicadores y pulsa 🧬 Fusionar.</div><div class="l65-row"><button type="button" class="l65-btn green" id="l65-fus-save">💾 Guardar</button><button type="button" class="l65-btn blue" id="l65-fus-m3">📝 Editor M3</button><button type="button" class="l65-btn" id="l65-fus-chart">📈 Gráfico</button><button type="button" class="l65-btn orange" id="l65-fus-l61">⚙️ L6-1</button><button type="button" class="l65-btn purple" id="l65-fus-l62">🤖 L6-2</button></div></div></div></div></div>`;
    document.body.appendChild(m);

    m.querySelector('#l65-close').addEventListener('click', closeModal);
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
    m.querySelectorAll('.l65-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    m.querySelector('#l65-src').addEventListener('input', (e) => { const d = T()?.detectLanguage?.(e.target.value), lb = $('l65-lang-badge'); if (lb) lb.textContent = d && d.confidence ? `${d.label} (${d.confidence}%)` : ''; });
    const keyIn = m.querySelector('#l65-ai-key');
    keyIn.addEventListener('focus', () => keyIn.removeAttribute('readonly'));
    m.querySelector('#l65-ai-prov').addEventListener('change', (e) => { const p = T()?.PROVIDERS?.[e.target.value]; if (p) m.querySelector('#l65-ai-model').value = p.defaultModel; m.querySelector('#l65-ai-url').style.display = e.target.value === 'custom' ? 'inline-block' : 'none'; });
    m.querySelector('#l65-ai-save').addEventListener('click', () => {
      const saved = T().saveAIConfig({ provider: m.querySelector('#l65-ai-prov').value, model: m.querySelector('#l65-ai-model').value, apiKey: keyIn.value, customUrl: m.querySelector('#l65-ai-url').value });
      toggleAiPanel(false);
      setStatus(saved.apiKey || saved.provider === 'custom' ? '✅ API Key guardada localmente. Ya puedes pulsar 🤖 Super-Agente IA.' : '⚠️ Guardado sin API Key (usa 📋 Prompt IA o pega tu clave en ⚙️ IA).', saved.apiKey ? '#34d399' : '#fbbf24');
    });
    m.querySelector('#l65-btn-aicfg').addEventListener('click', () => toggleAiPanel());
    m.querySelector('#l65-btn-local').addEventListener('click', runLocalConvert);
    m.querySelector('#l65-btn-ai').addEventListener('click', runAIConvert);
    m.querySelector('#l65-btn-prompt').addEventListener('click', runCopyPrompt);
    m.querySelector('#l65-btn-from-m3').addEventListener('click', () => { const ed = $('stratscript-editor'); if (ed && ed.value.trim()) { m.querySelector('#l65-src').value = ed.value; m.querySelector('#l65-src').dispatchEvent(new Event('input')); setStatus('📥 Código importado desde Editor M3.', '#38bdf8'); } });
    m.querySelector('#l65-btn-val').addEventListener('click', runValidateRight);
    m.querySelector('#l65-btn-save').addEventListener('click', () => runSaveOutput());
    m.querySelector('#l65-btn-m3').addEventListener('click', () => { const c = m.querySelector('#l65-out').value.trim(), n = m.querySelector('#l65-title').value.trim() || 'Indicador L6-5'; if (c && R().loadCodeToM3Editor(c, `[L6-5] Cargado "${n}" en Editor M3`)) setStatus(`📝 Cargado en Editor M3: ${n}`, '#38bdf8'); });
    m.querySelector('#l65-btn-chart').addEventListener('click', async () => { const c = m.querySelector('#l65-out').value.trim(), n = m.querySelector('#l65-title').value.trim() || 'Indicador L6-5'; if (!c) return; const saved = await runSaveOutput(c, n); const r = R().mountOnChart(saved?.id, n, c); setStatus(r.ok ? `📈 Montado en Chart1 y guardado en 📁 Carpeta: ${n}` : `❌ ${r.error}`, r.ok ? '#34d399' : '#f87171'); });
    m.querySelector('#l65-btn-l61').addEventListener('click', () => sendToL6('l61'));
    m.querySelector('#l65-btn-l62').addEventListener('click', () => sendToL6('l62'));
    m.querySelector('#l65-fus-ref').addEventListener('click', renderFusionList);
    m.querySelector('#l65-btn-fuse').addEventListener('click', runFuse);
    m.querySelector('#l65-fus-save').addEventListener('click', () => runSaveOutput(m.querySelector('#l65-fus-out').value, m.querySelector('#l65-fus-name').value || 'Fusión L6-5'));
    m.querySelector('#l65-fus-m3').addEventListener('click', () => { const c = m.querySelector('#l65-fus-out').value.trim(); if (c) { R().loadCodeToM3Editor(c, '[L6-5] Fusión cargada en M3'); setStatus('📝 Fusión cargada en Editor M3.', '#38bdf8'); } });
    m.querySelector('#l65-fus-chart').addEventListener('click', async () => { const c = m.querySelector('#l65-fus-out').value.trim(), n = m.querySelector('#l65-fus-name').value.trim() || 'Fusión L6-5'; if (!c) return; const saved = await runSaveOutput(c, n); const r = R().mountOnChart(saved?.id, n, c); setStatus(r.ok ? `📈 Fusión montada en Chart1: ${n}` : `❌ ${r.error}`, r.ok ? '#34d399' : '#f87171'); });
    m.querySelector('#l65-fus-l61').addEventListener('click', () => sendToL6('l61', m.querySelector('#l65-fus-out').value, m.querySelector('#l65-fus-name').value));
    m.querySelector('#l65-fus-l62').addEventListener('click', () => sendToL6('l62', m.querySelector('#l65-fus-out').value, m.querySelector('#l65-fus-name').value));
    return m;
  }

  function switchTab(tab) {
    state.tab = tab === 'fusion' ? 'fusion' : 'convert';
    const m = $(MODAL_ID); if (!m) return;
    m.querySelectorAll('.l65-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
    m.querySelector('#l65-pane-convert').style.display = state.tab === 'convert' ? 'grid' : 'none';
    m.querySelector('#l65-pane-fusion').style.display = state.tab === 'fusion' ? 'grid' : 'none';
    if (state.tab === 'fusion') renderFusionList();
  }

  function openModal(tab, initialCode) {
    const m = buildModal(); syncAiInputs(); switchTab(tab || 'convert');
    if (initialCode) { const src = m.querySelector('#l65-src'); if (src) { src.value = initialCode; src.dispatchEvent(new Event('input')); } }
    m.classList.add('open');
  }
  function closeModal() { $(MODAL_ID)?.classList.remove('open'); }

  function init() {
    ensureButton(); hookM3EditorDetector();
    let tries = 0;
    const iv = setInterval(() => {
      const btn = ensureButton(); hookM3EditorDetector();
      if (++tries >= 20 || (btn && $('sv5-l64-btn'))) {
        if (btn) keepButtonRight($('sv5-l6-factory-bar'), btn);
        if (tries >= 20) clearInterval(iv);
      }
    }, 500);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  global.SV5L65IndUI = { VERSION, openModal, closeModal, ensureButton, formatValidationSummary };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l65-ind-ui.js