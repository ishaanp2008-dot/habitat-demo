// The run dashboard: plays a recorded run on two agent clocks, drives the
// centerpiece with one brain.play(event) per step and agent, and keeps the
// now line, the agent panels, the ledger and the four metrics in step with
// it. Every number comes from the run file through narrate.js.
//
// One narrator: the now line. Each of With Habitat's steps is a "moment" (its
// sentence, its brain animation, its chip). Moments queue, so each one is on
// screen long enough to read even when the recording put two of them a few
// milliseconds apart; the clocks keep running on the recorded time meanwhile.
import { $, el, setText, clear, icon } from './dom.js';
import { allowedCount, fastForwardFrom, FAST_FORWARD } from './model.js';
import { speedText, plural } from './format.js';
import { abbrOf } from './states.js';
import {
  money, moneyTile, cellMoney, clock, cellSecs, secsWords, pctWhole, question, stateLabel, itemOf, kindOf, brainEvent,
  withSentence, withoutSentence, capSentence, endSentence, searchesSoFar, agentStatus,
  settingAsideChip, sourceLine, markOf, metricsAt, visibleFactIds, statesAt,
  workingLine, landedStatus, basisTail, aheadOn, notAheadWords, isCarried,
} from './narrate.js';

const AGENTS = ['without', 'with'];
const BEAT_MS = 1600;
const FIRST_BEAT_MS = 2200;
const BEAT_RATE = 0.35;
const MIN_HOLD = 1800;
const FIRST_HOLD = 2600;
const QUICK_HOLD = 1100;
const ANSWER_HOLD = 2400;
const CHIP_FLASH = 2400;
const TARGET_PLAY_MS = 38000;
const MOMENTS = ['exact', 'memory', 'half', 'wrong'];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const times = (x) => speedText(x).replace(/x$/, '×');

// The replay rate that makes the default speed take about 38 s of the
// viewer's time, counting the fast-forward and the slow beats.
export function baseFactor(model) {
  const w = model.lanes.with.endMs;
  const wo = model.lanes.without.endMs;
  const from = fastForwardFrom(model, null);
  const plainSim = from === null ? Math.max(w, wo) : from + (wo - from) / FAST_FORWARD;
  const beats = model.lanes.with.items.filter((i) => i.reached && MOMENTS.includes(kindOf(i.half))).length;
  const budget = Math.max(16000, TARGET_PLAY_MS - beats * BEAT_MS * (1 - BEAT_RATE));
  const f = plainSim / budget;
  return f >= 1 ? Math.round(f * 2) / 2 : Math.max(0.25, Math.round(f * 4) / 4);
}

export function createDash({ center, announce, onEnd, onFilter, getOther }) {
  const ag = {};
  for (const a of AGENTS) {
    const root = $('agent-' + a);
    const q = (k) => root.querySelector('[data-k="' + k + '"]');
    ag[a] = { root, chip: q('chip'), clock: q('clock'), spent: q('spent'), done: q('done'), searches: q('searches'), words: q('words'), ablock: q('ablock'), alabel: q('alabel'), answer: q('answer'), source: q('source'), cells: q('cells'), trackl: q('trackl') };
  }
  const nowBox = $('now');
  const nowLine = $('now-line');
  const nowQn = $('now-qn');
  const nowState = $('now-state');
  const nowQtext = $('now-qtext');
  const tRate = $('t-rate');
  const stageFacts = $('stage-facts');
  const ledgerBody = $('ledger-body');
  const ledgerTotal = $('ledger-total');
  const tiles = {};
  for (const t of document.querySelectorAll('#metrics .tile')) tiles[t.dataset.m] = { root: t, v: t.querySelector('[data-v]'), c: t.querySelector('[data-c]') };
  const sideEnd = $('side-end');
  const seeResults = $('see-results');
  const tPlay = $('t-play');
  const transport = $('transport');
  const replaying = $('t-replaying');
  const replayingText = $('t-replaying-text');
  const phoneAnswer = $('phone-answer');
  const noticeRun = $('notice-run');
  const phoneMq = window.matchMedia('(max-width: 760px)');

  $('t-replay').append(icon('replay'));
  $('t-back').append(icon('back'));
  $('t-fwd').append(icon('fwd'));
  $('t-end').append(icon('end'));
  const playIcon = icon('play');
  const pauseIcon = icon('pause');
  tPlay.append(playIcon);

  let m = null;
  let factor = 1;
  let mult = 1;
  let simMs = null;          // null: not started
  let playing = false;
  let ended = false;
  let capUsd = null;         // null: no cap applied
  let replayN = null;
  let filterState = null;
  let playClock = 0;         // the viewer's time, ms
  let lastFrame = 0;
  let beatUntil = 0;
  let flash = {};            // agent -> { chip, tone, words, n, until }
  let narr = null;           // { text, tone, n, who, at, hold }
  let queue = [];            // moments waiting for the now line
  let firstSeen = new Set(); // kinds whose first moment has been shown
  let withShown = null;      // the With Habitat step the panel is about
  let landAt = { without: new Map(), with: new Map() };
  let rowsBuilt = [];
  let lastSig = '';
  let phoneWho = 'with';
  let tweens = {};
  let rafId = 0;

  // ---- loading a run -------------------------------------------------------------

  function load(model) {
    m = model;
    factor = baseFactor(model);
    capUsd = null;
    if (model.run.notice) { noticeRun.textContent = model.run.notice; noticeRun.hidden = false; } else noticeRun.hidden = true;
    buildLedger();
    for (const a of AGENTS) { clear(ag[a].cells); ag[a].cellEls = model.lanes[a].items.map((it) => { const c = el('i', { title: 'Q' + it.n }); ag[a].cells.append(c); return c; }); }
    reset();
  }

  const endFacts = () => visibleFactIds(m, m.lanes.with.reachedCount);
  const startFacts = () => visibleFactIds(m, 0);

  function reset() {
    simMs = null; playing = false; ended = false; replayN = null; beatUntil = 0; flash = {}; narr = null; queue = [];
    firstSeen = new Set(); withShown = null; landAt = { without: new Map(), with: new Map() };
    for (const k of Object.keys(tweens)) delete tweens[k];
    tiles.saved.root.classList.remove('is-final');
    seeResults.hidden = true;
    sideEnd.hidden = true;
    // before the run starts the brain shows what this run files by its end
    center.setVisible(endFacts());
    say({ text: introSentence(), tone: 'plain', n: null }, true);
    render(true);
  }

  function introSentence() {
    const n = m.questions.length;
    const start = startFacts().length;
    const end = endFacts().length;
    return isCarried(m)
      ? 'Day two: ' + n + ' new questions. Press play and the brain goes back to the ' + start + ' ' + plural(start, 'fact', 'facts') + ' day one filed.'
      : 'Two agents get the same ' + n + ' questions. The brain shows the ' + end + ' ' + plural(end, 'fact', 'facts') + ' this run files. Press play and it starts empty.';
  }

  // ---- the ledger ------------------------------------------------------------------

  function buildLedger() {
    clear(ledgerBody);
    rowsBuilt = m.questions.map((q) => {
      const row = el('button', { type: 'button', class: 'lg-row is-empty', role: 'row', 'aria-disabled': 'true', data: { n: q.n }, title: q.text });
      const st = q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
      const cN = el('span', { class: 'c-n', role: 'cell', text: String(q.n) });
      const cSt = el('span', { class: 'c-st', role: 'cell', text: st ? abbrOf(st) : '—' });
      const cQ = el('span', { class: 'c-q', role: 'cell', text: '' });
      const cells = {
        without: { t: el('span', { class: 'c-v', role: 'cell' }), c: el('span', { class: 'c-v', role: 'cell' }) },
        with: { b: el('span', { class: 'c-b', role: 'cell' }), t: el('span', { class: 'c-v', role: 'cell' }), c: el('span', { class: 'c-v', role: 'cell' }) },
      };
      row.append(cN, cSt, cQ, cells.without.t, cells.without.c, cells.with.b, cells.with.t, cells.with.c);
      row.addEventListener('click', () => { if (row.getAttribute('aria-disabled') !== 'true') replayRow(q.n); });
      ledgerBody.append(row);
      return { n: q.n, row, cQ, cells, st, q, landed: { without: false, with: false } };
    });
    clear(ledgerTotal);
    ledgerTotal.append(el('span', { class: 'c-n' }), el('span', { class: 'c-st' }), el('span', { class: 'c-q', role: 'cell', text: 'Total' }),
      el('span', { class: 'c-v', role: 'cell', data: { k: 'wo-t' } }), el('span', { class: 'c-v', role: 'cell', data: { k: 'wo-c' } }),
      el('span', { class: 'c-b', role: 'cell', data: { k: 'w-b' } }),
      el('span', { class: 'c-v', role: 'cell', data: { k: 'w-t' } }), el('span', { class: 'c-v', role: 'cell', data: { k: 'w-c' } }));
  }

  function renderLedger(st) {
    // the current row is the question the now line is about
    const curN = replayN !== null ? replayN : narr && narr.n ? narr.n : null;
    const allowed = { without: allowedCount(m.lanes.without, capUsd).allowed, with: allowedCount(m.lanes.with, capUsd).allowed };
    for (const r of rowsBuilt) {
      const idx = m.lanes.with.items.findIndex((i) => i.n === r.n);
      const reached = AGENTS.some((a) => {
        const s = st[a];
        return s.doneCount > idx || (s.phase === 'working' && s.currentN === r.n);
      });
      const landedAny = AGENTS.some((a) => st[a].doneCount > idx);
      setText(r.cQ, reached ? r.q.text : '');
      r.row.classList.toggle('is-empty', !reached);
      r.row.classList.toggle('is-waiting', reached && !landedAny);
      r.row.setAttribute('aria-disabled', landedAny ? 'false' : 'true');
      r.row.classList.toggle('is-current', r.n === curN);
      r.row.classList.toggle('is-off', capUsd !== null && idx >= allowed.without && idx >= allowed.with);
      r.row.classList.toggle('is-dim', !!filterState && r.st !== filterState);
      for (const a of AGENTS) {
        const c = r.cells[a];
        const landed = st[a].doneCount > idx;
        if (landed && !r.landed[a] && simMs !== null) { r.row.classList.remove('is-new'); void r.row.offsetWidth; r.row.classList.add('is-new'); }
        r.landed[a] = landed;
        for (const k of Object.keys(c)) c[k].classList.toggle('is-off', capUsd !== null && idx >= allowed[a]);
        if (!landed) {
          if (c.b) { setText(c.b, ''); c.b.className = 'c-b'; }
          setText(c.t, ''); setText(c.c, '');
          continue;
        }
        const it = itemOf(m, a, r.n);
        if (c.b) {
          const mk = markOf(m, a, r.n) || { mark: 'none', words: '' };
          setText(c.b, mk.words);
          c.b.className = 'c-b tone-' + mk.mark;
          c.b.title = mk.words;
        }
        setText(c.t, cellSecs(it.ms));
        setText(c.c, cellMoney(it.costUsd));
      }
    }
    // the total row, once both lanes are over
    const over = isOver(st);
    ledgerTotal.hidden = !over;
    const put = (k, v) => setText(ledgerTotal.querySelector('[data-k="' + k + '"]'), v);
    put('wo-t', over ? cellSecs(st.without.clockMs) : '');
    put('wo-c', over ? cellMoney(st.without.spentUsd) : '');
    put('w-t', over ? cellSecs(st.with.clockMs) : '');
    put('w-c', over ? cellMoney(st.with.spentUsd) : '');
  }

  // ---- the metrics -----------------------------------------------------------------

  function tween(key, node, to, fmt) {
    const t = tweens[key];
    const from = t ? t.cur : to;
    if (t && t.to === to) return;
    tweens[key] = { from, to, cur: from, t0: performance.now(), node, fmt };
    if (from === to) setText(node, fmt(to));
  }
  function stepTweens(now) {
    for (const k of Object.keys(tweens)) {
      const t = tweens[k];
      const p = Math.min(1, (now - t.t0) / 420);
      const e = 1 - Math.pow(1 - p, 4);
      t.cur = t.from + (t.to - t.from) * e;
      setText(t.node, t.fmt(p >= 1 ? t.to : t.cur));
    }
  }
  function flashTile(name, hue) {
    const t = tiles[name];
    if (!t) return;
    t.root.dataset.flash = hue;
    t.root.classList.add('is-flash');
    requestAnimationFrame(() => requestAnimationFrame(() => t.root.classList.remove('is-flash')));
  }
  const pctFmt = (v) => Math.round(Math.max(0, v)) + '%';

  function renderMetrics(st) {
    // a wrong-state step in progress counts once the now line is about it
    const x = metricsAt(m, st, { includeCurrent: !!(narr && st.with.currentN === narr.n) || simMs === null });
    const ahead = aheadOn(x);
    // money saved: the share is the big number, the dollars and the cost per question the caption
    tiles.saved.root.classList.toggle('is-muted', !ahead.money);
    tween('saved', tiles.saved.v, ahead.money ? x.savedPct : 0, pctFmt);
    const perQ = x.perQ.with !== null && x.perQ.without !== null ? moneyTile(x.perQ.with) + ' vs ' + moneyTile(x.perQ.without) + ' a question' : '';
    const idle = simMs === null ? 'Counts from the first answer.' : null;
    setText(tiles.saved.c, idle || (ahead.money ? moneyTile(x.savedUsd) + ' less · ' + (perQ || 'so far') : notAheadWords(x, 'money')));
    tiles.time.root.classList.toggle('is-muted', !ahead.time);
    tween('time', tiles.time.v, ahead.time ? x.fasterPct : 0, pctFmt);
    setText(tiles.time.c, idle || (ahead.time ? clock(x.savedMs) + ' less waiting' : notAheadWords(x, 'time')));
    setText(tiles.brain.v, x.fromBrain + '/' + x.total);
    tiles.brain.root.classList.toggle('is-muted', x.fromBrain === 0);
    setText(tiles.brain.c, x.withDone === 0 ? 'none answered yet' : x.fromBrain === 0 ? 'none yet' : x.onFile + ' with no web search' + (x.half ? ', ' + x.half + ' half' : ''));
    tween('aside', tiles.aside.v, x.setAside, (v) => String(Math.round(v)));
    tiles.aside.root.classList.toggle('has-aside', x.setAside > 0);
    tiles.aside.root.classList.toggle('is-muted', x.setAside === 0);
    setText(tiles.aside.c, x.setAside ? x.setAsideCaption : 'wrong-state rules, none yet');
    const shown = simMs === null ? endFacts().length : x.facts;
    setText(stageFacts, shown + ' ' + plural(shown, 'fact', 'facts') + ' on file' + (simMs === null ? ' after this run' : ''));
    return x;
  }

  // ---- the cap (a query parameter and a key for tests; the results say it in words) ----

  function setCap(usd) {
    capUsd = isNum(usd) ? Math.max(0, usd) : null;
    render(true);
  }

  // ---- narration -------------------------------------------------------------------

  function paint() {
    const cur = narr;
    nowLine.classList.add('is-swapping');
    setTimeout(() => {
      if (narr !== cur) return;
      setText(nowLine, cur.text);
      nowLine.classList.remove('is-swapping');
      nowBox.classList.toggle('is-warn', cur.tone === 'warn');
      if (announce && simMs !== null) announce(cur.text);
    }, simMs === null || !playing ? 0 : 160);
    renderQuestion(cur.n);
  }
  function show(e) {
    narr = { ...e, at: playClock };
    if (e.who === 'with') withShown = e.n;
    if (e.fx) e.fx(playClock - (e.queuedAt === undefined ? playClock : e.queuedAt));
    if (e.beat && playing) beatUntil = playClock + e.beat;
    if (e.flash) flash.with = { ...e.flash, n: e.n, until: playClock + Math.max(e.hold, CHIP_FLASH) };
    paint();
  }
  // force: now, dropping anything queued (seek, step, replay, the end)
  function say(e, force) {
    if (!e || !e.text) return;
    e = { hold: MIN_HOLD, ...e, queuedAt: playClock };
    if (force || !playing) { queue = []; show(e); return; }
    if (narr && narr.text === e.text && narr.n === e.n) return;
    const free = !narr || playClock - narr.at >= narr.hold;
    if (free && !queue.length) { show(e); return; }
    // the web lines only fill gaps: a newer one replaces an older one, and none waits behind a moment
    queue = queue.filter((q) => q.who === 'with');
    if (e.who !== 'with' && queue.length) return;
    queue.push(e);
  }
  function drain() {
    if (!queue.length || !narr) return;
    const hold = queue.length > 1 ? Math.min(narr.hold, QUICK_HOLD) : narr.hold;
    if (playClock - narr.at >= hold) show(queue.shift());
  }

  function renderQuestion(n) {
    const q = n ? question(m, n) : null;
    setText(nowQn, q ? 'Q' + q.n + ' of ' + m.questions.length : m.questions.length + ' questions');
    const st = q && q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
    nowState.hidden = !st;
    if (st) setText(nowState.lastElementChild, stateLabel(m, st));
    setText(nowQtext, q ? q.text : stateList());
  }
  function stateList() {
    return 'Insurance claims rules in ' + m.run.contexts.map((c) => c.label).join(', ') + '.';
  }

  // A With Habitat step as one moment on the now line.
  function withMoment(it, rateNow) {
    const s = withSentence(m, it.n);
    if (!s) return null;
    const k = kindOf(it.half);
    const isMoment = MOMENTS.includes(k);
    const first = isMoment && !firstSeen.has(k);
    if (first) firstSeen.add(k);
    const playMs = it.ms / rateNow;
    return {
      text: s.text, tone: s.tone, n: it.n, who: 'with',
      hold: first ? FIRST_HOLD : MIN_HOLD,
      beat: isMoment ? (first && (k === 'exact' || k === 'memory') ? FIRST_BEAT_MS : BEAT_MS) : 0,
      flash: k === 'wrong' ? settingAsideChip(m, it.n) : null,
      fx: (late) => {
        const ev = brainEvent(m, it.n, 'with', Math.max(900, playMs - late));
        center.play(ev);
        if (k === 'wrong') flashTile('aside', 'warn');
      },
    };
  }

  // The sentence for the moment the viewer jumped to (no history needed).
  function narrationAt(st) {
    if (simMs === null) return { text: introSentence(), tone: 'plain', n: null };
    if (isOver(st)) { const e = endSentence(m, capUsd, getOther && getOther()); return { ...e, n: null }; }
    for (const a of AGENTS) {
      if (st[a].phase === 'capped' && st[a].stopKind === 'applied') {
        return { ...capSentence(m, a, st[a].stopAfterN, capUsd), n: st[a].stopAfterN + 1 };
      }
    }
    if (st.with.phase === 'working') { const s = withSentence(m, st.with.currentN); return { ...s, n: st.with.currentN, who: 'with' }; }
    if (st.without.phase === 'working') {
      const left = st.without.total - st.without.doneCount;
      if (st.with.phase === 'done' && boostNow(st) > 1) {
        return { text: 'With Habitat is done. Without Habitat still has ' + left + ' ' + plural(left, 'question', 'questions') + ' to research, so the replay fast-forwards.', tone: 'plain', n: st.without.currentN };
      }
      const s = withoutSentence(m, st.without.currentN, searchesSoFar(m.lanes.without, st.without.doneCount, true));
      return { ...s, n: st.without.currentN };
    }
    return { text: '', tone: 'plain', n: null };
  }

  // ---- the per-frame view ------------------------------------------------------------

  function isOver(st) {
    return AGENTS.every((a) => st[a].phase === 'done' || st[a].phase === 'capped');
  }
  function boostNow(st) {
    const from = fastForwardFrom(m, capUsd);
    return from !== null && simMs !== null && simMs >= from && st.without.phase === 'working' ? FAST_FORWARD : 1;
  }

  function render(full) {
    if (!m) return;
    const st = statesAt(m, simMs, capUsd);
    for (const a of AGENTS) renderAgent(a, st);
    renderPhoneAnswer(st);
    const sig = [simMs === null ? 'x' : '', st.without.doneCount, st.with.doneCount, st.without.currentN, st.with.currentN, st.without.phase, st.with.phase, capUsd, replayN, filterState, narr && narr.n].join('|');
    if (full || sig !== lastSig) {
      lastSig = sig;
      renderLedger(st);
      renderMetrics(st);
    }
    renderRate(st);
    tPlay.replaceChildren(playing ? pauseIcon : playIcon);
    tPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    transport.classList.toggle('is-replaying', replayN !== null);
    replaying.hidden = replayN === null;
    if (replayN !== null) setText(replayingText, 'Replaying Q' + replayN);
    $('t-back').disabled = simMs === null || simMs <= 0;
    $('t-fwd').disabled = ended;
    $('t-end').disabled = ended;
    return st;
  }

  function renderRate(st) {
    const rate = factor * mult;
    const ff = simMs !== null && boostNow(st) > 1;
    setText(tRate, ff ? 'Fast-forward at ' + times(rate * FAST_FORWARD) + ' real time' : 'Replay at ' + times(rate) + ' real time');
    tRate.classList.toggle('is-ff', ff);
  }

  // Which step an agent's panel is about: a just-landed answer stays up for a
  // moment; then the step it is working on.
  function shownN(a, st) {
    const lane = m.lanes[a];
    const s = st[a];
    const last = s.doneCount > 0 ? lane.items[s.doneCount - 1].n : null;
    if (s.phase !== 'working') return last;
    if (a === 'with' && withShown !== null) return withShown;
    if (last !== null) {
      const t = landAt[a].get(last);
      if (t !== undefined && playClock - t < ANSWER_HOLD) return last;
    }
    return s.currentN;
  }

  function renderAgent(a, st) {
    const v = ag[a];
    const s = st[a];
    const lane = m.lanes[a];
    if (replayN !== null) {
      const rn = replayN;
      const it = itemOf(m, a, rn);
      setText(v.clock, clock(it && it.reached ? it.ms : 0));
      setText(v.spent, money(it && it.reached ? it.costUsd : 0));
      setText(v.done, 'Q' + rn);
      setText(v.searches, String(it && it.reached ? Math.max(0, it.half.searches || 0) : 0));
      const ls = landedStatus(m, a, rn);
      setChip(v.chip, ls ? 'Q' + rn + ' · ' + ls.chip : 'Replaying Q' + rn, ls ? ls.tone : '');
      setText(v.words, ls ? ls.words : '');
      renderAnswer(v, a, it && it.reached ? rn : null, true);
      v.ablock.classList.remove('is-dim');
      return;
    }
    setText(v.clock, clock(s.clockMs));
    setText(v.spent, money(s.spentUsd));
    setText(v.done, s.doneCount + '/' + s.total);
    setText(v.searches, String(searchesSoFar(lane, s.doneCount, false)));
    v.root.classList.toggle('is-stopped', s.phase === 'capped');
    renderTrack(a, st);
    const n = shownN(a, st);
    const idx = n === null ? -1 : lane.items.findIndex((i) => i.n === n);
    const landed = n !== null && s.doneCount > idx;
    let status;
    if (s.phase === 'waiting') status = agentStatus(m, a, s);
    else if (s.phase === 'capped' || (s.phase === 'done' && !landed)) status = agentStatus(m, a, s);
    else if (landed) {
      const ls = landedStatus(m, a, n) || { chip: 'Answered', tone: '', words: '' };
      status = s.phase === 'done' ? { ...agentStatus(m, a, s), tone: '' } : { ...ls, chip: 'Q' + n + ' · ' + ls.chip };
    } else {
      status = agentStatus(m, a, s);
      const f = flash[a];
      if (f && f.n === n && f.until > playClock) status = f;
      status = { ...status, chip: 'Q' + n + ' · ' + status.chip };
    }
    setChip(v.chip, status.chip, status.tone);
    setText(v.words, status.words);
    renderAnswer(v, a, landed ? n : null, true, !landed && s.phase === 'working' ? n : null, s);
    v.ablock.classList.toggle('is-dim', !!(narr && narr.n && n !== null && n !== narr.n && simMs !== null && !ended));
  }

  // one cell per question, colored by where its answer came from
  function renderTrack(a, st) {
    const v = ag[a];
    const s = st[a];
    m.lanes[a].items.forEach((it, i) => {
      const c = v.cellEls[i];
      let cls = '';
      if (i < s.doneCount) { const mk = markOf(m, a, it.n); cls = 'is-' + (mk ? mk.mark : 'none'); } else if (s.phase === 'working' && s.currentN === it.n) cls = 'is-now';
      if (c.className !== cls) c.className = cls;
    });
    const fb = a === 'with' ? m.lanes.with.items.slice(0, s.doneCount).filter((i) => ['exact', 'memory', 'half'].includes(kindOf(i.half))).length : 0;
    setText(v.trackl, s.doneCount === 0 ? m.questions.length + ' questions' : a === 'with' ? s.doneCount + ' done · ' + fb + ' from the brain' : s.doneCount + ' done · all from the web');
  }

  function setChip(node, text, tone) {
    setText(node, text);
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  function sourceInto(node, a, n, h) {
    clear(node);
    const s = sourceLine(h);
    const tail = basisTail(m, a, n);
    if (s) {
      node.append(el('b', { text: s.domain }), s.more > 0 ? ' +' + s.more : '', el('span', { class: 'basis', text: ' · ' + tail }));
      node.title = tail + ': ' + (h.sources || []).map((x) => x.domain || x.title).join(', ');
    } else if (tail) node.append(el('span', { class: 'basis', text: tail }));
  }

  // workingN: the step still running (its answer has not landed): one quiet line.
  function renderAnswer(v, a, n, _known, workingN, s) {
    const key = a + ':' + n + ':' + workingN + ':' + (replayN || '');
    if (workingN !== null && workingN !== undefined) {
      const line = workingLine(m, a, workingN, s ? s.currentElapsedMs : 0);
      if (v.answer.dataset.key === key && v.answer.textContent === line) return;
      v.answer.dataset.key = key;
      setText(v.alabel, 'Answer to Q' + workingN);
      v.answer.classList.add('is-empty');
      setText(v.answer, line);
      clear(v.source);
      return;
    }
    if (v.answer.dataset.key === key) return;
    v.answer.dataset.key = key;
    if (n === null) {
      setText(v.alabel, 'Answer');
      setText(v.answer, 'Its first answer lands here, with its source.');
      v.answer.classList.add('is-empty');
      clear(v.source);
      return;
    }
    const it = itemOf(m, a, n);
    const h = it.half || {};
    setText(v.alabel, 'Answer to Q' + n);
    v.answer.classList.remove('is-empty');
    setText(v.answer, h.answer || (h.note || 'No answer recorded.'));
    v.answer.classList.toggle('is-short', String(h.answer || '').length < 160);
    sourceInto(v.source, a, n, h);
  }

  function renderPhoneAnswer(st) {
    if (!phoneAnswer) return;
    const a = phoneWho;
    const lane = m.lanes[a];
    const n = replayN !== null ? replayN : st[a].doneCount > 0 ? lane.items[st[a].doneCount - 1].n : null;
    const key = a + ':' + n;
    if (phoneAnswer.dataset.key === key) return;
    phoneAnswer.dataset.key = key;
    clear(phoneAnswer);
    const it = n !== null ? itemOf(m, a, n) : null;
    phoneAnswer.append(el('p', { class: 'ag-alabel', text: n !== null ? 'Answer to Q' + n : 'Answer' }));
    phoneAnswer.append(el('p', { class: 'answer' + (it ? '' : ' is-empty'), text: it ? (it.half.answer || 'No answer recorded.') : 'The first answer lands here, with its source.' }));
    if (it) { const p = el('p', { class: 'source' }); sourceInto(p, a, n, it.half); phoneAnswer.append(p); }
    if (m.run.notice) phoneAnswer.append(el('p', { class: 'pa-notice', text: m.run.notice }));
  }

  // ---- the clock -------------------------------------------------------------------

  function startEvents(prev, next) {
    // items whose start falls in (prev, next]: one brain.play per agent and step
    const rateNow = factor * mult;
    for (const a of AGENTS) {
      const { allowed } = allowedCount(m.lanes[a], capUsd);
      m.lanes[a].items.slice(0, allowed).forEach((it) => {
        if (it.start > prev && it.start <= next || (prev < 0 && it.start === 0 && next >= 0)) onStart(a, it, rateNow);
        if (it.end > prev && it.end <= next) onLand(a, it);
      });
    }
  }

  function onStart(a, it, rateNow) {
    if (a === 'without') {
      center.play(brainEvent(m, it.n, a, it.ms / rateNow));
      if (simMs === null || simMs <= 0) return; // at the start the now line is With Habitat's first step
      const st = statesAt(m, simMs, capUsd);
      // the web line only when With Habitat has nothing new to say
      const withBusy = st.with.phase === 'working';
      const stale = !narr || playClock - narr.at > 4200;
      if (!withBusy) { const s = narrationAt(st); say({ text: s.text, tone: s.tone, n: s.n, who: 'without' }); }
      else if (stale && kindOf((itemOf(m, 'with', st.with.currentN) || {}).half) === 'web') {
        const s = withoutSentence(m, it.n, searchesSoFar(m.lanes.without, st.without.doneCount, true));
        if (s) say({ text: s.text, tone: s.tone, n: it.n, who: 'without' });
      }
      return;
    }
    say(withMoment(it, rateNow));
  }

  function onLand(a, it) {
    landAt[a].set(it.n, playClock);
    if (a !== 'with') return;
    const k = kindOf(it.half);
    if (k === 'exact' || k === 'memory') { flashTile('saved', 'brain'); flashTile('brain', 'brain'); }
    else if (k === 'half') flashTile('brain', 'brain');
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(100, lastFrame ? now - lastFrame : 16);
    lastFrame = now;
    stepTweens(now);
    if (!m) return;
    if (playing && replayN === null) {
      playClock += dt;
      const st0 = statesAt(m, simMs, capUsd);
      const beat = playClock < beatUntil ? BEAT_RATE : 1;
      const rate = factor * mult * boostNow(st0) * beat;
      const prev = simMs;
      simMs = simMs + dt * rate;
      startEvents(prev, simMs);
      drain();
      const st = statesAt(m, simMs, capUsd);
      for (const a of AGENTS) {
        if (st[a].phase === 'capped' && st0[a].phase !== 'capped' && st[a].stopKind === 'applied') {
          const s = capSentence(m, a, st[a].stopAfterN, capUsd);
          say({ text: s.text, tone: s.tone, n: st[a].stopAfterN + 1 }, true);
        }
      }
      if (isOver(st) && !queue.length) finish();
      render(false);
    } else {
      render(false);
    }
  }

  function finish() {
    playing = false;
    ended = true;
    queue = [];
    withShown = null;
    center.setVisible(visibleFactIds(m, statesAt(m, simMs, capUsd).with.doneCount));
    const e = endSentence(m, capUsd, getOther && getOther());
    say({ text: e.text, tone: e.tone, n: null }, true);
    tiles.saved.root.classList.add('is-final');
    flashTile('saved', 'brain');
    seeResults.hidden = false;
    renderSideEnd();
    if (onEnd) onEnd();
  }

  // Under the legend at the end: the projection in one line, from day two's cost per question.
  function renderSideEnd() {
    const other = getOther && getOther();
    const src = other && isCarried(other) ? other : m;
    const x = metricsAt(src, statesAt(src, Infinity, null));
    if (x.perQ.with === null || x.perQ.without === null) { sideEnd.hidden = true; return; }
    const q = 10000;
    const usd = (v) => '$' + Math.round(v).toLocaleString('en-US');
    sideEnd.textContent = 'At 10,000 questions a month: ' + usd(x.perQ.without * q) + ' without, ' + usd(x.perQ.with * q) + ' with Habitat. Projected from ' + (src === m ? 'this run' : 'day two') + '.';
    sideEnd.hidden = false;
  }

  // ---- controls --------------------------------------------------------------------

  function begin() {
    center.setVisible(startFacts());
    narr = null; queue = [];
    simMs = -1;
    startEvents(-1, 0);
    simMs = 0;
  }
  function play() {
    if (!m) return;
    if (replayN !== null) backToLive();
    if (ended) restart();
    playing = true;
    if (simMs === null) begin();
    render(true);
  }
  function pause() { playing = false; render(true); }
  function toggle() { if (playing) pause(); else play(); }
  function restart() {
    reset();
    playing = true;
    begin();
  }
  function boundaries() {
    const b = new Set();
    for (const a of AGENTS) {
      const { allowed } = allowedCount(m.lanes[a], capUsd);
      for (const it of m.lanes[a].items.slice(0, allowed)) { b.add(it.start); b.add(it.end); }
    }
    return [...b].sort((x, y) => x - y);
  }
  // Jump to a moment on the recorded clock, paused. No animation: the brain is set, not played.
  function seek(ms, { keepPlaying = false } = {}) {
    if (replayN !== null) { replayN = null; }
    const end = boundaries().pop() || 0;
    simMs = Math.max(0, Math.min(end, ms));
    playing = keepPlaying && simMs < end;
    const st = statesAt(m, simMs, capUsd);
    ended = isOver(st);
    flash = {};
    queue = [];
    withShown = null;
    landAt = { without: new Map(), with: new Map() };
    center.setVisible(visibleFactIds(m, st.with.doneCount));
    const s = narrationAt(st);
    say({ text: s.text || introSentence(), tone: s.tone, n: s.n, who: s.who }, true);
    tiles.saved.root.classList.toggle('is-final', ended);
    seeResults.hidden = !ended;
    if (ended) renderSideEnd(); else sideEnd.hidden = true;
    for (const k of Object.keys(tweens)) delete tweens[k];
    render(true);
  }
  function stepFwd() {
    if (simMs === null) { center.setVisible(startFacts()); simMs = 0; }
    const next = boundaries().find((b) => b > simMs + 0.5);
    if (next === undefined) return;
    const prev = simMs;
    seek(next + 0.01);
    startEvents(prev, simMs);
    const st = statesAt(m, simMs, capUsd);
    const s = narrationAt(st);
    say({ text: s.text, tone: s.tone, n: s.n, who: s.who }, true);
    if (ended) finish();
  }
  function stepBack() {
    if (simMs === null) return;
    const prev = boundaries().filter((b) => b < simMs - 0.5).pop();
    seek(prev === undefined ? 0 : prev + 0.01);
  }
  function skipEnd() {
    seek(Infinity);
    if (ended) finish();
  }
  function setSpeed(x) {
    mult = x;
    for (const b of document.querySelectorAll('#speed-seg button')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === x));
    render(true);
  }

  // Click a landed row: that moment again, in the brain, the now line and both panels.
  function replayRow(n) {
    const it = itemOf(m, 'with', n);
    const wo = itemOf(m, 'without', n);
    playing = false;
    replayN = n;
    const before = m.lanes.with.items.findIndex((i) => i.n === n);
    center.setVisible(visibleFactIds(m, Math.max(0, before)));
    if (it && it.reached) center.play(brainEvent(m, n, 'with', Math.min(4200, Math.max(2400, it.ms / factor))));
    if (wo && wo.reached) center.play(brainEvent(m, n, 'without', Math.min(4200, Math.max(2400, wo.ms / factor))));
    const s = withSentence(m, n) || { text: '', tone: 'plain' };
    say({ text: s.text, tone: s.tone, n }, true);
    lastSig = '';
    render(true);
    transport.querySelector('#t-live').focus({ preventScroll: true });
  }
  function backToLive() {
    replayN = null;
    const st = statesAt(m, simMs, capUsd);
    center.setVisible(simMs === null ? endFacts() : visibleFactIds(m, st.with.doneCount));
    const s = narrationAt(st);
    say({ text: s.text || introSentence(), tone: s.tone, n: s.n, who: s.who }, true);
    lastSig = '';
    render(true);
  }

  function setFilter(stateId) {
    filterState = stateId || null;
    const chip = $('ledger-filter');
    chip.hidden = !filterState;
    if (filterState) chip.textContent = stateLabel(m, filterState) + ' only · clear';
    lastSig = '';
    render(true);
  }
  $('ledger-filter').addEventListener('click', () => { setFilter(null); if (onFilter) onFilter(null); });

  // wiring
  tPlay.addEventListener('click', toggle);
  $('t-replay').addEventListener('click', () => { restart(); render(true); });
  $('t-back').addEventListener('click', () => { playing = false; stepBack(); });
  $('t-fwd').addEventListener('click', () => { playing = false; stepFwd(); });
  $('t-end').addEventListener('click', skipEnd);
  $('t-live').addEventListener('click', backToLive);
  for (const b of document.querySelectorAll('#speed-seg button')) b.addEventListener('click', () => setSpeed(Number(b.dataset.speed)));
  for (const b of document.querySelectorAll('#answers-seg button')) {
    b.addEventListener('click', () => {
      phoneWho = b.dataset.who;
      for (const x of document.querySelectorAll('#answers-seg button')) x.setAttribute('aria-pressed', String(x === b));
      if (phoneAnswer) phoneAnswer.dataset.key = '';
      render(true);
    });
  }
  void phoneMq;
  rafId = requestAnimationFrame(frame);

  return {
    load, play, pause, toggle, restart, stepFwd, stepBack, skipEnd, setSpeed, seek, setCap, replayRow, backToLive, setFilter,
    get playing() { return playing; },
    get started() { return simMs !== null; },
    get ended() { return ended; },
    get simMs() { return simMs; },
    get factor() { return factor; },
    get narration() { return narr ? narr.text : ''; },
    atStep(n) {
      // the moment just after question n landed for With Habitat (for stills and tests)
      const it = itemOf(m, 'with', n);
      if (!it || !it.reached) return;
      const k = kindOf(it.half);
      // a memory answer is shown just after it lands; anything else at its start
      const memory = k === 'exact' || k === 'memory' || k === 'half';
      const at = memory ? it.end + 0.01 : it.start + 0.01;
      seek(at);
      const mo = withMoment(it, factor * mult);
      if (mo) { say(mo, true); if (mo.flash) flash.with = { ...mo.flash, n, until: playClock + 1e9 }; }
      if (memory) onLand('with', it);
      withShown = n;
      render(true);
    },
    destroy() { cancelAnimationFrame(rafId); },
  };
}
