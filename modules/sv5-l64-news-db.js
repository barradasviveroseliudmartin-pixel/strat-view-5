// ============================================================================
// STRATVIEW-5 — MÓDULO L6-4 (1/4): CALENDARIO ECONÓMICO HISTÓRICO & INDEXEDDB
// Archivo: modules/sv5-l64-news-db.js | Versión: vL6-4.0
// Base 2023–2026 offline + Importador CSV/JSON + Script MT5 CalendarValueHistory
// ============================================================================
(function (global) {
  'use strict';

  const VERSION = 'vL6-4.0';
  const DB_NAME = 'sv5_l64_news_calendar_db_v1';
  const STORE = 'events';
  let _events = [], _ready = false, _initPromise = null;
  const _listeners = new Set();

  const utcTs = (y, m, d, hh, mm) => Math.floor(Date.UTC(y, m - 1, d, hh || 0, mm || 0, 0) / 1000);
  const nthDow = (y, m, dow, n) => 1 + ((dow - new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 7) % 7) + (n - 1) * 7;
  const lastDow = (y, m, dow) => {
    const ld = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return ld - ((new Date(Date.UTC(y, m - 1, ld)).getUTCDay() - dow + 7) % 7);
  };
  const firstBiz = (y, m) => {
    for (let d = 1; d <= 5; d++) {
      if (m === 1 && d === 1) continue;
      const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (w >= 1 && w <= 5) return d;
    }
    return 2;
  };
  const lastBiz = (y, m) => {
    const ld = new Date(Date.UTC(y, m, 0)).getUTCDate();
    for (let d = ld; d >= ld - 4; d--) {
      const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (w >= 1 && w <= 5) return d;
    }
    return ld;
  };
  const nearBiz = (y, m, d) => { const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return w === 6 ? d + 2 : (w === 0 ? d + 1 : d); };
  const isUsDst = (y, m, d) => {
    const c = utcTs(y, m, d, 12, 0);
    return c >= utcTs(y, 3, nthDow(y, 3, 0, 2), 7, 0) && c < utcTs(y, 11, nthDow(y, 11, 0, 1), 6, 0);
  };
  const isEuDst = (y, m, d) => {
    const c = utcTs(y, m, d, 12, 0);
    return c >= utcTs(y, 3, lastDow(y, 3, 0), 1, 0) && c < utcTs(y, 10, lastDow(y, 10, 0), 1, 0);
  };

  function normalizeImpact(raw) {
    const s = String(raw == null ? 'MEDIUM' : raw).trim().toUpperCase();
    if (s === '3' || s.startsWith('HI') || s.startsWith('AL') || s === 'RED' || s === '***' || s === 'CRITICAL') return 'HIGH';
    if (s === '1' || s.startsWith('LO') || s.startsWith('BA') || s === 'YELLOW' || s === '*') return 'LOW';
    return 'MEDIUM';
  }

  function makeShort(title, cur) {
    const t = String(title || '').toUpperCase();
    if (t.includes('NON-FARM') || t.includes('NONFARM') || t.includes('NFP')) return 'NFP';
    if (t.includes('FOMC') && t.includes('PRESS')) return 'FOMC-PC';
    if (t.includes('FOMC') || t.includes('FED INTEREST') || t.includes('FEDERAL FUNDS')) return 'FOMC';
    if (t.includes('CORE PCE') || t.includes('PCE PRICE')) return 'PCE';
    if (t.includes('CPI')) return (cur ? cur + ' ' : '') + 'CPI';
    if (t.includes('ECB') && t.includes('PRESS')) return 'ECB-PC';
    if (t.includes('ECB')) return 'ECB';
    if (t.includes('BOE') || t.includes('BANK OF ENGLAND')) return 'BoE';
    if (t.includes('BOJ') || t.includes('BANK OF JAPAN')) return 'BoJ';
    if (t.includes('RBA')) return 'RBA';
    if (t.includes('SNB')) return 'SNB';
    if (t.includes('BOC')) return 'BoC';
    if (t.includes('ISM')) return 'ISM';
    if (t.includes('GDP')) return 'GDP';
    if (t.includes('RETAIL')) return 'RETAIL';
    if (t.includes('ZEW')) return 'ZEW';
    if (t.includes('EMPLOY')) return 'EMP';
    if (t.includes('PMI')) return 'PMI';
    return String(title || 'NEWS').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 10).toUpperCase() || 'NEWS';
  }

  function makeEvent(time, currency, impact, title, source, extra) {
    const cur = String(currency || 'USD').trim().toUpperCase().slice(0, 5);
    const imp = normalizeImpact(impact);
    const ttl = String(title || 'Economic Event').trim().slice(0, 110);
    const slug = ttl.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18);
    return Object.assign({
      id: cur + '_' + Math.round(time / 300) + '_' + slug,
      time: Math.floor(time), currency: cur, impact: imp,
      title: ttl, short: makeShort(ttl, cur), source: source || 'BASE_2023_2026'
    }, extra || {});
  }

  function dedupeAndSort(list) {
    const map = new Map();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e || !Number.isFinite(e.time) || e.time <= 0) continue;
      const prev = map.get(e.id);
      if (!prev || (prev.source === 'BASE_2023_2026' && e.source !== 'BASE_2023_2026')) map.set(e.id, e);
    }
    return Array.from(map.values()).sort((a, b) => a.time - b.time);
  }

  // --- Paquete Histórico Base Offline 2023–2026 (Bancos Centrales + Macro DST exacto) ---
  function buildBaseCalendar2023To2026() {
    const out = [];
    const push = (y, m, d, hh, mm, cur, imp, ttl) => out.push(makeEvent(utcTs(y, m, d, hh, mm), cur, imp, ttl, 'BASE_2023_2026'));

    const FOMC = [
      [2023,2,1],[2023,3,22],[2023,5,3],[2023,6,14],[2023,7,26],[2023,9,20],[2023,11,1],[2023,12,13],
      [2024,1,31],[2024,3,20],[2024,5,1],[2024,6,12],[2024,7,31],[2024,9,18],[2024,11,7],[2024,12,18],
      [2025,1,29],[2025,3,19],[2025,5,7],[2025,6,18],[2025,7,30],[2025,9,17],[2025,10,29],[2025,12,10],
      [2026,1,28],[2026,3,18],[2026,4,29],[2026,6,17],[2026,7,29],[2026,9,16],[2026,10,28],[2026,12,9]
    ];
    for (const [y, m, d] of FOMC) {
      const h = isUsDst(y, m, d) ? 18 : 19;
      push(y, m, d, h, 0, 'USD', 'HIGH', 'FOMC Interest Rate Decision');
      push(y, m, d, h, 30, 'USD', 'HIGH', 'FOMC Press Conference');
    }

    const ECB = [
      [2023,2,2],[2023,3,16],[2023,5,4],[2023,6,15],[2023,7,27],[2023,9,14],[2023,10,26],[2023,12,14],
      [2024,1,25],[2024,3,7],[2024,4,11],[2024,6,6],[2024,7,18],[2024,9,12],[2024,10,17],[2024,12,12],
      [2025,1,30],[2025,3,6],[2025,4,17],[2025,6,5],[2025,7,24],[2025,9,11],[2025,10,30],[2025,12,18],
      [2026,2,5],[2026,3,19],[2026,4,30],[2026,6,11],[2026,7,23],[2026,9,10],[2026,10,29],[2026,12,17]
    ];
    for (const [y, m, d] of ECB) {
      const h = isEuDst(y, m, d) ? 12 : 13;
      push(y, m, d, h, 15, 'EUR', 'HIGH', 'ECB Interest Rate Decision');
      push(y, m, d, h, 45, 'EUR', 'HIGH', 'ECB Press Conference');
    }

    const BOE = [
      [2023,2,2],[2023,3,23],[2023,5,11],[2023,6,22],[2023,8,3],[2023,9,21],[2023,11,2],[2023,12,14],
      [2024,2,1],[2024,3,21],[2024,5,9],[2024,6,20],[2024,8,1],[2024,9,19],[2024,11,7],[2024,12,19],
      [2025,2,6],[2025,3,20],[2025,5,8],[2025,6,19],[2025,8,7],[2025,9,18],[2025,11,6],[2025,12,18],
      [2026,2,5],[2026,3,19],[2026,5,7],[2026,6,18],[2026,8,6],[2026,9,17],[2026,11,5],[2026,12,17]
    ];
    for (const [y, m, d] of BOE) push(y, m, d, isEuDst(y, m, d) ? 11 : 12, 0, 'GBP', 'HIGH', 'BoE Official Bank Rate');

    const BOJ = [
      [2023,1,18],[2023,3,10],[2023,4,28],[2023,6,16],[2023,7,28],[2023,9,22],[2023,10,31],[2023,12,19],
      [2024,1,23],[2024,3,19],[2024,4,26],[2024,6,14],[2024,7,31],[2024,9,20],[2024,10,31],[2024,12,19],
      [2025,1,24],[2025,3,19],[2025,5,1],[2025,6,17],[2025,7,31],[2025,9,19],[2025,10,30],[2025,12,19],
      [2026,1,23],[2026,3,19],[2026,4,28],[2026,6,16],[2026,7,31],[2026,9,18],[2026,10,30],[2026,12,18]
    ];
    for (const [y, m, d] of BOJ) push(y, m, d, 3, 0, 'JPY', 'HIGH', 'BoJ Monetary Policy Rate');

    for (let y = 2023; y <= 2026; y++) {
      for (let m = 1; m <= 12; m++) {
        let nfp = nthDow(y, m, 5, 1); if (m === 1 && nfp === 1) nfp = 8;
        const hNfp = isUsDst(y, m, nfp) ? 12 : 13;
        push(y, m, nfp, hNfp, 30, 'USD', 'HIGH', 'US Non-Farm Payrolls (NFP)');
        push(y, m, nfp, hNfp, 30, 'CAD', 'HIGH', 'Canada Employment Change');
        const cpi = nthDow(y, m, 3, 2);
        push(y, m, cpi, isUsDst(y, m, cpi) ? 12 : 13, 30, 'USD', 'HIGH', 'US CPI & Core CPI YoY');
        const pce = lastDow(y, m, 5);
        push(y, m, pce, isUsDst(y, m, pce) ? 12 : 13, 30, 'USD', 'HIGH', 'US Core PCE Price Index');
        const ism = firstBiz(y, m);
        push(y, m, ism, isUsDst(y, m, ism) ? 14 : 15, 0, 'USD', 'HIGH', 'US ISM Manufacturing PMI');
        const ret = nearBiz(y, m, 15);
        push(y, m, ret, isUsDst(y, m, ret) ? 12 : 13, 30, 'USD', 'MEDIUM', 'US Retail Sales MoM');
        if (m === 1 || m === 4 || m === 7 || m === 10) {
          const gdp = lastDow(y, m, 4);
          push(y, m, gdp, isUsDst(y, m, gdp) ? 12 : 13, 30, 'USD', 'HIGH', 'US GDP Advance QoQ');
        }
        const euCpi = lastBiz(y, m), zew = nthDow(y, m, 2, 2), ukCpi = nthDow(y, m, 3, 3);
        push(y, m, euCpi, isEuDst(y, m, euCpi) ? 9 : 10, 0, 'EUR', 'HIGH', 'Eurozone CPI Flash YoY');
        push(y, m, zew, isEuDst(y, m, zew) ? 9 : 10, 0, 'EUR', 'MEDIUM', 'Germany ZEW Economic Sentiment');
        push(y, m, ukCpi, isEuDst(y, m, ukCpi) ? 6 : 7, 0, 'GBP', 'HIGH', 'UK CPI Inflation YoY');
        push(y, m, Math.max(1, nthDow(y, m, 5, 3) - 1), 23, 30, 'JPY', 'MEDIUM', 'Japan National CPI YoY');
        if (m >= 2) push(y, m, nthDow(y, m, 2, 1), 3, 30, 'AUD', 'HIGH', 'RBA Cash Rate Decision');
        if (m % 3 === 0) { const snb = nthDow(y, m, 4, 3); push(y, m, snb, isEuDst(y, m, snb) ? 7 : 8, 30, 'CHF', 'HIGH', 'SNB Policy Rate Decision'); }
      }
    }
    return dedupeAndSort(out);
  }

  // --- IndexedDB ---
  function openDB() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('time', 'time', { unique: false });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }
  async function idbReadAll() {
    const db = await openDB(); if (!db) return null;
    return new Promise((r) => {
      try { const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll(); req.onsuccess = () => r(req.result || []); req.onerror = () => r(null); }
      catch (e) { r(null); }
    });
  }
  async function idbWriteAll(events) {
    const db = await openDB(); if (!db) return false;
    return new Promise((r) => {
      try {
        const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
        st.clear(); for (let i = 0; i < events.length; i++) st.put(events[i]);
        tx.oncomplete = () => r(true); tx.onerror = () => r(false);
      } catch (e) { r(false); }
    });
  }

  const notify = () => _listeners.forEach((fn) => { try { fn(_events); } catch (e) {} });
  async function init() {
    if (_ready) return _events;
    if (_initPromise) return _initPromise;
    _initPromise = (async () => {
      const stored = await idbReadAll();
      if (stored && stored.length > 0) _events = dedupeAndSort(stored);
      else { _events = buildBaseCalendar2023To2026(); await idbWriteAll(_events); }
      _ready = true; notify(); return _events;
    })();
    return _initPromise;
  }
  _events = buildBaseCalendar2023To2026();

  // --- Parser Universal CSV / JSON (MT5 / ForexFactory / Investing) ---
  function parseDateTimeToUtc(dateStr, timeStr, tzOffsetHours) {
    const raw = (String(dateStr || '').trim() + ' ' + String(timeStr || '').trim()).trim();
    if (!raw) return NaN;
    if (/^\d{9,13}$/.test(raw)) {
      const n = Number(raw);
      return (n > 1e11 ? Math.floor(n / 1000) : Math.floor(n)) - (Number(tzOffsetHours) || 0) * 3600;
    }
    const clean = raw.replace(/\./g, '-').replace(/\//g, '-').replace('T', ' ').replace('Z', '');
    let ts = NaN, m = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) ts = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 1000;
    else {
      m = clean.match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
      if (m) ts = Date.UTC(+m[3], +m[1] - 1, +m[2], +(m[4] || 0), +(m[5] || 0), 0) / 1000;
      else { const p = Date.parse(raw); if (Number.isFinite(p)) ts = p / 1000; }
    }
    return Number.isFinite(ts) ? Math.floor(ts - (Number(tzOffsetHours) || 0) * 3600) : NaN;
  }

  function parseImportText(text, opts) {
    const tzOff = Number((opts || {}).tzOffsetHours) || 0, trimmed = String(text || '').trim();
    if (!trimmed) return { events: [], errors: 0, format: 'EMPTY' };
    if (trimmed[0] === '[' || trimmed[0] === '{') {
      const parsed = JSON.parse(trimmed), arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.events) ? parsed.events : []);
      const out = []; let errors = 0;
      for (const r of arr) {
        const ts = typeof r.time === 'number'
          ? (r.time > 1e11 ? Math.floor(r.time / 1000) : Math.floor(r.time)) - tzOff * 3600
          : parseDateTimeToUtc(r.date || r.time || r.datetime, r.hour || '', tzOff);
        if (!Number.isFinite(ts)) { errors++; continue; }
        out.push(makeEvent(ts, r.currency || r.ccy || 'USD', r.impact || r.importance || 'MEDIUM', r.title || r.event || r.name || 'News', 'JSON', {
          actual: r.actual || '', forecast: r.forecast || '', previous: r.previous || ''
        }));
      }
      return { events: dedupeAndSort(out), errors, format: 'JSON' };
    }
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { events: [], errors: 1, format: 'CSV' };
    const sep = lines[0].includes(';') ? ';' : (lines[0].includes('\t') ? '\t' : ',');
    const cols = lines[0].split(sep).map((c) => c.replace(/^"|"$/g, '').trim().toLowerCase());
    const idxOf = (re, fb) => { const k = cols.findIndex((c) => re.test(c)); return k >= 0 ? k : fb; };
    const iTime = idxOf(/time|datetime|timestamp|fecha_hora/, 0), iDate = idxOf(/^date$|^fecha$/, -1);
    const iHour = idxOf(/^hour$|^hora$|^time_only$/, -1), iCur = idxOf(/curr|ccy|divisa|country|moneda/, 1);
    const iImp = idxOf(/imp|importan|impacto|level|nivel/, 2), iTitle = idxOf(/title|event|name|nombre|noticia/, 3);
    const iAct = idxOf(/actual/, -1), iFor = idxOf(/forecast|estim/, -1), iPrev = idxOf(/prev|anter/, -1);
    const out = []; let errors = 0;
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split(sep).map((v) => v.replace(/^"|"$/g, '').trim());
      const ts = iDate >= 0 ? parseDateTimeToUtc(c[iDate], iHour >= 0 ? c[iHour] : '', tzOff) : parseDateTimeToUtc(c[iTime], '', tzOff);
      if (!Number.isFinite(ts)) { errors++; continue; }
      const extra = {};
      if (iAct >= 0 && c[iAct]) extra.actual = c[iAct];
      if (iFor >= 0 && c[iFor]) extra.forecast = c[iFor];
      if (iPrev >= 0 && c[iPrev]) extra.previous = c[iPrev];
      out.push(makeEvent(ts, c[iCur] || 'USD', c[iImp] || 'MEDIUM', c[iTitle] || 'News Event', 'MT5_CSV', extra));
    }
    return { events: dedupeAndSort(out), errors, format: 'CSV' };
  }

  async function importEvents(newEvents, replace) {
    _events = dedupeAndSort(replace ? newEvents : _events.concat(newEvents));
    _ready = true; await idbWriteAll(_events); notify();
    return { total: _events.length, imported: newEvents.length };
  }
  async function resetToBase() {
    _events = buildBaseCalendar2023To2026(); _ready = true; await idbWriteAll(_events); notify();
    return _events.length;
  }

  // --- Búsqueda Binaria O(log N) ---
  function lowerBound(ts) {
    let lo = 0, hi = _events.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (_events[mid].time < ts) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function matchFilter(ev, f) {
    if (!f) return true;
    if (f.impacts && !f.impacts[ev.impact]) return false;
    if (f.currencies && f.currencies.size > 0 && !f.currencies.has(ev.currency)) return false;
    if (f.search && !(ev.title.toLowerCase().includes(f.search) || ev.currency.toLowerCase().includes(f.search))) return false;
    return true;
  }
  function getEventsInRange(tMin, tMax, filter) {
    const res = [];
    for (let i = lowerBound(tMin); i < _events.length; i++) {
      const ev = _events[i]; if (ev.time > tMax) break;
      if (matchFilter(ev, filter)) res.push(ev);
    }
    return res;
  }
  function findBlockingEvent(ts, preSec, postSec, filter) {
    const hiTs = ts + preSec;
    for (let i = lowerBound(ts - postSec); i < _events.length; i++) {
      const ev = _events[i]; if (ev.time > hiTs) break;
      if (matchFilter(ev, filter)) return ev;
    }
    return null;
  }
  function getStats() {
    const byImpact = { HIGH: 0, MEDIUM: 0, LOW: 0 }, byYear = {}, byCurrency = {}, sources = {};
    for (let i = 0; i < _events.length; i++) {
      const e = _events[i], y = new Date(e.time * 1000).getUTCFullYear();
      byImpact[e.impact] = (byImpact[e.impact] || 0) + 1;
      byYear[y] = (byYear[y] || 0) + 1;
      byCurrency[e.currency] = (byCurrency[e.currency] || 0) + 1;
      sources[e.source] = (sources[e.source] || 0) + 1;
    }
    return { total: _events.length, byImpact, byYear, byCurrency, sources, minTime: _events[0]?.time || 0, maxTime: _events[_events.length - 1]?.time || 0 };
  }

  function getMT5ExporterScript() {
    return [
      '//+------------------------------------------------------------------+',
      '//| SV5_Export_News_Calendar.mq5 — Exportador Calendario MT5 -> SV5  |',
      '//| Copia en MQL5/Scripts/, compila (F7) y arrastra a cualquier chart. |',
      '//| Genera: MQL5/Files/SV5_MT5_Calendar_2023_2026.csv (UTC exacto)   |',
      '//+------------------------------------------------------------------+',
      '#property script_show_inputs',
      'input datetime InpDateFrom = D\'2023.01.01 00:00\';',
      'input datetime InpDateTo   = D\'2026.12.31 23:59\';',
      'input int      InpBrokerGmtOffsetHours = 2;',
      'input string   InpOutFile  = "SV5_MT5_Calendar_2023_2026.csv";',
      'string ImpToStr(ENUM_CALENDAR_EVENT_IMPORTANCE i){ return i==CALENDAR_IMPORTANCE_HIGH?"HIGH":(i==CALENDAR_IMPORTANCE_MODERATE?"MEDIUM":"LOW"); }',
      'void OnStart() {',
      '  MqlCalendarValue vals[]; int total = CalendarValueHistory(vals, InpDateFrom, InpDateTo);',
      '  if(total <= 0) { Print("Sin datos calendario MT5. Err=", GetLastError()); return; }',
      '  int h = FileOpen(InpOutFile, FILE_WRITE|FILE_CSV|FILE_ANSI, \';\');',
      '  if(h == INVALID_HANDLE) { Print("Error creando archivo: ", GetLastError()); return; }',
      '  FileWrite(h, "time_utc", "currency", "impact", "title", "actual", "forecast", "previous");',
      '  int written = 0;',
      '  for(int i = 0; i < total; i++) {',
      '    MqlCalendarEvent ev; MqlCalendarCountry co;',
      '    if(!CalendarEventById(vals[i].event_id, ev) || !CalendarCountryById(ev.country_id, co)) continue;',
      '    if(ev.importance == CALENDAR_IMPORTANCE_NONE) continue;',
      '    datetime utc = vals[i].time - InpBrokerGmtOffsetHours * 3600;',
      '    string nm = ev.name; StringReplace(nm, ";", ",");',
      '    FileWrite(h, TimeToString(utc, TIME_DATE|TIME_MINUTES), co.currency, ImpToStr(ev.importance),',
      '      nm, DoubleToString(vals[i].GetActualValue(), 2), DoubleToString(vals[i].GetForecastValue(), 2), DoubleToString(vals[i].GetPreviousValue(), 2));',
      '    written++;',
      '  }',
      '  FileClose(h); Print("SV5 Exportado OK: ", written, " eventos -> MQL5/Files/", InpOutFile);',
      '}'
    ].join('\n');
  }

  global.SV5M3NewsDB = {
    VERSION, init, getAll: () => _events, getStats, getEventsInRange, findBlockingEvent,
    parseImportText, importEvents, resetToBase, buildBaseCalendar2023To2026,
    getMT5ExporterScript, normalizeImpact,
    onChange: (fn) => { _listeners.add(fn); return () => _listeners.delete(fn); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l64-news-db.js