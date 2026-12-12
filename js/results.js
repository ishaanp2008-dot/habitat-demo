// Step 3, "See the results". The screen that has to say, without help, what happened and
// how well it went. From the top:
// - three numbers for the whole recording (every day together): cheaper, faster, and right
//   answers (from window.HabitatGrade when the page has it; hidden otherwise), with one quiet
//   line of proof under them; right under the accuracy card, where another state's rule
//   matched the words, With Habitat's wrong answers against those of a memory without the
//   state check (js/plainmemory.js, graded the same way; hidden without the grader);
// - what happened, in four short lines; and day one against day two, side by side;
// - the cost of both agents as the questions accumulate, the price of one reused answer, and
//   what a cache keyed on exact wording would have saved;
// - every question, filterable, each row opening to both answers (results/qtable.js).
// Every figure is worked out from the run files through compare.js and narrate.js.
import { $, el, clear } from './dom.js';
import { plural } from './format.js';
import { headline, pctWhole, isCarried, markOf } from './narrate.js';
import { overallOf, cacheOf, reuseOf, seriesOf, gradeTotals, accuracyText, accuracyNote, rowsOf, filtersOf, applyFilter, incomplete, plainTileOf, usdCard, usdFine, secsCard, pctCard, usdTicks } from './compare.js';
import { plainOfModels, plainCaption } from './plainmemory.js';
import { renderRows } from './qtable.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const SVG = 'http://www.w3.org/2000/svg';
// every question starts as a short list; "Show all" opens the rest
const FIRST_ROWS = 6;
// A share that rounds to 100% while With Habitat did spend something reads ">99%": only a spend
// of nothing is 100% (the run view's So far says it the same way).
const pctPaid = (pct, spent) => (isNum(pct) && Math.round(Math.abs(pct)) >= 100 && !(isNum(spent) && spent <= 0) ? '>99%' : pctCard(pct));

// "Day two: 73% less spent, 72% faster." Said plainly when Habitat cost more.
export function resultLine(model, label) {
  const h = headline(model);
  if (!isNum(h.cheaper)) return label + ': there is no figure to compare.';
  if (h.cheaper < 0) return label + ': With Habitat spent ' + pctWhole(h.cheaper) + ' more.';
  const fast = isNum(h.faster) ? (h.faster >= 0 ? ', ' + pctWhole(h.faster) + ' faster' : ', ' + pctWhole(h.faster) + ' slower') : '';
  return label + ': ' + pctWhole(h.cheaper) + ' less spent' + fast + '.';
}

// One sentence for a day (the screen reader's summary of the results). A run where Habitat
// cost more is said as plainly.
function sayDay(m) {
  const h = headline(m);
  if (!isNum(h.cheaper)) return null;
  const cost = Math.round(h.cheaper) === 0 ? 'about the same cost' : h.cheaper >= 0 ? pctWhole(h.cheaper) + ' cheaper' : pctWhole(h.cheaper) + ' more expensive';
  const time = isNum(h.faster) ? (Math.round(h.faster) === 0 ? 'about the same time' : h.faster >= 0 ? pctWhole(h.faster) + ' faster' : pctWhole(h.faster) + ' slower') : null;
  return cost + (time ? ' and ' + time : '') + (h.all ? '' : ' on the ' + h.n + ' ' + plural(h.n, 'question', 'questions') + ' both answered');
}
export function resultsHeadline(days) {
  if (!days.length) return '';
  const last = days[days.length - 1];
  const s = sayDay(last.model);
  if (!s) return 'There is no figure to compare yet.';
  return 'With Habitat: ' + s + (days.length > 1 ? ' on ' + last.label.toLowerCase() : '') + '.';
}
export function resultsSub(days) {
  if (days.length < 2) {
    const m = days[0] && days[0].model;
    if (!m) return '';
    return isCarried(m) ? 'The brain started with what an earlier run filed.' : 'The brain started empty and filled up as the agent worked.';
  }
  const first = sayDay(days[0].model);
  const carried = isCarried(days[days.length - 1].model);
  return (carried ? capital(days[days.length - 1].label.toLowerCase()) + ' started with the brain ' + days[0].label.toLowerCase() + ' filled. ' : '')
    + (first ? capital(days[0].label.toLowerCase()) + ', from an empty brain: ' + first + '.' : '');
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// For screen readers under the results title: where the brain started, with no figure (each day's figures
// are in the day tiles, the overall ones in the cards; a figure is said in at most two places).
export function resultsNote(days) {
  if (!days.length) return '';
  const last = days[days.length - 1].model;
  if (days.length < 2) return isCarried(last) ? 'The brain started with what an earlier run filed.' : 'The brain started empty and filled up as the agent worked.';
  return isCarried(last)
    ? capital(days[0].label.toLowerCase()) + ' started from an empty brain; ' + days[days.length - 1].label.toLowerCase() + ' started with the brain ' + days[0].label.toLowerCase() + ' filled.'
    : capital(days[0].label.toLowerCase()) + ' started from an empty brain.';
}

// "Two days, 80 claims questions" / "One run, 6 claims questions": what the numbers cover.
export function scopeTitle(days) {
  const q = days.reduce((a, d) => a + d.model.questions.length, 0);
  const n = days.length;
  return (n === 1 ? 'One run' : n === 2 ? 'Two days' : n + ' runs') + ', ' + q + ' claims ' + plural(q, 'question', 'questions');
}

// The headline numbers for every day together, as data:
// [{ key, title, value, tone, line, bars: [{ who, text, frac }], other?, note? }].
// bars: With Habitat's figure and Without Habitat's, each as a share of the larger one, so the
// card shows the gap as well as saying it. grade: gradeTotals() of the days, or null (then there
// is no accuracy number).
export function metricsOf(days, grade) {
  const o = overallOf(days);
  const scope = o.all ? '' : ' (the ' + o.n + ' both answered)';
  const pair = (w, wo, fmt) => {
    const top = Math.max(w, wo, 1e-12);
    return [{ who: 'with', text: fmt(w), frac: w / top }, { who: 'without', text: fmt(wo), frac: wo / top }];
  };
  const out = [];
  if (isNum(o.cheaperPct)) {
    const more = o.cheaperPct < 0;
    out.push({ key: 'cost', title: more ? 'More expensive overall' : 'Cheaper overall', value: pctPaid(o.cheaperPct, o.withUsd), tone: more ? 'loss' : 'win', line: [usdCard(o.withUsd), ' instead of ', usdCard(o.withoutUsd) + scope], bars: pair(o.withUsd, o.withoutUsd, usdCard), scope });
  } else out.push({ key: 'cost', title: 'Cheaper overall', value: '—', tone: '', line: ['No question was answered by both agents'], bars: [] });
  if (isNum(o.fasterPct)) {
    const slower = o.fasterPct < 0;
    out.push({ key: 'time', title: slower ? 'Slower overall' : 'Faster overall', value: pctPaid(o.fasterPct, o.withMs), tone: slower ? 'loss' : 'win', line: [secsCard(o.withMs), ' instead of ', secsCard(o.withoutMs) + scope], bars: pair(o.withMs, o.withoutMs, secsCard), scope });
  } else out.push({ key: 'time', title: 'Faster overall', value: '—', tone: '', line: ['No question was answered by both agents'], bars: [] });
  if (grade) {
    const w = grade.with;
    const wo = grade.without;
    // right answers out of every answer each agent gave; what the rest did is the note under it
    const of = (x) => x.right + ' of ' + x.answers;
    const a = accuracyText(w.right, w.answers);
    const b = accuracyText(wo.right, wo.answers);
    // the same figure for both agents is said once, plainly, in a neutral color: never "100% vs 100%"
    const even = a === b;
    out.push({
      key: 'right', title: 'Accurate',
      value: a, other: even ? null : b, even,
      same: even ? sameWords(w, wo) : null,
      tone: even ? 'even' : isNum(w.pct) && isNum(wo.pct) && w.pct < wo.pct ? 'loss' : 'win',
      line: [of(w), ' right with Habitat · ', of(wo), ' right without'],
      bars: [{ who: 'with', text: of(w), frac: w.answers ? w.right / w.answers : 0 }, { who: 'without', text: of(wo), frac: wo.answers ? wo.right / wo.answers : 0 }],
      note: accuracyNote(grade),
    });
  }
  return out;
}

// The accuracy card, honestly: when every answer Without Habitat did not get right was on a question With
// Habitat also researched on the web (the same model and search tool, so the brain had no part in it), the
// gap between the two shares is not the brain's doing. Then the card shows no "vs" and no winning color: one
// figure in a neutral tone, both agents' counts in the bars, and the note says where those answers came from.
// x: the 'right' item of metricsOf; rows: rowsOf() with grades. Pure.
export function fairAccuracy(x, rows) {
  if (!x || x.key !== 'right' || !x.other) return x;
  const graded = (rows || []).filter((r) => r.grade && r.grade.with && r.grade.without);
  const missed = graded.filter((r) => r.grade.without.verdict !== 'right');
  const withMissed = graded.filter((r) => r.grade.with.verdict !== 'right');
  if (!missed.length || withMissed.length) return x;
  const researched = missed.filter((r) => r.kind === 'web' || r.kind === 'warn');
  if (researched.length !== missed.length) return x;
  const n = missed.length;
  const where = (n === 1 ? 'It came' : n === 2 ? 'Both came' : 'All ' + n + ' came') + ' from web research, on '
    + plural(n, 'a question', 'questions') + ' With Habitat also researched on the web.';
  return { ...x, other: null, tone: 'even', fair: true, note: (x.note ? x.note + ' ' : '') + where };
}

// "same as without Habitat, 6 of 6 each" (or each agent's count when they answered a different number).
export function sameWords(w, wo) {
  const each = w.right === wo.right && w.answers === wo.answers;
  return 'same as without Habitat, ' + (each ? w.right + ' of ' + w.answers + ' each' : w.right + ' of ' + w.answers + ' and ' + wo.right + ' of ' + wo.answers);
}

// The quiet line under the numbers: brain answers checked against fresh research (and, when some
// differed, what the grader made of those), and answers that used a fact from another state.
// rows: rowsOf() of the same days (with grades when the page has them), for the ones that differed.
// [{ key, ok, text, note?, filter? }]
export function proofOf(days, rows) {
  const o = overallOf(days);
  const out = [];
  if (o.checked) {
    const missed = o.checked - o.matched;
    const differ = (rows || []).filter((r) => r.disagreed);
    const graded = differ.filter((r) => r.grade && r.grade.with && r.grade.without);
    const bothRight = graded.filter((r) => r.grade.with.verdict === 'right' && r.grade.without.verdict === 'right').length;
    const withWrong = graded.filter((r) => r.grade.with.verdict === 'wrong').length;
    // settled: every answer that differed was graded, and both agents' answers were right (the grader
    // grades the law's main figure, so the two gave the same main figure and differed in the fine print)
    const settled = missed > 0 && differ.length === missed && graded.length === missed && bothRight === missed;
    out.push({ key: 'match', ok: missed === 0 || settled, text: (missed === 0 && o.checked > 1 ? 'All ' : '') + o.matched + ' brain ' + plural(o.matched, 'answer', 'answers') + ' matched fresh research', missed });
    if (missed) {
      const other = missed === 1 ? 'The other brain answer differed from fresh research' : 'The other ' + missed + ' brain answers differed from fresh research';
      const text = settled
        ? other + (missed === 1 ? '; it was graded right, and so was the research' : '; all ' + missed + ' were graded right, and so was the research')
        : other + (withWrong ? '; ' + withWrong + ' graded wrong' : '');
      out.push({ key: 'differ', ok: settled, note: true, text, filter: 'nomatch' });
    }
  }
  out.push({ key: 'state', ok: o.wrongStateUsed === 0, text: o.wrongStateUsed + ' ' + plural(o.wrongStateUsed, 'answer', 'answers') + ' used another state’s rule' });
  return out;
}

// What happened, in at most three short lines: [{ key, n, lead, rest, tone }]. "From the brain" is
// every answer from the brain, whole or half: the same count as the day tiles and the proof line.
// A line whose count is 0 is left out (the first one stays, so a run with no brain answer says so).
export function happenedOf(days) {
  const o = overallOf(days);
  const lines = [];
  const kinds = [];
  if (o.exact) kinds.push(o.exact + ' asked before word for word');
  if (o.meaning) kinds.push(o.meaning + ' in new words');
  if (o.half) kinds.push(o.half + ' half, only the missing piece looked up');
  lines.push({ key: 'brain', n: o.fromBrain, lead: 'from the brain', rest: kinds.join(' · '), tone: 'brain' });
  if (o.web) lines.push({ key: 'web', n: o.web, lead: 'researched on the web', rest: o.wrong ? asideWords(o.wrong, o.web) : '', tone: 'web' });
  if (o.searchesWithout > 0) {
    const fewer = o.searchesAvoided >= 0;
    lines.push({ key: 'search', n: Math.abs(o.searchesAvoided), lead: fewer ? 'web searches avoided' : 'more web searches', rest: o.searchesWith + ' instead of ' + o.searchesWithout, tone: fewer ? 'brain' : 'web' });
  }
  return { questions: o.questions, lines };
}

// How many of the researched answers came after another state's rule was set aside, in words (the count itself is
// the opening's and the plain-memory tile's): "Most of them after setting aside another state's rule that matched the words".
export function asideWords(part, whole) {
  if (!(whole > 0) || !(part > 0)) return '';
  const tail = 'after setting aside another state’s rule that matched the words';
  if (whole === 1) return 'After setting aside another state’s rule that matched the words';
  const share = part >= whole ? 'All' : part * 2 === whole ? 'Half' : part * 2 > whole ? 'Most' : 'Some';
  return share + ' of them ' + tail;
}

// Each day on its own, for the day-against-day block. fromBrain counts whole and half answers
// (half says how many of them were half).
export function daysOf(days) {
  return overallOf(days).perDay.map((p, i) => ({
    label: days[i].label,
    start: isCarried(days[i].model) ? 'brain carried over' : 'brain starts empty',
    marks: days[i].model.questions.map((q) => (markOf(days[i].model, 'with', q.n) || {}).mark || 'none'),
    texts: days[i].model.questions.map((q) => q.text),
    fromBrain: p.fromBrain, half: p.half, questions: p.questions,
    cheaper: p.cheaperPct, faster: p.fasterPct,
    factsStart: p.factsStart, factsEnd: p.factsEnd,
  }));
}

// window.HabitatGrade, when the page has it (lib/grade.js): grade(runFile) per day. Any
// failure hides the right-answers parts; nothing else depends on it.
const gradeCache = new WeakMap();
function gradesFor(days) {
  const G = typeof window !== 'undefined' ? window.HabitatGrade : null;
  if (!G || typeof G.grade !== 'function') return null;
  try {
    return days.map(({ model }) => {
      if (!gradeCache.has(model.run)) gradeCache.set(model.run, G.grade(model.run));
      return gradeCache.get(model.run);
    });
  } catch (e) {
    console.warn('The accuracy check could not grade this run:', e);
    return null;
  }
}
const gradeDefinition = () => {
  const G = typeof window !== 'undefined' ? window.HabitatGrade : null;
  return G && typeof G.DEFINITION === 'string' ? G.DEFINITION : '';
};
// What a memory without Habitat's state check would have answered where With Habitat set another state's rule
// aside (js/plainmemory.js), graded by window.HabitatGrade: null without the grader, for test data, or when no
// answer set a rule aside.
function plainFor(days) {
  const G = typeof window !== 'undefined' ? window.HabitatGrade : null;
  return plainOfModels(days.map((d) => d.model), G);
}
// What each of the three numbers measures, behind its "?" (the footer says the same).
const METRIC_DEFS = {
  cost: () => 'Dollars are worked out from the tokens the API reported, at list prices, plus a fee for each web search. The same for both agents.',
  time: () => 'Each agent’s recorded time to answer, added up over the same questions. Waits for a busy API are left out for both.',
  right: gradeDefinition,
};
const METRIC_ASK = { cost: 'How dollars are measured', time: 'How time is measured', right: 'How answers are graded' };

// "Claude Sonnet 5.5" from "claude-sonnet-5-5"; any other id as it is.
export function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(String(id || ''));
  if (!m) return String(id || '');
  return 'Claude ' + m[1].charAt(0).toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] ? '.' + m[3] : '');
}
// The two agents are matched, said once where it matters: the models come from the run file's
// provenance, which the recorder (and the live engine) copy from demo/config.js MODELS.
// '' when the run does not say which models it used.
export function agentsLine(run) {
  const m = (run && run.provenance && run.provenance.models) || {};
  if (!m.research) return '';
  return 'Both agents research with ' + modelName(m.research) + ' and the same web search tool.'
    + (m.helper ? ' With Habitat also uses ' + modelName(m.helper) + ' to check its facts and fill gaps.' : '');
}

const MARK_WORDS = { brain: 'From the brain', half: 'Half from the brain', web: 'Researched', warn: 'Wrong state set aside', none: 'Not answered' };

export function createResults({ onAsk }) {
  const R = {
    run: $('res-run'), h: $('res-h'), match: $('res-match'), sub: $('res-sub'), src: $('res-src'),
    metrics: $('res-cards'), proof: $('res-proof'), under: $('res-under'), pm: $('res-pm'),
    hp: $('res-hp'), days: $('res-days'), daysH: $('days-h'), daysBox: $('res-days-grid'),
    legend: $('chart-legend'), plot: $('chart-plot'), tip: $('chart-tip'),
    side: $('res-side'),
    filters: $('res-filters'), table: $('res-table'), more: $('res-more'),
    notice: $('res-notice'), ask: $('res-ask'),
    notes: $('res-notes'), notesList: $('res-notes-list'), notesSum: $('res-notes-sum'),
  };
  const sets = { recorded: [], live: [] };
  let src = 'recorded';
  let filter = 'all';
  let showAll = false;
  let open = new Set();      // rows opened, "day:n"
  let rows = [];
  let plain = null;          // plainMemoryOf() of the days on screen, or null

  function current() { return sets[src].length ? sets[src] : sets[src === 'live' ? 'recorded' : 'live']; }

  // kind: 'recorded' | 'live'; days: [{ model, label }]
  let notes = [];
  function setRuns(kind, days, runNotes) {
    sets[kind] = days.filter((d) => d && d.model);
    if (kind === 'live') notes = Array.isArray(runNotes) ? runNotes : [];
    if (kind === 'live' && sets.live.length) src = 'live';
    if (kind === 'recorded' && !sets.live.length) src = 'recorded';
    filter = 'all'; showAll = false; open = new Set();
    draw();
  }
  function show(kind) {
    if (sets[kind] && sets[kind].length) { src = kind; draw(); }
  }

  function draw() {
    const days = current();
    if (!days.length) return;
    const kind = days === sets.live ? 'live' : 'recorded';
    R.src.hidden = !(sets.live.length && sets.recorded.length);
    for (const b of R.src.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.src === kind));
    // where these numbers come from: never a date
    clear(R.run);
    const test = days.some((d) => d.model.isMock);
    const rehearsal = days.some((d) => d.model.run.provenance.kind === 'rehearsal');
    if (test) R.run.append(el('span', { class: 'testtag', text: 'Test data' }), ' ');
    R.run.append(el('span', { class: 'rl' + (test ? '' : ' rl-src') }, kind === 'live'
      ? (test ? (rehearsal ? 'Live rehearsal against a local test API, not the real one' : 'Live mode on test data, not real') : 'Your live run · on your key')
      : (test ? 'Scripted stand-in runs, not real' : 'Recorded run · real Anthropic API calls')));
    R.h.textContent = scopeTitle(days);
    // the two agents are matched: the same research model and the same web search (never for test data)
    // said once on the screen: when the demo's own header line (#demo-match, above every step) already says it,
    // the results do not say it again
    if (R.match) {
      const line = test ? '' : agentsLine(days[0].model.run);
      const above = document.getElementById('demo-match');
      const saidAbove = !!(above && !above.hidden && above.textContent.trim() && !above.closest('[hidden]'));
      R.match.textContent = line;
      R.match.hidden = !line || saidAbove;
    }
    R.sub.textContent = resultsNote(days);
    const grades = gradesFor(days);
    const grade = grades ? gradeTotals(grades) : null;
    // the plain memory needs the grader twice (its own answers, and With Habitat's beside them): both or neither
    plain = grade && !test ? plainFor(days) : null;
    rows = rowsOf(days, grade ? grades : null, plain);
    drawMetrics(days, grade);
    drawProof(days);
    drawPlain();
    drawHappened(days);
    drawDays(days);
    drawChart(days);
    drawSide(days);
    drawFilters();
    drawRows(days);
    const notice = days.map((d) => d.model.run.notice).find(Boolean);
    R.notice.hidden = !notice;
    R.notice.textContent = notice ? notice.replace(/^Agent research from public sources\.\s*/, 'Answers are agent research from public sources. ') : '';
    // what the live engine noted along the way, said as it said it
    const showNotes = kind === 'live' && notes.length > 0;
    R.notes.hidden = !showNotes;
    if (showNotes) { clear(R.notesList); for (const t of notes) R.notesList.append(el('li', { text: t })); R.notesSum.textContent = 'Notes from the live run (' + notes.length + ')'; }
  }

  // ---- the three numbers ----------------------------------------------------------------
  function drawMetrics(days, grade) {
    clear(R.metrics);
    const list = metricsOf(days, grade).map((x) => fairAccuracy(x, rows));
    R.metrics.dataset.count = String(list.length);
    for (const x of list) {
      const card = el('article', { class: 'metric metric-' + x.key + (x.tone ? ' is-' + x.tone : '') });
      const head = el('h4', { class: 'metric-k' }, x.title);
      card.append(head);
      // how each figure is measured is one click (or a hover) away
      const words = METRIC_DEFS[x.key] ? METRIC_DEFS[x.key]() : '';
      const id = 'res-def-' + x.key;
      const def = words ? el('p', { class: 'metric-def', id, hidden: true }, words) : null;
      if (def) {
        const b = el('button', { type: 'button', class: 'info', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': METRIC_ASK[x.key], title: words }, '?');
        b.addEventListener('click', () => { const on = def.hidden; def.hidden = !on; b.setAttribute('aria-expanded', String(on)); });
        head.append(b);
      }
      if (x.key === 'right' && x.other) {
        card.append(el('p', { class: 'metric-v' }, x.value, el('span', { class: 'metric-v2' }, el('span', {}, 'vs ', el('b', { text: x.other })), el('span', { text: 'without Habitat' }))));
      } else if (x.key === 'right' && x.same) {
        // the same for both: one figure, said plainly in a neutral color
        card.append(el('p', { class: 'metric-v' }, x.value, el('span', { class: 'metric-v2 is-same', text: x.same })));
      } else {
        card.append(el('p', { class: 'metric-v', text: x.value }));
      }
      // With Habitat against Without Habitat, as two bars on one scale
      if (x.bars && x.bars.length) {
        const bars = el('div', { class: 'metric-s mbars' });
        for (const b of x.bars) {
          const track = el('span', { class: 'mb-track', 'aria-hidden': 'true' }, el('i'));
          track.firstChild.style.width = (Math.max(0, Math.min(1, b.frac)) * 100).toFixed(1) + '%';
          bars.append(el('p', { class: 'mb mb-' + b.who }, el('span', { class: 'mb-name', text: b.who === 'with' ? 'With Habitat' : 'Without' }), track, el('b', { text: b.text })));
        }
        card.append(bars);
        if (x.scope) card.append(el('p', { class: 'metric-note', text: 'On' + x.scope.replace(/^ \(the /, ' the ').replace(/\)$/, '') + '.' }));
      } else card.append(el('p', { class: 'metric-s', text: x.line[0] }));
      if (x.note) {
        // the answers behind the figure are one click away: the note opens them in the table
        const n = rows.filter((r) => r.grade && (incomplete(r.grade.with) || incomplete(r.grade.without))).length;
        if (x.key === 'right' && n) {
          const b = el('button', { type: 'button', class: 'linknote', title: 'Show ' + plural(n, 'this answer', 'these ' + n + ' answers') + ' with the grader’s reason' }, el('span', { class: 'metric-note', text: x.note }), el('span', { class: 'ln-go', text: ' Show ' + plural(n, 'it', 'them') + ' →' }));
          b.addEventListener('click', () => showIncomplete());
          card.append(b);
        } else card.append(el('p', { class: 'metric-note', text: x.note }));
      }
      if (def) card.append(def);
      R.metrics.append(card);
    }
  }

  // The answers behind the accuracy figure: the table filtered to them, each opened with the
  // grader's reason, and scrolled into view.
  function showIncomplete() {
    const list = applyFilter(rows, 'incomplete');
    for (const r of list) open.add(r.day + ':' + r.n);
    pick('incomplete', { keepOpen: true });
    const box = R.filters.closest('.every') || R.table;
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Under the numbers, or, when there are only two (no accuracy check on this page), in the third
  // column beside them so the row is never half empty.
  function drawProof(days) {
    clear(R.proof);
    const beside = R.metrics.dataset.count === '2';
    const box = beside ? el('div', { class: 'metric-proof' }) : R.proof;
    R.proof.hidden = beside;
    if (beside) R.metrics.append(box);
    for (const p of proofOf(days, rows)) {
      // the ones that differed are a note, not an error, and one click away in the table
      const cls = 'pf' + (p.note ? ' is-note' : p.ok ? ' is-ok' : ' is-flag');
      if (p.filter) {
        const b = el('button', { type: 'button', class: cls + ' pf-link' }, el('i', { 'aria-hidden': 'true' }), el('span', { class: 'pf-t' }, p.text), el('span', { class: 'ln-go', 'aria-hidden': 'true', text: ' →' }));
        b.addEventListener('click', () => {
          pick(p.filter);
          const where = R.filters.closest('.every');
          if (where && where.scrollIntoView) where.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        box.append(b);
      } else box.append(el('span', { class: cls }, el('i', { 'aria-hidden': 'true' }), el('span', { class: 'pf-t' }, p.text)));
    }
  }

  // ---- right under the accuracy card: what a memory without the state check would have answered ----------
  // Where another state's rule matched the words, With Habitat's wrong answers against the plain memory's, both
  // graded by the same code; the line under them says what the what-if is, and the link opens the plain memory's
  // wrong answers in the table. Hidden without the grader, for test data, and when nothing was set aside.
  function drawPlain() {
    clear(R.pm);
    const t = plainTileOf(rows, plain);
    R.pm.hidden = !t;
    R.under.classList.toggle('has-pm', !!t);
    R.under.hidden = R.proof.hidden && !t;
    if (!t) return;
    const sentence = plainCaption(plain);
    // the measured figure (With Habitat, solid) beside the what-if (plain memory, dashed and labeled), and the
    // what-if said in words right under them, on screen, never only behind a "?"
    const stat = (cls, who, tag, n, unit) => el('p', { class: 'pmt-s ' + cls },
      el('span', { class: 'pmt-who' }, who, tag ? el('span', { class: 'pmt-tag', text: tag }) : null), ' ',
      el('span', { class: 'pmt-v' }, el('b', { text: String(n) }), unit));
    R.pm.append(
      el('h4', { class: 'pmt-k', id: 'res-pm-h' }, el('i', { 'aria-hidden': 'true' }),
        el('span', {}, el('b', { text: String(t.moments) }), ' wrong-state ' + plural(t.moments, 'match', 'matches'))),
      // the same count for both is said once, in a neutral color, never "0 wrong" against "0 wrong"
      t.even
        ? el('div', { class: 'pmt-row is-even' }, stat('pmt-e', 'With Habitat, and plain memory as a what-if', '', t.withWrong, ' wrong each'))
        : el('div', { class: 'pmt-row' },
          stat('pmt-w', 'With Habitat', 'measured', t.withWrong, ' wrong'),
          stat('pmt-p', 'Plain memory', 'what-if', t.plainWrong, ' would be wrong')),
      el('p', { class: 'pmt-cap', id: 'res-pm-cap', text: sentence }));
    if (t.plainWrong) {
      const go = el('button', { type: 'button', class: 'linknote pmt-go', title: 'Show ' + plural(t.plainWrong, 'this answer', 'these ' + t.plainWrong + ' answers') + ': the fact it would have served, and the grader’s reason' },
        el('span', { class: 'ln-go', text: 'Show ' + plural(t.plainWrong, 'it', 'them') + ' →' }));
      go.addEventListener('click', () => showPlain());
      R.pm.append(go);
    }
  }

  // The plain memory's wrong answers: the table filtered to them, the first one opened, scrolled into view.
  function showPlain() {
    const list = applyFilter(rows, 'plain');
    if (list[0]) open.add(list[0].day + ':' + list[0].n);
    pick('plain', { keepOpen: true });
    const box = R.filters.closest('.every') || R.table;
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---- what happened --------------------------------------------------------------------
  function drawHappened(days) {
    const h = happenedOf(days);
    clear(R.hp);
    for (const l of h.lines) {
      const rest = l.rest;
      R.hp.append(el('li', { class: 'hp-' + l.tone },
        el('b', { class: 'hp-n', text: String(l.n) }),
        el('span', { class: 'hp-t' }, el('span', { class: 'hp-lead', text: l.lead }), l.rest ? el('span', { class: 'hp-rest' }, rest) : null)));
    }
  }

  // ---- day one against day two ----------------------------------------------------------
  function drawDays(days) {
    const list = daysOf(days);
    R.daysH.textContent = list.length > 1 ? list.map((d, i) => (i ? d.label.toLowerCase() : d.label)).join(' against ') : list[0].label + ', question by question';
    clear(R.daysBox);
    for (const d of list) {
      const strip = el('ol', { class: 'mini', 'aria-label': d.label + ': how With Habitat answered each question' });
      strip.style.setProperty('--n', String(d.marks.length));
      d.marks.forEach((k, i) => strip.append(el('li', { class: 'm-' + k, title: 'Q' + (i + 1) + ' · ' + (MARK_WORDS[k] || '') + ' · ' + d.texts[i] })));
      const stat = (v, k, tone) => el('p', { class: 'ds' + (tone ? ' is-' + tone : '') }, el('b', { text: v }), el('span', { text: k }));
      d.cheaper = isNum(d.cheaper) ? d.cheaper : null;
      R.daysBox.append(el('div', { class: 'day' },
        el('p', { class: 'day-l' }, el('b', { text: d.label }), el('span', { text: d.start })),
        strip,
        el('div', { class: 'day-stats' },
          stat(d.fromBrain + '/' + d.questions, 'from the brain' + (d.half ? ' · ' + d.half + ' half' : ''), 'brain'),
          stat(d.cheaper === null ? '—' : pctWhole(d.cheaper), d.cheaper !== null && d.cheaper < 0 ? 'more expensive' : 'cheaper', d.cheaper !== null && d.cheaper < 0 ? 'loss' : 'win'),
          stat(isNum(d.faster) ? pctWhole(d.faster) : '—', isNum(d.faster) && d.faster < 0 ? 'slower' : 'faster', isNum(d.faster) && d.faster < 0 ? 'loss' : 'win'),
          stat(d.factsStart + ' → ' + d.factsEnd, 'facts in the brain', ''))));
    }
    R.days.classList.toggle('is-one', list.length < 2);
  }

  // ---- per reused answer, and the exact-wording cache ------------------------------------
  function drawSide(days) {
    clear(R.side);
    const r = reuseOf(days);
    if (r.n) {
      // what one answer from the brain cost, against researching it again; two significant digits, so
      // the two figures shown divide as they should (no multiple: it would only compete with the headline)
      R.side.append(el('div', { class: 'rtile rtile-reuse' },
        el('p', { class: 'rtile-k', text: 'One full answer from the brain' }),
        el('p', { class: 'rtile-v' }, r.free ? 'Free' : usdFine(r.reuseUsd), r.free ? null : el('span', { text: ' on average' })),
        el('p', { class: 'rtile-s' }, r.free ? 'No model call, against ' : 'Against ', el('b', { text: usdFine(r.researchUsd) }), ' to research it again')));
    }
    const c = cacheOf(days);
    if (isNum(c.cachePct) && isNum(c.habitatPct)) {
      // in dollars saved: the percent is the headline's, shown once at the top (no number in three places)
      const bar = (cls, name, usd, words) => el('div', { class: 'cb ' + cls },
        el('p', { class: 'cb-l' }, el('span', { text: name }), el('b', { text: usd < 0 ? usdCard(-usd) + ' more' : usdCard(usd) })),
        el('p', { class: 'cb-track', 'aria-hidden': 'true' }, el('i')),
        words ? el('p', { class: 'cb-s', text: words }) : null);
      const a = bar('cb-cache', 'A cache of exact wording', c.cacheUsd, 'A cache catches only the ' + c.repeats + ' ' + plural(c.repeats, 'question', 'questions') + ' asked before word for word.');
      const b = bar('cb-hab', 'Habitat', c.habitatUsd, '');
      a.querySelector('.cb-track i').style.width = Math.max(0, Math.min(100, c.cachePct)).toFixed(1) + '%';
      b.querySelector('.cb-track i').style.width = Math.max(0, Math.min(100, c.habitatPct)).toFixed(1) + '%';
      R.side.append(el('div', { class: 'rtile rtile-cache' }, el('p', { class: 'rtile-k', text: 'Spend saved, against a cache of exact wording' }), b, a));
    }
  }

  // ---- the table of every question --------------------------------------------------------
  // A filter change closes the rows opened under the last one; the links that open rows on purpose
  // ("Show them" under the accuracy card and under the plain-memory figures) keep the ones they opened.
  function pick(id, { keepOpen = false } = {}) {
    if (!keepOpen) open = new Set();
    filter = id;
    showAll = filter !== 'all';
    drawFilters();
    drawRows(current());
  }
  // Two rows: the split (All, From the brain, Researched: the last two add up to All) and, apart from it, the
  // views that overlap it ("Show only"), so no one adds the counts up to more than the questions asked.
  function drawFilters() {
    clear(R.filters);
    const list = filtersOf(rows);
    const button = (f) => {
      const count = f.group === 'split' ? el('span', { class: 'fc', text: String(f.count) }) : null;
      const b = el('button', { type: 'button', class: 'fl-' + f.id + (f.parent ? ' fl-sub' : ''), 'aria-pressed': String(f.id === filter), 'aria-label': f.words + ', ' + f.count + ' ' + plural(f.count, 'question', 'questions') }, f.words, count);
      b.addEventListener('click', () => pick(f.id));
      return b;
    };
    const split = list.filter((f) => f.group === 'split');
    const only = list.filter((f) => f.group !== 'split');
    R.filters.append(el('div', { class: 'fl-row fl-split', role: 'group', 'aria-label': 'Every question, split by how With Habitat answered' }, split.map(button)));
    if (only.length) R.filters.append(el('div', { class: 'fl-row fl-only', role: 'group', 'aria-label': 'Show only' }, el('span', { class: 'fl-k', 'aria-hidden': 'true', text: 'Show only' }), only.map(button)));
  }
  function drawRows(days) {
    const list = applyFilter(rows, filter);
    const shown = showAll ? list : list.slice(0, FIRST_ROWS);
    renderRows(R.table, shown, {
      days, open,
      groups: days.length > 1,
      // the plain memory's wrong answers: each row says what it would have served, against With Habitat's answer
      plain: filter === 'plain',
      onToggle: (key) => { if (open.has(key)) open.delete(key); else open.add(key); },
    });
    R.more.hidden = shown.length >= list.length;
    R.more.textContent = 'Show all ' + list.length;
  }
  R.more.addEventListener('click', () => { showAll = true; drawRows(current()); });

  // ---- the chart: both agents' spend, added up question by question -------------------------
  let chartDays = null;
  let tipIndex = -1;
  function drawChart(days) {
    chartDays = days;
    clear(R.legend);
    R.legend.append(
      el('li', { class: 'lg-wo' }, el('i', { 'aria-hidden': 'true' }), 'Without Habitat'),
      el('li', { class: 'lg-w' }, el('i', { 'aria-hidden': 'true' }), 'With Habitat'));
    plot();
  }
  function plot() {
    const days = chartDays;
    clear(R.plot);
    R.tip.hidden = true;
    if (!days) return;
    const rows2 = seriesOf(days);
    const W = Math.max(280, R.plot.clientWidth || 640);
    const H = Math.max(180, R.plot.clientHeight || 260);
    const narrow = W < 520;
    const padL = narrow ? 44 : 52;
    const padR = narrow ? 16 : 120;
    const padT = days.length > 1 ? 26 : 12;
    const padB = 28;
    const max = Math.max(1e-6, ...rows2.map((r) => Math.max(r.without || 0, r.with || 0)));
    const ticks = usdTicks(max);
    const top = ticks[ticks.length - 1] || max;
    const x = (i) => padL + (rows2.length > 1 ? (i / (rows2.length - 1)) * (W - padL - padR) : (W - padL - padR) / 2);
    const y = (v) => padT + (1 - v / top) * (H - padT - padB);
    const mk = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
    const svg = mk('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, class: 'chart-svg', tabindex: 0, role: 'img' });
    const last = (k) => { for (let i = rows2.length - 1; i >= 0; i--) if (rows2[i][k] !== null) return i; return -1; };
    const lw = last('with');
    const lwo = last('without');
    svg.setAttribute('aria-label', 'Cost as questions accumulate. Without Habitat: ' + (lwo >= 0 ? usdCard(rows2[lwo].without) : 'no answers') + ' after ' + (lwo + 1) + ' questions. With Habitat: ' + (lw >= 0 ? usdCard(rows2[lw].with) : 'no answers') + ' after ' + (lw + 1) + '. Use the arrow keys to read each question.');
    for (const t of ticks) {
      svg.append(mk('line', { x1: padL, x2: W - padR, y1: y(t), y2: y(t), class: 'grid' }));
      const tx = mk('text', { x: padL - 10, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' });
      tx.textContent = t === 0 ? '$0' : '$' + (t < 0.1 ? t.toFixed(t < 0.01 ? 3 : 2) : t.toFixed(2));
      svg.append(tx);
    }
    // the days: a line where the next one starts, and each day's name over its part
    const starts = rows2.map((r, i) => (i === 0 || r.day !== rows2[i - 1].day ? i : -1)).filter((i) => i >= 0);
    if (days.length > 1) {
      starts.forEach((i, k) => {
        if (k > 0) svg.append(mk('line', { x1: (x(i) + x(i - 1)) / 2, x2: (x(i) + x(i - 1)) / 2, y1: padT - 18, y2: H - padB, class: 'daysep' }));
        const tx = mk('text', { x: (k > 0 ? (x(i) + x(i - 1)) / 2 : padL) + 8, y: padT - 8, class: 'dayl' });
        tx.textContent = days[k].label;
        svg.append(tx);
      });
    }
    // x ticks: each day's 1, 10, 20 ... (every other one when narrow)
    rows2.forEach((r, i) => {
      if (!(r.n === 1 || r.n % (narrow && rows2.length > 20 ? 20 : 10) === 0)) return;
      // a later day starts where its name is written: its "1" would sit on the last day's end
      if (r.n === 1 && i > 0) return;
      const tx = mk('text', { x: x(i), y: H - 8, class: 'tick', 'text-anchor': 'middle' });
      tx.textContent = (i === 0 ? 'Q' : '') + r.n;
      svg.append(tx);
    });
    // the gap: what Habitat saved
    const both = rows2.map((r, i) => ({ r, i })).filter((p) => p.r.with !== null && p.r.without !== null);
    if (both.length > 1) {
      const d = both.map((p, k) => (k ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.r.without).toFixed(1)).join(' ')
        + ' ' + both.slice().reverse().map((p) => 'L' + x(p.i).toFixed(1) + ',' + y(p.r.with).toFixed(1)).join(' ') + ' Z';
      svg.append(mk('path', { d, class: 'gap' }));
    }
    const line = (k, cls) => {
      const pts = rows2.map((r, i) => (r[k] === null ? null : [x(i), y(r[k])])).filter(Boolean);
      if (!pts.length) return;
      svg.append(mk('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), class: 'ln ' + cls }));
    };
    line('without', 'ln-wo');
    line('with', 'ln-w');
    const ends = [];
    if (lwo >= 0) ends.push({ i: lwo, v: rows2[lwo].without, cls: 'wo', name: 'Without' });
    if (lw >= 0) ends.push({ i: lw, v: rows2[lw].with, cls: 'w', name: 'With Habitat' });
    for (const e of ends) svg.append(mk('circle', { cx: x(e.i), cy: y(e.v), r: 5, class: 'dot dot-' + e.cls }));
    if (!narrow && ends.length) {
      const ys = ends.map((e) => y(e.v));
      if (ends.length === 2 && Math.abs(ys[0] - ys[1]) < 40) {
        const mid = (ys[0] + ys[1]) / 2;
        const up = ys[0] <= ys[1] ? 0 : 1;
        ys[up] = mid - 20;
        ys[1 - up] = mid + 20;
      }
      ends.forEach((e, k) => {
        const g = mk('text', { x: x(e.i) + 12, y: ys[k] - 2, class: 'endl' });
        g.textContent = e.name;
        const v = mk('text', { x: x(e.i) + 12, y: ys[k] + 16, class: 'endv endv-' + e.cls });
        v.textContent = usdCard(e.v);
        svg.append(g, v);
      });
    }
    const cross = mk('line', { x1: 0, x2: 0, y1: padT, y2: H - padB, class: 'cross' });
    const hw = mk('circle', { r: 5, class: 'dot dot-w' });
    const hwo = mk('circle', { r: 5, class: 'dot dot-wo' });
    for (const n of [cross, hw, hwo]) n.style.visibility = 'hidden';
    svg.append(cross, hw, hwo);
    const showAt = (i) => {
      tipIndex = i;
      if (i < 0) { for (const n of [cross, hw, hwo]) n.style.visibility = 'hidden'; R.tip.hidden = true; return; }
      const r = rows2[i];
      cross.setAttribute('x1', String(x(i)));
      cross.setAttribute('x2', String(x(i)));
      cross.style.visibility = 'visible';
      const place = (dot, v) => { if (v === null) { dot.style.visibility = 'hidden'; return; } dot.setAttribute('cx', String(x(i))); dot.setAttribute('cy', String(y(v))); dot.style.visibility = 'visible'; };
      place(hw, r.with);
      place(hwo, r.without);
      clear(R.tip);
      R.tip.append(el('p', { class: 'tip-h', text: (days.length > 1 ? days[r.day].label + ', question ' : 'After question ') + r.n }));
      const row = (cls, name, total, step) => el('p', { class: 'tip-r ' + cls }, el('i', { 'aria-hidden': 'true' }), el('b', { text: total === null ? '—' : usdCard(total) }), ' ' + name + (step === null ? '' : ' (this one ' + usdCard(step) + ')'));
      R.tip.append(row('t-wo', 'without', r.without, r.withoutStep), row('t-w', 'with Habitat', r.with, r.withStep));
      R.tip.hidden = false;
      const bw = R.plot.clientWidth;
      const left = x(i) + 16 + 230 > bw ? x(i) - 16 - 230 : x(i) + 16;
      R.tip.style.left = Math.max(0, left) + R.plot.offsetLeft + 'px';
      R.tip.style.top = R.plot.offsetTop + 8 + 'px';
    };
    const nearest = (px) => {
      let best = 0;
      for (let i = 1; i < rows2.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
      return best;
    };
    svg.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(); showAt(nearest((e.clientX - b.left) * (W / b.width))); });
    svg.addEventListener('pointerleave', () => showAt(-1));
    svg.addEventListener('focus', () => showAt(tipIndex >= 0 ? tipIndex : rows2.length - 1));
    svg.addEventListener('blur', () => showAt(-1));
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); showAt(Math.min(rows2.length - 1, Math.max(0, tipIndex + 1))); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); showAt(Math.max(0, tipIndex - 1)); }
      else if (e.key === 'Escape') showAt(-1);
    });
    R.plot.append(svg);
  }
  if (window.ResizeObserver) {
    let lastW = 0;
    let lastH = 0;
    new ResizeObserver(() => {
      const w = R.plot.clientWidth;
      const h = R.plot.clientHeight;
      if (Math.abs(w - lastW) > 4 || Math.abs(h - lastH) > 4) { lastW = w; lastH = h; plot(); }
    }).observe(R.plot);
  }

  for (const b of R.src.querySelectorAll('button')) b.addEventListener('click', () => { src = b.dataset.src; filter = 'all'; showAll = false; open = new Set(); draw(); });
  R.ask.addEventListener('click', () => { if (onAsk) onAsk(); });
  // the accuracy check can arrive after the page (lib/grade.js); draw again once it has
  if (typeof window !== 'undefined' && !window.HabitatGrade) window.addEventListener('load', () => { if (window.HabitatGrade) draw(); }, { once: true });

  return { setRuns, show, draw, pick, get source() { return src; }, get days() { return current(); }, get rows() { return rows; }, get plain() { return plain; } };
}
