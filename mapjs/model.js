// Reads a run file (demo/CONTRACT.md) into the shape the map draws from.
// Nothing here invents a value: a number that is not in the run stays null
// and the map says so in words.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// The spec's four outcome words. A fresh-only step went out for it too;
// the legend adds one line saying memory was skipped on purpose.
export const OUTCOMES = {
  on_file: { word: 'On file', means: 'answered from memory, no trip to the web' },
  half_on_file: { word: 'Half on file', means: 'memory had part; only the missing piece was looked up on the web' },
  went_out: { word: 'Went out for it', means: 'nothing on file answered it, so a paid trip to the open web' },
  not_reused: { word: 'Not reused', means: 'a matching fact belongs to another company, so it stayed there' },
  fresh_only: { word: 'Went out for it', sub: 'latest asked, memory skipped', means: 'the question asks for the latest, so memory was skipped on purpose' },
};
export const OUTCOME_ORDER = ['on_file', 'half_on_file', 'went_out', 'not_reused', 'fresh_only'];

// What an outcome meant in this run. Only "half on file" depends on the run: the missing piece
// is either looked up on the web or written by the small model, and the step's gap.how says which.
const HALF_MODEL = 'memory had part; the small model wrote the rest from what it already knew, with no web search';
export function meansOf(model, outcome) {
  const o = OUTCOMES[outcome];
  if (!o) return '';
  if (outcome === 'went_out') {
    const k = model.steps.filter((s) => s.outcome === 'went_out' && s.noSearch).length;
    return k ? o.means + ', or ' + NO_SEARCH + ' (' + k + ')' : o.means;
  }
  if (outcome !== 'half_on_file') return o.means;
  const halves = model.steps.filter((s) => s.outcome === 'half_on_file');
  const web = halves.filter((s) => s.goesOut).length;
  if (!halves.length || web === halves.length) return o.means;
  if (!web) return HALF_MODEL;
  return 'memory had part; the missing piece was looked up on the web (' + web + ') or written by the small model with no web search (' + (halves.length - web) + ')';
}

// A trip to the open web needs a web search. A research call that made none (searches: 0) was
// answered by the model from what it already knew: still paid, but no trip. A half without the
// count (hand-made data; every run file has it) keeps its outcome's meaning.
export const searched = (half) => !(half && typeof half.searches === 'number' && half.searches <= 0);
export const NO_SEARCH = 'answered by the model without a search';

// Paid trips to the open web so far, counted from the run: an answered Without Habitat question
// is one when it searched; a With Habitat question is one when its trail leaves the sheet. The
// same definition as the scale bar's "one trip to the web".
export function tripsSoFar(model, withDone, withoutDone) {
  const upTo = (x) => (x == null ? Infinity : x);
  let w = 0;
  let wo = 0;
  for (const s of model.steps) {
    if (s.n <= upTo(withDone) && s.goesOut) w += 1;
    if (s.n <= upTo(withoutDone) && s.without && s.without.status === 'ok' && searched(s.without)) wo += 1;
  }
  return { with: w, without: wo };
}

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (x == null ? '' : String(x));

// Averages for the scale bar, said the way a person would: "about $0.07", "about 18 s".
// A value too small to print is said as "under ...", never shown as $0.0000 or 0.0 s.
export function usdAbout(x) {
  if (!isNum(x) || x < 0) return null;
  if (x === 0) return '$0.00';
  if (x >= 0.01) return 'about $' + x.toFixed(2);
  if (x < 0.00005) return 'under $0.0001';
  return 'about $' + x.toFixed(4);
}

export function secsAbout(ms) {
  if (!isNum(ms) || ms < 0) return null;
  if (ms < 50) return 'under 0.1 s';
  const s = ms / 1000;
  return 'about ' + (s >= 9.95 ? String(Math.round(s)) : s.toFixed(1)) + ' s';
}

// "about $0.07 and 18 s": one "about" when both halves are rounded figures.
export function costAndTime(costUsd, ms) {
  const usd = usdAbout(costUsd);
  const secs = secsAbout(ms);
  if (!usd && !secs) return 'no figure recorded';
  if (usd && secs && usd.startsWith('about ') && secs.startsWith('about ')) return usd + ' and ' + secs.slice(6);
  return [usd, secs].filter(Boolean).join(' and ');
}

// 11 December 2026, read in UTC so it never shifts with the viewer's clock.
export function dateLong(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

export function listWords(items) {
  const a = items.map(String);
  if (a.length <= 1) return a.join('');
  if (a.length === 2) return a[0] + ' and ' + a[1];
  return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}

export const plural = (n, one, many) => (n === 1 ? one : many);

// Only http and https links are ever made clickable.
export function safeUrl(url) {
  if (typeof url !== 'string' || !url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

function average(rows) {
  if (!rows.length) return null;
  const cost = rows.filter((r) => isNum(r.costUsd));
  const time = rows.filter((r) => isNum(r.ms));
  return {
    count: rows.length,
    costUsd: cost.length ? cost.reduce((s, r) => s + r.costUsd, 0) / cost.length : null,
    ms: time.length ? time.reduce((s, r) => s + r.ms, 0) / time.length : null,
  };
}

export function normalizeRun(run) {
  const src = run && typeof run === 'object' ? run : {};
  const prov = src.provenance && typeof src.provenance === 'object' ? src.provenance : {};

  const contexts = [];
  const contextById = new Map();
  const addContext = (id, label) => {
    const key = str(id);
    if (!key || contextById.has(key)) return;
    const c = { id: key, label: str(label) || key, facts: [] };
    contexts.push(c);
    contextById.set(key, c);
  };
  for (const c of arr(src.contexts)) if (c && c.id != null) addContext(c.id, c.label);

  const questions = new Map();
  for (const q of arr(src.questions)) {
    if (!q || !isNum(q.n)) continue;
    questions.set(q.n, { n: q.n, text: str(q.text), contextId: q.contextId == null ? null : str(q.contextId) });
  }

  const facts = [];
  const factById = new Map();
  for (const f of arr(src.facts)) {
    if (!f || f.id == null || factById.has(str(f.id))) continue;
    const s = f.source && typeof f.source === 'object' ? f.source : {};
    const fact = {
      id: str(f.id),
      contextId: str(f.contextId),
      claim: str(f.claim),
      source: { title: str(s.title), url: safeUrl(s.url), domain: str(s.domain), kind: str(s.kind) },
      filedAtStep: isNum(f.filedAtStep) && f.filedAtStep >= 1 ? f.filedAtStep : null,
      usedAtSteps: arr(f.usedAtSteps).filter(isNum).sort((a, b) => a - b),
      links: arr(f.links).map(str),
    };
    if (!fact.contextId) continue;
    // A fact whose context is missing from the list still gets drawn, under its own id.
    addContext(fact.contextId, fact.contextId);
    facts.push(fact);
    factById.set(fact.id, fact);
  }
  // Order of filing; facts on file before the run come first. Stable.
  facts.sort((a, b) => (a.filedAtStep || 0) - (b.filedAtStep || 0));
  for (const f of facts) contextById.get(f.contextId).facts.push(f);
  for (const f of facts) f.links = f.links.filter((id) => id !== f.id && factById.has(id));

  const steps = [];
  const stepByN = new Map();
  const known = (ids) => [...new Set(arr(ids).map(str))].filter((id) => factById.has(id));
  for (const s of arr(src.steps)) {
    if (!s || !isNum(s.n) || stepByN.has(s.n)) continue;
    const w = s.with && typeof s.with === 'object' ? s.with : null;
    const wo = s.without && typeof s.without === 'object' ? s.without : null;
    const q = questions.get(s.n) || { n: s.n, text: '', contextId: null };
    const outcome = w && OUTCOMES[w.outcome] && (w.status == null || w.status === 'ok') ? w.outcome : null;
    const used = known(w && w.used);
    const filed = known(w && w.filed);
    // The fact list says the same thing from the other side; keep both in step.
    for (const f of facts) {
      if (f.filedAtStep === s.n && !filed.includes(f.id)) filed.push(f.id);
      if (f.usedAtSteps.includes(s.n) && !used.includes(f.id) && outcome && outcome !== 'went_out') used.push(f.id);
    }
    const refused = arr(w && w.refused)
      .filter((r) => r && r.factId != null)
      .map((r) => ({ factId: str(r.factId), contextId: str(r.contextId), claim: str(r.claim) }));
    let contextId = q.contextId && contextById.has(q.contextId) ? q.contextId : null;
    if (!contextId) {
      const first = factById.get(filed[0]) || factById.get(used[0]);
      contextId = first ? first.contextId : null;
    }
    const gap = w && w.gap && typeof w.gap === 'object' ? w.gap : null;
    const step = {
      n: s.n,
      text: q.text,
      contextId,
      outcome,
      status: w ? str(w.status) || 'ok' : 'missing',
      used,
      filed,
      refused,
      // A half-on-file step whose gap was filled by the model made no web trip, nor did a
      // research call that made no web search.
      goesOut: (outcome === 'went_out' || outcome === 'not_reused' || outcome === 'fresh_only'
        || (outcome === 'half_on_file' && !(gap && gap.how === 'model'))) && searched(w),
      noSearch: !!outcome && outcome !== 'on_file' && !(outcome === 'half_on_file' && gap && gap.how === 'model') && !searched(w),
      why: w ? str(w.why) : '',
      with: w,
      without: wo,
    };
    steps.push(step);
    stepByN.set(step.n, step);
  }
  steps.sort((a, b) => a.n - b.n);
  // Questions that have no step yet (a run in progress) still get a button.
  const ns = [...new Set([...questions.keys(), ...steps.map((s) => s.n)])].sort((a, b) => a - b);

  // The scale bar: measured averages from this run, nothing else.
  const trips = [];
  const lookups = [];
  for (const s of steps) {
    if (s.without && s.without.status === 'ok' && searched(s.without)) trips.push(s.without);
    if (s.with && s.outcome && s.outcome !== 'on_file' && s.outcome !== 'half_on_file' && s.goesOut) trips.push(s.with);
    if (s.with && s.outcome === 'on_file') lookups.push(s.with);
  }

  const counts = {};
  for (const k of OUTCOME_ORDER) counts[k] = steps.filter((s) => s.outcome === k).length;

  return {
    id: str(src.id),
    title: str(src.title),
    // A rehearsal (recorded through an endpoint other than the Anthropic API) is test data too,
    // labeled on the sheet the same way as a scripted run.
    mock: prov.kind === 'mock' || prov.kind === 'rehearsal',
    kind: str(prov.kind),
    recorded: dateLong(prov.recordedAt),
    memoryAtStart: str(prov.memoryAtStart),
    contexts,
    contextById,
    facts,
    factById,
    steps,
    stepByN,
    questions,
    questionNumbers: ns,
    counts,
    scale: { trip: average(trips), lookup: average(lookups) },
  };
}

// Which facts are on file once question n has been handled (or before it).
export function onFileAt(model, n, before = false) {
  if (n == null) return model.facts;
  return model.facts.filter((f) => f.filedAtStep == null || (before ? f.filedAtStep < n : f.filedAtStep <= n));
}

export function reuseCountAt(fact, n, before = false) {
  if (n == null) return fact.usedAtSteps.length;
  return fact.usedAtSteps.filter((s) => (before ? s < n : s <= n)).length;
}
