// Habitat demo page. Everything shown comes from a run file (demo/CONTRACT.md).
// The headline and the button are plain HTML; this file loads the run in
// parallel and wires the race, the results, the projection, the two views of
// the survey sheet and the question box to it.
//
// The race is always a replay of a recorded run. The only live thing on the
// page is the question box, and only when the server says it can research.
import {
  problems, prepare, speedFor, modeLine, underButtonLine,
  resultsOf, projectionBasis, project, provenanceLines, factsByContext,
  nextEntryOf, againWords, suggestCap, raceHeadParts, factSourceWords, CAP_RULE, madeNoSearch,
} from './js/model.js';
import { usd4, usdSaid, usd2, usdRound, secs, pct1, whole, hours, plural, sigScale } from './js/format.js';
import { $, el, setText, clear, reducedMotion, scrollToEl, focusQuietly, createAnnouncer } from './js/dom.js';
import { createRace } from './js/race.js';
import { createAsk } from './js/ask.js';
import { createStripQueue, stripKindOf } from './js/strip.js';

const DATA = 'data/';
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// Both sliders step through round figures, so every step changes the number shown.
const Q_SCALE = sigScale(1000, 1000000); // questions a month
const C_SCALE = sigScale(0.01, 5); // dollars for one researched question

const app = {
  index: null,
  runCache: new Map(), // file -> run object
  entry: null,
  model: null,
  speed: null,
  race: null,
  ask: null,
  basis: null,
  wantStart: false,
  lastPhase: null,
  fast: false, // the replay is fast-forwarding what is left of Without Habitat
  landed: [], // the questions With Habitat has just finished, in order, for the strip to walk
  mapModule: null, // one import, shared by the strip and the full map
  strip: { ctl: null, run: null, failed: false, queue: null },
  map: { ctl: null, run: null, failed: false, near: false, step: 0, shown: undefined },
  proj: { share: null, cost: null }, // exact starting values, kept until a slider is touched
};

const announce = createAnnouncer($('announce'));

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function loadRun(entry) {
  const file = String(entry.file || '');
  if (!/^[\w.-]+\.json$/.test(file)) throw new Error('bad file name');
  if (!app.runCache.has(file)) app.runCache.set(file, await loadJson(DATA + file));
  return app.runCache.get(file);
}

// A run's title, never its id, for any sentence a visitor reads.
function titleOf(id) {
  const runs = (app.index && app.index.runs) || [];
  const entry = runs.find((r) => r.id === id);
  return entry ? entry.title || null : null;
}

// ---- first load ---------------------------------------------------------------

async function boot() {
  $('start-error').hidden = true;
  $('start-note').hidden = false;
  setText($('start-note'), 'Loading the recorded run.');
  try {
    const params = new URLSearchParams(location.search);
    app.index = await loadJson(DATA + 'index.json');
    const runs = Array.isArray(app.index.runs) ? app.index.runs : [];
    let entry = runs.find((r) => r.id === params.get('run')) || runs.find((r) => r.id === app.index.default) || runs[0];
    if (params.get('file')) entry = { id: 'file', title: params.get('file'), file: params.get('file') };
    if (!entry) throw new Error('no runs listed');
    const run = await loadRun(entry);
    showRun(entry, run);
    if (params.has('cap')) applyCap(Number(params.get('cap')));
    if (params.has('t')) app.race.seek(Number(params.get('t')) || 0);
    else if (params.has('end')) skipToEnd();
    else if (app.wantStart) startRace();
    prefetchNext();
    loadListedRuns();
  } catch (err) {
    showLoadError(err && err.userMessage ? err.userMessage : 'The recorded run did not load. Check your connection and try again.');
  }
}

function showLoadError(message) {
  $('start-note').hidden = true;
  setText($('start-error-text'), message);
  $('start-error').hidden = false;
  setText($('mode-line'), 'No run loaded');
}

// ---- one run on the page ---------------------------------------------------------

function showRun(entry, run) {
  const bad = problems(run);
  if (bad.length) {
    const err = new Error(bad[0]);
    err.userMessage = 'The run file is not in a form this page can read. ' + bad[0];
    throw err;
  }
  if (app.race) app.race.destroy();
  app.entry = { ...entry, kind: entry.kind || run.provenance.kind };
  // the run this one's memory came from, when it is already loaded: its questions count as asked before
  const from = (String(run.provenance.memoryAtStart || '').match(/^carried over from (\S+)$/) || [])[1];
  const fromEntry = from ? ((app.index && app.index.runs) || []).find((r) => r.id === from && r.file) : null;
  app.model = prepare(run, fromEntry ? app.runCache.get(fromEntry.file) : undefined);
  app.speed = speedFor(app.model);
  app.lastPhase = null;
  app.landed = [];
  const { model, speed } = app;

  // rule zero: a mock run always carries the banner
  $('test-banner').hidden = !model.isMock;
  measureBanner();

  setText($('mode-line'), modeLine(model));
  setText($('start-note'), underButtonLine(model, speed));
  $('start-note').hidden = false;
  $('start-error').hidden = true;
  // the lane's tag says "on the web" only when every one of its recorded answers made a search
  const woBare = model.lanes.without.items.some((i) => i.reached && i.ok && madeNoSearch(i.half));
  setText(document.querySelector('.lane-without .lane-tag'), woBare ? 'Researches every question from scratch, every time.' : 'Researches every question on the web, every time.');
  const n = model.questions.length;
  setText($('hero-count'), NUMBER_WORDS[n] || String(n));

  const cap = $('cap');
  const step = model.maxCap >= 1 ? 0.01 : Math.max(0.0005, model.maxCap / 200);
  cap.min = String(step);
  cap.max = String(model.maxCap);
  cap.step = String(step);
  cap.disabled = false;
  app.fast = false;
  app.headBefore = null; // redrawn on the new race's first change
  drawRaceHead();

  app.race = createRace({
    model, speed, announce, onChange: onRaceChange, onShowOnMap: showOnMap,
    onLand: (agent, item) => { if (agent === 'with') app.landed.push(item.n); },
  });
  applyCap(model.maxCap);
  onRaceChange({ phase: app.race.phase, capUsd: app.race.capUsd, states: app.race.states() });

  app.tryCap = suggestCap(model);
  drawCapTry(model.maxCap);

  drawResults();
  setupProjection();
  drawProvenance();
  drawAgain();
  if (app.ask) app.ask.setModel(model);
}

// The lower cap worth trying, said before anyone drags the slider. Once a
// cap is applied the same button puts it back.
function drawCapTry(capUsd) {
  const { model, tryCap } = app;
  const capped = capUsd < model.maxCap - 1e-9;
  $('cap-try').hidden = !tryCap && !capped;
  const btn = $('cap-try-btn');
  if (capped) {
    setText(btn, 'Put the cap back to ' + usd2(model.maxCap));
    setText($('cap-try-text'), '');
    btn.dataset.cap = String(model.maxCap);
  } else if (tryCap) {
    setText(btn, tryCap.label);
    setText($('cap-try-text'), tryCap.text);
    btn.dataset.cap = String(tryCap.capUsd);
  }
}

function applyCap(value) {
  const cap = $('cap');
  const v = Math.max(Number(cap.min), Math.min(Number(cap.max), Number(value) || 0));
  cap.value = String(v);
  setText($('cap-out'), usd2(v));
  cap.setAttribute('aria-valuetext', usd2(v) + ' for each agent');
  if (app.race) app.race.setCap(v);
}

// ---- the race and everything that follows it ---------------------------------------

function goToRace() {
  scrollToEl($('stage'));
}

// Starting the race scrolls the stage up, which puts the meter (and, on other
// window sizes, Pause or Skip) where the pointer already is. A second click on
// the same spot, a slow double-click or a "did it start?" click, must not
// change the run. So for a short while after a pointer starts the race: the
// meter takes no input at all, and any click on the stage from a pointer that
// has not moved is dropped. The keyboard is never held back.
const GUARD_MS = 2500;
const GUARD_PX = 10;
const pointer = { x: 0, y: 0, t: -1e9 };
const guard = { until: 0, x: 0, y: 0, moved: true, timer: 0 };
const still = (e) => Math.abs(e.clientX - guard.x) <= GUARD_PX && Math.abs(e.clientY - guard.y) <= GUARD_PX;
function releaseDesk() {
  clearTimeout(guard.timer);
  $('desk').inert = false;
  $('desk').classList.remove('is-held');
}
function guardSecondClick() {
  if (performance.now() - pointer.t > 400) return; // started from the keyboard
  guard.until = performance.now() + GUARD_MS;
  guard.x = pointer.x;
  guard.y = pointer.y;
  guard.moved = false;
  const desk = $('desk');
  desk.inert = true;
  desk.classList.add('is-held'); // no hover or press until the pointer moves away
  clearTimeout(guard.timer);
  guard.timer = setTimeout(() => { desk.inert = false; if (guard.moved) desk.classList.remove('is-held'); }, GUARD_MS);
}
window.addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now();
  // a tap somewhere else (touch sends no move first) ends the hold
  if (!guard.moved && !still(e)) { guard.moved = true; guard.until = 0; releaseDesk(); }
}, true);
window.addEventListener('pointermove', (e) => {
  if (guard.moved || still(e)) return;
  guard.moved = true;
  guard.until = 0;
  releaseDesk();
}, true);
$('stage').addEventListener('click', (e) => {
  // detail is 0 for a click made with the keyboard
  if (e.detail > 0 && !guard.moved && performance.now() < guard.until && still(e)) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

function startRace() {
  app.wantStart = false;
  guardSecondClick();
  goToRace();
  if (!app.race) return;
  if (app.race.phase === 'before' || app.race.phase === 'done') app.race.start();
  else if (app.race.phase === 'paused') app.race.resume();
  // keyboard focus goes with the viewer: Space or Enter now pauses
  $('play').focus({ preventScroll: true });
}

// The line beside "The race": memory carried over (when it was), the replay
// speed, and the fast-forward while it is on.
function drawRaceHead() {
  const line = $('speed-line');
  const p = raceHeadParts(app.model, app.speed, app.fast);
  // nothing is replaying before the start
  const said = (x) => (app.headBefore ? x.replace(/^Replaying at/, 'Plays at') : x);
  clear(line);
  line.append(el('span', { text: said(p.lead) }));
  if (p.rate) line.append(' ', el('span', { class: 'speed-rate', text: said(p.rate) }));
}

function onRaceChange({ phase, capUsd, states, fast }) {
  const { model } = app;
  if (Boolean(fast) !== app.fast || (phase === 'before') !== app.headBefore) {
    app.fast = Boolean(fast);
    app.headBefore = phase === 'before';
    drawRaceHead();
  }
  const start = $('start');
  const play = $('play');
  const done = phase === 'done';
  setText(start, phase === 'before' ? 'Start the race' : done ? 'Replay the race' : 'Go to the race');
  setText(play, phase === 'before' ? 'Start the race' : phase === 'running' ? 'Pause' : phase === 'paused' ? 'Resume' : 'Replay');
  play.disabled = false;
  $('skip').disabled = done;
  $('skip').hidden = done;
  $('to-results').hidden = !done;
  $('results-skip').disabled = done;
  const again = $('results-start');
  again.disabled = false;
  again.hidden = phase === 'running';
  setText(again, phase === 'paused' ? 'Resume' : 'Start the race');

  $('results-locked').hidden = done;
  $('stats').hidden = !done;
  $('results-why').hidden = !done;
  $('results-compare').hidden = !done || !$('results-compare').textContent;
  $('team-locked').hidden = done;
  $('projection').hidden = !done;

  const stops = app.race ? app.race.stopSummary() : [];
  const capped = capUsd < model.maxCap - 1e-9;
  // The slider's rule is not the engine's, and the page says so beside it, in
  // few words (the full sentence is in the results and under "What is real here").
  setText($('cap-note'), capped
    ? 'On the recorded spend, ' + (stops.length ? stops.join(' and ').replace(/would have been stopped/g, 'stops') + '.' : 'neither agent reaches it.')
      + ' The real meter would stop them no later.'
    : 'Drag it down. It is applied to the recorded spend; nothing is run again. The real meter is stricter: it holds back the most a call could cost.');
  drawCapTry(capUsd);
  const capNote = $('results-cap-note');
  capNote.hidden = !(done && capped && stops.length);
  if (!capNote.hidden) setText(capNote, 'These are the totals of the whole recorded run. With your ' + usd2(capUsd) + ' cap, ' + stops.join(' and ') + '. ' + CAP_RULE);

  // both views of the sheet follow what With Habitat has filed so far
  const w = states && states.with;
  const wo = states && states.without;
  const withN = lastDone(model.lanes.with, w);
  syncStrip(withN, lastDone(model.lanes.without, wo), phase);
  syncMap(done && w && w.phase === 'done' ? null : withN);

  // when the race ends (played through or skipped), focus goes to the verdict
  if (done && app.lastPhase && app.lastPhase !== 'done') focusQuietly($('verdict'));
  app.lastPhase = phase;
}

function drawResults() {
  const r = resultsOf(app.model);
  const fill = (id, numParts, label, sub, saved) => {
    const li = $(id);
    const num = li.querySelector('.stat-num');
    clear(num);
    num.append(...numParts);
    setText(li.querySelector('.stat-label'), label);
    setText(li.querySelector('.stat-sub'), sub);
    li.classList.toggle('is-saved', Boolean(saved));
  };
  const pctParts = (x) => (typeof x === 'number' ? [pct1(x).replace('%', ''), el('span', { class: 'unit', text: '%' })] : ['no figure']);
  const ofParts = (n, of) => [String(n), el('span', { class: 'of', text: 'of ' + of })];
  fill('stat-cost', pctParts(r.cost.pct), r.cost.word ? r.cost.word + (r.cost.pct === 0 ? '' : ' with Habitat') : 'cost difference', r.cost.detail, r.cost.saved);
  fill('stat-time', pctParts(r.time.pct), r.time.word ? r.time.word + (r.time.pct === 0 ? '' : ' with Habitat') : 'time difference', r.time.detail, false);
  fill('stat-memory', ofParts(r.memory.n, r.memory.of), 'answers from memory', r.memory.detail, false);
  fill('stat-check', ofParts(r.check.n, r.check.of), 'memory answers that disagreed with fresh research', r.check.detail + ' ' + r.check.cross, false);
  // a disagreement is the one result a reader must be able to find: each links to its row
  const checkSub = $('stat-check').querySelector('.stat-sub');
  for (const n of r.check.steps) {
    checkSub.append(' ', el('button', { class: 'btn btn-small stat-open', type: 'button', text: 'Open question ' + n, on: { click: () => app.race && app.race.openDetail(n, true) } }));
  }
  setText($('results-compare'), r.compareNote || '');
  setText($('results-scope'), r.comparison.all ? 'Totals for the whole run.' : 'One agent did not answer every question, so cost and time compare only the questions both answered.');
  const why = $('results-why');
  clear(why);
  why.append(el('strong', { text: 'Why this is not a cache. ' }), r.whyNotCache);
}

// ---- projection ------------------------------------------------------------------------

let projectionWired = false;
function setupProjection() {
  const basis = projectionBasis(app.model);
  app.basis = basis;
  // the sliders start on this run's own numbers, kept exact until one is touched
  app.proj = { share: basis.measuredShare, cost: basis.without.n ? basis.without.usd : null };
  $('proj-s').value = String(basis.measuredShare === null ? 0 : Math.round(basis.measuredShare * 100));
  // one slider position for each round figure, so an arrow key always changes the number
  $('proj-q').max = String(Q_SCALE.steps);
  $('proj-c').max = String(C_SCALE.steps);
  $('proj-q').value = String(Q_SCALE.posOf(100000));
  $('proj-c').value = String(C_SCALE.posOf(app.proj.cost || 0.01));
  const total = basis.memory.n + basis.researched.n;
  setText($('proj-share-note'), 'The overlap starts at this run’s own share: ' + basis.memory.n + ' of its ' + total + ' questions were answered from memory, fully or in part. This question set was written to overlap, so that is a place to start, not your number. The cost starts at what one question cost Without Habitat in this run.');
  const ratio = basis.researchRatio.toFixed(2);
  const money = (x) => (!x.n ? 'no figure' : x.usd > 0 ? usdSaid(x.usd) : usd4(x.usd));
  const time = (x) => (x.n ? secs(x.ms) : 'no figure');
  const same = basis.same;
  const halves = app.model.lanes.with.items.filter((i) => i.reached && i.ok && i.outcomeKey === 'half_on_file').length;
  const counting = halves > 0 && basis.memory.n > halves ? ', counting the ' + (halves === 1 ? 'one' : halves) + ' it had only half on file' : '';
  setText($('proj-formula-text'),
    'Without Habitat: questions × your cost for one researched question. '
    + 'With Habitat: questions × [ overlap × ' + money(basis.memory) + ' + (1 − overlap) × your cost × ' + ratio + ' ]. '
    + money(basis.memory) + ' is this run’s average answer from memory (' + basis.memory.n + ' of them' + counting + '). '
    + ratio + ' is the average cost of a question Habitat researched (' + money(basis.researched) + ', ' + basis.researched.n + ' of them) over the other agent’s average for all ' + basis.without.n + ' (' + money(basis.without) + '). '
    + (same.usdRatio !== null
      ? 'Those are not the same questions. On the ' + same.n + ' Habitat researched, it paid ' + usd4(same.withUsd) + ' in all and the other agent paid ' + usd4(same.withoutUsd) + ', which is ' + same.usdRatio.toFixed(2) + ' like for like. The projection uses ' + ratio + ' so that, left on this run’s own numbers, it is this run scaled up. '
      : '')
    + 'Agent-hours use the same weights on this run’s average times: ' + time(basis.without) + ' without Habitat, ' + time(basis.memory) + ' from memory, ' + time(basis.researched) + ' researched by Habitat'
    + (same.msRatio !== null ? ' (on those ' + same.n + ' questions: ' + secs(same.withMs) + ' against ' + secs(same.withoutMs) + ')' : '') + '.');
  if (!projectionWired) {
    projectionWired = true;
    $('proj-q').addEventListener('input', drawProjection);
    $('proj-s').addEventListener('input', () => { app.proj.share = null; drawProjection(); });
    $('proj-c').addEventListener('input', () => { app.proj.cost = null; drawProjection(); });
    $('projection').addEventListener('submit', (e) => e.preventDefault());
  }
  drawProjection();
}

function drawProjection() {
  const q = Q_SCALE.valueAt(Number($('proj-q').value));
  const s = app.proj.share !== null ? app.proj.share : Number($('proj-s').value) / 100;
  const c = app.proj.cost !== null ? app.proj.cost : C_SCALE.valueAt(Number($('proj-c').value));
  const cText = c < 0.1 ? usd4(c) : usd2(c);
  setText($('proj-q-out'), whole(q));
  setText($('proj-s-out'), Math.round(s * 100) + '%');
  setText($('proj-c-out'), cText);
  $('proj-q').setAttribute('aria-valuetext', whole(q) + ' questions a month');
  $('proj-s').setAttribute('aria-valuetext', Math.round(s * 100) + ' percent');
  $('proj-c').setAttribute('aria-valuetext', cText + ' for one researched question');
  const p = project(app.basis, q, s, c);
  $('proj-out').hidden = !p.ok;
  $('proj-problem').hidden = p.ok;
  if (!p.ok) { setText($('proj-problem'), p.why); return; }
  const max = Math.max(p.woUsd, p.wUsd, 1e-9);
  const money = (id, usd) => {
    const node = $(id);
    clear(node);
    node.append(usdRound(usd), el('span', { class: 'unit', text: 'a month' }));
  };
  money('proj-usd-without', p.woUsd);
  money('proj-usd-with', p.wUsd);
  const agentHours = (ms) => hours(ms).replace(' hours', '') + ' agent-hours';
  setText($('proj-hours-without'), agentHours(p.woMs));
  setText($('proj-hours-with'), agentHours(p.wMs));
  $('proj-bar-without').style.setProperty('width', ((p.woUsd / max) * 100).toFixed(2) + '%');
  $('proj-bar-with').style.setProperty('width', ((p.wUsd / max) * 100).toFixed(2) + '%');

  const diff = $('proj-diff');
  clear(diff);
  const timeWords = Math.abs(p.diffMs) < 1 ? 'the same agent time' : hours(Math.abs(p.diffMs)).replace(' hours', '') + (p.diffMs > 0 ? ' fewer' : ' more') + ' agent-hours';
  if (p.diffUsd > 0.005) {
    diff.append('Projected difference: ', el('span', { class: 'saved', text: usdRound(p.diffUsd) }), ' less a month, and ' + timeWords + '.');
  } else if (p.diffUsd < -0.005) {
    diff.append('On these numbers Habitat would cost ' + usdRound(-p.diffUsd) + ' more a month, with ' + timeWords + '.');
  } else {
    diff.append('On these numbers the monthly cost is the same, with ' + timeWords + '.');
  }
}

// ---- what is real here -----------------------------------------------------------------

function drawProvenance() {
  const list = $('real-list');
  clear(list);
  const { lines, priceSource } = provenanceLines(app.model, app.speed, titleOf);
  for (const line of lines) list.append(el('li', { text: line }));
  if (priceSource) {
    list.append(el('li', {}, 'The list prices come from ', el('a', { href: priceSource, rel: 'noopener noreferrer', target: '_blank' },
      priceSource.replace(/^https:\/\//, ''), el('span', { class: 'sr-only', text: ' (opens in a new tab)' })), '.'));
  }
}

// ---- run it again ----------------------------------------------------------------------

const nextEntry = () => nextEntryOf(app.index, app.entry);

function drawAgain() {
  const next = nextEntry();
  const btn = $('again');
  btn.disabled = false;
  $('again-error').hidden = true;
  setText(btn, next ? 'Play the next run' : 'Run it again');
  setText($('again-h'), next ? 'The next run' : 'Run it again');
  if (!next) {
    setText($('again-text'), 'There is one run of this kind on this page. This plays it again from the start.');
    return;
  }
  const run = app.runCache.get(next.file);
  setText($('again-text'), againWords(app.model.run, run ? { ...run, title: run.title || next.title } : { title: next.title }, titleOf));
}

// Every listed run of the same kind as the one on screen (a test run is never
// listed beside a real one), handed to the question box so a copy of the page
// with no server can offer their recorded questions.
async function loadListedRuns() {
  const runs = (app.index && Array.isArray(app.index.runs) ? app.index.runs : []).filter((r) => r && r.file);
  const kind = app.entry && app.entry.kind;
  const out = [];
  for (const entry of runs) {
    if ((entry.kind || kind) !== kind && entry.id !== (app.entry && app.entry.id)) continue;
    try {
      const run = await loadRun(entry);
      if (problems(run).length || run.provenance.kind !== kind) continue;
      out.push({ title: run.title || entry.title || 'A recorded run', model: prepare(run) });
    } catch { /* a run that does not load is simply not offered */ }
  }
  if (app.ask) app.ask.setRuns(out);
}

async function prefetchNext() {
  const next = nextEntry();
  if (!next) return;
  try { await loadRun(next); drawAgain(); } catch { /* said when the button is used */ }
}

async function runAgain() {
  const next = nextEntry();
  const btn = $('again');
  $('again-error').hidden = true;
  if (!next) { startOver(); return; }
  btn.disabled = true;
  try {
    const run = await loadRun(next);
    showRun(next, run);
    prefetchNext();
    startOver();
  } catch (err) {
    btn.disabled = false;
    setText($('again-error'), err && err.userMessage ? err.userMessage : 'The next run did not load. Check your connection and try again.');
    $('again-error').hidden = false;
  }
}

function skipToEnd() {
  if (!app.race) return;
  app.race.skip();
  flushStrip();
}

function startOver() {
  guardSecondClick();
  goToRace();
  app.race.start();
  $('play').focus({ preventScroll: true });
}

// ---- the survey sheet: a strip in the race, and the full map further down -----------------
// One module, imported right after first paint so the headline and the button
// never wait for it. If it does not load, the race and the ledger carry on
// without the strip and the full map falls back to its text version.

let mapMod = null;
const lastDone = (lane, s) => (s && s.doneCount > 0 ? lane.items[s.doneCount - 1].n : 0);

function loadMapModule() {
  if (app.mapModule) return app.mapModule;
  app.mapModule = import('./map.js').then((mod) => {
    if (typeof mod.mount !== 'function') throw new Error('no mount');
    mapMod = mod;
    const st = app.race ? app.race.states() : null;
    if (app.model && st && st.with) {
      syncStrip(lastDone(app.model.lanes.with, st.with), lastDone(app.model.lanes.without, st.without), app.race.phase);
      syncMap();
    }
    return mod;
  });
  app.mapModule.catch(() => { stripFailed(); mapFailed(); });
  return app.mapModule;
}

// The ledger lands every step at its recorded moment. The strip walks every
// With Habitat step's trail in order and keeps each one up long enough to be
// read (js/strip.js), so it may run a little behind the ledger. A pause, a
// skip, a replay, a cap or a new run puts it on the ledger's own place at once.
function syncStrip(withN, withoutN, phase) {
  const s = app.strip;
  const landed = app.landed;
  app.landed = [];
  if (s.failed || !app.model || !mapMod) return;
  const host = $('map-strip');
  try {
    if (!s.ctl) {
      const wait = $('strip-wait');
      if (wait) wait.remove();
      s.ctl = mapMod.mount(host, app.model.run, { compact: true, reducedMotion: reducedMotion() });
      s.run = app.model.run;
      s.queue = createStripQueue({
        kindOf: (n) => stripKindOf(app.model.lanes.with.items.find((i) => i.n === n)),
        walk: (n) => s.ctl.replayStep(n),
        snap: (n) => s.ctl.showStep(n),
        tally: (withDone, withoutDone) => s.ctl.setRaceProgress({ withDone, withoutDone }),
        // for stills and checks: the question on the strip, and how many are waiting behind it
        onShow: (n, waiting) => { host.dataset.step = String(n); host.dataset.waiting = String(waiting); },
        onError: stripFailed,
      });
      $('survey').classList.add('is-mounted');
    } else if (s.run !== app.model.run) {
      s.queue.reset();
      s.ctl.setRun(app.model.run);
      s.run = app.model.run;
    }
    s.queue.sync({
      withDone: withN, withoutDone: withoutN, landed,
      mode: phase === 'running' ? 'run' : phase === 'done' ? 'drain' : 'stop',
    });
  } catch {
    stripFailed();
  }
}

// Skip to the end: nothing is left waiting, the strip shows the end at once.
function flushStrip() {
  const s = app.strip;
  if (s.failed || !s.queue) return;
  try { s.queue.flush(); } catch { stripFailed(); }
}

function stripFailed() {
  const s = app.strip;
  if (s.ctl) { try { s.ctl.destroy(); } catch { /* already gone */ } }
  s.ctl = null;
  s.queue = null;
  s.failed = true;
  $('survey').classList.add('is-failed');
}

function drawFactList(step) {
  const host = $('factlist');
  clear(host);
  const groups = factsByContext(app.model, step);
  const any = groups.some((g) => g.facts.length);
  if (!any) {
    host.append(el('p', { class: 'factlist-empty', text: 'Nothing on file yet.' }));
    return;
  }
  for (const g of groups) {
    const ul = el('ul');
    for (const f of g.facts) {
      const s = f.source || {};
      const from = factSourceWords(s) + (typeof f.filedAtStep === 'number' ? (f.filedAtStep > 0 ? ', filed at question ' + f.filedAtStep : ', on file before this run') : '');
      ul.append(el('li', {}, el('span', {}, el('span', { text: f.claim || '' }), el('span', { class: 'fact-src', text: from }))));
    }
    host.append(el('div', { class: 'factgroup' }, el('h3', { text: g.context.label }),
      g.facts.length ? ul : el('p', { class: 'none', text: 'Nothing on file yet.' })));
  }
}

// The full sheet stays empty until With Habitat has filed or used something,
// so the map never shows the end of a race that has not been run yet.
function drawMapWait() {
  const host = $('map-host');
  let wait = $('map-wait');
  if (!wait) { wait = el('p', { class: 'map-wait', id: 'map-wait' }); host.append(wait); }
  const carried = app.model ? app.model.run.facts.filter((f) => f.filedAtStep === 0).length : 0;
  setText(wait, carried > 0
    ? carried + ' ' + plural(carried, 'fact is', 'facts are') + ' on file from the earlier run. The sheet opens when the race starts.'
    : 'Nothing on file yet. The sheet fills in as With Habitat files what it learns.');
}

function unmountMap() {
  if (app.map.ctl) { try { app.map.ctl.destroy(); } catch { /* already gone */ } }
  app.map.ctl = null;
  $('map-host').classList.remove('is-mounted');
  drawMapWait();
}

function syncMap(step) {
  if (step === undefined) step = app.map.step;
  app.map.step = step;
  if (!app.model) return;
  if (app.map.failed) { drawFactList(step); return; }
  if (step === 0) { unmountMap(); return; }
  if (!app.map.near) return; // mounted only when its section comes near
  if (!mapMod) { loadMapModule().catch(() => {}); return; }
  const host = $('map-host');
  try {
    if (!app.map.ctl) {
      const wait = $('map-wait');
      if (wait) wait.remove();
      app.map.ctl = mapMod.mount(host, app.model.run, { reducedMotion: reducedMotion(), onSelectFact });
      app.map.run = app.model.run;
      host.classList.add('is-mounted');
      app.map.shown = undefined;
    } else if (app.map.run !== app.model.run) {
      app.map.ctl.setRun(app.model.run);
      app.map.run = app.model.run;
      app.map.shown = undefined;
    }
    if (app.map.shown !== step) {
      app.map.shown = step;
      app.map.ctl.showStep(step);
    }
  } catch {
    mapFailed();
  }
}

function mapFailed() {
  if (app.map.ctl) { try { app.map.ctl.destroy(); } catch { /* already gone */ } }
  app.map.ctl = null;
  app.map.failed = true;
  $('map-host').classList.add('is-failed');
  $('factlist').hidden = false;
  setText($('map-status'), 'The map did not load, so the same facts are listed here instead.');
  if (app.model) drawFactList(app.map.step);
}

function watchMap() {
  const section = $('inside');
  const near = () => { app.map.near = true; syncMap(); };
  if (!('IntersectionObserver' in window)) { near(); return; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); near(); }
  }, { rootMargin: '700px 0px' });
  io.observe(section);
}

// The map shows the picked fact in its own panel; nothing else on the page moves.
function onSelectFact() {}

async function showOnMap(n) {
  const section = $('inside');
  scrollToEl(section);
  section.focus({ preventScroll: true });
  app.map.near = true;
  try { await loadMapModule(); } catch { return; }
  syncMap();
  if (app.map.ctl) {
    try {
      app.map.shown = n;
      await app.map.ctl.replayStep(n);
    } catch { /* the map stays as it is */ }
  }
}

// ---- wiring ------------------------------------------------------------------------------

function measureBanner() {
  const banner = $('test-banner');
  const h = banner.hidden ? 0 : Math.ceil(banner.getBoundingClientRect().height);
  document.documentElement.style.setProperty('--banner-b', h + 'px');
}

$('start').addEventListener('click', () => {
  if (!app.race) { app.wantStart = true; goToRace(); return; }
  startRace();
});
$('start-retry').addEventListener('click', boot);
$('play').addEventListener('click', () => {
  if (!app.race) return;
  const phase = app.race.phase;
  if (phase === 'running') app.race.pause();
  else if (phase === 'paused') app.race.resume();
  else { guardSecondClick(); app.race.start(); } // the same button now says Pause: a double-click must not pause
});
$('skip').addEventListener('click', skipToEnd);
$('results-skip').addEventListener('click', skipToEnd);
$('results-start').addEventListener('click', startRace);
$('to-results').addEventListener('click', () => {
  const results = $('results');
  scrollToEl(results);
  results.focus({ preventScroll: true });
});
$('cap').addEventListener('input', (e) => applyCap(Number(e.target.value)));
$('cap-try-btn').addEventListener('click', (e) => {
  const v = Number(e.currentTarget.dataset.cap);
  if (v > 0) applyCap(v);
});
$('again').addEventListener('click', runAgain);
window.addEventListener('resize', measureBanner);

// Tab order follows the eye. In the one-column layout the meter is drawn
// under the ledger, so it sits there in the markup too; in the wide layout it
// is drawn beside the two agents, before the ledger.
const oneColumn = window.matchMedia('(max-width: 999px)');
function placeMeter() {
  const desk = $('desk');
  const before = oneColumn.matches ? $('notes') : $('board');
  if (desk.nextElementSibling !== before) before.before(desk);
}
oneColumn.addEventListener('change', placeMeter);
placeMeter();

app.ask = createAsk({
  announce,
  // "Live demo" only when the server says a typed question can be researched right now
  onStatus: (status) => setText($('tag'), status && status.liveAsk === true ? 'Live demo' : 'Demo'),
});
watchMap();
boot();

// The sheet's module is fetched once the first paint is out of the way.
requestAnimationFrame(() => setTimeout(loadMapModule, 0));
