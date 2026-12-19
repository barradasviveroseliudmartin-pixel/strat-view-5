// ============================================================================
// STRATVIEW-5 — MÓDULO L6-3C: FUSIÓN DE BOTS UI (vL6-3.1)
// Icono 3 `🧬 Fusión de Bots` en #sv5-l6-factory-bar, Pesos Normalizados 100%,
// Vista Previa 1:1 M3, Colores Consistentes HiDPI y Entrega M3/Vault/MQ5.
// ============================================================================
(function (global) {
  'use strict';
  const VERSION = 'vL6-3.1', BTN_ID = 'sv5-l63-btn', MODAL_ID = 'sv5-l63-modal', STYLE_ID = 'sv5-l63-style';
  const COLORS = ['#f59e0b', '#a855f7', '#ec4899', '#38bdf8', '#fb7185', '#facc15', '#818cf8', '#fb923c'];
  const core = () => global.SV5M3BotFusionCore, codegen = () => global.SV5M3BotFusionCodegen;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const $ = (id) => (typeof document !== 'undefined') ? document.getElementById(id) : null;

  let st = { bots: [], selected: new Set(), weights: {}, mode: 'union', winBars: 2, minAgree: 2, threshold: 0.5, title: '', report: null };
  const pKey = () => (core() && core().STORAGE_KEY) || 'sv5_l63_fusion_prefs_v1';
  const botColor = (id, fallbackIdx) => {
    const idx = st.bots.findIndex(b => b.id === id);
    return COLORS[(idx >= 0 ? idx : (fallbackIdx || 0)) % COLORS.length];
  };

  function loadPrefs() {
    try {
      const p = JSON.parse((global.localStorage && global.localStorage.getItem(pKey())) || 'null');
      if (!p) return;
      if (Array.isArray(p.selected)) st.selected = new Set(p.selected);
      if (p.weights && typeof p.weights === 'object') st.weights = p.weights;
      if (p.mode) st.mode = p.mode;
      if (Number.isFinite(p.winBars)) st.winBars = p.winBars;
      if (Number.isFinite(p.minAgree)) st.minAgree = p.minAgree;
      if (Number.isFinite(p.threshold)) st.threshold = p.threshold;
    } catch (_) {}
  }

  function savePrefs() {
    try {
      if (global.localStorage) global.localStorage.setItem(pKey(), JSON.stringify({
        selected: Array.from(st.selected), weights: st.weights, mode: st.mode,
        winBars: st.winBars, minAgree: st.minAgree, threshold: st.threshold
      }));
    } catch (_) {}
  }

  function injectStyles() {
    if (typeof document === 'undefined' || $(STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent =
      `#${BTN_ID}{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid #6366f1;background:linear-gradient(135deg,#312e81,#1e1b4b);color:#e0e7ff;white-space:nowrap}` +
      `#${BTN_ID}:hover{filter:brightness(1.18);box-shadow:0 0 10px rgba(99,102,241,.45)}` +
      `#${MODAL_ID}{position:fixed;inset:0;z-index:99990;background:rgba(2,6,23,.84);display:none;align-items:center;justify-content:center;padding:12px;font-family:Inter,system-ui,sans-serif;color:#e2e8f0}` +
      `#${MODAL_ID}.open{display:flex}` +
      `.l63-box{width:min(1140px,96vw);max-height:92vh;background:#0f172a;border:1px solid #334155;border-radius:12px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 44px rgba(0,0,0,.6)}` +
      `.l63-hd{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:linear-gradient(90deg,#1e1b4b,#0f172a);border-bottom:1px solid #334155}` +
      `.l63-body{display:grid;grid-template-columns:325px 1fr;gap:10px;padding:10px;overflow:auto;flex:1}` +
      `@media(max-width:860px){.l63-body{grid-template-columns:1fr}}` +
      `.l63-c{background:#111827;border:1px solid #1e293b;border-radius:8px;padding:9px}` +
      `.l63-list{max-height:270px;overflow:auto;display:flex;flex-direction:column;gap:5px;margin:7px 0}` +
      `.l63-it{display:flex;align-items:center;gap:7px;padding:6px 7px;border-radius:6px;border:1px solid #1e293b;background:#0b1220;font-size:11px}` +
      `.l63-it.sel{border-color:#6366f1;background:rgba(49,46,129,.25)}` +
      `.l63-bdg{font-size:9px;padding:1px 5px;border-radius:4px;font-weight:700;color:#fff}` +
      `.l63-kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:7px}` +
      `@media(max-width:960px){.l63-kpis{grid-template-columns:repeat(3,1fr)}}` +
      `.l63-kpi{background:#0b1220;border:1px solid #1e293b;border-radius:7px;padding:6px 8px}` +
      `.l63-kpi .k{font-size:10px;color:#94a3b8}.l63-kpi .v{font-size:13px;font-weight:800;margin-top:2px}` +
      `.l63-m3bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;background:#0b1220;border:1px solid #0e7490;border-radius:6px;padding:5px 8px;font-size:11px;margin-bottom:7px}` +
      `.l63-tbl,.l63-mat{width:100%;border-collapse:collapse;font-size:11px;margin-top:5px}` +
      `.l63-tbl th,.l63-tbl td{padding:4px 5px;border-bottom:1px solid #1e293b;text-align:right}` +
      `.l63-tbl th:first-child,.l63-tbl td:first-child{text-align:left}` +
      `.l63-mat{font-size:10px}.l63-mat th,.l63-mat td{border:1px solid #1e293b;padding:4px;text-align:center}` +
      `.l63-btn{padding:6px 10px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:11px;font-weight:700;cursor:pointer}` +
      `.l63-btn:hover{filter:brightness(1.15)}.l63-btn.pri{background:linear-gradient(135deg,#4f46e5,#0891b2);border-color:#6366f1}` +
      `.l63-btn.grn{background:#065f46;border-color:#10b981}.l63-btn.amb{background:#78350f;border-color:#f59e0b}` +
      `.l63-inp{background:#0b1220;border:1px solid #334155;color:#f1f5f9;border-radius:5px;padding:4px 6px;font-size:11px}` +
      `.l63-col{display:flex;flex-direction:column;gap:8px;min-width:0}.l63-row{display:flex;align-items:center;justify-content:space-between}` +
      `.l63-sm{font-size:11px}.l63-xs{font-size:10px;color:#94a3b8}.l63-dot{display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0}`;
    document.head.appendChild(el);
  }

  function refreshBotsList() {
    const c = core();
    st.bots = (c && typeof c.listVaultBots === 'function') ? c.listVaultBots() : [];
    const ids = new Set(st.bots.map(b => b.id));
    Array.from(st.selected).forEach(id => { if (!ids.has(id)) st.selected.delete(id); });
    if (st.selected.size < 2 && st.bots.length >= 2) st.bots.slice(0, Math.min(4, st.bots.length)).forEach(b => st.selected.add(b.id));
    const defW = Number((1 / Math.max(1, st.selected.size || st.bots.length || 1)).toFixed(2));
    st.bots.forEach(b => { if (!Number.isFinite(Number(st.weights[b.id]))) st.weights[b.id] = defW; });
  }

  function getSelectedWithWeights() {
    const bots = st.bots.filter(b => st.selected.has(b.id));
    const weights = bots.map(b => Math.max(0.05, parseFloat(st.weights[b.id]) || (1 / Math.max(1, bots.length))));
    return { bots, weights };
  }

  function setStatus(msg, isErr) {
    const el = $('sv5-l63-status');
    if (el) { el.textContent = msg; el.style.color = isErr ? '#f87171' : '#34d399'; }
  }

  function renderBotSelector() {
    const list = $('sv5-l63-list');
    if (!list) return;
    if (!st.bots.length) { list.innerHTML = '<div class="l63-sm l63-xs" style="padding:10px">No hay bots en Mis Bots (Vault).</div>'; return; }
    list.innerHTML = st.bots.map((b, i) => {
      const sel = st.selected.has(b.id), col = COLORS[i % COLORS.length];
      const bdg = b.kind === 'native' ? ['NATIVO', '#0e7490'] : (b.kind === 'tv_bridge' ? ['TV-B64', '#6d28d9'] : ['TV-IND', '#b45309']);
      const wVal = Number(st.weights[b.id] ?? 0.5).toFixed(2);
      return `<div class="l63-it ${sel ? 'sel' : ''}"><input type="checkbox" class="l63-chk" data-id="${esc(b.id)}" ${sel ? 'checked' : ''} style="accent-color:#6366f1;cursor:pointer">` +
        `<span class="l63-dot" style="background:${col}"></span><div style="flex:1;min-width:0"><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(b.title)}">${esc(b.title)}</div>` +
        `<div class="l63-xs" style="display:flex;gap:4px;margin-top:2px"><span class="l63-bdg" style="background:${bdg[1]}">${bdg[0]}</span>` +
        `<span>SL ${b.sl}/TP ${b.tp}${b.ts > 0 ? '/TS ' + b.ts : ''}</span><span>${(b.bytes / 1024).toFixed(1)}KB</span></div></div>` +
        `<input type="number" class="l63-inp l63-w" data-id="${esc(b.id)}" value="${wVal}" min="0.05" max="3" step="0.05" style="width:50px;text-align:right"></div>`;
    }).join('');
    list.querySelectorAll('.l63-chk').forEach(el => el.addEventListener('change', (e) => {
      const id = e.target.dataset.id; if (e.target.checked) st.selected.add(id); else st.selected.delete(id);
      savePrefs(); renderBotSelector();
    }));
    list.querySelectorAll('.l63-w').forEach(el => el.addEventListener('change', (e) => {
      const v = Math.max(0.05, Math.min(3, parseFloat(e.target.value) || 0.25));
      st.weights[e.target.dataset.id] = v; e.target.value = v.toFixed(2); savePrefs();
    }));
  }

  function drawEquityChart(report) {
    const cv = $('sv5-l63-canvas');
    if (!cv || !cv.getContext || !report) return;
    const dpr = Math.min(2, global.devicePixelRatio || 1), W = Math.max(300, cv.clientWidth || 640), H = 190;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, W, H);

    const curves = [{ pts: report.portfolio.curve, color: '#22d3ee' }]
      .concat(report.botResults.map((r, i) => ({ pts: r.sim.curve, color: botColor(r.bot.id, i) })));
    let minT = Infinity, maxT = -Infinity, minE = report.portfolio.initialCapital, maxE = report.portfolio.initialCapital;
    curves.forEach(c => (c.pts || []).forEach(p => { if (p.t < minT) minT = p.t; if (p.t > maxT) maxT = p.t; if (p.eq < minE) minE = p.eq; if (p.eq > maxE) maxE = p.eq; }));
    if (!Number.isFinite(minT) || maxT <= minT) { minT = 0; maxT = 1; }
    const padE = Math.max(50, (maxE - minE) * 0.12); minE -= padE; maxE += padE;
    const pl = 52, pr = 12, pt = 12, pb = 16, pw = W - pl - pr, ph = H - pt - pb;
    const xOf = t => pl + ((t - minT) / (maxT - minT)) * pw, yOf = e => pt + (1 - (e - minE) / (maxE - minE)) * ph;

    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = pt + (ph * g) / 4, val = maxE - ((maxE - minE) * g) / 4;
      ctx.beginPath(); ctx.moveTo(pl, y); ctx.lineTo(W - pr, y); ctx.stroke();
      ctx.fillStyle = '#64748b'; ctx.font = '10px monospace'; ctx.textAlign = 'right';
      ctx.fillText('$' + Math.round(val).toLocaleString(), pl - 6, y + 3);
    }
    const yBase = yOf(report.portfolio.initialCapital);
    ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = '#475569';
    ctx.beginPath(); ctx.moveTo(pl, yBase); ctx.lineTo(W - pr, yBase); ctx.stroke(); ctx.restore();

    curves.slice(1).forEach(c => {
      if (!c.pts || c.pts.length < 2) return;
      ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = c.color; ctx.lineWidth = 1.25;
      ctx.beginPath(); c.pts.forEach((p, idx) => idx ? ctx.lineTo(xOf(p.t), yOf(p.eq)) : ctx.moveTo(xOf(p.t), yOf(p.eq)));
      ctx.stroke(); ctx.restore();
    });
    const main = curves[0].pts;
    if (main && main.length >= 2) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, pt, 0, pt + ph);
      grad.addColorStop(0, 'rgba(34,211,238,.28)'); grad.addColorStop(1, 'rgba(34,211,238,.01)');
      ctx.beginPath(); main.forEach((p, idx) => idx ? ctx.lineTo(xOf(p.t), yOf(p.eq)) : ctx.moveTo(xOf(p.t), yOf(p.eq)));
      ctx.lineTo(xOf(main[main.length - 1].t), pt + ph); ctx.lineTo(xOf(main[0].t), pt + ph); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.4;
      ctx.beginPath(); main.forEach((p, idx) => idx ? ctx.lineTo(xOf(p.t), yOf(p.eq)) : ctx.moveTo(xOf(p.t), yOf(p.eq)));
      ctx.stroke(); ctx.restore();
    }
  }

  function renderReport(report) {
    const out = $('sv5-l63-results');
    if (!out || !report) return;
    const p = report.portfolio, sc = report.diversificationScore, avgC = report.correlation.avgCorrelation;
    const kpi = (k, v, c) => `<div class="l63-kpi"><div class="k">${k}</div><div class="v"${c ? ` style="color:${c}"` : ''}>${v}</div></div>`;
    const warns = [];
    if (report.warnings.tooManyBotsMQ5) warns.push(`⚠️ Superas ${core().MAX_RECOMMENDED_MQ5_BOTS} sub-bots: monitorea CPU, margen y límite MT5.`);
    if (report.warnings.hasTVBridgeBots) warns.push(`ℹ️ Sub-bot(s) TV/Base64: StratScript usa puente Base64; .MQ5 los exporta como esqueleto Hedging para iCustom().`);

    const m3 = report.m3Preview, m3s = m3 && m3.sim, m3p = m3 && m3.params;
    const m3Strip = (m3s && m3p)
      ? `<div class="l63-m3bar"><span>📌 <b>Vista 1:1 StratScript M3</b> (${esc(m3.mode.toUpperCase())} · SL ${m3p.sl}p / TP ${m3p.tp}p / TS ${m3p.ts}p): ` +
        `<b style="color:${m3s.netPct >= 0 ? '#34d399' : '#f87171'}">${m3s.netPct >= 0 ? '+' : ''}${m3s.netPct.toFixed(2)}%</b> · PF <b>${m3s.pf.toFixed(2)}</b> · DD ${m3s.maxDD.toFixed(1)}% · ${m3s.tradesCount} tr</span>` +
        `<span class="l63-xs">Arriba: Portfolio MT5 Hedging (100% norm.)</span></div>`
      : '';

    const rows = report.botResults.map((r, i) => {
      const pctW = Math.round(((r.normWeight ?? r.weight) || 0) * 100);
      return `<tr><td><span class="l63-dot" style="background:${botColor(r.bot.id, i)};margin-right:5px"></span>${esc(r.bot.title.slice(0, 26))}</td>` +
        `<td>${r.signalsCount}</td><td>${r.sim.tradesCount}</td><td>${r.sim.pf.toFixed(2)}</td>` +
        `<td style="color:${r.sim.netPct >= 0 ? '#34d399' : '#f87171'}">${r.sim.netPct >= 0 ? '+' : ''}${r.sim.netPct.toFixed(1)}%</td>` +
        `<td>${r.sim.maxDD.toFixed(1)}%</td><td>${pctW}%</td><td style="color:${r.error ? '#f87171' : '#94a3b8'}">${r.error ? esc(r.error.slice(0, 20)) : 'OK'}</td></tr>`;
    }).join('');
    const M = report.correlation.matrix, names = report.botResults.map((_, i) => 'B' + (i + 1));
    const mat = M.map((row, i) => `<tr><th>${names[i]}</th>` + row.map((v, j) => {
      const bg = i === j ? '#1e293b' : (v > 0.55 ? 'rgba(239,68,68,.38)' : (v > 0.25 ? 'rgba(245,158,11,.28)' : 'rgba(16,185,129,.28)'));
      return `<td style="background:${bg};font-weight:${i === j ? 400 : 700}">${v.toFixed(2)}</td>`;
    }).join('') + '</tr>').join('');

    out.innerHTML =
      `<div class="l63-kpis">` +
      kpi('Diversificación', sc + '/100', sc >= 70 ? '#34d399' : (sc >= 45 ? '#fbbf24' : '#f87171')) +
      kpi('Neto Portfolio', (p.netPct >= 0 ? '+' : '') + p.netPct.toFixed(2) + '%', p.netPct >= 0 ? '#34d399' : '#f87171') +
      kpi('Profit Factor', p.pf.toFixed(2)) +
      kpi(`Max DD (Δ${p.ddReductionPct >= 0 ? '-' : '+'}${Math.abs(p.ddReductionPct).toFixed(0)}%)`, p.maxDD.toFixed(2) + '%') +
      kpi('Corr. Media', avgC.toFixed(2), avgC <= 0.30 ? '#34d399' : (avgC <= 0.60 ? '#fbbf24' : '#f87171')) +
      kpi('Sharpe / Trades', `${p.sharpe.toFixed(2)} · ${p.tradesCount}`) + `</div>` +
      m3Strip +
      (warns.length ? `<div style="background:#1e1b4b;border:1px solid #4f46e5;border-radius:6px;padding:5px 8px;font-size:11px;margin-bottom:7px;color:#e0e7ff">${warns.join('<br>')}</div>` : '') +
      `<div class="l63-c" style="padding:8px;margin-bottom:8px"><div class="l63-row l63-sm" style="margin-bottom:4px"><b>Curva Portfolio (Cian) vs Sub-Bots</b><span class="l63-xs">${report.candlesCount.toLocaleString()} velas M4 · Spread ${report.spreadPips}p · ${report.correlation.tradingDays}d</span></div><canvas id="sv5-l63-canvas" style="width:100%;height:190px;display:block"></canvas></div>` +
      `<div style="display:grid;grid-template-columns:1.35fr 1fr;gap:8px">` +
      `<div class="l63-c"><b class="l63-sm">Desempeño Individual 1:1 M4</b><table class="l63-tbl"><thead><tr><th>Sub-Bot</th><th>Sigs</th><th>Tr</th><th>PF</th><th>Neto</th><th>DD</th><th>Peso</th><th>Est.</th></tr></thead><tbody>${rows}</tbody></table></div>` +
      `<div class="l63-c"><b class="l63-sm">Correlación Diaria (🟢&lt;0.25 · 🔴&gt;0.55)</b><table class="l63-mat"><thead><tr><th></th>${names.map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody>${mat}</tbody></table></div></div>`;
    drawEquityChart(report);
  }

  function buildFusedPayload() {
    const cg = codegen(), { bots, weights } = getSelectedWithWeights();
    if (!cg) throw new Error('Módulo L6-3B (Codegen) no cargado.');
    return cg.generateFusedStratScript(bots, { mode: st.mode, weights, windowBars: st.winBars, minAgree: st.minAgree, threshold: st.threshold, title: st.title || undefined });
  }

  function runAnalysisUI() {
    const c = core();
    if (!c) return setStatus('Error: SV5M3BotFusionCore no cargado.', true);
    const { bots, weights } = getSelectedWithWeights();
    if (bots.length < 2) return setStatus('Selecciona al menos 2 bots en Mis Bots.', true);
    setStatus('⏳ Simulando ' + bots.length + ' bots en paridad 1:1 M4...', false);
    try {
      const capEl = $('initial-capital-select'), initCap = capEl ? (parseFloat(capEl.value) || 10000) : 10000;
      st.report = c.runFusionAnalysis(bots, { weights, initialCapital: initCap, mode: st.mode, windowBars: st.winBars, minAgree: st.minAgree, threshold: st.threshold });
      renderReport(st.report);
      setStatus(`✅ Fusión lista (${bots.length} bots · ${st.report.candlesCount.toLocaleString()} velas · Score ${st.report.diversificationScore}/100).`, false);
    } catch (err) { setStatus('❌ ' + (err && err.message ? err.message : err), true); }
  }

  function ensureModal() {
    if (typeof document === 'undefined' || $(MODAL_ID)) return;
    injectStyles();
    const wrap = document.createElement('div');
    wrap.id = MODAL_ID;
    wrap.innerHTML =
      `<div class="l63-box" role="dialog" aria-label="L6-3">` +
      `<div class="l63-hd"><div><div style="font-size:14px;font-weight:800">🧬 Fusión de Bots — Portfolio &amp; Correlación 1:1 M4 <span style="font-size:10px;color:#818cf8">${VERSION}</span></div>` +
      `<div id="sv5-l63-status" class="l63-sm l63-xs" style="margin-top:2px">Selecciona 2+ bots y pulsa Analizar.</div></div>` +
      `<button id="sv5-l63-close" class="l63-btn">✕ Cerrar</button></div>` +
      `<div class="l63-body"><div class="l63-c l63-col" style="gap:0">` +
      `<div class="l63-row"><b style="font-size:12px">1. Mis Bots (Vault)</b><div style="display:flex;gap:4px">` +
      `<button id="sv5-l63-eqw" class="l63-btn" style="padding:3px 6px;font-size:10px">⚖️ Igualar</button>` +
      `<button id="sv5-l63-ref" class="l63-btn" style="padding:3px 6px;font-size:10px">🔄</button></div></div>` +
      `<div id="sv5-l63-list" class="l63-list"></div>` +
      `<div class="l63-sm" style="border-top:1px solid #1e293b;padding-top:7px;display:flex;flex-direction:column;gap:5px"><b>2. Arbitraje StratScript</b>` +
      `<select id="sv5-l63-mode" class="l63-inp"><option value="union">Unión (Multi-Estrategia voto neto)</option><option value="consensus">Consenso (Confirmación ≥ N bots)</option><option value="weighted">Voto Ponderado (Umbral pesos)</option></select>` +
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><label>Ventana ±velas <input id="sv5-l63-win" type="number" min="0" max="20" value="2" class="l63-inp" style="width:100%"></label>` +
      `<label>Min. Bots / Umbral <input id="sv5-l63-arg" type="number" min="0.1" max="15" step="0.1" value="2" class="l63-inp" style="width:100%"></label></div>` +
      `<input id="sv5-l63-title" type="text" placeholder="Nombre del Bot Fusionado (opcional)" class="l63-inp">` +
      `<button id="sv5-l63-run" class="l63-btn pri" style="padding:8px;font-size:12px">⚡ Analizar Fusión 1:1 M4</button></div></div>` +
      `<div class="l63-col"><div id="sv5-l63-results" style="flex:1"><div class="l63-c l63-xs" style="padding:26px;text-align:center;font-size:12px">Selecciona 2+ bots y pulsa <b>⚡ Analizar Fusión 1:1 M4</b>.</div></div>` +
      `<div class="l63-c" style="display:flex;flex-wrap:wrap;gap:5px"><button id="sv5-l63-apply" class="l63-btn">📝 Cargar al Editor</button>` +
      `<button id="sv5-l63-vault" class="l63-btn grn">💾 Guardar en Mis Bots</button><button id="sv5-l63-bt" class="l63-btn pri">▶️ Backtest M4 Real</button>` +
      `<button id="sv5-l63-mq5" class="l63-btn amb">📥 Exportar .MQ5 Multi-Bot</button></div></div></div></div>`;
    document.body.appendChild(wrap);

    const safeAct = (fn) => () => { try { fn(); } catch (e) { setStatus('❌ ' + (e && e.message ? e.message : e), true); } };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) closeModal(); });
    $('sv5-l63-close').onclick = closeModal;
    $('sv5-l63-ref').onclick = () => { refreshBotsList(); renderBotSelector(); setStatus('🔄 Mis Bots actualizado.', false); };
    $('sv5-l63-eqw').onclick = () => {
      const w = Number((1 / Math.max(1, st.selected.size)).toFixed(2));
      st.selected.forEach(id => { st.weights[id] = w; });
      savePrefs(); renderBotSelector(); setStatus('⚖️ Pesos igualados a ' + w + ' (auto-norm 100%).', false);
    };
    $('sv5-l63-mode').onchange = (e) => { st.mode = e.target.value; $('sv5-l63-arg').value = st.mode === 'weighted' ? st.threshold : st.minAgree; savePrefs(); };
    $('sv5-l63-win').onchange = (e) => { st.winBars = Math.max(0, parseInt(e.target.value, 10) || 0); savePrefs(); };
    $('sv5-l63-arg').onchange = (e) => { const v = parseFloat(e.target.value) || 2; if (st.mode === 'weighted') st.threshold = v; else st.minAgree = Math.max(2, Math.floor(v)); savePrefs(); };
    $('sv5-l63-title').oninput = (e) => { st.title = e.target.value.trim(); };
    $('sv5-l63-run').onclick = runAnalysisUI;
    $('sv5-l63-apply').onclick = safeAct(() => { const f = buildFusedPayload(); codegen().applyFusedToM3(f); setStatus(`✅ StratScript (${(f.stats.bytes / 1024).toFixed(1)} KB · TS=${f.params.ts}p) cargado al Editor M3.`, false); });
    $('sv5-l63-vault').onclick = safeAct(() => { const f = buildFusedPayload(), ok = codegen().saveFusedToVault(f); setStatus(ok ? `✅ Guardado en Mis Bots: "${f.title}".` : '❌ Error al guardar.', !ok); refreshBotsList(); renderBotSelector(); });
    $('sv5-l63-bt').onclick = safeAct(() => { const f = buildFusedPayload(); closeModal(); codegen().runFusedInBacktest(f); });
    $('sv5-l63-mq5').onclick = safeAct(() => {
      const { bots } = getSelectedWithWeights(), mq5 = codegen().generateMultiBotMQ5(bots, { title: st.title || undefined });
      codegen().downloadMQ5(mq5);
      const w = mq5.warnings;
      setStatus(`📥 Descargado ${mq5.filename}${w.tvSkeletonCount ? ' (' + w.tvSkeletonCount + ' TV esqueleto Hedging)' : ''}${w.tooManyBots ? ' [AVISO >15]' : ''}.`, false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && wrap.classList.contains('open')) closeModal(); });
  }

  function openModal() {
    ensureModal(); loadPrefs(); refreshBotsList(); renderBotSelector();
    const m = $('sv5-l63-mode'), w = $('sv5-l63-win'), a = $('sv5-l63-arg');
    if (m) m.value = st.mode; if (w) w.value = st.winBars; if (a) a.value = st.mode === 'weighted' ? st.threshold : st.minAgree;
    const modal = $(MODAL_ID); if (modal) modal.classList.add('open');
  }
  function closeModal() { const modal = $(MODAL_ID); if (modal) modal.classList.remove('open'); }

  function mountButton() {
    if (typeof document === 'undefined') return false;
    injectStyles();
    if ($(BTN_ID)) return true;
    const bar = $('sv5-l6-factory-bar');
    if (!bar) return false;
    const btn = document.createElement('button');
    btn.id = BTN_ID; btn.type = 'button';
    btn.title = 'L6-3: Fusión de Bots, Curva Combinada, Matriz de Correlación y .MQ5 Hedging';
    btn.innerHTML = '🧬 Fusión de Bots';
    btn.onclick = openModal;
    bar.appendChild(btn);
    return true;
  }

  function autoMount() {
    if (mountButton() || typeof setInterval !== 'function') return;
    let tries = 0;
    const iv = setInterval(() => { if (mountButton() || ++tries >= 35) clearInterval(iv); }, 400);
  }

  global.SV5M3BotFusionUI = { __loaded: true, version: VERSION, openModal, closeModal, mountButton, runAnalysisUI };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
    else autoMount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l63-fusion-ui.js