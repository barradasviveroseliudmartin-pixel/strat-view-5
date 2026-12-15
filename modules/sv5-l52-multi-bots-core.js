/* ============================================================================
 * STRATVIEW-5 — FASE L5 / PASO L5-2 (BLOQUE 1/2): MOTOR BOTS PAPER LIVE (#2..#8)
 * Archivo: modules/sv5-l52-multi-bots-core.js (vL5-2.0)
 * Compilador StratScript 0-Lookahead, calculo real pips/lotes/PnL (FX/JPY/XAU),
 * Pre-Sim historica + evaluacion Live tick-a-tick + Trailing Stop + persistencia.
 * 0% CPU en ventanas sin bots montados.
 * ============================================================================ */
(function () {
  'use strict';
  if (window.SV5MT5MultiBotsCore && window.SV5MT5MultiBotsCore.__loaded) return;

  const PREFS_KEY = 'sv5_l52_multi_bots_v1';
  const VAULT_KEY = 'sv5_m3_bot_vault_v1';

  const getCore = () => window.SV5MT5MultiCore || null;

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') {
        return {
          panes: (p.panes && typeof p.panes === 'object') ? p.panes : {},
          showLines: (p.showLines && typeof p.showLines === 'object') ? p.showLines : {},
          defaultMode: p.defaultMode === 'live' ? 'live' : 'presim'
        };
      }
    } catch (_) {}
    return { panes: {}, showLines: {}, defaultMode: 'presim' };
  }
  const prefs = loadPrefs();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {} };
  const isShowLines = (pid) => prefs.showLines[pid] !== false;
  const setShowLines = (pid, v) => { prefs.showLines[pid] = !!v; savePrefs(); emit('visuals', { paneId: pid }); };
  const getDefaultMode = () => prefs.defaultMode;
  const setDefaultMode = (m) => { prefs.defaultMode = m === 'live' ? 'live' : 'presim'; savePrefs(); };

  const listeners = new Map();
  const on = (ev, fn) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); };
  const off = (ev, fn) => { const s = listeners.get(ev); if (s) s.delete(fn); };
  const emit = (ev, data) => { const s = listeners.get(ev); if (s) s.forEach((fn) => { try { fn(data); } catch (_) {} }); };

  function getSymbolSpec(symbol, digits) {
    const s = String(symbol || 'EURUSD').toUpperCase();
    const d = Number.isFinite(Number(digits)) ? Number(digits) : (s.includes('JPY') ? 3 : (s.includes('XAU') || s.includes('GOLD') || s.includes('XAG') ? 2 : 5));
    if (s.includes('JPY')) return { pipUnit: 0.01, point: Math.pow(10, -d), contractSize: 100000, isJpy: true, digits: d };
    if (s.includes('XAU') || s.includes('GOLD')) return { pipUnit: 0.1, point: 0.01, contractSize: 100, isJpy: false, digits: d };
    if (s.includes('XAG') || s.includes('SILVER')) return { pipUnit: 0.01, point: 0.001, contractSize: 5000, isJpy: false, digits: d };
    if (/BTC|ETH|US30|NAS|SPX|GER|NDX/.test(s)) return { pipUnit: 1.0, point: Math.pow(10, -Math.min(d, 2)), contractSize: 1, isJpy: false, digits: d };
    return { pipUnit: 0.0001, point: Math.pow(10, -d), contractSize: 100000, isJpy: false, digits: d };
  }

  function calcUnits(balance, cfg, spec, price) {
    const riskStr = String(cfg.risk || 'pct_1.0'), slPips = +cfg.sl || 0, lots = Math.max(0.01, +cfg.lots || 0.1);
    if (riskStr.startsWith('pct_') && slPips > 0) {
      const pct = Math.max(0.1, Math.min(20, parseFloat(riskStr.slice(4)) || 1.0));
      const riskUsd = Math.max(10, balance * (pct / 100));
      const usdPerPip = spec.isJpy ? (spec.pipUnit / Math.max(1, price)) : spec.pipUnit;
      return Math.max(spec.contractSize * 0.01, Math.min(spec.contractSize * 50, riskUsd / Math.max(1e-9, slPips * usdPerPip)));
    }
    return lots * spec.contractSize;
  }

  function calcPnlUsd(dir, entryPrice, exitPrice, units, spec) {
    const diff = dir === 'LONG' ? (exitPrice - entryPrice) : (entryPrice - exitPrice);
    return { pips: diff / spec.pipUnit, pnl: spec.isJpy ? ((diff * units) / Math.max(1, exitPrice)) : (diff * units) };
  }

  function listCatalogBots() {
    const out = [], seen = new Set();
    const pushBot = (b, source) => {
      if (!b || !b.id || !b.code || seen.has(b.id)) return;
      seen.add(b.id);
      out.push({
        id: String(b.id), source, title: String(b.title || b.name || 'Bot SV5'), code: String(b.code),
        sl: +b.sl || 50, tp: +b.tp || 150, ts: +b.ts || 0, lots: +b.lots || 0.1, risk: String(b.risk || 'pct_1.0')
      });
    };
    try { if (window.SV5BotVault && window.SV5BotVault.listBots) (window.SV5BotVault.listBots() || []).forEach((b) => pushBot(b, 'vault')); } catch (_) {}
    try { const v = JSON.parse(localStorage.getItem(VAULT_KEY) || 'null'); if (v && Array.isArray(v.bots)) v.bots.forEach((b) => pushBot(b, 'vault')); } catch (_) {}
    try { if (window.SV5ScriptFolders && window.SV5ScriptFolders.getItems) (window.SV5ScriptFolders.getItems('strategies') || []).forEach((s) => pushBot({ id: s.id, title: s.name, code: s.code }, 'tv_strategy')); } catch (_) {}
    return out;
  }

  function compileStratSignals(rawCode, bars) {
    if (!Array.isArray(bars) || bars.length < 2) return { ok: true, signals: [], compileMs: 0 };
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const n = bars.length;
    const open = new Array(n), high = new Array(n), low = new Array(n), close = new Array(n), volume = new Array(n), time = new Array(n);
    for (let i = 0; i < n; i++) {
      const b = bars[i]; open[i] = +b.open; high[i] = +b.high; low[i] = +b.low; close[i] = +b.close; volume[i] = +(b.volume || 0); time[i] = +(b.time || 0);
    }
    const asArr = (s) => (Array.isArray(s) ? s : close);
    const sma = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN);
      let s = 0; for (let i = 0; i < n; i++) { s += a[i]; if (i >= p) s -= a[i - p]; if (i >= p - 1) out[i] = s / p; }
      return out;
    };
    const ema = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN), k = 2 / (p + 1);
      if (n < p) return out;
      let s = 0; for (let i = 0; i < p; i++) s += a[i];
      out[p - 1] = s / p; for (let i = p; i < n; i++) out[i] = a[i] * k + out[i - 1] * (1 - k);
      return out;
    };
    const wma = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN), den = (p * (p + 1)) / 2;
      for (let i = p - 1; i < n; i++) { let s = 0; for (let j = 0; j < p; j++) s += a[i - j] * (p - j); out[i] = s / den; }
      return out;
    };
    const rma = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN);
      if (n < p) return out;
      let s = 0; for (let i = 0; i < p; i++) s += a[i];
      out[p - 1] = s / p; for (let i = p; i < n; i++) out[i] = (out[i - 1] * (p - 1) + a[i]) / p;
      return out;
    };
    const rsi = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN);
      if (n <= p) return out;
      let g = 0, l = 0; for (let i = 1; i <= p; i++) { const d = a[i] - a[i - 1]; if (d > 0) g += d; else l -= d; }
      g /= p; l /= p; out[p] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      for (let i = p + 1; i < n; i++) {
        const d = a[i] - a[i - 1];
        g = (g * (p - 1) + (d > 0 ? d : 0)) / p; l = (l * (p - 1) + (d < 0 ? -d : 0)) / p;
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
      return out;
    };
    const atr = (len) => {
      const tr = new Array(n);
      for (let i = 0; i < n; i++) tr[i] = i === 0 ? (high[i] - low[i]) : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
      return rma(len || 14, tr);
    };
    const stdev = (len, src) => {
      const a = asArr(src), p = Math.max(1, Math.round(+len || 20)), m = sma(p, a), out = new Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) { let s = 0; for (let j = 0; j < p; j++) { const d = a[i - j] - m[i]; s += d * d; } out[i] = Math.sqrt(s / p); }
      return out;
    };
    const bb = (len, mult, src) => {
      const p = len || 20, k = Number.isFinite(+mult) ? +mult : 2, basis = sma(p, src), sd = stdev(p, src);
      return { basis, middle: basis, upper: basis.map((v, i) => v + k * sd[i]), lower: basis.map((v, i) => v - k * sd[i]) };
    };
    const macd = (f, sl, sg, src) => {
      const ef = ema(f || 12, src), es = ema(sl || 26, src), line = ef.map((v, i) => v - es[i]);
      const signal = ema(sg || 9, line.map((v) => (Number.isFinite(v) ? v : 0)));
      return { macd: line, line, signal, hist: line.map((v, i) => v - signal[i]) };
    };
    const stoch = (kLen, dLen) => {
      const p = Math.max(1, Math.round(+kLen || 14)), k = new Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) {
        let hi = -Infinity, lo = Infinity;
        for (let j = 0; j < p; j++) { if (high[i - j] > hi) hi = high[i - j]; if (low[i - j] < lo) lo = low[i - j]; }
        k[i] = hi === lo ? 50 : ((close[i] - lo) / (hi - lo)) * 100;
      }
      return { k, d: sma(dLen || 3, k) };
    };
    const highest = (len, src) => {
      const a = Array.isArray(src) ? src : high, p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) { let mx = -Infinity; for (let j = 0; j < p; j++) if (a[i - j] > mx) mx = a[i - j]; out[i] = mx; }
      return out;
    };
    const lowest = (len, src) => {
      const a = Array.isArray(src) ? src : low, p = Math.max(1, Math.round(+len || 14)), out = new Array(n).fill(NaN);
      for (let i = p - 1; i < n; i++) { let mn = Infinity; for (let j = 0; j < p; j++) if (a[i - j] < mn) mn = a[i - j]; out[i] = mn; }
      return out;
    };
    const valAt = (x, i) => (Array.isArray(x) ? x[i] : +x);
    const crossover = (a, b, i) => i > 0 && Number.isFinite(valAt(a, i - 1)) && Number.isFinite(valAt(b, i - 1)) && valAt(a, i - 1) <= valAt(b, i - 1) && valAt(a, i) > valAt(b, i);
    const crossunder = (a, b, i) => i > 0 && Number.isFinite(valAt(a, i - 1)) && Number.isFinite(valAt(b, i - 1)) && valAt(a, i - 1) >= valAt(b, i - 1) && valAt(a, i) < valAt(b, i);
    const nz = (v, d) => (Number.isFinite(+v) ? +v : (d || 0));

    const signals = [];
    const strategy = {
      entry(idx, dir, label) { const i = Math.round(+idx), d = String(dir || '').toUpperCase(); if (i >= 0 && i < n && (d === 'LONG' || d === 'SHORT')) signals.push({ idx: i, type: 'entry', dir: d, label: String(label || d) }); },
      close(idx, label) { const i = Math.round(+idx); if (i >= 0 && i < n) signals.push({ idx: i, type: 'close', label: String(label || 'CLOSE') }); },
      exit(idx, label) { this.close(idx, label); }
    };
    const pre = typeof window.preprocessStrategyCode === 'function'
      ? window.preprocessStrategyCode(rawCode)
      : String(rawCode || '').split('\n').map((l) => (l.trimStart().startsWith('#') ? l.replace('#', '//') : l)).join('\n');

    try {
      const fn = new Function(
        'bars', 'open', 'high', 'low', 'close', 'volume', 'time', 'LONG', 'SHORT', 'strategy',
        'sma', 'ema', 'wma', 'rma', 'rsi', 'atr', 'stdev', 'bb', 'macd', 'stoch', 'highest', 'lowest', 'crossover', 'crossunder', 'nz', pre
      );
      fn(bars, open, high, low, close, volume, time, 'LONG', 'SHORT', strategy, sma, ema, wma, rma, rsi, atr, stdev, bb, macd, stoch, highest, lowest, crossover, crossunder, nz);
      const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      return { ok: true, signals, compileMs: Number((t1 - t0).toFixed(2)) };
    } catch (err) {
      return { ok: false, signals: [], error: err && err.message ? err.message : String(err), compileMs: 0 };
    }
  }

  function openBotPosition(bot, dir, bar, spec, spreadPts, label, isPreSim) {
    const spreadPx = Math.max(0, +spreadPts || 0) * spec.point;
    const entryPrice = dir === 'LONG' ? (bar.close + spreadPx) : bar.close;
    const units = calcUnits(bot.balance, bot.config, spec, entryPrice);
    const slDist = (+bot.config.sl || 0) * spec.pipUnit, tpDist = (+bot.config.tp || 0) * spec.pipUnit;
    bot.nextTradeId += 1;
    bot.openPos = {
      id: `T${bot.nextTradeId}`, dir, label: label || dir, entryPrice, entryTime: bar.time, units, pipUnit: spec.pipUnit,
      slPrice: slDist > 0 ? (dir === 'LONG' ? entryPrice - slDist : entryPrice + slDist) : null,
      tpPrice: tpDist > 0 ? (dir === 'LONG' ? entryPrice + tpDist : entryPrice - tpDist) : null,
      trailingActive: false, spreadPts: +spreadPts || 0, isPreSim: !!isPreSim, floatingPnl: 0, floatingPips: 0
    };
  }

  function closeBotPosition(bot, exitPrice, exitTime, reason, spec) {
    const p = bot.openPos; if (!p) return null;
    const { pips, pnl } = calcPnlUsd(p.dir, p.entryPrice, exitPrice, p.units, spec);
    const balBefore = bot.balance;
    bot.balance = Number((bot.balance + pnl).toFixed(2));
    const tr = {
      id: p.id, dir: p.dir, entryPrice: p.entryPrice, exitPrice, entryTime: p.entryTime, exitTime,
      pips: Number(pips.toFixed(1)), pnl: Number(pnl.toFixed(2)),
      balanceBefore: Number(balBefore.toFixed(2)), balanceAfter: bot.balance, reason: reason || 'CLOSE'
    };
    bot.trades.push(tr); if (bot.trades.length > 200) bot.trades.shift();
    bot.openPos = null;
    return tr;
  }

  function checkPositionOnBar(bot, bar, spec) {
    const p = bot.openPos; if (!p || !bar) return false;
    const tsDist = (+bot.config.ts || 0) * spec.pipUnit;
    if (p.dir === 'LONG') {
      if (p.slPrice != null && bar.low <= p.slPrice) { closeBotPosition(bot, p.slPrice, bar.time, p.trailingActive ? 'TS' : 'SL', spec); return true; }
      if (p.tpPrice != null && bar.high >= p.tpPrice) { closeBotPosition(bot, p.tpPrice, bar.time, 'TP', spec); return true; }
      if (tsDist > 0) { const cand = bar.high - tsDist; if (cand > p.entryPrice && (p.slPrice == null || cand > p.slPrice)) { p.slPrice = cand; p.trailingActive = true; } }
    } else {
      if (p.slPrice != null && bar.high >= p.slPrice) { closeBotPosition(bot, p.slPrice, bar.time, p.trailingActive ? 'TS' : 'SL', spec); return true; }
      if (p.tpPrice != null && bar.low <= p.tpPrice) { closeBotPosition(bot, p.tpPrice, bar.time, 'TP', spec); return true; }
      if (tsDist > 0) { const cand = bar.low + tsDist; if (cand < p.entryPrice && (p.slPrice == null || cand < p.slPrice)) { p.slPrice = cand; p.trailingActive = true; } }
    }
    const { pips, pnl } = calcPnlUsd(p.dir, p.entryPrice, bar.close, p.units, spec);
    p.floatingPips = Number(pips.toFixed(1)); p.floatingPnl = Number(pnl.toFixed(2));
    return false;
  }

  function runPreSim(bot, bars, spec) {
    bot.balance = bot.config.initialCapital; bot.openPos = null; bot.trades = []; bot.nextTradeId = 0; bot.lastError = null;
    if (!Array.isArray(bars) || bars.length < 3) return;
    const compiled = compileStratSignals(bot.code, bars);
    bot.compileMs = compiled.compileMs || 0;
    if (!compiled.ok) { bot.lastError = compiled.error; return; }
    const sigByIdx = new Map(); compiled.signals.forEach((s) => sigByIdx.set(s.idx, s));
    const endIdx = bars.length - 2;
    for (let i = 0; i <= endIdx; i++) {
      const b = bars[i];
      if (bot.openPos) checkPositionOnBar(bot, b, spec);
      const sig = sigByIdx.get(i);
      if (sig) {
        if (sig.type === 'close' && bot.openPos) closeBotPosition(bot, b.close, b.time, 'SIG', spec);
        else if (sig.type === 'entry') {
          if (bot.openPos && bot.openPos.dir !== sig.dir) closeBotPosition(bot, b.close, b.time, 'REV', spec);
          if (!bot.openPos) openBotPosition(bot, sig.dir, b, spec, b.spread || 2, sig.label, true);
        }
      }
    }
    bot.lastEvaluatedBarTime = bars[endIdx].time;
    if (bot.openPos && bars[bars.length - 1]) checkPositionOnBar(bot, bars[bars.length - 1], spec);
  }

  function evalBotOnTick(bot, bars, spec, spreadPts) {
    if (!Array.isArray(bars) || bars.length < 2) return false;
    let changed = false;
    const curBar = bars[bars.length - 1], closedBar = bars[bars.length - 2];
    if (bot.openPos) {
      const prevSl = bot.openPos.slPrice;
      const closed = checkPositionOnBar(bot, curBar, spec);
      if (closed || (bot.openPos && bot.openPos.slPrice !== prevSl)) changed = true;
    }
    if (closedBar && closedBar.time > (bot.lastEvaluatedBarTime || 0)) {
      bot.lastEvaluatedBarTime = closedBar.time;
      const compiled = compileStratSignals(bot.code, bars);
      bot.compileMs = compiled.compileMs || 0;
      if (!compiled.ok) { bot.lastError = compiled.error; return true; }
      bot.lastError = null;
      compiled.signals.filter((s) => s.idx === bars.length - 2).forEach((sig) => {
        if (sig.type === 'close' && bot.openPos) { closeBotPosition(bot, closedBar.close, closedBar.time, 'SIG', spec); changed = true; }
        else if (sig.type === 'entry') {
          if (bot.openPos && bot.openPos.dir !== sig.dir) { closeBotPosition(bot, closedBar.close, closedBar.time, 'REV', spec); changed = true; }
          if (!bot.openPos) { openBotPosition(bot, sig.dir, closedBar, spec, spreadPts || closedBar.spread || 2, sig.label, false); changed = true; }
        }
      });
    }
    return changed;
  }

  const paneBots = new Map();
  let coreWired = false, waitTimer = null;
  const getPaneMap = (pid) => { if (!paneBots.has(pid)) paneBots.set(pid, new Map()); return paneBots.get(pid); };

  function persistPaneBots(pid) {
    const m = paneBots.get(pid);
    const list = m ? Array.from(m.values()).map((b) => ({ id: b.id, mode: b.mode })) : [];
    if (list.length) prefs.panes[pid] = list; else delete prefs.panes[pid];
    savePrefs();
  }

  function mountBotOnPane(pid, botDef, opts) {
    if (!pid || !botDef || !botDef.id || !botDef.code) return false;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    const mode = (opts && opts.mode) || prefs.defaultMode || 'presim';
    const bars = (rt && Array.isArray(rt.bars)) ? rt.bars : [];
    const spec = getSymbolSpec(rt ? rt.symbol : 'EURUSD', rt ? rt.digits : 5);
    const bot = {
      id: botDef.id, title: botDef.title || 'Bot SV5', code: botDef.code, mode,
      config: { initialCapital: 10000, sl: +botDef.sl || 50, tp: +botDef.tp || 150, ts: +botDef.ts || 0, lots: +botDef.lots || 0.1, risk: String(botDef.risk || 'pct_1.0') },
      balance: 10000, openPos: null, trades: [], nextTradeId: 0,
      lastEvaluatedBarTime: bars.length >= 2 ? bars[bars.length - 2].time : 0, compileMs: 0, lastError: null
    };
    if (mode === 'presim' && bars.length >= 3) runPreSim(bot, bars, spec);
    getPaneMap(pid).set(bot.id, bot);
    if (!opts || !opts.skipPersist) persistPaneBots(pid);
    emit('visuals', { paneId: pid });
    return !bot.lastError;
  }

  function unmountBotFromPane(pid, botId, opts) {
    const m = paneBots.get(pid); if (!m || !m.has(botId)) return false;
    m.delete(botId);
    if (!opts || !opts.skipPersist) persistPaneBots(pid);
    emit('visuals', { paneId: pid });
    return true;
  }

  function unmountAllBotsFromPane(pid, opts) {
    const m = paneBots.get(pid); if (!m) return;
    m.clear();
    if (!opts || !opts.skipPersist) persistPaneBots(pid);
    emit('visuals', { paneId: pid });
  }

  function mountBotOnAllSecondary(botDef, opts) {
    const core = getCore(); let n = 0;
    (core && core.getActivePaneIds ? core.getActivePaneIds() : []).forEach((pid) => { if (mountBotOnPane(pid, botDef, opts)) n += 1; });
    return n;
  }

  function unmountAllBotsEverywhere() {
    paneBots.forEach((_, pid) => unmountAllBotsFromPane(pid, { skipPersist: true }));
    prefs.panes = {}; savePrefs();
  }

  function closeManualForPane(pid, botId) {
    const m = paneBots.get(pid); const bot = m && m.get(botId); if (!bot || !bot.openPos) return false;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    const bars = (rt && Array.isArray(rt.bars)) ? rt.bars : [], last = bars.length ? bars[bars.length - 1] : null;
    const spec = getSymbolSpec(rt ? rt.symbol : 'EURUSD', rt ? rt.digits : 5);
    closeBotPosition(bot, last ? last.close : bot.openPos.entryPrice, last ? last.time : Math.floor(Date.now() / 1000), 'MANUAL', spec);
    emit('visuals', { paneId: pid });
    return true;
  }

  function resetBotOnPane(pid, botId) {
    const m = paneBots.get(pid); const bot = m && m.get(botId); if (!bot) return false;
    const core = getCore(), rt = core && core.getPaneRuntime ? core.getPaneRuntime(pid) : null;
    const bars = (rt && Array.isArray(rt.bars)) ? rt.bars : [];
    const spec = getSymbolSpec(rt ? rt.symbol : 'EURUSD', rt ? rt.digits : 5);
    bot.balance = bot.config.initialCapital; bot.openPos = null; bot.trades = []; bot.nextTradeId = 0;
    bot.lastEvaluatedBarTime = bars.length >= 2 ? bars[bars.length - 2].time : 0;
    if (bot.mode === 'presim' && bars.length >= 3) runPreSim(bot, bars, spec);
    emit('visuals', { paneId: pid });
    return true;
  }

  function restorePersistedForPane(pid) {
    const saved = prefs.panes[pid]; if (!Array.isArray(saved) || !saved.length) return;
    const byId = new Map(); listCatalogBots().forEach((b) => byId.set(b.id, b));
    saved.forEach((rec) => {
      const id = typeof rec === 'string' ? rec : rec.id;
      const mode = typeof rec === 'object' && rec.mode ? rec.mode : prefs.defaultMode;
      const def = byId.get(id);
      if (def && !getPaneMap(pid).has(id)) mountBotOnPane(pid, def, { mode, skipPersist: true });
    });
  }

  function wireCore() {
    if (coreWired) return true;
    const core = getCore(); if (!core || !core.on) return false;
    coreWired = true;
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }
    core.on('pane_created', ({ paneId }) => { emit('pane_ready', { paneId }); restorePersistedForPane(paneId); });
    core.on('pane_destroyed', ({ paneId }) => { paneBots.delete(paneId); emit('pane_cleaned', { paneId }); });
    core.on('pane_data', ({ paneId, bars, symbol, digits }) => {
      emit('pane_ready', { paneId });
      const m = paneBots.get(paneId);
      if (m && m.size) {
        const spec = getSymbolSpec(symbol, digits);
        m.forEach((bot) => {
          if (bot.mode === 'presim') runPreSim(bot, bars, spec);
          else bot.lastEvaluatedBarTime = Array.isArray(bars) && bars.length >= 2 ? bars[bars.length - 2].time : 0;
        });
        emit('visuals', { paneId });
      } else if (Array.isArray(prefs.panes[paneId]) && prefs.panes[paneId].length) restorePersistedForPane(paneId);
    });
    core.on('pane_tick', ({ paneId, bars, symbol, spreadPts }) => {
      const m = paneBots.get(paneId); if (!m || !m.size) return;
      const rt = core.getPaneRuntime ? core.getPaneRuntime(paneId) : null;
      const spec = getSymbolSpec(symbol || (rt && rt.symbol), rt ? rt.digits : 5);
      let needVisuals = false;
      m.forEach((bot) => { if (evalBotOnTick(bot, bars, spec, spreadPts)) needVisuals = true; });
      emit(needVisuals ? 'visuals' : 'hud_tick', { paneId });
    });
    if (core.getActivePaneIds) core.getActivePaneIds().forEach((pid) => { emit('pane_ready', { paneId: pid }); restorePersistedForPane(pid); });
    return true;
  }

  function getLiveBotsMap(pid) { return paneBots.get(pid) || null; }
  function getMountedBotsForPane(pid) {
    const m = paneBots.get(pid);
    return m ? Array.from(m.values()).map((b) => ({
      id: b.id, title: b.title, mode: b.mode, balance: b.balance,
      openPos: b.openPos ? { ...b.openPos } : null, tradesCount: b.trades.length, compileMs: b.compileMs, lastError: b.lastError
    })) : [];
  }

  function init() {
    if (!wireCore()) waitTimer = setInterval(() => { wireCore(); }, 250);
    console.log('[SV5 L5-2 Core] Motor Bots Paper Live Multi-Combo cargado (vL5-2.0).');
  }

  window.SV5MT5MultiBotsCore = {
    __loaded: true, version: 'L5-2.0', on, off, listCatalogBots, getLiveBotsMap,
    getMountedBotsForPane, mountBotOnPane, unmountBotFromPane, unmountAllBotsFromPane,
    mountBotOnAllSecondary, unmountAllBotsEverywhere, closeManualForPane, resetBotOnPane,
    isShowLines, setShowLines, getDefaultMode, setDefaultMode
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();