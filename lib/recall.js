/* GENERATED FILE. Do not edit it by hand.
   The Habitat brain's memory lookup for the browser: plain code, no model call, no key.
   Made by demo/build-recall.js from these inputs (the same inputs always give the same file):
     - core.js: SCOPES, RULES, DEFAULT_SCOPE_TABLE, contextOf, ctx, skey, TIMEY, TTL, RETRIEVAL_DEFAULTS, WORDNUM, WORDNUM_RE, foldNums, fuseIds, CURRENCY, foldCurrency, norm, halfNorm, STOP, QSTOP, NOSTEM, stem, toks, ALIAS_RE_MEMO, aliasMatcher, ALIAS_KEY_MEMO, aliasKey, canon, TOK_MEMO, tokEntry, tokSet, tokArr, qsig, FRESH_MEMO, createdMs, fresh, usable, bm25, numSig, irreplaceable, DIRECTIONAL, NEGSCOPE, connProfile, selectCandidates, FRAME_WORDS, rankForQuestion, l0Match (sha256 9b77d5a51f815155)
     - demo/engine.js: domainOf, refusedFor, FACT_ID, sanitizeFacts, coreFact, answersFromRun (sha256 b9c9b43df0bcb57b)
     - demo/questions.js: SCOPE_TABLE, CONTEXTS, UNLISTED as data; statesNamed as code (sha256 12e823175326edd6)
     - demo/config.js: LIMITS.questionMaxChars, sessionFactsMax, sessionFactClaimMaxChars (defaults)
     - demo/build-recall.js: the HabitatRecall wrapper, recallRuntime() (sha256 e5b1385165dc2f3c)
   The core.js and engine.js code below is cut out of those files word for word.
   Not here: the small model that checks a match before a full run answers from memory.
   Regenerate: node demo/build-recall.js   Check it is current: node demo/build-recall.js --check
*/
(function (root) {
  // ---- core.js, word for word ----
const SCOPES = [
  'registered_investment_adviser', 'hedge_fund_adviser', 'private_equity_adviser',
  'broker_dealer', 'commodity_pool_operator',
];
const RULES = [
  [/broker[- ]?dealer|focus report|net capital|finra|form bd|sipc/i, 'broker_dealer'],
  [/commodity pool|\bcpo\b|\bcta\b|cftc|nfa|cpo-pqr/i, 'commodity_pool_operator'],
  [/private equity|\bpe\b fund|buyout fund|pe adviser|pe manager/i, 'private_equity_adviser'],
  [/hedge fund|form pf/i, 'hedge_fund_adviser'],
];
const DEFAULT_SCOPE_TABLE = { jurisdiction: 'US', scopes: SCOPES, rules: RULES, fallback: 'registered_investment_adviser' };
function contextOf(text, table) {
  const tbl = table || DEFAULT_SCOPE_TABLE;
  const t = String(text || '');
  for (const [re, e] of (tbl.rules || [])) if (re.test(t)) return e;
  return tbl.fallback;
}
const ctx = (t, table) => ({
  entity_type: contextOf(t, table),
  jurisdiction: (table && table.jurisdiction) || 'US',
});
const skey = (sc) => (sc ? sc.entity_type + '|' + (sc.jurisdiction || 'US') : '');
const TIMEY = /\b(recent|recently|latest|newest|current|currently|this year|last year|202\d|chang(e|ed|es)|amend(ed|ment|ments)|updat(e|ed|es)|new rule|proposed|pending)\b/i;
const TTL = { low: 120, medium: 45, high: 7, never: 0 };
const RETRIEVAL_DEFAULTS = {
  poolSize: 16,             // BM25 candidates considered before the context split
  maxCandidates: 8,         // most facts ever shown to the gate
  minPooledOverlap: 0.15,   // question words covered by the qualifying facts together
  minBestFactOverlap: 0.25, // question words covered by the single best fact
  minFactCoverage: 0.15,    // a fact must carry this much of the question to pool at all
  strongPooledOverlap: 0.40,
  minFactsForWeakOverlap: 2,
  minTopScore: 0,           // BM25 floor; 0 leaves it off until calibrated
  usesBoost: 0.05,          // mild preference for facts that have proven useful
  idfShrinkPrior: 25,       // document count at which IDF is half-trusted

  // Checking memory is only worth doing if checking costs less than simply
  // going and looking. Against web research a gate call is trivially cheaper,
  // so this never binds. Against a fast ecosystem lookup it is NOT cheaper,
  // and the gate becomes pure overhead: every question that misses pays for a
  // model call to be told memory has nothing, on top of the lookup it was
  // always going to do. Set missCostUsd from the ecosystem's own reported
  // cost_usd and the gate switches itself off when it stops paying for itself.
  // null keeps the gate always on, which is the right default while research
  // is the expensive web path.
  missCostUsd: null,
  gateCostUsd: 0.0008,      // ~400 in / 80 out on the cheap model

  // An irreplaceable candidate (company-private, or gap-fill-derived -- no
  // lookup can return either) forces the gate ONLY when it plausibly carries
  // the question itself: per-fact coverage at or above this floor, or being
  // the top-ranked candidate. Deliberately BELOW minBestFactOverlap so a
  // genuinely-needed private fact still gates, while company facts that
  // merely share generic tokens ('transaction', 'threshold') with a public
  // question stop buying $0.0008 gate calls that return 'none'. Measured: 3
  // of 4 public bench questions paid exactly that tax.
  privateCoverageFloor: 0.20,  // retained for sweeps; forcing now keys on minFactCoverage (candidacy implies forcing)
  aliases: null,            // alias groups from the ecosystem scope table
};
const WORDNUM = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const WORDNUM_RE = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g;
const foldNums = (s) => s.replace(WORDNUM_RE, (m) => WORDNUM[m]);
const fuseIds = (s) => s
  .replace(/(\d+)\s?\(\s?([a-z])\)(?![a-z0-9])/g, '$1$2')
  .replace(/(\d+)\s?-\s?([a-z])(?![a-z])/g, '$1$2');
const CURRENCY = [[/\$/g, ' usd '], [/\u20ac/g, ' eur '], [/\u00a3/g, ' gbp '], [/\u00a5/g, ' jpy ']];
const foldCurrency = (s) => CURRENCY.reduce((x, [re, w]) => x.replace(re, w), s);
const norm = (s) => fuseIds(foldCurrency(foldNums(String(s ?? '').toLowerCase()))).replace(/(\d),(?=\d)/g, '$1').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const halfNorm = norm;
const STOP = new Set('a an the of for to in on at is are our we do does what when how and or as by with that this it its has have must be'.split(' '));
const QSTOP = new Set([...STOP].filter((w) => w !== 'what' && w !== 'when' && w !== 'how'));
const NOSTEM = new Set(['futures', 'customs', 'damages']);
const stem = (w) => {
  if (NOSTEM.has(w)) return w;
  if (w.length === 4 && /[^su]s$/.test(w)) return w.slice(0, -1); // hits->hit, days->day
  if (w.length < 5) return w;
  w = w.replace(/ies$/, 'y');
  if (/[^s]s$/.test(w)) w = w.slice(0, -1);
  w = w.replace(/(al)?ly$/, '').replace(/(ing|ed)$/, '');
  if (w.length >= 8) w = w.replace(/ation$/, 'at'); // escalation->escalat (== escalate->escalat)
  if (w.length >= 6) w = w.replace(/e$/, '');       // escalate->escalat, release->releas
  return w;
};
const toks = (s, aliases) => norm(canon(s, aliases)).split(' ').filter((w) => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);
const ALIAS_RE_MEMO = new WeakMap(); // groups array -> compiled matcher
function aliasMatcher(groups) {
  let m = ALIAS_RE_MEMO.get(groups);
  if (m === undefined) {
    const pairs = [];
    // Each alias phrase is folded through the SAME pipeline as the text it
    // must match ('314(b)' and '314b' compile to the same phrase; 'one
    // business day' matches '1 business day'). Raw-string matching made
    // normalized-form aliases dead on arrival.
    for (const g of groups) for (const a of (g.aliases || [])) {
      const folded = halfNorm(a);
      if (folded) pairs.push([folded, halfNorm(g.canon) || String(g.canon || '').toLowerCase()]);
    }
    pairs.sort((x, y) => y[0].length - x[0].length); // longest phrase wins
    if (!pairs.length) { m = null; } else {
      // Explicit lookarounds instead of \b: after folding, phrases are pure
      // [a-z0-9 ], and lookarounds guarantee a phrase never glues onto a
      // neighboring token the way \b inverted at punctuation-terminal ends.
      const re = new RegExp('(?<![a-z0-9])(' + pairs.map(([a]) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![a-z0-9])', 'g');
      const map = new Map(pairs);
      m = { re, map };
    }
    // Frozen at first compile: memos key on identity, so in-place mutation
    // would silently serve stale canonicalization forever. Mutation is a bug;
    // freezing turns it into a no-op (or a throw in strict-mode callers).
    try { Object.freeze(groups); for (const g of groups) Object.freeze(g); } catch (e) { /* best effort */ }
    ALIAS_RE_MEMO.set(groups, m);
  }
  return m;
}
const ALIAS_KEY_MEMO = new WeakMap();
function aliasKey(groups) {
  if (!groups || !groups.length) return '';
  let k = ALIAS_KEY_MEMO.get(groups);
  if (k === undefined) {
    const src = groups.map((g) => g.canon + '=' + (g.aliases || []).slice().sort().join(',')).sort().join(';');
    let h = 0x811c9dc5;
    for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    k = h.toString(36) + ':' + src.length;
    ALIAS_KEY_MEMO.set(groups, k);
  }
  return k;
}
function canon(s, aliases) {
  const str = halfNorm(s);
  if (!aliases || !aliases.length) return str;
  const m = aliasMatcher(aliases);
  if (!m) return str;
  return str.replace(m.re, (hit) => m.map.get(hit) || hit);
}
const TOK_MEMO = new WeakMap(); // doc -> { key, set, arr }; recomputed if the alias table changes
function tokEntry(doc, aliases) {
  const key = aliasKey(aliases || null);
  let e = TOK_MEMO.get(doc);
  if (!e || e.key !== key) {
    // In serverless every request is a cold process: the WeakMap is empty and
    // re-tokenizing 5k claims cost ~50ms/request. Facts persist their token
    // string at write time (_t, stamped with the alias-table fingerprint that
    // produced it), so a cold request splits instead of re-deriving. Falls
    // back to full tokenization when _t is missing or stamped by a different
    // table, so old stores and table changes stay correct. Measured: cold
    // retrieval 50 -> 25ms at 5k facts.
    const arr = (typeof doc._t === 'string' && doc._tv === key) ? (doc._t ? doc._t.split(' ') : []) : toks(doc.claim, aliases);
    e = { key, arr, set: new Set(arr) };
    TOK_MEMO.set(doc, e);
  }
  return e;
}
const tokSet = (doc, aliases) => tokEntry(doc, aliases).set;
const tokArr = (doc, aliases) => tokEntry(doc, aliases).arr;
const qsig = (s, aliases) => [...new Set(norm(canon(s, aliases)).split(' ').filter((w) => w && !QSTOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem))].sort().join(' ');
const FRESH_MEMO = new WeakMap(); // o -> {c: createdAt string, t: parsed ms}
function createdMs(o) {
  let e = FRESH_MEMO.get(o);
  if (!e || e.c !== o.createdAt) { e = { c: o.createdAt, t: new Date(o.createdAt).getTime() }; FRESH_MEMO.set(o, e); }
  return e.t;
}
function fresh(o) { return !!o && o.ttl_days > 0 && (Date.now() - createdMs(o)) / 864e5 < o.ttl_days; }
function usable(o) { return !!o && o.ttl_days > 0; }
function bm25(query, docs, opts = {}) {
  const k1 = 0.6, b = 0.2, aliases = opts.aliases || null, Q = [...new Set(toks(query, aliases))];
  const usesBoost = opts.usesBoost !== undefined ? opts.usesBoost : RETRIEVAL_DEFAULTS.usesBoost;
  const idfPrior = opts.idfShrinkPrior !== undefined ? opts.idfShrinkPrior : RETRIEVAL_DEFAULTS.idfShrinkPrior;
  if (!docs.length || !Q.length) return [];
  const D = docs.map((d) => tokArr(d, aliases));
  const df = Object.create(null), post = new Map(), tf = [];
  D.forEach((d, i) => {
    const c = Object.create(null);
    d.forEach((w) => { c[w] = (c[w] || 0) + 1; });
    tf.push(c);
    for (const w in c) { df[w] = (df[w] || 0) + 1; if (!post.has(w)) post.set(w, []); post.get(w).push(i); }
  });
  const avg = D.length ? D.reduce((s, d) => s + d.length, 0) / D.length : 1;
  const N = D.length, acc = new Map();
  // IDF estimated from a handful of documents is mostly noise: in a brain
  // holding 12 facts, one extra occurrence moves a term's weight further than
  // its actual informativeness does, and a term present in most facts is
  // driven to nearly zero on no evidence. Shrink toward uniform weighting
  // until the store is big enough for document frequency to mean something,
  // so early retrieval degrades to plain term coverage instead of to noise.
  // This matters commercially: a young brain is exactly what a new customer
  // is judging the product on.
  const shrink = N / (N + idfPrior);
  for (const q of Q) {
    const list = post.get(q); if (!list) continue;
    const rawIdf = Math.log(1 + (N - df[q] + 0.5) / (df[q] + 0.5));
    const idf = Math.max(shrink * rawIdf + (1 - shrink), 0.1);
    for (const i of list) {
      const f = tf[i][q];
      acc.set(i, (acc.get(i) || 0) + idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * D[i].length / avg)));
    }
  }
  const out = [];
  // A fact the gate has actually used before is mildly preferred over an
  // equally-scoring one that never has. Kept small on purpose: `uses` records
  // that a fact was retrieved, not that its answer was correct, so leaning on
  // it hard would entrench whatever the brain happened to serve first.
  for (const [i, sc] of acc) {
    const d = docs[i];
    out.push({ doc: d, score: sc * (1 + usesBoost * Math.log(1 + (d.uses || 0))) });
  }
  return out.sort((a, b2) => b2.score - a.score);
}
function numSig(claim) {
  // Join order is load-bearing. Currency joins run BEFORE fuseIds so an
  // identifier letter can never masquerade as a magnitude: 'Form 10-K USD'
  // still carries its hyphen at join time, so the magnitude-aware postfix
  // join ([kmb] only -- real magnitudes, never arbitrary letters) cannot
  // bind it, and the prefix join demands a PURE figure token ahead (no
  // trailing hyphen-letter). Both joins use ALPHANUMERIC lookbehinds so an
  // already-fused amount ('100USD') or a word ending in a code never
  // captures the following number -- '100USD 30 day' must keep its 30.
  // Postfix before prefix keeps dual-amount claims correctly paired.
  const raw = fuseIds(
    foldCurrency(foldNums(String(claim ?? '').toLowerCase())).replace(/(\d),(?=\d)/g, '$1')
      // 'percent' is the word form of '%': '2 percent' and '2%' are one figure.
      .replace(/(\d(?:\.\d+)?)\s*percent\b/g, '$1%')
      .replace(/(?<![a-z0-9])(\d[\d.]*[kmb]?)\s+(usd|eur|gbp|jpy)(?![a-z])/g, '$2$1')
      .replace(/(?<![a-z0-9])(usd|eur|gbp|jpy)\s+(?=\d[\d.]*[kmb]?(?![a-z0-9-]))/g, '$1')
  );
  const out = [];
  const re = /(?<![a-z0-9])(?:usd|eur|gbp|jpy)?\d+(?:\.\d+)?%?[a-z]?/g;
  let m;
  while ((m = re.exec(raw))) out.push(m[0]);
  return out.sort().join('|');
}
const irreplaceable = (f) => f.visibility === 'company' || (f.source && f.source.kind === 'gap-fill');
const DIRECTIONAL = /\b(from|to|into|between|versus|vs|than|before|after)\b/;
const NEGSCOPE = /\b(not|nor|neither|except|unless)\b/;
const connProfile = (str) => {
  const t = String(str || '').toLowerCase();
  return (/\band\b/.test(t) ? 'A' : '') + (/\b(or|nor)\b/.test(t) ? 'O' : '');
};
function selectCandidates(question, liveFacts, want, timey, R) {
  const aliases = R.aliases || null;
  const scored = bm25(question, liveFacts, { ...R, aliases }).slice(0, R.poolSize);
  const qWords = new Set(toks(question, aliases));

  // Pooled overlap counts a question word as covered if ANY candidate contains
  // it, so ten unrelated facts each matching one different word report the
  // same 40% as one genuinely on-point fact. It measures breadth and calls it
  // relevance -- a false-positive path straight into a paid gate call.
  const hitWords = new Set();
  scored.forEach(({ doc }) => tokSet(doc, aliases).forEach((w) => { if (qWords.has(w)) hitWords.add(w); }));
  const overlapPct = qWords.size ? Math.round(hitWords.size / qWords.size * 100) : 0;

  const mine = [], othersSet = new Set();
  let topScore = 0;
  scored.forEach(({ doc, score }) => {
    if (skey(doc.context) === want) { mine.push(doc); if (score > topScore) topScore = score; }
    else othersSet.add(skey(doc.context));
  });

  // Per-fact coverage is what separates "one fact carries this question" from
  // "many facts each touch one word of it". The per-fact numbers are computed
  // here anyway, so they are EXPORTED (covMap) rather than discarded -- the
  // gate-skip logic and the shadow bypass both key on them for free.
  let bestFactOverlap = 0;
  const relevant = [];
  const covMap = new Map();      // doc -> fraction of query tokens it carries
  const covTokens = new Map();   // doc -> absolute shared-token count
  let topDoc = null;
  if (qWords.size) {
    for (const doc of mine) {
      const dt = tokSet(doc, aliases);
      let hit = 0;
      for (const w of qWords) if (dt.has(w)) hit++;
      const cov = hit / qWords.size;
      covMap.set(doc, cov);
      covTokens.set(doc, hit);
      if (cov > bestFactOverlap) { bestFactOverlap = cov; }
      // A fact earns a place in the pool by carrying some of the question on
      // its own. Without this floor, pooling is just breadth again: enough
      // incidental one-word matches clear any pooled threshold, and requiring
      // "at least two facts" does not help because scattered noise supplies
      // the count as readily as real coverage does.
      if (cov >= R.minFactCoverage) relevant.push(doc);
    }
    topDoc = mine.length ? mine[0] : null; // mine preserves bm25 rank order
  }

  // Pooled coverage over the facts that individually qualified -- the joint
  // reading that a genuine multi-fact answer needs, without the noise.
  const pooledWords = new Set();
  relevant.forEach((doc) => tokSet(doc, aliases).forEach((w) => { if (qWords.has(w)) pooledWords.add(w); }));
  const pooled = qWords.size ? pooledWords.size / qWords.size : 0;

  const strong = bestFactOverlap >= R.minBestFactOverlap
    || (relevant.length >= R.minFactsForWeakOverlap && pooled >= R.strongPooledOverlap);
  const trusted = !timey && pooled >= R.minPooledOverlap && strong && topScore >= R.minTopScore;
  // An irreplaceable fact that carries candidacy-level coverage forces its
  // way to the gate EVEN when the general trust test fails. A lone company
  // fact at 0.20 coverage failed `strong` (below minBestFactOverlap, and one
  // fact can't meet the two-fact clause), so candidates came back empty and
  // every gate branch was skipped -- the forcing promise was dead code for
  // exactly the case the brain exists for. Candidacy (minFactCoverage)
  // implies forcing: the engine judged the fact relevant enough to show the
  // gate, so cost logic doesn't get to overrule that for facts no lookup
  // can replace.
  const forced = !timey ? mine.filter((doc) => irreplaceable(doc) && ((covMap.get(doc) || 0) >= R.minFactCoverage || doc === topDoc)) : [];
  const useForced = !trusted && forced.length > 0;
  return {
    candidates: trusted ? relevant.slice(0, R.maxCandidates) : (useForced ? forced.slice(0, R.maxCandidates) : []),
    forcedIrreplaceable: trusted ? forced.length > 0 : useForced,
    blocked: othersSet.size,
    // overlapPct is the raw pooled figure over every in-context fact, kept for
    // continuity with the old logs; pooledPct is the one trust actually uses.
    overlapPct, pooledPct: Math.round(pooled * 100),
    pooledCount: pooledWords.size, qTokenCount: qWords.size,
    covMap, covTokens, topDoc,
    bestFactOverlap, topScore, trusted, inContext: mine.length, relevant: relevant.length,
  };
}
const FRAME_WORDS = new Set('many much long soon often quick question please tell know need want get can could would should will my me your you there their then about under any every also just still deadline deadlines time timeline timelines period rule rules day days'
  .split(' ').map(stem));
function rankForQuestion(facts, question, aliases = null) {
  const list = Array.isArray(facts) ? facts.slice() : [];
  if (list.length < 2) return list;
  const qWords = [...new Set(toks(question, aliases))].filter((w) => !FRAME_WORDS.has(w));
  const sets = list.map((f) => tokSet(f, aliases));
  const rule = qWords.filter((w) => !sets.every((s) => s.has(w)));
  const at = new Map(rule.map((w, i) => [w, i]));
  const keyed = list.map((f, i) => {
    const s = sets[i];
    const carried = rule.filter((w) => s.has(w));
    const said = qWords.filter((w) => s.has(w)).length;
    return { f, i, hits: carried.length, at: carried.map((w) => at.get(w)), density: s.size ? said / s.size : 0 };
  });
  const firstAsked = (a, b) => {
    for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return a[k] - b[k];
    return 0;
  };
  keyed.sort((a, b) => (b.hits - a.hits) || firstAsked(a.at, b.at) || (b.density - a.density) || (a.i - b.i));
  return keyed.map((k) => k.f);
}
function l0Match(cacheObj, question, want, aliases) {
  const qn = norm(question);
  const qsg = qsig(question, aliases);
  const qNumSig = numSig(question);
  const qLower = String(question).toLowerCase();
  return cacheObj.answers.find((a) => {
    if (a.provisional) return false;
    if (a.want !== want || !fresh(a)) return false;
    if (a.qn === qn) return true;
    const setMatch = (a.qsig && a.qsig === qsg) || (a.sigs && a.sigs.includes(qsg)) || (a.psigs && a.psigs.includes(qsg));
    if (!setMatch) return false;
    if (numSig(a.ck || '') !== qNumSig) return false;
    const ckLower = String(a.ck || '').toLowerCase();
    if (DIRECTIONAL.test(qLower) || DIRECTIONAL.test(ckLower)) return false;
    if (NEGSCOPE.test(qLower) || NEGSCOPE.test(ckLower)) return false;
    if (connProfile(qLower) !== connProfile(ckLower)) return false;
    return true;
  });
}

  // ---- scope data from demo/questions.js and limits from demo/config.js ----
const DATA = {
  "scope": {
    "jurisdiction": "US",
    "scopes": [
      "alabama",
      "alaska",
      "arizona",
      "arkansas",
      "california",
      "colorado",
      "connecticut",
      "delaware",
      "district_of_columbia",
      "florida",
      "georgia",
      "hawaii",
      "idaho",
      "illinois",
      "indiana",
      "iowa",
      "kansas",
      "kentucky",
      "louisiana",
      "maine",
      "maryland",
      "massachusetts",
      "michigan",
      "minnesota",
      "mississippi",
      "missouri",
      "montana",
      "nebraska",
      "nevada",
      "new_hampshire",
      "new_jersey",
      "new_mexico",
      "new_york",
      "north_carolina",
      "north_dakota",
      "ohio",
      "oklahoma",
      "oregon",
      "pennsylvania",
      "rhode_island",
      "south_carolina",
      "south_dakota",
      "tennessee",
      "texas",
      "utah",
      "vermont",
      "virginia",
      "washington",
      "west_virginia",
      "wisconsin",
      "wyoming",
      "unlisted"
    ],
    "rulePrefix": "",
    "rules": [
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Bb][Aa][Mm][Aa](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Bb][Aa][Mm][Aa](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])AL(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])AL(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "alabama"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "alaska"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Ii][Zz][Oo][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Ii][Zz][Oo][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "arizona"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "arkansas"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Cc][Aa][Ll][Ii][Ff][Oo][Rr][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Cc][Aa][Ll][Ii][Ff][Oo][Rr][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "california"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Ll][Oo][Rr][Aa][Dd][Oo](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Ll][Oo][Rr][Aa][Dd][Oo](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])CO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])CO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "colorado"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Nn][Nn][Ee][Cc][Tt][Ii][Cc][Uu][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Nn][Nn][Ee][Cc][Tt][Ii][Cc][Uu][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "connecticut"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Dd][Ee][Ll][Aa][Ww][Aa][Rr][Ee](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Dd][Ee][Ll][Aa][Ww][Aa][Rr][Ee](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])DE(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])DE(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "delaware"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn],?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?|(?<![A-Za-z0-9])[Dd][Ii][Ss][Tt][Rr][Ii][Cc][Tt]\\s+[Oo][Ff]\\s+[Cc][Oo][Ll][Uu][Mm][Bb][Ii][Aa](?![A-Za-z0-9])|(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?)|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn],?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?|(?<![A-Za-z0-9])[Dd][Ii][Ss][Tt][Rr][Ii][Cc][Tt]\\s+[Oo][Ff]\\s+[Cc][Oo][Ll][Uu][Mm][Bb][Ii][Aa](?![A-Za-z0-9])|(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?)|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "district_of_columbia"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ff][Ll][Oo][Rr][Ii][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ff][Ll][Oo][Rr][Ii][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "florida"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Gg][Ee][Oo][Rr][Gg][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Gg][Ee][Oo][Rr][Gg][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "georgia"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Hh][Aa][Ww][Aa][Ii][Ii](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Hh][Aa][Ww][Aa][Ii][Ii](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])HI(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])HI(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "hawaii"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ii][Dd][Aa][Hh][Oo](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ii][Dd][Aa][Hh][Oo](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ID(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ID(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "idaho"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ii][Ll][Ll][Ii][Nn][Oo][Ii][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ii][Ll][Ll][Ii][Nn][Oo][Ii][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "illinois"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ii][Nn][Dd][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ii][Nn][Dd][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])IN(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])IN(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "indiana"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ii][Oo][Ww][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ii][Oo][Ww][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "iowa"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "kansas"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Kk][Ee][Nn][Tt][Uu][Cc][Kk][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Kk][Ee][Nn][Tt][Uu][Cc][Kk][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "kentucky"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ll][Oo][Uu][Ii][Ss][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ll][Oo][Uu][Ii][Ss][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])LA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])LA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "louisiana"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ii][Nn][Ee](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ii][Nn][Ee](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ME(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ME(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "maine"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Rr][Yy][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Rr][Yy][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "maryland"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ss][Ss][Aa][Cc][Hh][Uu][Ss][Ee][Tt][Tt][Ss](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ss][Ss][Aa][Cc][Hh][Uu][Ss][Ee][Tt][Tt][Ss](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "massachusetts"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Cc][Hh][Ii][Gg][Aa][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Cc][Hh][Ii][Gg][Aa][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "michigan"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Nn][Nn][Ee][Ss][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Nn][Nn][Ee][Ss][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "minnesota"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Ii][Ss][Ss][Ii][Pp][Pp][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Ii][Ss][Ss][Ii][Pp][Pp][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "mississippi"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Oo][Uu][Rr][Ii](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Oo][Uu][Rr][Ii](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "missouri"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Mm][Oo][Nn][Tt][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Mm][Oo][Nn][Tt][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "montana"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Bb][Rr][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Bb][Rr][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "nebraska"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Vv][Aa][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Vv][Aa][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "nevada"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Hh][Aa][Mm][Pp][Ss][Hh][Ii][Rr][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Hh][Aa][Mm][Pp][Ss][Hh][Ii][Rr][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "new_hampshire"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Jj][Ee][Rr][Ss][Ee][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Jj][Ee][Rr][Ss][Ee][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "new_jersey"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Mm][Ee][Xx][Ii][Cc][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Mm][Ee][Xx][Ii][Cc][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "new_mexico"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Yy][Oo][Rr][Kk](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Yy][Oo][Rr][Kk](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "new_york"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "north_carolina"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "north_dakota"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Oo][Hh][Ii][Oo](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Oo][Hh][Ii][Oo](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OH(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OH(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "ohio"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Oo][Kk][Ll][Aa][Hh][Oo][Mm][Aa](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Oo][Kk][Ll][Aa][Hh][Oo][Mm][Aa](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OK(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OK(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "oklahoma"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Oo][Rr][Ee][Gg][Oo][Nn](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Oo][Rr][Ee][Gg][Oo][Nn](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OR(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OR(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "oregon"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Pp][Ee][Nn][Nn][Ss][Yy][Ll][Vv][Aa][Nn][Ii][Aa](?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Pp][Ee][Nn][Nn][Ss][Yy][Ll][Vv][Aa][Nn][Ii][Aa](?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])PA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])PA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))*$))",
        "flags": "",
        "id": "pennsylvania"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Rr][Hh][Oo][Dd][Ee]\\s+[Ii][Ss][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Rr][Hh][Oo][Dd][Ee]\\s+[Ii][Ss][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "rhode_island"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "south_carolina"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "south_dakota"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Nn][Nn][Ee][Ss][Ss][Ee][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Nn][Nn][Ee][Ss][Ss][Ee][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "tennessee"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Xx][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Xx][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "texas"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Uu][Tt][Aa][Hh](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Uu][Tt][Aa][Hh](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "utah"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Vv][Ee][Rr][Mm][Oo][Nn][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Vv][Ee][Rr][Mm][Oo][Nn][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "vermont"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![Ww][Ee][Ss][Tt]\\s+)(?<![A-Za-z0-9])[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![Ww][Ee][Ss][Tt]\\s+)(?<![A-Za-z0-9])[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "virginia"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn](?![A-Za-z0-9])(?!,?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?))|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn](?![A-Za-z0-9])(?!,?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?))|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "washington"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ww][Ee][Ss][Tt]\\s+[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ww][Ee][Ss][Tt]\\s+[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "west_virginia"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ww][Ii][Ss][Cc][Oo][Nn][Ss][Ii][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ww][Ii][Ss][Cc][Oo][Nn][Ss][Ii][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "wisconsin"
      },
      {
        "source": "^(?:(?=[\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?:(?<![A-Za-z0-9])[Ww][Yy][Oo][Mm][Ii][Nn][Gg](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9]))))(?=(?:(?!(?:{{NAMES}}|{{PLAIN}}))[\\s\\S]|(?:(?:(?<![A-Za-z0-9])[Ww][Yy][Oo][Mm][Ii][Nn][Gg](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9]))))*$)|(?![\\s\\S]*?(?:{{NAMES}}))(?=[\\s\\S]*?(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9])))(?=(?:(?!(?:{{ABBRS}}))[\\s\\S]|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9])))*$))",
        "flags": "",
        "id": "wyoming"
      }
    ],
    "fallback": "unlisted",
    "aliases": null,
    "parts": {
      "NAMES": "(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Bb][Aa][Mm][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Aa][Rr][Ii][Zz][Oo][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Aa][Rr][Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Cc][Aa][Ll][Ii][Ff][Oo][Rr][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Cc][Oo][Ll][Oo][Rr][Aa][Dd][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Cc][Oo][Nn][Nn][Ee][Cc][Tt][Ii][Cc][Uu][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Dd][Ee][Ll][Aa][Ww][Aa][Rr][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn],?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?|(?<![A-Za-z0-9])[Dd][Ii][Ss][Tt][Rr][Ii][Cc][Tt]\\s+[Oo][Ff]\\s+[Cc][Oo][Ll][Uu][Mm][Bb][Ii][Aa](?![A-Za-z0-9])|(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?)|(?:(?<![A-Za-z0-9])[Ff][Ll][Oo][Rr][Ii][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Gg][Ee][Oo][Rr][Gg][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Hh][Aa][Ww][Aa][Ii][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ii][Dd][Aa][Hh][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ii][Ll][Ll][Ii][Nn][Oo][Ii][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ii][Nn][Dd][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ii][Oo][Ww][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Kk][Ee][Nn][Tt][Uu][Cc][Kk][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ll][Oo][Uu][Ii][Ss][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Aa][Ii][Nn][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Aa][Rr][Yy][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Aa][Ss][Ss][Aa][Cc][Hh][Uu][Ss][Ee][Tt][Tt][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Ii][Cc][Hh][Ii][Gg][Aa][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Ii][Nn][Nn][Ee][Ss][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Ii][Ss][Ss][Ii][Pp][Pp][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Oo][Uu][Rr][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Mm][Oo][Nn][Tt][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Bb][Rr][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Vv][Aa][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Hh][Aa][Mm][Pp][Ss][Hh][Ii][Rr][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Jj][Ee][Rr][Ss][Ee][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Mm][Ee][Xx][Ii][Cc][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Yy][Oo][Rr][Kk](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Oo][Hh][Ii][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Oo][Kk][Ll][Aa][Hh][Oo][Mm][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Oo][Rr][Ee][Gg][Oo][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Pp][Ee][Nn][Nn][Ss][Yy][Ll][Vv][Aa][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Rr][Hh][Oo][Dd][Ee]\\s+[Ii][Ss][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Tt][Ee][Nn][Nn][Ee][Ss][Ss][Ee][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Tt][Ee][Xx][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Uu][Tt][Aa][Hh](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Vv][Ee][Rr][Mm][Oo][Nn][Tt](?![A-Za-z0-9]))|(?:(?<![Ww][Ee][Ss][Tt]\\s+)(?<![A-Za-z0-9])[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn](?![A-Za-z0-9])(?!,?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?))|(?:(?<![A-Za-z0-9])[Ww][Ee][Ss][Tt]\\s+[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ww][Ii][Ss][Cc][Oo][Nn][Ss][Ii][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])[Ww][Yy][Oo][Mm][Ii][Nn][Gg](?![A-Za-z0-9]))",
      "ABBRS": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])AL(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])CO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])DE(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])HI(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ID(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])IN(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])LA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ME(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OH(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OK(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OR(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])PA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9]))",
      "PLAIN": "(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9]))"
    }
  },
  "contexts": [
    {
      "id": "alabama",
      "label": "Alabama",
      "abbr": "AL",
      "nameSource": "(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Bb][Aa][Mm][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])AL(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Bb][Aa][Mm][Aa](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])AL(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "alaska",
      "label": "Alaska",
      "abbr": "AK",
      "nameSource": "(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Aa][Ll][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AK(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "arizona",
      "label": "Arizona",
      "abbr": "AZ",
      "nameSource": "(?:(?<![A-Za-z0-9])[Aa][Rr][Ii][Zz][Oo][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Ii][Zz][Oo][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AZ(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "arkansas",
      "label": "Arkansas",
      "abbr": "AR",
      "nameSource": "(?:(?<![A-Za-z0-9])[Aa][Rr][Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Aa][Rr][Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])AR(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "california",
      "label": "California",
      "abbr": "CA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Cc][Aa][Ll][Ii][Ff][Oo][Rr][Nn][Ii][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Cc][Aa][Ll][Ii][Ff][Oo][Rr][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CA(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "colorado",
      "label": "Colorado",
      "abbr": "CO",
      "nameSource": "(?:(?<![A-Za-z0-9])[Cc][Oo][Ll][Oo][Rr][Aa][Dd][Oo](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])CO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Ll][Oo][Rr][Aa][Dd][Oo](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])CO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "connecticut",
      "label": "Connecticut",
      "abbr": "CT",
      "nameSource": "(?:(?<![A-Za-z0-9])[Cc][Oo][Nn][Nn][Ee][Cc][Tt][Ii][Cc][Uu][Tt](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Cc][Oo][Nn][Nn][Ee][Cc][Tt][Ii][Cc][Uu][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])CT(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "delaware",
      "label": "Delaware",
      "abbr": "DE",
      "nameSource": "(?:(?<![A-Za-z0-9])[Dd][Ee][Ll][Aa][Ww][Aa][Rr][Ee](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])DE(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Dd][Ee][Ll][Aa][Ww][Aa][Rr][Ee](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])DE(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "district_of_columbia",
      "label": "District of Columbia",
      "abbr": "DC",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn],?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?|(?<![A-Za-z0-9])[Dd][Ii][Ss][Tt][Rr][Ii][Cc][Tt]\\s+[Oo][Ff]\\s+[Cc][Oo][Ll][Uu][Mm][Bb][Ii][Aa](?![A-Za-z0-9])|(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?)",
      "abbrSource": "(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn],?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?|(?<![A-Za-z0-9])[Dd][Ii][Ss][Tt][Rr][Ii][Cc][Tt]\\s+[Oo][Ff]\\s+[Cc][Oo][Ll][Uu][Mm][Bb][Ii][Aa](?![A-Za-z0-9])|(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?)|(?:(?<![A-Za-z0-9])DC(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "florida",
      "label": "Florida",
      "abbr": "FL",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ff][Ll][Oo][Rr][Ii][Dd][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ff][Ll][Oo][Rr][Ii][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])FL(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "georgia",
      "label": "Georgia",
      "abbr": "GA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Gg][Ee][Oo][Rr][Gg][Ii][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Gg][Ee][Oo][Rr][Gg][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])GA(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "hawaii",
      "label": "Hawaii",
      "abbr": "HI",
      "nameSource": "(?:(?<![A-Za-z0-9])[Hh][Aa][Ww][Aa][Ii][Ii](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])HI(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Hh][Aa][Ww][Aa][Ii][Ii](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])HI(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "idaho",
      "label": "Idaho",
      "abbr": "ID",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ii][Dd][Aa][Hh][Oo](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ID(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ii][Dd][Aa][Hh][Oo](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ID(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "illinois",
      "label": "Illinois",
      "abbr": "IL",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ii][Ll][Ll][Ii][Nn][Oo][Ii][Ss](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ii][Ll][Ll][Ii][Nn][Oo][Ii][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IL(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "indiana",
      "label": "Indiana",
      "abbr": "IN",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ii][Nn][Dd][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])IN(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ii][Nn][Dd][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])IN(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "iowa",
      "label": "Iowa",
      "abbr": "IA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ii][Oo][Ww][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ii][Oo][Ww][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])IA(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "kansas",
      "label": "Kansas",
      "abbr": "KS",
      "nameSource": "(?:(?<![A-Za-z0-9])[Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Kk][Aa][Nn][Ss][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KS(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "kentucky",
      "label": "Kentucky",
      "abbr": "KY",
      "nameSource": "(?:(?<![A-Za-z0-9])[Kk][Ee][Nn][Tt][Uu][Cc][Kk][Yy](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Kk][Ee][Nn][Tt][Uu][Cc][Kk][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])KY(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "louisiana",
      "label": "Louisiana",
      "abbr": "LA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ll][Oo][Uu][Ii][Ss][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])LA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ll][Oo][Uu][Ii][Ss][Ii][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])LA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "maine",
      "label": "Maine",
      "abbr": "ME",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Aa][Ii][Nn][Ee](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ME(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ii][Nn][Ee](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])ME(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "maryland",
      "label": "Maryland",
      "abbr": "MD",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Aa][Rr][Yy][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Rr][Yy][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MD(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "massachusetts",
      "label": "Massachusetts",
      "abbr": "MA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Aa][Ss][Ss][Aa][Cc][Hh][Uu][Ss][Ee][Tt][Tt][Ss](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Aa][Ss][Ss][Aa][Cc][Hh][Uu][Ss][Ee][Tt][Tt][Ss](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "michigan",
      "label": "Michigan",
      "abbr": "MI",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Ii][Cc][Hh][Ii][Gg][Aa][Nn](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Cc][Hh][Ii][Gg][Aa][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MI(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "minnesota",
      "label": "Minnesota",
      "abbr": "MN",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Ii][Nn][Nn][Ee][Ss][Oo][Tt][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Nn][Nn][Ee][Ss][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MN(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "mississippi",
      "label": "Mississippi",
      "abbr": "MS",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Ii][Ss][Ss][Ii][Pp][Pp][Ii](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Ii][Ss][Ss][Ii][Pp][Pp][Ii](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MS(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "missouri",
      "label": "Missouri",
      "abbr": "MO",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Oo][Uu][Rr][Ii](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Ii][Ss][Ss][Oo][Uu][Rr][Ii](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])MO(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "montana",
      "label": "Montana",
      "abbr": "MT",
      "nameSource": "(?:(?<![A-Za-z0-9])[Mm][Oo][Nn][Tt][Aa][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Mm][Oo][Nn][Tt][Aa][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])MT(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "nebraska",
      "label": "Nebraska",
      "abbr": "NE",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Bb][Rr][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Bb][Rr][Aa][Ss][Kk][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NE(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "nevada",
      "label": "Nevada",
      "abbr": "NV",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Vv][Aa][Dd][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Vv][Aa][Dd][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NV(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "new_hampshire",
      "label": "New Hampshire",
      "abbr": "NH",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Hh][Aa][Mm][Pp][Ss][Hh][Ii][Rr][Ee](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Hh][Aa][Mm][Pp][Ss][Hh][Ii][Rr][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NH(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "new_jersey",
      "label": "New Jersey",
      "abbr": "NJ",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Jj][Ee][Rr][Ss][Ee][Yy](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Jj][Ee][Rr][Ss][Ee][Yy](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NJ(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "new_mexico",
      "label": "New Mexico",
      "abbr": "NM",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Mm][Ee][Xx][Ii][Cc][Oo](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Mm][Ee][Xx][Ii][Cc][Oo](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NM(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "new_york",
      "label": "New York",
      "abbr": "NY",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Yy][Oo][Rr][Kk](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Ee][Ww]\\s+[Yy][Oo][Rr][Kk](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NY(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "north_carolina",
      "label": "North Carolina",
      "abbr": "NC",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])NC(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "north_dakota",
      "label": "North Dakota",
      "abbr": "ND",
      "nameSource": "(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Nn][Oo][Rr][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])ND(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "ohio",
      "label": "Ohio",
      "abbr": "OH",
      "nameSource": "(?:(?<![A-Za-z0-9])[Oo][Hh][Ii][Oo](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OH(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Oo][Hh][Ii][Oo](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OH(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "oklahoma",
      "label": "Oklahoma",
      "abbr": "OK",
      "nameSource": "(?:(?<![A-Za-z0-9])[Oo][Kk][Ll][Aa][Hh][Oo][Mm][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OK(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Oo][Kk][Ll][Aa][Hh][Oo][Mm][Aa](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OK(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "oregon",
      "label": "Oregon",
      "abbr": "OR",
      "nameSource": "(?:(?<![A-Za-z0-9])[Oo][Rr][Ee][Gg][Oo][Nn](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OR(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Oo][Rr][Ee][Gg][Oo][Nn](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])OR(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "pennsylvania",
      "label": "Pennsylvania",
      "abbr": "PA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Pp][Ee][Nn][Nn][Ss][Yy][Ll][Vv][Aa][Nn][Ii][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])PA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))",
      "abbrKind": "word",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Pp][Ee][Nn][Nn][Ss][Yy][Ll][Vv][Aa][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<=[A-Za-z0-9][\\s\\S]*)(?<![A-Za-z0-9])PA(?![A-Za-z0-9])(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z]))))",
        "flags": ""
      }
    },
    {
      "id": "rhode_island",
      "label": "Rhode Island",
      "abbr": "RI",
      "nameSource": "(?:(?<![A-Za-z0-9])[Rr][Hh][Oo][Dd][Ee]\\s+[Ii][Ss][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Rr][Hh][Oo][Dd][Ee]\\s+[Ii][Ss][Ll][Aa][Nn][Dd](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])RI(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "south_carolina",
      "label": "South Carolina",
      "abbr": "SC",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Cc][Aa][Rr][Oo][Ll][Ii][Nn][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SC(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "south_dakota",
      "label": "South Dakota",
      "abbr": "SD",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ss][Oo][Uu][Tt][Hh]\\s+[Dd][Aa][Kk][Oo][Tt][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])SD(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "tennessee",
      "label": "Tennessee",
      "abbr": "TN",
      "nameSource": "(?:(?<![A-Za-z0-9])[Tt][Ee][Nn][Nn][Ee][Ss][Ss][Ee][Ee](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Nn][Nn][Ee][Ss][Ss][Ee][Ee](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TN(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "texas",
      "label": "Texas",
      "abbr": "TX",
      "nameSource": "(?:(?<![A-Za-z0-9])[Tt][Ee][Xx][Aa][Ss](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Tt][Ee][Xx][Aa][Ss](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])TX(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "utah",
      "label": "Utah",
      "abbr": "UT",
      "nameSource": "(?:(?<![A-Za-z0-9])[Uu][Tt][Aa][Hh](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Uu][Tt][Aa][Hh](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])UT(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "vermont",
      "label": "Vermont",
      "abbr": "VT",
      "nameSource": "(?:(?<![A-Za-z0-9])[Vv][Ee][Rr][Mm][Oo][Nn][Tt](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Vv][Ee][Rr][Mm][Oo][Nn][Tt](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VT(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "virginia",
      "label": "Virginia",
      "abbr": "VA",
      "nameSource": "(?:(?<![Ww][Ee][Ss][Tt]\\s+)(?<![A-Za-z0-9])[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![Ww][Ee][Ss][Tt]\\s+)(?<![A-Za-z0-9])[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])VA(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "washington",
      "label": "Washington",
      "abbr": "WA",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn](?![A-Za-z0-9])(?!,?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?))",
      "abbrSource": "(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ww][Aa][Ss][Hh][Ii][Nn][Gg][Tt][Oo][Nn](?![A-Za-z0-9])(?!,?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?))|(?:(?<![A-Za-z0-9])WA(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "west_virginia",
      "label": "West Virginia",
      "abbr": "WV",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ww][Ee][Ss][Tt]\\s+[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ww][Ee][Ss][Tt]\\s+[Vv][Ii][Rr][Gg][Ii][Nn][Ii][Aa](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WV(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "wisconsin",
      "label": "Wisconsin",
      "abbr": "WI",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ww][Ii][Ss][Cc][Oo][Nn][Ss][Ii][Nn](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ww][Ii][Ss][Cc][Oo][Nn][Ss][Ii][Nn](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WI(?![A-Za-z0-9])))",
        "flags": ""
      }
    },
    {
      "id": "wyoming",
      "label": "Wyoming",
      "abbr": "WY",
      "nameSource": "(?:(?<![A-Za-z0-9])[Ww][Yy][Oo][Mm][Ii][Nn][Gg](?![A-Za-z0-9]))",
      "abbrSource": "(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9]))",
      "abbrKind": "plain",
      "rule": {
        "source": "(?:(?:(?<![A-Za-z0-9])[Ww][Yy][Oo][Mm][Ii][Nn][Gg](?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])WY(?![A-Za-z0-9])))",
        "flags": ""
      }
    }
  ],
  "unlisted": {
    "id": "unlisted",
    "label": "a question that names no state"
  },
  "limits": {
    "questionMaxChars": 300,
    "sessionFactsMax": 40,
    "sessionFactClaimMaxChars": 400
  }
};
  const reOf = (r) => new RegExp(r.source, r.flags);
  function unpart(src, parts) {
    return parts ? src.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(parts, k) ? parts[k] : m)) : src;
  }
  const SCOPE_TABLE = { jurisdiction: DATA.scope.jurisdiction, scopes: DATA.scope.scopes, rules: DATA.scope.rules.map((r) => [new RegExp(unpart(DATA.scope.rulePrefix + r.source, DATA.scope.parts), r.flags), r.id]), fallback: DATA.scope.fallback };
  if (DATA.scope.aliases) SCOPE_TABLE.aliases = DATA.scope.aliases;
  const CONTEXTS = DATA.contexts.map((c) => Object.assign({}, c, { rule: c.rule ? reOf(c.rule) : null }));
  const UNLISTED = DATA.unlisted;
  function labelOf(contextId) {
    const c = CONTEXTS.find((x) => x.id === contextId);
    return c ? c.label : UNLISTED.label;
  }
  // ---- demo/questions.js, word for word ----
function statesNamed(text) {
  const t = String(text || '');
  const hasName = CONTEXTS.some((c) => new RegExp(c.nameSource).test(t));
  const hits = [];
  for (const c of CONTEXTS) {
    const sources = [c.nameSource];
    if (c.abbrKind !== 'word' || !hasName) sources.push(c.abbrSource);
    for (const src of sources) {
      const re = new RegExp(src, 'g');
      let m;
      while ((m = re.exec(t))) {
        hits.push({ id: c.id, at: m.index, end: m.index + m[0].length });
        if (!m[0].length) re.lastIndex++;
      }
    }
  }
  hits.sort((a, b) => a.at - b.at || (b.end - b.at) - (a.end - a.at));
  const ids = [];
  let end = -1;
  for (const h of hits) {
    if (h.at < end) continue;
    end = h.end;
    if (!ids.includes(h.id)) ids.push(h.id);
  }
  return ids;
}

  // ---- the names the engine.js pieces call ----
  const core = { bm25, toks, skey, norm, numSig, TTL, contextOf, ctx, qsig, TIMEY, RETRIEVAL_DEFAULTS, usable };
  const Q = { SCOPE_TABLE, CONTEXTS, labelOf };
  const config = { LIMITS: DATA.limits };

  // ---- demo/engine.js, word for word ----
const domainOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
function refusedFor(question, liveFacts, want, R) {
  const pool = core.bm25(question, liveFacts, R).slice(0, R.poolSize);
  const qWords = new Set(core.toks(question, R.aliases));
  const out = [];
  for (const { doc } of pool) {
    if (core.skey(doc.context) === want) continue;
    const dt = new Set(core.toks(doc.claim, R.aliases));
    let hit = 0;
    for (const w of qWords) if (dt.has(w)) hit++;
    const cov = qWords.size ? hit / qWords.size : 0;
    if (cov >= R.minFactCoverage) out.push({ factId: doc.id, contextId: doc.context.entity_type, claim: doc.claim });
  }
  return out;
}
const FACT_ID = /^[A-Za-z0-9_-]{1,40}$/;
function sanitizeFacts(list, origin) {
  const known = new Set(Q.CONTEXTS.map((c) => c.id));
  const out = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (!f || typeof f !== 'object' || !FACT_ID.test(String(f.id || '')) || !known.has(f.contextId)) continue;
    const claim = String(f.claim || '').replace(/\s+/g, ' ').trim().slice(0, config.LIMITS.sessionFactClaimMaxChars);
    if (!claim) continue;
    const s = f.source && typeof f.source === 'object' ? f.source : {};
    const url = /^https?:\/\//.test(String(s.url || '')) ? String(s.url).slice(0, 500) : '';
    out.push({ id: String(f.id), contextId: f.contextId, claim, source: { title: String(s.title || '').slice(0, 200), url, domain: domainOf(url), kind: ['web', 'model', 'mock'].includes(s.kind) ? s.kind : 'web' }, origin });
    if (out.length >= (origin === 'session' ? config.LIMITS.sessionFactsMax : 500)) break;
  }
  return out;
}
function coreFact(f) {
  const scope = { entity_type: f.contextId, jurisdiction: Q.SCOPE_TABLE.jurisdiction };
  return {
    id: f.id, _k: core.norm(f.claim).slice(0, 110) + '|' + core.skey(scope) + '|' + core.numSig(f.claim),
    claim: f.claim, context: scope, volatility: 'low', ttl_days: core.TTL.low,
    createdAt: new Date().toISOString(), uses: 0,
    source: { kind: f.source.kind === 'model' ? 'gap-fill' : 'web', ref: f.source.url || null }, visibility: 'sector',
  };
}
function answersFromRun(run, factIds) {
  const out = [];
  if (!run || !Array.isArray(run.steps) || !Array.isArray(run.questions)) return out;
  const seen = new Set();
  for (const s of run.steps) {
    const q = run.questions.find((x) => x.n === s.n);
    const w = s && s.with;
    if (!q || !w || w.status !== 'ok' || !w.answer || w.outcome === 'fresh_only' || core.TIMEY.test(q.text)) continue;
    const contextId = core.contextOf(q.text, Q.SCOPE_TABLE);
    if (contextId === Q.SCOPE_TABLE.fallback) continue;
    const ids = [...new Set([...(w.used || []), ...(w.filed || [])])];
    if (!ids.length || !ids.every((id) => factIds.has(id))) continue;
    const qn = core.norm(q.text);
    const want = core.skey(core.ctx(q.text, Q.SCOPE_TABLE));
    if (seen.has(want + '|' + qn)) continue;
    seen.add(want + '|' + qn);
    out.push({
      qn, qsig: core.qsig(q.text, core.RETRIEVAL_DEFAULTS.aliases), ck: q.text, want, answer: String(w.answer).slice(0, 4000),
      ids, createdAt: new Date().toISOString(), ttl_days: core.TTL.low,
    });
  }
  return out;
}

  // ---- the HabitatRecall wrapper (recallRuntime in demo/build-recall.js) ----
const NOTE_LOOKUP = 'Found by the brain\'s lookup. In a full run a small model checks the match before answering.';
const DISCLAIMER = 'Agent research from public sources. Not legal advice. Not reviewed by a lawyer.';
const NOTE_TWO_STATES = 'This question names more than one state. The rules differ by state, so the brain gives no answer for it. Ask about one state at a time.';
const NOTE_CLOSEST = 'Closest on file. It does not answer this question.';
const KINDS = ['on_file_exact', 'on_file', 'closest', 'wrong_state', 'not_on_file', 'need_state', 'fresh_only', 'two_states'];
// Words a question uses to ask, never to name a rule ("how many", "how
// long", "the deadline", "quick one"). Core's STOP list already drops what,
// when, how, does, have, must and the like. Stemmed with core's own stem.
// "insurance" names the field every question is in, never one rule of it
// ("Ohio car insurance: the lowest liability limits?" asks about limits).
const FRAME = new Set('many much long soon often quick question please tell know need want get can could would should will my me your you there their then about under any every also just still deadline deadlines time timeline rule rules insurance'.split(' ').map((w) => stem(w)));
// The same thresholds the recorded runs used: demo/engine.js passes
// core's RETRIEVAL_DEFAULTS, unchanged, to runHabitat and to its lookup.
const R = Object.assign({}, RETRIEVAL_DEFAULTS);
if (!R.aliases && SCOPE_TABLE.aliases) R.aliases = SCOPE_TABLE.aliases;
const clock = () => (typeof performance !== 'undefined' && performance && typeof performance.now === 'function' ? performance.now() : Date.now());
const ms1 = (x) => Math.round(Math.max(0, x) * 1000) / 1000;
const wantOf = (id) => skey({ entity_type: id, jurisdiction: SCOPE_TABLE.jurisdiction || 'US' });
let S = null;

// bm25 is pure: the same question over the same facts with the same
// settings gives the same ranking. need_state asks core's selectCandidates
// once per state on one question, and each call ranks every fact again, so
// within one ask() the ranking is kept and reused. Nothing about the result
// changes (the parity test checks it); only the repeated work goes.
const bm25Pure = bm25;
let bm25Memo = null;
bm25 = function (query, docs, opts) {
  const o = opts || {};
  if (!bm25Memo) return bm25Pure(query, docs, opts);
  const key = [query, o.usesBoost, o.idfShrinkPrior].join('\u0000');
  const hit = bm25Memo.find((m) => m.key === key && m.docs === docs && m.aliases === (o.aliases || null));
  if (hit) return hit.out;
  const out = bm25Pure(query, docs, opts);
  bm25Memo.push({ key, docs, aliases: o.aliases || null, out });
  return out;
};

// What a researched question cost the agent without Habitat in this run:
// the mean of its answered steps' measured cost. Never a typed-in number.
function researchCost(run) {
  let total = 0;
  let n = 0;
  for (const s of (run && Array.isArray(run.steps) ? run.steps : [])) {
    const w = s && s.without;
    if (w && w.status === 'ok' && typeof w.costUsd === 'number' && isFinite(w.costUsd) && w.costUsd > 0) { total += w.costUsd; n++; }
  }
  return { usd: n ? Math.round(total / n * 1e6) / 1e6 : null, steps: n };
}

function namesIn(q) {
  if (typeof statesNamed === 'function') {
    try { const r = statesNamed(q); return Array.isArray(r) ? r.slice() : []; } catch (e) { return []; }
  }
  const hits = [];
  for (const c of CONTEXTS) {
    if (!c.rule) continue;
    const re = new RegExp(c.rule.source, c.rule.flags.replace(/[gy]/g, ''));
    const m = re.exec(q);
    if (m) hits.push({ id: c.id, at: m.index });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.id);
}

function load(run) {
  S = null;
  if (!run || typeof run !== 'object' || !Array.isArray(run.facts)) return { ok: false, facts: 0, answers: 0, wouldCostUsd: null };
  // The server's ask does exactly this with a recorded run (demo/engine.js ask()).
  const clean = sanitizeFacts(run.facts, 'base');
  const byId = new Map();
  for (const f of clean) if (!byId.has(f.id)) byId.set(f.id, f);
  const orig = new Map();
  for (const f of run.facts) if (f && typeof f === 'object' && !orig.has(String(f.id))) orig.set(String(f.id), f);
  const facts = [...byId.values()].map(coreFact);
  let answers = [];
  try { answers = answersFromRun(run, new Set(byId.keys())); } catch (e) { answers = []; }
  const prov = run.provenance && typeof run.provenance === 'object' ? run.provenance : {};
  const kind = ['live-api', 'mock', 'rehearsal'].includes(prov.kind) ? prov.kind : 'unknown';
  const labels = new Map();
  for (const c of (Array.isArray(run.contexts) ? run.contexts : [])) if (c && c.id) labels.set(String(c.id), String(c.label || c.id));
  S = {
    cache: { facts, answers }, live: facts.filter(usable), byId, orig, labels,
    cost: researchCost(run), runKind: kind,
    run: { id: String(run.id || ''), title: String(run.title || ''), recordedAt: String(prov.recordedAt || ''), memoryAtStart: prov.memoryAtStart ? String(prov.memoryAtStart) : null },
  };
  // Index once, here, so the first question is as fast as the rest: core
  // keeps each fact's words in its own memo (tokSet), and a few throwaway
  // lookups warm the rest. The scope rules are large regexes that the
  // browser compiles to fast code only after running them a few times;
  // without this the first question took about 19 ms on 500 facts, the
  // rest about 1 ms. Pure: nothing is stored but memos.
  for (const f of S.live) tokSet(f, R.aliases);
  try {
    const st = CONTEXTS[0] ? ' ' + CONTEXTS[0].label : '';
    for (let i = 0; i < 2; i++) { ask('claim days' + st); ask('claim days'); }
  } catch (e) { /* warm-up only */ }
  return { ok: true, facts: facts.length, answers: answers.length, wouldCostUsd: S.cost.usd, costSteps: S.cost.steps, runKind: kind };
}

const stateLabel = (id) => (id == null ? null : (S && S.labels.get(id)) || labelOf(id));

function factOut(id) {
  const f = S.byId.get(id);
  if (!f) return null;
  const o = S.orig.get(id) || {};
  const os = o.source && typeof o.source === 'object' ? o.source : {};
  const step = Number.isInteger(o.filedAtStep) ? o.filedAtStep : null;
  return {
    id: f.id, claim: f.claim, state: f.contextId, stateLabel: stateLabel(f.contextId),
    source: {
      title: f.source.title, url: f.source.url,
      domain: f.source.domain || String(os.domain || '').slice(0, 100),
      kind: f.source.kind, basis: ['cited', 'answer-cited', 'returned', 'none'].includes(os.basis) ? os.basis : 'none',
    },
    learned: {
      step, carriedOver: step === 0, runId: S.run.id, runTitle: S.run.title, recordedAt: S.run.recordedAt,
      memoryAtStart: step === 0 ? S.run.memoryAtStart : null,
    },
  };
}
const factsOf = (ids) => ids.map(factOut).filter(Boolean);

// The topic check: the browser's stand-in for the small-model gate, in code.
// Core's lookup matches on shared words, so a question about one rule can
// find a fact about another rule of the same state ("accept or reject" can
// find the acknowledge deadline: both share "insurer", "claim", "days").
// The question's topic terms are its stemmed content words (core's toks)
// minus the state's own name and abbreviation, minus FRAME, minus every word
// carried by most facts on file for that state (or by most facts on file
// at all): those words are shared by the rules, so they cannot tell one
// rule from another ("insurer", "claim", "days"). This is decided from the
// data at each ask, never from a typed-in list of topic words.
// - If topic terms remain, a fact answers only if it carries at least one,
//   and at least half as many as the candidate that carries the most (so a
//   question about auto liability limits is not answered by an uninsured
//   motorist fact that shares only "coverage"; a question about two rules
//   still gets one fact for each). A term no fact of this state carries (a
//   topic never researched here) counts, so a question about something new
//   finds no answer.
// - If none remain, the question uses only words most of this state's facts
//   share, and a fact answers only if it carries every content word.
// With one fact on file for a state every word of it is "most", so that
// fact answers only a question all of whose content words it carries: the
// check errs toward "closest", never toward a wrong answer.
function topicOf(q, stateId) {
  const c = CONTEXTS.find((x) => x.id === stateId);
  const own = new Set(c ? toks(c.label + ' ' + (c.abbr || ''), R.aliases) : []);
  const words = [...new Set(toks(q, R.aliases))].filter((w) => !own.has(w) && !FRAME.has(w));
  const facts = S.live.filter((f) => f.context.entity_type === stateId);
  const carried = new Map();
  for (const f of facts) for (const w of tokSet(f, R.aliases)) carried.set(w, (carried.get(w) || 0) + 1);
  if (!S.carriedAll) {
    S.carriedAll = new Map();
    for (const f of S.live) for (const w of tokSet(f, R.aliases)) S.carriedAll.set(w, (S.carriedAll.get(w) || 0) + 1);
  }
  const most = (map, n, w) => 2 * (map.get(w) || 0) > n;
  const terms = words.filter((w) => !most(carried, facts.length, w) && !most(S.carriedAll, S.live.length, w));
  const hits = (f) => { const t = tokSet(f, R.aliases); return terms.filter((w) => t.has(w)).length; };
  const pick = (cands) => {
    if (!terms.length) return cands.filter((f) => { const t = tokSet(f, R.aliases); return words.every((w) => t.has(w)); });
    const n = cands.map(hits);
    const best = Math.max(0, ...n);
    return cands.filter((f, i) => n[i] > 0 && 2 * n[i] >= best);
  };
  return { words, terms, pick };
}

// Word families, for the topic check and the order only (core's lookup
// always gets the question as typed). Core's stem keeps "acknowledgment"
// apart from "acknowledge" ("acknowledgment" against "acknowledg"), so
// "Texas claim acknowledgment deadline" shared no topic word with the
// acknowledgment rule. A question word is read as the shortest word of the
// state's facts it starts with (at least 6 letters), so "acknowledgment"
// asks for what "acknowledge" names. Decided from the facts on file, never
// from a typed-in word list.
function familyText(q, stateId) {
  const have = new Set();
  for (const f of S.live) if (f.context.entity_type === stateId) for (const w of tokSet(f, R.aliases)) have.add(w);
  const near = (w) => {
    if (w.length < 6 || /\d/.test(w)) return null;
    let best = null;
    for (const h of have) {
      if (h.length < 6 || h.length >= w.length || /\d/.test(h)) continue;
      if (w.startsWith(h) && (!best || h.length < best.length)) best = h;
    }
    return best;
  };
  return q.split(/(\s+)/).map((part) => {
    const t = toks(part, R.aliases);
    const h = t.length === 1 ? near(t[0]) : null;
    return h ? part.replace(/[A-Za-z][A-Za-z'-]*/, h) : part;
  }).join('');
}

// The order of the facts shown: core's rankForQuestion. Facts it cannot
// tell apart (they carry the same words of the question) keep that order,
// except that the fact that says the asked rule's words more often comes
// first: "must pay or deny ... unless the failure to pay" is the rule to
// pay; "must acknowledge the claim ... unless the insurer pays the claim"
// names paying once, in passing. The asked rule's words are the question's
// words other than the state's name and the words most facts on file carry
// ("insurer", "claim"). Never drops a fact.
function orderFor(list, qf, stateId) {
  const ranked = rankForQuestion(list, qf, R.aliases);
  if (ranked.length < 2) return ranked;
  if (!S.carriedAll) { S.carriedAll = new Map(); for (const f of S.live) for (const w of tokSet(f, R.aliases)) S.carriedAll.set(w, (S.carriedAll.get(w) || 0) + 1); }
  const qWords = [...new Set(toks(qf, R.aliases))].filter((w) => !FRAME.has(w));
  const c = CONTEXTS.find((x) => x.id === stateId);
  const own = new Set(c ? toks(c.label + ' ' + (c.abbr || ''), R.aliases) : []);
  const rare = qWords.filter((w) => !own.has(w) && 2 * (S.carriedAll.get(w) || 0) <= S.live.length);
  const keyOf = (f) => { const s = tokSet(f, R.aliases); return qWords.filter((w) => s.has(w)).join(' '); };
  const posOf = (f) => -tokArr(f, R.aliases).filter((w) => rare.includes(w)).length;
  const groups = new Map();
  for (const f of ranked) { const k = keyOf(f); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  return [].concat(...[...groups.values()].map((g) => g.map((f, i) => ({ f, i, p: posOf(f) })).sort((a, b) => (a.p - b.p) || (a.i - b.i)).map((x) => x.f)));
}

function decide(text) {
  let q = typeof text === 'string' ? text : (text == null ? '' : String(text));
  q = q.replace(/\s+/g, ' ').trim();
  let truncated = false;
  if (q.length > DATA.limits.questionMaxChars) { q = q.slice(0, DATA.limits.questionMaxChars).trim(); truncated = true; }
  const r = {
    kind: 'not_on_file', question: q, state: null, stateLabel: null, statesNamed: [], facts: [], setAside: [], setAsideStates: [], byState: [],
    answer: null, ms: 0, wouldCostUsd: S ? S.cost.usd : null, note: null, disclaimer: DISCLAIMER,
    runKind: S ? S.runKind : null, testData: !S || S.runKind !== 'live-api', truncated,
  };
  r.statesNamed = namesIn(q);
  if (!S) { r.note = 'No recorded run is loaded.'; return r; }
  if (!q) { r.note = 'Type a question.'; return r; }
  const state = contextOf(q, SCOPE_TABLE);
  const named = state !== SCOPE_TABLE.fallback;
  if (named) { r.state = state; r.stateLabel = stateLabel(state); }
  // 1. Time-sensitive: core's TIMEY rule skips memory on purpose.
  if (TIMEY.test(q)) { r.kind = 'fresh_only'; return r; }
  // Two or more states named: no single-state answer. Core files such a
  // question under no state and does not read memory for it. What each
  // named state has on file for these words is listed by state, never as
  // one answer (r.facts stays empty).
  if (!named && r.statesNamed.length > 1) {
    r.kind = 'two_states';
    r.note = NOTE_TWO_STATES;
    for (const id of r.statesNamed) {
      const sel = selectCandidates(q, S.live, wantOf(id), false, R);
      const facts = factsOf(sel.candidates.map((f) => f.id));
      if (facts.length) r.byState.push({ state: id, stateLabel: stateLabel(id), facts });
    }
    return r;
  }
  // A state is named, but it is not one the scope table tracks (only
  // statesNamed from demo/questions.js can tell). Core's own lookup then
  // has nothing for it and sets every matching fact aside, so do the same.
  const untracked = !named && typeof statesNamed === 'function' && r.statesNamed.length > 0;
  if (untracked) r.stateNotTracked = true;
  // 2. No state named: what each state has on file for these words.
  if (!named && !untracked) {
    r.kind = 'need_state';
    const pool = bm25(q, S.live, R).slice(0, R.poolSize);
    const seen = [];
    for (const { doc } of pool) if (!seen.includes(doc.context.entity_type)) seen.push(doc.context.entity_type);
    for (const id of seen) {
      const sel = selectCandidates(q, S.live, wantOf(id), false, R);
      const facts = factsOf(sel.candidates.map((f) => f.id));
      if (facts.length) r.byState.push({ state: id, stateLabel: stateLabel(id), facts });
    }
    r.facts = [].concat(...r.byState.map((g) => g.facts));
    return r;
  }
  const want = skey(ctx(q, SCOPE_TABLE));
  // 3. Asked before: core's exact-repeat match against the run's answers.
  const ex = l0Match(S.cache, q, want, R.aliases);
  if (ex) {
    r.kind = 'on_file_exact';
    r.answer = ex.answer;
    // The facts behind the recorded answer, in the same order as a lookup's
    // (the recorded answer's words are never changed).
    const liveById = new Map(S.live.map((f) => [f.id, f]));
    const known = ex.ids.map((id) => liveById.get(id)).filter(Boolean);
    r.facts = factsOf([...orderFor(known, familyText(q, state), state).map((f) => f.id), ...ex.ids.filter((id) => !liveById.has(id))]);
    r.exactWording = ex.qn === norm(q);
    r.recordedQuestion = ex.ck;
    return r;
  }
  // 4. Core's lookup and context filter.
  const sel = selectCandidates(q, S.live, want, false, R);
  r.setAside = sel.blocked ? factsOf(refusedFor(q, S.live, want, R).map((x) => x.factId)) : [];
  // The states those facts are about, each once, in first-seen order.
  for (const f of r.setAside) if (!r.setAsideStates.some((x) => x.state === f.state)) r.setAsideStates.push({ state: f.state, stateLabel: f.stateLabel });
  if (sel.candidates.length) {
    // 5. The topic check (topicOf): only facts on the question's topic answer.
    const qf = familyText(q, state);
    const topic = topicOf(qf, state);
    r.topicTerms = topic.terms.slice();
    const on = topic.pick(sel.candidates);
    // 6. The order (orderFor): core's rankForQuestion, as a composed answer is ordered,
    // so the rule asked about comes first and an exception to it after.
    if (on.length) {
      r.kind = 'on_file';
      r.facts = factsOf(orderFor(on, qf, state).map((f) => f.id));
      r.note = NOTE_LOOKUP;
      return r;
    }
    // Facts for this state matched the words, but none is on its topic.
    r.kind = 'closest';
    r.facts = factsOf(orderFor(sel.candidates, qf, state).map((f) => f.id));
    r.note = NOTE_CLOSEST;
    return r;
  }
  if (r.setAside.length) { r.kind = 'wrong_state'; return r; }
  r.kind = 'not_on_file';
  r.hadFacts = S.live.some((f) => f.context.entity_type === state);
  return r;
}

function ask(text) {
  const t0 = clock();
  let r;
  bm25Memo = [];
  try { r = decide(text); } catch (e) {
    r = { kind: 'not_on_file', question: '', state: null, stateLabel: null, statesNamed: [], facts: [], setAside: [], setAsideStates: [], byState: [], answer: null, ms: 0, wouldCostUsd: S ? S.cost.usd : null, note: 'This question could not be read.', disclaimer: DISCLAIMER, runKind: S ? S.runKind : null, testData: !S || S.runKind !== 'live-api', truncated: false, failed: true };
    // Not silent: a bug here shows in the console, and the result says so.
    try { if (typeof console !== 'undefined' && console && console.error) console.error('HabitatRecall.ask failed:', e); } catch (e2) { /* no console */ }
  }
  bm25Memo = null;
  r.ms = ms1(clock() - t0);
  return r;
}

root.HabitatRecall = Object.freeze({
  load, ask, KINDS, NOTE_LOOKUP, NOTE_CLOSEST, DISCLAIMER,
  contextIdOf: (t) => contextOf(String(t == null ? '' : t), SCOPE_TABLE),
  labelOf, statesNamed: (t) => namesIn(String(t == null ? '' : t)),
  // For tests: the core functions inside this file, to compare with core.js.
  _core: { selectCandidates, l0Match, bm25, toks, contextOf, skey, ctx, TIMEY, RETRIEVAL_DEFAULTS, SCOPE_TABLE },
  _state: () => S,
});
})(typeof globalThis !== 'undefined' ? globalThis : this);
