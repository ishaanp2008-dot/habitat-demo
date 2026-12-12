// Step 2, "Watch the agents". One screen, two ways in:
// - replay: a recorded run file played on the two agents' own clocks
//   (model.js stateAt), sped up, with the moments that matter slowed down;
// - live: a run on the visitor's own key, drawn from window.HabitatLive's
//   events as they arrive (clocks are wall time, waits are shown as waits).
// Either way the screen shows the same few things: what the run is (one row of
// chips) and the controls; the question and one focal line for the moment; the
// two agents' meters (spent, time, answered); the brain; and one strip of the
// questions colored by how With Habitat answered. Every number and sentence
// comes from the run through narrate.js; nothing here is typed in.
import { $, el, setText, clear, icon } from './dom.js';
import { prepare, allowedCount, fastForwardFrom, FAST_FORWARD, AGENT_NAME, repeatsOf } from './model.js';
import { plural } from './format.js';
import { hueClass, abbrOf } from './states.js';
import {
  money, clock, question, stateLabel, itemOf, kindOf, brainEvent,
  withSentence, withoutSentence, endSentence, searchesSoFar, agentStatus, settingAsideChip,
  markOf, visibleFactIds, statesAt, landedStatus, isCarried,
  metricsAt, aheadOn, finalMetrics, pctWhole, secsWords,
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
const LIVE_HOLD = 4500;
const LIVE_MIN = 1600;
const MOMENTS = ['exact', 'memory', 'half', 'wrong'];
const MARK_SAID = { brain: 'From the brain', half: 'Half from the brain', web: 'Researched on the web', warn: 'Another state’s rule set aside, then researched', none: 'Not answered' };
// what a run is, in the chips over the screen; never a date
export const RECORDED_LABEL = 'Recorded run · real Anthropic API calls';
const now = () => performance.now();
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// Which With Habitat answers slow the replay down for a beat, and how long: every
// wrong-state moment, and the first REPEAT_BEATS of each other kind (a repeat, an answer
// from the brain, a half answer). A day of 40 questions then plays in about the same
// time as a day of 12, without saying "same rule, new wording" thirty times slowly.
const REPEAT_BEATS = 2;
export function beatPlan(model) {
  const seen = {};
  const plan = new Map();
  for (const it of model.lanes.with.items) {
    if (!it.reached) continue;
    const k = kindOf(it.half);
    if (!MOMENTS.includes(k)) continue;
    seen[k] = (seen[k] || 0) + 1;
    if (k === 'wrong' || seen[k] <= REPEAT_BEATS) plan.set(it.n, seen[k] === 1 && (k === 'exact' || k === 'memory') ? FIRST_BEAT_MS : BEAT_MS);
  }
  return plan;
}

// The replay rate that makes the default speed take about 38 s of the
// viewer's time, counting the fast-forward and the slow beats.
export function baseFactor(model) {
  const w = model.lanes.with.endMs;
  const wo = model.lanes.without.endMs;
  const from = fastForwardFrom(model, null);
  const plainSim = from === null ? Math.max(w, wo) : from + (wo - from) / FAST_FORWARD;
  const beats = beatPlan(model).size;
  const budget = Math.max(16000, TARGET_PLAY_MS - beats * BEAT_MS * (1 - BEAT_RATE));
  const f = plainSim / budget;
  return f >= 1 ? Math.round(f * 2) / 2 : Math.max(0.25, Math.round(f * 4) / 4);
}

// About how long the recorded replay takes to watch, in seconds (rounded to 5): the same
// arithmetic as the replay itself (the base rate, the fast-forward and the slow beats).
export function watchSeconds(model) {
  const f = baseFactor(model);
  const from = fastForwardFrom(model, null);
  const w = model.lanes.with.endMs;
  const wo = model.lanes.without.endMs;
  const plain = (from === null ? Math.max(w, wo) : from + (wo - from) / FAST_FORWARD) / f;
  const beats = beatPlan(model).size;
  return Math.max(5, Math.round((plain + beats * BEAT_MS * (1 - BEAT_RATE)) / 5000) * 5);
}

// The engine's live phase text reads "searching the web for Florida's deadline".
// It is said after the agent's name, so a leading capital is made small (not an acronym).
export function phaseWords(agent, text) {
  const t = String(text || '').trim().replace(/\.$/, '');
  if (!t) return '';
  const q = /^Searching the web: (.+)$/i.exec(t);
  if (q) return AGENT_NAME[agent] + ': searching the web for “' + q[1].replace(/^["“]|["”]$/g, '') + '”';
  const lead = /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
  return AGENT_NAME[agent] + ': ' + lead;
}

// The chips over the run: what it is and which day. Never a date.
// kind: 'recorded' | 'mock' | 'rehearsal' | 'live' | 'live-test'
export function runChips(kind, model, setLabel) {
  const day = model && isCarried(model) ? 'Day two · brain carried over' : 'Day one · brain starts empty';
  if (kind === 'recorded') return [RECORDED_LABEL, day];
  if (kind === 'mock') return ['Scripted stand-in, not real', day];
  if (kind === 'rehearsal') return ['Live rehearsal against a local test API', setLabel || 'Your run'];
  if (kind === 'live-test') return ['Live mode on test data', setLabel || 'Your run'];
  return ['Live on your key', setLabel || 'Your run'];
}

// The line under the question number when no question is on screen: the states its questions
// ask about (not every state the brain holds, which for a carried brain can be more).
export function questionsLine(model) {
  const states = new Set(model.questions.map((q) => q.contextId).filter((id) => id && id !== 'unlisted')).size;
  return 'Insurance claims questions' + (states ? ' in ' + states + ' ' + plural(states, 'state', 'states') : '') + ', the same for both agents.';
}

// "So far": the share saved on the questions both agents have answered. Until With Habitat is
// ahead it says so plainly: "—" before anything is compared, "4% more" while it is behind.
// A share that rounds to 100% while With Habitat did spend something (a gate call, a few
// milliseconds) reads ">99%": only a spend of exactly nothing is 100%.
// Time is read only once both agents share TIME_AFTER answers, and a difference under TIME_EVEN
// percent is "about even": two agents on their first researched questions differ by a second or
// so, which said as "1% slower" is noise, not a result.
export const TIME_AFTER = 3;
export const TIME_EVEN = 5;
export function soFarWords(x) {
  if (!x || x.compared === 0) return { cost: { v: '—', w: 'cheaper', win: false }, time: { v: '—', w: 'faster', win: false } };
  const a = aheadOn(x);
  const side = (ahead, pct, good, bad, spent) => {
    if (ahead) return { v: Math.round(Math.abs(pct)) >= 100 && spent > 0 ? '>99%' : pctWhole(pct), w: good, win: true };
    if (typeof pct === 'number' && pct <= -0.5) return { v: pctWhole(pct), w: bad, win: false };
    return { v: 'even', w: good === 'cheaper' ? 'on cost' : 'on time', win: false };
  };
  // older callers may pass no spends: then a rounded 100% is taken as paid for, never as free
  const paid = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 1);
  const time = x.compared < TIME_AFTER ? { v: '—', w: 'faster', win: false }
    : isNum(x.fasterPct) && Math.abs(x.fasterPct) < TIME_EVEN ? { v: 'about even', w: 'on time', win: false }
      : side(a.time, x.fasterPct, 'faster', 'slower', paid(x.withMs));
  return { cost: side(a.money, x.savedPct, 'cheaper', 'more', paid(x.withUsd)), time };
}

// The So far box's label names its basis, so its percentages never seem to contradict the two panels (which
// count every answer each agent has given): "Same 3 questions" while both run, "Day one · 40 questions" at
// the end of a day. "So far" before anything is compared.
export function soFarLabel(x, day) {
  const n = x && Number.isInteger(x.compared) ? x.compared : 0;
  if (!n) return day || 'So far';
  const qs = n + ' ' + plural(n, 'question', 'questions');
  return day ? day + ' · ' + qs : 'Same ' + qs;
}

// An agent's own time, in its panel: while it works, its average time per answer so far (the
// agents' times only differ in how long each answer takes); once it has answered everything, the
// time it finished in. items: the agent's lane items up to now.
export function ownTime(items, finished, clockMs) {
  if (finished) return { k: 'Finished in', v: clock(clockMs) };
  const ms = items.filter((i) => i && i.reached && i.ok && isNum(i.ms)).map((i) => i.ms);
  if (!ms.length) return { k: 'Per answer', v: '—' };
  const avg = ms.reduce((s, v) => s + v, 0) / ms.length;
  return { k: 'Per answer', v: avg < 50 ? '<0.1 s' : (avg / 1000).toFixed(1) + ' s' };
}

// An agent's status tag on a phone, where the two agents sit side by side: the state is left out (the question
// line above says it), so "Q17 · Researched Texas" does not wrap to three lines. The tag's title keeps the
// whole sentence.
export function shortChip(text) {
  return String(text || '')
    .replace(/^(Q\d+ · )Researched .+$/, '$1Researched')
    .replace(/^(Q\d+ · )Answered from the web$/, '$1From the web')
    .replace(/^(Q\d+ · )Fresh research, on purpose$/, '$1Fresh, on purpose');
}

// What a lane's calls cut off by Stop are counted at: lib/live.js books a call that was sent and never
// finished at the most it could cost, against the cap. It is not money known to be spent, so the panels
// and the meter say it apart.
export function cutOffUsd(lane) {
  return ((lane && lane.items) || []).filter((i) => i.reached && i.half && i.half.costEstimated && i.half.status === 'error')
    .reduce((a, i) => a + (isNum(i.costUsd) ? i.costUsd : 0), 0);
}
// "Spent on your key: $0.0004 · up to $0.72 more counted against the $3.00 cap for calls cut off"
export function meterWords({ test, spentUsd, cutUsd = 0, capUsd = null, agentCapUsd = null }) {
  const head = (test ? 'Spent in this test run' : 'Spent on your key') + ': ';
  if (cutUsd > 0) {
    return head + money(Math.max(0, spentUsd - cutUsd)) + ' · up to ' + money(cutUsd) + ' more counted against the '
      + (isNum(capUsd) ? '$' + capUsd.toFixed(2) + ' ' : '') + 'cap for calls cut off';
  }
  return head + money(spentUsd) + (isNum(capUsd) ? ' of the $' + capUsd.toFixed(2) + ' cap' : isNum(agentCapUsd) ? ' · each agent stops at $' + agentCapUsd.toFixed(2) : '');
}

export function createDash({ center, announce, getOther, onEnded, onResults, onNext, onBack, onStop }) {
  const ag = {};
  for (const a of AGENTS) {
    const root = $('ag-' + a);
    const q = (k) => root.querySelector('[data-k="' + k + '"]');
    ag[a] = { root, clock: q('clock'), clockK: q('clock-k'), spent: q('spent'), done: q('done'), of: q('of'), bar: q('bar'), chip: q('chip'), cq: q('cq'), brain: q('brain'), bars: [] };
  }
  const R = {
    run: $('d-run'), qn: $('d-qn'), qstate: $('d-qstate'), qtext: $('d-qtext'),
    narr: $('d-narr'), wait: $('d-wait'), strip: $('d-strip'),
    ctlReplay: $('ctl-replay'), ctlLive: $('ctl-live'), play: $('c-play'), skip: $('c-end'),
    stop: $('c-stop'), meter: $('c-meter'),
    endBox: $('d-end'), endResults: $('d-results'), endNext: $('d-next'), again: $('d-again'),
    err: $('d-error'), errH: $('d-err-h'), errP: $('d-err-p'), errBack: $('d-err-back'),
    sfCost: $('sf-cost'), sfCostW: $('sf-cost-w'), sfTime: $('sf-time'), sfTimeW: $('sf-time-w'),
    clock: $('d-clock'), clockK: $('d-clock-k'),
  };
  const playIcon = icon('play');
  const pauseIcon = icon('pause');
  R.play.append(playIcon);

  let mode = null;           // 'replay' | 'live'
  let nextAction = null;     // what the second button at the end does

  // ---- replay state ---------------------------------------------------------------
  let m = null;
  let factor = 1;
  let mult = 1;
  let simMs = null;          // null: not started
  let playing = false;
  let ended = false;
  let replayN = null;
  let playClock = 0;
  let lastFrame = 0;
  let beatUntil = 0;
  let flash = {};
  let narr = null;           // { text, tone, n, who, at, hold }
  let queue = [];
  let firstSeen = new Set();
  let beats = new Map();     // beatPlan(m): which answers slow the replay, and for how long
  let withShown = null;
  let landAt = { without: new Map(), with: new Map() };
  let lastSig = '';

  // ---- live state -----------------------------------------------------------------
  let L = null;

  // ---- shared drawing ---------------------------------------------------------------

  function setRunLabel(chips, test) {
    clear(R.run);
    if (test) R.run.append(el('span', { class: 'testtag', text: 'Test data' }), ' ');
    chips.forEach((c, i) => R.run.append(i ? ' ' : '', el('span', { class: 'rl' + (i === 0 && !test ? ' rl-src' : '') }, c)));
  }

  function setNarr(text, tone) {
    if (R.narr.textContent !== text) {
      R.narr.classList.remove('is-in');
      void R.narr.offsetWidth;
      R.narr.classList.add('is-in');
      setText(R.narr, text);
    }
    R.narr.dataset.tone = tone || 'plain';
  }

  function showQuestion(mdl, n) {
    const q = n ? question(mdl, n) : null;
    const total = mdl.questions.length;
    setText(R.qn, q ? 'Q' + q.n + ' of ' + total : total + ' ' + plural(total, 'question', 'questions'));
    R.qn.setAttribute('aria-label', q ? 'Question ' + q.n + ' of ' + total : total + ' questions');
    const st = q && q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
    R.qstate.hidden = !st;
    if (st) {
      R.qstate.className = 'state-tag ' + hueClass(st, mdl.run.contexts);
      setText(R.qstate.lastElementChild, stateLabel(mdl, st));
    }
    setText(R.qtext, q ? q.text : questionsLine(mdl));
  }

  const phoneQ = window.matchMedia ? window.matchMedia('(max-width: 760px)') : null;
  function setChip(node, text, tone, title) {
    setText(node, phoneQ && phoneQ.matches ? shortChip(text) : text);
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
    if (title) node.title = title; else node.removeAttribute('title');
  }

  // The one shared clock, beside So far: the recorded time on a replay, the wall time on a live run.
  // Each agent's panel shows its own time (ownTime), so the same clock is never shown twice.
  function drawClock(ms, label) {
    if (!R.clock) return;
    setText(R.clock, clock(ms));
    if (R.clockK) setText(R.clockK, label);
  }

  function drawAgent(a, { time, spentUsd, done, total, chip, tone, words, stopped, brain, cutUsd = 0 }) {
    const v = ag[a];
    setText(v.clockK, time.k);
    setText(v.clock, time.v);
    // a call cut off by Stop is counted against the cap at the most it could cost: said apart from what was
    // spent, so a stopped agent never reads as having paid it
    setText(v.spent, money(cutUsd > 0 ? Math.max(0, spentUsd - cutUsd) : spentUsd));
    if (!v.cut) { v.cut = el('dd', { class: 'mt-cut', hidden: true }); v.spent.parentNode.append(v.cut); }
    v.cut.hidden = !(cutUsd > 0);
    if (cutUsd > 0) setText(v.cut, 'Up to ' + money(cutUsd) + ' more for the call cut off');
    setText(v.done, String(done));
    setText(v.of, '/' + total);
    // With Habitat's score as it builds: how many of its answers so far came from the brain
    if (v.brain) {
      const on = isNum(brain) && done > 0;
      v.brain.hidden = !on;
      if (on) setText(v.brain, brain + ' from the brain');
    }
    v.bar.style.width = (total ? Math.min(100, (done / total) * 100) : 0).toFixed(2) + '%';
    setChip(v.chip, chip, tone, words);
    v.root.classList.toggle('is-stopped', !!stopped);
  }

  // Each agent's cost of each question, as bars on one scale for both agents: Without Habitat
  // pays for every question; With Habitat's answers from the brain are a sliver at the bottom.
  let barMax = 0;
  function buildBars(mdl) {
    for (const a of AGENTS) {
      clear(ag[a].cq);
      ag[a].cq.style.setProperty('--n', String(mdl.questions.length));
      ag[a].bars = mdl.questions.map(() => { const li = el('li'); ag[a].cq.append(li); return { li, sig: '' }; });
    }
    barMax = 0;
  }
  function drawBars(mdl, a, done) {
    const lane = mdl.lanes[a];
    // the scale: the dearest question either agent answered (the whole run in a replay, so far in a live run)
    const top = Math.max(barMax, ...AGENTS.flatMap((x) => mdl.lanes[x].items.filter((i) => i.reached).map((i) => i.costUsd)));
    if (top > barMax) { barMax = top; for (const x of AGENTS) for (const b of ag[x].bars) b.sig = ''; }
    ag[a].bars.forEach((b, i) => {
      const it = lane.items[i];
      const on = i < done && it && it.reached;
      const k = on ? (a === 'with' ? ((markOf(mdl, 'with', it.n) || {}).mark || 'none') : (it.ok ? 'web' : 'none')) : 'empty';
      const h = on && barMax > 0 ? Math.max(4, (it.costUsd / barMax) * 100) : 4;
      const sig = k + ':' + h.toFixed(1);
      if (b.sig === sig) return;
      b.sig = sig;
      b.li.className = 'm-' + k;
      b.li.style.height = h.toFixed(1) + '%';
    });
  }

  // The strip: one cell per question, colored by how With Habitat answered it.
  let cells = [];
  // One handler for the strip's rows: a tap that lands between two cells (a thin cell on a phone) picks the
  // nearest moment in its row that can be shown again, so every moment has a 44 px tall target with no gaps.
  R.strip.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('.cell')) return;
    let best = null;
    let bd = Infinity;
    for (const c of cells) {
      if (c.b.disabled) continue;
      const r = c.b.getBoundingClientRect();
      if (e.clientY < r.top - 4 || e.clientY > r.bottom + 4) continue;
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      if (d < bd) { bd = d; best = { c, w: r.width }; }
    }
    if (best && bd <= best.w) best.c.b.click();
  });
  function buildStrip(mdl) {
    buildBars(mdl);
    clear(R.strip);
    const n = mdl.questions.length;
    R.strip.style.setProperty('--n', String(n));
    // a recorded day of 40 questions: thin cells with no numbers, one row on a laptop
    R.strip.classList.toggle('is-dense', n > 16);
    cells = mdl.questions.map((q) => {
      const b = el('button', { type: 'button', class: 'cell', disabled: true, 'aria-label': 'Question ' + q.n + ': ' + q.text }, n > 16 ? null : String(q.n));
      b.addEventListener('click', () => replayRow(q.n));
      R.strip.append(el('li', {}, b));
      return { n: q.n, b, cls: '' };
    });
  }
  function drawStrip(mdl, withDone, currentN, focusN) {
    mdl.questions.forEach((q, i) => {
      const c = cells[i];
      if (!c) return;
      let cls = 'cell';
      const st = q.contextId && q.contextId !== 'unlisted' ? abbrOf(q.contextId) + ' · ' : '';
      let label = 'Q' + q.n + ' · ' + st + q.text;
      if (i < withDone) {
        const mk = markOf(mdl, 'with', q.n);
        const k = mk ? mk.mark : 'none';
        cls += ' m-' + k;
        label += ' · ' + (MARK_SAID[k] || '') + '. Show this moment again.';
        c.b.disabled = false;
      } else {
        if (q.n === currentN) cls += ' is-now';
        c.b.disabled = true;
      }
      if (focusN === q.n) cls += ' is-focus';
      if (c.cls !== cls) { c.b.className = cls; c.cls = cls; }
      if (c.b.title !== label) { c.b.setAttribute('aria-label', label); c.b.title = label; }
    });
  }

  // "So far": both percentages, on the questions both agents have answered (narrate.js metricsAt).
  function drawSoFar(x) {
    const s = soFarWords(x);
    const row = (vNode, wNode, side) => {
      vNode.parentElement.classList.toggle('is-win', side.win);
      setText(vNode, side.v);
      setText(wNode, side.w);
    };
    row(R.sfCost, R.sfCostW, s.cost);
    row(R.sfTime, R.sfTimeW, s.time);
  }

  // The end: the focal line says the result; the controls turn into the way on.
  function showEnd({ next = null, results = true } = {}) {
    R.endBox.hidden = false;
    R.endResults.hidden = !results;
    nextAction = next;
    R.endNext.hidden = !next;
    if (next) setText(R.endNext, next.label);
    // after day one, day two is the way on: its button leads, the results stay one click away
    const dayTwo = !!(next && next.kind === 'day2');
    R.endNext.classList.toggle('btn-mint', dayTwo);
    R.endNext.classList.toggle('btn-ghost', !dayTwo);
    R.endResults.classList.toggle('btn-mint', !dayTwo);
    R.endResults.classList.toggle('btn-ghost', dayTwo);
    R.again.hidden = mode !== 'replay';
    R.ctlReplay.hidden = true;
    R.ctlLive.hidden = mode !== 'live' || !results;
    if (mode === 'live') R.stop.hidden = true;
  }
  function hideEnd() {
    R.endBox.hidden = true;
    nextAction = null;
    R.ctlReplay.hidden = mode !== 'replay';
    R.ctlLive.hidden = mode !== 'live';
    R.stop.hidden = false;
  }

  function showError(head, words) {
    setText(R.errH, head);
    setText(R.errP, words || '');
    R.err.hidden = false;
  }

  // ===================================================================================
  // Replay
  // ===================================================================================

  function dayTwoAfter(model) {
    const other = getOther && getOther(model);
    return !isCarried(model) && other && isCarried(other) ? { label: 'Watch day two →', kind: 'day2' } : null;
  }

  function loadReplay(model, { label } = {}) {
    L = null;
    mode = 'replay';
    m = model;
    factor = baseFactor(model);
    beats = beatPlan(model);
    R.ctlReplay.hidden = false;
    R.ctlLive.hidden = true;
    R.err.hidden = true;
    R.wait.hidden = true;
    const kind = model.isMock ? 'mock' : 'recorded';
    setRunLabel(label ? [label] : runChips(kind, model), model.isMock);
    buildStrip(model);
    reset();
  }

  const endFacts = () => visibleFactIds(m, m.lanes.with.reachedCount);
  const startFacts = () => visibleFactIds(m, 0);

  // Before play the brain shows what this run files by its end; play starts it from where the run began.
  function reset() {
    simMs = null; playing = false; ended = false; replayN = null; beatUntil = 0; flash = {}; narr = null; queue = [];
    firstSeen = new Set(); withShown = null; landAt = { without: new Map(), with: new Map() };
    hideEnd();
    center.setRun(m, endFacts());
    say({ text: introSentence(), tone: 'plain', n: null }, true);
    render(true);
  }

  function introSentence() {
    const n = m.questions.length;
    const start = startFacts().length;
    // day two: how many of its questions day one asked word for word, counted from the two run files
    const prior = isCarried(m) && getOther ? getOther(m) : null;
    const rep = prior && !isCarried(prior) ? repeatsOf(prior, m) : null;
    const mix = rep && rep.repeats ? ' (' + rep.repeats + ' asked on day one word for word, ' + rep.fresh + ' new or reworded)' : '';
    return isCarried(m)
      ? 'Day two: the same team, the next ' + n + ' questions' + mix + '. The brain starts with the ' + start + ' ' + plural(start, 'fact', 'facts') + ' day one filed.'
      : 'Day one: the same ' + n + ' questions for both agents. The brain starts empty.';
  }

  // ---- narration -----------------------------------------------------------------
  function paint() {
    const cur = narr;
    setNarr(cur.text, cur.tone);
    if (announce && simMs !== null) announce(cur.text);
    showQuestion(m, replayN !== null ? replayN : cur.n);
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
    // a routine line (one that does not slow the replay) never makes the run wait: in a long day,
    // the newest routine line replaces the queued ones, and only the moments that matter stay queued
    if (!e.beat) queue = queue.filter((q) => q.beat);
    queue.push(e);
  }
  function drain() {
    if (!queue.length || !narr) return;
    const hold = queue.length > 1 ? Math.min(narr.hold, QUICK_HOLD) : narr.hold;
    if (playClock - narr.at >= hold) show(queue.shift());
  }

  // A With Habitat step as one moment on the focal line.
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
      beat: isMoment ? (beats.get(it.n) || 0) : 0,
      flash: k === 'wrong' ? settingAsideChip(m, it.n) : null,
      fx: (late) => { center.play(brainEvent(m, it.n, 'with', Math.max(900, playMs - late))); },
    };
  }

  // The sentence for the moment the viewer jumped to (no history needed).
  function narrationAt(st) {
    if (simMs === null) return { text: introSentence(), tone: 'plain', n: null };
    if (isOver(st)) { const e = endSentence(m, null, getOther && getOther(m), { boxed: true }); return { ...e, n: null }; }
    if (st.with.phase === 'working') { const s = withSentence(m, st.with.currentN); return { ...s, n: st.with.currentN, who: 'with' }; }
    if (st.without.phase === 'working') {
      const left = st.without.total - st.without.doneCount;
      if (st.with.phase === 'done' && boostNow(st) > 1) {
        return { text: 'With Habitat is done. Without Habitat has ' + left + ' ' + plural(left, 'question', 'questions') + ' to go.', tone: 'plain', n: st.without.currentN };
      }
      const s = withoutSentence(m, st.without.currentN, searchesSoFar(m.lanes.without, st.without.doneCount, true));
      return { ...s, n: st.without.currentN };
    }
    return { text: '', tone: 'plain', n: null };
  }

  function isOver(st) { return AGENTS.every((a) => st[a].phase === 'done' || st[a].phase === 'capped'); }
  function boostNow(st) {
    const from = fastForwardFrom(m, null);
    return from !== null && simMs !== null && simMs >= from && st.without.phase === 'working' ? FAST_FORWARD : 1;
  }

  // ---- drawing a replay frame ------------------------------------------------------
  function render(full) {
    if (mode !== 'replay' || !m) return;
    const st = statesAt(m, simMs, null);
    for (const a of AGENTS) renderAgent(a, st);
    // the race clock, once: the recorded time both agents have been running
    drawClock(simMs === null ? 0 : Math.min(simMs, Math.max(m.lanes.with.endMs, m.lanes.without.endMs)), 'Recorded time');
    const sig = [simMs === null ? 'x' : '', st.without.doneCount, st.with.doneCount, st.with.currentN, replayN, narr && narr.n].join('|');
    if (full || sig !== lastSig) {
      lastSig = sig;
      const focusN = replayN !== null ? replayN : narr && narr.n ? narr.n : null;
      drawStrip(m, st.with.doneCount, st.with.phase === 'working' ? st.with.currentN : null, focusN);
      const sf = simMs === null ? null : metricsAt(m, st);
      drawSoFar(sf);
      for (const a of AGENTS) drawBars(m, a, simMs === null ? 0 : st[a].doneCount);
      setText($('sf-k'), soFarLabel(sf, ended ? (isCarried(m) ? 'Day two' : 'Day one') : null));
    }
    drawPlay();
  }
  // The icon is swapped only when the state changes: replacing the element under a pressed mouse every
  // frame meant the press and the release landed on different elements, and the click never fired.
  function drawPlay() {
    const want = playing ? pauseIcon : playIcon;
    if (R.play.firstChild !== want || R.play.childNodes.length !== 1) R.play.replaceChildren(want);
    const label = playing ? 'Pause' : 'Play';
    if (R.play.getAttribute('aria-label') !== label) R.play.setAttribute('aria-label', label);
    R.play.classList.toggle('is-playing', playing);
  }

  // Which step an agent's card is about: a just-landed answer stays up for a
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
    const s = st[a];
    const lane = m.lanes[a];
    const total = m.questions.length;
    const brain = a === 'with' ? lane.items.slice(0, s.doneCount).filter((i) => i.reached && i.fromMemory).length : null;
    if (replayN !== null) {
      const it = itemOf(m, a, replayN);
      const ls = landedStatus(m, a, replayN);
      drawAgent(a, {
        time: { k: 'This answer', v: it && it.reached ? secsWords(it.ms) : '—' }, spentUsd: it && it.reached ? it.costUsd : 0,
        done: s.doneCount, total, brain,
        chip: ls ? 'Q' + replayN + ' · ' + ls.chip : 'Question ' + replayN, tone: ls ? ls.tone : '',
        words: ls ? ls.words : '',
      });
      return;
    }
    const n = shownN(a, st);
    const idx = n === null ? -1 : lane.items.findIndex((i) => i.n === n);
    const landed = n !== null && s.doneCount > idx;
    let status;
    if (s.phase === 'waiting') status = { ...agentStatus(m, a, s), chip: 'Ready' };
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
    const time = ownTime(lane.items.slice(0, s.doneCount), s.phase === 'done', s.clockMs);
    drawAgent(a, { time, spentUsd: s.spentUsd, done: s.doneCount, total, brain, chip: status.chip, tone: status.tone, words: status.words, stopped: s.phase === 'capped' });
  }

  // ---- the clock -----------------------------------------------------------------
  function startEvents(prev, next) {
    const rateNow = factor * mult;
    for (const a of AGENTS) {
      const { allowed } = allowedCount(m.lanes[a], null);
      m.lanes[a].items.slice(0, allowed).forEach((it) => {
        if ((it.start > prev && it.start <= next) || (prev < 0 && it.start === 0 && next >= 0)) onStart(a, it, rateNow);
        if (it.end > prev && it.end <= next) landAt[a].set(it.n, playClock);
      });
    }
  }
  function onStart(a, it, rateNow) {
    if (a === 'without') {
      center.play(brainEvent(m, it.n, a, it.ms / rateNow));
      if (simMs === null || simMs <= 0) return; // at the start the focal line is With Habitat's first step
      const st = statesAt(m, simMs, null);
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

  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(100, lastFrame ? t - lastFrame : 16);
    lastFrame = t;
    if (mode === 'live') { renderLive(false); return; }
    if (mode !== 'replay' || !m) return;
    if (playing && replayN === null) {
      playClock += dt;
      const st0 = statesAt(m, simMs, null);
      const beat = playClock < beatUntil ? BEAT_RATE : 1;
      const rate = factor * mult * boostNow(st0) * beat;
      const prev = simMs;
      simMs = simMs + dt * rate;
      startEvents(prev, simMs);
      drain();
      const st = statesAt(m, simMs, null);
      if (isOver(st) && !queue.length) finish();
    }
    render(false);
  }

  function finish() {
    playing = false;
    ended = true;
    queue = [];
    withShown = null;
    center.setVisible(visibleFactIds(m, statesAt(m, simMs, null).with.doneCount));
    const e = endSentence(m, null, getOther && getOther(m), { boxed: true });
    say({ text: e.text, tone: e.tone, n: null }, true);
    showEnd({ next: dayTwoAfter(m) });
    if (onEnded) onEnded({ mode: 'replay', model: m });
  }

  function begin() {
    center.setVisible(startFacts());
    narr = null; queue = [];
    simMs = -1;
    startEvents(-1, 0);
    simMs = 0;
  }
  function play() {
    if (mode !== 'replay' || !m) return;
    if (replayN !== null) backToLive();
    if (ended) restart();
    playing = true;
    if (simMs === null) begin();
    render(true);
  }
  function pause() { playing = false; render(true); }
  function toggle() { if (playing) pause(); else play(); }
  function restart() { reset(); playing = true; begin(); }
  function boundaries() {
    const b = new Set();
    for (const a of AGENTS) for (const it of m.lanes[a].items.filter((i) => i.reached)) { b.add(it.start); b.add(it.end); }
    return [...b].sort((x, y) => x - y);
  }
  // Jump to a moment on the recorded clock, paused. The brain is set, not played.
  function seek(ms) {
    replayN = null;
    const endMs = boundaries().pop() || 0;
    simMs = Math.max(0, Math.min(endMs, ms));
    playing = false;
    const st = statesAt(m, simMs, null);
    ended = isOver(st);
    flash = {}; queue = []; withShown = null;
    landAt = { without: new Map(), with: new Map() };
    center.setVisible(visibleFactIds(m, st.with.doneCount));
    const s = narrationAt(st);
    say({ text: s.text || introSentence(), tone: s.tone, n: s.n, who: s.who }, true);
    if (ended) showEnd({ next: dayTwoAfter(m) }); else hideEnd();
    render(true);
  }
  function skipEnd() { seek(Infinity); if (ended) finish(); }
  function setSpeed(x) {
    mult = x;
    for (const b of document.querySelectorAll('#c-speed button')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === x));
    render(true);
  }
  // A strip cell: that moment again, in the brain, the focal line and both meters.
  function replayRow(n) {
    if (mode === 'live') { liveFocus(n); return; }
    if (mode !== 'replay') return;
    const it = itemOf(m, 'with', n);
    const wo = itemOf(m, 'without', n);
    if (!(it && it.reached) && !(wo && wo.reached)) return;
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
  }
  function backToLive() {
    replayN = null;
    const st = statesAt(m, simMs, null);
    center.setVisible(simMs === null ? endFacts() : visibleFactIds(m, st.with.doneCount));
    const s = narrationAt(st);
    say({ text: s.text || introSentence(), tone: s.tone, n: s.n, who: s.who }, true);
    lastSig = '';
    render(true);
  }

  // The moment just after question n lands for With Habitat (for stills and tests).
  function atStep(n) {
    if (mode !== 'replay') return;
    const it = itemOf(m, 'with', n);
    if (!it || !it.reached) return;
    const k = kindOf(it.half);
    const memory = k === 'exact' || k === 'memory' || k === 'half';
    seek(memory ? it.end + 0.01 : it.start + 0.01);
    const mo = withMoment(it, factor * mult);
    if (mo) { mo.beat = 0; say(mo, true); }
    if (k === 'wrong') flash.with = { ...settingAsideChip(m, n), n, until: Infinity };
    lastSig = '';
    render(true);
  }

  // ===================================================================================
  // Live
  // ===================================================================================

  // session: { questions, contexts, setLabel, capUsd, carried (a prepared model whose
  // facts carry over, or null), test (true when the run is test data), rehearsal (true
  // when it goes to a local test API), next ({ label, kind } offered at the end) }
  function startLive(session) {
    mode = 'live';
    m = null;
    playing = false;
    replayN = null;
    const carried = session.carried || null;
    const facts = carried ? carried.run.facts.map((f) => ({ ...f, filedAtStep: 0 })) : [];
    const run = {
      schema: 1, id: 'live-' + Date.now(), title: session.setLabel || 'Your live run',
      provenance: { kind: session.rehearsal ? 'rehearsal' : session.test ? 'mock' : 'live-api', recordedAt: new Date().toISOString(), memoryAtStart: carried ? 'carried over from ' + carried.run.id : 'empty', models: {} },
      caps: { withoutUsd: session.capUsd || null, withUsd: session.capUsd || null },
      notice: (carried && carried.run.notice) || 'Agent research from public sources. Not legal advice. Not reviewed by a lawyer.',
      contexts: mergeContexts(session.contexts || [], carried ? carried.run.contexts : []),
      questions: (session.questions || []).map((q) => ({ n: q.n, text: q.text, contextId: q.contextId || 'unlisted' })),
      steps: [], facts,
      totals: { without: { costUsd: 0, ms: 0, answered: 0 }, with: { costUsd: 0, ms: 0, answered: 0 } },
    };
    L = {
      run, model: prepare(run), session, t0: now(), test: !!session.test,
      agents: { without: blankAgent(), with: blankAgent() },
      hold: null, wait: null, warning: '', notes: [], ended: false, stopped: false, failed: false, focusN: null, pickN: null,
      lastFactSig: '', capUsd: null, totalCap: session.capUsd || null, totalUsd: 0, endAt: null,
    };
    R.ctlReplay.hidden = true;
    R.ctlLive.hidden = false;
    R.stop.disabled = false;
    R.err.hidden = true;
    R.wait.hidden = true;
    hideEnd();
    setRunLabel(runChips(session.rehearsal ? 'rehearsal' : L.test ? 'live-test' : 'live', null, session.setLabel), L.test);
    buildStrip(L.model);
    syncBrain(true);
    setNarr('Both agents are starting.', 'plain');
    showQuestion(L.model, L.run.questions.length ? L.run.questions[0].n : null);
    lastSig = '';
    renderLive(true);
  }
  function blankAgent() { return { n: null, phase: '', endAt: null, spentEvent: 0, startedAt: null }; }
  function mergeContexts(a, b) {
    const out = [];
    for (const c of [...b, ...a]) if (c && c.id && !out.some((x) => x.id === c.id)) out.push({ id: c.id, label: c.label });
    return out;
  }
  function ensureContext(id, label) {
    if (!id || id === 'unlisted' || L.run.contexts.some((c) => c.id === id)) return;
    L.run.contexts.push({ id, label: label || id });
  }

  // One event from HabitatLive.start({ onEvent }). Takes ({ type, ... }) or ('type', { ... }).
  function liveEvent(evOrName, payload) {
    if (mode !== 'live' || !L || L.ended) return;
    const ev = typeof evOrName === 'string' ? { type: evOrName, ...(payload || {}) } : (evOrName || {});
    const type = ev.type || ev.event || ev.name;
    const A = ev.agent === 'with' || ev.agent === 'without' ? L.agents[ev.agent] : null;
    switch (type) {
      case 'run_start': {
        const r = ev.run || ev;
        if (Array.isArray(r.questions) && r.questions.length && !L.run.steps.length) {
          L.run.questions = r.questions.map((q) => ({ n: q.n, text: q.text, contextId: q.contextId || 'unlisted' }));
          for (const c of r.contexts || []) ensureContext(c.id, c.label);
          // the brain the run starts with (day two: what day one filed)
          for (const f of Array.isArray(r.facts) ? r.facts : []) if (f && f.id && !L.run.facts.some((x) => x.id === f.id)) { ensureContext(f.contextId); L.run.facts.push({ ...f, filedAtStep: 0 }); }
          if (r.notice) L.run.notice = r.notice;
          if (r.id) L.run.id = r.id;
          L.model = prepare(L.run);
          buildStrip(L.model);
          syncBrain(true);
          lastSig = '';
        }
        if (isNum(Number(r.capUsd)) && Number(r.capUsd) > 0) L.totalCap = Number(r.capUsd);
        const kind = (r.provenance && r.provenance.kind) || (typeof ev.kind === 'string' ? ev.kind : null);
        if (kind && kind !== 'live-api' && !L.test) { L.test = true; L.run.provenance.kind = kind; setRunLabel(runChips(kind === 'rehearsal' ? 'rehearsal' : 'live-test', null, L.session.setLabel), true); }
        break;
      }
      case 'step_start': {
        if (!A) break;
        A.n = ev.n; A.phase = '';
        if (A.startedAt === null) A.startedAt = now();
        if (!L.run.questions.some((x) => x.n === ev.n) && ev.question) {
          L.run.questions.push({ n: ev.n, text: String(ev.question), contextId: 'unlisted' });
          L.model = prepare(L.run);
          buildStrip(L.model);
          lastSig = '';
        }
        if (ev.agent === 'without') center.play({ type: 'web', agent: 'without', stateId: stateOf(ev.n), n: ev.n, factIds: [], setAsideIds: [], learnedIds: [], durationMs: 6000, viaWeb: true });
        if (!holding()) liveNarr(phaseWords(ev.agent, 'starting question ' + ev.n), 'plain', ev.n);
        break;
      }
      case 'phase': {
        if (!A) break;
        A.phase = String(ev.text || '');
        if (ev.n) A.n = ev.n;
        if (!holding() && A.phase) liveNarr(phaseWords(ev.agent, A.phase), ev.agent === 'without' ? 'web' : 'plain', ev.n || A.n);
        break;
      }
      case 'step_done': {
        if (!A) break;
        const n = ev.n || (ev.step && ev.step.n);
        const half = ev.step && (ev.step[ev.agent] || (ev.step.status ? ev.step : null));
        if (!half || !n) break;
        let step = L.run.steps.find((s) => s.n === n);
        if (!step) { step = { n, check: null }; L.run.steps.push(step); L.run.steps.sort((x, y) => x.n - y.n); }
        step[ev.agent] = half;
        if (ev.step && ev.step.check) step.check = ev.step.check;
        const facts = [].concat(ev.facts || [], (ev.step && ev.step.facts) || [], half.facts || [])
          .filter((f) => f && f.id && !L.run.facts.some((x) => x.id === f.id));
        for (const f of facts) { ensureContext(f.contextId); L.run.facts.push({ ...f, filedAtStep: isNum(f.filedAtStep) ? f.filedAtStep : n }); }
        for (const r of half.refused || []) ensureContext(r.contextId);
        L.model = prepare(L.run);
        A.n = null; A.phase = '';
        if (L.model.lanes[ev.agent].reachedCount >= L.run.questions.length) A.endAt = now();
        if (ev.agent === 'with') {
          syncBrain(false);
          // after a stop or a failure the questions left are closed off one by one: the stop stays the last word
          if (!L.stopped && !L.failed && half.status === 'ok') {
            const bev = brainEvent(L.model, n, 'with', 2400);
            if (bev) center.play(bev);
            const s = withSentence(L.model, n);
            if (s) { liveNarr(s.text, s.tone, n, true); L.hold = { until: now() + LIVE_HOLD, n }; }
          }
        }
        lastSig = '';
        break;
      }
      case 'wait': {
        const secs = Math.max(0, Number(ev.seconds) || 0);
        L.wait = { until: now() + secs * 1000, seconds: secs, reason: ev.reason || '' };
        break;
      }
      case 'spend': {
        const usd = Number(ev.usd);
        if (A && isNum(usd)) A.spentEvent = Math.max(A.spentEvent, usd);
        if (isNum(Number(ev.totalUsd))) L.totalUsd = Math.max(L.totalUsd || 0, Number(ev.totalUsd));
        if (isNum(Number(ev.totalCapUsd)) && Number(ev.totalCapUsd) > 0) L.totalCap = Number(ev.totalCapUsd);
        else if (A && isNum(Number(ev.capUsd)) && Number(ev.capUsd) > 0) L.capUsd = Number(ev.capUsd);
        break;
      }
      case 'check': {
        const step = L.run.steps.find((s) => s.n === ev.n);
        if (step && ev.check) { step.check = ev.check; L.model = prepare(L.run); }
        break;
      }
      case 'warning': {
        // every note is kept for the results; only one about a stop, a cap or a failure is shown during the run
        const text = String(ev.text || ev.message || '').trim();
        if (text && !L.notes.includes(text)) L.notes.push(text);
        if (/stopp|cap\b|failed|error|could not/i.test(text)) L.warning = text;
        break;
      }
      case 'error': {
        liveFailed({ code: ev.code, message: ev.message });
        break;
      }
      case 'run_done': {
        if (ev.run) liveDone(ev.run);
        break;
      }
      default: break;
    }
    renderLive(true);
  }
  const holding = () => L && L.hold && L.hold.until > now();
  function liveNarr(text, tone, n, force) {
    const t = now();
    if (!force && L.narrAt && t - L.narrAt < LIVE_MIN) { L.pending = { text, tone, n }; return; }
    L.pending = null;
    L.narrAt = t;
    setNarr(text, tone);
    if (n) { showQuestion(L.model, n); L.focusN = n; lastSig = ''; }
    if (announce) announce(text);
  }
  function stateOf(n) {
    const q = L.run.questions.find((x) => x.n === n);
    return q && q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
  }
  function syncBrain(force) {
    const sig = L.run.facts.length + ':' + L.run.contexts.length;
    const visible = visibleFactIds(L.model, L.model.lanes.with.reachedCount);
    if (force || sig !== L.lastFactSig) { L.lastFactSig = sig; center.setRun(L.model, visible); } else center.setVisible(visible);
  }
  const laneSpent = (lane) => (lane.reachedCount ? lane.items[lane.reachedCount - 1].cumUsd : 0);

  function renderLive(full) {
    if (mode !== 'live' || !L) return;
    const t = now();
    if (L.pending && !holding() && t - L.narrAt >= LIVE_MIN && !L.ended && !L.stopped && !L.failed) { const pnd = L.pending; liveNarr(pnd.text, pnd.tone, pnd.n, true); }
    const over = L.ended || L.stopped || L.failed;
    const total = L.run.questions.length;
    for (const a of AGENTS) {
      const A = L.agents[a];
      const lane = L.model.lanes[a];
      const done = lane.reachedCount;
      // "Answered" counts answers; a question that failed or was never run is not one
      const answered = lane.items.filter((i) => i.reached && i.ok).length;
      const spent = Math.max(laneSpent(lane), A.spentEvent);
      const until = A.endAt || (over ? L.endAt || t : t);
      const clockMs = A.startedAt === null ? 0 : until - L.t0;
      let chip; let tone = ''; let words;
      if (A.n !== null && !over) {
        chip = 'Q' + A.n + ' · ' + (a === 'without' ? 'On the web' : 'Working');
        tone = a === 'without' ? 'web' : '';
        words = A.phase ? A.phase.charAt(0).toUpperCase() + A.phase.slice(1) : 'Working on question ' + A.n + '.';
      } else if (over && (L.stopped || L.failed) && answered < total) {
        chip = L.stopped ? 'Stopped' : 'Stopped by an error';
        words = answered + ' of ' + total + ' answered before it stopped.';
      } else if (done >= total && total > 0) {
        chip = a === 'with' ? 'Done · ' + lane.items.filter((i) => i.fromMemory).length + ' from the brain' : 'Done';
        words = a === 'with' ? lane.items.filter((i) => i.fromMemory).length + ' of ' + total + ' answered from the brain.' : 'All ' + done + ' researched on the web.';
      } else if (done > 0) {
        const n = lane.items[done - 1].n;
        const ls = landedStatus(L.model, a, n);
        chip = over ? (L.stopped ? 'Stopped' : L.failed ? 'Stopped by an error' : 'Stopped early') : 'Q' + n + ' · ' + (ls ? ls.chip : 'Answered');
        tone = over ? '' : (ls ? ls.tone : '');
        words = ls ? ls.words : '';
      } else {
        chip = L.stopped ? 'Stopped' : L.failed ? 'Stopped by an error' : 'Starting';
        words = a === 'with' ? 'Asks the brain first. Researches only what is missing.' : 'Researches every question. Keeps nothing.';
      }
      const brain = a === 'with' ? lane.items.filter((i) => i.reached && i.fromMemory).length : null;
      const time = ownTime(lane.items.filter((i) => i.reached), total > 0 && answered >= total && !!A.endAt, Math.max(0, clockMs));
      drawAgent(a, { time, spentUsd: spent, done: answered, total, brain, chip, tone, words, cutUsd: over ? cutOffUsd(lane) : 0 });
    }
    // the race clock, once: wall time since both agents started
    drawClock(L.t0 ? Math.max(0, (over ? L.endAt || t : t) - L.t0) : 0, 'Time');
    const wDone = L.model.lanes.with.reachedCount;
    if (full || lastSig !== 'live') {
      lastSig = 'live';
      const sf = finalMetrics(L.model);
      drawSoFar(sf);
      drawStrip(L.model, wDone, over ? null : L.agents.with.n, L.focusN);
      for (const a of AGENTS) drawBars(L.model, a, L.model.lanes[a].reachedCount);
      setText($('sf-k'), soFarLabel(sf, L.ended ? 'Your run' : null));
    }
    // waiting on the API, said as it is
    if (L.wait && L.wait.until > t && !over) {
      const left = Math.ceil((L.wait.until - t) / 1000);
      R.wait.hidden = false;
      R.wait.classList.remove('is-note');
      setText(R.wait, 'The API asked us to wait ' + L.wait.seconds + ' ' + plural(L.wait.seconds, 'second', 'seconds') + '. Going on in ' + left + ' s.');
    } else if (L.warning) {
      R.wait.hidden = false;
      R.wait.classList.add('is-note');
      setText(R.wait, L.warning);
    } else R.wait.hidden = true;
    const agentsUsd = AGENTS.reduce((s, a) => s + Math.max(laneSpent(L.model.lanes[a]), L.agents[a].spentEvent), 0);
    const spentAll = Math.max(agentsUsd, L.totalUsd || 0);
    const cap = L.totalCap || null;
    const cutAll = over ? AGENTS.reduce((s, a) => s + cutOffUsd(L.model.lanes[a]), 0) : 0;
    setText(R.meter, meterWords({ test: L.test, spentUsd: spentAll, cutUsd: cutAll, capUsd: cap, agentCapUsd: L.capUsd }));
  }

  function liveFocus(n) {
    if (!L) return;
    const it = itemOf(L.model, 'with', n);
    const wo = itemOf(L.model, 'without', n);
    if (!(it && it.reached) && !(wo && wo.reached)) return;
    L.pickN = n;
    L.focusN = n;
    showQuestion(L.model, n);
    const s = it && it.reached ? withSentence(L.model, n) : null;
    if (s) setNarr(s.text, s.tone);
    lastSig = '';
    renderLive(true);
  }

  // The finished run file from HabitatLive (its run_done event, or start()'s promise).
  function liveDone(run) {
    if (!L) return null;
    if (L.ended) return L.final || null;
    let final = null;
    try { final = prepare(run); } catch (e) { console.warn('The live run file could not be read:', e); }
    if (!final) { liveFailed({ code: 'bad_run', message: 'The finished run could not be read' }); return null; }
    const wasStopped = L.stopped;
    const wasFailed = L.failed;
    L.ended = true;
    L.endAt = L.endAt || now();
    for (const a of AGENTS) if (!L.agents[a].endAt) L.agents[a].endAt = L.endAt;
    R.stop.disabled = true;
    L.final = final;
    L.model = final;
    L.run = final.run;
    if (final.isMock && !L.test) { L.test = true; setRunLabel(runChips('live-test', null, L.session.setLabel), true); }
    syncBrain(true);
    // the questions both agents answered: the only ones the results compare
    const t = final.run.totals || {};
    const both = t.comparable && Array.isArray(t.comparable.steps) ? t.comparable.steps.length : Math.min(final.lanes.with.reachedCount, final.lanes.without.reachedCount);
    const complete = !!t.allAnswered;
    showQuestion(final, null);
    if (wasFailed) {
      // the error stays on screen, said plainly; the results cover only what both agents answered
      if (both) showEnd({ results: true });
    } else {
      const e = endSentence(final, null, null, { boxed: true });
      const text = wasStopped || !complete ? e.text.replace(/^Done\b/, 'Stopped') : e.text;
      setNarr(text, e.tone);
      if (both || complete) showEnd({ next: complete && !wasStopped ? (L.session.next || null) : null });
      // nothing both agents answered: say so, and show the way back
      else showError(wasStopped ? 'Stopped before there was anything to compare.' : 'The run ended before there was anything to compare.',
        'Both agents have to answer at least one of the same questions. Start again from step 1, or watch the recorded run.');
    }
    lastSig = '';
    renderLive(true);
    if (onEnded && (complete || both)) onEnded({ mode: 'live', model: final, session: L.session, partial: !complete, notes: L.notes.slice() });
    return final;
  }

  // A live run that ended without a run file: stopped by the visitor, or an error.
  function liveFailed(err) {
    if (!L || L.ended || L.stopped || L.failed) return;
    const aborted = !!err && (err.name === 'AbortError' || err.code === 'aborted' || err.code === 'stopped');
    L.endAt = now();
    R.stop.disabled = true;
    const both = Math.min(L.model.lanes.with.reachedCount, L.model.lanes.without.reachedCount);
    if (aborted) {
      L.stopped = true;
      setNarr(both ? 'Stopped after ' + both + ' ' + plural(both, 'question', 'questions') + ' both agents answered. Nothing more is being spent.' : 'Stopped. Nothing more is being spent on your key.', 'plain');
      if (both) {
        showEnd({ results: true });
        if (onEnded) onEnded({ mode: 'live', model: L.model, session: L.session, partial: true, notes: L.notes.slice() });
      }
    } else {
      L.failed = true;
      const msg = (err && err.message) || 'something went wrong';
      // "The live run stopped: this key's account is out of credit ..." (a leading capital is made small, not an acronym)
      // only its first sentence: the panel below has the whole message and what to do
      const first = (msg.match(/^.*?[.!?](?=\s|$)/) || [msg])[0];
      const said = /^[A-Z][a-z]/.test(first) ? first.charAt(0).toLowerCase() + first.slice(1) : first;
      setNarr('The live run stopped: ' + said.replace(/\.$/, '') + '.', 'warn');
      showError(errorHead(err), msg);
    }
    lastSig = '';
    renderLive(true);
  }
  // The live engine's failure codes come first (lib/live.js): its messages name the key
  // for other failures too ("this key's account is out of credit").
  const ERROR_HEAD = {
    auth: 'Anthropic did not accept the key.',
    credit: 'The key is out of credit or at its spending limit.',
    permission: 'This key cannot make the calls this demo needs.',
    rate_limited: 'The API is busy. Try again in a few minutes.',
    network: 'This browser could not reach the API.',
  };
  function errorHead(err) {
    if (err && ERROR_HEAD[err.code]) return ERROR_HEAD[err.code];
    const c = String((err && (err.code || err.status)) || '') + ' ' + String((err && err.message) || '');
    if (/key|auth|401|403|permission/i.test(c)) return 'Anthropic did not accept the key.';
    if (/credit|billing|402|balance/i.test(c)) return 'The key has no credit left.';
    if (/rate|429|overload|529/i.test(c)) return 'The API is busy. Try again in a minute.';
    if (/network|fetch|cors|offline/i.test(c)) return 'This browser could not reach the API.';
    if (/cap/i.test(c)) return 'The run reached its spending cap.';
    return 'The live run stopped.';
  }

  // ===================================================================================
  // The controls
  // ===================================================================================

  R.play.addEventListener('click', toggle);
  // skip to the results: the replay is set at its end (so the run counts as watched), then step 3
  R.skip.addEventListener('click', () => { if (mode === 'replay' && !ended) skipEnd(); if (onResults) onResults(); });
  for (const b of document.querySelectorAll('#c-speed button')) b.addEventListener('click', () => setSpeed(Number(b.dataset.speed)));
  R.stop.addEventListener('click', () => { if (onStop) onStop(); });
  R.endResults.addEventListener('click', () => { if (onResults) onResults(); });
  R.endNext.addEventListener('click', () => { if (nextAction && onNext) onNext(nextAction); });
  R.again.addEventListener('click', () => { if (mode === 'replay') { restart(); render(true); } });
  R.errBack.addEventListener('click', () => { if (onBack) onBack(); });

  requestAnimationFrame(frame);

  return {
    loadReplay, play, pause, toggle, restart, skipEnd, setSpeed, seek, replayRow, backToLive, atStep,
    startLive, liveEvent, liveDone, liveFailed,
    // the run has no dialog of its own any more (every question is in the results); kept for callers
    closeLedger() {},
    get mode() { return mode; },
    get playing() { return playing; },
    get started() { return mode === 'live' ? true : simMs !== null; },
    get ended() { return mode === 'live' ? !!(L && (L.ended || L.stopped || L.failed)) : ended; },
    get liveRunning() { return mode === 'live' && !!L && !L.ended && !L.stopped && !L.failed; },
    get simMs() { return simMs; },
    get factor() { return factor; },
    get narration() { return R.narr.textContent; },
    get model() { return mode === 'live' ? (L && L.model) : m; },
  };
}
