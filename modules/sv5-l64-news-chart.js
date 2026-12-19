// ============================================================================
// STRATVIEW-5 — MÓDULO L6-4 (3/4): OVERLAY GRÁFICO 60 FPS HiDPI EN CHART1
// Archivo: modules/sv5-l64-news-chart.js | Versión: vL6-4.1
// Dibuja Noticias, Zonas Blackout Prop Firm ±N min y Bandas de Sesiones
// ============================================================================
(function (global) {
  'use strict';

  const VERSION = 'vL6-4.1';
  const CANVAS_ID = 'sv5-l64-news-canvas';
  const IMPACT_COLORS = { HIGH: '#ef4444', MEDIUM: '#f59e0b', LOW: '#38bdf8' };

  let _canvas = null, _ctx = null, _raf = 0, _mounted = false, _ro = null;

  function getChart1() { try { return typeof chart1 !== 'undefined' ? chart1 : (global.chart1 || null); } catch (e) { return null; } }
  function getVisibleCandles() { try { return (typeof allCandles !== 'undefined' && Array.isArray(allCandles)) ? allCandles : []; } catch (e) { return []; } }

  function ensureCanvas() {
    if (typeof document === 'undefined') return null;
    const host = document.getElementById('chart-c1');
    if (!host) return null;
    if (!_canvas || !_canvas.isConnected) {
      _canvas = document.getElementById(CANVAS_ID);
      if (!_canvas) {
        _canvas = document.createElement('canvas');
        _canvas.id = CANVAS_ID;
        _canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:7;';
        if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
        host.appendChild(_canvas);
      }
      _ctx = _canvas.getContext('2d');
      if (!_ro && typeof ResizeObserver !== 'undefined') {
        _ro = new ResizeObserver(() => scheduleDraw());
        _ro.observe(host);
      }
    }
    return _canvas;
  }

  // Convierte cualquier timestamp (barTs) a coordenada X en chart1 (con interpolación para TFs mayores)
  function createTimeMapper(tsApi, candles) {
    const len = candles.length;
    function findIdx(ts) {
      let lo = 0, hi = len - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (candles[mid].time < ts) lo = mid + 1; else hi = mid; }
      return lo;
    }
    return function timeToX(ts) {
      const direct = tsApi.timeToCoordinate(ts);
      if (direct !== null && Number.isFinite(direct)) return direct;
      if (len < 2) return null;
      const idx = findIdx(ts);
      const i0 = Math.max(0, Math.min(len - 2, idx > 0 && candles[idx].time > ts ? idx - 1 : idx));
      const i1 = i0 + 1;
      const t0 = candles[i0].time, t1 = candles[i1].time;
      if (t1 === t0) return null;
      const x0 = tsApi.timeToCoordinate(t0), x1 = tsApi.timeToCoordinate(t1);
      if (x0 === null || x1 === null || !Number.isFinite(x0) || !Number.isFinite(x1)) return null;
      return x0 + ((ts - t0) / (t1 - t0)) * (x1 - x0);
    };
  }

  function hexAlpha(hex, alpha) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawSessions(ctx, plotW, plotH, utcFrom, utcTo, offSec, timeToX, cfg) {
    if (!cfg.showSessionsOnChart || (utcTo - utcFrom) > 18 * 86400) return;
    const core = global.SV5M3NewsCore;
    if (!core) return;
    const dayStart = Math.floor(utcFrom / 86400) * 86400;
    const dayEnd = Math.ceil(utcTo / 86400) * 86400;

    ctx.save();
    ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let d = dayStart; d <= dayEnd; d += 86400) {
      const dow = new Date(d * 1000).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      for (let s = 0; s < core.SESSIONS.length; s++) {
        const ses = core.SESSIONS[s];
        const tA = d + ses.startH * 3600 + offSec;
        const tB = d + ses.endH * 3600 + offSec;
        const xA = timeToX(tA), xB = timeToX(tB);
        if (xA === null || xB === null) continue;
        const left = Math.max(0, Math.min(xA, xB)), right = Math.min(plotW, Math.max(xA, xB));
        const bw = right - left;
        if (bw < 2) continue;

        const blocked = cfg.sessionFilterEnabled && (!cfg.sessions[ses.id] || (cfg.days && !cfg.days[dow]));
        ctx.fillStyle = blocked ? 'rgba(15,23,42,0.34)' : hexAlpha(ses.color, 0.065);
        ctx.fillRect(left, 0, bw, plotH);

        ctx.fillStyle = blocked ? 'rgba(148,163,184,0.35)' : hexAlpha(ses.color, 0.45);
        ctx.fillRect(left, 0, bw, 2);

        if (bw >= 34) {
          ctx.fillStyle = blocked ? 'rgba(148,163,184,0.55)' : hexAlpha(ses.color, 0.85);
          ctx.fillText(ses.id === 'overlap' ? 'OVL' : ses.label.slice(0, 4).toUpperCase(), left + bw / 2, 11);
        }
      }
    }
    ctx.restore();
  }

  function drawNews(ctx, plotW, plotH, utcFrom, utcTo, offSec, timeToX, cfg) {
    if (!cfg.showNewsOnChart || !global.SV5M3NewsDB || !global.SV5M3NewsCore) return 0;
    const preSec = Math.max(0, Number(cfg.preMinutes) || 0) * 60;
    const postSec = Math.max(0, Number(cfg.postMinutes) || 0) * 60;
    const pad = Math.max(preSec, postSec, 3600);
    const events = global.SV5M3NewsDB.getEventsInRange(utcFrom - pad, utcTo + pad, global.SV5M3NewsCore.buildDbFilter(cfg));
    if (!events.length) return 0;

    const shieldOn = cfg.mode === 'WITHOUT_NEWS';
    const plotted = [];

    ctx.save();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const barTs = ev.time + offSec;
      const x = timeToX(barTs);
      if (x === null || x < -20 || x > plotW + 20) continue;
      const color = IMPACT_COLORS[ev.impact] || '#38bdf8';

      // Zona blackout Prop Firm ±N min cuando está en modo SIN Noticias
      if (shieldOn && (preSec > 0 || postSec > 0)) {
        const x1 = timeToX(barTs - preSec), x2 = timeToX(barTs + postSec);
        if (x1 !== null && x2 !== null) {
          const left = Math.max(0, Math.min(x1, x2)), right = Math.min(plotW, Math.max(x1, x2));
          const zw = Math.max(3, right - left);
          ctx.fillStyle = hexAlpha(color, ev.impact === 'HIGH' ? 0.16 : 0.11);
          ctx.fillRect(left, 0, zw, plotH);
        }
      }

      // Línea vertical punteada del evento
      ctx.strokeStyle = hexAlpha(color, shieldOn ? 0.65 : 0.45);
      ctx.lineWidth = ev.impact === 'HIGH' ? 1.25 : 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 18);
      ctx.lineTo(Math.round(x) + 0.5, plotH);
      ctx.stroke();
      plotted.push({ x, ev, color });
    }
    ctx.setLineDash([]);

    // Agrupación inteligente anti-solapamiento de píldoras de noticias
    const clusters = [];
    for (let i = 0; i < plotted.length; i++) {
      const p = plotted[i], prev = clusters[clusters.length - 1];
      if (prev && Math.abs(p.x - prev.x) < 46) {
        prev.items.push(p);
        if (p.ev.impact === 'HIGH') prev.color = IMPACT_COLORS.HIGH;
      } else {
        clusters.push({ x: p.x, color: p.color, items: [p] });
      }
    }

    ctx.font = '700 9.5px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const badgeY = Math.max(24, plotH - 18);

    for (let i = 0; i < clusters.length; i++) {
      const cl = clusters[i];
      const txt = cl.items.length > 1
        ? `${shieldOn ? '🛡️' : '📰'}×${cl.items.length}`
        : `${shieldOn ? '🛡️' : ''}${cl.items[0].ev.short}`;
      const tw = Math.max(28, ctx.measureText(txt).width + 10);
      const bx = Math.max(4, Math.min(plotW - tw - 4, cl.x - tw / 2));
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      roundRect(ctx, bx, badgeY - 9, tw, 18, 5);
      ctx.fill();
      ctx.strokeStyle = hexAlpha(cl.color, 0.85);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = cl.color;
      ctx.fillText(txt, bx + tw / 2, badgeY + 0.5);
    }
    ctx.restore();
    return plotted.length;
  }

  function drawHud(ctx, plotW, cfg, visibleNewsCount) {
    const core = global.SV5M3NewsCore;
    if (!core) return;
    const active = core.isBacktestFilterActive(cfg);
    if (!active && !cfg.showNewsOnChart && !cfg.showSessionsOnChart) return;
    const isShield = cfg.mode === 'WITHOUT_NEWS';
    const parts = [isShield ? `🛡️ SIN Noticias ±${cfg.preMinutes}/${cfg.postMinutes}m` : '📰 CON Noticias'];
    if (cfg.sessionFilterEnabled) parts.push('Sesiones ON');
    if (cfg.showNewsOnChart) parts.push(`${visibleNewsCount} ev`);
    const label = parts.join(' · ');

    ctx.save();
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 16;
    const x = Math.max(4, Math.min(12, plotW - tw - 4)), y = 38;
    ctx.fillStyle = isShield ? 'rgba(127,29,29,0.78)' : 'rgba(15,23,42,0.78)';
    roundRect(ctx, x, y, tw, 20, 6);
    ctx.fill();
    ctx.strokeStyle = isShield ? 'rgba(248,113,113,0.75)' : 'rgba(56,189,248,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isShield ? '#fecaca' : '#e0f2fe';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 8, y + 10.5);
    ctx.restore();
  }

  function drawNow() {
    _raf = 0;
    const canvas = ensureCanvas();
    if (!canvas || !_ctx || !global.SV5M3NewsCore) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width)), h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    _ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    _ctx.clearRect(0, 0, w, h);

    const cfg = global.SV5M3NewsCore.getConfig();
    const c1 = getChart1();
    if (!c1 || typeof c1.timeScale !== 'function') return;
    const tsApi = c1.timeScale();
    const vr = typeof tsApi.getVisibleRange === 'function' ? tsApi.getVisibleRange() : null;
    if (!vr || !Number.isFinite(vr.from) || !Number.isFinite(vr.to)) {
      drawHud(_ctx, Math.max(80, w - 76), cfg, 0);
      return;
    }

    const plotW = Math.max(80, w - 76); // Respeta eje de precios derecho
    const plotH = Math.max(40, h - 28); // Respeta eje de tiempo inferior
    const offSec = (Number(cfg.brokerOffsetHours) || 0) * 3600;
    const utcFrom = vr.from - offSec, utcTo = vr.to - offSec;
    const timeToX = createTimeMapper(tsApi, getVisibleCandles());

    drawSessions(_ctx, plotW, plotH, utcFrom, utcTo, offSec, timeToX, cfg);
    const visCount = drawNews(_ctx, plotW, plotH, utcFrom, utcTo, offSec, timeToX, cfg);
    drawHud(_ctx, plotW, cfg, visCount);
  }

  function scheduleDraw() {
    if (_raf) return;
    const rafFn = global.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
    _raf = rafFn(drawNow);
  }

  function jumpToEvent(utcTs) {
    const c1 = getChart1(), candles = getVisibleCandles(), core = global.SV5M3NewsCore;
    if (!c1 || !candles.length || !core) return { ok: false, reason: 'NO_CHART' };
    const offSec = (Number(core.getConfig().brokerOffsetHours) || 0) * 3600;
    const target = utcTs + offSec;
    const minT = candles[0].time, maxT = candles[candles.length - 1].time;
    if (target < minT || target > maxT) {
      return { ok: false, reason: 'OUT_OF_VIEW', minT, maxT };
    }
    const step = candles.length > 1 ? Math.max(60, candles[1].time - candles[0].time) : 900;
    const span = step * 48;
    try {
      c1.timeScale().setVisibleRange({ from: Math.max(minT, target - span), to: Math.min(maxT, target + span) });
      scheduleDraw();
      return { ok: true };
    } catch (e) { return { ok: false, reason: e.message }; }
  }

  function mount() {
    if (_mounted) { scheduleDraw(); return; }
    const c1 = getChart1();
    if (!c1 || typeof c1.timeScale !== 'function') { setTimeout(mount, 700); return; }
    _mounted = true;
    ensureCanvas();
    try {
      const tsApi = c1.timeScale();
      if (typeof tsApi.subscribeVisibleTimeRangeChange === 'function') tsApi.subscribeVisibleTimeRangeChange(() => scheduleDraw());
      if (typeof tsApi.subscribeVisibleLogicalRangeChange === 'function') tsApi.subscribeVisibleLogicalRangeChange(() => scheduleDraw());
    } catch (e) {}
    if (global.SV5M3NewsCore) global.SV5M3NewsCore.onChange(() => scheduleDraw());
    if (global.SV5M3NewsDB) global.SV5M3NewsDB.onChange(() => scheduleDraw());
    scheduleDraw();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mount, 400));
    else setTimeout(mount, 400);
  }

  global.SV5M3NewsChart = { VERSION, mount, redraw: scheduleDraw, drawNow, jumpToEvent };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l64-news-chart.js