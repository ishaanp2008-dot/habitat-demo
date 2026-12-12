// Step 1, "Choose how to run". First the live run on the visitor's own key,
// by default "today's questions, with yesterday's brain": the second day's
// questions, starting from the brain the recorded first day built. Then the
// recorded run. Starting from an empty brain is the small option. Both agents
// run in this browser through window.HabitatLive (public/demo/lib/live.js),
// which calls api.anthropic.com with the visitor's key. The key lives in this
// module's memory only: it is never stored, logged or put in a URL, and
// "Forget key" drops it. The estimate comes from what the recording measured
// on the same questions with the same kind of brain. No date is shown.
import { $, el, clear, icon } from './dom.js';
import { plural } from './format.js';
import { nameOf } from './states.js';
import { isCarried, headline, pctWhole } from './narrate.js';
import { watchSeconds } from './dash.js';
import { provedOf, agentsLine } from './results.js';

const LABEL = { 'day2-quick': 'Quick', day2: 'Full day', quick: 'Quick', day1: 'Full day' };
// The live sets by brain and size: 'day1' carries a first day's brain over, 'empty' starts empty.
const SET_OF = { day1: { quick: 'day2-quick', full: 'day2' }, empty: { quick: 'quick', full: 'day1' } };
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// The live mode runs on Anthropic's API only. What the key field says while idle, and the one sentence for a
// key from another provider, said before any call.
export const KEY_HINT = 'Needs an Anthropic API key (starts with sk-ant-).';
export const NOT_ANTHROPIC = 'This demo runs on Anthropic’s API. Paste an Anthropic key: it starts with sk-ant-.';
// 'empty' | 'anthropic' | 'other'. A key still being typed ("sk-a") is not flagged; one that cannot become an
// Anthropic key ("sk-proj-…", "sk-…" with no "ant-", anything else) is.
export function keyKind(value) {
  const k = String(value == null ? '' : value).trim();
  if (!k) return 'empty';
  if (/^sk-ant-/.test(k)) return 'anthropic';
  return 'sk-ant-'.startsWith(k) ? 'empty' : 'other';
}

function waitForLive(ms) {
  if (window.HabitatLive) return Promise.resolve(window.HabitatLive);
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (window.HabitatLive) return resolve(window.HabitatLive);
      if (performance.now() - t0 > ms) return resolve(null);
      setTimeout(tick, 80);
    };
    tick();
  });
}

// sets() may be a list or a map; each set has an id, a size and maybe its questions
// (as "list" once the engine has loaded, or as "questions"). brain: 'day1' when it
// carries a first day's brain over (it then needs one), 'empty' when it starts empty.
export function normSets(raw) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.entries(raw).map(([id, v]) => ({ id, ...(v || {}) })) : [];
  return list.map((s) => {
    const id = s.id || s.set || s.name;
    const qs = Array.isArray(s.list) ? s.list : Array.isArray(s.questions) ? s.questions : null;
    const count = qs ? qs.length : Number(s.questions || s.count || s.size || s.n) || null;
    const after = s.needs || s.after || s.requires || (id === 'day2' || id === 'day2-quick' ? 'day1' : null);
    return { id, label: LABEL[id] || s.label || s.title || id, count, questions: qs, capUsd: isNum(s.capUsd) ? s.capUsd : null, after, brain: s.brain || (after ? 'day1' : 'empty'), isDefault: !!s.isDefault };
  }).filter((s) => s.id);
}

// "$0.31", "$1.50", "$0.004"
function usd(x) { return isNum(x) ? '$' + (x > 0 && x < 0.01 ? x.toFixed(3) : x.toFixed(2)) : '—'; }

// What checkKey() answered: true, { ok }, { valid }, or an object with an error.
export function keyAccepted(res) {
  if (res === true) return true;
  if (!res || typeof res !== 'object') return false;
  if (res.ok === true || res.valid === true) return true;
  if (res.ok === false || res.valid === false || res.error) return false;
  return true;
}
function minutes(lo, hi) {
  if (!isNum(lo) && !isNum(hi)) return null;
  const a = Math.max(1, Math.round(isNum(lo) ? lo : hi));
  const b = Math.max(a, Math.round(isNum(hi) ? hi : lo));
  return a === b ? 'about ' + a + ' ' + plural(a, 'minute', 'minutes') : a + ' to ' + b + ' minutes';
}

// The estimate, in one sentence, from HabitatLive.estimate() (said to screen readers).
export function estimateWords(e) {
  if (!e) return '';
  const time = minutes(e.minutesLow, e.minutesHigh);
  const money = isNum(e.usdLow) || isNum(e.usdHigh) ? (isNum(e.usdLow) && isNum(e.usdHigh) && Math.abs(e.usdHigh - e.usdLow) >= 0.005 ? usd(e.usdLow) + ' to ' + usd(e.usdHigh) : 'about ' + usd(isNum(e.usdHigh) ? e.usdHigh : e.usdLow)) : null;
  const parts = [];
  if (time) parts.push(time.charAt(0).toUpperCase() + time.slice(1));
  if (money) parts.push((parts.length ? '' : 'About ') + money + ' on your key');
  let s = parts.join(' and ') + (parts.length ? '.' : '');
  if (isNum(e.capUsd)) s += (s ? ' ' : '') + 'It stops itself at ' + usd(e.capUsd) + '.';
  return s;
}

// The estimate as three numbers: what it costs on the key, how long it takes, the cap.
export function estimateTiles(e) {
  if (!e) return [];
  const out = [];
  if (isNum(e.usdLow) && isNum(e.usdHigh)) out.push({ key: 'usd', value: Math.abs(e.usdHigh - e.usdLow) >= 0.005 ? usd(e.usdLow) + '–' + usd(e.usdHigh).slice(1) : usd(e.usdHigh), label: 'on your key' });
  if (isNum(e.minutesLow) || isNum(e.minutesHigh)) {
    const a = Math.max(1, Math.round(isNum(e.minutesLow) ? e.minutesLow : e.minutesHigh));
    const b = Math.max(a, Math.round(isNum(e.minutesHigh) ? e.minutesHigh : e.minutesLow));
    out.push({ key: 'time', value: (a === b ? a : a + '–' + b) + ' min', label: 'to run' });
  }
  if (isNum(e.capUsd)) out.push({ key: 'cap', value: usd(e.capUsd), label: 'hard cap' });
  return out;
}

// Where the estimate comes from, in one line. With a recording on the same questions
// and brain: how many of them its brain answered.
export function basisLine(e) {
  if (!e) return '';
  const x = e.expected;
  if (x && isNum(x.fromBrain) && isNum(e.questions)) return 'Estimated from the recording, where ' + x.fromBrain + ' of these ' + e.questions + ' came from the brain.';
  return /^No recorded run/.test(String(e.basis || '')) ? 'Estimated from Anthropic’s prices, with no recording of these questions to go by.' : '';
}

// The line under the live option's title: what the brain starts with.
export function brainWords(brain, facts) {
  // one line, so the key field and "Run it live" fit on a laptop's first screen
  if (brain === 'day1') return isNum(facts) && facts > 0 ? ['Starts with the ', String(facts) + ' ' + plural(facts, 'fact', 'facts'), ' filed on day one of the recorded run.'] : ['Starts with what was filed on day one of the recorded run.'];
  return ['Starts empty and fills up as the agents work.'];
}

// The recorded option: one plain line per day, what that day is and its own result, from the run file
// (narrate.headline: the step sums, one rounding rule). No date.
// [{ day: 'Day one', what: 'The brain starts empty and fills as the agents work.', result: '60% cheaper, 54% faster' }, ...]
export function recordedDays(models) {
  return models.map((m) => {
    const h = headline(m);
    const result = [
      isNum(h.cheaper) && Math.round(h.cheaper) > 0 ? pctWhole(h.cheaper) + ' cheaper' : null,
      isNum(h.faster) && Math.round(h.faster) > 0 ? pctWhole(h.faster) + ' faster' : null,
    ].filter(Boolean).join(', ');
    return isCarried(m)
      ? { day: 'Day two', what: 'The same team the next day. The brain remembers what day one filed.', result }
      : { day: 'Day one', what: 'The brain starts empty and fills as the agents work.', result };
  });
}
// The start screen's first line: what the recorded run measured over every day together
// (results.provedOf: cheaper, faster, accurate), so the result is known before anything is
// chosen. Test data says so and is never shown as real.
export function provedLabel(n, days, test) {
  return (test ? 'Test data · ' : 'Recorded result · ') + (days === 2 ? 'both days, ' : '') + n + ' claims ' + plural(n, 'question', 'questions');
}
function fillProved(days) {
  const box = $('proved');
  if (!box) return;
  const p = provedOf(days);
  const test = days.some((d) => d.model.isMock);
  box.hidden = !p.items.length;
  box.classList.toggle('is-test', test);
  $('proved-k').textContent = provedLabel(p.questions, p.days, test);
  $('proved-n').replaceChildren(...p.items.map((x) => el('li', { class: 'pv pv-' + x.key + (x.loss ? ' is-loss' : '') + (x.even ? ' is-even' : '') },
    el('b', { text: x.value }), el('span', { text: x.word }),
    x.other ? el('small', {}, 'vs ', el('b', { text: x.other }), ' without Habitat') : x.same ? el('small', { class: 'is-same', text: x.same }) : null)));
}
export function fillRecordedOption(days) {
  const m = days[0].model;
  const prov = $('rec-prov');
  prov.replaceChildren();
  $('opt-rec').classList.toggle('is-test', !!m.isMock);
  if (m.isMock) prov.append(el('span', { class: 'testtag', text: 'Test data' }), ' A scripted stand-in made these runs. They are not real.');
  else prov.append('Recorded run · real Anthropic API calls');
  const total = days.reduce((s, d) => s + d.model.questions.length, 0);
  $('rec-sub').textContent = total + ' ' + plural(total, 'question', 'questions') + (days.length > 1 ? ' over ' + (days.length === 2 ? 'two' : days.length) + ' days' : '') + '. No key needed.';
  $('rec-dur').textContent = watchSeconds(m) + ' seconds';
  // the days it plays, in one line (the result is the line above the options)
  const said = recordedDays(days.map((d) => d.model));
  $('rec-facts').replaceChildren(...said.map((d) => el('li', { class: 'rd-day' },
    el('b', { class: 'rd-k', text: d.day }), ' ', el('span', { class: 'rd-what', text: d.what }),
    d.result ? ' ' : null, d.result ? el('span', { class: 'rd-res', text: d.result }) : null)));
  $('rec-day2').hidden = !days[1];
  // the two agents are matched: said once, under "Try it.", with the models the run files name
  const match = $('demo-match');
  if (match) { const line = m.isMock ? '' : agentsLine(m.run); if (line) match.textContent = line; }
  fillProved(days);
}

export function createLiveMode({ dash, getRecorded, goStep, onRunEnd }) {
  const R = {
    card: $('opt-live'), key: $('key'), check: $('key-check'), state: $('key-state'), sizes: $('sizes'),
    est: $('estimate'), say: $('estimate-say'), basis: $('estimate-basis'), run: $('live-run'), forget: $('key-forget'), off: $('live-off'),
    title: $('live-h'), brainLine: $('live-brain'), toggle: $('live-brain-toggle'),
  };
  let HL = null;
  let key = '';            // the checked key, in memory only
  let checked = false;
  let checking = null;     // AbortController while a check runs
  let sets = [];
  let chosen = 'day1';     // the visitor's choice: 'day1', yesterday's brain (the default), or 'empty'
  let brain = 'day1';      // what is offered: 'day1' only once the recorded first day is in
  let size = 'quick';      // 'quick' | 'full'
  let recordedIn = false;  // the recorded runs have loaded (recordedReady), or stopped trying
  setTimeout(() => { if (!recordedIn) { recordedIn = true; if (HL) draw(); } }, 10000);
  let estimate = null;
  let running = null;      // { abort, set }
  let lastDay1 = null;     // a finished live day one (its prepared model), for its own day two
  let lastDay1Run = null;  // the same run as start() returned it: the engine keeps its brain with this object

  // A page on localhost opened with ?api= and a 127.0.0.1 address sends live mode to a local test
  // API (lib/live.js target()). Such a run is a rehearsal: test data, labeled as such everywhere.
  const rehearsal = () => { try { return !!(HL && HL.target && HL.target().rehearsal); } catch (e) { return false; } };
  // The recorded first day whose brain the default run starts from, and both recorded days
  // (the estimate's basis). Only a real recording: test data never stands in for either.
  const recordedModels = () => (getRecorded() || []).map((d) => d && d.model).filter((m) => m && !m.isMock);
  const recordedDayOne = () => recordedModels().find((m) => m.run.provenance.memoryAtStart === 'empty') || null;
  const recordedRuns = () => recordedModels().map((m) => m.run);
  const setId = () => SET_OF[brain][size];

  const ready = waitForLive(6000).then((x) => {
    HL = x;
    if (!HL || HL.available === false) { off(); return null; }
    try { sets = normSets(HL.sets()); } catch (e) { console.warn(e); sets = []; }
    if (!sets.length) { off(); return null; }
    if (rehearsal()) {
      R.card.classList.add('is-rehearsal');
      const line = el('p', { class: 'rehearsal' }, el('span', { class: 'testtag', text: 'Test data' }), 'Rehearsal: calls go to a local test API at ' + HL.target().host + ', not to Anthropic.');
      R.brainLine.after(line);
    }
    R.toggle.addEventListener('click', () => { chosen = brain === 'day1' ? 'empty' : 'day1'; draw(); });
    draw();
    // the engine itself (lib/engine.js) loads in the background, so the estimate and the question lists are ready by step 1
    if (typeof HL.load === 'function') {
      const go = () => Promise.resolve(HL.load()).then(() => {
        try { sets = normSets(HL.sets()); } catch (e) { /* keep the first list */ }
        draw();
      }).catch((e) => console.warn('The live engine did not load:', e && e.message));
      if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2500 }); else setTimeout(go, 1200);
    }
    return HL;
  });

  function off() {
    R.card.classList.add('is-off');
    R.off.hidden = false;
    R.off.textContent = HL && HL.available === false
      ? 'Live runs need a browser that can stream answers from the API, and this one cannot. Watch the recorded run instead.'
      : 'Live runs are not available on this copy of the page. Watch the recorded run instead.';
    for (const n of [R.key, R.check, R.run, R.forget, R.toggle]) n.disabled = true;
    clear(R.est);
    R.say.textContent = '';
    R.basis.textContent = '';
  }

  // The option as it stands: which brain, its title and line, the sizes, the estimate.
  function draw() {
    // yesterday's brain needs the recorded first day; without one (or with test data) only the empty
    // brain is offered. While the recorded runs are still loading, the default shows without an estimate.
    const d1 = recordedDayOne();
    brain = chosen === 'day1' && (d1 || !recordedIn) ? 'day1' : 'empty';
    R.toggle.hidden = !d1;
    R.card.dataset.brain = brain;
    R.title.textContent = brain === 'day1' ? 'Today’s questions, with yesterday’s brain' : 'Start from an empty brain';
    const words = brainWords(brain, d1 ? d1.run.facts.length : null);
    R.brainLine.replaceChildren(...words.map((w, i) => (i === 1 && words.length === 3 ? el('b', { text: w }) : w)));
    R.toggle.textContent = brain === 'day1' ? 'Start from an empty brain instead' : 'Back to yesterday’s brain';
    R.toggle.setAttribute('aria-pressed', String(brain === 'empty'));
    buildSizes();
  }

  function buildSizes() {
    clear(R.sizes);
    for (const sz of ['quick', 'full']) {
      const s = sets.find((x) => x.id === SET_OF[brain][sz]);
      if (!s) continue;
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(sz === size), data: { size: sz, set: s.id } },
        el('b', { text: s.label }), el('span', { text: s.count ? s.count + ' ' + plural(s.count, 'question', 'questions') : '' }));
      b.addEventListener('click', () => { size = sz; for (const x of R.sizes.children) x.setAttribute('aria-checked', String(x.dataset.size === size)); loadEstimate(); });
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const items = [...R.sizes.children];
        const i = items.indexOf(b);
        const next = items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length];
        next.focus();
        next.click();
      });
      R.sizes.append(b);
    }
    loadEstimate();
  }

  async function loadEstimate() {
    if (!HL) return;
    if (!recordedIn) { clear(R.est); R.say.textContent = ''; R.basis.textContent = ''; estimate = null; update(); return; }
    const want = setId();
    try {
      estimate = await Promise.resolve(HL.estimate({ set: want, recordedRun: recordedRuns() }));
    } catch (e) { console.warn(e); estimate = null; }
    if (want !== setId()) return; // the choice changed while this was worked out
    // one line, not three tiles: "$0.18–0.37 on your key · 1–2 min · stops itself at $3.00"
    const parts = estimateTiles(estimate).map((t) => el('span', { class: 'est-' + t.key }, ...(t.key === 'cap' ? ['stops itself at ', el('b', { text: t.value })] : t.key === 'usd' ? [el('b', { text: t.value }), ' on your key'] : [el('b', { text: t.value })])));
    R.est.replaceChildren(...parts.flatMap((p, i) => (i ? [el('span', { class: 'est-dot', text: ' · ' }), p] : [p])));
    R.say.textContent = estimateWords(estimate);
    R.basis.textContent = basisLine(estimate);
    R.basis.title = estimate && estimate.basis ? String(estimate.basis) : '';
    update();
  }

  // the key field says what it needs while nothing else is to be said
  const idle = () => setState(KEY_HINT, '');
  function setState(text, tone) {
    clear(R.state);
    if (tone === 'ok') R.state.append(icon('check'));
    R.state.append(text);
    if (tone) R.state.dataset.tone = tone; else delete R.state.dataset.tone;
  }

  function update() {
    const live = !!running;
    R.run.disabled = !HL || !checked || live || !sets.some((s) => s.id === setId()) || (brain === 'day1' && !recordedDayOne());
    R.check.disabled = !HL || live || !!checking;
    R.key.disabled = !HL || live;
    R.toggle.disabled = !HL || live;
    R.forget.hidden = !key && !R.key.value;
    R.card.classList.toggle('is-ready', checked);
  }

  R.key.addEventListener('input', () => {
    checked = false;
    key = '';
    if (checking) { checking.abort(); checking = null; }
    // another provider's key (an OpenAI key, say) is said at once, before any call
    if (keyKind(R.key.value) === 'other') setState(NOT_ANTHROPIC, 'bad'); else idle();
    update();
  });
  R.key.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
  R.check.addEventListener('click', check);

  async function check() {
    if (!HL) return;
    const k = R.key.value.trim();
    if (!k) { setState('Paste your Anthropic API key first.', 'bad'); R.key.focus(); return; }
    if (keyKind(k) === 'other') { setState(NOT_ANTHROPIC, 'bad'); R.key.focus(); return; }
    if (checking) checking.abort();
    checking = new AbortController();
    const signal = checking.signal;
    setState('Checking the key with Anthropic…', 'busy');
    update();
    let res;
    try {
      res = await HL.checkKey(k, { signal });
    } catch (e) {
      if (signal.aborted) return;
      checking = null;
      setState((e && e.message) || 'The key could not be checked.', 'bad');
      update();
      return;
    }
    if (signal.aborted) return;
    checking = null;
    if (keyAccepted(res)) {
      key = k;
      checked = true;
      setState((res && res.message) || 'The key works.', 'ok');
    } else {
      setState((res && (res.message || (res.error && res.error.message))) || 'Anthropic did not accept this key.', 'bad');
    }
    update();
  }

  R.forget.addEventListener('click', forget);
  function forget() {
    if (running) stop();
    if (checking) { checking.abort(); checking = null; }
    key = '';
    checked = false;
    R.key.value = '';
    try { if (HL && HL.forget) HL.forget(); } catch (e) { /* nothing to forget */ }
    setState('Forgotten. The key is gone from this page.', '');
    update();
  }

  R.run.addEventListener('click', () => start(setId(), { from: 'card' }));

  // Run a set. The second day's sets carry a first day's brain over: from the card, the
  // recorded first day's; after a full live first day (its "Run day two" action), that day's own.
  function start(which, { from = null } = {}) {
    if (!HL || !checked || !key || running) return;
    const def = sets.find((s) => s.id === which) || { id: which, label: LABEL[which] || which, brain: which.startsWith('day2') ? 'day1' : 'empty' };
    let carried = null;
    let brainFrom = null;
    let ownDayOne = false;
    if (def.brain === 'day1') {
      if (from !== 'card' && lastDay1 && lastDay1Run) { carried = lastDay1; brainFrom = lastDay1Run; ownDayOne = true; }
      else { carried = recordedDayOne(); brainFrom = carried ? carried.run : null; }
      if (!brainFrom) return;
    }
    const questions = (def.questions || []).map((q, i) => ({ n: q.n || i + 1, text: q.text || String(q), contextId: q.contextId || 'unlisted' }));
    const contexts = [];
    for (const q of questions) if (q.contextId !== 'unlisted' && !contexts.some((c) => c.id === q.contextId)) contexts.push({ id: q.contextId, label: nameOf(q.contextId, []) || q.contextId });
    const count = def.count ? ' · ' + def.count + ' ' + plural(def.count, 'question', 'questions') : '';
    const setLabel = (def.brain === 'day1' ? (ownDayOne ? 'Day two, your day one’s brain' : 'Today’s questions, yesterday’s brain') : 'Empty brain') + count;
    const est = which === setId() ? estimate : null;
    const capUsd = est && isNum(est.capUsd) ? est.capUsd : null;
    const abort = new AbortController();
    running = { abort, set: which };
    update();
    goStep(2);
    dash.startLive({
      questions, contexts, setLabel, capUsd, carried, test: rehearsal(), rehearsal: rehearsal(),
      next: which === 'day1' ? { label: 'Run day two on your key' + dayTwoCost() + ': the brain carried over', kind: 'live-day2' } : null,
      set: which,
      // for the results: what to call this run, and whether it is the second day of a live first day
      dayLabel: def.brain === 'day1' ? (ownDayOne ? 'Day two' : 'Today') : which === 'quick' ? 'Quick run' : 'Day one',
      pairWithLive: ownDayOne,
      brainFrom: brainFrom ? brainFrom.id : null,
    });
    let done;
    try {
      done = HL.start({
        key, set: which, brainFrom,
        capUsd: capUsd === null ? undefined : capUsd,
        onEvent: (e, p) => dash.liveEvent(e, p), signal: abort.signal,
      });
    } catch (e) {
      running = null;
      dash.liveFailed(e);
      update();
      return;
    }
    Promise.resolve(done).then((run) => {
      if (run && run.steps) {
        if (which === 'day1' && run.totals && run.totals.allAnswered) lastDay1Run = run;
        dash.liveDone(run);
      }
    }).catch((e) => {
      dash.liveFailed(abort.signal.aborted ? { name: 'AbortError' } : e);
    }).finally(() => {
      running = null;
      update();
    });
  }

  // " (about $0.30 to $0.80)" for a second day, from the recording of one; nothing when there is none.
  function dayTwoCost() {
    let e = null;
    try { e = HL.estimate({ set: 'day2', recordedRun: recordedRuns() }); } catch (x) { e = null; }
    if (!e || typeof e.then === 'function' || !isNum(e.usdLow) || !isNum(e.usdHigh) || !e.expected) return '';
    return ' (about ' + usd(e.usdLow) + ' to ' + usd(e.usdHigh) + ')';
  }

  function stop() {
    if (!running) return;
    running.abort.abort();
    dash.liveFailed({ name: 'AbortError' });
    running = null;
    update();
  }

  // A live run ended (dash's onEnded): keep a full first day for its own day two.
  function ended({ model, session }) {
    if (session && session.set === 'day1' && model && model.run.totals && model.run.totals.allAnswered) lastDay1 = model;
    if (onRunEnd) onRunEnd({ model, session });
  }

  return {
    ready, start, stop, ended,
    // the page has loaded the recorded runs (app.js): the default can start from day one's brain
    recordedReady() { recordedIn = true; if (HL) draw(); },
    get running() { return !!running; },
    get set() { return setId(); },
    // for "Ask the brain yourself": research on the checked key
    live() {
      const m = recordedDayOne() || (recordedModels()[0] || null);
      let perQuestion = null;
      if (m) {
        const items = m.lanes.without.items.filter((i) => i.reached && i.ok);
        if (items.length) perQuestion = '$' + (items.reduce((s, i) => s + i.costUsd, 0) / items.length).toFixed(2);
      }
      return { available: !!HL && HL.available !== false, ready: !!HL && checked && !!key, key: () => key, perQuestion };
    },
  };
}
