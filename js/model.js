// Pure functions over a run file (see demo/CONTRACT.md). No DOM in here, so
// demo/dev/page-model.test.js can check every number and sentence the page shows.
import { usd4, usd2, secs, secsSaid, usdSaid, pct1, dateLong, speedText, plural, listWords } from './format.js';

export const AGENTS = ['without', 'with'];
export const AGENT_NAME = { without: 'Without Habitat', with: 'With Habitat' };

// The spec's four outcome words. A fresh-only step went out for it too; it
// says in a few more words that memory was skipped on purpose. "unchecked"
// only ever comes from the question box, when no model could check a match.
export const OUTCOME = {
  on_file: { words: 'On file', memory: true },
  half_on_file: { words: 'Half on file', memory: true },
  went_out: { words: 'Went out for it', memory: false },
  not_reused: { words: 'Not reused', memory: false },
  fresh_only: { words: 'Went out for it', memory: false },
  unchecked: { words: 'Closest facts on file', memory: false },
};
const UNKNOWN_OUTCOME = { words: 'Answered', memory: false };
export const outcomeOf = (key) => OUTCOME[key] || UNKNOWN_OUTCOME;

// "Why this is not a cache" is said with the run's own counts: see cacheWords below.

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const num = (x) => (isNum(x) ? x : 0);
const EPS = 1e-9;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const pctLess = (a, b) => (b > 0 ? Math.round((1 - a / b) * 1000) / 10 : null);

// Tier "exact" is core's exact-repeat match, which also fires for the same question in other words.
// Only exactWording says which: true is word for word, false the same question reworded; without
// it a step is only said to be on file.
export function exactKindOf(half) {
  if (!half || half.tier !== 'exact') return '';
  return half.exactWording === true ? 'exact repeat' : half.exactWording === false ? 'same question, reworded' : '';
}
// Word-for-word repeats among memory answers: when the steps carry exactWording only those marked
// true count (the engine's exactRepeats counts every tier "exact"); otherwise null.
function wordForWord(full) {
  const ex = full.filter((i) => i.half.tier === 'exact');
  return ex.some((i) => typeof i.half.exactWording === 'boolean') ? ex.filter((i) => i.half.exactWording === true).length : null;
}
const reworded = (full) => full.filter((i) => i.half.tier === 'exact' && i.half.exactWording === false).length;

// A research call that made no web search was answered by the model from what it already knew:
// still paid (its cost and time stay), but not a trip to the web. Only searches above 0 are a trip;
// a half without the count (hand-made data, never a run file) keeps its outcome's meaning.
export const NO_SEARCH = 'answered by the model without a search';
export const madeNoSearch = (half) => !!half && isNum(half.searches) && half.searches <= 0;
export function answeredWithoutSearch(item) {
  if (!item || !item.ok || !madeNoSearch(item.half)) return false;
  if (item.outcomeKey === 'half_on_file') return !!(item.half.gap && item.half.gap.how === 'web');
  return item.outcomeKey === 'went_out' || item.outcomeKey === 'not_reused' || item.outcomeKey === 'fresh_only';
}

// Returns a list of plain-English problems; empty when the file is usable.
export function problems(run) {
  const out = [];
  if (!run || typeof run !== 'object') return ['The run file is empty.'];
  if (run.schema !== 1) out.push('The run file has a version this page does not know.');
  for (const key of ['questions', 'steps', 'contexts', 'facts']) {
    if (!Array.isArray(run[key])) out.push('The run file has no list of ' + key + '.');
  }
  if (!run.provenance || !['live-api', 'mock', 'rehearsal'].includes(run.provenance.kind)) {
    out.push('The run file does not say whether it is recorded or test data.');
  }
  if (!run.totals || !run.totals.without || !run.totals.with) out.push('The run file has no totals.');
  if (!run.caps) out.push('The run file has no spending caps.');
  if (Array.isArray(run.questions) && run.questions.length === 0) out.push('The run file has no questions.');
  return out;
}

function buildLane(run, agent, questions, stepByN) {
  const items = [];
  let clock = 0;
  let cum = 0;
  let stopped = false; // a recorded cap stop, or halves missing from there on
  for (const q of questions) {
    const half = (stepByN.get(q.n) || {})[agent] || null;
    if (stopped || !half || half.status === 'capped') {
      stopped = true;
      items.push({ n: q.n, reached: false, half });
      continue;
    }
    // Each question starts where the last one ended, so the clock ends on the
    // file's own total. (startMs can include time between steps, such as the
    // agreement checks, that is counted for neither agent.)
    const start = clock;
    const end = start + num(half.ms);
    const ok = half.status === 'ok';
    const outcomeKey = agent === 'with' ? half.outcome : 'went_out';
    cum += num(half.costUsd);
    clock = end;
    items.push({
      n: q.n, reached: true, half, ok, start, end,
      ms: num(half.ms), costUsd: num(half.costUsd), cumUsd: cum,
      outcomeKey, fromMemory: ok && outcomeOf(outcomeKey).memory,
    });
  }
  const reachedCount = items.filter((i) => i.reached).length;
  const capKey = agent + 'Usd';
  return {
    agent, items, reachedCount,
    endMs: clock,
    capUsd: isNum(run.caps && run.caps[capKey]) ? run.caps[capKey] : null,
    recordedStop: reachedCount < items.length,
  };
}

// earlier: the run whose memory this one carried over, when the page has it loaded (only its
// questions are read, to count word-for-word repeats across the two days).
export function prepare(run, earlier) {
  const questions = [...run.questions].sort((a, b) => a.n - b.n);
  const stepByN = new Map(run.steps.map((s) => [s.n, s]));
  const contextById = new Map(run.contexts.map((c) => [c.id, c]));
  const factById = new Map(run.facts.map((f) => [f.id, f]));
  const lanes = {
    without: buildLane(run, 'without', questions, stepByN),
    with: buildLane(run, 'with', questions, stepByN),
  };
  const maxCap = Math.max(num(lanes.without.capUsd), num(lanes.with.capUsd));
  const labelOf = (id) => (contextById.get(id) ? contextById.get(id).label : 'another company');
  const qByN = new Map(questions.map((q) => [q.n, q]));
  return {
    run, questions, stepByN, contextById, factById, lanes, maxCap, labelOf,
    isMock: run.provenance.kind !== 'live-api',
    askedLabel: (n) => labelOf((qByN.get(n) || {}).contextId),
    earlierQuestions: earlier && Array.isArray(earlier.questions) ? earlier.questions.map((q) => q.text) : null,
  };
}

// How many of a lane's questions run under a cap applied to the recorded spend.
// A step runs if the money spent up to and including it stays within the cap.
// This is NOT the engine's rule (demo/engine.js guardedClient): the real meter
// sets aside the most a call could cost before making it and stops the agent
// when that is more than what is left, so it stops no later than this and
// usually sooner. The run file does not carry those worst-case figures, so the
// page says how the two differ (CAP_RULE) instead of imitating the guard.
export const CAP_RULE = 'An agent stops here at the first question whose recorded cost passes the cap. The real meter is stricter: before each call it sets aside the most that call could cost, and stops the agent if that is more than what is left.';
export function allowedCount(lane, capUsd) {
  let allowed = lane.reachedCount;
  const applies = isNum(capUsd) && (lane.capUsd === null || capUsd < lane.capUsd - EPS);
  if (applies) {
    for (let i = 0; i < lane.reachedCount; i++) {
      if (lane.items[i].cumUsd > capUsd + EPS) { allowed = i; break; }
    }
  }
  return { allowed, byAppliedCap: applies && allowed < lane.reachedCount };
}

// Where one agent stands at a point on its own clock. simMs === null means
// the race has not started. Pure, so pause, skip and the cap slider can all
// just ask again.
export function stateAt(lane, simMs, capUsd) {
  const { allowed, byAppliedCap } = allowedCount(lane, capUsd);
  const total = lane.items.length;
  const base = {
    phase: 'waiting', currentN: null, doneCount: 0, spentUsd: 0, clockMs: 0,
    answered: 0, fromMemory: 0, total, allowed,
    stopAfterN: null, stopKind: null,
  };
  if (simMs === null) return base;
  let done = 0;
  while (done < allowed && simMs >= lane.items[done].end) done++;
  const endMs = allowed > 0 ? lane.items[allowed - 1].end : 0;
  const finished = done >= allowed;
  const doneItems = lane.items.slice(0, done);
  const state = {
    ...base,
    doneCount: done,
    spentUsd: done > 0 ? doneItems[done - 1].cumUsd : 0,
    clockMs: Math.max(0, Math.min(simMs, endMs)),
    answered: doneItems.filter((i) => i.ok).length,
    fromMemory: doneItems.filter((i) => i.fromMemory).length,
  };
  if (!finished) {
    state.phase = 'working';
    state.currentN = lane.items[done].n;
    state.currentElapsedMs = Math.max(0, simMs - lane.items[done].start);
    return state;
  }
  if (allowed < total) {
    state.phase = 'capped';
    state.stopAfterN = allowed > 0 ? lane.items[allowed - 1].n : 0;
    state.stopKind = byAppliedCap ? 'applied' : 'recorded';
  } else {
    state.phase = 'done';
  }
  return state;
}

// Replay speed: the whole race should take about targetMs of the viewer's time.
export function speedFor(model, targetMs = 75000) {
  const longest = Math.max(model.lanes.without.endMs, model.lanes.with.endMs, 1);
  let factor = longest / targetMs;
  if (factor >= 10) factor = Math.round(factor);
  else if (factor >= 1) factor = Math.max(1, Math.round(factor * 2) / 2);
  else if (factor > 0.8) factor = 1;
  // Once With Habitat has finished, what is left of Without Habitat's replay
  // runs FAST_FORWARD times faster, so the time to watch is shorter than longest / factor.
  const playMs = playAtSim(model, { factor }, longest, null);
  return { factor, playMs, longestMs: longest };
}

// The end of the race is only the slower agent landing rows. Once With
// Habitat is over (done, or stopped by a cap) and Without Habitat is not, the
// replay runs this many times faster. The clocks keep showing recorded seconds.
export const FAST_FORWARD = 4;
const laneEndMs = (lane, capUsd) => {
  const { allowed } = allowedCount(lane, capUsd);
  return allowed > 0 ? lane.items[allowed - 1].end : 0;
};
export function fastForwardFrom(model, capUsd) {
  const w = laneEndMs(model.lanes.with, capUsd);
  const wo = laneEndMs(model.lanes.without, capUsd);
  return wo > w ? w : null; // null: With Habitat is not the first to finish
}
export function boostAt(model, simMs, capUsd) {
  const from = fastForwardFrom(model, capUsd);
  return from !== null && simMs >= from && simMs < laneEndMs(model.lanes.without, capUsd) ? FAST_FORWARD : 1;
}
// The place on the recorded clock after playMs of the viewer's time, and back.
export function simAtPlay(model, speed, playMs, capUsd) {
  const plain = playMs * speed.factor;
  const from = fastForwardFrom(model, capUsd);
  if (from === null || plain <= from) return plain;
  const end = laneEndMs(model.lanes.without, capUsd);
  const fast = from + (plain - from) * FAST_FORWARD;
  return fast <= end ? fast : end + (fast - end) / FAST_FORWARD;
}
export function playAtSim(model, speed, simMs, capUsd) {
  const from = fastForwardFrom(model, capUsd);
  if (from === null || simMs <= from) return simMs / speed.factor;
  const end = laneEndMs(model.lanes.without, capUsd);
  const fast = Math.min(simMs, end) - from;
  return (from + fast / FAST_FORWARD + Math.max(0, simMs - end)) / speed.factor;
}

// The line in the race's own head: which run this is when memory was carried
// over, the replay speed, and the fast-forward while it is on.
// lead: said first and never cut short; rate: the speed, which gives way where the head is narrow.
export function raceHeadParts(model, speed, fast) {
  if (fast) return { lead: 'Fast-forwarding at ' + speedText(speed.factor * FAST_FORWARD) + '.', rate: '' };
  const rate = speedSentence(speed).replace(' The clocks show the real seconds.', '');
  const carried = /^carried over/.test(String(model.run.provenance.memoryAtStart || ''));
  return carried ? { lead: 'Memory carried over.', rate } : { lead: rate, rate: '' };
}
export function raceHeadLine(model, speed, fast) {
  const p = raceHeadParts(model, speed, fast);
  return p.rate ? p.lead + ' ' + p.rate : p.lead;
}

export function speedSentence(speed) {
  if (speed.factor === 1) return 'Replaying at the recorded speed. The clocks show the real seconds.';
  if (speed.factor > 1) return 'Replaying at ' + speedText(speed.factor) + '. The clocks show the real seconds.';
  const slow = Math.round(1 / speed.factor);
  return 'Replaying ' + slow + ' times slower than it ran, so it can be followed. The clocks show the real seconds.';
}

// About how long the replay takes, in words.
export function durationWords(speed) {
  const s = speed.playMs / 1000;
  if (s < 50) return 'about ' + Math.max(5, Math.round(s / 5) * 5) + ' seconds';
  if (s < 100) return 'about ' + Math.round(s / 5) * 5 + ' seconds';
  return 'about ' + Math.round(s / 60) + ' ' + plural(Math.round(s / 60), 'minute', 'minutes');
}

// The race is always a replay of a recorded run, so this never says "live".
export function modeLine(model) {
  const p = model.run.provenance;
  if (model.isMock) return 'Replaying a test run made on ' + dateLong(p.recordedAt);
  return 'Replaying a run recorded on ' + dateLong(p.recordedAt);
}

export function underButtonLine(model, speed) {
  const n = model.questions.length;
  const took = 'It takes ' + durationWords(speed) + '.';
  if (model.isMock) {
    return took + ' This run is test data: a scripted stand-in answered the ' + n + ' questions, and none of the numbers are real.';
  }
  return took + ' These are real recorded questions, answers and costs from ' + dateLong(model.run.provenance.recordedAt) + ', replayed.';
}

// ---- What an agent is doing right now ------------------------------------------
// The engine writes each step's phases in the past tense ("Looked in memory").
// While the step is still running the same phase is said in the present.

const PHASE_NOW = {
  'Looked in memory': 'Looking in memory',
  'Set aside facts from another company': 'Setting aside another company’s facts',
  'Checked the facts on file': 'Checking the facts on file',
  'Researched on the web': 'Searching the web',
  'Answered by the research model (no web search)': 'Answering with the research model (no web search)',
  'Filed what it learned': 'Filing what it learned',
  'Found the same question on file': 'Found the same question on file',
  'Answered from memory': 'Answering from memory',
  'Filled in only the missing piece': 'Filling in the missing piece',
  'Skipped memory: the question asks for the latest': 'Skipping memory: latest asked',
};

// { now: 'Searching the web', before: ['Looked in memory'] } for a step that
// has been running for elapsedMs. With no phases in the file it says "Working".
export function phaseAt(item, elapsedMs) {
  const phases = item && item.half && Array.isArray(item.half.phases) ? item.half.phases.filter((p) => p && typeof p.label === 'string') : [];
  if (!phases.length) return { now: 'Working', before: [] };
  let at = 0;
  let idx = phases.length - 1;
  for (let i = 0; i < phases.length; i++) {
    at += num(phases[i].ms);
    if (elapsedMs < at) { idx = i; break; }
  }
  const label = phases[idx].label;
  return { now: PHASE_NOW[label] || label, before: phases.slice(0, idx).map((p) => p.label) };
}

// ---- One landed row, in words ------------------------------------------------------

// The few extra words after an outcome, and the line under a refusal. Only
// what the step itself recorded.
export function rowWords(model, item) {
  const out = outcomeOf(item.outcomeKey);
  const half = item.half || {};
  let kind = '';
  let sub = '';
  const noSearch = answeredWithoutSearch(item);
  if (item.outcomeKey === 'on_file') {
    if (half.tier === 'exact') kind = exactKindOf(half);
    else if (half.tier === 'gate') kind = 'small-model check';
  } else if (item.outcomeKey === 'half_on_file') {
    const how = half.gap && half.gap.how;
    kind = noSearch ? 'rest ' + NO_SEARCH : how === 'web' ? 'rest from the web' : how === 'model' ? 'rest written by the small model' : 'rest filled in';
  } else if (item.outcomeKey === 'fresh_only') {
    kind = 'memory skipped' + (noSearch ? '; ' + NO_SEARCH : '');
  } else if (noSearch) kind = NO_SEARCH;
  if (item.outcomeKey === 'not_reused') {
    sub = refusedWords(model, half.refused).matched + ' Not used for ' + model.askedLabel(item.n) + '.';
  }
  const check = (model.stepByN.get(item.n) || {}).check;
  const disagreed = Boolean(item.fromMemory && check && check.agrees === false);
  return { words: out.words, kind, sub, disagreed, noSearch };
}

function refusedOwners(model, refused) {
  const labels = [...new Set((refused || []).map((r) => model.labelOf(r.contextId)))];
  return labels.length ? listWords(labels) : '';
}

// The same refusal said three ways, in the singular or the plural as the step recorded it.
function refusedWords(model, refused) {
  const owners = refusedOwners(model, refused);
  const many = (refused || []).length > 1;
  if (!owners) return { matched: 'A fact on file for another company matched.', kept: 'another company’s fact', many: false, owners: 'another company' };
  return many
    ? { matched: 'Facts on file for ' + owners + ' matched.', kept: 'facts about ' + owners, many, owners }
    : { matched: 'A ' + owners + ' fact matched.', kept: 'a ' + owners + ' fact', many, owners };
}

// ---- Why this is not a cache, in this run's own numbers ---------------------------
// Habitat keeps facts, not answers: the lead says so only with a memory answer
// built from facts that two or more different questions filed, then the half
// on file and the latest skipped, then the company check, then the counts. The
// exact-wording count is taken from the question texts (and the carried-over
// run's, when the page has it), never from what Habitat's own tier answered.
// A count the run does not carry is left out, never guessed.
const sameQuestion = (s) => String(s || '').toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
export function verbatimRepeats(model) {
  const seen = new Set((model.earlierQuestions || []).map(sameQuestion));
  const out = [];
  for (const q of model.questions) {
    const k = sameQuestion(q.text);
    const w = (model.stepByN.get(q.n) || {}).with || {};
    if (seen.has(k) || (w.tier === 'exact' && w.exactWording === true)) out.push(q.n);
    seen.add(k);
  }
  return out;
}
const questionsSaid = (ns) => plural(ns.length, 'question ', 'questions ') + listWords(ns.map(String));

export function cacheWords(model) {
  const t = model.run.totals;
  const total = model.questions.length;
  const items = model.lanes.with.items.filter((i) => i.reached && i.ok);
  const mem = items.filter((i) => i.fromMemory);
  const full = mem.filter((i) => i.outcomeKey === 'on_file');
  const tiered = full.every((i) => i.half.tier === 'exact' || i.half.tier === 'gate');
  const exact = wordForWord(full) ?? (isNum(t.with.exactRepeats) ? t.with.exactRepeats : tiered ? full.filter((i) => i.half.tier === 'exact').length : null);
  const gate = isNum(t.with.gateMatches) ? t.with.gateMatches : tiered ? full.filter((i) => i.half.tier === 'gate').length : null;
  const rew = reworded(full);
  const half = mem.filter((i) => i.outcomeKey === 'half_on_file').length;
  const setAside = items.filter((i) => Array.isArray(i.half.refused) && i.half.refused.length > 0);
  const verbatim = verbatimRepeats(model);
  const carried = /^carried over/.test(String(model.run.provenance.memoryAtStart || ''));

  // facts, not answers: a memory answer to a new question, from facts two or more questions filed
  const lead = [];
  for (const i of full) {
    if (verbatim.includes(i.n)) continue;
    const by = [...new Set((i.half.used || []).map((id) => (model.factById.get(id) || {}).filedAtStep)
      .filter((n) => isNum(n) && n > 0 && n < i.n))].sort((a, b) => a - b);
    if (by.length < 2) continue;
    lead.push('Habitat keeps facts, not answers. Question ' + i.n + (carried && !model.earlierQuestions ? ' had not been asked earlier in this run' : ' had never been asked')
      + ', and it was answered from facts filed by ' + questionsSaid(by) + '.');
    break;
  }
  const part = mem.find((i) => i.outcomeKey === 'half_on_file');
  if (part) {
    const how = part.half.gap && part.half.gap.how;
    lead.push('Question ' + part.n + ' was half on file: Habitat used what it had and '
      + (how === 'model' ? 'had the small model write only the missing piece' : how === 'web' && !answeredWithoutSearch(part) ? 'looked up only the missing piece on the web' : 'filled in only the missing piece')
      + '. A cache returns a whole stored answer or nothing.');
  }
  const latest = items.find((i) => i.outcomeKey === 'fresh_only');
  if (latest) lead.push('Question ' + latest.n + ' asked for the latest, so Habitat skipped memory on purpose and researched it fresh.');

  let wording = '';
  if (mem.length && exact !== null) {
    const more = [];
    if (exact) more.push(exact + ' word-for-word ' + plural(exact, 'repeat', 'repeats'));
    if (rew) more.push(rew + ' reworded ' + plural(rew, 'repeat', 'repeats') + ' of an earlier question, matched by the same key words');
    if (gate) more.push(gate + ' ' + plural(gate, 'question', 'questions') + ' worded differently from anything asked before, which a small model matched to facts on file');
    if (half) more.push(half + ' half on file');
    // the small-model item has a comma of its own, so three or more are kept apart by semicolons
    const listed = more.length > 2 ? more.slice(0, -1).join('; ') + '; and ' + more[more.length - 1] : more.join(' and ');
    wording = 'Habitat answered ' + mem.length + ' of the ' + total + ' from memory' + (mem.length > exact && more.length ? ': ' + listed + '.' : '.')
      + (verbatim.length === 0
        ? ' A cache keyed on exact wording could have answered none of them: no question here repeats an earlier one word for word.'
        : ' A cache keyed on exact wording could have answered only the word-for-word ' + plural(verbatim.length, 'repeat', 'repeats') + ', ' + questionsSaid(verbatim) + '.');
  }

  const refusal = items.find((i) => i.outcomeKey === 'not_reused' && Array.isArray(i.half.refused) && i.half.refused.length) || null;
  let similar = '';
  let call = '';
  if (refusal) {
    const rw = refusedWords(model, refusal.half.refused);
    const asked = model.askedLabel(refusal.n);
    const named = rw.owners !== 'another company';
    const fact = rw.many ? 'facts filed for ' + rw.owners : 'a fact filed for ' + rw.owners;
    const that = !named ? 'that fact' : rw.many ? 'those ' + rw.owners + ' facts' : 'that ' + rw.owners + ' fact';
    // the call beside the sheet has room for two lines here; the line before it says the fact was set aside
    call = 'A semantic cache or a vector search would have used ' + that + '.';
    similar = 'On question ' + refusal.n + ', about ' + asked + ', Habitat’s lookup found ' + fact + '. A semantic cache or a plain vector search matches on wording alone, so it would have used '
      + (rw.many ? 'those facts' : 'that fact') + '. Habitat checked which company ' + (rw.many ? 'they belong' : 'it belongs') + ' to, set ' + (rw.many ? 'them' : 'it') + ' aside and researched ' + asked + '.';
  }
  return { exact, gate, half, verbatim: verbatim.length, fromMemory: mem.length, total, setAside: setAside.length, refusalN: refusal ? refusal.n : null, lead: lead.join(' '), wording, similar, call };
}

// What the legend says an outcome means. Only "Half on file" depends on the
// run: the step's own gap.how says whether the rest came from the web.
export function legendFor(model) {
  const halves = model.lanes.with.items.filter((i) => i.reached && i.ok && i.outcomeKey === 'half_on_file');
  const hows = new Set(halves.map((i) => (i.half.gap && i.half.gap.how) || ''));
  const declared = model.run.provenance.gapFill;
  let half = 'Memory had part. Only the rest was filled in.';
  const only = (how) => (hows.size === 1 && hows.has(how)) || (hows.size === 0 && declared === how);
  if (only('web')) half = 'Memory had part. Only the rest was looked up on the web.';
  else if (only('model')) half = 'Memory had part. The small model wrote the rest from what it already knew, with no web search.';
  else if (hows.has('web') && hows.has('model')) half = 'Memory had part. The rest was looked up on the web or written by the small model; each row says which.';
  return [
    { outcome: 'on_file', words: 'On file', means: 'Answered from memory. No trip to the web.' },
    { outcome: 'half_on_file', words: 'Half on file', means: half, gap: only('model') ? 'model' : undefined },
    { outcome: 'went_out', words: 'Went out for it', means: model.lanes.with.items.some((i) => i.reached && i.outcomeKey === 'went_out' && answeredWithoutSearch(i))
      ? 'Nothing usable on file. A paid trip to the web, or a paid answer from the model without a search; each row says which.'
      : 'Nothing usable on file. A paid trip to the web.' },
    { outcome: 'not_reused', words: 'Not reused', means: 'A matching fact is on file, but for a different company. Set aside, then researched.' },
  ];
}

// ---- Notes: only what the data shows -------------------------------------------
// paras is the full note that is kept under the ledger; call is the short
// version shown beside the sheet at the moment it happens.

function firstWith(model, outcomeKey) {
  return model.lanes.with.items.find((i) => i.reached && i.ok && i.outcomeKey === outcomeKey) || null;
}

export function notesFor(model) {
  const notes = [];
  const cache = cacheWords(model);
  const wo = (n) => model.lanes.without.items.find((i) => i.n === n && i.reached && i.ok) || null;
  const cost = (x) => (x === 0 ? 'at no cost' : 'for ' + usdSaid(x));

  const hit = firstWith(model, 'on_file');
  if (hit) {
    const first = 'Question ' + hit.n + ' was answered from memory in ' + secsSaid(hit.ms) + ' ' + cost(hit.costUsd) + '.';
    const paras = [first];
    const call = [first];
    if (hit.half.tier === 'exact') {
      paras.push(hit.half.exactWording === true ? 'It repeats an earlier question word for word, so no model was called.'
        : hit.half.exactWording === false ? 'It is an earlier question again in other words (the same key words), so no model was called.'
          : 'It was on file from an earlier answer, so no model was called.');
    }
    else if (hit.half.tier === 'gate') paras.push('It is worded differently from anything asked before. A small model checked that the facts on file answer it.');
    const fact = (hit.half.used || []).map((id) => model.factById.get(id)).find(Boolean);
    const filedBy = fact && isNum(fact.filedAtStep) ? model.lanes.with.items.find((i) => i.n === fact.filedAtStep && i.reached) : null;
    if (filedBy && filedBy.n < hit.n) {
      paras.push('The fact it used was filed at question ' + filedBy.n + ', which took ' + secs(filedBy.ms) + ' and ' + usd4(filedBy.costUsd) + ' to research.');
    } else if (fact) {
      const carriedOver = 'The fact it used was already on file when this run started: memory was carried over from an earlier run.';
      paras.push(carriedOver);
      call.push(carriedOver);
    }
    const other = wo(hit.n);
    if (other) {
      const again = 'Without Habitat researched the same question again: ' + secs(other.ms) + ', ' + usd4(other.costUsd) + '.';
      paras.push(again);
      call.push(again);
    }
    notes.push({ kind: 'on_file', n: hit.n, title: 'First answer on file', paras, call, quote: null });
  }

  const half = firstWith(model, 'half_on_file');
  if (half) {
    const gap = half.half.gap;
    const paras = [];
    let how = 'Only the missing piece was filled in.';
    if (gap && gap.how === 'web') how = answeredWithoutSearch(half) ? 'Only the missing piece was filled in, ' + NO_SEARCH + '.' : 'Only the missing piece was looked up on the web.';
    else if (gap && gap.how === 'model') how = 'The small model wrote the missing piece from what it already knew, with no web search. That piece has no outside source.';
    if (gap) {
      paras.push('Question ' + half.n + '. Memory had: ' + gap.had);
      paras.push('The missing piece: ' + gap.missing);
      paras.push(how);
    } else {
      paras.push('Question ' + half.n + ': memory had part of the answer. ' + how);
    }
    const took = 'It took ' + secs(half.ms) + ' and ' + usd4(half.costUsd) + '.';
    paras.push(took);
    notes.push({
      kind: 'half_on_file', n: half.n, title: 'Half on file', paras, quote: null,
      call: ['Question ' + half.n + ': memory had part of the answer. ' + how, took],
      gap: gap && gap.how === 'model' ? 'model' : undefined,
    });
  }

  const refusal = firstWith(model, 'not_reused');
  if (refusal) {
    const refused = refusal.half.refused || [];
    const asked = model.askedLabel(refusal.n);
    const rw = refusedWords(model, refused);
    const paras = [];
    let quote = null;
    if (refused.length) {
      paras.push('Question ' + refusal.n + ' asked about ' + asked + '. ' + (rw.many
        ? 'Memory held ' + refused.length + ' matching facts, but they belong to ' + rw.owners + '. The first:'
        : 'Memory held a matching fact, but it belongs to ' + rw.owners + ':'));
      quote = refused[0].claim || null;
      paras.push((rw.many ? 'They were' : 'It was') + ' set aside, and ' + asked + ' was researched fresh.');
    } else {
      paras.push('Question ' + refusal.n + ' asked about ' + asked + '. A matching fact was on file for another company, so it was set aside and ' + asked + ' was researched fresh.');
    }
    notes.push({
      kind: 'not_reused', n: refusal.n, title: 'Not reused', paras, quote,
      call: [
        'Question ' + refusal.n + ' asked about ' + asked + '. ' + (rw.many
          ? 'Matching facts were on file, but they belong to ' + rw.owners + ', so they were set aside and '
          : 'A matching fact was on file, but it belongs to ' + rw.owners + ', so it was set aside and ') + asked + ' was researched fresh.',
        ...(cache.call ? [cache.call] : []),
      ],
    });
  }

  const fresh = firstWith(model, 'fresh_only');
  if (fresh) {
    const text = 'Question ' + fresh.n + ' asks for the latest, so Habitat did not look in memory and researched it fresh: ' + secs(fresh.ms) + ', ' + usd4(fresh.costUsd) + '.';
    notes.push({ kind: 'fresh_only', n: fresh.n, title: 'Memory skipped on purpose', paras: [text], call: [text], quote: null });
  }
  // A memory answer that did not match the other agent's fresh research. Kept
  // once both agents have answered the question, since the check compares the two.
  for (const item of model.lanes.with.items) {
    if (!item.reached || !item.ok || !item.fromMemory) continue;
    const check = (model.stepByN.get(item.n) || {}).check;
    if (!check || check.agrees !== false) continue;
    const first = 'Question ' + item.n + ' was answered from memory. Compared with the other agent’s fresh research, the two answers did not match.';
    const paras = [first];
    if (typeof check.note === 'string' && check.note.trim()) paras.push('The check’s note: ' + check.note.trim());
    paras.push('Open the question to read both answers.');
    notes.push({ kind: 'disagreed', mark: item.outcomeKey, needsBoth: true, n: item.n, title: 'A memory answer did not match', paras, call: [first], quote: null });
  }
  return notes.sort((a, b) => a.n - b.n || (a.kind === 'disagreed' ? 1 : -1));
}

// The step numbers of memory answers whose check said they did not match.
export function disagreedSteps(model) {
  return model.lanes.with.items
    .filter((i) => i.reached && i.ok && i.fromMemory && ((model.stepByN.get(i.n) || {}).check || {}).agrees === false)
    .map((i) => i.n);
}

// ---- The call: what is happening, beside the sheet --------------------------------

// Spend on the questions both agents have finished, so two agents at
// different places in the list can be compared fairly.
export function levelAt(model, withDone, withoutDone) {
  const k = Math.min(withDone, withoutDone);
  if (k <= 0) return null;
  const w = model.lanes.with.items[k - 1];
  const wo = model.lanes.without.items[k - 1];
  return { n: k, withUsd: w.cumUsd, withoutUsd: wo.cumUsd };
}

export function levelLine(model, withDone, withoutDone) {
  const lv = levelAt(model, withDone, withoutDone);
  if (!lv) return '';
  const n = lv.n === 1 ? 'the first question, which both have finished' : 'the ' + lv.n + ' questions both have finished';
  return 'On ' + n + ': ' + usd4(lv.withUsd) + ' with Habitat, ' + usd4(lv.withoutUsd) + ' without.';
}

const isOver = (s) => s.phase === 'done' || s.phase === 'capped';

// { kind, title, mark, lines, n } for a moment of the race. kind is
// before | opening | moment | gap | done. simMs is the place on the clock.
export function callFor(model, { phase, simMs, capUsd }) {
  const total = model.questions.length;
  const carried = model.run.facts.filter((f) => f.filedAtStep === 0).length;
  if (phase === 'before' || simMs === null || simMs === undefined) {
    return {
      kind: 'before', mark: null, n: null,
      title: carried > 0 ? carried + ' ' + plural(carried, 'fact', 'facts') + ' on file before the first question' : 'Nothing on file yet',
      lines: [
        'Two agents get the same ' + total + ' questions, one after another.',
        'On the sheet, a trail that leaves through the border is a paid trip to the web. A trail that stops at a marker is an answer from memory.',
      ],
    };
  }
  const w = stateAt(model.lanes.with, simMs, capUsd);
  const wo = stateAt(model.lanes.without, simMs, capUsd);
  if (isOver(w) && isOver(wo)) return { kind: 'done', mark: null, n: null, title: 'The race is over', lines: [] };

  if (isOver(w) !== isOver(wo)) {
    const ahead = isOver(w) ? 'with' : 'without';
    const a = ahead === 'with' ? w : wo;
    const b = ahead === 'with' ? wo : w;
    const behind = ahead === 'with' ? 'without' : 'with';
    const gapMs = Math.max(0, simMs - a.clockMs);
    const stopped = a.phase === 'capped';
    const where = a.stopAfterN > 0 ? 'after question ' + a.stopAfterN : 'before question 1';
    return {
      kind: 'gap', mark: null, n: null, ahead, gapMs,
      title: AGENT_NAME[ahead] + (stopped ? ' was stopped by the cap' : ' is done'),
      lines: [
        (stopped ? 'It stopped ' + where + ': ' : '') + a.answered + ' answered in ' + secs(a.clockMs) + ' for ' + usd4(a.spentUsd) + '.',
        ahead === 'with'
          ? 'Fast-forwarding: Without Habitat still has ' + (b.allowed - b.doneCount) + ' ' + plural(b.allowed - b.doneCount, 'question', 'questions') + ' to go. The clocks still show its real seconds.'
          : AGENT_NAME[behind] + ' is still working: question ' + b.currentN + ' of ' + total + ', ' + secs(gapMs) + ' behind.',
      ],
    };
  }

  // the latest noted moment With Habitat has reached
  const notes = notesFor(model);
  let latest = null;
  for (const note of notes) {
    const idx = model.lanes.with.items.findIndex((i) => i.n === note.n);
    if (idx > -1 && idx < w.doneCount && (!note.needsBoth || idx < wo.doneCount)) latest = note;
  }
  if (latest) return { kind: 'moment', mark: latest.mark || latest.kind, gap: latest.gap, n: latest.n, title: latest.title, lines: latest.call, note: latest };

  // nothing noted yet: say what the two are doing, and why Habitat can cost more at first
  const lines = [];
  if (w.doneCount === 0) {
    const item = model.lanes.with.items[0];
    const ph = phaseAt(item, w.currentElapsedMs || 0);
    if (carried > 0) {
      lines.push('Memory starts with the ' + carried + ' ' + plural(carried, 'fact', 'facts') + ' an earlier run filed, so an answer can be on file from the first question.');
    } else if (ph.now === 'Searching the web' && ph.before.includes('Looked in memory') && !madeNoSearch(item.half)) {
      lines.push('With Habitat looked in memory first. Nothing there answers question ' + item.n + ', so it is searching the web' + (madeNoSearch((model.lanes.without.items[0] || {}).half) ? '.' : ', like the other agent.'));
    } else {
      lines.push('Both agents have started on question ' + item.n + '.');
    }
  } else {
    const done = model.lanes.with.items.slice(0, w.doneCount);
    const filed = sum(done.map((i) => (i.half.filed || []).length));
    lines.push('With Habitat has researched ' + w.doneCount + ' ' + plural(w.doneCount, 'question', 'questions')
      + (filed > 0 ? ' and filed ' + filed + ' ' + plural(filed, 'fact', 'facts') + ' for next time.' : '.'));
    const lv = levelAt(model, w.doneCount, wo.doneCount);
    if (lv && lv.withUsd > lv.withoutUsd + EPS) {
      lines.push('So far that cost it more than the other agent: ' + usd4(lv.withUsd) + ' against ' + usd4(lv.withoutUsd) + ' on the same ' + plural(lv.n, 'question', lv.n + ' questions') + '.'
        + (filed > 0 ? ' The first time, it also files what it found.' : ''));
    }
  }
  return { kind: 'opening', mark: null, n: null, title: 'Both agents are working', lines };
}

// What a screen reader hears when With Habitat lands a question. Once per question.
export function spokenOutcome(model, item) {
  if (!item.ok) return 'Question ' + item.n + ', With Habitat: the call failed.';
  const r = rowWords(model, item);
  const bits = [r.words + (r.kind ? ', ' + r.kind : '') + '.'];
  if (r.sub) bits.push(r.sub);
  bits.push(secsSaid(item.ms) + ', ' + usdSaid(item.costUsd) + '.');
  return 'Question ' + item.n + ', With Habitat: ' + bits.join(' ');
}

// ---- Results --------------------------------------------------------------------

// The fair comparison: only the questions both agents answered. The engine
// writes this as totals.comparable; an older run file gets it worked out here.
export function comparisonOf(model) {
  const t = model.run.totals;
  const total = model.questions.length;
  const both = model.questions.map((q) => q.n).filter((n) => {
    const a = model.lanes.without.items.find((i) => i.n === n);
    const b = model.lanes.with.items.find((i) => i.n === n);
    return Boolean(a && b && a.reached && a.ok && b.reached && b.ok);
  });
  const pick = (agent) => model.lanes[agent].items.filter((i) => both.includes(i.n));
  let c = {
    steps: both,
    withoutUsd: sum(pick('without').map((i) => i.costUsd)), withUsd: sum(pick('with').map((i) => i.costUsd)),
    withoutMs: sum(pick('without').map((i) => i.ms)), withMs: sum(pick('with').map((i) => i.ms)),
  };
  c.cheaperPct = pctLess(c.withUsd, c.withoutUsd);
  c.fasterPct = pctLess(c.withMs, c.withoutMs);
  const file = t.comparable;
  if (file && Array.isArray(file.steps) && file.steps.length === both.length && isNum(file.withoutUsd) && isNum(file.withUsd)) {
    c = { ...c, ...file, steps: both };
  }
  const all = both.length === total && t.allAnswered !== false;

  // why the two did not answer the same questions, agent by agent
  const reasons = [];
  for (const agent of AGENTS) {
    const lane = model.lanes[agent];
    const answered = lane.items.filter((i) => i.reached && i.ok).length;
    if (answered === total) continue;
    if (lane.recordedStop) {
      const last = lane.reachedCount > 0 ? lane.items[lane.reachedCount - 1].n : 0;
      reasons.push(AGENT_NAME[agent] + ' was stopped by its cap ' + (last > 0 ? 'after question ' + last : 'before question 1') + ' and answered ' + answered + ' of ' + total);
    } else {
      const failed = lane.items.filter((i) => i.reached && !i.ok).length;
      reasons.push(AGENT_NAME[agent] + ' answered ' + answered + ' of ' + total + ' (' + failed + ' ' + plural(failed, 'call', 'calls') + ' failed)');
    }
  }
  return { ...c, n: both.length, total, all, reasons };
}

// How memory answered: word-for-word repeats, matches the small model
// checked, and partial hits. Counted from the steps; the engine's own counts
// are used when the file has them.
export function memoryKinds(model) {
  const t = model.run.totals;
  const mem = model.lanes.with.items.filter((i) => i.reached && i.ok && i.fromMemory);
  const full = mem.filter((i) => i.outcomeKey === 'on_file');
  const exact = wordForWord(full) ?? (isNum(t.with.exactRepeats) ? t.with.exactRepeats : full.filter((i) => i.half.tier === 'exact').length);
  const gate = isNum(t.with.gateMatches) ? t.with.gateMatches : full.filter((i) => i.half.tier === 'gate').length;
  const half = mem.filter((i) => i.outcomeKey === 'half_on_file').length;
  const rew = reworded(full);
  return { total: mem.length, exact, reworded: rew, gate, half, other: Math.max(0, full.length - exact - rew - gate) };
}

export function memoryKindsSentence(k) {
  if (!k.total) return 'Every answer was researched';
  const parts = [];
  if (k.exact) parts.push(k.exact + ' exact ' + plural(k.exact, 'repeat', 'repeats') + ' of an earlier question');
  if (k.reworded) parts.push(k.reworded + ' ' + plural(k.reworded, 'repeat', 'repeats') + ' of an earlier question, reworded');
  if (k.gate) parts.push(k.gate + ' matched by the small-model check');
  if (k.half) parts.push(k.half + ' half on file');
  if (k.other) parts.push(k.other + ' on file');
  return parts.join(', ');
}

export function resultsOf(model) {
  const t = model.run.totals;
  const total = model.questions.length;
  const direction = (pct, good, bad, same) => (!isNum(pct) ? null : pct > 0 ? good : pct < 0 ? bad : same);
  const cmp = comparisonOf(model);
  const kinds = memoryKinds(model);
  const fromMemory = num(t.with.onFile) + num(t.with.halfOnFile);
  const checked = num(t.memoryAnswersChecked);
  const disagreed = checked - num(t.memoryAnswersAgreed);
  const badSteps = disagreedSteps(model);

  // Every question answered by both: the file's own totals. Otherwise only
  // the questions both answered, and the page says so.
  const costPct = cmp.all ? t.cheaperPct : cmp.cheaperPct;
  const timePct = cmp.all ? t.fasterPct : cmp.fasterPct;
  const wUsd = cmp.all ? t.with.costUsd : cmp.withUsd;
  const woUsd = cmp.all ? t.without.costUsd : cmp.withoutUsd;
  const wMs = cmp.all ? t.with.ms : cmp.withMs;
  const woMs = cmp.all ? t.without.ms : cmp.withoutMs;
  const scope = cmp.all ? '' : cmp.n ? ', on the ' + cmp.n + ' ' + plural(cmp.n, 'question', 'questions') + ' both answered' : '';
  let compareNote = null;
  if (!cmp.all) {
    compareNote = cmp.reasons.join('. ') + (cmp.reasons.length ? '. ' : '')
      + (cmp.n ? 'The cost and time figures compare only the ' + cmp.n + ' ' + plural(cmp.n, 'question', 'questions') + ' both agents answered.'
        : 'No question was answered by both agents, so there is nothing to compare.');
  }

  let checkDetail;
  if (checked === 0) checkDetail = fromMemory ? 'None of the ' + fromMemory + ' memory answers were checked against fresh research in this run.' : 'No answers came from memory, so there was nothing to check.';
  else {
    const who = checked >= fromMemory ? (checked === 1 ? 'The 1 memory answer was' : 'All ' + checked + ' memory answers were') : checked + ' of the ' + fromMemory + ' memory answers were';
    checkDetail = who + ' checked against the other agent’s fresh research. '
      + (disagreed === 0 ? 'None disagreed.' : disagreed + ' did not match' + (badSteps.length ? ': ' + plural(badSteps.length, 'question ', 'questions ') + listWords(badSteps.map(String)) : '') + '.');
  }
  const cross = isNum(t.factsReusedAcrossContexts) ? t.factsReusedAcrossContexts : null;
  const crossLine = cross === null ? 'Facts reused across companies: not counted in this run.'
    : cross === 0 ? 'Facts reused across companies: 0. The company filter does not allow it.'
      : 'Facts reused across companies: ' + cross + '.';

  // why this is not a cache, in this run's own counts; a run with neither a
  // memory answer nor a refusal has nothing to show for it, and says so
  const cache = cacheWords(model);
  const why = [cache.lead, cache.similar, cache.wording].filter(Boolean).join(' ')
    || 'This run has no answer from memory and no fact set aside, so it shows nothing about that either way.';

  const r = {
    cost: {
      pct: costPct, word: direction(costPct, 'cheaper', 'more expensive', 'no difference in cost'),
      saved: isNum(costPct) && costPct > 0,
      detail: usd4(wUsd) + ' with Habitat, ' + usd4(woUsd) + ' without' + scope,
    },
    time: {
      pct: timePct, word: direction(timePct, 'faster', 'slower', 'no difference in time'),
      saved: isNum(timePct) && timePct > 0,
      detail: secs(wMs) + ' with Habitat, ' + secs(woMs) + ' without' + scope,
    },
    memory: { n: fromMemory, of: num(t.with.answered), detail: memoryKindsSentence(kinds), kinds },
    check: { n: disagreed, of: checked, detail: checkDetail, cross: crossLine, steps: badSteps },
    crossContext: cross,
    comparison: cmp, compareNote, whyNotCache: why, cache,
    money: { withUsd: wUsd, withoutUsd: woUsd, n: cmp.all ? total : cmp.n },
  };
  r.headline = headlineOf(r);
  return r;
}

// "39.4% cheaper and 35.7% faster with Habitat": the one sentence the end of
// the race says out loud. A worse run is said the same plain way.
function headlineOf(r) {
  const part = (x) => (isNum(x.pct) && x.word ? (x.pct === 0 ? x.word : pct1(x.pct) + ' ' + x.word) : null);
  const parts = [part(r.cost), part(r.time)].filter(Boolean);
  const scope = r.comparison.all ? '' : ' on the ' + r.comparison.n + ' ' + plural(r.comparison.n, 'question', 'questions') + ' both agents answered';
  const first = parts.length ? 'With Habitat: ' + parts.join(' and ') + scope + '.' : 'There is no figure to compare.';
  const memory = r.memory.n + ' of ' + r.memory.of + ' answers came from memory.';
  const check = r.check.of > 0 ? ' ' + (r.check.n === 0 ? 'None' : r.check.n) + ' of the ' + r.check.of + ' checked disagreed with fresh research.' : '';
  return first + ' ' + memory + check;
}

// The verdict shown in the race itself when it ends. With a cap dragged
// down, it says what the cap did instead; the full run's result is below.
export function verdictOf(model, capUsd) {
  const total = model.questions.length;
  const stops = AGENTS.map((a) => ({ agent: a, ...allowedCount(model.lanes[a], capUsd), state: stateAt(model.lanes[a], Infinity, capUsd) }));
  if (stops.some((s) => s.byAppliedCap)) {
    const [wo, w] = stops;
    const said = (s) => AGENT_NAME[s.agent] + (s.byAppliedCap ? ' stopped ' + (s.state.stopAfterN > 0 ? 'after question ' + s.state.stopAfterN : 'before question 1') : ' finished all ' + total);
    const line = 'With your ' + usd2(capUsd) + ' cap, ' + said(wo) + ' and ' + said(w) + '. The results below are for the whole recorded run.';
    return {
      kind: 'capped',
      nums: [
        { value: String(wo.state.answered), unit: 'of ' + total, word: 'answered without Habitat', saved: false },
        { value: String(w.state.answered), unit: 'of ' + total, word: 'answered with Habitat', saved: w.state.answered > wo.state.answered },
      ],
      line, spoken: 'The race is over. ' + line,
    };
  }
  const r = resultsOf(model);
  const numOf = (x, noun) => (isNum(x.pct)
    ? { value: pct1(x.pct).replace('%', ''), unit: '%', word: x.word + (x.pct === 0 ? '' : ' with Habitat'), saved: x.saved && noun === 'cost' }
    : { value: 'no figure', unit: '', word: noun + ' difference', saved: false });
  const m = r.money;
  let line = usd4(m.withUsd) + ' with Habitat against ' + usd4(m.withoutUsd) + ' without, for the same ' + m.n + ' ' + plural(m.n, 'question', 'questions') + '.';
  if (r.compareNote) line = r.compareNote;
  return { kind: 'result', nums: [numOf(r.cost, 'cost'), numOf(r.time, 'time')], line, spoken: 'The race is over. ' + r.headline };
}

// ---- The meter: a lower cap worth trying ------------------------------------------

// A cap that stops Without Habitat part-way, so the control shows something
// before anyone drags it. About 45% of what Without Habitat spent, rounded.
export function suggestCap(model) {
  const lane = model.lanes.without;
  const spent = lane.reachedCount ? lane.items[lane.reachedCount - 1].cumUsd : 0;
  if (!(spent > 0) || !(model.maxCap > 0)) return null;
  const raw = spent * 0.45;
  const step = raw >= 1 ? 0.25 : raw >= 0.1 ? 0.05 : raw >= 0.01 ? 0.005 : 0.0005;
  const capUsd = Math.max(step, Math.round(raw / step) * step);
  if (capUsd >= model.maxCap) return null;
  const total = model.questions.length;
  const at = (agent) => {
    const { allowed, byAppliedCap } = allowedCount(model.lanes[agent], capUsd);
    if (!byAppliedCap) return 'still finishes all ' + total;
    return 'stops ' + (allowed > 0 ? 'after question ' + model.lanes[agent].items[allowed - 1].n : 'before question 1');
  };
  const show = capUsd >= 0.1 ? usd2(capUsd) : usd4(capUsd);
  return {
    capUsd, label: 'Try a ' + show + ' cap',
    // present tense: what the slider does to the recorded spend, not what the real meter would do
    text: 'At ' + show + ' each Without Habitat ' + at('without') + ' and With Habitat ' + at('with') + '.',
  };
}

// ---- Projection -----------------------------------------------------------

const avg = (xs) => (xs.length ? sum(xs) / xs.length : null);

// Measured per-question averages from this run. Nothing else feeds the projection.
export function projectionBasis(model) {
  const wo = model.lanes.without.items.filter((i) => i.reached && i.ok);
  const w = model.lanes.with.items.filter((i) => i.reached && i.ok);
  const mem = w.filter((i) => i.fromMemory);
  const res = w.filter((i) => !i.fromMemory);
  const basis = {
    without: { n: wo.length, usd: avg(wo.map((i) => i.costUsd)), ms: avg(wo.map((i) => i.ms)) },
    researched: { n: res.length, usd: avg(res.map((i) => i.costUsd)), ms: avg(res.map((i) => i.ms)) },
    memory: { n: mem.length, usd: avg(mem.map((i) => i.costUsd)), ms: avg(mem.map((i) => i.ms)) },
    measuredShare: w.length ? mem.length / w.length : null,
  };
  // What a researched question cost Habitat, as a multiple of the other
  // agent's average over every question. With this ratio the projection, left
  // on the run's own numbers, is exactly the run scaled up. It is NOT a
  // like-for-like figure (R2-40): the questions Habitat has to research are
  // not a random sample. So the same questions are also summed for both agents
  // (basis.same) and the page prints both figures and says which one it uses.
  basis.researchRatio = basis.researched.n && basis.without.n && basis.without.usd > 0 ? basis.researched.usd / basis.without.usd : 1;
  const woByN = new Map(wo.map((i) => [i.n, i]));
  const pairs = res.filter((i) => woByN.has(i.n));
  const same = {
    n: pairs.length,
    withUsd: sum(pairs.map((i) => i.costUsd)), withoutUsd: sum(pairs.map((i) => woByN.get(i.n).costUsd)),
    withMs: sum(pairs.map((i) => i.ms)), withoutMs: sum(pairs.map((i) => woByN.get(i.n).ms)),
  };
  same.usdRatio = same.n && same.withoutUsd > 0 ? same.withUsd / same.withoutUsd : null;
  same.msRatio = same.n && same.withoutMs > 0 ? same.withMs / same.withoutMs : null;
  basis.same = same;
  return basis;
}

// costPerQuestion is "what one researched question costs you". Left out, it
// is this run's own average, and the projection is the run scaled up.
export function project(basis, questionsPerMonth, overlapShare, costPerQuestion) {
  const q = questionsPerMonth;
  const s = Math.min(1, Math.max(0, overlapShare));
  if (!basis.without.n) return { ok: false, why: 'Without Habitat answered nothing in this run, so there is no average to project from.' };
  if (s > 0 && !basis.memory.n) return { ok: false, why: 'This run had no answers from memory, so there is no measured cost for one. Set the overlap to 0% or play a run where memory was used.' };
  if (s < 1 && !basis.researched.n) return { ok: false, why: 'In this run Habitat researched nothing, so there is no measured cost for a researched question. Set the overlap to 100%.' };
  const c = isNum(costPerQuestion) && costPerQuestion >= 0 ? costPerQuestion : basis.without.usd;
  const memUsd = basis.memory.n ? basis.memory.usd : 0;
  const memMs = basis.memory.n ? basis.memory.ms : 0;
  const resUsd = basis.researched.n ? c * basis.researchRatio : 0;
  const resMs = basis.researched.n ? basis.researched.ms : 0;
  const woUsd = q * c;
  const wUsd = q * (s * memUsd + (1 - s) * resUsd);
  const woMs = q * basis.without.ms;
  const wMs = q * (s * memMs + (1 - s) * resMs);
  return { ok: true, woUsd, wUsd, woMs, wMs, diffUsd: woUsd - wUsd, diffMs: woMs - wMs };
}

// ---- Run it again -------------------------------------------------------------

// The next run of the same kind as the one on screen. A recorded run never
// leads to a test run, and a test run never leads to a recorded one.
export function nextEntryOf(index, current) {
  const runs = (index && Array.isArray(index.runs) ? index.runs : []).filter((r) => r && r.id);
  const me = runs.find((r) => r.id === current.id);
  const kind = current.kind || (me && me.kind);
  const same = runs.filter((r) => r.kind === kind);
  const at = same.findIndex((r) => r.id === current.id);
  if (same.length < 2 || at === -1) return null;
  return same[(at + 1) % same.length];
}

const sameText = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// "memory starts empty" or "memory starts with what <run title> filed": never a run id.
export function memoryStartWords(memoryAtStart, titleOf) {
  const m = String(memoryAtStart || '');
  if (!m) return null;
  if (m === 'empty') return 'empty';
  const id = (m.match(/^carried over from (\S+)$/) || [])[1];
  if (id) {
    const title = typeof titleOf === 'function' ? titleOf(id) : null;
    return title ? 'with what “' + title.split(':')[0] + '” filed' : 'with what an earlier run filed';
  }
  return /^carried over/.test(m) ? 'with what an earlier run filed' : null;
}

// What "Run it again" says about the next run, from the two run files.
export function againWords(current, next, titleOf) {
  const title = (next && next.title) || 'the next run';
  let text = 'Next up: “' + title + '”. The same two agents.';
  if (current && next && Array.isArray(current.questions) && Array.isArray(next.questions)) {
    const mine = new Set(current.questions.map((q) => sameText(q.text)));
    const repeats = next.questions.filter((q) => mine.has(sameText(q.text))).length;
    const n = next.questions.length;
    if (repeats === n && n === current.questions.length) text += ' The same ' + n + ' questions.';
    else text += ' A different set of ' + n + ' questions: ' + repeats + ' ' + plural(repeats, 'repeats', 'repeat') + ' a question from this run word for word.';
  }
  const start = next && next.provenance ? memoryStartWords(next.provenance.memoryAtStart, titleOf) : null;
  if (start === 'empty') text += ' Memory starts empty, so the first question about each company has to be researched.';
  else if (start) text += ' Memory starts ' + start + ', so an answer can be on file from the first question.';
  return text;
}

// ---- What is real here ----------------------------------------------------

export function provenanceLines(model, speed, titleOf) {
  const p = model.run.provenance;
  const lines = [];
  const models = p.models || {};
  if (model.isMock) {
    // a rehearsal did call something, only not the real API, so it does not say "no API was called"
    lines.push(p.kind === 'rehearsal'
      ? 'This run is test data. It is a rehearsal recorded through an address other than the real API, and none of the numbers are real. It was made on ' + dateLong(p.recordedAt) + '.'
      : 'This run is test data. A scripted stand-in answered the questions, no API was called, and none of the numbers are real. It was made on ' + dateLong(p.recordedAt) + '.');
  } else {
    const count = isNum(p.apiMessageCount) && p.apiMessageCount > 0 ? ' (' + p.apiMessageCount + ' API messages captured)' : '';
    lines.push('The questions, answers, sources, times and costs were recorded on ' + dateLong(p.recordedAt) + ' from real API calls' + count + '. Nothing in the ledger was typed in by hand.');
    if (models.research || models.helper) {
      lines.push('Models: ' + [models.research && models.research + ' did the research', models.helper && models.helper + ' did the small checks'].filter(Boolean).join('; ') + '.');
    }
  }
  lines.push('The race is always a replay of a recorded run. Nothing in it is running while you watch.');
  const start = memoryStartWords(p.memoryAtStart, titleOf);
  if (start) lines.push('Memory at the start of this run: ' + (start === 'empty' ? 'empty' : start.replace(/^with /, '')) + '.');
  const prices = p.prices || {};
  if (!model.isMock) {
    lines.push('Dollars are computed, not billed: the tokens the API reported, times list prices as of ' + (prices.asOf ? dateLong(prices.asOf) : 'the recording date') + (isNum(prices.searchUsd) ? ', plus ' + usd2(prices.searchUsd) + ' for each web search' : '') + '.');
  } else {
    lines.push('On a recorded run, dollars are computed from the tokens the API reported, times list prices, plus a fee for each web search. Here they are scripted.');
  }
  if (typeof p.note === 'string' && p.note.trim()) lines.push('The recorder’s note on this run: ' + p.note.trim());
  lines.push(speed.factor > 1
    ? 'The replay is sped up: ' + speedText(speed.factor) + ', then ' + speedText(speed.factor * FAST_FORWARD) + ' once With Habitat has finished. The clocks and the totals are the recorded seconds and dollars.'
    : speedSentence(speed).replace(/^Replaying/, 'It plays') + ' Once With Habitat has finished, the rest plays ' + FAST_FORWARD + ' times faster. The clocks and the totals are the recorded ones.');
  lines.push('The cap slider is applied to the recorded spend after the fact. Nothing is run again when you drag it. ' + CAP_RULE);
  lines.push('The team projection is arithmetic on this run’s averages and on the numbers you set. It is not a measurement.');
  lines.push('Answers are an AI agent’s research. Each one says whether its pages were cited by the answer or only returned by its search, and each fact says the same. They are not advice.');
  return { lines, priceSource: !model.isMock && typeof prices.source === 'string' && /^https:\/\//.test(prices.source) ? prices.source : null };
}

// ---- Sources, worded by what they are (CONTRACT: sourcesBasis and source.basis) -----
export function sourcesHeading(basis) {
  if (basis === 'cited') return 'Cited by the answer';
  if (basis === 'returned') return 'Pages the search returned (the answer cited none, so these were not checked against it)';
  if (basis === 'memory') return 'Sources of the facts used';
  return 'Pages listed with this answer (the run does not say whether the answer cited them)';
}
// For one stored fact: "Cited for this fact: cargill.com"
export function factSourceWords(source) {
  const s = source || {};
  const where = s.domain || s.title || '';
  if (s.basis === 'none' || (!where && !s.basis)) return s.kind === 'model' || s.basis === 'none' ? 'No outside source: written by the small model' : 'No source recorded';
  if (s.basis === 'cited') return 'Cited for this fact: ' + where;
  if (s.basis === 'answer-cited') return 'A page the same answer cited, not matched to this fact: ' + where;
  if (s.basis === 'returned') return 'First page the search returned, not checked: ' + where;
  return 'Page on record: ' + where;
}

// ---- The question box on a copy with no server: the recorded questions ------------
// One recorded With Habitat step in the shape the question box draws. Nothing
// is run: every field is the run file's own.
export function recordedReply(model, n) {
  const item = model.lanes.with.items.find((i) => i.n === n);
  if (!item || !item.reached) return null;
  const half = item.half || {};
  const other = model.lanes.without.items.find((i) => i.n === n);
  return {
    recorded: true, n, status: half.status, outcome: half.outcome, tier: half.tier,
    answer: half.answer || '', sources: half.sources || [], sourcesBasis: half.sourcesBasis,
    used: half.used || [], refused: half.refused || [], gap: half.gap || null, why: half.why || '',
    ms: half.ms, costUsd: half.costUsd, searches: half.searches, costEstimated: half.costEstimated,
    researched: item.ok && !outcomeOf(half.outcome).memory, contextId: (model.questions.find((q) => q.n === n) || {}).contextId,
    without: other && other.reached && other.ok ? { ms: other.ms, costUsd: other.costUsd } : null,
  };
}

// ---- The question box: what one reply is called on its row ------------------------
// Without a model nothing is ever called "On file" unless it is an exact repeat.
const TIER_KIND = { gate: 'small-model check' };
export function describeReply(r, known) {
  const hasAnswer = typeof r.answer === 'string' && r.answer.trim() !== '';
  const unlisted = known ? !known(r.contextId) : false;
  if (r.status === 'error' || (r.problem && !hasAnswer)) {
    return { words: 'Not answered', sub: 'the research call failed', mark: null, kind: '', cls: ' is-failed', spoken: 'not answered, the research call failed' };
  }
  // no model checked these, whatever the reply calls them
  if (r.outcome === 'unchecked' || r.tier === 'lookup') {
    return { words: 'Closest facts on file', sub: 'not checked against your question', mark: 'unchecked', kind: '', cls: ' is-unchecked', spoken: 'closest facts on file, not checked against your question' };
  }
  if (r.outcome === 'not_reused' && !r.researched) {
    return { words: 'Not reused', sub: 'a matching fact belongs to another company; nothing was researched', mark: 'not_reused', kind: '', cls: ' is-refused', spoken: 'Not reused' };
  }
  if (r.outcome === 'fresh_only' && !hasAnswer) {
    return { words: 'Not answered', sub: 'asks for the latest, which needs fresh research', mark: null, kind: '', cls: '', spoken: 'not answered, it needs fresh research' };
  }
  if (hasAnswer) {
    const out = outcomeOf(r.outcome);
    let kind = '';
    if (r.outcome === 'on_file') kind = r.tier === 'exact' ? exactKindOf(r) : TIER_KIND[r.tier] || '';
    else if (r.researched && madeNoSearch(r) && (r.outcome === 'went_out' || r.outcome === 'not_reused')) kind = NO_SEARCH;
    else if (r.outcome === 'half_on_file') kind = r.gap && r.gap.how === 'web' ? (madeNoSearch(r) ? 'rest ' + NO_SEARCH : 'rest from the web') : r.gap && r.gap.how === 'model' ? 'rest written by the small model' : '';
    else if (r.outcome === 'fresh_only') kind = 'memory skipped' + (r.researched && madeNoSearch(r) ? '; ' + NO_SEARCH : '');
    let sub = '';
    let cls = out.memory ? ' is-memory' : '';
    if (r.outcome === 'not_reused') { sub = 'a matching fact belongs to another company; researched fresh'; cls = ' is-refused'; }
    else if (unlisted && r.researched) sub = 'memory was not used: this company is not on file here';
    return { words: out.words, sub, mark: OUTCOME_MARK[r.outcome] || 'went_out', kind, cls, spoken: out.words };
  }
  return { words: 'Not answered', sub: r.researched === false ? 'nothing on file, not researched' : 'no answer came back', mark: null, kind: '', cls: '', spoken: 'not answered' };
}
const OUTCOME_MARK = { on_file: 'on_file', half_on_file: 'half_on_file', went_out: 'went_out', not_reused: 'not_reused', fresh_only: 'fresh_only' };

// ---- Small helpers --------------------------------------------------------

const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// A loose check that a typed question names one of the run's companies.
// The server has the last word; this only saves an obviously wasted request
// when the server cannot research anything.
export function mentionsCompany(question, contexts) {
  const q = squash(question);
  return contexts.some((c) => {
    const first = squash(String(c.label || '').split(/\s+/)[0]);
    return first.length >= 3 && q.includes(first);
  });
}

// Facts grouped by company, for the text version of the map.
export function factsByContext(model, uptoStep = null) {
  return model.run.contexts.map((c) => ({
    context: c,
    facts: model.run.facts.filter((f) => f.contextId === c.id && (uptoStep === null || !isNum(f.filedAtStep) || f.filedAtStep <= uptoStep)),
  }));
}

// Only http(s) links are ever made clickable.
export function safeUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
}
