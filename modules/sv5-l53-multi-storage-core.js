/* ============================================================================
 * STRATVIEW-5 — FASE L5 / PASO L5-3 (BLOQUE 1/2): BOVEDA MULTI-VENTANA ILIMITADA
 * Archivo: modules/sv5-l53-multi-storage-core.js (vL5-3.0)
 * - Precargar y Rellenar Hueco simultaneo en las 8 ventanas (#1..#8).
 * - Grabacion ilimitada en IndexedDB por (Simbolo, TF) con escritura en lotes.
 * - Ventana deslizante sana en RAM (60 FPS) + exportacion CSV MT5 1:1 + Disco.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiStorageCore && window.SV5MT5MultiStorageCore.__loaded) return;

  const DB_NAME = 'StratView5_L53_MultiVault_DB';
  const DB_VERSION = 1;
  const PREFS_KEY = 'sv5_l53_storage_prefs_v1';
  const TF_SECS = { M1: 60, M2: 120, M3: 180, M5: 300, M10: 600, M15: 900, M30: 1800, H1: 3600, H2: 7200, H4: 14400, D1: 86400, W1: 604800 };

  const getMultiCore = () => window.SV5MT5MultiCore || null;
  const getMultiBridge = () => window.SV5MT5MultiBridge || null;
  const getPrimaryLive = () => window.SV5MT5Live || null;

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') {
        return {
          autoRecord: p.autoRecord !== false,
          ramWindow: Math.max(300, Math.min(2500, Number(p.ramWindow) || 1500)),
          hydrateOnLoad: p.hydrateOnLoad !== false
        };
      }
    } catch (_) {}
    return { autoRecord: true, ramWindow: 1500, hydrateOnLoad: true };
  }
  const prefs = loadPrefs();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {} };

  const listeners = new Map();
  const on = (ev, fn) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); };
  const off = (ev, fn) => { const s = listeners.get(ev); if (s) s.delete(fn); };
  const emit = (ev, data) => { const s = listeners.get(ev); if (s) s.forEach((fn) => { try { fn(data); } catch (_) {} }); };

  const pairKey = (sym, tf) => `${String(sym || 'EURUSD').trim().toUpperCase()}__${String(tf || 'M15').trim().toUpperCase()}`;
  const tfToSec = (tf) => TF_SECS[String(tf || 'M15').toUpperCase()] || 900;

  function normalizeBar(b) {
    if (!b) return null;
    const t = Math.floor(Number(b.time));
    const o = Number(b.open), h = Number(b.high), l = Number(b.low), c = Number(b.close);
    if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) return null;
    return { time: t, open: o, high: h, low: l, close: c, volume: Math.max(0, Math.round(Number(b.volume || 0))), spread: Math.max(0, Math.round(Number(b.spread || 0))) };
  }

  // ---- IndexedDB Engine (with seamless memory fallback if IDB unavailable) ----
  let dbPromise = null;
  const memBars = new Map();
  const memMeta = new Map();
  let useMemoryFallback = false;

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') {
      useMemoryFallback = true;
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains('bars')) {
            const st = db.createObjectStore('bars', { keyPath: 'k' });
            st.createIndex('by_pair', 'pair', { unique: false });
            st.createIndex('by_pair_time', ['pair', 'time'], { unique: false });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'pair' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => { useMemoryFallback = true; resolve(null); };
      } catch (_) {
        useMemoryFallback = true;
        resolve(null);
      }
    });
    return dbPromise;
  }

  const pendingWrites = new Map();
  const pendingPairsMeta = new Map();
  const metaCache = new Map();
  let flushTimer = null, flushing = false;

  function queueBarsForSave(symbol, tf, bars, digits) {
    if (!prefs.autoRecord || !symbol || !tf || !Array.isArray(bars) || !bars.length) return 0;
    const sym = String(symbol).trim().toUpperCase(), tfu = String(tf).trim().toUpperCase(), pair = pairKey(sym, tfu);
    let added = 0;
    for (let i = 0; i < bars.length; i++) {
      const nb = normalizeBar(bars[i]);
      if (!nb) continue;
      pendingWrites.set(`${pair}__${nb.time}`, { k: `${pair}__${nb.time}`, pair, symbol: sym, tf: tfu, ...nb });
      added += 1;
    }
    if (added > 0) {
      pendingPairsMeta.set(pair, { symbol: sym, tf: tfu, digits: Number.isFinite(Number(digits)) ? Number(digits) : 5 });
      scheduleFlush(1200);
    }
    return added;
  }

  function scheduleFlush(delayMs) {
    if (flushTimer) return;
    flushTimer = setTimeout(() => { flushTimer = null; flushPendingNow(); }, Math.max(50, delayMs || 1200));
  }

  async function recomputePairMeta(db, pair, info) {
    if (useMemoryFallback || !db) {
      const arr = Array.from(memBars.values()).filter((x) => x.pair === pair).sort((a, b) => a.time - b.time);
      const rec = {
        pair, symbol: info.symbol, tf: info.tf, digits: info.digits || 5,
        count: arr.length, firstTime: arr.length ? arr[0].time : 0, lastTime: arr.length ? arr[arr.length - 1].time : 0,
        lastSavedAt: Date.now()
      };
      memMeta.set(pair, rec); metaCache.set(pair, rec);
      return rec;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(['bars', 'meta'], 'readwrite');
        const idx = tx.objectStore('bars').index('by_pair_time');
        const range = IDBKeyRange.bound([pair, 0], [pair, 9999999999]);
        let count = 0, firstTime = 0, lastTime = 0;
        const cReq = idx.count(range);
        cReq.onsuccess = () => {
          count = cReq.result || 0;
          const fReq = idx.openCursor(range, 'next');
          fReq.onsuccess = () => {
            if (fReq.result && fReq.result.value) firstTime = fReq.result.value.time;
            const lReq = idx.openCursor(range, 'prev');
            lReq.onsuccess = () => {
              if (lReq.result && lReq.result.value) lastTime = lReq.result.value.time;
              const rec = { pair, symbol: info.symbol, tf: info.tf, digits: info.digits || 5, count, firstTime, lastTime, lastSavedAt: Date.now() };
              tx.objectStore('meta').put(rec);
              metaCache.set(pair, rec);
              resolve(rec);
            };
            lReq.onerror = () => resolve(null);
          };
          fReq.onerror = () => resolve(null);
        };
        cReq.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async function flushPendingNow() {
    if (flushing || pendingWrites.size === 0) return 0;
    flushing = true;
    const batch = Array.from(pendingWrites.values());
    const pairs = Array.from(pendingPairsMeta.entries());
    pendingWrites.clear(); pendingPairsMeta.clear();

    try {
      const db = await openDb();
      if (useMemoryFallback || !db) {
        batch.forEach((rec) => memBars.set(rec.k, rec));
      } else {
        await new Promise((resolve) => {
          try {
            const tx = db.transaction('bars', 'readwrite');
            const st = tx.objectStore('bars');
            for (let i = 0; i < batch.length; i++) st.put(batch[i]);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch (_) { resolve(false); }
        });
      }
      for (let i = 0; i < pairs.length; i++) {
        await recomputePairMeta(db, pairs[i][0], pairs[i][1]);
      }
      emit('stats', getSummaryStats());
    } finally {
      flushing = false;
      if (pendingWrites.size > 0) scheduleFlush(400);
    }
    return batch.length;
  }

  async function getAllMeta() {
    const db = await openDb();
    if (useMemoryFallback || !db) {
      const list = Array.from(memMeta.values());
      list.forEach((m) => metaCache.set(m.pair, m));
      return list.sort((a, b) => (b.lastSavedAt || 0) - (a.lastSavedAt || 0));
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('meta', 'readonly');
        const req = tx.objectStore('meta').getAll();
        req.onsuccess = () => {
          const list = Array.isArray(req.result) ? req.result : [];
          metaCache.clear();
          list.forEach((m) => metaCache.set(m.pair, m));
          resolve(list.sort((a, b) => (b.lastSavedAt || 0) - (a.lastSavedAt || 0)));
        };
        req.onerror = () => resolve(Array.from(metaCache.values()));
      } catch (_) { resolve(Array.from(metaCache.values())); }
    });
  }

  async function getBarsForPair(symbol, tf, limitRecent) {
    const pair = pairKey(symbol, tf);
    const db = await openDb();
    if (useMemoryFallback || !db) {
      const arr = Array.from(memBars.values()).filter((x) => x.pair === pair).sort((a, b) => a.time - b.time)
        .map(({ time, open, high, low, close, volume, spread }) => ({ time, open, high, low, close, volume, spread }));
      return limitRecent > 0 && arr.length > limitRecent ? arr.slice(arr.length - limitRecent) : arr;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('bars', 'readonly');
        const idx = tx.objectStore('bars').index('by_pair_time');
        const range = IDBKeyRange.bound([pair, 0], [pair, 9999999999]);
        if (limitRecent > 0) {
          const out = [];
          const req = idx.openCursor(range, 'prev');
          req.onsuccess = () => {
            const cur = req.result;
            if (cur && out.length < limitRecent) {
              const v = cur.value;
              out.push({ time: v.time, open: v.open, high: v.high, low: v.low, close: v.close, volume: v.volume, spread: v.spread });
              cur.continue();
            } else {
              out.reverse();
              resolve(out);
            }
          };
          req.onerror = () => resolve([]);
        } else {
          const req = idx.getAll(range);
          req.onsuccess = () => {
            const raw = Array.isArray(req.result) ? req.result : [];
            resolve(raw.map((v) => ({ time: v.time, open: v.open, high: v.high, low: v.low, close: v.close, volume: v.volume, spread: v.spread })));
          };
          req.onerror = () => resolve([]);
        }
      } catch (_) { resolve([]); }
    });
  }

  async function deletePair(symbol, tf) {
    const pair = pairKey(symbol, tf);
    const db = await openDb();
    if (useMemoryFallback || !db) {
      Array.from(memBars.keys()).forEach((k) => { if (k.startsWith(`${pair}__`)) memBars.delete(k); });
      memMeta.delete(pair); metaCache.delete(pair);
      emit('stats', getSummaryStats());
      return true;
    }
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(['bars', 'meta'], 'readwrite');
        const idx = tx.objectStore('bars').index('by_pair');
        const req = idx.openCursor(IDBKeyRange.only(pair));
        req.onsuccess = () => { const cur = req.result; if (cur) { cur.delete(); cur.continue(); } };
        tx.objectStore('meta').delete(pair);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) { resolve(false); }
    });
    metaCache.delete(pair);
    emit('stats', getSummaryStats());
    return true;
  }

  // ---- RAM Sliding Window Hydration (60 FPS) ----
  function mergeAndSliceRam(storedBars, liveBars, maxRam) {
    const byTime = new Map();
    for (let i = 0; i < storedBars.length; i++) byTime.set(storedBars[i].time, storedBars[i]);
    for (let i = 0; i < liveBars.length; i++) {
      const nb = normalizeBar(liveBars[i]);
      if (nb) byTime.set(nb.time, nb);
    }
    const merged = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    return merged.length > maxRam ? merged.slice(merged.length - maxRam) : merged;
  }

  async function hydrateSecondaryPaneFromVault(paneId, symbol, tf, liveBars) {
    if (!prefs.hydrateOnLoad || !paneId || !symbol || !tf) return;
    const stored = await getBarsForPair(symbol, tf, prefs.ramWindow);
    if (!stored.length || stored.length <= (Array.isArray(liveBars) ? liveBars.length : 0)) return;
    const mc = getMultiCore(), rt = mc && mc.getPaneRuntime ? mc.getPaneRuntime(paneId) : null;
    if (!rt || String(rt.symbol || '').toUpperCase() !== String(symbol).toUpperCase() || String(rt.tf || '').toUpperCase() !== String(tf).toUpperCase()) return;
    const merged = mergeAndSliceRam(stored, rt.bars || liveBars || [], prefs.ramWindow);
    if (merged.length <= (rt.bars ? rt.bars.length : 0)) return;
    rt.bars.length = 0;
    for (let i = 0; i < merged.length; i++) rt.bars.push(merged[i]);
    try { if (rt.candleSeries) rt.candleSeries.setData(rt.bars); } catch (_) {}
    try { if (rt.volSeries) rt.volSeries.setData(rt.bars.map((b) => ({ time: b.time, value: b.volume || 0, color: b.close >= b.open ? 'rgba(34,197,94,0.32)' : 'rgba(239,68,68,0.32)' }))); } catch (_) {}
    try { if (window.SV5MT5MultiIndicators && window.SV5MT5MultiIndicators.recompilePane) window.SV5MT5MultiIndicators.recompilePane(paneId, true); } catch (_) {}
  }

  // ---- Simultaneous Preload & Fill Gap across ALL 8 windows (#1..#8) ----
  function getSelectedPreloadCount() {
    const sel = document.getElementById('sv5-live-preload-count');
    const v = sel ? Number(sel.value) : 300;
    return Math.max(50, Math.min(2000, Number.isFinite(v) && v > 0 ? v : 300));
  }

  function preloadAllSecondary(countOverride) {
    const mc = getMultiCore(), br = getMultiBridge();
    if (!mc || !br || !mc.getActivePaneIds) return 0;
    const count = Math.max(50, Math.min(2000, Number(countOverride) || getSelectedPreloadCount()));
    const ids = mc.getActivePaneIds();
    let sent = 0;
    ids.forEach((pid) => {
      const rt = mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
      if (!rt || !rt.symbol || !rt.tf) return;
      if (br.subscribePane(pid, rt.symbol, rt.tf, count)) sent += 1;
    });
    emit('action', { type: 'preload', count, panes: sent });
    return sent;
  }

  function fillGapAllSecondary() {
    const mc = getMultiCore(), br = getMultiBridge();
    if (!mc || !br || !mc.getActivePaneIds) return 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const ids = mc.getActivePaneIds();
    let sent = 0;
    ids.forEach((pid) => {
      const rt = mc.getPaneRuntime ? mc.getPaneRuntime(pid) : null;
      if (!rt || !rt.symbol || !rt.tf) return;
      const meta = metaCache.get(pairKey(rt.symbol, rt.tf));
      const lastT = (meta && meta.lastTime) || (rt.bars && rt.bars.length ? rt.bars[rt.bars.length - 1].time : 0);
      const sec = tfToSec(rt.tf);
      const estMissing = lastT > 0 ? Math.ceil((nowSec - lastT) / sec) + 40 : getSelectedPreloadCount();
      const count = Math.max(150, Math.min(2000, Math.max(estMissing, getSelectedPreloadCount())));
      if (br.subscribePane(pid, rt.symbol, rt.tf, count)) sent += 1;
    });
    emit('action', { type: 'fillgap', panes: sent });
    return sent;
  }

  function triggerAllWindowsAction(kind, countOverride) {
    const btnId = kind === 'fillgap' ? 'sv5-live-fillgap-btn' : 'sv5-live-preload-btn';
    const sel = document.getElementById('sv5-live-preload-count');
    if (kind === 'preload' && countOverride && sel) {
      const optExists = Array.from(sel.options || []).some((o) => Number(o.value) === Number(countOverride));
      if (optExists) sel.value = String(countOverride);
    }
    const btn = document.getElementById(btnId);
    if (btn && typeof btn.click === 'function') {
      btn.click(); // fires #1 native handler AND our hooked listener for #2..#8!
      return true;
    }
    return (kind === 'fillgap' ? fillGapAllSecondary() : preloadAllSecondary(countOverride)) > 0;
  }

  // ---- MT5 Native CSV Formatter & Disk Export ----
  function formatMt5Csv(bars, digits) {
    const d = Number.isFinite(Number(digits)) ? Number(digits) : 5;
    const pad2 = (n) => (n < 10 ? `0${n}` : `${n}`);
    const lines = ['<DATE>\t<TIME>\t<OPEN>\t<HIGH>\t<LOW>\t<CLOSE>\t<TICKVOL>\t<VOL>\t<SPREAD>'];
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], dt = new Date(b.time * 1000);
      const dateStr = `${dt.getUTCFullYear()}.${pad2(dt.getUTCMonth() + 1)}.${pad2(dt.getUTCDate())}`;
      const timeStr = `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
      lines.push(`${dateStr}\t${timeStr}\t${b.open.toFixed(d)}\t${b.high.toFixed(d)}\t${b.low.toFixed(d)}\t${b.close.toFixed(d)}\t${b.volume || 0}\t0\t${b.spread || 0}`);
    }
    return lines.join('\r\n') + '\r\n';
  }

  let diskDirHandle = null;
  async function connectDiskBackupFolder() {
    if (typeof window.showDirectoryPicker !== 'function') return { ok: false, error: 'Tu navegador no soporta showDirectoryPicker' };
    try {
      diskDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      emit('stats', getSummaryStats());
      return { ok: true, name: diskDirHandle.name || 'Carpeta local' };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Cancelado' };
    }
  }

  async function exportPairCsv(symbol, tf, toDiskFolder) {
    await flushPendingNow();
    const bars = await getBarsForPair(symbol, tf, 0);
    if (!bars.length) return { ok: false, count: 0 };
    const meta = metaCache.get(pairKey(symbol, tf));
    const csv = formatMt5Csv(bars, meta ? meta.digits : 5);
    const filename = `${String(symbol).toUpperCase()}_${String(tf).toUpperCase()}_SV5_MT5.csv`;
    if (toDiskFolder && diskDirHandle) {
      try {
        const fh = await diskDirHandle.getFileHandle(filename, { create: true });
        const wr = await fh.createWritable();
        await wr.write(csv);
        await wr.close();
        return { ok: true, count: bars.length, filename, mode: 'disk' };
      } catch (_) {}
    }
    try {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename;
      (document.body || document.documentElement).appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
    } catch (_) {}
    return { ok: true, count: bars.length, filename, mode: 'download' };
  }

  async function backupAllPairsToDisk() {
    if (!diskDirHandle) {
      const res = await connectDiskBackupFolder();
      if (!res.ok) return res;
    }
    const metas = await getAllMeta();
    let savedFiles = 0, totalBars = 0;
    for (let i = 0; i < metas.length; i++) {
      const r = await exportPairCsv(metas[i].symbol, metas[i].tf, true);
      if (r.ok) { savedFiles += 1; totalBars += r.count; }
    }
    return { ok: true, savedFiles, totalBars };
  }

  function getSummaryStats() {
    let pairs = 0, totalBars = 0;
    metaCache.forEach((m) => { if (m && m.count > 0) { pairs += 1; totalBars += m.count; } });
    return { pairs, totalBars, pending: pendingWrites.size, ramWindow: prefs.ramWindow, autoRecord: prefs.autoRecord, diskConnected: Boolean(diskDirHandle) };
  }

  // ---- Wiring to Toolbar, Primary Live (#1), and Multi-Combo (#2..#8) ----
  let wiredToolbar = false, wiredCore = false, wiredPrimary = false, waitTimer = null;
  const lastLiveSaveTs = new Map();

  function wireToolbarHooks() {
    if (wiredToolbar) return true;
    const preBtn = document.getElementById('sv5-live-preload-btn');
    const gapBtn = document.getElementById('sv5-live-fillgap-btn');
    if (!preBtn && !gapBtn) return false;
    wiredToolbar = true;
    if (preBtn) preBtn.addEventListener('click', () => { preloadAllSecondary(); });
    if (gapBtn) gapBtn.addEventListener('click', () => { fillGapAllSecondary(); });
    return true;
  }

  function wirePrimaryHooks() {
    if (wiredPrimary) return true;
    const live = getPrimaryLive(); if (!live || !live.on) return false;
    wiredPrimary = true;
    const savePrimary = () => {
      try {
        const st = live.getState ? live.getState() : null;
        const bars = live.getCandles ? live.getCandles() : [];
        if (st && st.symbol && st.tf && bars.length) queueBarsForSave(st.symbol, st.tf, bars, st.digits);
      } catch (_) {}
    };
    live.on('candles_changed', savePrimary);
    live.on('bar_closed', savePrimary);
    savePrimary();
    return true;
  }

  function wireMultiCoreHooks() {
    if (wiredCore) return true;
    const mc = getMultiCore(); if (!mc || !mc.on) return false;
    wiredCore = true;
    mc.on('pane_data', ({ paneId, symbol, tf, bars, digits }) => {
      if (symbol && tf && Array.isArray(bars) && bars.length) {
        queueBarsForSave(symbol, tf, bars, digits);
        hydrateSecondaryPaneFromVault(paneId, symbol, tf, bars);
      }
    });
    mc.on('pane_tick', ({ paneId, bar, bars, symbol, tf }) => {
      if (!symbol || !tf || !bar) return;
      const rt = mc.getPaneRuntime ? mc.getPaneRuntime(paneId) : null;
      const now = Date.now(), key = pairKey(symbol, tf);
      if (Array.isArray(bars) && bars.length >= 2) {
        const prev = bars[bars.length - 2];
        const prevT = lastLiveSaveTs.get(`c_${key}`) || 0;
        if (prev && prev.time > prevT) {
          lastLiveSaveTs.set(`c_${key}`, prev.time);
          queueBarsForSave(symbol, tf, [prev, bar], rt ? rt.digits : 5);
          return;
        }
      }
      if (now - (lastLiveSaveTs.get(`t_${key}`) || 0) >= 8000) {
        lastLiveSaveTs.set(`t_${key}`, now);
        queueBarsForSave(symbol, tf, [bar], rt ? rt.digits : 5);
      }
    });
    return true;
  }

  function init() {
    getAllMeta().then(() => emit('stats', getSummaryStats()));
    const tryWireAll = () => {
      const a = wireToolbarHooks(), b = wirePrimaryHooks(), c = wireMultiCoreHooks();
      if (a && b && c && waitTimer) { clearInterval(waitTimer); waitTimer = null; }
    };
    tryWireAll();
    if (!wiredToolbar || !wiredCore || !wiredPrimary) waitTimer = setInterval(tryWireAll, 400);
    window.addEventListener('beforeunload', () => { flushPendingNow(); });
    console.log('[SV5 L5-3 Core] Boveda Ilimitada Multi-Ventana + Precarga/Hueco 8x cargada (vL5-3.0).');
  }

  window.SV5MT5MultiStorageCore = {
    __loaded: true, version: 'L5-3.0', on, off,
    getPrefs: () => ({ ...prefs }),
    setRamWindow: (n) => { prefs.ramWindow = Math.max(300, Math.min(2500, Number(n) || 1500)); savePrefs(); emit('stats', getSummaryStats()); },
    setAutoRecord: (v) => { prefs.autoRecord = !!v; savePrefs(); emit('stats', getSummaryStats()); },
    queueBarsForSave, flushPendingNow, getAllMeta, getBarsForPair, deletePair,
    preloadAllSecondary, fillGapAllSecondary, triggerAllWindowsAction,
    formatMt5Csv, exportPairCsv, connectDiskBackupFolder, backupAllPairsToDisk, getSummaryStats
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();