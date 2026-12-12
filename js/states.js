// US states: postal codes and the page's state hues. Labels always come from
// the run file's own contexts; this table only gives the two-letter code and a
// name for a state the run does not list (the question box can name any state).

export const STATES = {
  alabama: ['AL', 'Alabama'], alaska: ['AK', 'Alaska'], arizona: ['AZ', 'Arizona'], arkansas: ['AR', 'Arkansas'],
  california: ['CA', 'California'], colorado: ['CO', 'Colorado'], connecticut: ['CT', 'Connecticut'],
  delaware: ['DE', 'Delaware'], district_of_columbia: ['DC', 'District of Columbia'], florida: ['FL', 'Florida'],
  georgia: ['GA', 'Georgia'], hawaii: ['HI', 'Hawaii'], idaho: ['ID', 'Idaho'], illinois: ['IL', 'Illinois'],
  indiana: ['IN', 'Indiana'], iowa: ['IA', 'Iowa'], kansas: ['KS', 'Kansas'], kentucky: ['KY', 'Kentucky'],
  louisiana: ['LA', 'Louisiana'], maine: ['ME', 'Maine'], maryland: ['MD', 'Maryland'],
  massachusetts: ['MA', 'Massachusetts'], michigan: ['MI', 'Michigan'], minnesota: ['MN', 'Minnesota'],
  mississippi: ['MS', 'Mississippi'], missouri: ['MO', 'Missouri'], montana: ['MT', 'Montana'],
  nebraska: ['NE', 'Nebraska'], nevada: ['NV', 'Nevada'], new_hampshire: ['NH', 'New Hampshire'],
  new_jersey: ['NJ', 'New Jersey'], new_mexico: ['NM', 'New Mexico'], new_york: ['NY', 'New York'],
  north_carolina: ['NC', 'North Carolina'], north_dakota: ['ND', 'North Dakota'], ohio: ['OH', 'Ohio'],
  oklahoma: ['OK', 'Oklahoma'], oregon: ['OR', 'Oregon'], pennsylvania: ['PA', 'Pennsylvania'],
  rhode_island: ['RI', 'Rhode Island'], south_carolina: ['SC', 'South Carolina'], south_dakota: ['SD', 'South Dakota'],
  tennessee: ['TN', 'Tennessee'], texas: ['TX', 'Texas'], utah: ['UT', 'Utah'], vermont: ['VT', 'Vermont'],
  virginia: ['VA', 'Virginia'], washington: ['WA', 'Washington'], west_virginia: ['WV', 'West Virginia'],
  wisconsin: ['WI', 'Wisconsin'], wyoming: ['WY', 'Wyoming'],
};

export function abbrOf(id) {
  if (STATES[id]) return STATES[id][0];
  const s = String(id || '').replace(/[^a-z]/gi, '');
  return s ? s.slice(0, 2).toUpperCase() : '··';
}

export function nameOf(id, contexts) {
  const c = (contexts || []).find((x) => x.id === id);
  if (c && c.label) return c.label;
  return STATES[id] ? STATES[id][1] : null;
}

// The six named state hues from the spec, then the rest in order.
const NAMED = { california: 'ca', florida: 'fl', georgia: 'ga', new_york: 'ny', ohio: 'oh', texas: 'tx' };
const ORDER = ['ca', 'fl', 'ga', 'ny', 'oh', 'tx'];

// A CSS class for the state's hue: st-ca ... st-tx, or st-other.
export function hueClass(id, contexts) {
  if (NAMED[id]) return 'st-' + NAMED[id];
  const i = (contexts || []).findIndex((c) => c.id === id);
  return i >= 0 ? 'st-' + ORDER[i % ORDER.length] : 'st-other';
}

// ---- What the brain holds, state by state (pure; the brain's panel and the map use these) ----

// A state's facts on file, in the order they were filed. visibleIds: only those (the brain as it stands now).
export function factsOn(run, stateId, visibleIds) {
  const vis = visibleIds ? new Set(visibleIds) : null;
  const n = (f) => (typeof f.filedAtStep === 'number' && Number.isFinite(f.filedAtStep) ? f.filedAtStep : 0);
  return ((run && run.facts) || [])
    .filter((f) => f && f.contextId === stateId && (!vis || vis.has(f.id)))
    .sort((a, b) => n(a) - n(b) || String(a.id).localeCompare(String(b.id)));
}

// { texas: 7, florida: 3, ... } for the facts on file
export function countsByState(run, visibleIds) {
  const vis = visibleIds ? new Set(visibleIds) : null;
  const out = {};
  for (const f of (run && run.facts) || []) if (f && f.contextId && (!vis || vis.has(f.id))) out[f.contextId] = (out[f.contextId] || 0) + 1;
  return out;
}

// When a fact was filed, in a few words. carried: the run started with the brain of an earlier day.
export function filedWhen(fact, carried) {
  const n = fact && fact.filedAtStep;
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  if (n === 0) return carried ? 'Filed on day one' : 'On file from the start';
  return 'Filed on ' + (carried ? 'day two, ' : '') + 'question ' + n;
}

// The source of a fact as a link target and its words: { url, text }. Only http(s) links are ever made.
export function sourceOf(fact) {
  const s = (fact && fact.source) || {};
  const url = /^https?:\/\//i.test(String(s.url || '')) ? String(s.url) : null;
  if (s.kind === 'model') return { url: null, text: 'Written by the model, no web source' };
  if (s.kind === 'mock') return { url: null, text: 'Test stand-in, ' + (s.domain || 'no source') };
  return { url, text: s.domain || (url ? url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0] : 'No source') };
}

// The country as tiles, laid out roughly as it is: [code, row, column].
export const GRID = [
  ['AK', 0, 0], ['ME', 0, 10],
  ['VT', 1, 9], ['NH', 1, 10],
  ['WA', 2, 0], ['ID', 2, 1], ['MT', 2, 2], ['ND', 2, 3], ['MN', 2, 4], ['IL', 2, 5], ['WI', 2, 6], ['MI', 2, 7], ['NY', 2, 8], ['RI', 2, 9], ['MA', 2, 10],
  ['OR', 3, 0], ['NV', 3, 1], ['WY', 3, 2], ['SD', 3, 3], ['IA', 3, 4], ['IN', 3, 5], ['OH', 3, 6], ['PA', 3, 7], ['NJ', 3, 8], ['CT', 3, 9],
  ['CA', 4, 0], ['UT', 4, 1], ['CO', 4, 2], ['NE', 4, 3], ['MO', 4, 4], ['KY', 4, 5], ['WV', 4, 6], ['VA', 4, 7], ['MD', 4, 8], ['DE', 4, 9],
  ['AZ', 5, 1], ['NM', 5, 2], ['KS', 5, 3], ['AR', 5, 4], ['TN', 5, 5], ['NC', 5, 6], ['SC', 5, 7], ['DC', 5, 8],
  ['OK', 6, 3], ['LA', 6, 4], ['MS', 6, 5], ['AL', 6, 6], ['GA', 6, 7],
  ['HI', 7, 0], ['TX', 7, 3], ['FL', 7, 8],
];
// postal code -> the run's id for it ("TX" -> "texas")
export function idOfCode(code) {
  for (const id of Object.keys(STATES)) if (STATES[id][0] === code) return id;
  return code === 'DC' ? 'district_of_columbia' : null;
}

// The first moment in a run where another state's rule matched the words and was set aside:
// { asked, aside } state ids, from the steps. null when the run has none.
export function firstSetAside(run) {
  const facts = new Map(((run && run.facts) || []).map((f) => [f.id, f]));
  const qs = new Map(((run && run.questions) || []).map((q) => [q.n, q]));
  const steps = ((run && run.steps) || []).slice().sort((a, b) => a.n - b.n);
  for (const s of steps) {
    const w = s.with || {};
    if (w.outcome !== 'not_reused' || !Array.isArray(w.refused) || !w.refused.length) continue;
    const q = qs.get(s.n);
    const r = w.refused.map((x) => x.contextId || (facts.get(x.factId) || {}).contextId).find(Boolean);
    if (q && q.contextId && r && r !== q.contextId) return { n: s.n, asked: q.contextId, aside: r };
  }
  return null;
}
