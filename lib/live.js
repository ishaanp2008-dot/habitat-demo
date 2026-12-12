/* Habitat live mode: both agents run in this browser, against the Anthropic API, with the
   visitor's own API key. There is no server in between: every request goes from this page
   straight to https://api.anthropic.com/v1/messages. It runs the recorder's own engine
   (lib/engine.js, built from core.js and demo/engine.js by demo/build-browser-engine.js):
   the same agents, budget guard, retries, waits, agreement checks and outcomes.
   The key is kept in memory only, never stored or shown. How it works: demo/LIVE.md.
   Defines one global, HabitatLive. */
(function (root) {
  'use strict';

  var REAL_BASE = 'https://api.anthropic.com';
  var BROWSER_HEADER = 'anthropic-dangerous-direct-browser-access';
  // The caps cover the default run many times over (about $0.25 for six
  // questions, $0.55 for twelve, in the recording) and still leave each agent
  // room for the guard's worst-case reservation, about $0.35 before every
  // research call (demo/test/live-default.test.js checks this).
  var DEFAULT_CAP = { 'day2-quick': 3, day2: 5, quick: 3, day1: 5 };
  var MIN_CAP = 1;
  var MAX_CAP = 20;
  var ASK_CAP = 0.5;
  var BUSY_MAX_WAIT_MS = 5 * 60 * 1000; // a busy API is waited out for at most 5 minutes per call
  var STOPPED = {};
  var noop = function () {};

  // The default live run is "today's questions, with yesterday's brain": the
  // second day's twelve questions (QUESTIONS_DAY2) on the brain a first day
  // built, its facts and its answers. On the page that first day is the
  // recorded one (brainFrom: its run file), so a visitor's run starts where
  // the recorded day one ended, as the recorded day two did.
  // The quick run is six of the twelve, renumbered 1 to 6, chosen so the mix
  // stays what the recorded day two measured (34 of 40 answers from the
  // brain): one exact repeat (1), four rewordings answered through the gate,
  // in four states (2 Texas, 4 Florida, 8 New York, 12 California), and one
  // question that must be researched, Georgia's auto limits (11), where the
  // Ohio and Texas limits on file match the words and are set aside.
  var DAY2_QUICK = [1, 2, 4, 8, 11, 12];
  var SETS = [
    { id: 'day2-quick', label: 'Today\'s questions, with yesterday\'s brain: six of them', questions: 6, needs: 'day1', brain: 'day1', isDefault: true },
    { id: 'day2', label: 'Today\'s questions, with yesterday\'s brain: all twelve', questions: 12, needs: 'day1', brain: 'day1' },
    { id: 'quick', label: 'Quick run: six questions, the brain starts empty', questions: 6, brain: 'empty' },
    { id: 'day1', label: 'First day: twelve questions, the brain starts empty', questions: 12, brain: 'empty' },
  ];
  var TITLES = {
    'day2-quick': 'Second day, six questions: memory carried over', day2: 'Second day: memory carried over',
    quick: 'Quick run: memory starts empty', day1: 'First day: memory starts empty',
  };
  var AGENT_NAME = { without: 'Without Habitat', with: 'With Habitat' };
  // The line a With Habitat answer gets when it came from what a first day
  // filed (a day-two run): the brain is the product, and the answer says so.
  var FILED_DAY1 = 'From the brain, filed on day one.';
  var FILED_DAY1_HALF = 'The part from the brain was filed on day one.';
  var OUTCOME_WORDS = {
    on_file: 'answered from the brain', half_on_file: 'answered partly from the brain', went_out: 'researched on the web',
    not_reused: 'researched after setting aside another state\'s rule', fresh_only: 'researched fresh on purpose',
  };

  /* --------------------------------------------------------------- helpers */

  function plain(message, code) { var e = new Error(message); e.code = code || 'other'; return e; }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function money(x) { return '$' + (Number(x) || 0).toFixed(2); }
  function round(x, d) { var k = Math.pow(10, d); return Math.round((Number(x) || 0) * k) / k; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function clip(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function later(fn) { root.setTimeout(function () { try { fn(); } catch (e) { /* narration only */ } }, 0); }
  function randomHex(n) {
    var bytes = new Uint8Array(n);
    try { root.crypto.getRandomValues(bytes); } catch (e) { for (var i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256); }
    var s = '';
    for (var j = 0; j < n; j++) s += (bytes[j] < 16 ? '0' : '') + bytes[j].toString(16);
    return s;
  }
  // "about 45 seconds", "about 2 minutes". The page says no dates.
  function durationWords(ms) {
    return ms < 90000 ? 'about ' + Math.max(5, Math.round(ms / 5000) * 5) + ' seconds' : 'about ' + Math.round(ms / 60000) + ' minutes';
  }
  function pct(part, whole) { return whole > 0 ? round((1 - part / whole) * 100, 1) : null; }
  function emitter(onEvent) {
    return function (ev) {
      if (typeof onEvent !== 'function') return;
      try { onEvent(ev); } catch (e) { /* the page's handler never stops a run */ }
    };
  }
  function linkSignal(signal, abort) {
    if (!signal || typeof signal.addEventListener !== 'function') return noop;
    if (signal.aborted) { abort(); return noop; }
    var f = function () { abort(); };
    signal.addEventListener('abort', f, { once: true });
    return function () { signal.removeEventListener('abort', f); };
  }

  /* ---------------------------------------------------------- the engine */

  var ENGINE_SRC = (function () {
    try {
      var s = root.document && root.document.currentScript;
      if (s && s.src) return new root.URL('engine.js', s.src).href;
    } catch (e) { /* fall back below */ }
    return 'lib/engine.js';
  })();
  var loading = null;
  var M = null;
  function engineLoaded() { return !!(root.HabitatEngine && typeof root.HabitatEngine.require === 'function'); }
  // Loads lib/engine.js once, if the page has not already.
  function load() {
    if (engineLoaded()) return Promise.resolve(true);
    if (loading) return loading;
    var doc = root.document;
    if (!doc || typeof doc.createElement !== 'function') return Promise.reject(plain('The live engine (lib/engine.js) is not loaded.'));
    loading = new Promise(function (resolve, reject) {
      var s = doc.createElement('script');
      s.src = ENGINE_SRC;
      s.async = true;
      s.onload = function () { if (engineLoaded()) resolve(true); else { loading = null; reject(plain('The live engine did not start in this browser.')); } };
      s.onerror = function () { loading = null; reject(plain('Could not load the live engine (lib/engine.js). Check the connection and try again.', 'network')); };
      (doc.head || doc.documentElement).appendChild(s);
    });
    return loading;
  }
  function mods() {
    if (M) return M;
    if (!engineLoaded()) return null;
    var E = root.HabitatEngine;
    var engine = E.require('demo/engine.js');
    M = {
      E: E, engine: engine, core: engine.core,
      T: E.require('demo/transport.js'), config: E.require('demo/config.js'), Q: E.require('demo/questions.js'), V: E.require('demo/validate.js'),
    };
    return M;
  }
  function ready() {
    return load().then(function () {
      var m = mods();
      if (!m) throw plain('The live engine is not loaded.');
      return m;
    });
  }
  function streamingSupported() {
    try {
      if (typeof root.fetch !== 'function' || typeof root.AbortController !== 'function' || typeof root.TextDecoder !== 'function') return false;
      if (typeof root.ReadableStream !== 'function' || typeof root.ReadableStream.prototype.getReader !== 'function') return false;
      if (typeof root.URL !== 'function' || typeof root.URLSearchParams !== 'function' || typeof Symbol !== 'function' || !Symbol.asyncIterator) return false;
      new RegExp('(?<![A-Za-z])b'); // the state rules use lookbehind
      return engineLoaded() || !!(root.document && typeof root.document.createElement === 'function');
    } catch (e) { return false; }
  }

  /* ----------------------------------------------------- where calls go */

  // Always https://api.anthropic.com. The one exception is for local testing:
  // a page served from localhost or 127.0.0.1 with ?api=http://127.0.0.1:<port>
  // sends there instead, and its runs are rehearsals (test data), exactly as
  // the recorder treats any other address. On any other host it is ignored.
  function target() {
    var base = REAL_BASE;
    try {
      var loc = root.location;
      var host = loc && loc.hostname;
      if (host === 'localhost' || host === '127.0.0.1') {
        var api = new root.URLSearchParams(String(loc.search || '')).get('api');
        var m = api && /^(http:\/\/127\.0\.0\.1:\d{1,5})\/?$/.exec(api);
        if (m) base = m[1];
      }
    } catch (e) { base = REAL_BASE; }
    var rehearsal = base !== REAL_BASE;
    return { base: base, endpoint: base + '/v1/messages', host: base.replace(/^https?:\/\//, ''), rehearsal: rehearsal, kind: rehearsal ? 'rehearsal' : 'live-api' };
  }

  /* ---------------------------------------------------------------- the key */

  // Held in this closure only: never written to storage, the address, the
  // run, an event, an error or the console. forget() drops it and stops
  // anything still using it.
  var session = { key: null, stoppers: new Set(), running: false };
  function cleanKey(k) {
    if (typeof k !== 'string') return null;
    k = k.trim();
    return /^sk-ant-[A-Za-z0-9_-]{10,}$/.test(k) ? k : null;
  }
  function keyFor(given) {
    if (given !== undefined && given !== null && given !== '') {
      var k = cleanKey(given);
      if (!k) throw plain('That does not look like an Anthropic API key. Keys start with sk-ant-.', 'auth');
      session.key = k;
      return k;
    }
    if (session.key) return session.key;
    throw plain('Paste your Anthropic API key first.', 'auth');
  }
  function forget() {
    session.key = null;
    session.stoppers.forEach(function (stop) { try { stop('forget'); } catch (e) { /* already stopped */ } });
    session.stoppers.clear();
  }

  /* --------------------------------------------- the browser's fetch path */

  function stopError(m) {
    var e = new m.T.TransportError('aborted', 'the run was stopped');
    e.name = 'StopError'; // the engine's word for a stop: the step says "the run was stopped"
    e.stopped = true;
    return e;
  }
  var EMPTY_HEADERS = { get: function () { return null; }, entries: function () { return [][Symbol.iterator](); } };
  // A call cut off by Stop after it was sent: reading it fails with the stop.
  // The transport books such a call at its worst case, as for any call that
  // was sent and never finished.
  function stoppedResponse(m) {
    var fail = function () { return Promise.reject(stopError(m)); };
    var body = {};
    body[Symbol.asyncIterator] = function () { return { next: fail, return: function () { return Promise.resolve({ done: true, value: undefined }); } }; };
    return { ok: true, status: 200, statusText: 'OK', headers: EMPTY_HEADERS, text: fail, json: fail, body: body };
  }
  // Which of the engine's calls a request is, from its prompt.
  function classify(bodyText) {
    try {
      var b = JSON.parse(bodyText);
      var sys = typeof b.system === 'string' ? b.system : Array.isArray(b.system) ? b.system.map(function (x) { return (x && x.text) || ''; }).join('\n') : '';
      if (/memory gate/i.test(sys)) return { kind: 'gate' };
      if (/completing a partial answer/i.test(sys)) return { kind: 'gap-fill' };
      if (/compare two answers/i.test(sys)) return { kind: 'check' };
      if (/research analyst/i.test(sys)) return { kind: 'research', facts: /FACTS:/.test(sys) };
    } catch (e) { /* not JSON */ }
    return { kind: 'other' };
  }
  // Watches a streamed answer go by (without changing a byte) for the start
  // of thinking and of the written answer, so the page can say so.
  function sniffer(tap) {
    var dec = new root.TextDecoder();
    var buf = '';
    var re = /"content_block"\s*:\s*\{[^{}]*"type"\s*:\s*"(text|thinking|redacted_thinking)"/;
    return function (chunk) {
      try {
        buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
        var i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          var ev = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (ev.indexOf('content_block_start') < 0) continue;
          var m = re.exec(ev.slice(0, 400));
          if (m) { var what = m[1] === 'text' ? 'text' : 'thinking'; later(function () { tap(what); }); }
        }
        if (buf.length > 4000000) buf = '';
      } catch (e) { buf = ''; }
    };
  }
  function wrapResponse(m, res, stop, tap, cleanup) {
    var finished = false;
    var finish = function () { if (!finished) { finished = true; cleanup(); } };
    var convert = function (err) { finish(); throw stop.aborted ? stopError(m) : err; };
    var out = {
      ok: res.ok, status: res.status, statusText: res.statusText, headers: res.headers,
      text: function () { return res.text().then(function (t) { finish(); return t; }, convert); },
      json: function () { return res.json().then(function (j) { finish(); return j; }, convert); },
      body: null,
    };
    if (res.body && typeof res.body.getReader === 'function') {
      var sniff = tap ? sniffer(tap) : null;
      var reader = null;
      out.body = {};
      out.body[Symbol.asyncIterator] = function () {
        reader = reader || res.body.getReader();
        return {
          next: function () {
            return reader.read().then(function (r) {
              if (r.done) finish(); else if (sniff) sniff(r.value);
              return r;
            }, convert);
          },
          return: function () {
            finish();
            try { var p = reader.cancel(); if (p && p.catch) p.catch(noop); } catch (e) { /* already closed */ }
            return Promise.resolve({ done: true, value: undefined });
          },
        };
      };
    }
    return out;
  }
  // The fetch the transport uses: only to the messages endpoint, with the
  // header the API requires from a browser, without cookies or a referrer.
  // Stop aborts a call in flight at once; nothing is sent after it.
  function makeFetch(m, o) {
    return function (url, init) {
      init = init || {};
      if (String(url) !== o.endpoint) return Promise.reject(new TypeError('Live mode only sends to ' + o.endpoint));
      if (o.stop.aborted) return Promise.reject(new TypeError('stopped before sending'));
      var ac = new root.AbortController();
      var cut = function () { try { ac.abort(); } catch (e) { /* aborted */ } };
      var timeout = init.signal || null;
      if (timeout) { if (timeout.aborted) cut(); else timeout.addEventListener('abort', cut); }
      var onStop = null;
      var stopped = new Promise(function (resolve) { onStop = function () { cut(); resolve(STOPPED); }; o.stop.addEventListener('abort', onStop); });
      var cleanup = function () { o.stop.removeEventListener('abort', onStop); if (timeout) timeout.removeEventListener('abort', cut); };
      var headers = Object.assign({}, init.headers);
      headers[BROWSER_HEADER] = 'true';
      var tap = o.onRequest ? o.onRequest(classify(init.body)) : null;
      var req = root.fetch(url, {
        method: 'POST', headers: headers, body: init.body, signal: ac.signal,
        credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', mode: 'cors',
      });
      return Promise.race([req, stopped]).then(function (res) {
        if (res === STOPPED) {
          req.then(function (r) { try { if (r.body) r.body.cancel().catch(noop); } catch (e) { /* closed */ } }, noop);
          cleanup();
          return stoppedResponse(m);
        }
        return wrapResponse(m, res, o.stop, tap, cleanup);
      }, function (err) {
        cleanup();
        if (o.stop.aborted) return stoppedResponse(m);
        throw err;
      });
    };
  }
  // The transport's wait before a retry. Stop ends it at once.
  function makeSleep(m, stop, onWait) {
    return function (ms) {
      if (onWait) { try { onWait(ms); } catch (e) { /* narration only */ } }
      return new Promise(function (resolve, reject) {
        if (stop.aborted) { reject(stopError(m)); return; }
        var onAbort = function () { root.clearTimeout(t); reject(stopError(m)); };
        var t = root.setTimeout(function () { stop.removeEventListener('abort', onAbort); resolve(); }, ms);
        stop.addEventListener('abort', onAbort, { once: true });
      });
    };
  }
  function browserConfig(m, base, o) {
    var c = m.config;
    var busy = Object.assign({}, c.API.busy, { maxWaitMs: BUSY_MAX_WAIT_MS }, o && o.busyMaxTries !== undefined ? { maxTries: o.busyMaxTries } : {});
    var api = Object.assign({}, c.API, { baseUrl: base, busy: busy }, o && o.retries !== undefined ? { retries: o.retries } : {});
    return Object.assign({}, c, { API: api });
  }
  // A client for one run, ask or key check: the recorder's own transport
  // (demo/transport.js realClient) on the browser's fetch path.
  function makeClient(m, key, o) {
    var busyInfo = null;
    var client = m.T.realClient(key, browserConfig(m, o.target.base, o.cfg), {
      baseUrl: o.target.base,
      fetch: makeFetch(m, { endpoint: o.target.endpoint, stop: o.stop, onRequest: o.onRequest }),
      sleep: makeSleep(m, o.stop, function (ms) { var b = busyInfo; busyInfo = null; if (o.onWait) o.onWait(ms, b); }),
      onBusy: function (b) { busyInfo = b; },
    });
    return client;
  }
  function waitReason(ms, b) {
    var s = Math.max(1, Math.round(ms / 1000));
    if (b && b.rateLimited) return 'The API asked this key to slow down, so the run waits ' + s + ' seconds and tries again. Waiting is not counted in the agents\' times.';
    if (b) return 'The API is busy right now, so the run waits ' + s + ' seconds and tries again. Waiting is not counted in the agents\' times.';
    return 'An API call did not go through, so the run waits ' + s + ' seconds and tries it again.';
  }

  /* ------------------------------------------------------- plain failures */

  function failureOf(e) {
    if (!e) return null;
    var msg = String(e.message || '');
    if (e.code === 'billing') return { code: 'credit' };
    if (e.status === 403 || e.apiType === 'permission_error') return { code: 'permission', why: 'access' };
    if (e.code === 'auth') return { code: 'auth' };
    if (e.status === 404 || e.apiType === 'not_found_error') return { code: 'permission', why: 'model' };
    if (e.status === 400 && /web.?search|server tool|tools?\b|tool type|input tag/i.test(msg)) return { code: 'permission', why: 'search' };
    if (e.code === 'rate_limited') return { code: 'rate_limited' };
    if (e.status === 529 || e.status === 503 || e.apiType === 'overloaded_error' || e.busyGaveUp) return { code: 'rate_limited', why: 'busy' };
    if (e.code === 'network') return { code: 'network' };
    if (e.code === 'aborted') return null;
    return { code: 'other' };
  }
  function failureMessage(m, f) {
    var models = m ? m.config.MODELS.research + ' and ' + m.config.MODELS.helper : 'the two models this demo runs';
    switch (f.code) {
      case 'ok': return 'The key works.';
      case 'auth': return 'The API did not accept this key. Check that you pasted all of it, or make a new key in the Anthropic console.';
      case 'credit': return 'This key\'s account is out of credit or at its spending limit. Add credit in the Anthropic console under Billing, then try again.';
      case 'permission':
        if (f.why === 'search') return 'Web search is turned off for this key\'s organization. An admin can turn it on in the Anthropic console, then try again.';
        if (f.why === 'model') return 'This key cannot use ' + models + ', the models this demo runs. Use a key from a workspace that can.';
        return 'This key is not allowed to make the calls this demo needs. Check its workspace settings in the Anthropic console.';
      case 'rate_limited':
        if (f.why === 'busy') return 'The API is too busy right now. Wait a few minutes and try again, or watch the recorded run.';
        return 'The API is rate limiting this key right now. Wait a few minutes and try again, or watch the recorded run.';
      case 'network': return 'This browser could not reach the Anthropic API. Check the connection, then try again.';
      default: return 'The API answered with an error this demo did not expect. Try again in a minute, or watch the recorded run.';
    }
  }
  // A failed step's own sentence, unless it carries the API's raw error text:
  // then only its status.
  function stepProblem(half) {
    var note = String(half.note || half.why || '');
    var raw = /API (\d{3})\b/.exec(note);
    if (raw) return 'this question failed because the API answered with an error (status ' + raw[1] + ').';
    return note || 'this question did not finish.';
  }
  // The most telling failure in a list of the transport's error records.
  function worstFailure(list) {
    var rank = { credit: 6, auth: 5, permission: 4, rate_limited: 3, network: 2, other: 1 };
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var f = failureOf(list[i]);
      if (f && (!best || rank[f.code] > rank[best.code])) best = f;
    }
    return best;
  }

  /* ------------------------------------------------------ what is happening */

  // One or two states by name; more as a count, so the line stays short once
  // the brain holds many states.
  function setAsideText(m, refused) {
    var labels = [];
    (refused || []).forEach(function (r) { var l = m.Q.labelOf(r.contextId); if (labels.indexOf(l) < 0) labels.push(l); });
    if (!labels.length) return 'Setting aside rules from other states';
    if (labels.length === 1) return (refused.length === 1 ? 'Setting aside a ' + labels[0] + ' rule' : 'Setting aside ' + labels[0] + ' rules');
    if (labels.length === 2) return 'Setting aside rules from ' + labels[0] + ' and ' + labels[1];
    return 'Setting aside rules from ' + labels.length + ' other states';
  }
  // The engine's labels and core.js's step notes, in plain words. null keeps
  // the phase that is already showing. state (one per question) remembers
  // that the brain was skipped on purpose for a question about the current rule.
  function phaseText(m, p, state) {
    if (p.tapped === 'text') return 'Writing the answer';
    if (p.tapped === 'thinking') return 'Thinking';
    var t = p.text || '';
    var x;
    if (!t) {
      if (p.label === 'Researched on the web') return 'Researching on the web';
      if (p.label === 'Looked in memory') return 'Checking the brain';
      if (/^Skipped memory/.test(p.label || '')) { if (state) state.fresh = true; return 'Skipping the brain: the question asks for the current rule'; }
      return null;
    }
    if ((x = /^Searching: (.+)$/.exec(t))) return 'Searching the web: ' + clip(x[1], 90);
    if (/^Searching \(query/.test(t)) return 'Searching the web';
    if ((x = /^Got (\d+) result/.exec(t))) return x[1] === '0' ? 'The search found no pages' : 'Reading ' + plural(Number(x[1]), 'page', 'pages');
    if (/^exact repeat/.test(t)) return 'Found the same question in the brain';
    if (/^context: \d+ other context/.test(t)) return setAsideText(m, p.refused);
    if (/^checking memory \(gate\)/.test(t)) return 'Checking whether the facts on file answer it';
    if (/^memory: already established/.test(t)) return 'The brain already knows its facts do not answer this';
    if (/^filling the gap/.test(t)) return 'Looking up only the missing piece';
    if (/^(no usable match|memory empty)/.test(t)) return state && state.fresh ? 'Researching it fresh on the web' : 'Nothing on file answers it: researching on the web';
    if ((x = /^answered from (\d+) stored fact/.exec(t))) return 'Answering from ' + plural(Number(x[1]), 'fact', 'facts') + ' in the brain';
    if ((x = /^stored (\d+) new fact/.exec(t))) return 'Filing ' + plural(Number(x[1]), 'new fact', 'new facts') + ' in the brain';
    return null;
  }
  // Keeps each agent's events in order: a question's start and phases never
  // come before the previous question's step_done, though the engine starts
  // the next question before its event for the last one is read.
  // askedOnDayOne(text) (a day-two run only): whether the brain's first day
  // asked this question, so an exact repeat is said as filed on day one.
  function makeLanes(m, emit, now, askedOnDayOne) {
    var lanes = {};
    ['without', 'with'].forEach(function (a) { lanes[a] = { open: null, latest: 0, buffer: null, lastText: null }; });
    function apply(lane, p) {
      if (p.type === 'step_start') {
        lane.open = p.n; lane.lastText = null; lane.fresh = false; lane.question = p.question;
        emit({ type: 'step_start', agent: p.agent, n: p.n, question: p.question, at: p.at, startMs: p.startMs });
        return;
      }
      if (lane.open !== p.n) return;
      var text = phaseText(m, p, lane);
      if (text === 'Found the same question in the brain' && askedOnDayOne && askedOnDayOne(lane.question)) text = 'Found this question in the brain, filed on day one';
      if (!text || text === lane.lastText) return;
      lane.lastText = text;
      emit({ type: 'phase', agent: p.agent, n: p.n, text: text, at: p.at });
    }
    function route(lane, p) {
      if (lane.buffer) { lane.buffer.push(p); return; }
      if (p.type === 'step_start' && lane.open !== null) { lane.buffer = [p]; return; }
      apply(lane, p);
    }
    return {
      hook: function (p) {
        var lane = lanes[p.agent];
        if (!lane) return;
        p.at = now();
        if (p.type === 'step_start') lane.latest = p.n;
        route(lane, p);
      },
      tap: function (agent) {
        return function (what) { var lane = lanes[agent]; if (lane) route(lane, { type: 'phase', agent: agent, n: lane.latest, tapped: what, at: now() }); };
      },
      done: function (agent, n) {
        var lane = lanes[agent];
        if (lane.open === n) lane.open = null;
        if (lane.buffer && lane.open === null) {
          var b = lane.buffer;
          lane.buffer = null;
          for (var i = 0; i < b.length; i++) route(lane, b[i]);
        }
      },
    };
  }

  /* ---------------------------------------------------------- the sets */

  function setById(id) {
    for (var i = 0; i < SETS.length; i++) if (SETS[i].id === id) return SETS[i];
    throw plain('Unknown question set "' + id + '". Use day2-quick, day2, quick or day1.');
  }
  // The engine's question entries for a set (with `intended` and `kind`).
  // The quick second day keeps each question's place in the twelve as `day2n`.
  function questionsOf(m, id) {
    if (id === 'quick') return m.Q.QUESTIONS.slice(0, 6);
    if (id === 'day2') return m.Q.QUESTIONS_DAY2;
    if (id === 'day2-quick') {
      return DAY2_QUICK.map(function (n, i) {
        var q = m.Q.QUESTIONS_DAY2.filter(function (x) { return x.n === n; })[0];
        return Object.assign({}, q, { n: i + 1, day2n: n });
      });
    }
    return m.Q.QUESTIONS;
  }
  function sets() {
    var m = mods();
    return SETS.map(function (s) {
      var out = { id: s.id, label: s.label, questions: s.questions, capUsd: DEFAULT_CAP[s.id], brain: s.brain };
      if (s.needs) out.needs = s.needs;
      if (s.isDefault) out.isDefault = true;
      if (m) out.list = m.Q.publicQuestions(questionsOf(m, s.id));
      return out;
    });
  }
  function capOf(setId, capUsd) {
    var cap = capUsd === undefined || capUsd === null ? DEFAULT_CAP[setId] : Number(capUsd);
    if (!isFinite(cap) || cap < MIN_CAP || cap > MAX_CAP) throw plain('The cap must be between ' + money(MIN_CAP) + ' and ' + money(MAX_CAP) + '.');
    return round(cap, 2);
  }
  // The cap covers both agents and the agreement checks together. The checks
  // get a small share; the agents split the rest by how many research calls
  // each is expected to make, plus one, so each can afford its own work.
  function splitCap(m, setId, total) {
    var qs = questionsOf(m, setId);
    var research = function (q) { return ['went_out', 'not_reused', 'fresh_only'].indexOf(q.intended) >= 0 ? 1 : q.intended === 'half_on_file' ? 0.5 : 0; };
    var wNeed = qs.length + 1;
    var hNeed = qs.reduce(function (s, q) { return s + research(q); }, 0) + 1;
    var checkUsd = round(Math.min(m.config.CAPS.checkUsd, total * 0.05), 2);
    var agents = total - checkUsd;
    var withoutUsd = Math.floor(agents * wNeed / (wNeed + hNeed) * 100) / 100;
    var withUsd = Math.floor((agents - withoutUsd) * 100 + 1e-6) / 100;
    return { withoutUsd: withoutUsd, withUsd: withUsd, checkUsd: checkUsd, totalUsd: total };
  }

  /* ------------------------------------------------------------- brains */

  // What each run's brain holds beyond its run file: the facts and answers
  // its typed questions filed. Kept for the page session only.
  var brains = new WeakMap();
  function brainOf(run) {
    var b = brains.get(run);
    if (!b) { b = { memory: null, facts: [], steps: [], questions: [] }; brains.set(run, b); }
    return b;
  }
  function asRunWithAsks(run, b) {
    return { questions: (run.questions || []).concat(b.questions), steps: (run.steps || []).concat(b.steps), facts: (run.facts || []).concat(b.facts) };
  }
  // The brain a second day starts from: the finished first day's own memory
  // when it ran in this page, otherwise rebuilt from its run file the way the
  // server's ask does it: its facts, and its answers for exact repeats, each
  // fact with the use count it earned that day (core ranks on it). A first
  // day is a run whose brain started empty and whose questions start with the
  // first day's twelve, in order: a live first day, or the recorded first day
  // (forty questions, the twelve first). Facts its typed questions filed are
  // carried too.
  function memoryFrom(m, run, kind) {
    if (!run || typeof run !== 'object' || run.schema !== 1 || !run.provenance || !Array.isArray(run.facts) || !Array.isArray(run.steps)) {
      throw plain('The second day needs a finished first day to carry the brain over from. Run the first day, or pick the recorded first day.');
    }
    var k = run.provenance.kind;
    if (k === 'mock') throw plain('The second day cannot start from test data. Use a first day run against the real API.');
    if (k === 'rehearsal' && kind === 'live-api') throw plain('The second day cannot start from a rehearsal. Use a first day run against the real API.');
    var have = (run.questions || []).map(function (q) { return q.text; });
    var firstDay = run.provenance.memoryAtStart === 'empty' && m.Q.QUESTIONS.every(function (q, i) { return have[i] === q.text; });
    if (!firstDay) {
      throw plain('The second day carries over the brain of a full first day (all twelve questions). Run the first day, or pick the recorded first day.');
    }
    var b = brains.get(run) || { memory: null, facts: [], steps: [], questions: [] };
    var mem;
    if (b.memory) {
      mem = { cache: clone(b.memory.cache), facts: clone(b.memory.facts) };
    } else {
      var clean = m.engine.sanitizeFacts(run.facts, 'base');
      var ids = new Set(clean.map(function (f) { return f.id; }));
      var uses = {};
      run.facts.forEach(function (f) { if (f && Array.isArray(f.usedAtSteps)) uses[f.id] = f.usedAtSteps.length; });
      var cache = m.core.emptyCache();
      cache.facts = clean.map(function (f) { var cf = m.engine.coreFact(f); cf.uses = uses[f.id] || 0; return cf; });
      cache.answers = m.engine.answersFromRun(run, ids);
      mem = { cache: cache, facts: clone(run.facts.filter(function (f) { return ids.has(f.id); })) };
    }
    if (b.facts.length) {
      var have = new Set(mem.facts.map(function (f) { return f.id; }));
      var extra = m.engine.sanitizeFacts(b.facts, 'base').filter(function (f) { return !have.has(f.id); });
      mem.cache.facts = mem.cache.facts.concat(extra.map(m.engine.coreFact));
      extra.forEach(function (f) { have.add(f.id); });
      mem.cache.answers = mem.cache.answers.concat(m.engine.answersFromRun({ questions: b.questions, steps: b.steps }, have));
      mem.facts = mem.facts.concat(clone(b.facts.filter(function (f) { return extra.some(function (x) { return x.id === f.id; }); })));
    }
    return mem;
  }

  /* ------------------------------------------------------------ estimate */

  function callsOfStep(s) {
    var n = 0;
    var w = s.without; var h = s.with;
    if (w && w.status !== 'capped') n += 1 + (w.failedAttempt ? 1 : 0);
    if (h && h.status === 'ok') {
      var gate = (h.phases || []).some(function (p) { return p.label === 'Checked the facts on file'; });
      if (h.tier === 'gate') n += 1;
      else if (h.tier === 'gap-fill') n += 2;
      else if (h.tier === 'research') n += 1 + (gate ? 1 : 0);
      if (h.failedAttempt) n += 1;
    }
    if (s.check) n += 1;
    return n;
  }
  function callsOfIntended(qs, onFileAtStart) {
    var known = new Set(onFileAtStart || []);
    var n = 0;
    qs.forEach(function (q) {
      n += 1; // Without Habitat: one research call
      var had = known.has(q.contextId);
      if (q.intended === 'on_file') n += /exact repeat/.test(q.note || '') || q.kind === 'repeat' ? 0 : 1;
      else if (q.intended === 'half_on_file') n += 2;
      else n += 1 + (had && q.intended !== 'fresh_only' ? 1 : 0);
      if (q.intended === 'on_file' || q.intended === 'half_on_file') n += 1; // the agreement check
      known.add(q.contextId);
    });
    return n;
  }
  // The steps of a recorded run that asked a set's questions, in order, with
  // the same kind of brain: a second-day set only from a run whose brain was
  // carried over, a first-day set only from one that started empty (the same
  // words get another outcome on another brain). Every one must have been
  // answered by both agents; otherwise null.
  function recordedSteps(set, qs, run) {
    if (!run || !run.provenance || run.provenance.kind !== 'live-api' || !Array.isArray(run.steps) || !Array.isArray(run.questions)) return null;
    var carried = /^carried over/.test(String(run.provenance.memoryAtStart || ''));
    if (carried !== (set.brain === 'day1')) return null;
    var out = [];
    var j = 0;
    for (var i = 0; i < qs.length; i++) {
      var q = null;
      for (; j < run.questions.length; j++) if (run.questions[j].text === qs[i].text) { q = run.questions[j]; j++; break; }
      var s = q && run.steps.filter(function (x) { return x.n === q.n; })[0];
      if (!s || !s.without || !s.with || s.without.status !== 'ok' || s.with.status !== 'ok') return null;
      out.push(s);
    }
    return out.length ? out : null;
  }
  // What the recording measured on those steps: each agent's spend and time,
  // and the With Habitat outcomes.
  function measured(steps) {
    var e = { withoutUsd: 0, withUsd: 0, checkUsd: 0, withoutMs: 0, withMs: 0, fromBrain: 0, researched: 0, setAside: 0 };
    steps.forEach(function (s) {
      e.withoutUsd += s.without.costUsd || 0; e.withUsd += s.with.costUsd || 0; e.checkUsd += s.check && s.check.costUsd ? s.check.costUsd : 0;
      e.withoutMs += s.without.ms || 0; e.withMs += s.with.ms || 0;
      if (s.with.outcome === 'on_file' || s.with.outcome === 'half_on_file') e.fromBrain++;
      else e.researched++;
      if (s.with.outcome === 'not_reused') e.setAside++;
    });
    ['withoutUsd', 'withUsd', 'checkUsd'].forEach(function (k) { e[k] = round(e[k], 6); });
    e.withoutMs = round(e.withoutMs, 1); e.withMs = round(e.withMs, 1);
    e.cheaperPct = pct(e.withUsd, e.withoutUsd);
    e.fasterPct = pct(e.withMs, e.withoutMs);
    return e;
  }
  // estimate({ set, recordedRun, capUsd }): recordedRun is a run file or a
  // list of them (the page passes both recorded days); the one that asked
  // these questions on the same kind of brain is used.
  function estimate(o) {
    o = o || {};
    var set = setById(o.set || 'quick');
    var capUsd = capOf(set.id, o.capUsd);
    var m = mods();
    var runs = Array.isArray(o.recordedRun) ? o.recordedRun : o.recordedRun ? [o.recordedRun] : [];
    if (m) {
      var qs = questionsOf(m, set.id);
      var picked = null;
      for (var r = 0; r < runs.length && !picked; r++) picked = recordedSteps(set, qs, runs[r]);
      if (picked) {
        var e = measured(picked);
        var usd = e.withoutUsd + e.withUsd + e.checkUsd;
        var calls = picked.reduce(function (n, s) { return n + callsOfStep(s); }, 0);
        var wall = Math.max(e.withoutMs, e.withMs); // the two agents run side by side
        var mins = wall / 60000;
        return {
          questions: picked.length, calls: calls,
          usdLow: round(usd * 0.75, 2), usdHigh: round(Math.min(capUsd, usd * 1.5), 2),
          minutesLow: Math.max(1, Math.floor(mins * 0.8)), minutesHigh: Math.max(2, Math.ceil(mins * 2)),
          capUsd: capUsd,
          expected: e,
          basis: 'From the recorded run (real Anthropic API calls), where these ' + picked.length + ' questions cost ' + money(usd)
            + ' and took ' + durationWords(wall) + '; a new run varies with what the searches return, and the ' + money(capUsd) + ' cap is the most it can spend.',
        };
      }
    }
    if (!m) {
      return { questions: set.questions, calls: null, usdLow: null, usdHigh: null, minutesLow: null, minutesHigh: null, capUsd: capUsd, expected: null, basis: 'The live engine has not loaded yet, so there is no estimate.' };
    }
    var c = m.config;
    var qs2 = questionsOf(m, set.id);
    var cost = m.T.costOfCall;
    var lowR = cost(c.MODELS.research, { input_tokens: 20000, output_tokens: 600 }, 1, c.PRICES);
    var highR = cost(c.MODELS.research, { input_tokens: 60000, output_tokens: 1500 }, 3, c.PRICES);
    var helper = cost(c.MODELS.helper, { input_tokens: 3000, output_tokens: 200 }, 0, c.PRICES);
    var gap = cost(c.MODELS.helper, { input_tokens: 15000, output_tokens: 400 }, 2, c.PRICES);
    var researchCalls = qs2.length + qs2.filter(function (q) { return ['went_out', 'not_reused', 'fresh_only'].indexOf(q.intended) >= 0; }).length;
    var halves = qs2.filter(function (q) { return q.intended === 'half_on_file'; }).length;
    var small = qs2.length * 2; // gates and agreement checks, at most
    var onFileAtStart = set.brain === 'day1' ? m.Q.QUESTIONS.map(function (q) { return q.contextId; }) : [];
    return {
      questions: qs2.length, calls: callsOfIntended(qs2, onFileAtStart),
      usdLow: round(researchCalls * lowR + halves * gap + small * helper, 2),
      usdHigh: round(Math.min(capUsd, researchCalls * highR + halves * gap + small * helper), 2),
      minutesLow: Math.max(1, Math.floor(qs2.length * 20 / 60)), minutesHigh: Math.max(2, Math.ceil(qs2.length * 60 / 60)),
      capUsd: capUsd,
      expected: null,
      basis: 'No recorded run to go by, so this assumes each web research call reads 20,000 to 60,000 tokens, runs 1 to 3 searches and takes 20 to 60 seconds, at Anthropic\'s published prices; the '
        + money(capUsd) + ' cap is the most it can spend.',
    };
  }

  /* ------------------------------------------------------------ checkKey */

  function checkKey(key, o) {
    o = o || {};
    var k = cleanKey(key);
    if (!k) return Promise.resolve({ ok: false, code: 'auth', message: 'That does not look like an Anthropic API key. Keys start with sk-ant-.' });
    return ready().then(function (m) {
      var ctl = new root.AbortController();
      var stop = function () { ctl.abort(); };
      session.stoppers.add(stop);
      var unlink = linkSignal(o.signal, stop);
      var t = target();
      var client = makeClient(m, k, { target: t, stop: ctl.signal, cfg: { retries: 1, busyMaxTries: 0 } });
      var body = { model: m.config.MODELS.helper, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with the single word OK.' }] };
      return client.messages.create(body, { label: 'preflight' }).then(function () {
        session.key = k;
        var row = client.ledger[client.ledger.length - 1];
        var usd = row ? m.T.rowCostUsd(row) : 0;
        return { ok: true, code: 'ok', message: 'The key works. Checking it cost less than a cent.', costUsd: round(usd, 6), kind: client.kind };
      }, function () {
        if (ctl.signal.aborted) return { ok: false, code: 'other', message: 'The key check was stopped before it finished.' };
        var f = worstFailure(client.errors) || { code: 'other' };
        if (f.code === 'auth') session.key = null;
        return { ok: false, code: f.code, message: failureMessage(m, f) };
      }).then(function (r) { unlink(); session.stoppers.delete(stop); return r; });
    }, function (e) {
      return { ok: false, code: e.code === 'network' ? 'network' : 'other', message: e.message };
    });
  }

  /* --------------------------------------------------------------- start */

  async function start(o) {
    o = o || {};
    var m = await ready();
    if (!streamingSupported()) throw plain('This browser cannot stream answers from the API, so live mode is off here. Watch the recorded run instead.');
    var key = keyFor(o.key);
    var set = setById(o.set || 'quick');
    var total = capOf(set.id, o.capUsd);
    var t = target();
    var memory = null;
    var memoryNote = 'empty';
    var dayOne = null; // a second day: what its first day asked and filed
    if (set.brain === 'day1') {
      memory = memoryFrom(m, o.brainFrom, t.kind);
      memoryNote = 'carried over from ' + o.brainFrom.id;
      dayOne = {
        asked: new Set((o.brainFrom.questions || []).map(function (q) { return m.core.norm(q.text); })),
        facts: new Set(memory.facts.map(function (f) { return f.id; })),
      };
    }
    if (session.running) throw plain('A live run is already going. Stop it before starting another.');

    var emit = emitter(o.onEvent);
    var ctl = new root.AbortController();
    var why = { stop: null };
    var stopFor = function (reason) { if (!why.stop) why.stop = reason; ctl.abort(); };
    var stopper = function (reason) { stopFor(reason || 'user'); };
    var t0 = root.performance.now();
    var now = function () { return Math.round(root.performance.now() - t0); };
    var askedOnDayOne = dayOne ? function (text) { return dayOne.asked.has(m.core.norm(String(text || ''))); } : null;
    var lanes = makeLanes(m, emit, now, askedOnDayOne);
    // A second day's answer that came from what the first day filed says so
    // in its own sentence: every fact it used was on file when the run
    // started, and an exact repeat repeats a question the first day asked.
    var labelDayOne = function (n, half) {
      if (!dayOne || !half || half.status !== 'ok' || (half.outcome !== 'on_file' && half.outcome !== 'half_on_file')) return half;
      var used = half.used || [];
      if (!used.length || !used.every(function (id) { return dayOne.facts.has(id); })) return half;
      var q = qs.filter(function (x) { return x.n === n; })[0];
      if (half.tier === 'exact' && !(q && askedOnDayOne(q.text))) return half;
      var line = half.outcome === 'on_file' ? FILED_DAY1 : FILED_DAY1_HALF;
      var said = String(half.why || '');
      if (said.slice(-line.length) !== line) half.why = (said ? said + ' ' : '') + line;
      return half;
    };
    // The page's accuracy check (window.HabitatGrade, lib/grade.js) when it
    // is loaded: each answer graded as it lands. Without it, no grade.
    var gradeOf = function (n, half) {
      var G = root.HabitatGrade;
      if (!G || typeof G.gradeAnswer !== 'function' || !half || half.status !== 'ok' || !half.answer) return null;
      var q = qs.filter(function (x) { return x.n === n; })[0];
      if (!q) return null;
      try { var g = G.gradeAnswer(q.text, half.answer, q.contextId); return g && typeof g === 'object' ? clone(g) : null; } catch (e) { return null; }
    };
    var caps = splitCap(m, set.id, total);
    var client = makeClient(m, key, {
      target: t, stop: ctl.signal,
      onRequest: function (info) { return info.kind === 'research' ? lanes.tap(info.facts ? 'with' : 'without') : null; },
      onWait: function (ms, b) { emit({ type: 'wait', seconds: Math.max(1, Math.round(ms / 1000)), reason: waitReason(ms, b), at: now() }); },
    });
    var qs = questionsOf(m, set.id);
    var date = new Date().toISOString().slice(0, 10);
    var id = (t.rehearsal ? 'rehearsal-' : '') + 'live-' + set.id + '-' + date + '-' + randomHex(3);
    var title = TITLES[set.id] + (t.rehearsal ? ' (rehearsal, test data)' : '');
    var pub = m.Q.publicQuestions(qs);
    var memFacts = memory ? memory.facts : [];
    var steps = pub.map(function (q) { return { n: q.n, without: null, with: null, check: null }; });
    var stepOf = function (n) { return steps.filter(function (s) { return s.n === n; })[0]; };
    var intended = {};
    qs.forEach(function (q) { intended[q.n] = q.intended; });
    var spent = { without: 0, with: 0, check: 0 };
    var warned = new Set();
    var warn = function (text) { if (!warned.has(text)) { warned.add(text); emit({ type: 'warning', text: text, at: now() }); } };
    var failed = null;
    var errSeen = 0;
    var cappedSeen = {};
    var pendingFacts = [];

    // The run as it stands before the first answer: the page draws its
    // dashboard from this. run_done carries the finished run file.
    emit({
      type: 'run_start',
      run: {
        schema: 1, id: id, title: title,
        provenance: {
          kind: t.kind, recordedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), models: clone(m.config.MODELS),
          apiHost: t.host, memoryAtStart: memoryNote, gapFill: m.config.GAP_FILL, runtime: 'browser',
        },
        caps: { withoutUsd: caps.withoutUsd, withUsd: caps.withUsd }, capUsd: total, checkCapUsd: caps.checkUsd,
        notice: m.engine.NOTICE,
        contexts: m.Q.publicContexts().filter(function (c) { return pub.some(function (q) { return q.contextId === c.id; }) || memFacts.some(function (f) { return f.contextId === c.id; }); }),
        questions: clone(pub), steps: clone(steps), facts: clone(memFacts).map(function (f) { f.filedAtStep = 0; f.usedAtSteps = []; return f; }), totals: null,
        live: { set: set.id, capUsd: total, brainFrom: memory ? o.brainFrom.id : null },
      },
      at: 0,
    });

    function spend(agent) {
      var totalUsd = spent.without + spent.with + spent.check;
      emit({ type: 'spend', agent: agent, usd: round(spent[agent], 6), capUsd: agent === 'check' ? caps.checkUsd : caps[agent + 'Usd'], totalUsd: round(totalUsd, 6), totalCapUsd: total, at: now() });
    }
    function afterStep(agent, n, half) {
      // The transport's error records since the last answer: what went wrong, if anything did.
      var fresh = client.errors.slice(errSeen);
      errSeen = client.errors.length;
      if (half.status === 'error' && !(why.stop && why.stop !== 'error')) {
        var f = worstFailure(fresh);
        if (f && f.code !== 'other') {
          if (!failed) {
            failed = f;
            emit({ type: 'error', code: f.code, message: failureMessage(m, f), at: now() });
            stopFor('error');
          }
        } else if (!/^Not run: |the run was stopped/.test(half.note || half.why || '')) {
          warn('Question ' + n + ', ' + AGENT_NAME[agent] + ': ' + stepProblem(half));
        }
      }
      if (half.status === 'capped' && !cappedSeen[agent] && !(half.note || half.why || '').match(/^Not run: the run was stopped/)) {
        cappedSeen[agent] = true;
        warn(AGENT_NAME[agent] + ' stopped before question ' + n + ': the next call could cost more than what was left of its ' + money(caps[agent + 'Usd'])
          + ' share of the ' + money(total) + ' cap. It spent nothing more. The results compare only the questions both agents answered.');
      }
      if (agent === 'with' && half.status === 'ok' && intended[n] && half.outcome !== intended[n]) {
        warn('Question ' + n + ' was expected to be ' + OUTCOME_WORDS[intended[n]] + '; this time it was ' + (OUTCOME_WORDS[half.outcome] || 'answered') + '. ' + (half.why || ''));
      }
    }

    var done = null;
    session.running = true;
    session.stoppers.add(stopper);
    var unlink = linkSignal(o.signal, function () { stopFor('user'); });
    try {
      var it = m.engine.runRace({
        client: client, questions: qs, caps: { withoutUsd: caps.withoutUsd, withUsd: caps.withUsd }, check: true, signal: ctl.signal,
        id: id, title: title, memory: memory, memoryNote: memoryNote, keepMemory: true, gapFill: m.config.GAP_FILL,
        note: 'Run live in this browser with the visitor\'s own API key.', checkCapUsd: caps.checkUsd,
        onProgress: lanes.hook,
      });
      for await (var ev of it) {
        if (ev.event === 'fact') { pendingFacts.push(ev.data); continue; }
        if (ev.event === 'step') {
          var d = ev.data;
          var half = Object.assign({}, d);
          delete half.n; delete half.agent;
          if (d.agent === 'with') labelDayOne(d.n, half);
          var s = stepOf(d.n);
          s[d.agent] = half;
          var filed = d.agent === 'with' ? pendingFacts.splice(0) : [];
          var done1 = { type: 'step_done', agent: d.agent, n: d.n, step: clone(s), half: clone(half), facts: clone(filed), at: now() };
          var grade = gradeOf(d.n, half);
          if (grade) done1.grade = grade;
          emit(done1);
          lanes.done(d.agent, d.n);
          spent[d.agent] += half.costUsd || 0;
          spend(d.agent);
          afterStep(d.agent, d.n, half);
          continue;
        }
        if (ev.event === 'check') {
          var c = { agrees: ev.data.agrees, by: ev.data.by, note: ev.data.note, costUsd: ev.data.costUsd };
          var st = stepOf(ev.data.n);
          st.check = c;
          emit({ type: 'check', n: ev.data.n, check: clone(c), step: clone(st), at: now() });
          spent.check += c.costUsd || 0;
          spend('check');
          if (c.agrees === false) warn('Question ' + ev.data.n + ': the answer from the brain did not match fresh research. ' + (c.note || ''));
          continue;
        }
        if (ev.event === 'done') done = ev.data;
      }
    } catch (e) {
      done = null;
    } finally {
      // The engine's agents run on their own: when this loop ends early they
      // must be stopped too, or they would go on to the next questions.
      if (!done) stopFor('error');
      session.running = false;
      session.stoppers.delete(stopper);
      unlink();
    }
    if (!done) {
      var oops = 'Something went wrong inside the live engine, so the run stopped. Try again, or watch the recorded run.';
      emit({ type: 'error', code: 'other', message: oops, at: now() });
      throw plain(oops);
    }

    var run = done.runFile;
    run.provenance.runtime = 'browser';
    run.provenance.engineBundle = m.E.sourceHash;
    run.steps.forEach(function (st2) { labelDayOne(st2.n, st2.with); });
    run.live = { set: set.id, capUsd: total, brainFrom: memory ? o.brainFrom.id : null };
    brains.set(run, { memory: done.memory || null, facts: [], steps: [], questions: [] });
    var searchErrs = {};
    client.ledger.forEach(function (r) { Object.keys(r.searchErrors || {}).forEach(function (k2) { searchErrs[k2] = (searchErrs[k2] || 0) + r.searchErrors[k2]; }); });
    if (Object.keys(searchErrs).length) warn('The web search tool reported problems inside some answers (' + Object.keys(searchErrs).join(', ') + '), so those answers used fewer searches.');
    if (why.stop === 'user' || why.stop === 'forget') {
      var cut = run.steps.some(function (s) { return ['without', 'with'].some(function (a) { return s[a] && s[a].costEstimated && s[a].status === 'error'; }); });
      warn((why.stop === 'forget' ? 'The key was forgotten, so the run stopped.' : 'You stopped the run.') + ' Nothing more was sent.'
        + (cut ? ' A call that was cut off is counted at the most it could have cost, because the API had already started on it.' : ''));
    }
    var answered = run.steps.some(function (s) { return (s.without && s.without.status === 'ok') || (s.with && s.with.status === 'ok'); });
    if (!answered && !failed && why.stop !== 'user' && why.stop !== 'forget') {
      emit({ type: 'error', code: 'other', message: failureMessage(m, { code: 'other' }), at: now() });
    }
    var problems = m.V.validateRun(run);
    if (problems.length) warn('The run file did not pass its own checks: ' + problems.slice(0, 3).join('; ') + '.');
    emit({ type: 'run_done', run: clone(run), at: now() });
    return run;
  }

  /* ----------------------------------------------------------------- ask */

  async function ask(o) {
    o = o || {};
    var m = await ready();
    var text = String(o.text == null ? '' : o.text).replace(/\s+/g, ' ').trim();
    if (!text) throw plain('Type a question first.');
    var max = m.config.LIMITS.questionMaxChars;
    if (text.length > max) throw plain('Keep the question under ' + max + ' characters.');
    var run = o.run;
    if (!run || typeof run !== 'object' || !Array.isArray(run.facts) || !Array.isArray(run.steps) || !run.provenance) throw plain('Pick a run whose brain to ask.');
    var b = brainOf(run);
    var base = asRunWithAsks(run, b);
    var runKind = run.provenance.kind;
    var emit = emitter(o.onEvent);
    var askedAt = new Date().toISOString();
    var finish = function (r, kind) {
      var out = Object.assign({}, r, { question: text, kind: kind, testData: kind !== 'live-api', notice: m.engine.NOTICE, askedAt: askedAt });
      if (typeof out.why === 'string') {
        out.why = out.why.replace(/ ?Live research is (?:off on this server|off here|not available for this question right now), so nothing was looked up\./, o.research ? ' Nothing was looked up.' : ' Research was off for this question, so nothing was looked up.');
      }
      // The page's accuracy check, when lib/grade.js is loaded.
      var G = root.HabitatGrade;
      if (G && typeof G.gradeAnswer === 'function' && out.answer && (out.status === undefined || out.status === 'ok')) {
        try { var g = G.gradeAnswer(text, out.answer, out.contextId); if (g && typeof g === 'object') out.grade = g; } catch (e) { /* no grade */ }
      }
      return clone(out);
    };
    if (!o.research) {
      var r0 = await m.engine.ask({ question: text, baseRun: base, client: null, allowResearch: false });
      return finish(r0, runKind);
    }
    if (!streamingSupported()) throw plain('This browser cannot stream answers from the API, so live research is off here.');
    var key = keyFor(o.key);
    var t = target();
    var ctl = new root.AbortController();
    var stopper = function () { ctl.abort(); };
    session.stoppers.add(stopper);
    var unlink = linkSignal(o.signal, stopper);
    var t0 = root.performance.now();
    var now = function () { return Math.round(root.performance.now() - t0); };
    var last = null;
    var askState = { fresh: false };
    var phase = function (p) {
      p.at = now();
      var text2 = phaseText(m, p, askState);
      if (!text2 || text2 === last) return;
      last = text2;
      emit({ type: 'phase', agent: 'with', n: 0, text: text2, at: p.at });
    };
    var client = makeClient(m, key, {
      target: t, stop: ctl.signal,
      onRequest: function (info) { return info.kind === 'research' ? function (what) { phase({ tapped: what }); } : null; },
      onWait: function (ms, bz) { emit({ type: 'wait', seconds: Math.max(1, Math.round(ms / 1000)), reason: waitReason(ms, bz), at: now() }); },
    });
    var r;
    try {
      r = await m.engine.ask({
        question: text, baseRun: base, client: client, allowResearch: true, capLeftUsd: ASK_CAP, gapFill: m.config.GAP_FILL,
        signal: ctl.signal, onStep: phase,
      });
    } catch (e) {
      throw plain('Something went wrong inside the live engine. Try again.');
    } finally {
      session.stoppers.delete(stopper);
      unlink();
    }
    // File what it learned into this run's brain, and remember the answer so
    // the same question is an exact repeat next time.
    var newFacts = (r.facts || []).filter(function (f) { return f && f.id; });
    if (newFacts.length) Array.prototype.push.apply(b.facts, clone(newFacts));
    if (r.status === 'ok' && r.answer && (r.used.length || r.filed.length) && r.outcome !== 'fresh_only') {
      var n = 1000 + b.steps.length + 1;
      b.questions.push({ n: n, text: text, contextId: r.contextId });
      b.steps.push({ n: n, with: { status: 'ok', answer: r.answer, outcome: r.outcome, used: clone(r.used), filed: clone(r.filed) } });
    }
    emit({ type: 'spend', agent: 'with', usd: round(r.costUsd || 0, 6), capUsd: ASK_CAP, totalUsd: round(r.costUsd || 0, 6), totalCapUsd: ASK_CAP, at: now() });
    var out = finish(r, worstKind(runKind, client.kind));
    out.capUsd = ASK_CAP;
    if (r.status === 'error') {
      var f = ctl.signal.aborted ? null : worstFailure(client.errors);
      out.problem = f ? { code: f.code, message: failureMessage(m, f) } : { code: 'other', message: ctl.signal.aborted ? 'Stopped. Nothing more was sent.' : failureMessage(m, { code: 'other' }) };
      if (f) emit({ type: 'error', code: f.code, message: out.problem.message, at: now() });
    }
    return out;
  }
  function worstKind(a, b) {
    var rank = { 'live-api': 0, rehearsal: 1, mock: 2 };
    var x = rank[a] === undefined ? 2 : rank[a];
    var y = rank[b] === undefined ? 2 : rank[b];
    return x >= y ? (a in rank ? a : 'mock') : b;
  }

  /* -------------------------------------------------------------- export */

  var api = {
    sets: sets,
    estimate: estimate,
    checkKey: checkKey,
    start: start,
    ask: ask,
    forget: forget,
    load: load,
    target: function () { var t = target(); return { base: t.base, host: t.host, rehearsal: t.rehearsal, kind: t.kind }; },
  };
  Object.defineProperty(api, 'available', { enumerable: true, get: streamingSupported });
  Object.defineProperty(api, 'hasKey', { enumerable: true, get: function () { return !!session.key; } });
  Object.defineProperty(api, 'running', { enumerable: true, get: function () { return session.running; } });
  root.HabitatLive = Object.freeze(api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
