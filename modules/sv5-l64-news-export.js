/* ============================================================================
 * StratView-5 — Módulo L6-4B: Hornear Filtro Bot M3 + Exportador Universal .MQ5
 * vL6-4B.1 | Sin dependencias | 100% compatible L6-4 vL6-4.1
 * ============================================================================ */
(function (global) {
  'use strict';
  const VERSION = 'vL6-4B.1', START_TAG = '// [SV5-L64-FILTER:START]', END_TAG = '// [SV5-L64-FILTER:END]';
  const MQL_MARKER = '// === [SV5-L64B] FILTRO NATIVO DE NOTICIAS Y SESIONES MT5 ===';
  const FILTER_RE = /(?:^|\r?\n)\/\/ \[SV5-L64-FILTER:START\]\r?\n([\s\S]*?)\r?\n\/\/ \[SV5-L64-FILTER:END\](?:\r?\n)?/m;
  const DEF_CFG = {
    v: 1, mode: 'WITH_NEWS', preset: 'FTMO_2', preMinutes: 2, postMinutes: 2,
    impacts: { HIGH: true, MEDIUM: false, LOW: false }, currencyScope: 'AUTO',
    customCurrencies: ['USD', 'EUR'], brokerOffsetHours: 0, sessionFilterEnabled: false,
    sessions: { asia: true, london: true, overlap: true, ny: true, rollover: true },
    days: { 1: true, 2: true, 3: true, 4: true, 5: true }
  };

  let _activeBakedCfg = null, _bypassBaked = false, _enhancingModal = false;
  let _bodyObs = null, _metaObs = null, _modalObs = null, _observedModal = null;
  let _compileSeq = 0, _lastLogKey = '', _lastLogTs = 0;
  let _bakedStats = { total: 0, allowed: 0, blockedNews: 0, blockedSession: 0, baked: false };

  function sanitizeConfig(raw) {
    const s = raw && typeof raw === 'object' ? raw : {}, imp = s.impacts || {}, ses = s.sessions || {}, day = s.days || {};
    const custom = Array.isArray(s.customCurrencies) ? s.customCurrencies.map((c) => String(c || '').trim().toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)) : ['USD', 'EUR'];
    const okD = (k) => day[k] !== false && day[String(k)] !== false;
    return {
      v: 1, mode: s.mode === 'WITHOUT_NEWS' ? 'WITHOUT_NEWS' : 'WITH_NEWS', preset: String(s.preset || 'FTMO_2').slice(0, 24),
      preMinutes: Math.max(0, Math.min(240, Math.round(Number(s.preMinutes) || 0))),
      postMinutes: Math.max(0, Math.min(240, Math.round(Number(s.postMinutes) || 0))),
      impacts: { HIGH: imp.HIGH !== false, MEDIUM: !!imp.MEDIUM, LOW: !!imp.LOW },
      currencyScope: s.currencyScope === 'ALL' || s.currencyScope === 'CUSTOM' ? s.currencyScope : 'AUTO',
      customCurrencies: custom.length ? custom : ['USD', 'EUR'],
      brokerOffsetHours: Math.max(-12, Math.min(14, Number(s.brokerOffsetHours) || 0)),
      sessionFilterEnabled: !!s.sessionFilterEnabled,
      sessions: { asia: ses.asia !== false, london: ses.london !== false, overlap: ses.overlap !== false, ny: ses.ny !== false, rollover: ses.rollover !== false },
      days: { 1: okD(1), 2: okD(2), 3: okD(3), 4: okD(4), 5: okD(5) }
    };
  }

  function parseBakedFilter(code) {
    const m = String(code || '').match(FILTER_RE); if (!m) return null;
    for (const l of m[1].split(/\r?\n/).map((x) => x.replace(/^\s*\/\/\s?/, '').trim())) {
      if (l.startsWith('{')) { try { return sanitizeConfig(JSON.parse(l)); } catch (_) { return null; } }
    }
    return null;
  }

  const stripBakedFilter = (code) => { const s = String(code || ''); return FILTER_RE.test(s) ? s.replace(FILTER_RE, '\n').replace(/^\r?\n+/, '') : s; };
  function bakeFilterIntoCode(code, cfg) {
    const clean = stripBakedFilter(code), c = sanitizeConfig(cfg || getLiveNewsCfg());
    const block = `${START_TAG}\n// ${JSON.stringify(c)}\n${END_TAG}`;
    return clean ? `${block}\n\n${clean}` : `${block}\n`;
  }
  function getLiveNewsCfg() { try { if (global.SV5M3NewsCore?.getConfig) return sanitizeConfig(global.SV5M3NewsCore.getConfig()); } catch (_) {} return sanitizeConfig(DEF_CFG); }
  const getEditorEl = () => (typeof document !== 'undefined' ? document.getElementById('stratscript-editor') : null);
  function resolveExportFilterCfg(codeOpt) {
    const baked = parseBakedFilter(typeof codeOpt === 'string' ? codeOpt : (getEditorEl()?.value || ''));
    return baked ? { cfg: baked, source: 'BAKED' } : { cfg: getLiveNewsCfg(), source: 'ACTIVE_L64' };
  }

  function formatFilterSummary(cfg, ascii) {
    const c = sanitizeConfig(cfg);
    const nTxt = c.mode === 'WITHOUT_NEWS'
      ? (ascii ? `SIN Noticias +/-${c.preMinutes}/${c.postMinutes}m` : `🛡️ SIN Noticias ±${c.preMinutes}/${c.postMinutes}m`)
      : (ascii ? 'CON Noticias (OFF)' : '📰 CON Noticias (OFF)');
    const sTxt = [['asia', 'Asia'], ['london', 'Lon'], ['overlap', 'Ovl'], ['ny', 'NY'], ['rollover', 'Roll']].filter(([k]) => c.sessions[k]).map(([, l]) => l).join('+') || 'Ninguna';
    const dTxt = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V']].filter(([d]) => c.days[d]).map(([, l]) => l).join('') || 'Ninguno';
    return `${nTxt}${ascii ? ' | ' : ' · '}${c.sessionFilterEnabled ? `Sesiones ON (${sTxt}|${dTxt})` : 'Sesiones OFF'}`;
  }

  function buildMQL5Inputs(cfg) {
    const c = sanitizeConfig(cfg), b = (v) => (v ? 'true' : 'false');
    const cur = (c.currencyScope === 'ALL' ? 'ALL' : (c.currencyScope === 'CUSTOM' ? c.customCurrencies.join(',') : 'AUTO')).replace(/"/g, '');
    return ['', MQL_MARKER,
      'input group "=== FILTRO DE NOTICIAS MT5 (CALENDARIO NATIVO L6-4B) ==="',
      `input bool   InpUseNewsFilter    = ${b(c.mode === 'WITHOUT_NEWS')}; // Calendario MT5`,
      `input int    InpNewsPreMin       = ${c.preMinutes}; // Min ANTES`,
      `input int    InpNewsPostMin      = ${c.postMinutes}; // Min DESPUES`,
      `input bool   InpNewsHigh         = ${b(c.impacts.HIGH)}; // Alto`,
      `input bool   InpNewsMedium       = ${b(c.impacts.MEDIUM)}; // Medio`,
      `input bool   InpNewsLow          = ${b(c.impacts.LOW)}; // Bajo`,
      `input string InpNewsCurrencies   = "${cur}"; // AUTO|ALL|USD,EUR`,
      'input group "=== FILTRO DE SESIONES Y DIAS UTC (L6-4B) ==="',
      `input bool   InpUseSessionFilter = ${b(c.sessionFilterEnabled)}; // TimeGMT UTC`,
      `input bool   InpSessAsia         = ${b(c.sessions.asia)}; // 00-07 UTC`,
      `input bool   InpSessLondon       = ${b(c.sessions.london)}; // 07-12 UTC`,
      `input bool   InpSessOverlap      = ${b(c.sessions.overlap)}; // 12-16 UTC`,
      `input bool   InpSessNY           = ${b(c.sessions.ny)}; // 16-21 UTC`,
      `input bool   InpSessRollover     = ${b(c.sessions.rollover)}; // 21-00 UTC`,
      `input bool   InpDayMon           = ${b(c.days[1])}; // Lun`,
      `input bool   InpDayTue           = ${b(c.days[2])}; // Mar`,
      `input bool   InpDayWed           = ${b(c.days[3])}; // Mie`,
      `input bool   InpDayThu           = ${b(c.days[4])}; // Jue`,
      `input bool   InpDayFri           = ${b(c.days[5])}; // Vie`, ''
    ].join('\n');
  }

  function buildMQL5Engine() {
    return ['', '// --- [SV5-L64B] MOTOR NATIVO CALENDARIO MT5 (CACHE 60s) + SESIONES UTC ---',
      'struct SV5L64NewsItem { datetime time; int importance; string currency; };',
      'SV5L64NewsItem g_sv5L64Cache[]; datetime g_sv5L64LastSync = 0;',
      'bool SV5_L64_IsSessionAllowed() {',
      '   if(!InpUseSessionFilter) return true;',
      '   MqlDateTime dt; TimeToStruct(TimeGMT(), dt);',
      '   if((dt.day_of_week==1&&!InpDayMon)||(dt.day_of_week==2&&!InpDayTue)||(dt.day_of_week==3&&!InpDayWed)||(dt.day_of_week==4&&!InpDayThu)||(dt.day_of_week==5&&!InpDayFri)) return false;',
      '   int h=dt.hour; if(h<7) return InpSessAsia; if(h<12) return InpSessLondon; if(h<16) return InpSessOverlap; if(h<21) return InpSessNY; return InpSessRollover;',
      '}',
      'void SV5_L64_DetectCurrencies(const string sym, string &c1, string &c2) {',
      '   c1=SymbolInfoString(sym,SYMBOL_CURRENCY_BASE); c2=SymbolInfoString(sym,SYMBOL_CURRENCY_PROFIT);',
      '   StringToUpper(c1); StringToUpper(c2); string u=sym; StringToUpper(u);',
      '   if(StringLen(c1)<3 && StringLen(u)>=6) c1=StringSubstr(u,0,3);',
      '   if(StringLen(c2)<3 && StringLen(u)>=6) c2=StringSubstr(u,3,3);',
      '   if(c1=="XAU"||c1=="XAG"||c1=="BTC"||c1=="ETH"||StringFind(u,"GOLD")>=0||StringFind(u,"US30")>=0||StringFind(u,"NAS")>=0||StringFind(u,"USTEC")>=0||StringFind(u,"SPX")>=0) c1="USD";',
      '   if(StringFind(u,"GER")>=0||StringFind(u,"DAX")>=0||StringFind(u,"DE40")>=0) c1="EUR";',
      '   if(StringFind(u,"UK100")>=0) c1="GBP"; if(StringFind(u,"JP225")>=0) c1="JPY";',
      '}',
      'bool SV5_L64_CurrencyMatch(const string sym, const string evCur) {',
      '   if(StringLen(evCur)<3) return false;',
      '   string m=InpNewsCurrencies; StringTrimLeft(m); StringTrimRight(m); StringToUpper(m);',
      '   if(m=="ALL") return true;',
      '   if(m==""||m=="AUTO") { string c1="",c2=""; SV5_L64_DetectCurrencies(sym,c1,c2); return (evCur==c1||evCur==c2); }',
      '   string h=","+m+","; StringReplace(h," ",""); return (StringFind(h,","+evCur+",")>=0);',
      '}',
      'void SV5_L64_RefreshNewsCache(const datetime nowSrv) {',
      '   long pad=(long)(MathMax(0,InpNewsPreMin)+MathMax(0,InpNewsPostMin))*60+3600;',
      '   MqlCalendarValue vals[]; ResetLastError(); int cnt=CalendarValueHistory(vals,(datetime)(nowSrv-pad),(datetime)(nowSrv+pad));',
      '   if(cnt<0) return; ArrayResize(g_sv5L64Cache,0);',
      '   for(int i=0; i<cnt; i++) {',
      '      MqlCalendarEvent ev; if(!CalendarEventById(vals[i].event_id,ev)) continue;',
      '      int imp=(ev.importance==CALENDAR_IMPORTANCE_HIGH)?3:((ev.importance==CALENDAR_IMPORTANCE_MODERATE)?2:((ev.importance==CALENDAR_IMPORTANCE_LOW)?1:0));',
      '      if(imp==0) continue; MqlCalendarCountry ct; if(!CalendarCountryById(ev.country_id,ct)) continue;',
      '      string cur=ct.currency; StringToUpper(cur); int k=ArraySize(g_sv5L64Cache); ArrayResize(g_sv5L64Cache,k+1);',
      '      g_sv5L64Cache[k].time=vals[i].time; g_sv5L64Cache[k].importance=imp; g_sv5L64Cache[k].currency=cur;',
      '   }',
      '   g_sv5L64LastSync=nowSrv;',
      '}',
      'bool SV5_L64_IsNewsBlackout(const string sym) {',
      '   if(!InpUseNewsFilter || MQLInfoInteger(MQL_TESTER)!=0) return false;',
      '   datetime nowSrv=TimeTradeServer(); long diff=(long)((nowSrv>=g_sv5L64LastSync)?(nowSrv-g_sv5L64LastSync):(g_sv5L64LastSync-nowSrv));',
      '   if(g_sv5L64LastSync==0 || diff>=60) SV5_L64_RefreshNewsCache(nowSrv);',
      '   long pre=(long)MathMax(0,InpNewsPreMin)*60, post=(long)MathMax(0,InpNewsPostMin)*60; int tot=ArraySize(g_sv5L64Cache);',
      '   for(int k=0; k<tot; k++) {',
      '      int imp=g_sv5L64Cache[k].importance;',
      '      if((imp==3&&!InpNewsHigh)||(imp==2&&!InpNewsMedium)||(imp==1&&!InpNewsLow)) continue;',
      '      datetime t=g_sv5L64Cache[k].time; if(nowSrv<(datetime)(t-pre)||nowSrv>(datetime)(t+post)) continue;',
      '      if(SV5_L64_CurrencyMatch(sym,g_sv5L64Cache[k].currency)) return true;',
      '   }',
      '   return false;',
      '}',
      'bool SV5_L64_IsTradingAllowed(const string sym) { return SV5_L64_IsSessionAllowed() && !SV5_L64_IsNewsBlackout(sym); }', ''
    ].join('\n');
  }

  function injectMQL5Filter(mq5Code, cfgOpt) {
    let out = String(mq5Code || ''); if (!out || out.includes(MQL_MARKER)) return out;
    const cfg = sanitizeConfig(cfgOpt || resolveExportFilterCfg().cfg), inp = buildMQL5Inputs(cfg), eng = buildMQL5Engine();
    const hdr = `///| Filtro L6-4B: ${formatFilterSummary(cfg, true)} | Calendario MT5 + TimeGMT()`;
    out = /^\/\/\/?\|[^\n]*$/m.test(out) ? out.replace(/^(\/\/\/?\|[^\n]*)$/m, `$1\n${hdr}`) : `${hdr}\n${out}`;
    if (/struct\s+SV5BotSlot\b/.test(out)) out = out.replace(/struct\s+SV5BotSlot\b/, inp + '\nstruct SV5BotSlot');
    else if (/CTrade\s+\w+\s*;/.test(out)) out = out.replace(/(CTrade\s+\w+\s*;)/, inp + '\n$1');
    else if (/int\s+OnInit\s*\(/.test(out)) out = out.replace(/int\s+OnInit\s*\(/, inp + '\nint OnInit(');
    else out = inp + '\n' + out;
    out = /int\s+OnInit\s*\(/.test(out) ? out.replace(/int\s+OnInit\s*\(/, eng + '\nint OnInit(') : (out + '\n' + eng);
    if (/if\s*\(\s*SV5_OpenOrder\s*\(\s*g_trade\s*,\s*g_slots\[i\]\.symbol/.test(out)) {
      out = out.replace(/([ \t]*)(if\s*\(\s*SV5_OpenOrder\s*\(\s*g_trade\s*,\s*g_slots\[i\]\.symbol)/, '$1if(!SV5_L64_IsTradingAllowed(g_slots[i].symbol)) continue;\n$1$2');
    } else if (/RunSubBot\s*\([^;\n]*CheckSignal_Bot\d+\s*\(\s*\)/.test(out)) {
      out = out.replace(/(RunSubBot\s*\([^;\n]*?)(CheckSignal_Bot(\d+)\s*\(\s*\))/g, '$1(SV5_L64_IsTradingAllowed(_Symbol) ? CheckSignal_Bot$3() : 0)');
    }
    return out;
  }

  function allowBakedBar(idx, timeArr) {
    _bakedStats.total++; const cfg = _activeBakedCfg;
    if (!cfg || !global.SV5M3NewsCore?.evaluateBar) { _bakedStats.allowed++; return true; }
    const res = global.SV5M3NewsCore.evaluateBar(timeArr && idx >= 0 && idx < timeArr.length ? timeArr[idx] : NaN, cfg);
    if (res.ok) { _bakedStats.allowed++; return true; }
    if (res.reason === 'NEWS') _bakedStats.blockedNews++; else _bakedStats.blockedSession++;
    return false;
  }

  function triggerEditorSync(code, msg) {
    const ed = getEditorEl(); if (!ed) return false;
    const seq0 = _compileSeq; ed.value = code;
    try { global.handleEditorInput?.(); } catch (_) {}
    if (_compileSeq === seq0) { try { global.compileAndRunStrategy?.(false); } catch (_) {} }
    try { if (msg) global.logToIdeConsole?.(msg, 'info'); } catch (_) {}
    updateL64BakeBar(); return true;
  }

  function bakeActiveEditorBot() {
    const ed = getEditorEl();
    if (!ed?.value.trim()) return { ok: false, error: 'Editor M3 vacío.' };
    if (global.isSV5IndicatorCode?.(ed.value)) return { ok: false, error: 'Indicador TV detectado. Carga un Bot.' };
    const cfg = getLiveNewsCfg();
    triggerEditorSync(bakeFilterIntoCode(ed.value, cfg), `🧬 [L6-4B] Horneado: ${formatFilterSummary(cfg)}`);
    return { ok: true, cfg };
  }
  function unbakeActiveEditorBot() {
    const ed = getEditorEl(); if (!ed || !parseBakedFilter(ed.value)) return { ok: false, error: 'Sin filtro horneado.' };
    triggerEditorSync(stripBakedFilter(ed.value), '🧹 [L6-4B] Filtro horneado removido.'); return { ok: true };
  }
  function syncBakedToGlobal() {
    const baked = parseBakedFilter(getEditorEl()?.value || ''); if (!baked || !global.SV5M3NewsCore?.setConfig) return { ok: false };
    global.SV5M3NewsCore.setConfig(baked); global.SV5M3NewsUI?.refresh?.(); updateL64BakeBar(); return { ok: true, cfg: baked };
  }

  function jumpToMQ5Marker() {
    const ta = document.getElementById('sv5-mq5-code'); if (!ta) return;
    const pos = ta.value.indexOf(MQL_MARKER); if (pos < 0) return;
    const lb = ta.value.slice(0, pos).split('\n').length - 1, tot = Math.max(1, ta.value.split('\n').length);
    ta.focus(); try { ta.setSelectionRange(pos, pos + MQL_MARKER.length); } catch (_) {}
    ta.scrollTop = Math.max(0, Math.round((lb / tot) * ta.scrollHeight) - 24);
  }

  function enhanceMQ5ModalPreview() {
    if (_enhancingModal || typeof document === 'undefined') return;
    if (!_metaObs && typeof MutationObserver !== 'undefined') {
      const m = document.getElementById('sv5-mq5-meta');
      if (m) { _metaObs = new MutationObserver(enhanceMQ5ModalPreview); _metaObs.observe(m, { childList: true, characterData: true, subtree: true }); }
    }
    const ta = document.getElementById('sv5-mq5-code'); if (!ta?.value) return;
    _enhancingModal = true;
    try {
      const r = resolveExportFilterCfg(), enh = ta.value.includes(MQL_MARKER) ? ta.value : injectMQL5Filter(ta.value, r.cfg);
      if (enh !== ta.value) ta.value = enh;
      if (enh.includes(MQL_MARKER)) {
        const meta = document.getElementById('sv5-mq5-meta');
        if (meta && !meta.textContent.includes('L6-4B')) meta.textContent = meta.textContent.replace(/\d+\s+líneas\s+MQL5/i, `${enh.split('\n').length} líneas MQL5`) + ' · 🛡️ L6-4B';
        const banner = document.getElementById('sv5-mq5-banner');
        if (banner?.parentElement) {
          let b = document.getElementById('sv5-l64b-mq5-badge');
          if (!b) { b = document.createElement('div'); b.id = 'sv5-l64b-mq5-badge'; b.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;padding:6px 10px;border-radius:6px;background:#0c2a3e;border:1px solid #38bdf8;color:#bae6fd;font-size:11.5px'; banner.insertAdjacentElement('afterend', b); }
          b.innerHTML = `<span><b>🛡️ L6-4B MT5 + Sesiones UTC</b> (${r.source === 'BAKED' ? 'Bot Horneado' : 'Activo L6-4'}): ${formatFilterSummary(r.cfg)}</span><button type="button" id="sv5-l64b-jump-mq5" style="background:#0369a1;border:1px solid #38bdf8;color:#f0f9ff;border-radius:5px;padding:3px 8px;font-size:11px;font-weight:700;cursor:pointer">👁️ Ver Filtro L6-4B</button>`;
          const jb = document.getElementById('sv5-l64b-jump-mq5'); if (jb) jb.onclick = jumpToMQ5Marker;
        }
      }
    } finally { _enhancingModal = false; }
  }

  function resolveModalFilename() {
    const m = document.getElementById('sv5-mq5-meta')?.textContent?.match(/📄\s+([^\s·]+\.mq5)/); if (m) return m[1];
    const t = String(document.getElementById('sv5-mq5-title')?.value || 'StratView5_EA').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
    return (t || 'StratView5_EA') + '.mq5';
  }

  function attachModalObserver() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const modal = document.getElementById('sv5-l64-modal'); if (!modal || modal === _observedModal) return;
    if (_modalObs) { try { _modalObs.disconnect(); } catch (_) {} }
    _observedModal = modal;
    _modalObs = new MutationObserver(() => { if (modal.querySelector('.sv5-l64-hd') && !document.getElementById('sv5-l64b-bake-bar')) updateL64BakeBar(); });
    _modalObs.observe(modal, { childList: true });
  }

  function updateL64BakeBar() {
    if (typeof document === 'undefined') return;
    attachModalObserver();
    const hd = document.querySelector('#sv5-l64-modal .sv5-l64-hd'); if (!hd) return;
    let bar = document.getElementById('sv5-l64b-bake-bar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'sv5-l64b-bake-bar'; bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:6px 14px;background:#0c1424;border-bottom:1px solid #1e2d45;font-size:11.5px;color:#cbd5e1'; hd.insertAdjacentElement('afterend', bar); }
    const baked = parseBakedFilter(getEditorEl()?.value || ''), c = 'border-radius:6px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid;';
    bar.innerHTML = baked
      ? `<div><b style="color:#34d399">🧬 Bot M3 HORNEADO:</b> ${formatFilterSummary(baked)} <span style="color:#38bdf8">· ⚡ .mq5 MT5</span></div><div style="display:flex;gap:6px"><button type="button" id="sv5-l64b-btn-bake" style="${c}background:#065f46;border-color:#10b981;color:#ecfdf5">♻️ Actualizar</button><button type="button" id="sv5-l64b-btn-sync" style="${c}background:#1e3a5f;border-color:#38bdf8;color:#e0f2fe">⬇️ Al Modal</button><button type="button" id="sv5-l64b-btn-unbake" style="${c}background:#4c1d24;border-color:#f43f5e;color:#ffe4e6">🧹 Quitar</button></div>`
      : `<div><span style="color:#94a3b8">📦 Bot M3 sin filtro horneado</span> <span style="color:#38bdf8">· ⚡ .mq5 Universal MT5</span></div><button type="button" id="sv5-l64b-btn-bake" style="${c}background:#059669;border-color:#14b8a6;color:#fff">🧬 Hornear Filtro en Bot M3</button>`;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    on('sv5-l64b-btn-bake', () => { const r = bakeActiveEditorBot(); if (!r.ok && global.alert) global.alert(r.error); });
    on('sv5-l64b-btn-unbake', unbakeActiveEditorBot); on('sv5-l64b-btn-sync', syncBakedToGlobal);
  }

  function wrap(obj, key, make) { if (!obj || typeof obj[key] !== 'function' || obj[key].__sv5L64B) return; const fn = make(obj[key]); fn.__sv5L64B = true; obj[key] = fn; }

  function installHooks() {
    wrap(global.SV5M3NewsCore, 'extractEditorSignals', (o) => function () { _bypassBaked = true; try { return o.apply(this, arguments); } finally { _bypassBaked = false; } });
    wrap(global, 'preprocessStrategyCode', (prev) => function (rawCode) {
      const baked = !_bypassBaked ? parseBakedFilter(rawCode) : null;
      if (!baked) { _activeBakedCfg = null; return prev.apply(this, arguments); }
      _activeBakedCfg = baked; _bakedStats = { total: 0, allowed: 0, blockedNews: 0, blockedSession: 0, baked: true };
      const out = prev.apply(this, arguments);
      if (typeof out === 'string' && out.includes('window.SV5M3NewsCore.allowBarInCompile(i, time)')) return out.replace(/window\.SV5M3NewsCore\.allowBarInCompile\(i,\s*time\)/g, 'window.SV5M3NewsExport.allowBakedBar(i, time)');
      if (baked.mode === 'WITHOUT_NEWS' || baked.sessionFilterEnabled) {
        return `(function(__s,__o){\nconst __ok=(i)=>window.SV5M3NewsExport?window.SV5M3NewsExport.allowBakedBar(i,time):true;\nconst strategy={long:(i,t)=>__ok(i)&&__s.long(i,t),short:(i,t)=>__ok(i)&&__s.short(i,t),entry:(i,d,t)=>__ok(i)&&__s.entry(i,d,t),exit:(i,t)=>__s.exit(i,t)};\nconst OrderSend=(s,c,v,p,slp,sl,tp,cm,bi)=>__ok(bi)&&__o(s,c,v,p,slp,sl,tp,cm,bi);\n${out}\n})(strategy,OrderSend);`;
      }
      return out;
    });
    wrap(global, 'compileAndRunStrategy', (prev) => function (silent) {
      _compileSeq++;
      const hasBaked = !!parseBakedFilter(getEditorEl()?.value || ''), origLog = global.logToIdeConsole;
      if (hasBaked && typeof origLog === 'function') {
        global.logToIdeConsole = function (txt) { if (typeof txt === 'string' && txt.includes('[L6-4 ') && txt.includes('Permitidas: 0/0')) return; return origLog.apply(this, arguments); };
      }
      let r;
      try { r = prev.apply(this, arguments); } finally { if (hasBaked && typeof origLog === 'function') global.logToIdeConsole = origLog; }
      if (_activeBakedCfg && !silent) {
        const msg = `🧬 [L6-4B Horneado] ${formatFilterSummary(_activeBakedCfg)} | Bloq: ${_bakedStats.blockedNews}N/${_bakedStats.blockedSession}S | OK: ${_bakedStats.allowed}/${_bakedStats.total}`, now = Date.now();
        if (msg !== _lastLogKey || (now - _lastLogTs) > 250) { _lastLogKey = msg; _lastLogTs = now; global.logToIdeConsole?.(msg, 'info'); }
      }
      return r;
    });
    wrap(global.SV5MQ5Exporter, 'generateMQ5Source', (o) => function (cfg) { const r = o.apply(this, arguments); if (r?.mq5) r.mq5 = injectMQL5Filter(r.mq5, resolveExportFilterCfg(cfg?.bots?.[0]?.code).cfg); return r; });
    wrap(global.SV5M3BotFusionCodegen, 'generateMultiBotMQ5', (o) => function () { const r = o.apply(this, arguments); if (r?.code) r.code = injectMQL5Filter(r.code, resolveExportFilterCfg().cfg); return r; });
    ['open', 'refresh'].forEach((k) => wrap(global.SV5M3NewsUI, k, (o) => function () { const r = o.apply(this, arguments); updateL64BakeBar(); return r; }));

    if (typeof document !== 'undefined' && !document.__sv5L64BCapture) {
      document.__sv5L64BCapture = true;
      document.addEventListener('click', (ev) => {
        if (ev.target?.closest?.('#sv5-l64-btn')) { setTimeout(updateL64BakeBar, 0); return; }
        const dl = ev.target?.closest?.('#sv5-mq5-download'), cp = ev.target?.closest?.('#sv5-mq5-copy');
        if (!dl && !cp) return;
        enhanceMQ5ModalPreview();
        const ta = document.getElementById('sv5-mq5-code'); if (!ta?.value) return;
        ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
        if (dl) {
          const u = URL.createObjectURL(new Blob([ta.value], { type: 'text/plain;charset=utf-8' })), a = document.createElement('a');
          a.href = u; a.download = resolveModalFilename(); document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(u), 1000);
          dl.textContent = '✅ Descargado (L6-4B)'; setTimeout(() => { dl.textContent = '⬇ Descargar .mq5'; }, 1800);
        } else {
          const done = () => { cp.textContent = '✅ Copiado (L6-4B)'; setTimeout(() => { cp.textContent = '📋 Copiar Código'; }, 1600); };
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(ta.value).then(done).catch(done);
          else { ta.focus(); ta.select(); try { document.execCommand('copy'); } catch (_) {} done(); }
        }
      }, true);
      if (!_bodyObs && document.body && typeof MutationObserver !== 'undefined') {
        _bodyObs = new MutationObserver(() => {
          enhanceMQ5ModalPreview();
          if (document.getElementById('sv5-l64-modal')) { attachModalObserver(); if (!document.getElementById('sv5-l64b-bake-bar')) updateL64BakeBar(); }
        });
        _bodyObs.observe(document.body, { childList: true });
      }
    }
  }

  function init() { installHooks(); if (typeof document !== 'undefined') { enhanceMQ5ModalPreview(); updateL64BakeBar(); setTimeout(installHooks, 800); } }

  const API = {
    VERSION, START_TAG, END_TAG, MQL_MARKER, sanitizeConfig, parseBakedFilter, stripBakedFilter,
    bakeFilterIntoCode, formatFilterSummary, resolveExportFilterCfg, buildMQL5Inputs, buildMQL5Engine,
    injectMQL5Filter, allowBakedBar, getLastBakedStats: () => Object.assign({}, _bakedStats),
    bakeActiveEditorBot, unbakeActiveEditorBot, syncBakedToGlobal, installHooks, init
  };
  global.SV5M3NewsExport = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init(); }
})(typeof window !== 'undefined' ? window : globalThis);
// FIN modules/sv5-l64-news-export.js