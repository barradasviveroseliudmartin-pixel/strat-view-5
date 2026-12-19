// ============================================================================
// STRATVIEW-5 — MÓDULO L6-4 (2/4): MOTOR DE NOTICIAS, SESIONES Y HOOK 1:1 M4
// Archivo: modules/sv5-l64-news-core.js | Versión: vL6-4.1
// Interruptor real CON/SIN Noticias en compileAndRunStrategy + Auditoría A/B
// ============================================================================
(function (global) {
  'use strict';

  const VERSION = 'vL6-4.1', STORAGE_KEY = 'sv5_l64_news_prefs_v1';

  const SESSIONS = [
    { id: 'asia',     label: 'Asia',           range: '00–07 UTC', startH: 0,  endH: 7,  color: '#6366f1' },
    { id: 'london',   label: 'Londres',        range: '07–12 UTC', startH: 7,  endH: 12, color: '#10b981' },
    { id: 'overlap',  label: 'Overlap LON+NY', range: '12–16 UTC', startH: 12, endH: 16, color: '#a855f7' },
    { id: 'ny',       label: 'NY Tarde',       range: '16–21 UTC', startH: 16, endH: 21, color: '#f59e0b' },
    { id: 'rollover', label: 'Rollover',       range: '21–00 UTC', startH: 21, endH: 24, color: '#64748b' }
  ];

  const DAYS = [
    { id: 1, short: 'L', name: 'Lunes' }, { id: 2, short: 'M', name: 'Martes' },
    { id: 3, short: 'X', name: 'Miércoles' }, { id: 4, short: 'J', name: 'Jueves' }, { id: 5, short: 'V', name: 'Viernes' }
  ];

  const PRESETS = {
    FTMO_2:          { name: 'FTMO (±2m Alto)',      mode: 'WITHOUT_NEWS', preMinutes: 2,  postMinutes: 2,  impacts: { HIGH: true, MEDIUM: false, LOW: false }, sessionFilterEnabled: false },
    PROP_5:          { name: 'Prop Estricta (±5m)',  mode: 'WITHOUT_NEWS', preMinutes: 5,  postMinutes: 5,  impacts: { HIGH: true, MEDIUM: true,  LOW: false }, sessionFilterEnabled: false },
    CONSERVATIVE_15: { name: 'Conservador (±15m)',   mode: 'WITHOUT_NEWS', preMinutes: 15, postMinutes: 15, impacts: { HIGH: true, MEDIUM: false, LOW: false }, sessionFilterEnabled: false },
    MACRO_30:        { name: 'Macro Defensa (±30m)', mode: 'WITHOUT_NEWS', preMinutes: 30, postMinutes: 30, impacts: { HIGH: true, MEDIUM: false, LOW: false }, sessionFilterEnabled: false },
    KILLZONES:       { name: 'Killzones LON+NY',     mode: 'WITHOUT_NEWS', preMinutes: 15, postMinutes: 15, impacts: { HIGH: true, MEDIUM: false, LOW: false }, sessionFilterEnabled: true,
                       sessions: { asia: false, london: true, overlap: true, ny: true, rollover: false } }
  };

  const DEFAULT_CFG = {
    mode: 'WITH_NEWS', preset: 'CONSERVATIVE_15', preMinutes: 15, postMinutes: 15,
    impacts: { HIGH: true, MEDIUM: false, LOW: false },
    currencyScope: 'AUTO', customCurrencies: ['USD', 'EUR'], brokerOffsetHours: 0,
    sessionFilterEnabled: false,
    sessions: { asia: true, london: true, overlap: true, ny: true, rollover: true },
    days: { 1: true, 2: true, 3: true, 4: true, 5: true },
    showNewsOnChart: true, showSessionsOnChart: false
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  let _bypassHook = false;
  let _lastRunStats = { total: 0, allowed: 0, blockedNews: 0, blockedSession: 0, mode: 'WITH_NEWS', sessionFilter: false };
  const _listeners = new Set();

  function loadConfig() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return Object.assign(clone(DEFAULT_CFG), p, {
          impacts: Object.assign({}, DEFAULT_CFG.impacts, p.impacts || {}),
          sessions: Object.assign({}, DEFAULT_CFG.sessions, p.sessions || {}),
          days: Object.assign({}, DEFAULT_CFG.days, p.days || {})
        });
      }
    } catch (e) {}
    return clone(DEFAULT_CFG);
  }
  let _cfg = loadConfig();

  const saveConfig = () => { try { if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(_cfg)); } catch (e) {} };
  const emit = (reason) => _listeners.forEach((fn) => { try { fn(_cfg, reason || 'change'); } catch (e) {} });

  function setConfig(patch, reason) {
    if (patch.impacts) _cfg.impacts = Object.assign({}, _cfg.impacts, patch.impacts);
    if (patch.sessions) _cfg.sessions = Object.assign({}, _cfg.sessions, patch.sessions);
    if (patch.days) _cfg.days = Object.assign({}, _cfg.days, patch.days);
    for (const k of Object.keys(patch)) { if (k !== 'impacts' && k !== 'sessions' && k !== 'days') _cfg[k] = patch[k]; }
    saveConfig(); emit(reason || 'config'); return _cfg;
  }

  function applyPreset(key) {
    const p = PRESETS[key]; if (!p) return _cfg;
    const patch = clone(p); delete patch.name; patch.preset = key;
    return setConfig(patch, 'preset');
  }

  function detectActiveSymbol() {
    try {
      const el = global.document && global.document.querySelector('#symbolSelect');
      const txt = (el && el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent : (el ? el.value : '')) || '';
      const up = txt.toUpperCase();
      const fx = up.match(/\b(EUR|USD|GBP|JPY|CHF|CAD|AUD|NZD)(EUR|USD|GBP|JPY|CHF|CAD|AUD|NZD)\b/);
      if (fx) return { symbol: fx[0], currencies: [fx[1], fx[2]] };
      if (/XAU|GOLD|XAG|SILV|US30|NAS100|US100|USTEC|SPX|SP500|US500|BTC|ETH|WTI|USOIL/.test(up)) return { symbol: up.match(/[A-Z0-9]{3,7}/)?.[0] || 'USD', currencies: ['USD'] };
      if (/DAX|DE40|GER40|EU50/.test(up)) return { symbol: 'DE40', currencies: ['EUR'] };
      if (/UK100|FTSE/.test(up)) return { symbol: 'UK100', currencies: ['GBP'] };
      if (/JP225|NIKKEI/.test(up)) return { symbol: 'JP225', currencies: ['JPY'] };
    } catch (e) {}
    return { symbol: 'EURUSD', currencies: ['EUR', 'USD'] };
  }

  function getActiveCurrencies(cfg) {
    const c = cfg || _cfg;
    if (c.currencyScope === 'ALL') return new Set();
    if (c.currencyScope === 'CUSTOM') return new Set((c.customCurrencies || []).map((x) => String(x).toUpperCase()));
    return new Set(detectActiveSymbol().currencies);
  }

  function getSessionBucket(utcSec) {
    const h = new Date(utcSec * 1000).getUTCHours();
    return h < 7 ? 'asia' : (h < 12 ? 'london' : (h < 16 ? 'overlap' : (h < 21 ? 'ny' : 'rollover')));
  }

  const isBacktestFilterActive = (cfg) => { const c = cfg || _cfg; return c.mode === 'WITHOUT_NEWS' || !!c.sessionFilterEnabled; };
  const buildDbFilter = (cfg) => { const c = cfg || _cfg; return { impacts: c.impacts, currencies: getActiveCurrencies(c) }; };

  function evaluateBar(barTs, cfg) {
    const c = cfg || _cfg;
    if (!Number.isFinite(barTs)) return { ok: true };
    const utcSec = barTs - (Number(c.brokerOffsetHours) || 0) * 3600;
    if (c.sessionFilterEnabled) {
      const dow = new Date(utcSec * 1000).getUTCDay();
      if (dow >= 1 && dow <= 5 && c.days && !c.days[dow]) return { ok: false, reason: 'SESSION', bucket: 'day_' + dow };
      const bucket = getSessionBucket(utcSec);
      if (c.sessions && !c.sessions[bucket]) return { ok: false, reason: 'SESSION', bucket };
    }
    if (c.mode === 'WITHOUT_NEWS' && global.SV5M3NewsDB) {
      const ev = global.SV5M3NewsDB.findBlockingEvent(utcSec, Math.max(0, Number(c.preMinutes) || 0) * 60, Math.max(0, Number(c.postMinutes) || 0) * 60, buildDbFilter(c));
      if (ev) return { ok: false, reason: 'NEWS', event: ev };
    }
    return { ok: true };
  }

  function allowBarInCompile(idx, timeArr) {
    _lastRunStats.total++;
    const res = evaluateBar(timeArr && idx >= 0 && idx < timeArr.length ? timeArr[idx] : NaN, _cfg);
    if (res.ok) { _lastRunStats.allowed++; return true; }
    if (res.reason === 'NEWS') _lastRunStats.blockedNews++; else _lastRunStats.blockedSession++;
    return false;
  }

  function installBacktestHook() {
    if (typeof global.preprocessStrategyCode === 'function' && !global.preprocessStrategyCode.__sv5L64Hooked) {
      const origPre = global.preprocessStrategyCode;
      const wrappedPre = function () {
        const base = origPre.apply(this, arguments);
        if (_bypassHook || !isBacktestFilterActive(_cfg)) return base;
        _lastRunStats = { total: 0, allowed: 0, blockedNews: 0, blockedSession: 0, mode: _cfg.mode, sessionFilter: !!_cfg.sessionFilterEnabled };
        return [
          '(function(__sv5OrigStrat, __sv5OrigOrder){',
          '  const __sv5L64Ok = (i) => window.SV5M3NewsCore ? window.SV5M3NewsCore.allowBarInCompile(i, time) : true;',
          '  const strategy = {',
          '    long:  (i, tag) => __sv5L64Ok(i) && __sv5OrigStrat.long(i, tag),',
          '    short: (i, tag) => __sv5L64Ok(i) && __sv5OrigStrat.short(i, tag),',
          '    entry: (i, d, tag) => __sv5L64Ok(i) && __sv5OrigStrat.entry(i, d, tag),',
          '    exit:  (i, tag) => __sv5OrigStrat.exit(i, tag)',
          '  };',
          '  const OrderSend = (sym, cmd, vol, price, slip, sl, tp, comment, barIdx) => __sv5L64Ok(barIdx) && __sv5OrigOrder(sym, cmd, vol, price, slip, sl, tp, comment, barIdx);',
          base, '})(strategy, OrderSend);'
        ].join('\n');
      };
      wrappedPre.__sv5L64Hooked = true; global.preprocessStrategyCode = wrappedPre;
    }
    if (typeof global.compileAndRunStrategy === 'function' && !global.compileAndRunStrategy.__sv5L64Hooked) {
      const origCompile = global.compileAndRunStrategy;
      const wrappedCompile = function (silent) {
        const r = origCompile.apply(this, arguments);
        if (isBacktestFilterActive(_cfg)) {
          const st = _lastRunStats;
          if (!silent && typeof global.logToIdeConsole === 'function') {
            const tag = _cfg.mode === 'WITHOUT_NEWS' ? `SIN Noticias (±${_cfg.preMinutes}/${_cfg.postMinutes}m)` : 'Sesiones';
            global.logToIdeConsole(`🛡️ [L6-4 ${tag}] Bloqueadas: ${st.blockedNews} noticias, ${st.blockedSession} sesión | Permitidas: ${st.allowed}/${st.total}`, 'info');
          }
          emit('compile');
        }
        return r;
      };
      wrappedCompile.__sv5L64Hooked = true; global.compileAndRunStrategy = wrappedCompile;
    }
  }

  function getM4Candles() {
    try {
      const o = (typeof originalFullCandles !== 'undefined' && Array.isArray(originalFullCandles)) ? originalFullCandles : [];
      const r = (typeof rawMT5Candles !== 'undefined' && Array.isArray(rawMT5Candles)) ? rawMT5Candles : [];
      const a = (typeof allCandles !== 'undefined' && Array.isArray(allCandles)) ? allCandles : [];
      let best = a; if (o.length > best.length) best = o; if (r.length > best.length) best = r;
      return best;
    } catch (e) { return []; }
  }

  function readM3Params() {
    const val = (id, fb) => { const el = global.document && global.document.getElementById(id); const n = el ? parseFloat(el.value) : NaN; return Number.isFinite(n) ? n : fb; };
    const str = (id, fb) => { const el = global.document && global.document.getElementById(id); return el && el.value ? el.value : fb; };
    return { initialCapital: val('initial-capital-select', 10000), tp: val('inp-tp', 150), sl: val('inp-sl', 50), ts: val('inp-ts', 0), lots: val('inp-lots', 1.0), risk: str('inp-risk-mode', 'pct_1.0') };
  }

  function extractEditorSignals(candles) {
    const rawCode = global.document && global.document.getElementById('stratscript-editor') ? global.document.getElementById('stratscript-editor').value : '';
    const hasStratCall = /(?:strategy\s*\.\s*(?:long|short|entry)|OrderSend)\s*\(/.test(rawCode);
    if (rawCode && candles.length && hasStratCall) {
      let pre = rawCode;
      if (typeof global.preprocessStrategyCode === 'function') {
        _bypassHook = true; try { pre = global.preprocessStrategyCode(rawCode); } catch (e) { pre = rawCode; } finally { _bypassHook = false; }
      }
      const len = candles.length;
      const open = new Float64Array(len), high = new Float64Array(len), low = new Float64Array(len), close = new Float64Array(len), time = new Float64Array(len);
      for (let i = 0; i < len; i++) { open[i] = candles[i].open; high[i] = candles[i].high; low[i] = candles[i].low; close[i] = candles[i].close; time[i] = candles[i].time; }
      const ema = (p) => {
        const n = Math.max(1, p | 0), a = new Float64Array(len);
        if (n === 1) { a.set(close); return a; }
        a.fill(NaN); if (len < n) return a;
        let s = 0; for (let i = 0; i < n; i++) s += close[i];
        let prev = s / n; a[n - 1] = prev; const k = 2 / (n + 1);
        for (let i = n; i < len; i++) { prev = close[i] * k + prev * (1 - k); a[i] = prev; }
        return a;
      };
      const sma = (p) => { const a = new Float64Array(len); let s = 0; for (let i = 0; i < len; i++) { s += close[i]; if (i >= p) s -= close[i - p]; a[i] = i >= p - 1 ? s / p : NaN; } return a; };
      const rsi = (p) => { const a = new Float64Array(len).fill(50); let g = 0, l = 0; for (let i = 1; i < len; i++) { const d = close[i] - close[i - 1]; g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p; a[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return a; };
      const bb = (p, m) => { const mid = sma(p), up = new Float64Array(len), dn = new Float64Array(len); for (let i = p - 1; i < len; i++) { let v = 0; for (let j = i - p + 1; j <= i; j++) { const d = close[j] - mid[i]; v += d * d; } const sd = Math.sqrt(v / p); up[i] = mid[i] + m * sd; dn[i] = mid[i] - m * sd; } return { upper: up, middle: mid, lower: dn }; };
      const atr = (p) => { const a = new Float64Array(len); for (let i = 1; i < len; i++) { const tr = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1])); a[i] = i === 1 ? tr : (a[i - 1] * (p - 1) + tr) / p; } return a; };
      const map = new Map(), reg = (i, d) => { if (i >= 0 && i < len) map.set(i, (d === 'SHORT' || d === -1 || d === 'SELL') ? -1 : 1); };
      const strategy = { long: (i) => reg(i, 1), short: (i) => reg(i, -1), entry: (i, d) => reg(i, d), exit: () => {} };
      const OrderSend = (_s, cmd, _v, _p, _slp, _sl, _tp, _c, bi) => reg(bi, cmd);
      const crossover = (a, b, i) => i >= 1 && a[i - 1] <= (typeof b === 'number' ? b : b[i - 1]) && a[i] > (typeof b === 'number' ? b : b[i]);
      const crossunder = (a, b, i) => i >= 1 && a[i - 1] >= (typeof b === 'number' ? b : b[i - 1]) && a[i] < (typeof b === 'number' ? b : b[i]);
      try {
        const fn = new Function('bars', 'open', 'high', 'low', 'close', 'time', 'ema', 'sma', 'rsi', 'bb', 'iMA', 'iRSI', 'iBands', 'crossover', 'crossunder', 'strategy', 'OrderSend', 'LONG', 'SHORT', 'OP_BUY', 'OP_SELL', '_Symbol', 'Lots', 'TakeProfit', 'StopLoss', 'TrailingStop', 'Slippage', 'input', 'atr', 'atrMA', 'inSession', pre);
        const p = readM3Params();
        fn(candles, open, high, low, close, time, ema, sma, rsi, bb, ema, rsi, bb, crossover, crossunder, strategy, OrderSend, 'LONG', 'SHORT', 'LONG', 'SHORT', detectActiveSymbol().symbol, p.lots, p.tp, p.sl, p.ts, 1.2, (_d, def) => def, atr, atr, () => true);
        if (map.size > 0) return Array.from(map.entries()).sort((a, b) => a[0] - b[0]).map(([idx, dir]) => ({ idx, dir }));
      } catch (e) {}
    }
    if (global.SV5M3BotCreatorCore && typeof global.SV5M3BotCreatorCore.resolveSource === 'function') {
      try {
        const src = global.SV5M3BotCreatorCore.resolveSource();
        if (src && Array.isArray(src.signals) && src.signals.length) {
          return src.signals.map((s) => ({ idx: s.idx != null ? s.idx : (s.index != null ? s.index : s.barIndex), dir: (s.dir === -1 || s.dir === 'SHORT' || s.dir === 'SELL') ? -1 : 1 }))
            .filter((s) => Number.isFinite(s.idx) && s.idx >= 0 && s.idx < candles.length);
        }
      } catch (e) {}
    }
    return [];
  }

  // --- Simulador 1:1 M4 exacto (espejo bit-a-bit de SV5M3BotSim isM4Native) ---
  function resolveRiskFrac(riskMode) {
    if (!riskMode || riskMode === 'fixed') return 0;
    if (riskMode === 'pct') return 0.015;
    const n = parseFloat(String(riskMode).replace('pct_', ''));
    return Number.isFinite(n) && n > 0 ? n / 100 : 0.01;
  }

  function simulateM4(candles, signals, params) {
    const len = candles.length;
    if (!len) return { netUsd: 0, netPct: 0, pf: 0, maxDdPct: 0, winRate: 0, trades: 0, details: [] };
    const p = Object.assign({ initialCapital: 10000, sl: 50, tp: 150, ts: 0, lots: 1, risk: 'pct_1.0' }, params || {});
    const sim = global.SV5M3BotSim;
    const spec = (sim && typeof sim.detectInstrumentSpec === 'function') ? sim.detectInstrumentSpec(detectActiveSymbol().symbol, candles) : null;
    const refPrice = (spec && spec.refPrice) || candles[len - 1].close || 1;
    const pip = (spec && spec.pipSize) || (refPrice < 5 ? 0.0001 : (refPrice < 500 ? 0.01 : 1.0));
    const spreadPips = Number.isFinite(global.SV5_SIM_SPREAD_PIPS) ? global.SV5_SIM_SPREAD_PIPS : ((spec && spec.spreadPips) || (refPrice >= 500 ? 0.35 : 1.2));
    const simSpread = spreadPips * pip, slDist = Math.max(0.1, Number(p.sl) || 50) * pip;
    const tpDist = Math.max(0.1, Number(p.tp) || 150) * pip, trailDist = Math.max(0, Number(p.ts) || 0) * pip;
    const riskFrac = resolveRiskFrac(p.risk), initBal = Number(p.initialCapital) || 10000;

    const closeArr = new Float64Array(len);
    for (let i = 0; i < len; i++) closeArr[i] = candles[i].close;
    let ema200;
    if (sim && typeof sim.calcEMA200 === 'function') ema200 = sim.calcEMA200(closeArr);
    else { ema200 = new Float64Array(len); const k = 2 / 201; let prev = closeArr[0]; ema200[0] = prev; for (let i = 1; i < len; i++) { prev = (closeArr[i] - prev) * k + prev; ema200[i] = prev; } }

    const sigMap = new Int8Array(len);
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i]; if (!s) continue;
      const idx = (s.idx != null ? s.idx : (s.index != null ? s.index : s.barIndex)) | 0;
      const dir = s.dir > 0 ? 1 : (s.dir < 0 ? -1 : 0);
      if (dir && idx >= 0 && idx < len - 2 && !sigMap[idx]) sigMap[idx] = dir;
    }

    let balance = initBal, peakEq = initBal, maxDDPct = 0, grossWin = 0, grossLoss = 0, wins = 0, lastExitBar = -999, pos = null;
    const details = [];
    for (let i = 0; i < len; i++) {
      const c = candles[i];
      if (i > 0 && !pos) {
        const sigIdx = i - 1, dir = sigMap[sigIdx];
        if (dir && (sigIdx - lastExitBar) >= 6) {
          const e200 = ema200[sigIdx];
          if (isNaN(e200) || (dir === 1 ? closeArr[sigIdx] >= e200 : closeArr[sigIdx] <= e200)) {
            const entryPrice = dir === 1 ? (c.open + simSpread) : c.open;
            if (isFinite(entryPrice) && entryPrice > 0) {
              let size = (p.lots * (initBal / 100)) / refPrice;
              if (riskFrac > 0 && slDist > 0) size = (balance * riskFrac) / slDist;
              pos = { dir, entryPrice, size, slPrice: dir === 1 ? (entryPrice - slDist) : (entryPrice + slDist), tpPrice: dir === 1 ? (entryPrice + tpDist) : (entryPrice - tpDist), entryTime: c.time, entryIdx: i };
            }
          }
        }
      }
      if (pos) {
        let exitPrice = null;
        const h = c.high, l = c.low, askH = h + simSpread, askL = l + simSpread;
        if (pos.dir === 1) {
          if (l <= pos.slPrice) exitPrice = pos.slPrice;
          else if (h >= pos.tpPrice) exitPrice = pos.tpPrice;
          else if (trailDist > 0 && (h - pos.entryPrice) >= trailDist) { const tSL = Math.max(pos.entryPrice + 2 * pip, h - trailDist); if (tSL > pos.slPrice) pos.slPrice = tSL; }
        } else {
          if (askH >= pos.slPrice) exitPrice = pos.slPrice;
          else if (askL <= pos.tpPrice) exitPrice = pos.tpPrice;
          else if (trailDist > 0 && (pos.entryPrice - askL) >= trailDist) { const tSL = Math.min(pos.entryPrice - 2 * pip, askL + trailDist); if (tSL < pos.slPrice) pos.slPrice = tSL; }
        }
        if (exitPrice !== null) {
          const pnl = pos.dir === 1 ? (exitPrice - pos.entryPrice) * pos.size : (pos.entryPrice - exitPrice) * pos.size;
          balance = Math.max(10, balance + pnl);
          if (pnl >= 0) { grossWin += pnl; wins++; } else grossLoss += Math.abs(pnl);
          if (balance > peakEq) peakEq = balance;
          const dd = peakEq > 0 ? ((peakEq - balance) / peakEq) * 100 : 0;
          if (dd > maxDDPct) maxDDPct = dd;
          details.push({ entryIdx: pos.entryIdx, exitIdx: i, entryTime: pos.entryTime, dir: pos.dir, entry: pos.entryPrice, exit: exitPrice, pnl, balance });
          pos = null; lastExitBar = i;
        }
      }
    }
    const netUsd = balance - initBal;
    return { netUsd, netPct: (netUsd / initBal) * 100, pf: grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 9.99 : 0), maxDdPct: maxDDPct, winRate: details.length ? (wins / details.length) * 100 : 0, trades: details.length, details };
  }

  function runComparisonAB(candlesOpt, signalsOpt, paramsOpt, cfgOpt) {
    const c = cfgOpt || _cfg, candles = candlesOpt || getM4Candles(), params = paramsOpt || readM3Params();
    const baseSignals = signalsOpt || extractEditorSignals(candles);
    if (!candles.length || !baseSignals.length) return { ok: false, error: 'Sin velas o señales activas en el Editor M3.' };

    const withNews = simulateM4(candles, baseSignals, params);
    const filteredSigs = [], evalCfg = Object.assign(clone(c), { mode: 'WITHOUT_NEWS' });
    let blockedNews = 0, blockedSession = 0;
    for (let i = 0; i < baseSignals.length; i++) {
      const s = baseSignals[i], r = evaluateBar(candles[s.idx].time, evalCfg);
      if (r.ok) filteredSigs.push(s); else if (r.reason === 'NEWS') blockedNews++; else blockedSession++;
    }
    const withoutNews = simulateM4(candles, filteredSigs, params);

    const bySession = {}, byDay = {}, offSec = (Number(c.brokerOffsetHours) || 0) * 3600;
    SESSIONS.forEach((s) => { bySession[s.id] = { id: s.id, label: s.label, range: s.range, color: s.color, trades: 0, wins: 0, netUsd: 0, gWin: 0, gLoss: 0 }; });
    DAYS.forEach((d) => { byDay[d.id] = { id: d.id, short: d.short, name: d.name, trades: 0, wins: 0, netUsd: 0, gWin: 0, gLoss: 0 }; });

    for (const tr of withNews.details) {
      const utcSec = tr.entryTime - offSec, b = bySession[getSessionBucket(utcSec)];
      if (b) { b.trades++; b.netUsd += tr.pnl; if (tr.pnl >= 0) { b.wins++; b.gWin += tr.pnl; } else b.gLoss += Math.abs(tr.pnl); }
      const db = byDay[new Date(utcSec * 1000).getUTCDay()];
      if (db) { db.trades++; db.netUsd += tr.pnl; if (tr.pnl >= 0) { db.wins++; db.gWin += tr.pnl; } else db.gLoss += Math.abs(tr.pnl); }
    }
    const fin = (obj) => Object.values(obj).map((x) => Object.assign(x, { winRate: x.trades ? (x.wins / x.trades) * 100 : 0, pf: x.gLoss > 0 ? x.gWin / x.gLoss : (x.gWin > 0 ? 9.99 : 0), netPct: (x.netUsd / params.initialCapital) * 100 }));

    return {
      ok: true, candlesCount: candles.length, totalSignals: baseSignals.length,
      blockedNews, blockedSession, keptSignals: filteredSigs.length, withNews, withoutNews,
      delta: { netPct: withoutNews.netPct - withNews.netPct, pf: withoutNews.pf - withNews.pf, ddPct: withoutNews.maxDdPct - withNews.maxDdPct, trades: withoutNews.trades - withNews.trades },
      sessions: fin(bySession), days: fin(byDay)
    };
  }

  installBacktestHook();

  global.SV5M3NewsCore = {
    VERSION, SESSIONS, DAYS, PRESETS, DEFAULT_CFG,
    getConfig: () => _cfg, setConfig, applyPreset, getLastRunStats: () => _lastRunStats,
    detectActiveSymbol, getActiveCurrencies, getSessionBucket, isBacktestFilterActive, buildDbFilter,
    evaluateBar, allowBarInCompile, installBacktestHook, getM4Candles, readM3Params,
    extractEditorSignals, simulateM4, runComparisonAB,
    onChange: (fn) => { _listeners.add(fn); return () => _listeners.delete(fn); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
// FIN sv5-l64-news-core.js