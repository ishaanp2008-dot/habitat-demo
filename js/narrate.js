// Pure: everything the run dashboard says and counts, worked out from the run
// file (demo/CONTRACT.md) through model.js. No DOM. Every sentence is a
// template filled with the step's own state, facts and numbers; nothing here
// is canned text that could disagree with the data.
import { stateAt, allowedCount, comparisonOf } from './model.js';
import { plural, listWords, article } from './format.js';
import { abbrOf, nameOf } from './states.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const num = (x) => (isNum(x) ? x : 0);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// ---- Number formats used on the dashboard -----------------------------------------

// $0.289 (three places), and four when the amount is under a cent but not zero.
export function money(x) {
  if (!isNum(x)) return '—';
  const sign = x < 0 ? '-' : '';
  const a = Math.abs(x);
  if (a === 0) return '$0.000';
  if (a < 0.0005) return sign + '$' + a.toFixed(5);
  if (a < 0.01) return sign + '$' + a.toFixed(4);
  return sign + '$' + a.toFixed(3);
}
// A metric tile: three places, so the numeral keeps its width.
export function moneyTile(x) {
  if (!isNum(x)) return '—';
  const a = Math.abs(x);
  if (a > 0 && a < 0.001) return (x < 0 ? '-' : '') + '<$0.001';
  return (x < 0 ? '-' : '') + '$' + a.toFixed(3);
}
// A ledger cell: three places, and "<$0.001" for a paid amount under a tenth of a cent.
export function cellMoney(x) {
  if (!isNum(x)) return '—';
  if (x > 0 && x < 0.001) return '<$0.001';
  return '$' + x.toFixed(3);
}
// 1:42.3 on an agent clock
export function clock(ms) {
  const t = Math.max(0, num(ms)) / 1000;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
// 18.8s in a ledger cell; under 0.1 s reads 0.0s
export function cellSecs(ms) {
  return isNum(ms) ? (ms / 1000).toFixed(1) + 's' : '—';
}
// In a sentence: "0.8 s", "under 0.1 s"
export function secsWords(ms) {
  if (!isNum(ms)) return 'no recorded time';
  return ms < 50 ? 'under 0.1 s' : (ms / 1000).toFixed(1) + ' s';
}
export function moneyWords(x) {
  if (!isNum(x)) return 'no recorded cost';
  if (x === 0) return 'no cost';
  return money(x);
}
export function pctWhole(x) {
  return isNum(x) ? Math.round(Math.abs(x)) + '%' : '—';
}
// The same, for a saving: only a spend of exactly nothing is 100%; one that rounds to 100% while With Habitat
// did spend something (a gate call, a few milliseconds) reads ">99%".
export function pctSaved(x, spent) {
  return isNum(x) && Math.round(Math.abs(x)) >= 100 && spent !== 0 ? '>99%' : pctWhole(x);
}

// ---- Step lookups --------------------------------------------------------------------

export function question(model, n) {
  return model.questions.find((q) => q.n === n) || null;
}
export function stateLabel(model, id) {
  if (!id || id === 'unlisted') return null;
  return nameOf(id, model.run.contexts) || id;
}
export function itemOf(model, agent, n) {
  return model.lanes[agent].items.find((i) => i.n === n) || null;
}
function refusedOwners(model, refused) {
  const ids = [...new Set((refused || []).map((r) => r.contextId).filter(Boolean))];
  return ids.map((id) => stateLabel(model, id) || 'another state');
}

// Kinds of With Habitat step, in the page's own words. Order matters: a fresh
// skip is never shown as a wrong-state moment, even if the filter listed
// lookalikes, because the brain was skipped on purpose.
export function kindOf(half) {
  if (!half || !half.outcome) return 'none';
  const o = half.outcome;
  const refused = Array.isArray(half.refused) && half.refused.length > 0;
  if (o === 'fresh_only') return 'fresh';
  if (o === 'not_reused') return 'wrong';
  if (o === 'went_out') return refused ? 'wrong' : 'web';
  if (o === 'half_on_file') return 'half';
  if (o === 'on_file') return half.tier === 'exact' ? 'exact' : 'memory';
  return 'web';
}

// One recorded step becomes one brain.play(event) for each agent (SPEC-B 6).
export function brainEvent(model, n, agent, playMs) {
  const q = question(model, n);
  const it = itemOf(model, agent, n);
  if (!q || !it || !it.reached || !it.half) return null;
  const half = it.half;
  const stateId = q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
  const base = { agent, stateId, n, factIds: [], setAsideIds: [], learnedIds: [], durationMs: playMs };
  if (agent === 'without') {
    const fresh = (itemOf(model, 'with', n) || {}).outcomeKey === 'fresh_only';
    return { ...base, type: fresh ? 'fresh' : 'web', viaWeb: num(half.searches) > 0 };
  }
  const k = kindOf(half);
  const used = Array.isArray(half.used) ? half.used.filter((id) => model.factById.has(id)) : [];
  const learned = Array.isArray(half.filed) ? half.filed.filter((id) => model.factById.has(id)) : [];
  const setAside = k === 'fresh' ? [] : (half.refused || []).map((r) => r.factId).filter((id) => model.factById.has(id));
  // outcome: the step's own outcome, so the brain counts as set aside only the not_reused moments (the hero's figure)
  const ev = { ...base, outcome: half.outcome || null, factIds: used, learnedIds: learned, setAsideIds: setAside, viaWeb: num(half.searches) > 0 };
  if (k === 'exact' || k === 'memory') ev.type = used.length >= 2 ? 'assembled' : 'memory';
  else if (k === 'half') { ev.type = 'partial'; ev.gap = half.gap && half.gap.how === 'model' ? 'model' : 'web'; }
  else if (k === 'wrong') ev.type = 'wrong_state';
  else if (k === 'fresh') ev.type = 'fresh';
  else ev.type = 'web';
  return ev;
}

// ---- The now line: one plain sentence per event --------------------------------------

// What With Habitat does on question n, as one short line (the run's focal line). The
// question itself (its number, state and words) is on the line above, so this says only
// what happened. tone: the hue of the moment.
export function withSentence(model, n) {
  const it = itemOf(model, 'with', n);
  const q = question(model, n);
  if (!it || !it.reached || !q) return null;
  const h = it.half;
  const state = stateLabel(model, q.contextId);
  const k = kindOf(h);
  const filed = Array.isArray(h.filed) ? h.filed.length : 0;
  const noSearch = num(h.searches) <= 0;
  const how = noSearch ? 'asks the research model' : 'searches the web';
  const files = filed ? ' and files ' + filed + ' ' + plural(filed, 'fact', 'facts') : '';
  if (h.status !== 'ok') return { text: 'With Habitat could not answer question ' + n + '.', tone: 'plain', k };
  if (k === 'web') {
    if (!state) return { text: 'No state named, so no brain. Habitat ' + how + '.', tone: 'web', k };
    // facts for this state filed before this step (or carried over) that did not answer it
    const had = model.run.facts.filter((f) => f.contextId === q.contextId && isNum(f.filedAtStep) && f.filedAtStep < n).length;
    const lead = had ? 'The ' + had + ' ' + state + ' ' + plural(had, 'fact', 'facts') + ' on file ' + plural(had, 'doesn’t', 'don’t') + ' cover this.' : 'Nothing on file for ' + state + ' yet.';
    return { text: lead + ' Habitat ' + how + files + '.', tone: 'web', k };
  }
  if (k === 'exact') {
    return {
      text: h.exactWording === false
        ? 'Asked before with the same key words. From the brain, no model call.'
        : 'Asked before, word for word. From the brain, no model call.',
      tone: 'brain', k,
    };
  }
  if (k === 'memory') {
    const used = (h.used || []).length;
    return { text: 'Same rule, new wording. From the brain' + (used >= 2 ? ', ' + used + ' facts,' : '') + ' in ' + secsWords(h.ms) + '.', tone: 'brain', k };
  }
  if (k === 'half') {
    const had = (h.used || []).length;
    const rest = h.gap && h.gap.how === 'model' ? 'the small model writes only the rest' : 'only the rest is looked up';
    return { text: 'Half on file: ' + had + ' ' + (state ? state + ' ' : '') + plural(had, 'fact', 'facts') + ' reused, ' + rest + '.', tone: 'half', k };
  }
  if (k === 'wrong') {
    const owners = refusedOwners(model, h.refused);
    const count = (h.refused || []).length;
    // two states are named; more are counted (the agent's chip names them all by code)
    const rule = owners.length > 2 ? owners.length + ' other states’ rules match' : listWords(owners) + ' ' + plural(count, 'rule matches', 'rules match');
    const what = owners.length ? (count === 1 ? article(rule, true) : rule) : 'A rule from another state matches';
    const where = state || 'another state';
    return { text: what + ' the words, but this is ' + where + '. The agent researches ' + where + ' instead.', tone: 'warn', k };
  }
  if (k === 'fresh') return { text: 'Asks for the latest, so the brain is skipped on purpose: fresh research.', tone: 'web', k };
  return null;
}

export function withoutSentence(model, n, searchesSoFar) {
  const it = itemOf(model, 'without', n);
  if (!it || !it.reached) return null;
  const k = num(it.half.searches);
  const state = stateLabel(model, (question(model, n) || {}).contextId);
  if (k <= 0) return { text: 'Without Habitat asks the research model again. No memory.', tone: 'web' };
  return { text: 'Without Habitat searches the web again' + (state ? ' for ' + state : '') + ': ' + searchesSoFar + ' ' + plural(searchesSoFar, 'search', 'searches') + ' so far.', tone: 'web' };
}

export function capSentence(model, agent, stopAfterN, capUsd) {
  const name = agent === 'with' ? 'With Habitat' : 'Without Habitat';
  const next = stopAfterN + 1;
  return { text: name + ' stopped at question ' + next + ': that answer would pass the $' + Number(capUsd).toFixed(2) + ' cap.', tone: 'warn' };
}

// The run's headline figures: the engine's totals when both agents answered
// everything, otherwise only the questions both answered.
// One rounding rule for every percentage on the page: worked out from the raw totals and
// rounded once, where it is shown. The run file's own cheaperPct and fasterPct are already
// rounded to one place (day two's 76.49% is stored as 76.5), so reading them would round
// twice (76.5 to 77%).
export const lessPct = (a, b) => (isNum(a) && isNum(b) && b > 0 ? (1 - a / b) * 100 : null);
export function headline(model) {
  const cmp = comparisonOf(model);
  const t = model.run.totals;
  const all = cmp.all;
  return {
    all, n: cmp.n,
    w: all ? t.with.costUsd : cmp.withUsd,
    wo: all ? t.without.costUsd : cmp.withoutUsd,
    wMs: all ? t.with.ms : cmp.withMs,
    woMs: all ? t.without.ms : cmp.withoutMs,
    // (comparisonOf's own percent is rounded to one place too: the sums are used instead)
    cheaper: all ? lessPct(t.with.costUsd, t.without.costUsd) : lessPct(cmp.withUsd, cmp.withoutUsd),
    faster: all ? lessPct(t.with.ms, t.without.ms) : lessPct(cmp.withMs, cmp.withoutMs),
  };
}
export function isCarried(model) {
  return /^carried over/.test(String((model && model.run.provenance.memoryAtStart) || ''));
}

// The last sentence. Says plainly when With Habitat cost more. other: the
// other day's run, when the page has it, for the day-two clause. boxed: the So far box beside it
// already shows the percents, so a saving is said as what the brain did instead (no number twice).
export function endSentence(model, capUsd, other, { boxed = false } = {}) {
  const h = headline(model);
  const w = h.w;
  const wo = h.wo;
  const cheaper = h.cheaper;
  const faster = h.faster;
  const scope = h.all ? '' : ' On the ' + h.n + ' ' + plural(h.n, 'question', 'questions') + ' both answered.';
  const stops = ['without', 'with'].map((a) => ({ a, ...allowedCount(model.lanes[a], capUsd) }));
  if (stops.some((s) => s.byAppliedCap)) {
    const said = (s) => (s.a === 'with' ? 'With Habitat' : 'Without Habitat') + (s.byAppliedCap ? ' stopped after ' + (s.allowed ? 'Q' + model.lanes[s.a].items[s.allowed - 1].n : 'no questions') : ' finished all ' + model.questions.length);
    return { text: 'Done, under a $' + Number(capUsd).toFixed(2) + ' cap: ' + said(stops[0]) + ', ' + said(stops[1]) + '.', tone: 'warn' };
  }
  if (!isNum(cheaper)) return { text: 'Done. There is no figure to compare.', tone: 'plain' };
  if (cheaper < 0) {
    return { text: 'Done. With Habitat spent ' + money(w) + ', more than Without at ' + money(wo) + '.' + scope, tone: 'plain' };
  }
  const fast = isNum(faster) ? (faster >= 0 ? ' and finished ' + pctSaved(faster, h.wMs) + ' faster' : ' and took ' + pctWhole(faster) + ' longer') : '';
  // a saving that rounds to 0% is said as what it is, not "0% less"
  if (Math.round(cheaper) === 0) return { text: 'Done. Both agents spent about the same, ' + money(w) + ' and ' + money(wo) + '.' + scope, tone: 'plain' };
  let tail = '';
  if (isCarried(model)) tail = boxed ? '' : ' The brain started with what day one filed.';
  else if (other && isCarried(other)) {
    // the break between the days: what day one left on the brain, and that day two starts from it
    const filed = (model.run.facts || []).filter((f) => f && Number.isInteger(f.filedAtStep) && f.filedAtStep > 0).length;
    if (filed) tail = ' The brain filed ' + filed + ' ' + plural(filed, 'fact', 'facts') + '. Day two starts from ' + (filed === 1 ? 'it.' : 'them.');
  }
  if (boxed) return { text: 'Done.' + scope + (tail || brainWords(model)), tone: 'brain' };
  return { text: 'Done. With Habitat cost ' + pctSaved(cheaper, w) + ' less' + fast + '.' + scope + tail, tone: 'brain' };
}
// What the brain did over the run, from its facts: carried over and filed here.
function brainWords(model) {
  const facts = (model.run.facts || []).filter(Boolean);
  const filed = facts.filter((f) => Number.isInteger(f.filedAtStep) && f.filedAtStep > 0).length;
  const start = facts.length - filed;
  if (isCarried(model) && start) return ' The brain started with ' + start + ' ' + plural(start, 'fact', 'facts') + ' from day one' + (filed ? ' and filed ' + filed + ' more.' : '.');
  return filed ? ' The brain filed ' + filed + ' ' + plural(filed, 'fact', 'facts') + '.' : '';
}

// ---- Agent panels ---------------------------------------------------------------------

// Web searches so far: only steps with searches > 0 count (CONTRACT R2).
export function searchesSoFar(lane, doneCount, includeCurrent) {
  const upto = includeCurrent ? doneCount + 1 : doneCount;
  return sum(lane.items.slice(0, upto).filter((i) => i.reached).map((i) => num(i.half && i.half.searches)));
}

// The chip and the words under the stats for one agent at one moment.
export function agentStatus(model, agent, st) {
  const lane = model.lanes[agent];
  if (st.phase === 'waiting') return { chip: 'Idle', tone: '', words: agent === 'with' ? 'Asks the brain first. Researches only what is missing.' : 'Researches every question. Keeps nothing.' };
  if (st.phase === 'capped') {
    return st.stopKind === 'applied'
      ? { chip: 'Stopped by the cap', tone: 'warn', words: 'Stopped after question ' + st.stopAfterN + '. The next answer would pass the cap.' }
      : { chip: 'Stopped', tone: 'warn', words: 'Stopped after question ' + st.stopAfterN + ' in the recording.' };
  }
  if (st.phase === 'done') {
    const fm = st.fromMemory;
    return { chip: 'Done', tone: '', words: agent === 'with' ? fm + ' of ' + st.total + ' answered from the brain.' : 'All ' + st.answered + ' researched on the web.' };
  }
  const it = lane.items.find((i) => i.n === st.currentN);
  const q = question(model, st.currentN);
  const state = stateLabel(model, q && q.contextId);
  const h = it.half;
  const k = num(h.searches);
  if (agent === 'without') {
    return { chip: 'On the web', tone: 'web', words: 'Researching ' + (state || 'question ' + st.currentN) + (k > 0 ? ' on the web. ' + k + ' ' + plural(k, 'search', 'searches') + ' on this one.' : ' with the model.') };
  }
  const kind = kindOf(h);
  const lookMs = phaseMs(h, /memory|Set aside|Checked/i);
  if (kind === 'exact' || kind === 'memory') return { chip: 'Checking the brain', tone: 'brain', words: 'Looking in the brain' + (state ? ' for ' + state : '') + '.' };
  if (st.currentElapsedMs < Math.max(lookMs, 1)) return { chip: 'Checking the brain', tone: 'brain', words: 'Looking in the brain' + (state ? ' for ' + state : '') + '.' };
  if (kind === 'half') return { chip: 'Half from the brain', tone: 'brain', words: 'Reused what was on file. Researching only the missing piece.' };
  if (kind === 'fresh') return { chip: 'Fresh, on purpose', tone: 'web', words: 'Skipped the brain on purpose: the question asks for the latest.' };
  return { chip: 'On the web', tone: 'web', words: 'Researching ' + (state || 'it') + (k > 0 ? ' on the web. ' + k + ' ' + plural(k, 'search', 'searches') + ' on this one.' : ' with the model.') };
}
function phaseMs(half, re) {
  const ph = Array.isArray(half.phases) ? half.phases : [];
  let t = 0;
  for (const p of ph) {
    if (!re.test(p.label || '')) break;
    t += num(p.ms);
  }
  return t;
}

// What the With Habitat chip says for a moment right after a step lands.
export function landedChip(model, n) {
  const it = itemOf(model, 'with', n);
  if (!it || !it.reached) return null;
  const k = kindOf(it.half);
  if (k === 'exact' || k === 'memory') return { chip: 'From the brain', tone: 'brain', words: 'Answered from the brain in ' + secsWords(it.ms) + ' for ' + moneyWords(it.costUsd) + '.' };
  if (k === 'half') return { chip: 'Half from the brain', tone: 'brain', words: 'Reused what was on file and researched only the missing piece, in ' + secsWords(it.ms) + '.' };
  return null;
}
export function settingAsideChip(model, n) {
  const it = itemOf(model, 'with', n);
  if (!it || kindOf(it.half) !== 'wrong') return null;
  const owners = refusedOwners(model, it.half.refused);
  const count = it.half.refused.length;
  const state = stateLabel(model, (question(model, n) || {}).contextId);
  return {
    chip: 'Setting aside ' + [...new Set(it.half.refused.map((r) => abbrOf(r.contextId)))].join(' ') + ' ' + plural(count, 'rule', 'rules'),
    tone: 'warn',
    words: listWords(owners) + ' ' + plural(count, 'matches', 'match') + ' the words but not the state. Researching ' + (state || 'it') + ' instead.',
  };
}

// The outcome chip under the With answer.
export function outcomeChip(model, n) {
  const it = itemOf(model, 'with', n);
  if (!it || !it.reached || !it.ok) return null;
  const h = it.half;
  const k = kindOf(h);
  if (k === 'exact' || k === 'memory') return { text: 'From the brain', tone: 'brain' };
  if (k === 'half') return { text: 'Half from the brain', tone: 'half' };
  if (k === 'wrong') {
    const owners = [...new Set((h.refused || []).map((r) => r.contextId))];
    const count = h.refused.length;
    return { text: 'Set aside ' + count + ' ' + (owners.length === 1 ? (stateLabel(model, owners[0]) || 'other-state') + ' ' : '') + plural(count, 'fact', 'facts'), tone: 'warn' };
  }
  if (k === 'fresh') return { text: 'Fresh research on purpose', tone: 'web' };
  return { text: 'Went to the web', tone: 'web' };
}

// The one line an agent's answer block shows while its step is still running.
export function workingLine(model, agent, n, elapsedMs) {
  const it = itemOf(model, agent, n);
  const q = question(model, n);
  const state = stateLabel(model, q && q.contextId);
  const h = (it && it.half) || {};
  const web = num(h.searches) > 0 ? 'Researching ' + (state || 'it') + ' on the web…' : 'Answering with the research model…';
  if (agent === 'without') return web;
  const k = kindOf(h);
  if (k === 'exact' || k === 'memory') return 'Checking the brain…';
  if (k === 'half') return 'Reusing what is on file. Researching only the missing piece…';
  if (k === 'fresh') return 'Researching it fresh, on purpose…';
  if (k === 'wrong') return web;
  return elapsedMs < Math.max(phaseMs(h, /memory|Set aside|Checked/i), 1) ? 'Checking the brain…' : web;
}

// The chip and words for an agent's step once it has landed.
export function landedStatus(model, agent, n) {
  const it = itemOf(model, agent, n);
  if (!it || !it.reached) return null;
  if (!it.ok) return { chip: 'Not answered', tone: '', words: 'This call failed in the recording.' };
  const state = stateLabel(model, (question(model, n) || {}).contextId);
  if (agent === 'without') return { chip: 'Answered from the web', tone: 'web', words: 'Researched ' + (state || 'it') + ' on the web in ' + secsWords(it.ms) + ' for ' + moneyWords(it.costUsd) + '.' };
  const c = landedChip(model, n);
  if (c) return c;
  const k = kindOf(it.half);
  if (k === 'wrong') return { chip: 'Researched ' + (state || 'the state asked'), tone: 'web', words: 'Set the other state’s rule aside and researched ' + (state || 'the state asked') + ' in ' + secsWords(it.ms) + '.' };
  if (k === 'fresh') return { chip: 'Fresh research, on purpose', tone: 'web', words: 'Skipped the brain on purpose and researched it in ' + secsWords(it.ms) + '.' };
  return { chip: 'Answered from the web', tone: 'web', words: 'Researched ' + (state || 'it') + ' in ' + secsWords(it.ms) + ' for ' + moneyWords(it.costUsd) + ', then filed what it found.' };
}

// The words after the domain in a With Habitat source line: where the answer came from.
export function basisTail(model, agent, n) {
  const it = itemOf(model, agent, n);
  if (!it || !it.reached) return '';
  const h = it.half || {};
  const plain = basisWords(h.sourcesBasis);
  if (agent === 'without') return plain;
  const k = kindOf(h);
  const step = model.stepByN && model.stepByN.get(n);
  const chk = step && step.check;
  const checked = chk && chk.agrees === true ? ', checked against fresh research: agrees' : chk && chk.agrees === false ? ', checked against fresh research: did not match' : '';
  if (k === 'exact' || k === 'memory') return 'from the brain' + checked;
  if (k === 'half') return 'half from the brain, the rest researched';
  if (k === 'wrong') { const oc = outcomeChip(model, n); return 'researched fresh' + (oc ? '; ' + oc.text.charAt(0).toLowerCase() + oc.text.slice(1) : ''); }
  if (k === 'fresh') return plain + ', fresh on purpose';
  return plain;
}

export function basisWords(basis) {
  if (basis === 'cited') return 'Cited by the answer';
  if (basis === 'returned') return 'Pages the search returned';
  if (basis === 'memory') return 'Sources of the facts used';
  return 'Pages listed with the answer';
}

// The source line under an answer: the first domain, how many more, and the basis words.
export function sourceLine(half) {
  const src = Array.isArray(half && half.sources) ? half.sources : [];
  const domains = [...new Set(src.map((s) => s.domain || s.title).filter(Boolean))];
  if (!domains.length) return null;
  return { domain: domains[0], more: domains.length - 1, basis: basisWords(half.sourcesBasis), url: src[0].url || null };
}

// ---- The ledger -----------------------------------------------------------------------

// The mark beside an agent's cell: web, brain, half, set aside, fresh.
export function markOf(model, agent, n) {
  const it = itemOf(model, agent, n);
  if (!it || !it.reached) return null;
  if (!it.ok) return { mark: 'none', words: 'not answered' };
  if (agent === 'without') return { mark: 'web', words: 'web' };
  const k = kindOf(it.half);
  if (k === 'exact' || k === 'memory') return { mark: 'brain', words: 'brain' };
  if (k === 'half') return { mark: 'half', words: 'half' };
  if (k === 'wrong') {
    const owners = [...new Set((it.half.refused || []).map((r) => r.contextId))];
    return { mark: 'warn', words: owners.length === 1 ? 'set aside ' + abbrOf(owners[0]) : 'set aside' };
  }
  if (k === 'fresh') return { mark: 'web', words: 'fresh' };
  return { mark: 'web', words: 'web' };
}

// ---- Metrics at one moment ------------------------------------------------------------

// st: { without, with } from stateAt for each lane at the same moment.
export function metricsAt(model, st, { includeCurrent = true } = {}) {
  const total = model.questions.length;
  const doneN = (agent) => new Set(model.lanes[agent].items.slice(0, st[agent].doneCount).filter((i) => i.ok).map((i) => i.n));
  const wo = doneN('without');
  const w = doneN('with');
  const both = [...w].filter((n) => wo.has(n));
  const pair = (agent, key) => sum(both.map((n) => num(itemOf(model, agent, n)[key])));
  const woUsd = pair('without', 'costUsd');
  const wUsd = pair('with', 'costUsd');
  const woMs = pair('without', 'ms');
  const wMs = pair('with', 'ms');
  const withItems = model.lanes.with.items.slice(0, st.with.doneCount).filter((i) => i.ok);
  const onFile = withItems.filter((i) => i.outcomeKey === 'on_file').length;
  const half = withItems.filter((i) => i.outcomeKey === 'half_on_file').length;
  const cur = st.with.phase === 'working' ? model.lanes.with.items[st.with.doneCount] : null;
  const wrongItems = withItems.filter((i) => kindOf(i.half) === 'wrong');
  if (includeCurrent && cur && cur.reached && kindOf(cur.half) === 'wrong') wrongItems.push(cur);
  const setAside = sum(wrongItems.map((i) => i.half.refused.length));
  const lastWrong = wrongItems[wrongItems.length - 1] || null;
  let setAsideCaption = 'none yet';
  if (lastWrong) {
    // short enough for the tile at 1280: "TX rules, FL claim" (the count is the big number)
    const ownerIds = [...new Set(lastWrong.half.refused.map((r) => r.contextId).filter(Boolean))];
    const c = lastWrong.half.refused.length;
    const askedId = (question(model, lastWrong.n) || {}).contextId;
    const asked = askedId && askedId !== 'unlisted' ? abbrOf(askedId) : 'another state';
    setAsideCaption = ownerIds.map(abbrOf).join(', ') + ' ' + plural(c, 'rule', 'rules') + ' kept off a ' + asked + ' question';
  }
  const avg = (agent) => {
    const items = model.lanes[agent].items.slice(0, st[agent].doneCount).filter((i) => i.ok);
    return items.length ? sum(items.map((i) => i.costUsd)) / items.length : null;
  };
  const facts = visibleFactIds(model, st.with.doneCount);
  const states = new Set(facts.map((id) => model.factById.get(id).contextId));
  return {
    total,
    compared: both.length,
    savedUsd: woUsd - wUsd,
    savedPct: woUsd > 0 ? (1 - wUsd / woUsd) * 100 : null,
    savedMs: woMs - wMs,
    fasterPct: woMs > 0 ? (1 - wMs / woMs) * 100 : null,
    // what each agent spent on the questions both answered (So far never says 100% for a paid answer)
    withUsd: wUsd, withoutUsd: woUsd, withMs: wMs, withoutMs: woMs,
    fromBrain: onFile + half,
    onFile, half,
    withDone: withItems.length,
    facts: facts.length,
    factStates: states.size,
    setAside, setAsideCaption,
    perQ: { without: avg('without'), with: avg('with') },
  };
}

// Whether With Habitat is ahead on money (and on time) yet: only once an
// answer came from the brain and the compared spend is lower. Before that the
// tiles show a neutral line instead of a small negative figure.
export function aheadOn(x) {
  return { money: x.fromBrain > 0 && x.savedUsd > 0, time: x.fromBrain > 0 && x.savedMs > 50 };
}
export function notAheadWords(x, what) {
  if (x.compared === 0) return x.facts === 0 ? 'Nothing compared yet. The brain is still empty.' : 'Nothing compared yet.';
  const behind = what === 'time' ? -x.savedMs : -x.savedUsd;
  const even = what === 'time' ? behind < 1000 : behind < 0.0095;
  const lead = even ? 'About even so far.' : 'Behind by ' + (what === 'time' ? secsWords(behind) : money(behind)) + ' so far.';
  return lead + (x.facts === 0 ? ' The brain is still empty.' : x.fromBrain === 0 ? ' No answer from the brain yet.' : '');
}

// Facts on the brain after With Habitat has landed `withDone` steps: those on
// file from the start, plus what each landed step filed.
export function visibleFactIds(model, withDone) {
  const landed = new Set(model.lanes.with.items.slice(0, withDone).filter((i) => i.reached).map((i) => i.n));
  return model.run.facts.filter((f) => !isNum(f.filedAtStep) || f.filedAtStep === 0 || landed.has(f.filedAtStep)).map((f) => f.id);
}

// The final numbers for one run (the results screen), from the same functions.
export function finalMetrics(model) {
  const st = { without: stateAt(model.lanes.without, Infinity, null), with: stateAt(model.lanes.with, Infinity, null) };
  return metricsAt(model, st);
}

// Where each agent stands at simMs under a cap.
export function statesAt(model, simMs, capUsd) {
  return { without: stateAt(model.lanes.without, simMs, capUsd), with: stateAt(model.lanes.with, simMs, capUsd) };
}

// "On day two, Habitat matched ..." from the run's own counts (no "cache" on screen).
export function notACache(model, when) {
  const t = model.run.totals || {};
  const items = model.lanes.with.items.filter((i) => i.reached && i.ok);
  const gate = isNum(t.with && t.with.gateMatches) ? t.with.gateMatches : items.filter((i) => i.half.tier === 'gate').length;
  const wrong = items.filter((i) => kindOf(i.half) === 'wrong');
  const k = sum(wrong.map((i) => i.half.refused.length));
  const parts = [];
  if (gate) parts.push('Habitat matched ' + gate + ' reworded ' + plural(gate, 'question', 'questions') + ' to the right facts');
  if (k) parts.push('set aside ' + k + ' ' + plural(k, 'fact', 'facts') + ' whose words matched but whose state did not');
  if (!parts.length) return null;
  const s = parts.join(', and ');
  return (when ? when + ', ' : '') + s + '.';
}
