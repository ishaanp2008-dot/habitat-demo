/* GENERATED FILE. Do not edit it by hand.
   Habitat's engine for the browser: core.js and the demo engine (demo/engine.js and what it
   requires), unchanged, each wrapped in a function with its own require, plus small shims for
   the Node built-ins they use. Live mode (lib/live.js) runs both agents on it in the visitor's
   browser, against the Anthropic API, with the visitor's own key. It defines one global, HabitatEngine.
   Made by demo/build-browser-engine.js from these inputs (the same inputs always give the same file):
     - core.js (sha256 7883c12b5950a9bf)
     - demo/config.js (sha256 3531972599327d4c)
     - demo/engine.js (sha256 3e443ee635d31c32)
     - demo/questions.js (sha256 cd2ff4737b56262c)
     - demo/transport.js (sha256 cf0610743563127b)
     - demo/validate.js (sha256 d3de5ac65a666a56)
     - shims (@anthropic-ai/sdk, @netlify/blobs, crypto, fs, os, path) and the loader in demo/build-browser-engine.js (sha256 57b01344da0803d1)
   Engine source hash: 1a385dfeb4dd74b8
   Rebuild: node demo/build-browser-engine.js   Check it is current: node demo/build-browser-engine.js --check
*/
(function (root) {
  var SOURCE_HASH = "1a385dfeb4dd74b8";
  var GLOBAL_NAME = "HabitatEngine";
  var MODULES = {};
  var SHIM_BODIES = {};

  // ---- core.js, unchanged ----
  MODULES["core.js"] = { file: "/habitat/core.js", dir: "/habitat", requires: {"fs":"shim:fs","path":"shim:path","crypto":"shim:crypto","@anthropic-ai/sdk":"shim:@anthropic-ai/sdk","@netlify/blobs":"shim:@netlify/blobs"}, fn: function (exports, require, module, __filename, __dirname, process) {
// Shared pipeline logic used by BOTH server.js (the API/website) and
// stress-test.js / agent-example.js / compare-cli.js (CLI tools). Extracted
// here so none of them can ever drift from each other -- "run it myself
// outside the website" only means something if it's provably the exact same
// code path, not a reimplementation.
//
// The retrieval/gate/gap-fill engine below is a direct, faithful port of a
// separately-authored spec (HABITAT-SPEC.md): similarity decides whether to
// look, context decides whether to serve. See that document for the reasoning
// behind each decision -- several look wrong until you know what they defend
// against. The only things layered on top of that spec here are: real model
// calls (the spec's reference implementation stubs them), persistence across
// requests (files locally, Netlify Blobs in production), and multi-tenancy
// (one company = one API key = one isolated brain).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Anthropic = require('@anthropic-ai/sdk');

const DATA_DIR = process.env.DATA_DIR || __dirname;
const CACHE_PATH = path.join(DATA_DIR, 'cache.json');
const RUNS_PATH = path.join(DATA_DIR, 'runs.jsonl');
const PROFILE_PATH = path.join(DATA_DIR, 'profile.json');

// RESEARCH is whatever the caller wants to test/deploy. HELPER runs the
// gate, the gap-fill and nothing else -- all constrained, short-output
// judgment tasks where the smallest model is not a compromise. Pairing a
// large research model with a small helper is where the per-hit cost
// multiple comes from, so the two must never be forced to be the same.
const RESEARCH_MODEL = 'claude-sonnet-5';
const CHEAP_MODEL = 'claude-haiku-4-5-20251001';

const PRICE = {
  'claude-opus-5': { in: 5, out: 25 },
  'claude-sonnet-5': { in: 2, out: 10 },
  'claude-haiku-4-5-20251001': { in: 1, out: 5 },
};
// Sonnet-5's {in:2,out:10} is INTRODUCTORY pricing ending 2026-08-31; the
// standard rate is {in:3,out:15}. Date-gated here so a calibration run in
// September does not silently understate research cost by a third.
const SONNET_INTRO_ENDS = Date.parse('2026-09-01T00:00:00Z');
const SONNET_STANDARD = { in: 3, out: 15 };
function priceOf(model) {
  if (model === 'claude-sonnet-5' && Date.now() >= SONNET_INTRO_ENDS) return SONNET_STANDARD;
  return PRICE[model] || PRICE[RESEARCH_MODEL];
}
const SEARCH_COST = 0.01;
function costOf(model, usage, searchCount) {
  const p = priceOf(model);
  const u = usage || {};
  // Cache writes bill at 1.25x input, cache reads at 0.1x -- neither lands
  // in input_tokens, and a caller using cache_control must not undercount.
  return (u.input_tokens || 0) / 1e6 * p.in
    + (u.cache_creation_input_tokens || 0) / 1e6 * p.in * 1.25
    + (u.cache_read_input_tokens || 0) / 1e6 * p.in * 0.1
    + (u.output_tokens || 0) / 1e6 * p.out + (searchCount || 0) * SEARCH_COST;
}

// --- Storage backend ---------------------------------------------------------
// Netlify's compute is serverless and stateless -- there's no persistent
// filesystem, so plain files silently vanish between requests there (worse,
// Lambda's filesystem is actually read-only, so a write throws immediately).
// Netlify Blobs is Netlify's own durable key-value store, built for exactly
// this. Everywhere else (local dev, a VPS) keeps using plain files,
// completely unchanged from before.
//
// process.env.NETLIFY is only set during the BUILD step, not at request time,
// so it can't be used to detect "am I currently running as a deployed
// function." AWS_LAMBDA_FUNCTION_NAME is the reliable signal instead --
// Netlify's classic Functions run on Lambda under the hood, and AWS sets
// this for every real invocation.
// HABITAT_STORE=file forces plain files even where the line below would pick
// Netlify Blobs (Vercel also sets AWS_LAMBDA_FUNCTION_NAME, and has no Blobs).
// Unset, nothing changes.
const USE_BLOBS = process.env.HABITAT_STORE !== 'file' && !!(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
let getBlobStore = null;
if (USE_BLOBS) {
  getBlobStore = require('@netlify/blobs').getStore;
}
function blobStore() {
  // Netlify normally auto-injects Blobs credentials into a function's
  // environment, but that doesn't happen for classic Lambda-style functions
  // (which is what serverless-http produces here) -- so fall back to
  // explicit siteID/token if they're set, same as Netlify's own error
  // message recommends.
  if (process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN) {
    return getBlobStore({ name: 'habitat', siteID: process.env.NETLIFY_SITE_ID, token: process.env.NETLIFY_AUTH_TOKEN });
  }
  return getBlobStore('habitat');
}

// Generic async get/set that everything else in this file goes through, so
// the two backends stay interchangeable. fileName/blobKey both point at the
// same logical value under each backend.
// No read memo, deliberately. A text memo keyed on (mtime,size) was measured
// worth only ~0.5ms/request warm at 5k facts, and it shipped two footguns:
// stale-forever serves after an external same-size mtime-preserving replace,
// and unbounded growth across tenants (the full JSON text of every store ever
// touched). Half a millisecond does not buy that risk.
// Blob-mode optimistic concurrency: the etag rides the SNAPSHOT it belongs
// to (a non-enumerable property on the returned object), never a process-
// level memo. A memo consulted at write time was defeated from inside the
// process: writer A's success refreshed it, and writer B's STALE snapshot
// then passed the check against the new etag -- no conflict, silent
// clobber. Binding to the snapshot makes every stale write 412 and take
// the merge path, same-process or cross-instance alike.
function tagSnapshot(obj, etag) {
  if (obj && typeof obj === 'object') {
    try { Object.defineProperty(obj, '_etag', { value: etag, enumerable: false, configurable: true }); } catch (e) { /* frozen inputs stay untagged */ }
  }
  return obj;
}
async function kvGet(fileName, blobKey, fallback) {
  if (USE_BLOBS) {
    const res = await blobStore().getWithMetadata(blobKey, { type: 'json' });
    if (!res || res.data === null || res.data === undefined) return fallback;
    return tagSnapshot(res.data, res.etag || null);
  }
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8'));
  } catch (e) {
    return fallback;
  }
}
async function kvSet(fileName, blobKey, value, assertTag) {
  if (USE_BLOBS) {
    // assertTag === undefined -> unconditional write (append-ish stores where
    // last-writer-wins is acceptable). null -> the snapshot saw NO existing
    // blob, so the write asserts creation. string -> compare-and-swap.
    const opts = assertTag === undefined ? {} : (assertTag === null ? { onlyIfNew: true } : { onlyIfMatch: assertTag });
    const res = await blobStore().setJSON(blobKey, value, opts);
    const conditional = assertTag !== undefined;
    // The SDK reports {modified:true, etag:''} for some non-412 failures --
    // a conditional write that "succeeded" without producing an etag is not
    // proof of persistence. Treat both shapes as a conflict and retry.
    if (conditional && (!res || res.modified === false || !res.etag)) {
      const err = new Error('kv conflict: ' + blobKey);
      err.code = 'KV_CONFLICT';
      throw err;
    }
    if (res && res.etag) tagSnapshot(value, res.etag);
    return;
  }
  const fullPath = path.join(DATA_DIR, fileName);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  // Compact on purpose: pretty-printing measured 31% size overhead (6.8MB vs
  // 5.2MB at 10k facts), paid on every read AND write -- and in blob mode
  // that is network traffic, not just disk. Use jq for human inspection.
  //
  // ATOMIC on purpose: a bare writeFileSync truncates then writes, so a
  // concurrent reader can catch the file torn, parse-fail, and be handed an
  // EMPTY brain -- measured at ~20% of loads under concurrent rewriting. The
  // request that read empty then SAVES empty, destroying the store including
  // company facts. Write-to-temp + rename makes every read see either the old
  // complete file or the new complete file, never the tear. This matters
  // doubly since loadCache now persists migrations, turning readers into
  // writers at fleet-upgrade time -- exactly when concurrent reads peak.
  const text = JSON.stringify(value);
  const tmpPath = fullPath + '.tmp-' + process.pid + '-' + Date.now().toString(36);
  fs.writeFileSync(tmpPath, text);
  try {
    fs.renameSync(tmpPath, fullPath);
  } catch (e) {
    // A failed rename must not orphan a full serialized copy of the store
    // (tenant data included) under a name nothing will ever delete.
    try { fs.unlinkSync(tmpPath); } catch (e2) { /* best effort */ }
    throw e;
  }
}

function tenantFileName(kind, tenantId) {
  return tenantId ? path.join('tenants', tenantId, `${kind}.json`) : `${kind}.json`;
}
function tenantBlobKey(kind, tenantId) {
  return `${kind}:${tenantId || 'default'}`;
}

// --- Multi-tenancy ----------------------------------------------------------
async function loadTenants() {
  return kvGet('tenants.json', 'tenants', {});
}
async function saveTenants(t) {
  return kvSet('tenants.json', 'tenants', t);
}
// Creates a new company/tenant and issues it a Habitat API key. This is the
// key an agent authenticates with -- Habitat uses its OWN Anthropic key
// server-side for the actual model calls, so the agent never needs one.
async function createTenant({ name, sector, description, aliases, corpusComplete }) {
  const tenantId = 't' + Date.now() + Math.floor(Math.random() * 1000);
  const apiKey = 'hab_' + crypto.randomBytes(24).toString('hex');
  const tenants = await loadTenants();
  tenants[apiKey] = { tenantId, name: name || '', createdAt: new Date().toISOString() };
  await saveTenants(tenants);
  const profile = { name: name || '', sector: sector || '', description: description || '' };
  // Tenant vocabulary (org units, house terms) rides the profile so the
  // shared sector table never carries one company's jargon; corpusComplete
  // is the explicit closed-world opt-in for the miss contract -- absent by
  // default, because asserting nonexistence from an incomplete corpus is
  // how the opposite hallucination is manufactured.
  if (Array.isArray(aliases) && aliases.length) profile.aliases = aliases.filter((g) => g && g.canon && Array.isArray(g.aliases)).slice(0, 50);
  if (corpusComplete === true) profile.corpusComplete = true;
  await saveProfile(profile, tenantId);
  return { tenantId, apiKey };
}
async function tenantForKey(apiKey) {
  if (!apiKey) return null;
  const tenants = await loadTenants();
  return tenants[apiKey] || null;
}

// --- Run logging ----------------------------------------------------------
async function appendRun(record, tenantId) {
  if (!tenantId && !USE_BLOBS) {
    fs.mkdirSync(path.dirname(RUNS_PATH), { recursive: true });
    fs.appendFileSync(RUNS_PATH, JSON.stringify(record) + '\n');
    return;
  }
  const key = tenantBlobKey('runs', tenantId);
  const file = tenantFileName('runs', tenantId);
  let runs = await kvGet(file, key, []);
  runs.push(record);
  // The run log is an audit/UI feed, and in kv mode every append re-writes
  // the WHOLE array -- unbounded, that is a per-question cost that grows
  // forever. Newest-N is kept; the ledger view never shows more anyway.
  const MAX_RUNS = 500;
  if (runs.length > MAX_RUNS * 2) runs = runs.slice(-MAX_RUNS);
  await kvSet(file, key, runs);
}
async function loadRuns(tenantId) {
  let raw;
  if (!tenantId && !USE_BLOBS) {
    let lines;
    try { lines = fs.readFileSync(RUNS_PATH, 'utf8').split('\n').filter(Boolean); }
    catch (e) { lines = []; }
    raw = lines.map((line) => { try { return JSON.parse(line); } catch (e) { return null; } }).filter(Boolean);
  } else {
    raw = await kvGet(tenantFileName('runs', tenantId), tenantBlobKey('runs', tenantId), []);
  }
  const byId = new Map();
  for (const rec of raw) {
    if (!byId.has(rec.runId)) {
      byId.set(rec.runId, { runId: rec.runId, question: rec.question, timestamp: rec.timestamp, agent: rec.agent || null, traditional: null, habitat: null });
    }
    if (rec.agent) byId.get(rec.runId).agent = rec.agent;
    byId.get(rec.runId)[rec.side] = rec.data;
  }
  return [...byId.values()].sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
}
async function clearRuns(tenantId) {
  if (!tenantId && !USE_BLOBS) {
    fs.mkdirSync(path.dirname(RUNS_PATH), { recursive: true });
    fs.writeFileSync(RUNS_PATH, '');
    return;
  }
  await kvSet(tenantFileName('runs', tenantId), tenantBlobKey('runs', tenantId), []);
}

// --- Cache (facts + exact-answer index + refused-question memo) ------------
// {facts:[{id,_k,claim,context:{entity_type,jurisdiction},volatility,ttl_days,
//          createdAt,uses,
//          source:{kind,ref},          // where the claim came from; ref is the
//                                      // ecosystem record id once connected
//          visibility:'sector'|'company',
//          supersedes,supersededBy}],  // set when figures changed; the retired
//                                      // side keeps ttl_days 0 for the audit trail
//  answers:[{qn,ck,want,answer,ids,createdAt,ttl_days}],   // L0 exact-repeat cache
//  nogo:["context::normalizedQuestion", ...]}               // known-unanswerable memo
// Bumped whenever norm()/numSig()/qsig() change shape: _k keys and question
// signatures computed under the old rules no longer match the new ones, so a
// version-mismatched cache is migrated in place -- keys recomputed from the
// stored raw text (claim / ck), which is why the raw text is stored at all.
// Affected answer entries whose ck is missing just miss once and re-earn.
const CACHE_VERSION = 8; // v8: stemmer rebuilt (safe -ation family, plural-before-e ordering) after v7's rules failed adversarial review -- every signature-shape change bumps, no exceptions
function emptyCache() { return { _v: CACHE_VERSION, facts: [], answers: [], nogo: [], mistakes: [], tomb: { facts: [], answers: [] } }; }
function migrateCache(c) {
  if (c._v === CACHE_VERSION) return c;
  for (const f of c.facts) {
    if (f.claim) f._k = norm(f.claim).slice(0, 110) + '|' + skey(f.context) + '|' + numSig(f.claim);
  }
  // Entries without ck cannot be re-signed, and a signature minted under the
  // flushed rules can collide with a NEW question under the current rules --
  // executed proof: a stale-stemmed sig wrong-served, then the migration
  // persist stamped it with the new version, laundering it permanently.
  // Unverifiable entries are dropped; the cost is one re-paid gate call each.
  c.answers = c.answers.filter((a) => !!a.ck);
  for (const a of c.answers) {
    a.qn = norm(a.ck); a.qsig = qsig(a.ck); delete a.sigs; delete a.psigs;
  }
  // Mistake guards are re-signed from their stored wording -- leaving them
  // under the old shape silently disarmed the distrust guard on exactly the
  // questions a user flagged wrong, and a version bump could then serve the
  // flagged answer free. Question-less records keep their history but lose
  // their (unverifiable) signatures.
  for (const m of (c.mistakes || [])) {
    if (m.question) { m.qsig = qsig(m.question); m.qsigPlain = qsig(m.question); }
    else { delete m.qsig; delete m.qsigPlain; }
  }
  // The alias fingerprint is invalidated on purpose: signatures above were
  // derived WITHOUT the tenant's alias table (loadCache does not have it).
  // Deleting aliasSig forces the next runHabitat's reconcileAliases to
  // re-derive everything under the request's REAL table -- leaving the
  // fingerprint intact made that reconcile a no-op and laundered tableless
  // signatures as final.
  delete c.aliasSig;
  // nogo keys cannot be recomputed (only the signature was stored) -- drop
  // them; the worst case is one re-paid gate call per re-asked dead question.
  c.nogo = [];
  // Persisted token arrays were derived under the OLD text pipeline; trusting
  // them across a version bump would resurrect exactly the signature bugs the
  // bump exists to flush. Dropped here, lazily rebuilt, re-persisted on the
  // next write.
  for (const f of c.facts) { delete f._t; delete f._tv; }
  c._v = CACHE_VERSION;
  return c;
}
// nogo entries carry structure now: {k, at, kind:'gate'|'distilled', ttl_days}.
// Legacy stores hold bare key strings; they are coerced at load time rather
// than via a CACHE_VERSION bump, because a bump flushes answer sigs, token
// caches and mistake signatures store-wide -- a heavy price the nogo shape
// change does not warrant (signature rules are unchanged). at:0 marks a
// legacy entry of unknown age; it never expires by TTL but clears on new
// learning exactly as before.
function nogoEntry(e) {
  return typeof e === 'string' ? { k: e, at: 0, kind: 'gate', ttl_days: 45 } : e;
}
function nogoLive(e) {
  const n = nogoEntry(e);
  return n.at === 0 || !(n.ttl_days > 0) || (Date.now() - n.at) < n.ttl_days * 864e5;
}
// The single consult point: a live entry for this exact context+signature key,
// or null. Expired entries are ignored here and swept by pruneCache.
function nogoFor(cacheObj, key) {
  for (let i = (cacheObj.nogo || []).length - 1; i >= 0; i--) {
    const n = nogoEntry(cacheObj.nogo[i]);
    if (n.k === key && nogoLive(n)) return n;
  }
  return null;
}
async function loadCache(tenantId) {
  const c = await kvGet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), null);
  if (!c) return emptyCache();
  if (!c.facts) c.facts = [];
  if (!c.answers) c.answers = [];
  if (!c.nogo) c.nogo = [];
  c.nogo = c.nogo.map(nogoEntry);
  if (!c.mistakes) c.mistakes = [];
  if (!c.tomb) c.tomb = { facts: [], answers: [] };
  // Read-only request sequences never reach a write, so an unpersisted
  // migration re-ran on EVERY read -- measured 26ms/request at 5k facts,
  // forever, vs 7ms once persisted (3.5x). One write at first sight of an
  // old version ends it. Concurrent first-readers race last-writer-wins with
  // identical content, the same property every kvSet already has.
  const migrated = c._v !== CACHE_VERSION;
  const out = migrateCache(c);
  if (migrated) { try { await saveCache(out, tenantId); } catch (e) { /* serve migrated view regardless */ } }
  return out;
}
// Expired entries are filtered on read by fresh(), so nothing incorrect is
// ever served from them -- but they are never removed, so the store grows
// forever and every request pays to load and write dead weight. Blob storage
// makes that a real cost, not just untidiness. Prune on the way out, where the
// cost is already being paid, and cap the answer index so one heavy tenant
// cannot grow it without limit.
const MAX_ANSWERS = 2000;
const MAX_FACTS = 5000;
const MAX_NOGO = 500;
const MAX_MISTAKES = 200;
function pruneCache(cacheObj) {
  cacheObj.answers = cacheObj.answers.filter(fresh);
  if (cacheObj.answers.length > MAX_ANSWERS) {
    // Oldest first: the answer index is a convenience cache over facts that
    // are still held, so dropping an entry costs one gate call to rebuild.
    cacheObj.answers.sort((a, b) => createdMs(a) - createdMs(b));
    cacheObj.answers = cacheObj.answers.slice(-MAX_ANSWERS);
  }
  // TTL expiry demotes rather than deletes, so usable() (not fresh()) is the
  // keep test: stale-but-never-contradicted facts stay for the gate to weigh.
  // A superseded fact is kept for its audit trail while something points at
  // it. The store is capped: past MAX_FACTS the least-proven, oldest stale
  // facts go first -- never fresh ones, never referenced audit records.
  const referenced = new Set();
  const ids = new Set(cacheObj.facts.map((f) => f.id));
  cacheObj.facts.forEach((f) => {
    if (f.supersedes) referenced.add(f.supersedes);
    // The reverse link matters too: a fact retired TOWARD company policy
    // (guardDup) points at its superseder without the policy fact pointing
    // back -- the audit trail must survive as long as the superseder does.
    if (f.supersededBy && ids.has(f.supersededBy)) referenced.add(f.id);
  });
  cacheObj.facts = cacheObj.facts.filter((f) => usable(f) || referenced.has(f.id));
  if (cacheObj.facts.length > MAX_FACTS) {
    // Company-visibility facts are never evicted: they are the knowledge no
    // lookup can restore, so capacity pressure may only reclaim sector data.
    // Audit records anchored to never-evicted company facts would otherwise
    // be IMMORTAL -- the cap became unenforceable while innocent evictable
    // facts were purged first in its name. Under pressure, reverse-link-only
    // audit records are fair game after everything else, oldest first;
    // forward-referenced facts (their replacement still points at them) and
    // company facts stay protected.
    const forwardRef = new Set();
    cacheObj.facts.forEach((f) => { if (f.supersedes) forwardRef.add(f.supersedes); });
    const staleFirst = cacheObj.facts.filter((f) => !fresh(f) && !referenced.has(f.id) && f.visibility !== 'company')
      .concat(cacheObj.facts.filter((f) => !fresh(f) && referenced.has(f.id) && !forwardRef.has(f.id) && f.visibility !== 'company'))
      .sort((a, b) => (a.uses || 0) - (b.uses || 0) || createdMs(a) - createdMs(b));
    const evict = new Set(staleFirst.slice(0, cacheObj.facts.length - MAX_FACTS).map((f) => f.id));
    cacheObj.facts = cacheObj.facts.filter((f) => !evict.has(f.id));
  }
  // nogo and mistakes previously grew forever. Evicting a nogo entry costs at
  // most one re-paid gate call; resolved mistakes keep only the newest.
  // TTL-expired negatives are swept here too -- an expired "nothing is
  // documented" must re-open the question, not linger as dead weight.
  if (cacheObj.nogo) cacheObj.nogo = cacheObj.nogo.filter(nogoLive);
  if (cacheObj.nogo && cacheObj.nogo.length > MAX_NOGO) cacheObj.nogo = cacheObj.nogo.slice(-MAX_NOGO);
  if (cacheObj.mistakes && cacheObj.mistakes.length > MAX_MISTAKES) {
    const open = cacheObj.mistakes.filter((m) => !m.resolvedAt);
    const done = cacheObj.mistakes.filter((m) => m.resolvedAt).slice(-(MAX_MISTAKES - open.length));
    cacheObj.mistakes = done.concat(open);
  }
  return cacheObj;
}
// Conservative union of two cache states, for the losing side of a
// concurrent-write race. The rules prefer whichever side knows MORE about a
// record: retirement beats liveness (a supersession must not be undone by a
// slower writer that never saw it), resolution beats unresolved, newer
// timestamps break ties. Losing a race must never lose knowledge.
// When did this record's DECIDING event happen? Retirement and resurrection
// both stamp timestamps, so the newer decision wins a merge -- absolute
// retirement-beats-liveness undid deliberate supersession-unwinds and left
// tenants with no live fact for a freshly-paid claim.
const stateMs = (f) => Math.max(createdMs(f), f.invalidated_at ? new Date(f.invalidated_at).getTime() || 0 : 0);
const isRetired = (f) => !!(f.invalidated_at || f.supersededBy) || !(f.ttl_days > 0);
function mergeCaches(mine, theirs) {
  const out = emptyCache();
  const mF = mine.facts || [], tF = theirs.facts || [];
  const mA = mine.answers || [], tA = theirs.answers || [];
  // DELETION has a voice in the merge: invalidation and mistake purges list
  // what they removed, and a lost race must not union known-wrong records
  // straight back in -- the resurrected answer served free.
  const tombF = new Map(), tombA = new Map();
  for (const t of [...((mine.tomb && mine.tomb.facts) || []), ...((theirs.tomb && theirs.tomb.facts) || [])].map(tombEntry)) {
    if (!tombF.has(t.k) || tombF.get(t.k) < t.at) tombF.set(t.k, t.at);
  }
  for (const t of [...((mine.tomb && mine.tomb.answers) || []), ...((theirs.tomb && theirs.tomb.answers) || [])].map(tombEntry)) {
    if (!tombA.has(t.k) || tombA.get(t.k) < t.at) tombA.set(t.k, t.at);
  }
  const factById = new Map();
  for (const f of [...tF, ...mF]) {
    if (tombF.has(f.id) && createdMs(f) <= tombF.get(f.id)) continue;
    const prev = factById.get(f.id);
    if (!prev) { factById.set(f.id, f); continue; }
    if (isRetired(f) !== isRetired(prev)) {
      const fs2 = stateMs(f), ps = stateMs(prev);
      // Newer decision wins; on a dead tie, retirement is the safe default.
      factById.set(f.id, fs2 > ps ? f : (ps > fs2 ? prev : (isRetired(f) ? f : prev)));
      continue;
    }
    factById.set(f.id, createdMs(f) >= createdMs(prev) ? f : prev);
  }
  // A merge can stitch a mutual supersession cycle out of two coherent
  // sides (X<->Y each retired-by-the-other). The newer decision becomes the
  // live head; the older stays retired pointing at it.
  for (const f of factById.values()) {
    if (!f.supersededBy) continue;
    const other = factById.get(f.supersededBy);
    if (other && other.supersededBy === f.id) {
      const winner = stateMs(f) >= stateMs(other) ? f : other;
      delete winner.supersededBy;
      if (!(winner.ttl_days > 0)) winner.ttl_days = TTL[winner.volatility] !== undefined ? TTL[winner.volatility] : 45;
      delete winner.invalidated_at;
    }
  }
  out.facts = [...factById.values()];
  const ansByKey = new Map();
  for (const a of [...tA, ...mA]) {
    const k = a.want + '::' + a.qn;
    if (tombA.has(k) && createdMs(a) <= tombA.get(k)) continue;
    const prev = ansByKey.get(k);
    if (!prev) { ansByKey.set(k, a); continue; }
    // A verified entry beats a provisional one at the same key regardless of
    // age -- a sibling's newer unverified write-through must never replace a
    // just-minted distilled answer in a merge.
    if (!!prev.provisional !== !!a.provisional) { ansByKey.set(k, prev.provisional ? a : prev); continue; }
    if (createdMs(a) >= createdMs(prev)) ansByKey.set(k, a);
  }
  out.answers = [...ansByKey.values()];
  // nogo entries are objects now: dedup by key, newest observation wins (a
  // Set union of object references would keep both copies forever).
  const nogoByK = new Map();
  for (const e of [...(theirs.nogo || []), ...(mine.nogo || [])].map(nogoEntry)) {
    const prev = nogoByK.get(e.k);
    if (!prev || e.at >= prev.at) nogoByK.set(e.k, e);
  }
  out.nogo = [...nogoByK.values()];
  const misById = new Map();
  for (const m of [...(theirs.mistakes || []), ...(mine.mistakes || [])]) {
    const prev = misById.get(m.id);
    if (!prev) { misById.set(m.id, m); continue; }
    misById.set(m.id, (m.resolvedAt && !prev.resolvedAt) ? m : prev);
  }
  out.mistakes = [...misById.values()];
  out.tomb = { facts: [...tombF].map(([k, at]) => ({ k, at })).slice(-400), answers: [...tombA].map(([k, at]) => ({ k, at })).slice(-400) };
  const rcM = mine.researchCost, rcT = theirs.researchCost;
  if (rcM || rcT) out.researchCost = (rcM && (!rcT || rcM.n >= rcT.n)) ? rcM : rcT;
  if (mine.aliasSig !== undefined && mine.aliasSig === theirs.aliasSig) out.aliasSig = mine.aliasSig;
  out._v = CACHE_VERSION;
  return out;
}

// One writer per tenant per process (promise-chain mutex), and compare-and-
// swap against other processes: a conflicted write reloads, MERGES, and
// retries rather than clobbering. File mode already has atomic renames;
// the mutex still serializes same-process writers in both modes.
const SAVE_LOCKS = new Map(); // tenantId -> tail of the write chain
function normalizeShape(c) {
  if (!c) return null;
  if (!c.facts) c.facts = [];
  if (!c.answers) c.answers = [];
  if (!c.nogo) c.nogo = [];
  if (!c.mistakes) c.mistakes = [];
  return c;
}
async function saveCache(cacheObj, tenantId, { replace = false } = {}) {
  const lockKey = tenantId || 'default';
  const prev = SAVE_LOCKS.get(lockKey) || Promise.resolve();
  const run = prev.catch(() => {}).then(async () => {
    let toWrite = pruneCache(cacheObj);
    let etag = cacheObj._etag; // undefined = snapshot predates tagging; null = saw no blob
    for (let attempt = 0; attempt < 3; attempt++) {
      if (replace) {
        // DELIBERATE destruction (clearCache, replace-mode import) must not
        // take the merge path -- merging turned an explicit clear into a
        // silent no-op that reported success. The CAS here guards only
        // against torn cross-instance writes: adopt the live revision and
        // write the payload UNMERGED.
        if (!USE_BLOBS) {
          const disk = await kvGet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), null);
          toWrite._rev = ((disk && disk._rev) || 0) + 1;
          await kvSet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), toWrite);
          return;
        }
        try {
          await kvSet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), toWrite, etag === undefined ? null : etag);
          return;
        } catch (e) {
          if (e.code !== 'KV_CONFLICT' || attempt === 2) throw e;
          const cur = await kvGet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), null);
          etag = cur ? cur._etag : null; // fresh tag, SAME unmerged payload
          continue;
        }
      }
      if (!USE_BLOBS) {
        // File-mode CAS: a persisted revision counter, checked inside the
        // mutex. Atomic renames stopped torn reads; this stops the OTHER
        // race -- two requests that both loaded before either saved, where
        // the slower one clobbered committed facts (company facts included).
        const disk = normalizeShape(await kvGet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), null));
        if (disk && (disk._rev || 0) !== (toWrite._rev || 0)) {
          toWrite = pruneCache(mergeCaches(toWrite, migrateCache(disk)));
          toWrite._rev = disk._rev || 0;
        }
        toWrite._rev = (toWrite._rev || 0) + 1;
        await kvSet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), toWrite);
        return;
      }
      try {
        await kvSet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), toWrite, etag === undefined ? null : etag);
        return;
      } catch (e) {
        if (e.code !== 'KV_CONFLICT' || attempt === 2) throw e;
        // The remote may have been written by OLDER code mid-deploy: it is
        // normalized and MIGRATED before merging, or everything migration
        // exists to flush would be laundered under the current version
        // stamp -- permanently, since the merged result re-stamps _v.
        const remote = normalizeShape(await kvGet(tenantFileName('cache', tenantId), tenantBlobKey('cache', tenantId), null));
        etag = remote ? remote._etag : null;
        toWrite = remote ? pruneCache(mergeCaches(toWrite, migrateCache(remote))) : toWrite;
      }
    }
  });
  SAVE_LOCKS.set(lockKey, run);
  try { return await run; } finally { if (SAVE_LOCKS.get(lockKey) === run) SAVE_LOCKS.delete(lockKey); }
}
async function clearCache(tenantId) {
  await saveCache(emptyCache(), tenantId, { replace: true });
}
// Used when a stored answer was marked wrong: deletes the specific facts it
// was built on (and any other L0 answer entries that also depended on them),
// rather than wiping the whole brain over one bad reuse.
// Deletions leave tombstones so a lost merge race cannot union the deleted
// record -- and the known-wrong answer built on it -- straight back in.
// Tombstones carry the deletion TIME: a record created after the deletion is
// new knowledge, not a resurrection -- an ageless tombstone destroyed every
// legitimately re-learned answer for the same question, forever, turning the
// free exact tier off for any question that ever had a fact invalidated.
function clearAnswerTomb(cacheObj, want, qn) {
  if (!cacheObj.tomb || !cacheObj.tomb.answers) return;
  const key = want + '::' + qn;
  cacheObj.tomb.answers = cacheObj.tomb.answers.filter((t) => tombEntry(t).k !== key);
}
function entomb(cacheObj, factIds, answerEntries) {
  cacheObj.tomb = cacheObj.tomb || { facts: [], answers: [] };
  const at = Date.now();
  for (const id of factIds) cacheObj.tomb.facts.push({ k: id, at });
  for (const a of answerEntries) cacheObj.tomb.answers.push({ k: a.want + '::' + a.qn, at });
  cacheObj.tomb.facts = cacheObj.tomb.facts.slice(-400);
  cacheObj.tomb.answers = cacheObj.tomb.answers.slice(-400);
}
const tombEntry = (t) => (typeof t === 'string' ? { k: t, at: 0 } : t);
async function invalidateFacts(tenantId, ids) {
  const cacheObj = await loadCache(tenantId);
  const kill = new Set(ids || []);
  if (!kill.size) return cacheObj;
  const deadAnswers = cacheObj.answers.filter((a) => (a.ids || []).some((id) => kill.has(id)));
  // Splice the audit chain around the removed nodes so the survivors'
  // history stays walkable -- deleting a mid-chain fact used to orphan its
  // whole tail.
  const byId = new Map(cacheObj.facts.map((f) => [f.id, f]));
  for (const f of cacheObj.facts) {
    if (kill.has(f.id)) continue;
    let sb = f.supersededBy;
    while (sb && kill.has(sb)) sb = (byId.get(sb) || {}).supersededBy;
    if (f.supersededBy && kill.has(f.supersededBy)) { if (sb) f.supersededBy = sb; else delete f.supersededBy; }
    let sp = f.supersedes;
    while (sp && kill.has(sp)) sp = (byId.get(sp) || {}).supersedes;
    if (f.supersedes && kill.has(f.supersedes)) { if (sp) f.supersedes = sp; else delete f.supersedes; }
  }
  cacheObj.facts = cacheObj.facts.filter((f) => !kill.has(f.id));
  cacheObj.answers = cacheObj.answers.filter((a) => !(a.ids || []).some((id) => kill.has(id)));
  entomb(cacheObj, [...kill], deadAnswers);
  await saveCache(cacheObj, tenantId);
  return cacheObj;
}
// --- Mistakes ---------------------------------------------------------------
// A brain that only stores what it believes cannot get better at being wrong.
// Deleting the offending facts (invalidateFacts above) removes the bad answer
// but keeps no memory that it was ever given, so the next research call is
// free to derive the same wrong claim again from the same source, and the
// question is answered wrongly a second time at full price.
//
// A mistake record does three things a deletion cannot: it stops the question
// being served from memory again, it survives the facts it was about, and it
// carries a note forward into the next research call so the correction informs
// the retry. This is the "mistakes" half of what the brain is supposed to hold
// -- results, mistakes, context and facts -- and it is the only one of the
// four that the store previously had no representation for at all.
async function recordMistake(tenantId, { question, ids, note, scopeTable }) {
  const cacheObj = await loadCache(tenantId);
  // A freshly-migrated store carries INTERIM tableless signatures that only
  // runHabitat's reconcile pass finalizes -- but this function is its own
  // entry point. Comparing an alias-aware mistake signature against interim
  // ones let a flagged alias-paraphrase entry survive the drop filter and
  // serve the flagged answer free later. Reconcile first; the save below
  // then persists the finalized signatures too.
  //
  // BUT a tableless call must never UN-finalize a store already reconciled
  // under a real table (wiping its learned sigs and nogo memo): reconcile
  // only when a table is supplied, or when the store has never been
  // finalized at all. The plain-signature match in mistakeFor still guards
  // the tableless-call-on-aliased-store case at serve time.
  const mAliases = (scopeTable && scopeTable.aliases) || null;
  if (mAliases || cacheObj.aliasSig === undefined) reconcileAliases(cacheObj, mAliases);
  const scope = ctx(question || '', scopeTable);
  // Both signatures are stored: the runtime looks questions up under the
  // alias-aware signature, and a mistake recorded without the table (or
  // before the table changed) must still match -- otherwise the flagged
  // answer keeps being served free while the mistake never resolves.
  const aliases = (scopeTable && scopeTable.aliases) || null;
  const rec = {
    id: 'm' + Date.now() + Math.floor(Math.random() * 1000),
    qsig: qsig(question || '', aliases),
    qsigPlain: qsig(question || ''),
    want: skey(scope),
    question: question || '',
    factIds: ids || [],
    note: note || '',
    createdAt: new Date().toISOString(),
  };
  cacheObj.mistakes.push(rec);
  // Drop the answer that was wrong and the facts it rested on, but keep the
  // record of the failure.
  const kill = new Set(rec.factIds);
  if (kill.size) {
    // Company facts are spared: a wrong ANSWER does not prove the seeded
    // policy wrong (composition or a co-cited sector fact may be the cause),
    // and no lookup can restore deleted company knowledge. The mistake record
    // still blocks memory serves while unresolved; deliberate removal stays
    // available via the explicit invalidateFacts path.
    const rmDead = cacheObj.answers.filter((a) => (a.ids || []).some((id) => kill.has(id)));
    const rmKilled = cacheObj.facts.filter((f) => kill.has(f.id) && f.visibility !== 'company').map((f) => f.id);
    entomb(cacheObj, rmKilled, rmDead);
    cacheObj.facts = cacheObj.facts.filter((f) => !kill.has(f.id) || f.visibility === 'company');
    cacheObj.answers = cacheObj.answers.filter((a) => !(a.ids || []).some((id) => kill.has(id)));
  } else {
    // The flagged wording may live as a verified alias (sigs[]) on a sibling
    // entry -- that entry keeps serving the flagged answer under its own
    // wording unless it is dropped too.
    const dropped = cacheObj.answers.filter((a) => a.want === rec.want && (a.qsig === rec.qsig || a.qsig === rec.qsigPlain || (a.sigs || []).concat(a.psigs || []).includes(rec.qsig) || (a.sigs || []).concat(a.psigs || []).includes(rec.qsigPlain)));
    entomb(cacheObj, [], dropped);
    cacheObj.answers = cacheObj.answers.filter((a) => !dropped.includes(a));
  }
  await saveCache(cacheObj, tenantId);
  return rec;
}
// Only unresolved mistakes distrust memory. A mistake that has since been
// answered fresh is kept as history but stops forcing research forever --
// otherwise one correction would condemn that question to full price on every
// future repeat, and the brain would get permanently worse at exactly the
// questions it had just been taught.
function mistakeFor(cacheObj, sigs, want) {
  const set = sigs instanceof Set ? sigs : new Set([sigs]);
  const all = (cacheObj.mistakes || []).filter((m) => (set.has(m.qsig) || set.has(m.qsigPlain)) && m.want === want && !m.resolvedAt);
  return all.length ? all[all.length - 1] : null;
}

// The invalidation that actually matters in production: an upstream record
// changed, and every claim derived from it is now suspect. Invalidating by
// fact id cannot express that -- it requires already knowing which facts to
// kill, which is the thing you are trying to find out. Company-private claims
// are never touched: they did not come from the shared source and are not
// invalidated when it moves.
async function invalidateBySource(tenantId, sourceRef) {
  const ref = typeof sourceRef === 'string' ? sourceRef : (sourceRef && sourceRef.ref);
  if (!ref) return loadCache(tenantId);
  const cacheObj = await loadCache(tenantId);
  const kill = cacheObj.facts
    .filter((f) => f.visibility !== 'company' && f.source && f.source.ref === ref)
    .map((f) => f.id);
  if (!kill.length) return cacheObj;
  return invalidateFacts(tenantId, kill);
}

// --- Usage metering ---------------------------------------------------------
// Every run appends one small usage record per tenant: the raw material for
// per-tenant billing, hit-rate dashboards, and the cost-saved story -- the
// .env comment's "no per-tenant metering yet" gap, closed brain-side.
//
// Performance contract: metering must never slow the serve path. File mode
// appends one line (O(1), ~0.05ms). Blob mode NEVER writes on the free L0
// path -- free-serve records queue in memory and flush piggybacked on the
// next request that pays a write anyway. A Lambda that dies with queued
// $0 records loses only $0 rows, never billing data: every record with cost
// attached rides a request that already writes.
const USAGE_QUEUE = new Map(); // tenantId -> pending records (blob mode)
const USAGE_CAP = 5000;        // newest records kept per tenant
async function recordUsage(tenantId, rec, { deferOnly = false } = {}) {
  const row = { t: new Date().toISOString(), ...rec };
  if (!USE_BLOBS) {
    const file = tenantId ? path.join('tenants', tenantId, 'usage.jsonl') : 'usage.jsonl';
    const full = path.join(DATA_DIR, file);
    try {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.appendFileSync(full, JSON.stringify(row) + '\n');
    } catch (e) { /* metering is advisory, never fatal */ }
    return;
  }
  const q = USAGE_QUEUE.get(tenantId || 'default') || [];
  q.push(row);
  USAGE_QUEUE.set(tenantId || 'default', q);
  if (!deferOnly) await flushUsage(tenantId);
}
async function flushUsage(tenantId) {
  if (!USE_BLOBS) return;
  const key = tenantId || 'default';
  const q = USAGE_QUEUE.get(key);
  if (!q || !q.length) return;
  USAGE_QUEUE.delete(key);
  try {
    const existing = await kvGet(tenantFileName('usage', tenantId), tenantBlobKey('usage', tenantId), []);
    const merged = existing.concat(q).slice(-USAGE_CAP);
    await kvSet(tenantFileName('usage', tenantId), tenantBlobKey('usage', tenantId), merged);
  } catch (e) {
    // Records queued while this flush was in flight must survive the
    // re-queue -- overwriting the map entry dropped them.
    const cur = USAGE_QUEUE.get(key) || [];
    USAGE_QUEUE.set(key, q.concat(cur));
  }
}
async function loadUsage(tenantId) {
  if (!USE_BLOBS) {
    const full = path.join(DATA_DIR, tenantId ? path.join('tenants', tenantId, 'usage.jsonl') : 'usage.jsonl');
    try {
      return fs.readFileSync(full, 'utf8').split('\n').filter(Boolean)
        .map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean).slice(-USAGE_CAP);
    } catch (e) { return []; }
  }
  const arr = await kvGet(tenantFileName('usage', tenantId), tenantBlobKey('usage', tenantId), []);
  return arr.concat(USAGE_QUEUE.get(tenantId || 'default') || []);
}
// The dashboard numbers: what the brain held, served, and saved.
async function brainStats(tenantId) {
  const cacheObj = await loadCache(tenantId);
  const usage = await loadUsage(tenantId);
  const facts = { total: cacheObj.facts.length, live: 0, stale: 0, retired: 0, byVisibility: {}, bySource: {}, conflicted: 0 };
  for (const f of cacheObj.facts) {
    if (fresh(f)) facts.live++; else if (usable(f)) facts.stale++; else facts.retired++;
    facts.byVisibility[f.visibility || 'unknown'] = (facts.byVisibility[f.visibility || 'unknown'] || 0) + 1;
    const k = (f.source && f.source.kind) || 'unknown';
    facts.bySource[k] = (facts.bySource[k] || 0) + 1;
    if (f.conflictWith) facts.conflicted++;
  }
  const runs = usage.length;
  const hits = usage.filter((u) => u.hit).length;
  const cost = usage.reduce((s2, u) => s2 + (u.costUsd || 0), 0);
  const baseline = usage.reduce((s2, u) => s2 + (u.baselineUsd != null ? u.baselineUsd : (u.costUsd || 0)), 0);
  return {
    facts,
    answers: cacheObj.answers.length,
    mistakes: { total: (cacheObj.mistakes || []).length, unresolved: (cacheObj.mistakes || []).filter((m) => !m.resolvedAt).length },
    usage: { runs, hits, hitRate: runs ? hits / runs : 0, costUsd: cost, baselineUsd: baseline, savedUsd: Math.max(0, baseline - cost) },
  };
}
// The compliance question -- "why did the brain say X on date D" -- as a
// queryable chain: a fact, everything it superseded, whatever superseded it.
async function factHistory(tenantId, factId) {
  const cacheObj = await loadCache(tenantId);
  const byId = new Map(cacheObj.facts.map((f) => [f.id, f]));
  const start = byId.get(factId);
  if (!start) return null;
  const strip = (f) => ({ id: f.id, claim: f.claim, visibility: f.visibility, source: f.source || null, valid_at: f.valid_at || f.createdAt, createdAt: f.createdAt, invalidated_at: f.invalidated_at || null, supersedes: f.supersedes || null, supersededBy: f.supersededBy || null, conflictWith: f.conflictWith || null, live: usable(f) && f.ttl_days > 0 });
  const chain = [];
  // Two independent cycle guards: the backward walk to the chain's origin
  // must not mark nodes as visited for the forward walk, or the starting
  // fact itself gets skipped on the way back up.
  const back = new Set([start.id]);
  let cur = start;
  while (cur && cur.supersedes && byId.has(cur.supersedes) && !back.has(cur.supersedes)) { cur = byId.get(cur.supersedes); back.add(cur.id); }
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.push(strip(cur));
    cur = cur.supersededBy ? byId.get(cur.supersededBy) : null;
  }
  // If the forward path never reached the queried fact (asymmetric links),
  // its own history must still contain it.
  if (!seen.has(start.id)) chain.push(strip(start));
  return { factId, chain };
}
// Data portability: the whole tenant as one JSON document, and back.
async function exportTenant(tenantId) {
  const cache = await loadCache(tenantId);
  const { _rev, ...portable } = cache;
  return {
    exportedAt: new Date().toISOString(), version: CACHE_VERSION,
    cache: portable, profile: await loadProfile(tenantId),
    runs: await loadRuns(tenantId), usage: await loadUsage(tenantId),
  };
}
async function importTenant(tenantId, bundle, { mode = 'merge' } = {}) {
  if (!bundle || !bundle.cache) throw new Error('import bundle missing cache');
  if (bundle.version > CACHE_VERSION) throw new Error('bundle version ' + bundle.version + ' is newer than this engine (' + CACHE_VERSION + ')');
  // Validate before anything persists: hostile or mangled bundles must not
  // reach the store. Duplicate ids are dropped (first wins), records without
  // the fields the engine relies on are rejected, timestamps default sanely.
  const raw = { ...emptyCache(), ...bundle.cache };
  if (!Array.isArray(raw.facts) || !Array.isArray(raw.answers)) throw new Error('bundle cache is malformed');
  const seenIds = new Set();
  raw.facts = raw.facts.filter((f) => {
    if (!f || typeof f.id !== 'string' || typeof f.claim !== 'string') return false;
    if (seenIds.has(f.id)) return false;
    seenIds.add(f.id);
    if (!f.createdAt || !Number.isFinite(new Date(f.createdAt).getTime())) f.createdAt = new Date().toISOString();
    return true;
  });
  raw.answers = raw.answers.filter((a) => a && typeof a.answer === 'string' && typeof a.ck === 'string');
  // Foreign revision counters must never enter the CAS: an exported _rev
  // riding in made replace 'work' only when it happened to equal the
  // target's -- nondeterministic destruction.
  delete raw._rev;
  const incoming = migrateCache(raw);
  // MERGE by default: silently clobbering a live tenant destroyed company
  // facts with no confirmation. Replacement is an explicit, named request --
  // and it routes through the replace-aware save, because the ordinary CAS
  // path correctly treats a rev-less writer as stale and merges, which
  // turned an explicit replace into a merge that misreported itself.
  if (mode === 'replace') {
    await saveCache(incoming, tenantId, { replace: true });
  } else {
    const current = await loadCache(tenantId);
    // 'Empty' must cover EVERYTHING the merge preserves: shortcutting on
    // facts+answers alone discarded unresolved mistakes and tombstones,
    // and the imported bundle then re-served an answer the tenant had
    // explicitly flagged wrong.
    const empty = !current.facts.length && !current.answers.length && !(current.mistakes || []).length
      && !(current.nogo || []).length && !((current.tomb && (current.tomb.facts.length + current.tomb.answers.length)) || 0);
    const cacheObj = empty ? incoming : mergeCaches(incoming, current);
    if (current._etag !== undefined) tagSnapshot(cacheObj, current._etag);
    if (current._rev !== undefined) cacheObj._rev = current._rev;
    await saveCache(cacheObj, tenantId);
  }
  const cacheObj = await loadCache(tenantId); // counts reflect what is actually on disk
  if (bundle.profile) await saveProfile(bundle.profile, tenantId);
  // Billing and audit records are part of 'the whole tenant' -- an export
  // that could not restore them was portability theater.
  let runsRestored = 0, usageRestored = 0;
  if (Array.isArray(bundle.runs) && bundle.runs.length && mode === 'replace') {
    // runs are stored per-record in file mode; restore via the kv layer only
    // in blob/tenant mode where they live as one array.
    try {
      const flat = [];
      for (const r of bundle.runs) {
        if (r.traditional) flat.push({ runId: r.runId, side: 'traditional', question: r.question, agent: r.agent, timestamp: r.timestamp, data: r.traditional });
        if (r.habitat) flat.push({ runId: r.runId, side: 'habitat', question: r.question, agent: r.agent, timestamp: r.timestamp, data: r.habitat });
      }
      for (const rec of flat) await appendRun(rec, tenantId);
      runsRestored = flat.length;
    } catch (e) { /* advisory */ }
  }
  if (Array.isArray(bundle.usage) && bundle.usage.length && mode === 'replace') {
    try {
      for (const u of bundle.usage.slice(-USAGE_CAP)) await recordUsage(tenantId, u, { deferOnly: true });
      await flushUsage(tenantId);
      usageRestored = Math.min(bundle.usage.length, USAGE_CAP);
    } catch (e) { /* advisory */ }
  }
  return { mode, facts: cacheObj.facts.length, answers: cacheObj.answers.length, runsRestored, usageRestored };
}

// --- Company profile -------------------------------------------------------
// Captured once at onboarding ("what does your business do") and used to
// ground every research/gap-fill call so answers are scoped to this specific
// company's situation, not just the general sector.
async function loadProfile(tenantId) {
  return kvGet(tenantFileName('profile', tenantId), tenantBlobKey('profile', tenantId), { name: '', sector: '', description: '' });
}
async function saveProfile(profileObj, tenantId) {
  await kvSet(tenantFileName('profile', tenantId), tenantBlobKey('profile', tenantId), profileObj);
}
function contextBlock(businessContext) {
  return businessContext || '(no company profile set)';
}

function sumUsage(...usages) {
  const out = { input_tokens: 0, output_tokens: 0 };
  for (const u of usages) {
    if (!u) continue;
    out.input_tokens += u.input_tokens || 0;
    out.output_tokens += u.output_tokens || 0;
  }
  out.total_tokens = out.input_tokens + out.output_tokens;
  return out;
}

function extractJsonObject(text) {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}
// Trailing "FACTS: [...]" block appended to research/gap-fill output. Lenient
// on purpose: smaller models wrap JSON in code fences, larger ones sometimes
// add a stray sentence around it. Strip fences, then fall back to the
// outermost bracket pair. If web search runs long and the block gets
// truncated by the output cap, this returns no facts rather than throwing --
// callers must treat "nothing learned" as a loud, visible outcome, not a
// silent one.
function parseFactsBlock(rawText) {
  const text = String(rawText || '');
  const fi = text.lastIndexOf('FACTS:');
  if (fi < 0) return { text: text.trim(), facts: [] };
  let tail = text.slice(fi + 6).trim().replace(/^```(json)?/, '').replace(/```$/, '').trim();
  let arr = null;
  try { arr = JSON.parse(tail); } catch (e) {
    const a = tail.indexOf('['), b = tail.lastIndexOf(']');
    if (a >= 0 && b > a) { try { arr = JSON.parse(tail.slice(a, b + 1)); } catch (e2) { /* give up below */ } }
  }
  return { text: text.slice(0, fi).trim(), facts: Array.isArray(arr) ? arr : [] };
}

// --- Clients / keys ----------------------------------------------------
function clientFor(apiKey) {
  if (!apiKey || !apiKey.trim()) {
    const err = new Error('No Anthropic API key provided.');
    err.statusCode = 401;
    throw err;
  }
  return new Anthropic({ apiKey: apiKey.trim() });
}

/* =====================================================================
   Context: decided by rule, from the question text alone.
   Do NOT let a model choose this label. Tried once: the research model was
   asked to emit an entity_type per fact, and 21 of 50 stored facts came back
   wrong because the model labelled from the FIRM in the prompt rather than
   from the question. Form PF facts alone landed in three different contexts,
   lookups couldn't find their own facts, and the system ended up more
   expensive than no memory at all.
   Three properties any replacement must preserve: (1) closed set -- a
   free-text label gets spelled two ways and silently splits the memory;
   (2) derived from the question only, never the firm profile or the answer;
   (3) the SAME function labels a fact on the way in and a query on the way
   out, so the two can never drift apart.
   ===================================================================== */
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
// The taxonomy is data, not code. Hardcoding it here means maintaining a
// second copy of a classification the ecosystem already owns, and the two
// drift the moment either changes -- which is how every question in the bank
// question set ended up routed to `registered_investment_adviser`, the
// fallback of a securities taxonomy that matched none of them.
//
// Passing a table in makes the brain vertical-agnostic: switching verticals
// becomes a config change rather than an edit to the engine. The default is
// the original securities table, so nothing that does not pass one changes.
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
const short = (e) => String(e || '').replace(/_/g, ' ').replace('registered investment', 'reg. inv.');

const TIMEY = /\b(recent|recently|latest|newest|current|currently|this year|last year|202\d|chang(e|ed|es)|amend(ed|ment|ments)|updat(e|ed|es)|new rule|proposed|pending)\b/i;
const TTL = { low: 120, medium: 45, high: 7, never: 0 };
const MIN_OVERLAP = 0.15;

// Retrieval thresholds, in one place and overridable per call so a benchmark
// can sweep them instead of editing the engine. None of these are calibrated
// yet -- they are reasoned defaults. Calibration needs the answer-quality
// judge, because every one of them trades hit rate against wrong answers and
// only the judge can see the second half of that trade.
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

// Trust ordering for the write path: who is allowed to supersede whom. A
// model-generated gap-fill claim must never retire curated ecosystem data or
// seeded company policy -- a hallucinated figure at 0.7 jaccard would
// otherwise displace a verified one. Corrections from lower-trust sources
// are kept and FLAGGED as conflicted instead of dropped, so a genuine
// upstream change still surfaces (the gate sees both and prefers newer).
// 'extracted' (facts distilled from an agent's own completed work) enters at
// the FLOOR alongside gap-fill: the write path's trust-gated supersession then
// guarantees agent-derived claims can never retire company policy, curated
// ecosystem data, or even web-sourced facts -- they can only add, or sit
// flagged in conflict. This is what keeps background learning from being a
// poisoning vector for the curated store.
const TRUST = { company: 3, ecosystem: 2, web: 1, model: 1, 'gap-fill': 0, extracted: 0 };
function trustOf(f) {
  if (f.visibility === 'company') return TRUST.company;
  const k = f.source && f.source.kind;
  return TRUST[k] !== undefined ? TRUST[k] : 1;
}

/* --- text utilities: normalize, stem, tokenize ------------------------- */
// The comma inside a figure is not a word break. Without collapsing it first,
// "$10,000" normalizes to "10 000" and the thousands separator manufactures a
// token ("000") shared by every round figure -- so $1,000 and $9,000 look
// identical to retrieval. In a domain built on thresholds that is not cosmetic.
// Small word-numbers fold to digits BEFORE anything else, so 'one business
// day' and '1 business day' are the same claim to every layer -- without this
// they differed in numSig and a rewording falsely superseded a good fact,
// purging its cached answers. Bounded to 0-10 on purpose: beyond that,
// word-forms are rare and the folding risk (proper nouns, idioms) rises.
const WORDNUM = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const WORDNUM_RE = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g;
const foldNums = (s) => s.replace(WORDNUM_RE, (m) => WORDNUM[m]);
// Two characters the generic punctuation strip must NOT flatten, because in
// this domain they carry the whole meaning:
// - The single letter of a form/rule identifier: '10-K' vs '10-Q', '506(b)'
//   vs '506(c)'. Stripped naively, the letter became a lone token the length
//   filter dropped, and DIFFERENT questions collapsed onto one signature --
//   Form 10-Q was served the cached 10-K answer for free. Fuse them first:
//   '10-k' -> '10k', '506(b)' -> '506b'.
// - Currency signs: '$10,000' and 'EUR 10,000' are different thresholds.
//   Symbols become word tokens so every layer distinguishes them.
// Only a SINGLE letter fuses (10-K, 506(b), 13(d)): the lookahead stops the
// first letter of a real word from being swallowed -- '30-day' must stay a
// figure plus a word, or every hyphenated restatement of a spaced phrase
// becomes a figure CONFLICT that retires good facts.
// Two strict forms, no backtracking escape hatches: the paren form REQUIRES
// its closing paren ('314(b)x' must not fuse by silently dropping the ')'),
// and both forms refuse when a real word follows the letter.
const fuseIds = (s) => s
  .replace(/(\d+)\s?\(\s?([a-z])\)(?![a-z0-9])/g, '$1$2')
  .replace(/(\d+)\s?-\s?([a-z])(?![a-z])/g, '$1$2');
const CURRENCY = [[/\$/g, ' usd '], [/\u20ac/g, ' eur '], [/\u00a3/g, ' gbp '], [/\u00a5/g, ' jpy ']];
const foldCurrency = (s) => CURRENCY.reduce((x, [re, w]) => x.replace(re, w), s);
const norm = (s) => fuseIds(foldCurrency(foldNums(String(s ?? '').toLowerCase()))).replace(/(\d),(?=\d)/g, '$1').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
// The same folds without stop/stem -- the shared shape alias matching runs on.
const halfNorm = norm;
// 'us' is NOT a stop word here: in this domain it is the US-jurisdiction
// marker, and stopping it deleted the jurisdiction from every question
// signature and every BM25 index entry.
const STOP = new Set('a an the of for to in on at is are our we do does what when how and or as by with that this it its has have must be'.split(' '));
// Question-word significance: for CLAIMS, what/when/how are filler. For
// QUESTIONS they are the question -- 'when is a SAR filed' and 'how is a SAR
// filed' ask different things, and with wh-words stopped they collapsed to
// the same signature and the second was served the first's answer for free.
// QSTOP is STOP minus the wh-words, used only for question identity.
const QSTOP = new Set([...STOP].filter((w) => w !== 'what' && w !== 'when' && w !== 'how'));
// Plurals that are DIFFERENT WORDS in this domain, not inflections: futures
// contracts are not upcoming events, customs enforcement is not a habit, and
// damages are not damage. Stripping the s merged them, and a question about
// one was served the cached answer about the other for free.
const NOSTEM = new Set(['futures', 'customs', 'damages']);
// v8 stemmer, rebuilt after the v7 rules failed adversarial review twice
// over: a broad -tion/-sion strip minted stems equal to UNRELATED words
// ('deposition'->'deposit' wrong-served cached deposit answers and let a
// deposition claim retire the live deposit policy by false supersession;
// 'pension'->'pen'), and the e-strip ran before the plural strip so every
// -e noun split from its own plural ('procedure' vs 'procedures'). v8:
// (a) only the -ation family strips, and only at length >= 8 -- long
//     enough that the remainder is the verb root ('escalation'->'escalat',
//     'documentation'->'documentat') and short colliders ('station',
//     'ration', 'nation') never qualify; -sion is NOT touched;
// (b) rule order is ies -> plural-s -> ing/ed/ly -> ation -> e, so plural
//     surface forms converge with their singular before the letter-level
//     strips run ('releases'->'release'->'releas' == 'release'->'releas').
// Every change here is a signature-shape change: CACHE_VERSION bumps with
// it, no exceptions.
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
// Length filter drops noise letters, but never digits: a bare "5" in "5 business
// days" is the whole meaning of the claim.
const toks = (s, aliases) => norm(canon(s, aliases)).split(' ').filter((w) => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem);
/* --- Alias canonicalization (supplied by the ecosystem scope table) -----
   Banking compliance is maximally acronym-dense: CTR vs 'currency transaction
   report' is the same concept and the single most common way a question fails
   to match a stored fact. Alias groups arrive on the scope table (data, never
   hardcoded here -- same argument as the scope RULES) and each alias PHRASE is
   REPLACED by its canonical token before stemming. Replacement, not appending,
   keeps document frequencies consistent so IDF is not distorted. Applied
   identically to queries and stored claims, so the two vocabularies cannot
   drift. No table -> byte-identical behaviour to before. */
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
// A cheap content fingerprint of an alias table, cached per array identity.
// Signatures embed canonical tokens, so anything signed under one table is
// only valid under that table: serving a sig learned under table A against
// table B can hand a question about a DIFFERENT concept the cached answer
// (canon collision), and a removed group silently orphans its sigs.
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
// Reconcile a loaded cache with the CURRENT alias table: recompute question
// signatures from their stored wording, drop learned sigs (their source
// wordings were never stored, so they re-earn one gate call each), clear the
// nogo memo, and re-sign mistakes. Without this, table changes silently
// orphan -- or worse, cross-wire -- every signature in the store.
function reconcileAliases(cacheObj, aliases) {
  const key = aliasKey(aliases);
  if (cacheObj.aliasSig === key) return false;
  for (const a of cacheObj.answers) {
    if (a.ck) a.qsig = qsig(a.ck, aliases);
    else delete a.qsig; // unverifiable under the new table -- see migrateCache
    if (a.sigs) delete a.sigs;
    if (a.psigs) delete a.psigs; // paraphrase keys are table-derived too
  }
  cacheObj.nogo = [];
  for (const m of (cacheObj.mistakes || [])) {
    if (m.question) { m.qsig = qsig(m.question, aliases); m.qsigPlain = qsig(m.question); }
  }
  cacheObj.aliasSig = key;
  return true;
}

// canon matches on the HALF-NORMALIZED string (folds + punctuation strip
// applied, stop/stem not yet) so alias phrases and real text meet in one
// shared shape regardless of hyphens, parens, symbols or word-numbers.
function canon(s, aliases) {
  const str = halfNorm(s);
  if (!aliases || !aliases.length) return str;
  const m = aliasMatcher(aliases);
  if (!m) return str;
  return str.replace(m.re, (hit) => m.map.get(hit) || hit);
}

// Tokenizing a stored claim is pure -- same claim, same tokens -- yet it was
// recomputed for every fact on every query, and two-to-three times per fact
// WITHIN one query (bm25, the coverage loop, nearDuplicate on writes).
// Profiled at 41ms/query on a 5,000-fact store, which is worse than the
// entire 25ms ecosystem lookup the brain is supposed to sit in front of.
// Memoized on the fact OBJECT (WeakMap), not on the record, so nothing new is
// serialized into the cache file and a re-loaded cache simply re-memoizes.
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
// Order- and filler-insensitive identity for a question. Keyed on the exact
// normalized string, "Over $10,000, is a CTR required?" and "Is a CTR required
// over $10,000?" are two different questions and the second pays full price to
// learn what the first already answered. The stemmed token SET is the same for
// both. Still an exact match, not a similarity score -- two questions with
// identical content words really are the same question, whereas anything
// fuzzier risks serving a cached answer to a question nobody asked.
const qsig = (s, aliases) => [...new Set(norm(canon(s, aliases)).split(' ').filter((w) => w && !QSTOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem))].sort().join(' ');
// A stored fact carries a fixed ttl_days derived from its volatility at write
// time; "never" facts are never stored at all, so ttl_days > 0 always holds
// for anything that made it into the cache.
const FRESH_MEMO = new WeakMap(); // o -> {c: createdAt string, t: parsed ms}
function createdMs(o) {
  let e = FRESH_MEMO.get(o);
  if (!e || e.c !== o.createdAt) { e = { c: o.createdAt, t: new Date(o.createdAt).getTime() }; FRESH_MEMO.set(o, e); }
  return e.t;
}
function fresh(o) { return !!o && o.ttl_days > 0 && (Date.now() - createdMs(o)) / 864e5 < o.ttl_days; }
// TTL expiry DEMOTES a fact rather than deleting it: an expired-but-never-
// contradicted fact is still knowledge, just knowledge with a staleness
// prior. It stays retrievable (shown to the gate flagged stale, which also
// sees age_days), is barred from any code-only serve, and only supersession
// actually retires it (ttl_days 0). Deleting on a TTL guess forced a full
// re-research of still-true facts; the guess now costs a caveat instead.
function usable(o) { return !!o && o.ttl_days > 0; }

/* --- BM25 retrieval ------------------------------------------------------
   Tuned for what this corpus actually is: atomic single-sentence claims of
   10-40 words. k1=0.6 -- term frequency is almost always 0/1 here, so TF
   saturation only adds noise. b=0.2 -- length normalization is meaningless
   at these lengths and a low avgdl amplifies tiny differences into rank
   swaps. IDF is floored at a small positive value so a term appearing in
   most facts can never be driven to zero weight. (BM25+/BM25L were
   considered and rejected: they fix long-document under-scoring, the
   opposite regime.) Stemming matters: without it "quarterly holdings
   report" never matches "Form 13F is due within 45 days of each calendar
   quarter end" -- different strings, same concept, reuse lost. */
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
function jaccard(a, b) {
  let hit = 0; for (const x of a) if (b.has(x)) hit++;
  const u = a.size + b.size - hit; return u ? hit / u : 0;
}
// The figures in a regulatory claim carry its meaning. Two claims that are
// textually near-identical but disagree on a threshold, a deadline or a year
// are not restatements of each other -- they are a change, and the newer one
// is the one that matters. Comparing this signature separates the two cases
// that raw token overlap cannot tell apart.
// Figures are extracted from the RAW lowercased claim, NOT from norm():
// norm() strips '.' and '%', so '2.5%' and '5.2%' both collapsed to '2 5'
// and produced IDENTICAL signatures -- a decimal or percent figure change
// (basis points, fee caps, rate thresholds) silently refreshed the stale
// fact instead of superseding it. Word-numbers are folded first so 'one
// business day' and '1 business day' carry the same signature.
// Figures carry their currency ('usd10000' vs 'eur10000' DISAGREE -- a EUR
// claim must never merge into a USD claim as a restatement) and their fused
// identifier suffix ('10k' vs '10q' differ). The lookbehind keeps a figure
// from being read out of the middle of a word.
const NUMSIG = /(?:usd|eur|gbp|jpy)?\d+(?:\.\d+)?%?[a-z]?/g;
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

// Two claims saying the same thing in different words fragment the memory:
// the gate prompt grows and neither copy alone covers the question. Merge on
// token overlap within a context before storing, at 0.82 or above.
//
// Returns {fact, kind, score}. 'duplicate' is a restatement, safe to merge.
// 'conflict' is the same claim carrying different figures -- merging those
// discards the update and, worse, refreshes the outdated fact's timestamp,
// so the stale value outlives the correction meant to replace it.
//
// Conflicts are caught at a LOWER overlap bar than duplicates on purpose. A
// changed figure is itself a token difference, so a real update scores lower
// against the claim it replaces than a pure reword does -- catching conflicts
// only at the merge threshold would miss exactly the updates that matter most.
// Below the conflict bar the two are treated as unrelated claims and both are
// kept. Both numbers want empirical calibration once the quality judge exists.
const DUP_OVERLAP = 0.82;
const CONFLICT_OVERLAP = 0.7;
function nearDuplicate(claim, scope, liveFactsInStore, aliases) {
  const t = new Set(toks(claim, aliases)), k = skey(scope);
  if (t.size < 3) return null;
  const sig = numSig(claim);
  // Compare against the closest stored claim, not merely the first one over
  // the line -- otherwise store order decides what supersedes what. FRESH
  // matches and non-fresh company-GUARD matches are tracked SEPARATELY:
  // folding them into one best pick let an expired company fact (a closer
  // wording match) shield a fresh sector fact from a correction, so the
  // supersession never landed. Non-fresh company facts exist here only to
  // keep the cite-not-store shadow guard alive -- and only while NOT
  // superseded, because replaced policy text must not resurrect through a
  // sector restatement of the old wording.
  let best = null, bestScore = 0;
  let guard = null, guardScore = 0;
  for (const f of liveFactsInStore) {
    if (skey(f.context) !== k) continue;
    // Size-ratio prefilter: jaccard(A,B) <= min(|A|,|B|)/max(|A|,|B|), so a
    // pair whose sizes alone cannot reach the conflict bar can never produce
    // a return -- returns require score >= CONFLICT_OVERLAP. Property-tested
    // identical results by the verifier; ~2x faster write scans.
    const fset = tokSet(f, aliases);
    const lo = Math.min(t.size, fset.size), hi = Math.max(t.size, fset.size);
    if (hi && lo / hi < CONFLICT_OVERLAP) continue;
    const j = jaccard(t, fset);
    if (fresh(f)) {
      if (j > bestScore) { bestScore = j; best = f; }
    } else if (f.visibility === 'company' && !f.supersededBy) {
      if (j > guardScore) { guardScore = j; guard = f; }
    }
  }
  // The guard's own verdict: a same-figure restatement of still-current
  // company policy is a duplicate-cite (shadow blocked); a DIFFERENT-figure
  // near-match is a CONFLICT to surface -- silently dropping it stored a
  // live, unflagged sector fact carrying a disputed figure right next to
  // company policy, and polluted the bypass shadow data in exactly the
  // disputed-figure case.
  // Same disagreement rule as the fresh path below: a conflict needs figures
  // on BOTH sides that the other lacks. Exact-equality here misclassified an
  // ELABORATED restatement ('...in 2 days' adds a figure) as a conflict --
  // storing a live sector twin of policy text and stamping a spurious
  // permanent conflictWith flag onto agreeing policy.
  const sigDisagree = (a, b) => {
    const A = new Set(a ? a.split('|') : []), B = new Set(b ? b.split('|') : []);
    let aOnly = false, bOnly = false;
    for (const x of A) if (!B.has(x)) aOnly = true;
    for (const x of B) if (!A.has(x)) bOnly = true;
    return aOnly && bOnly;
  };
  const guardVerdict = () => {
    if (!guard) return null;
    if (!sigDisagree(sig, numSig(guard.claim))) {
      return guardScore >= DUP_OVERLAP ? { fact: guard, kind: 'duplicate', score: guardScore } : null;
    }
    return guardScore >= CONFLICT_OVERLAP ? { fact: guard, kind: 'conflict', score: guardScore } : null;
  };
  if (!best) return guardVerdict();
  // A conflict is a genuine DISAGREEMENT: each side carries at least one
  // figure the other lacks ($10,000 vs $5,000). A claim that merely ADDS a
  // figure to an otherwise-identical claim ('a business day' -> 'one business
  // day' after word-number folding, or an elaboration adding a deadline) is a
  // restatement, not a change -- treating additions as conflicts made pure
  // rewords retire good facts and purge their cached answers.
  const disagree = sigDisagree(sig, numSig(best.claim));
  if (!disagree && bestScore >= DUP_OVERLAP) return { fact: best, kind: 'duplicate', score: bestScore };
  if (disagree && bestScore >= CONFLICT_OVERLAP) {
    // The fresh conflict wins, but the company-guard context rides along: if
    // the incoming ALSO restates still-current company policy, the write
    // path must cite the policy fact instead of storing a sector twin of it.
    const gd = (guard && guardScore >= DUP_OVERLAP && !sigDisagree(sig, numSig(guard.claim))) ? guard : null;
    return { fact: best, kind: 'conflict', score: bestScore, guardDup: gd };
  }
  // A fresh match below both bars decides nothing -- the company guard must
  // still get its say, or a weak fresh bystander would wave a policy shadow
  // straight into the store.
  return guardVerdict();
}

// No lookup can return company-private knowledge or a gap-fill-derived
// claim, so cost logic must never optimize these away.
const irreplaceable = (f) => f.visibility === 'company' || (f.source && f.source.kind === 'gap-fill');

// What an enterprise caller needs to decide whether to trust a served fact:
// where it came from, who may see it, how old it is, and whether anything
// disagrees with it. Computed only at serve time, never on the hot scan.
function provenanceOf(f) {
  return {
    id: f.id, claim: f.claim,
    source: f.source || null, visibility: f.visibility || 'sector',
    age_days: Math.round((Date.now() - createdMs(f)) / 864e5),
    stale: usable(f) && !fresh(f),
    conflictWith: f.conflictWith || null,
    valid_at: f.valid_at || f.createdAt,
  };
}

// Serve-guard vocabulary, shared by the L0 matcher and alias learning so the
// two can never disagree about what is safe to serve.
const DIRECTIONAL = /\b(from|to|into|between|versus|vs|than|before|after)\b/;
// Negation and exception words attach to a SPECIFIC verb, and a set match is
// blind to attachment: 'escalated but not closed' and 'closed but not
// escalated' share one content-word set while giving opposite operational
// instructions. Any set-based match involving these words pays a gate call.
const NEGSCOPE = /\b(not|nor|neither|except|unless)\b/;
// Conjunction vs disjunction changes the answer ('are BOTH required?' vs
// 'does ONE suffice?') but and/or are stop words. Set matches must agree on
// the connective profile of the two questions.
const connProfile = (str) => {
  const t = String(str || '').toLowerCase();
  return (/\band\b/.test(t) ? 'A' : '') + (/\b(or|nor)\b/.test(t) ? 'O' : '');
};
// Union of the directional and negation-scope vocabularies: any wording that
// contains one of these never becomes an alias signature (a guard-vetoed
// alias is dead weight that also blocks the wording's own entry).
const GUARDWORDS = /\b(from|to|into|between|versus|vs|than|before|after|not|nor|neither|except|unless)\b/;

/* --- L1: which stored facts, if any, are worth showing the gate --------
   Pure and side-effect free so it can be unit-tested and swept by a
   benchmark without a key, a network call or a cache on disk. Every
   threshold arrives in R rather than being baked in, for the same reason. */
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

/* --- The shadow bypass predicate (FULL-band code-compose) ----------------
   The high-confidence serve path, built but NOT live: when every signal says
   the stored facts fully carry the question, code could compose the answer
   without the gate call at all -- an estimated 40-60% of gate-eligible
   traffic. But "could" is exactly the claim that must be measured, not
   assumed, so this runs in SHADOW: the predicate is evaluated alongside
   every real gate call and agreement is logged. It flips live only after
   sustained measured agreement (>= 98%), which is a separate, deliberate
   decision. Every veto is conservative on purpose. */
function bypassEligible(sel, candidates, cacheObj, R) {
  if (!candidates.length || !sel.qTokenCount) return { eligible: false, reason: 'no-candidates' };
  if (sel.pooledCount !== sel.qTokenCount) return { eligible: false, reason: 'coverage-incomplete' };
  const sigs = new Set();
  for (const f of candidates) {
    if ((sel.covTokens.get(f) || 0) < 2) return { eligible: false, reason: 'weak-fact' };
    if (!fresh(f)) return { eligible: false, reason: 'stale-fact' };
    if (f.supersededBy) return { eligible: false, reason: 'superseded-fact' };
    if (f.conflictWith) return { eligible: false, reason: 'conflicted-fact' };
    if ((f.uses || 0) < 2) return { eligible: false, reason: 'unproven-fact' };
    if ((Date.now() - createdMs(f)) / 864e5 >= 0.5 * f.ttl_days) return { eligible: false, reason: 'aging-fact' };
    const sig = numSig(f.claim);
    if (sig) sigs.add(sig);
  }
  // Two candidates carrying mutually-disagreeing figures is exactly the case
  // that needs a judgment call -- never code-serve across a live disagreement.
  if (sigs.size > 1) {
    const arr = [...sigs].map((x) => new Set(x.split('|')));
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      let iOnly = false, jOnly = false;
      for (const x of arr[i]) if (!arr[j].has(x)) iOnly = true;
      for (const x of arr[j]) if (!arr[i].has(x)) jOnly = true;
      if (iOnly && jOnly) return { eligible: false, reason: 'figure-conflict' };
    }
  }
  return { eligible: true, reason: 'full-band' };
}

// Shadow observations go to a local sidecar file, never into the serialized
// cache (same reasoning as the token memos: derived data does not belong in
// the store). Signals only -- scores, ages, counts, verdicts -- not question
// text. In blob mode this is a no-op; the shadow calibration set is a local-
// dev and VPS concern until the real ecosystem exists.
const SHADOW_PATH = path.join(DATA_DIR, 'shadow.jsonl');
const SHADOW_MAX_BYTES = 10 * 1024 * 1024;
let shadowAppends = 0;
function appendShadow(rec) {
  if (USE_BLOBS) return;
  try {
    fs.appendFileSync(SHADOW_PATH, JSON.stringify(rec) + '\n');
    // Bounded: one line per gate call adds up. Every 500 appends, oversize
    // rotates to .old (single generation) -- calibration reads both files.
    if (++shadowAppends % 500 === 0 && fs.statSync(SHADOW_PATH).size > SHADOW_MAX_BYTES) {
      fs.renameSync(SHADOW_PATH, SHADOW_PATH + '.old');
    }
  } catch (e) { /* advisory only */ }
}

/* --- Composed-answer ordering (code, no model call) ----------------------
   The gate returns fact indexes in arbitrary order, and serving them verbatim
   produced the only measured quality regressions: a CTR-threshold answer
   whose FIRST bullet was teller aggregation, and one answer that never
   mentioned the figure asked about. Order by how much of the question each
   fact carries, drop facts contributing strictly nothing new, cap the list.
   Facts the gate selected are kept unless their marginal coverage is zero --
   the gate's judgment wins every tie.
   Coverage alone still led with a fact that names an asked rule only in
   passing: asked for "the Texas deadlines to acknowledge, accept or reject,
   and pay a claim", the first bullet was the catastrophe extension, because
   it also says "deadline". So which facts are kept is decided as above, by
   coverage, and their ORDER comes from rankForQuestion below. */
// Words that frame a question rather than name the rule it asks about.
const FRAME_WORDS = new Set('many much long soon often quick question please tell know need want get can could would should will my me your you there their then about under any every also just still deadline deadlines time timeline timelines period rule rules day days'
  .split(' ').map(stem));
// Orders facts by how much of the question each carries, counting only the
// question's rule words: its content words minus the framing words above and
// minus the words every one of these facts shares (the state, "insurer",
// "claim"), which cannot tell one fact from another. Most rule words first;
// on a tie, the rule the question asks first; then the fact that is most
// about the question (question words per word of the fact, so a rule comes
// before a longer note that mentions it); then the order given. Pure, and
// never drops a fact.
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
function composeAnswer(known, question, sel, cap = 6, aliases = null) {
  const ranked = [...known].sort((a, b) => (sel.covMap.get(b) || 0) - (sel.covMap.get(a) || 0));
  const seen = new Set();
  const kept = [];
  for (const f of ranked) {
    const dt = tokSet(f, aliases);
    let marginal = 0;
    for (const w of dt) if (!seen.has(w)) marginal++;
    if (marginal === 0 && kept.length) continue; // strictly nothing new
    dt.forEach((w) => seen.add(w));
    kept.push(f);
    if (kept.length >= cap) break;
  }
  const facts = rankForQuestion(kept, question, aliases);
  return { facts, text: facts.map((f) => '• ' + f.claim).join('\n') };
}

/* --- A partial hit's answer (code, no model call) -----------------------
   Memory held part of the answer and the small model added the rest. The
   answer shows the two parts in the order the question asks for them. The
   added text comes first when it is the main ask: asked "how many business
   days to accept or reject a claim", memory held only the surplus lines rule
   and the catastrophe extension. The facts on file come first when they
   answer the part asked first: asked "to accept or reject a claim, and then
   to pay it", memory held the first deadline. To decide, the added text's
   first claim (the direct answer to what was missing, as the gap-fill prompt
   asks) is ranked together with the facts on file by rankForQuestion, and
   the added text leads only when that claim ranks first. With no claim to
   rank it leads, as the part memory did not have. After COVERED the answer
   is the facts on file alone. */
// The gap-fill prompt calls the facts on file "the established facts". The
// reader never sees that name, so a sentence that uses it is a remark about
// the facts, not part of the answer: "The established facts cover only the
// acknowledgment deadline", "The established catastrophe extension ... would
// also reach this deadline". So is a sentence that points back at them:
// "They leave out the general deadline", "... is what it leaves out", "The
// 15-business-day accept-or-reject deadline is already covered".
const GAP_LABEL = /\bestablished\s+facts?\b|\b(?:the|these|those)\s+established\b/i;
const GAP_REMARK = /\b(?:it|they|these|those)\s+(?:only\s+)?(?:leaves?|left)\s+out\b|\bthis answer\s+(?:adds|covers|supplies|fills|completes)\b|\b(?:is|are)\s+already\s+(?:covered|stated|given|answered|listed)\b/i;
// Abbreviations that put a period inside a sentence in the citations these
// answers carry ("Tex. Ins. Code", "Cal. Code Regs., tit. 10", "No. 5").
const GAP_ABBREV = new Set(('tex ins cal fla ga ill ariz pa rev admin adm regs reg stat stats ann gen bus prof civ proc veh comp cons const ct dept inc co corp ltd st '
  + 'sec secs art arts ch chap subch subd subsec para par pt tit no nos vol cf al approx vs mr ms mrs dr jr sr jan feb mar apr jun jul aug sep sept oct nov dec').split(' '));
// One line cut into sentences, each with the space after it, so that joining
// them gives the line back unchanged. A sentence ends at . ! or ? before a
// space and a capital letter, a digit, an opening quote or bracket, except
// after one of the abbreviations above, a single letter or a word with a
// period inside it ("U.S.", "e.g.").
function gapSentences(line) {
  const out = [];
  const re = /[.!?]+["')\]]*\s+(?=["'(\[]?[A-Z0-9])/g;
  let start = 0;
  let m;
  while ((m = re.exec(line))) {
    const word = (line.slice(start, m.index).match(/[A-Za-z][A-Za-z.']*$/) || [''])[0];
    if (line[m.index] === '.' && (word.length === 1 || word.includes('.') || GAP_ABBREV.has(word.toLowerCase()))) continue;
    out.push(line.slice(start, m.index + m[0].length));
    start = m.index + m[0].length;
  }
  if (start < line.length) out.push(line.slice(start));
  return out;
}
// The figures a sentence states, as numbers: "15", "30" (from "30th"),
// "25000" (from "$25,000"). Numbers that only cite a law are left out:
// "542.055", "(1)", "Section 2695", "tit. 10", "215 ILCS".
const GAP_CITE_BEFORE = /(?:§+|\bsections?|\bsecs?\.?|\bchapters?|\bch\.|\btitle|\btit\.|\barticles?|\bart\.|\bparts?|\brules?|\bno\.|\bcode|\bregs?\.?)\s*$/i;
const GAP_CITE_AFTER = /^\s*(?:CCR|C\.C\.R\.|ILCS|U\.?S\.?C\.?|C\.?F\.?R\.?|NYCRR)(?![A-Za-z])/;
function gapFigures(s) {
  const str = String(s);
  const out = [];
  const re = /\d+(?:,\d{3})*(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(str))) {
    const before = str.slice(Math.max(0, m.index - 12), m.index);
    const after = str.slice(m.index + m[0].length);
    const cite = !/\$\s*$/.test(before) && (m[0].includes('.') || (/\($/.test(before) && after[0] === ')')
      || GAP_CITE_BEFORE.test(before) || GAP_CITE_AFTER.test(after));
    if (!cite) out.push(m[0].replace(/,/g, ''));
  }
  return out;
}
// The small model's added text, cleaned in code before anyone reads it. The
// prompt asks for plain sentences with no remarks about the facts on file;
// this makes sure, since no offline check can show the model obeys.
//  - Markdown bold and heading marks go; the words stay.
//  - A sentence that is a remark (above) goes.
//  - A first paragraph with a remark in it, followed by another paragraph,
//    is the model talking about the facts before answering: all of it goes.
//  - Never a figure: a sentence that would go is kept when it states a figure
//    found nowhere else, neither in the rest of the text nor in the facts on
//    file (onFile, their claims).
//  - Never a dangling word: a sentence that would go is kept when the next
//    sentence kept starts with a word that may point back at it ("It",
//    "They", "This" ...): "This answer covers liability limits only. It
//    doesn't cover claims-handling deadlines."
// Nothing is reworded: what stays is the model's own sentences, in order. A
// text with nothing to remove comes back unchanged. A text that is nothing
// but remarks comes back empty, like COVERED. The facts on file and the
// FACTS block are never touched.
const GAP_POINTS_BACK = /^["'(\[]?(?:it|its|they|their|them|this|these|that|those|such|he|she)\b/i;
// The text with only Markdown bold and heading marks removed: the first step
// of cleanGapText, and what composeGapAnswer falls back to.
function gapUnmark(text) {
  return String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim()
    .replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, '$1').replace(/\*\*/g, '')
    .replace(/(^|[^\w])__(?=\S)([^_\n]*?\S)__(?!\w)/g, '$1$2')
    .replace(/^#{1,6}[ \t]+/gm, '');
}
function cleanGapText(text, onFile = []) {
  const t = gapUnmark(text);
  const paras = t.split(/\n\s*\n/).map((p) => p.split('\n').map(gapSentences));
  const isRemark = (s) => GAP_LABEL.test(s) || GAP_REMARK.test(s);
  const units = [];
  paras.forEach((lines, p) => {
    const lead = p === 0 && paras.length > 1 && lines.some((ss) => ss.some(isRemark));
    lines.forEach((ss, l) => ss.forEach((s) => units.push({ p, l, s, remark: lead || isRemark(s), drop: false })));
  });
  if (!units.some((u) => u.remark)) return t;
  const seen = new Set();
  for (const c of onFile || []) gapFigures(c).forEach((x) => seen.add(x));
  for (const u of units) if (!u.remark) gapFigures(u.s).forEach((x) => seen.add(x));
  for (const u of units) {
    if (!u.remark) continue;
    const own = gapFigures(u.s);
    if (own.every((x) => seen.has(x))) u.drop = true;
    else own.forEach((x) => seen.add(x));
  }
  // From the end, so a run of remarks before such a sentence all stay.
  let next = null;
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i];
    if (u.drop && next && GAP_POINTS_BACK.test(next.s.trim())) u.drop = false;
    if (!u.drop) next = u;
  }
  if (!units.some((u) => u.drop)) return t;
  return paras.map((lines, p) => lines
    .map((ss, l) => units.filter((u) => u.p === p && u.l === l && !u.drop).map((u) => u.s).join('').trim())
    .filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
}
// The answer to a partial hit: the facts on file (known, as stored facts) and
// the gap-fill's own text (before its FACTS block) with the claims it filed
// (added, the parsed FACTS block), put in the order described above. Returns
// the answer text, the cleaned added text ('' after COVERED), the facts on
// file in the order the answer shows them, and whether the added text leads.
// Pure: no model call, nothing stored.
//
// Cleaning never drops the direct answer. Its guard compares bare numbers,
// and one number can be several rules (in Texas, 15 days to acknowledge, 15
// business days to accept or reject, a 15-day extension), so a half-obedient
// reply ("In addition to the established facts, a Texas insurer must accept
// or reject a claim within 15 business days") could lose its only answer.
// Unless the model replied COVERED, the text is kept as written, with only
// bold and heading marks removed, when cleaning leaves nothing or no longer
// states any figure of the first claim filed (the direct answer; with
// nothing filed, any figure of the text itself).
function composeGapAnswer(text, added, known, question, aliases = null) {
  const facts = rankForQuestion(known, question, aliases);
  const cleaned = cleanGapText(text, facts.map((f) => f.claim));
  const whole = gapUnmark(text);
  const covered = /^covered\b/i.test(cleaned) || /^covered\b/i.test(whole);
  const first = Array.isArray(added) ? added[0] : null;
  const lead = first && typeof first.claim === 'string' && first.claim.trim() ? { claim: first.claim } : null;
  let gapText = covered ? '' : cleaned;
  if (!covered && whole && cleaned !== whole) {
    const want = lead ? gapFigures(lead.claim) : gapFigures(whole);
    const kept = new Set(gapFigures(cleaned));
    if (!cleaned || (want.length && !want.some((x) => kept.has(x)))) gapText = whole;
  }
  const bullets = facts.map((f) => '• ' + f.claim).join('\n');
  if (!gapText) return { text: bullets, gapText: '', facts, addedFirst: false };
  const addedFirst = !lead || !facts.length || rankForQuestion([lead, ...facts], question, aliases)[0] === lead;
  const parts = addedFirst ? [gapText, bullets] : [bullets, gapText];
  return { text: parts.filter(Boolean).join('\n\n'), gapText, facts, addedFirst };
}

/* --- Research (L3): the expensive call, full or gap-filling ------------ */
const RESEARCH_WORD_CAP = 'Answer in at most 180 words. No preamble, no restating the question.';
const RESEARCH_SYSTEM = `You are a regulatory research analyst. Answer precisely for the firm described. Never invent thresholds, deadlines or figures; if unsure, say so. ${RESEARCH_WORD_CAP}

After the answer, on a new line, output exactly:
FACTS: [{"claim":"...","volatility":"low|medium|high|never"}]
- At most 5 claims, each substantive and self-contained. Combine related points rather than splitting one rule across several claims.
- The first claim states the direct answer to the question as asked: the rule and its figure. If the same rule has another figure in some cases, put that inside the first claim, not in a claim of its own. Later claims may add exceptions.
- Each claim must stand alone without the question. Bad: "it is due 45 days after quarter end". Good: "Form 13F is due within 45 days of each calendar quarter end."
- volatility: low for statutory thresholds, medium for standing procedure, high for shifting deadlines, never for pending or recent rulemaking.
- Nothing after that line.`;
const RESEARCH_SYSTEM_PLAIN = `You are a regulatory research analyst. Answer precisely for the firm described. Never invent thresholds, deadlines or figures; if unsure, say so. ${RESEARCH_WORD_CAP}`;
// The answer shows the model's text before or after the established facts,
// in the order the question asks (composeGapAnswer), so the text must open
// with the answer itself. The first recordings opened with remarks about the
// facts ("The established facts cover only ..."); code removes any that still
// come back (cleanGapText).
const GAPFILL_SYSTEM = `You are completing a partial answer. The established facts below are correct and already known, and the reader sees them together with your text; do not repeat or re-derive them. Answer only the part of the question they do not answer. If they already cover the question, reply exactly: COVERED.
Start with the direct answer in plain sentences: the rule and its figure first, then any condition that changes it. Never mention, summarize or comment on the established facts or on what they cover. No headings, lists or bold. Be brief, at most 100 words.

After your answer, on a new line, output exactly:
FACTS: [{"claim":"...","volatility":"low|medium|high|never"}]
- At most 3 claims, only for what you added.
- The first claim states the direct answer to what was missing: the rule and its figure. If the same rule has another figure in some cases, put that inside the first claim. Other claims may add exceptions.`;
// The gate selects; it never writes. The answer is assembled in code from
// the stored claims, which removes the only place a model could add
// something that was never verified, and cuts its output from a few hundred
// tokens to a handful.
const GATE_SYSTEM = `You are a memory gate. You have no knowledge of your own and must never state facts.
Decide whether the stored facts answer the question as asked. Judge coverage of the question, not of the whole topic: if they answer what was asked, that is full coverage even if more could be said.
Each fact carries i (its index) and age_days (how long ago it was recorded); stale:true marks a fact past its review date -- prefer a non-stale fact that says the same thing, and treat stale facts with caution. If two facts disagree -- different thresholds, deadlines or dates for the same rule -- use only the one with the smaller age_days and ignore the other. Never return both sides of a disagreement.
Return ONLY: {"used":[indexes of facts that answer it],"coverage":"full|partial|none"}`;

// An ecosystem query is the third way to answer a miss, alongside web search
// and the model's own training. In production it is the ONLY one that matters:
// agents query the compiled sector data, not the web. It lands here because
// researchCall is the single point where a miss goes looking for an answer --
// the rest of the engine never learns where answers come from.
//
// Shape of the injected function (see BRAIN-PLAN.md section 3.2):
//   query(question, context) -> { records: [{id, content, updated_at, scope}],
//                                 latency_ms, cost_usd }
//
// Measuring the brain against a web-search baseline measures the wrong
// product: it makes memory look valuable because the alternative is slow and
// expensive, when the real alternative is a fast local lookup. Until this is
// wired to something real, a mock implementing the same contract keeps the
// comparison honest and the brain work unblocked.
async function ecosystemCall({ ecosystem, question, scope, wantFacts, onStep }) {
  onStep('querying the ecosystem...');
  const res = await ecosystem(question, scope);
  const records = (res && res.records) || [];
  onStep(`ecosystem returned ${records.length} record(s)`);
  // Everything derives from ONE slice: the fact cap is 5, and building the
  // ANSWER from more records than the facts cover creates content that
  // invalidateBySource can never find -- an un-invalidatable serve.
  const kept = records.slice(0, 5);
  const answer = kept.map((r) => r.content).join('\n');
  // Claims are the records themselves: the ecosystem is already curated, so
  // there is no extraction step and no model call to pay for. Volatility comes
  // from the record's own updated_at rather than a model's guess -- the whole
  // reason updated_at is in the contract.
  const facts = wantFacts ? kept.map((r) => ({
    claim: r.content,
    volatility: 'medium',
    source: { kind: 'ecosystem', ref: r.id },
    updated_at: r.updated_at || null,
  })) : [];
  return {
    answer,
    sources: kept.map((r) => ({ title: r.id, url: '' })),
    facts,
    usage: { input_tokens: 0, output_tokens: 0 },
    searchCount: 0,
    cost: (res && res.cost_usd) || 0,
    ecosystem: true,
  };
}

async function researchCall(anthropic, { model, question, businessContext, useSearch, wantFacts, onStep, caution }) {
  const system = wantFacts ? RESEARCH_SYSTEM : RESEARCH_SYSTEM_PLAIN;
  // A recorded mistake is carried into the retry. Without it the same sources
  // produce the same wrong claim again, at full price, and the brain has
  // learned nothing from having been corrected.
  const cautionBlock = caution ? `\n\nCORRECTION FROM A PREVIOUS WRONG ANSWER TO THIS QUESTION -- do not repeat it: ${caution}` : '';
  const user = `FIRM: ${contextBlock(businessContext)}\n\nQUESTION: ${question}${cautionBlock}${useSearch ? '\n\nUse the web_search tool as needed (a few searches, not dozens) to find current, reliable information -- prefer authoritative/regulatory sources over general explainer blogs.' : ''}`;
  const stream = anthropic.messages.stream({
    model,
    max_tokens: 900,
    system,
    tools: useSearch ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }] : undefined,
    messages: [{ role: 'user', content: user }],
  });
  let searchCount = 0;
  stream.on('contentBlock', (block) => {
    if (block.type === 'server_tool_use' && block.name === 'web_search') {
      searchCount++;
      const q = block.input && block.input.query;
      onStep(q ? `Searching: ${q}` : `Searching (query #${searchCount})...`);
    } else if (block.type === 'web_search_tool_result') {
      const n = Array.isArray(block.content) ? block.content.length : 0;
      onStep(`Got ${n} result(s) back`);
    }
  });
  const finalMsg = await stream.finalMessage();
  let rawText = '';
  const sources = [];
  for (const block of finalMsg.content) {
    if (block.type === 'text') rawText += block.text;
    else if (block.type === 'web_search_tool_result') {
      const results = Array.isArray(block.content) ? block.content : [];
      for (const r of results) if (r.url) sources.push({ title: r.title || r.url, url: r.url });
    }
  }
  const { text, facts } = wantFacts ? parseFactsBlock(rawText) : { text: rawText.trim(), facts: [] };
  return { answer: text, sources, facts, usage: finalMsg.usage, searchCount, cost: costOf(model, finalMsg.usage, searchCount) };
}

/* --- The two full pipelines --------------------------------------------- */

// No memory at all: answers precisely what a caller with no cache would pay,
// every single time. This is the number Habitat is measured against.
async function runTraditional(anthropic, question, opts = {}) {
  const { onStep = () => {}, businessContext = '', researchModel = RESEARCH_MODEL, useSearch = true, ecosystem = null } = opts;
  const t0 = Date.now();
  const steps = [];
  const logStep = (t) => { steps.push(t); onStep(t); };
  logStep(ecosystem ? 'Querying the ecosystem (no memory of past questions)...' : 'Researching live (no memory of past questions)...');
  // With an ecosystem wired in, the honest no-memory baseline is "query the
  // ecosystem every time", not "search the web every time". Against a slow,
  // expensive baseline memory looks far more valuable than it is.
  const r = ecosystem
    ? await ecosystemCall({ ecosystem, question, scope: ctx(question, opts.scopeTable), wantFacts: false, onStep: logStep })
    : await researchCall(anthropic, { model: researchModel, question, businessContext, useSearch, wantFacts: false, onStep: logStep });
  return {
    mode: 'traditional', hit: false,
    answer: r.answer, sources: r.sources,
    usage: sumUsage(r.usage), costUsd: r.cost, ms: Date.now() - t0,
    calls: [{ label: 'live research', usage: r.usage }],
    steps,
  };
}

// L0 exact -> L1 retrieval -> context split -> L2 gate -> L3 gap-fill/research.
// The property that matters commercially: an empty memory adds nothing to the
// cost. L1 finds no candidates, so L2 never fires, so a miss costs exactly
// what having no memory costs.
async function runHabitat(anthropic, question, opts = {}) {
  const {
    onStep = () => {}, businessContext = '', tenantId,
    researchModel = RESEARCH_MODEL, helperModel = CHEAP_MODEL, useSearch = true,
    retrieval = {}, ecosystem = null, scopeTable = null,
    // Default off. When set ({ maxUses }), the gap-fill call may run a small
    // web search, so the missing piece is looked up rather than written from
    // the helper model's own knowledge. Used by demo/engine.js.
    gapFillSearch = null,
  } = opts;
  const R = { ...RETRIEVAL_DEFAULTS, ...retrieval };
  if (!R.aliases && scopeTable && scopeTable.aliases) R.aliases = scopeTable.aliases;
  const t0 = Date.now();
  const steps = [];
  const logStep = (t) => { steps.push(t); onStep(t); };
  const calls = [];
  let usageTotal = sumUsage();
  let costTotal = 0;
  const track = (model, usage, label, searchCount) => {
    usageTotal = sumUsage(usageTotal, usage);
    costTotal += costOf(model, usage, searchCount);
    calls.push({ label, usage });
  };

  const cacheObj = await loadCache(tenantId);
  if (reconcileAliases(cacheObj, R.aliases)) logStep('alias table changed: stored signatures re-derived, learned aliases reset');
  const scope = ctx(question, scopeTable);
  const want = skey(scope);
  const timey = TIMEY.test(question);
  const qn = norm(question);
  const qsg = qsig(question, R.aliases);
  const qNumSig = numSig(question);
  if (timey) logStep('time-sensitive question: memory is not trusted here');

  // A question that was answered wrongly before is not answered from memory
  // again. The facts behind it are already gone; what remains is the record
  // that this question has a history, which outlives them.
  const priorMistake = mistakeFor(cacheObj, new Set([qsg, qsig(question)]), want);
  if (priorMistake) logStep('this question was answered wrongly before: researching fresh, not from memory');
  const distrust = timey || !!priorMistake;

  // L0 -- same question, same context: served with no model call. Matched on
  // the exact string, the content-word set, or a gate-verified alias
  // signature (sigs[], earned one gate call at a time -- see the FULL serve
  // path). Set-based matches carry two guards the exact match does not need:
  //
  // numSig equality -- '$8,200 deposited' and '$12,000 deposited' can share a
  // content-word set only if figure extraction failed; identical figures are
  // asserted on every non-exact serve.
  //
  // Directional guard -- 'to' and 'from' are stop words, so 'wires from
  // Germany to France' and its reverse have IDENTICAL content-word sets while
  // asking opposite questions. Any set-based match on a question containing
  // directional prepositions is declined; it pays one gate call instead of
  // being served the wrong direction for free.
  if (!distrust) {
    const ex = l0Match(cacheObj, question, want, R.aliases);
    if (ex) {
      // uses is an advisory ranking signal; bumping it is not worth a full
      // store write on the FREE path (in blob mode that write is a round-trip
      // of the whole cache). It persists with the next real write.
      ex.ids.forEach((id) => { const f = cacheObj.facts.find((x) => x.id === id); if (f) f.uses = (f.uses || 0) + 1; });
      logStep('exact repeat: served with no model call at all');
      const servedFacts = ex.ids.map((id) => cacheObj.facts.find((x) => x.id === id)).filter(Boolean).map(provenanceOf);
      const rcL0 = cacheObj.researchCost;
      await recordUsage(tenantId, { tier: 'exact', hit: true, costUsd: 0, tokens: 0, baselineUsd: rcL0 && rcL0.n ? rcL0.total / rcL0.n : undefined }, { deferOnly: true });
      return {
        mode: 'habitat', hit: true, tier: 'exact', answer: ex.answer, sources: [], ids: ex.ids, facts: servedFacts,
        usage: sumUsage(), costUsd: 0, ms: Date.now() - t0, context: short(scope.entity_type), blocked: 0, written: 0, calls: [], steps,
      };
    }
  }

  // L1 -- BM25 over usable facts, then the context split (in code, before any
  // model sees a candidate -- see HABITAT-SPEC section 5 for why this order
  // is worth ~35 percentage points of hit rate on its own). Usable includes
  // TTL-expired-but-never-contradicted facts: expiry demotes (stale flag to
  // the gate, barred from any code-only serve) rather than deletes.
  const liveFacts = cacheObj.facts.filter(usable);
  const staleIds = new Set(liveFacts.filter((f) => !fresh(f)).map((f) => f.id));
  const sel = selectCandidates(question, liveFacts, want, distrust, R);
  const { candidates, blocked, overlapPct, bestFactOverlap } = sel;
  if (blocked) logStep(`context: ${blocked} other context(s) set aside without a model call`);
  logStep(`memory: ${liveFacts.length} fact(s), ${sel.pooledPct}% pooled / ${Math.round(bestFactOverlap * 100)}% best-fact overlap, ${candidates.length} candidate(s) in this context`);

  // L2 -- the gate. Skipped entirely (no model call) if this exact
  // context+question was already established as unanswerable from memory.
  let known = [];
  // Keyed on the content-word set for the same reason L0 is: a reworded repeat
  // of a question already established as unanswerable should not pay for the
  // gate a second time.
  const nogoKey = want + '::' + qsg;
  // Skip the gate when asking it costs more than the lookup it would save.
  // L0 still serves free exact repeats either way -- this only turns off the
  // paid check, not memory itself.
  //
  // The cost comparison is only valid where the lookup is a SUBSTITUTE for
  // memory, which holds for sector claims the ecosystem also has. It is false
  // for company-private knowledge: no lookup returns this company's escalation
  // threshold at any price, so declining to check memory does not save a call,
  // it loses the answer. Skipping the gate here would switch off precisely the
  // thing the brain exists for, and cost-optimise the product into uselessness.
  // Irreplaceable candidates -- company-private or gap-fill-derived, which no
  // lookup can return -- force the gate, but ONLY when one plausibly carries
  // the question itself: coverage at the floor, or top-ranked. A company fact
  // sharing one generic token with a public question no longer buys a gate
  // call that returns 'none'.
  const hasIrreplaceableCandidate = sel.forcedIrreplaceable || candidates.some((f) =>
    irreplaceable(f) && ((sel.covMap.get(f) || 0) >= R.minFactCoverage || f === sel.topDoc));
  const gateWorthIt = hasIrreplaceableCandidate || R.missCostUsd === null || R.gateCostUsd < R.missCostUsd;
  // NONE band: when the candidates jointly match fewer than 2 distinct
  // question tokens, the gate's answer is a foregone 'none' -- in production
  // economics (missCostUsd set) the $0.0008 check costs 4x the $0.0002 path
  // it guards, an inversion, so code routes straight to research. In dev
  // (expensive web research) the gate stays on for this borderline band.
  const noneBand = R.missCostUsd !== null && sel.pooledCount < 2 && sel.pooledCount < sel.qTokenCount && !hasIrreplaceableCandidate;
  if (candidates.length && noneBand) {
    logStep('memory: too little joint coverage to be answerable -- routed straight to research, no gate call');
  } else if (candidates.length && !gateWorthIt) {
    logStep(`memory: gate skipped -- checking (${R.gateCostUsd.toFixed(4)}) costs more than looking (${Number(R.missCostUsd).toFixed(4)})`);
  } else if (candidates.length && nogoFor(cacheObj, nogoKey)) {
    logStep('memory: already established this is not answerable from what is held');
  } else if (candidates.length) {
    logStep('checking memory (gate)...');
    // Shadow evaluation of the FULL-band bypass: computed BEFORE the gate so
    // the verdicts are independent, logged AFTER so agreement is measurable.
    // The gate's answer is always the one served while shadow mode holds.
    const shadow = bypassEligible(sel, candidates, cacheObj, R);
    // Candidates are sent under ordinal indexes, not fact ids: an id like
    // 'f1786469012402123' costs ~8-10 tokens and is paid twice (input JSON
    // and the echoed used[]), ~25% of the whole call. Code keeps the map.
    const gateMsg = await anthropic.messages.create({
      model: helperModel, max_tokens: 64, system: GATE_SYSTEM,
      // age_days lets the gate break a disagreement between two stored claims;
      // stale marks a fact past its TTL (demoted, not deleted) so the gate can
      // prefer a fresh one or decline.
      messages: [{ role: 'user', content: `QUESTION: ${question}\n\nFACTS:\n` + JSON.stringify(candidates.map((f, i) => {
        const rec = { i, claim: f.claim, age_days: Math.round((Date.now() - createdMs(f)) / 864e5) };
        if (staleIds.has(f.id)) rec.stale = true;
        return rec;
      })) }],
    });
    const gateText = gateMsg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    track(helperModel, gateMsg.usage, 'memory gate');
    const gj = extractJsonObject(gateText);
    // A gate response is VALID only if it parses, coverage is a known value,
    // and used[] is in-range integers. Anything else is a malformed response,
    // and a malformed response must never write the nogo memo: under the old
    // id scheme, one mistyped id on a 'full' verdict silently marked an
    // answerable question permanently unanswerable. Malformed output falls
    // through to research and memoizes nothing.
    const rawUsed = gj && Array.isArray(gj.used) ? gj.used : null;
    const allInRange = rawUsed && rawUsed.every((x) => Number.isInteger(x) && x >= 0 && x < candidates.length);
    const usedIdx = allInRange ? [...new Set(rawUsed)] : null;
    // Shape is not enough: 'full' with an empty used[] wrote the nogo memo
    // (an answerable question marked permanently dead -- the exact failure
    // the malformed guard exists to prevent), and 'none' with a non-empty
    // used[] built a gap-fill on facts the gate itself rejected. Internally
    // contradictory output is malformed output.
    const gateValid = !!(gj && usedIdx && ['full', 'partial', 'none'].includes(gj.coverage)
      && !(gj.coverage === 'full' && usedIdx.length === 0)
      && !(gj.coverage === 'partial' && usedIdx.length === 0)
      && !(gj.coverage === 'none' && usedIdx.length > 0));
    if (!gateValid) {
      if (gj) logStep('gate returned malformed output -- ignored, researching instead (nothing memoized)');
      appendShadow({ at: new Date().toISOString(), tenantId: tenantId || null, kind: 'gate-malformed', shadow: shadow.reason });
    } else {
      known = usedIdx.map((i) => candidates[i]);
      if (gj.coverage === 'none' || !known.length) cacheObj.nogo.push({ k: nogoKey, at: Date.now(), kind: 'gate', ttl_days: 45 });
      const gateServes = gj.coverage === 'full' && known.length > 0;
      appendShadow({
        at: new Date().toISOString(), tenantId: tenantId || null, kind: 'shadow',
        signals: {
          qTokens: sel.qTokenCount, pooled: sel.pooledCount, bestCov: Number(sel.bestFactOverlap.toFixed(3)),
          topScore: Number(sel.topScore.toFixed(3)), nCandidates: candidates.length,
          eligible: shadow.eligible, veto: shadow.reason,
        },
        gate: { coverage: gj.coverage, used: usedIdx.length },
        agree: shadow.eligible === gateServes,
      });
      if (gateServes) {
        known.forEach((f) => { f.uses = (f.uses || 0) + 1; });
        const composedOut = composeAnswer(known, question, sel, 6, R.aliases);
        const served = composedOut.facts;
        const composed = composedOut.text;
        // Verified alias learning (the vCache pattern): the gate call just
        // paid for IS the verification. If a fresh L0 entry already serves
        // this exact fact set in this context, the new wording is appended as
        // an alias signature instead of a duplicate entry -- each paraphrase
        // costs one gate call once, then is free forever. Only FULL coverage
        // earns an alias; partial answers blend non-fact content.
        // Never memoize an answer built on a stale fact: the gate judged it
        // WITH the stale flag in view, and that one-time cautioned judgment
        // must not become an uncautioned free serve for a fresh TTL cycle.
        // Remaining freshness (not original ttl_days) prices the entry.
        const remainDays = Math.min(...served.map((f) => f.ttl_days - (Date.now() - createdMs(f)) / 864e5));
        if (remainDays > 0) {
          const idsKey = served.map((f) => f.id).sort().join(',');
          // A twin must be ELIGIBLE, not merely id-coincident. Research-path
          // entries carry the same fact ids but hold model-written prose --
          // often question-specific ('no, that does not apply here') -- and
          // attaching an alias to one served the WRONG prose to the reworded
          // question for free. Eligibility: the twin's answer is exactly the
          // gate-approved composed text, its figures match, and neither
          // wording trips the directional/negation guards (a guard-vetoed
          // alias would be dead weight that also blocks the wording's own
          // entry from ever being created).
          const twin = cacheObj.answers.find((a) => a.want === want && fresh(a)
            && (a.ids || []).slice().sort().join(',') === idsKey
            && a.answer === composed
            && numSig(a.ck || '') === numSig(question)
            && connProfile(a.ck) === connProfile(question)
            && !GUARDWORDS.test(String(a.ck || '').toLowerCase())
            && !GUARDWORDS.test(String(question).toLowerCase()));
          const alreadyKnown = twin && (twin.qsig === qsg || (twin.sigs || []).includes(qsg));
          if (twin && !alreadyKnown && (twin.sigs || []).length < 8) {
            twin.sigs = twin.sigs || [];
            twin.sigs.push(qsg);
            logStep('new wording learned as a verified alias of an existing answer');
          } else if (!twin || (!alreadyKnown)) {
            // No eligible twin, or the twin's sig capacity is full -- a
            // cap-full twin used to silently swallow the wording, which then
            // re-paid a gate call forever. It earns its own entry instead.
            // No eligible twin. A same-qsig entry may still exist (e.g. the
            // OR-wording of this AND-question) -- that is fine: the L0 scan
            // guards per entry, so both wordings coexist under one qsig and
            // each serves only its own connective profile. Without an own
            // entry here, the guarded wording re-paid a gate call forever.
            const dupe = cacheObj.answers.some((a) => a.want === want && a.qn === qn && fresh(a));
            if (!dupe) { clearAnswerTomb(cacheObj, want, qn); cacheObj.answers.push({ qn, qsig: qsg, ck: question, want, answer: composed, ids: served.map((f) => f.id), createdAt: new Date().toISOString(), ttl_days: remainDays }); }
          }
        } else {
          logStep('served from stale memory -- not memoized, repeats will re-check');
        }
        await saveCache(cacheObj, tenantId);
        logStep(`answered from ${served.length} stored fact(s), assembled without a writing step`);
        const rcG = cacheObj.researchCost;
        await recordUsage(tenantId, { tier: 'gate', hit: true, costUsd: costTotal, tokens: usageTotal.total_tokens || 0, baselineUsd: rcG && rcG.n ? rcG.total / rcG.n : undefined });
        return {
          mode: 'habitat', hit: true, tier: 'gate', answer: composed, sources: served.map((f) => ({ title: f.claim, url: '' })), ids: served.map((f) => f.id), facts: served.map(provenanceOf),
          usage: usageTotal, costUsd: costTotal, ms: Date.now() - t0, context: short(scope.entity_type), blocked, written: 0, calls, steps,
        };
      }
    }
  }

  // L3 -- partial coverage fills the gap under a tight cap; no coverage
  // researches from scratch. Both are cheaper than treating partial as a
  // miss and re-researching everything (see HABITAT-SPEC section 7).
  const gap = known.length > 0;
  logStep(gap ? 'filling the gap (only the remainder, not the whole answer)' : (liveFacts.length ? 'no usable match -- researching live' : 'memory empty -- researching live'));
  // Where the claims about to be stored came from. Today that is the web or a
  // gap-fill; once the ecosystem connector lands in researchCall, `ref` becomes
  // the ecosystem record id and `kind` becomes 'ecosystem'.
  let answerText, sources = [], factsRaw = [], sourceRef = null;
  let gapText = '';
  if (gap) {
    const gapSearch = gapFillSearch && useSearch && !ecosystem ? gapFillSearch : null;
    const gapMsg = await anthropic.messages.create({
      model: helperModel, max_tokens: 400, system: GAPFILL_SYSTEM,
      ...(gapSearch ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: gapSearch.maxUses || 2 }] } : {}),
      messages: [{ role: 'user', content: `FIRM: ${contextBlock(businessContext)}\n\nQUESTION: ${question}\n\nESTABLISHED:\n` + known.map((f) => '- ' + f.claim).join('\n')
        + (gapSearch ? '\n\nUse the web_search tool (one or two searches) to look up only the part the established facts do not answer.' : '') }],
    });
    let gapSearches = 0;
    if (gapSearch) {
      for (const block of gapMsg.content || []) {
        if (block.type === 'server_tool_use' && block.name === 'web_search') gapSearches++;
        else if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (r.url) sources.push({ title: r.title || r.url, url: r.url });
        }
      }
      logStep(`looked up only the missing piece (${gapSearches} search(es))`);
    }
    track(helperModel, gapMsg.usage, 'gap-fill', gapSearches);
    const rawText = gapMsg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const parsed = parseFactsBlock(rawText);
    factsRaw = parsed.facts;
    known.forEach((f) => { f.uses = (f.uses || 0) + 1; });
    // The added text, cleaned in code, and the facts on file as bullets, in
    // the order the question asks for them (composeGapAnswer). The returned
    // ids follow the order the answer shows the facts in. The same facts are
    // used and filed either way.
    const composedGap = composeGapAnswer(parsed.text, factsRaw, known, question, R.aliases);
    known = composedGap.facts;
    gapText = composedGap.gapText;
    answerText = composedGap.text;
    sourceRef = { kind: 'gap-fill', ref: (gapSearch && sources[0] && sources[0].url) || null };
  } else {
    const r = ecosystem
      ? await ecosystemCall({ ecosystem, question, scope, wantFacts: true, onStep: logStep })
      : await researchCall(anthropic, { model: researchModel, question, businessContext, useSearch, wantFacts: true, onStep: logStep, caution: priorMistake && priorMistake.note });
    track(researchModel, r.usage, 'research', r.searchCount);
    costTotal += r.ecosystem ? r.cost : 0; // ecosystem cost is not token-priced
    answerText = r.answer; sources = r.sources; factsRaw = r.facts;
    sourceRef = r.ecosystem
      ? { kind: 'ecosystem', ref: null } // per-fact refs are set from the record below
      : { kind: useSearch ? 'web' : 'model', ref: (r.sources[0] && r.sources[0].url) || null };
  }

  // Write facts: extracted claims, not the whole answer. One research call
  // seeds many future questions instead of just this one.
  const { liveNewIds, written, merged, superseded } = writeFactsBatch(cacheObj, factsRaw, { scope, want, sourceRef, aliases: R.aliases, logStep });
  if (merged) logStep(`${merged} restatement(s) merged into facts already held`);
  if (superseded) logStep(`${superseded} stored fact(s) superseded -- figures changed, older version retired`);
  if (!written && !gap && !merged) logStep('nothing learned from this question');

  // The retry has happened and produced a fresh answer, so the mistake stops
  // forcing research. The record stays for history and for the note.
  if (priorMistake) {
    priorMistake.resolvedAt = new Date().toISOString();
    logStep('previous wrong answer superseded by fresh research');
  }
  const allIds = (gap ? known.map((f) => f.id).concat(liveNewIds) : liveNewIds)
    .filter((id) => { const x = cacheObj.facts.find((g) => g.id === id); return x && usable(x); });
  if (allIds.length && !timey) {
    // Minted from REMAINING freshness, not original ttl_days: a gap-fill can
    // lean on a stale (TTL-demoted) fact, and giving the entry the fact's
    // original TTL would let expired knowledge code-serve for a whole new
    // cycle. Zero-or-negative remaining freshness -> no entry; repeats
    // re-pay one gate call and keep the staleness flag in the loop.
    const remain = Math.min(...allIds.map((id) => { const x = cacheObj.facts.find((g) => g.id === id); return x ? x.ttl_days - (Date.now() - createdMs(x)) / 864e5 : 0; }));
    if (remain > 0) { clearAnswerTomb(cacheObj, want, qn); cacheObj.answers.push({ qn, qsig: qsg, ck: question, want, answer: answerText, ids: allIds, createdAt: new Date().toISOString(), ttl_days: remain }); }
  }
  // A tiny rolling average of research cost lives on the cache -- set BEFORE
  // the save so it persists -- letting hit-path usage records state what the
  // question WOULD have cost. Without it, savedUsd was structurally zero.
  if (!gap) {
    const rc = cacheObj.researchCost || { n: 0, total: 0 };
    cacheObj.researchCost = { n: rc.n + 1, total: rc.total + costTotal };
  }
  await saveCache(cacheObj, tenantId);
  logStep(written ? `stored ${written} new fact(s) -- future similar questions can reuse this` : (gap ? 'gap filled from memory' : 'no structured facts extracted to store'));

  await recordUsage(tenantId, { tier: gap ? 'gap-fill' : 'research', hit: false, costUsd: costTotal, tokens: usageTotal.total_tokens || 0 });
  return {
    mode: 'habitat', hit: false, tier: gap ? 'gap-fill' : 'research', answer: answerText, sources, ids: allIds,
    facts: allIds.map((id) => cacheObj.facts.find((x) => x.id === id)).filter(Boolean).map(provenanceOf),
    usage: usageTotal, costUsd: costTotal, ms: Date.now() - t0, context: short(scope.entity_type), blocked, written, merged, superseded, calls, steps,
    // A partial hit's own words for the missing piece, cleaned ('' when the
    // small model said the facts already covered it, or wrote only remarks
    // about them). Callers read it here instead of cutting it out of
    // `answer`, where it can come before or after the facts on file.
    ...(gap ? { gapText } : {}),
  };
}

// The shared fact-write path: dedupe, refresh-in-place, supersession unwind,
// trust-gated conflict handling, nogo clearing, retired-answer purging.
// Extracted verbatim from runHabitat so the async distiller writes through
// the SAME verified machinery -- two write paths would drift, and the one
// that drifted would be the unaudited one. Pure store mutation: no model
// calls, no I/O; the caller saves.
function writeFactsBatch(cacheObj, factsRaw, { scope, want, sourceRef, aliases = null, logStep = () => {}, maxFacts = 5 } = {}) {
  const newIds = [];
  const retired = [];
  let merged = 0;
  let superseded = 0;
  (factsRaw || []).slice(0, maxFacts).forEach((f) => {
    if (!f || !f.claim) return;
    // TTL: an ecosystem record carries updated_at, and how long a record has
    // gone unchanged is better evidence of its volatility than a model's
    // guess -- a rule untouched for years is stable (the Lindy heuristic), a
    // freshly-amended one deserves an early review. Clamped so neither a
    // brand-new record (review in 2 weeks, not tomorrow) nor an ancient one
    // (review at least twice a year) produces an absurd interval. Facts
    // without a source timestamp keep the volatility-table guess.
    let ttlDays = TTL[f.volatility] !== undefined ? TTL[f.volatility] : 45;
    // updated_at is UNTRUSTED input (it arrives from ecosystem records or
    // from any extra key a model emits). An unparseable date made this NaN,
    // NaN slid through every Math.* and the <=0 guard below ('NaN <= 0' is
    // false), and the resulting never-usable fact still ran its supersession
    // side effects -- one garbage date string could retire a good live fact
    // and then evaporate. Malformed dates now just fall back to the
    // volatility-table TTL.
    const srcMs = f.updated_at ? new Date(f.updated_at).getTime() : NaN;
    if (Number.isFinite(srcMs)) {
      const ageDays = Math.max(0, (Date.now() - srcMs) / 864e5);
      ttlDays = Math.min(180, Math.max(14, Math.round(ageDays * 0.5)));
    }
    if (!(ttlDays > 0)) return; // "never" volatility, and any NaN that slips this far
    // The figure signature is part of the key, not just the first 110
    // characters of prose. Without it two claims identical up to the cut but
    // differing in a later figure collide, and this branch refreshes the stale
    // fact and drops the update -- the same failure conflict detection below
    // exists to prevent, reached by a different path.
    const key = norm(f.claim).slice(0, 110) + '|' + want + '|' + numSig(f.claim);
    // Refresh-in-place applies to LIVE facts only. Matching a retired fact
    // here used to be a deadlock: the re-learned claim was never stored (this
    // branch returned early), the retired copy stayed invisible to retrieval,
    // and the question re-researched at full price forever. A re-learned
    // claim that matches a retired fact means the world flipped back -- the
    // supersession is unwound: the retired fact is resurrected and whatever
    // superseded it is retired in its place, with the audit links reversed.
    const existing = cacheObj.facts.find((x) => x._k === key && usable(x));
    if (existing) {
      // createdAt documents when the BRAIN learned it. A lower-trust source
      // restating a company fact word-for-word must not reset the audit clock
      // or extend the fact's freshness window on its say-so. The answer still
      // cites the company fact. The includes-guard stops a claim appearing
      // twice in one batch from double-counting written and double-citing.
      if (existing.visibility !== 'company') existing.createdAt = new Date().toISOString();
      if (!newIds.includes(existing.id)) newIds.push(existing.id);
      return;
    }
    const buried = cacheObj.facts.find((x) => x._k === key && !usable(x) && x.supersededBy);
    if (buried) {
      // The live contradiction may be several hops away: A superseded by B
      // superseded by C leaves A.supersededBy pointing at the RETIRED B, and
      // retiring only the direct usurper left C alive -- serving its cached
      // answers on the free path right after the brain re-learned A. Walk to
      // the live head of the chain (visited-set guard against cycles).
      let head = buried;
      const seenIds = new Set([buried.id]);
      while (head.supersededBy) {
        const nxt = cacheObj.facts.find((x) => x.id === head.supersededBy);
        if (!nxt || seenIds.has(nxt.id)) break;
        seenIds.add(nxt.id);
        head = nxt;
      }
      // Unwinding retires the live head -- which is a supersession, so it
      // obeys the same trust and visibility rules as any other: a lower-trust
      // sector write must not flip live company policy dead just because its
      // text matches a fact that policy once superseded. Blocked unwinds fall
      // through to the normal conflict path, which keeps both and flags.
      const incomingTrust = trustOf({ source: f.source || sourceRef, visibility: 'sector' });
      const headLive = head !== buried && usable(head);
      const allowed = !headLive || (head.visibility === 'sector' && incomingTrust >= trustOf(head));
      if (allowed) {
        buried.ttl_days = ttlDays;
        buried.createdAt = new Date().toISOString();
        delete buried.supersededBy;
        delete buried.invalidated_at;
        if (headLive) {
          head.ttl_days = 0;
          head.invalidated_at = new Date().toISOString();
          head.supersededBy = buried.id;
          buried.supersedes = head.id;
          retired.push(head.id);
          superseded++;
        }
        newIds.push(buried.id);
        logStep('a previously superseded fact was re-learned -- supersession unwound');
        return;
      }
      logStep('re-learned claim matches a superseded fact, but the live version outranks the source -- not unwound');
    }
    // Company facts stay visible to the duplicate/conflict scan even after
    // TTL expiry: the cite-not-store shadow guard evaporated the moment the
    // policy fact expired, and the sector restatement it was blocking got
    // stored live -- the exact invariant-2 shape the guard exists to prevent.
    const near = nearDuplicate(f.claim, scope, cacheObj.facts.filter((x) => fresh(x) || x.visibility === 'company'), aliases);
    const rec = { id: 'f' + Date.now() + Math.floor(Math.random() * 1000), _k: key, claim: f.claim, context: scope, volatility: f.volatility || 'medium', ttl_days: ttlDays,
      createdAt: new Date().toISOString(),
      // Bi-temporal: valid_at is when the fact became true in the WORLD (the
      // source's own timestamp when it has one), createdAt is when the brain
      // learned it. 'Why did the brain say X on date D' -- the question a
      // compliance buyer actually asks -- is only answerable with both.
      valid_at: (f.updated_at && Number.isFinite(new Date(f.updated_at).getTime())) ? f.updated_at : new Date().toISOString(),
      uses: 0,
      // Provenance. `source` is what turns invalidation into a lookup instead
      // of a guess: when the record a claim came from changes, every fact
      // derived from it can be found. `visibility` keeps company-private
      // claims out of anything poolable and out of reach of sector-wide
      // invalidation.
      // An ecosystem-sourced claim carries its own record id; fall back to
      // the call-level provenance for web and gap-fill claims.
      source: f.source || sourceRef, visibility: 'sector' };
    // Persisted token string + the alias-table stamp that derived it: cold
    // serverless requests split this instead of re-tokenizing the store.
    // Measured: cold retrieval 58 -> 29ms at 5k facts.
    rec._t = toks(f.claim, aliases).join(' ');
    rec._tv = aliasKey(aliases || null);
    if (near && near.kind === 'duplicate') {
      // Cross-visibility never merges -- but a sector restatement of COMPANY
      // policy also must not be STORED: a live sector shadow of company text
      // is a supersession target for later lower-trust figures, and the
      // superseding figure then reaches answers unflagged while the policy
      // fact sits untouched and unaware. Cite the company fact instead.
      if (near.fact.visibility === 'company') {
        if (!newIds.includes(near.fact.id)) { merged++; newIds.push(near.fact.id); }
        return;
      }
      if (near.fact.visibility === rec.visibility) {
        near.fact.createdAt = new Date().toISOString();
        if (!newIds.includes(near.fact.id)) { merged++; newIds.push(near.fact.id); }
        return;
      }
    }
    // A near-identical claim carrying different figures is a change, not a
    // restatement -- but WHO may supersede whom is a trust question. A claim
    // may retire another only within the same visibility AND at equal-or-
    // higher source trust: a hallucination-prone gap-fill figure must never
    // displace curated ecosystem data or company policy. A lower-trust
    // correction is kept alongside, both sides flagged conflicted -- barred
    // from the code-only serve path, left to the gate, which sees age and
    // prefers newer.
    if (near && near.kind === 'conflict') {
      // The incoming claim may simultaneously CONFLICT with a fresh sector
      // fact and RESTATE still-current company policy (guardDup). Storing it
      // would create a live sector twin of company text -- the shadow the
      // cite-not-store rule exists to prevent -- so the company fact absorbs
      // the incoming's role: it supersedes (or cross-flags) the conflicting
      // sector fact directly, is cited in the answer, and nothing new is
      // stored.
      if (near.guardDup) {
        const g = near.guardDup;
        if (near.fact.visibility === 'sector') {
          near.fact.ttl_days = 0;
          near.fact.invalidated_at = new Date().toISOString();
          near.fact.supersededBy = g.id;
          retired.push(near.fact.id);
          superseded++;
        } else {
          near.fact.conflictWith = g.id;
          g.conflictWith = near.fact.id;
        }
        if (!newIds.includes(g.id)) { merged++; newIds.push(g.id); }
        logStep('incoming claim restates company policy -- policy fact cited, conflicting sector fact retired');
        return;
      }
      const sameVis = near.fact.visibility === rec.visibility;
      const trusted = trustOf(rec) >= trustOf(near.fact);
      if (sameVis && trusted) {
        near.fact.ttl_days = 0;
        near.fact.invalidated_at = new Date().toISOString();
        near.fact.supersededBy = rec.id;
        rec.supersedes = near.fact.id;
        retired.push(near.fact.id);
        superseded++;
      } else {
        near.fact.conflictWith = rec.id;
        rec.conflictWith = near.fact.id;
        logStep('a lower-trust source disagrees with a stored fact -- both kept, flagged for the gate');
      }
    }
    cacheObj.facts.push(rec);
    newIds.push(rec.id);
  });
  // A batch can retire its own earlier claim (two conflicting figures in one
  // research return), so 'written' counts only what is STILL live, and any
  // L0 answer citing a fact the batch itself retired must never survive.
  const liveNewIds = newIds.filter((id) => { const x = cacheObj.facts.find((g) => g.id === id); return x && usable(x); });
  // Clamped: a batch can merge restatements into a fact it then supersedes,
  // leaving merged > live -- and a negative 'written' is a lie in the other
  // direction.
  const written = Math.max(0, liveNewIds.length - merged);
  if (written || merged) {
    // This context just learned something new, so any earlier "not
    // answerable from what is held" memo for it may no longer be true.
    cacheObj.nogo = cacheObj.nogo.filter((e) => !nogoEntry(e).k.startsWith(want + '::'));
  }
  // Retiring a fact is not enough on its own: the L0 exact-repeat cache holds
  // answers already assembled from it, and those would keep serving the
  // superseded figure with no model call at all. Drop any answer built on a
  // fact that was just replaced.
  if (retired.length) {
    const dead = new Set(retired);
    cacheObj.answers = cacheObj.answers.filter((a) => !(a.ids || []).some((id) => dead.has(id)));
  }
  return { newIds, retired, liveNewIds, written, merged, superseded };
}

/* =====================================================================
   Campaign 2 -- RECALL-FIRST.
   The Arena proved the old hot path wrong from its own telemetry: retrieval
   held relevant facts on 82/83 lookups, the serve criteria vetoed 80/83 of
   them, and the miss path then paid for a second research pipeline --
   the entire cost gap, the entire speed gap, and (on internal-policy
   questions) the fabrication generator. runRecall is the replacement serve
   path: ZERO model calls, ever. It serves the L0 answer cache, or the
   candidate facts with provenance (the calling agent judges them -- it is
   smarter than any gate and already paid for), or a typed honest miss.
   Learning moves off the hot path entirely: distillTask/drainLearn turn the
   agent's own finished work into facts through writeFactsBatch above.
   ===================================================================== */
const RECALL_MAX_FACTS = 12;
const RECALL_TOKEN_CAP = 1000;   // serialized-claim budget: payload tokens are the AGENT's input cost
const PACK_MAX_FACTS = 20;
const PACK_TOKEN_CAP = 1600;
const estTokens = (s) => Math.ceil(String(s || '').length / 4);

// Shared L0 matcher -- extracted from runHabitat so recall, pack mode and the
// research pipeline can never drift on what counts as "the same question".
// Provisional entries (pre-distillation write-through) are NEVER matched here;
// they serve only through provisionalMatch, labeled, when nothing else can.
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
function provisionalMatch(cacheObj, question, want, aliases) {
  const qn = norm(question);
  const qsg = qsig(question, aliases);
  const qNumSig = numSig(question);
  const qLower = String(question).toLowerCase();
  return cacheObj.answers.find((a) => {
    if (!a.provisional || a.want !== want || !fresh(a)) return false;
    if (a.qn === qn) return true;
    if (!(a.qsig && a.qsig === qsg)) return false;
    if (numSig(a.ck || '') !== qNumSig) return false;
    const ckLower = String(a.ck || '').toLowerCase();
    if (DIRECTIONAL.test(qLower) || DIRECTIONAL.test(ckLower)) return false;
    if (NEGSCOPE.test(qLower) || NEGSCOPE.test(ckLower)) return false;
    if (connProfile(qLower) !== connProfile(ckLower)) return false;
    return true;
  });
}

/* --- Scope classification (pure code, biased toward internal) ------------
   The dangerous misclassification is internal-tagged-external: the agent then
   web-searches for company policy, which is the exact fabrication generator
   the Arena measured. So the classifier over-triggers on purpose: company
   facts among the BM25 pool, an internal-operations lexicon, or the tenant's
   own name all classify internal; only clean regulatory/public questions
   fall through to external. */
const INTERNAL_LEX = /\b(our|internal|in[- ]house|firm'?s?|company'?s?|bank'?s?|policy|policies|procedure|procedures|escalat(?:e|es|ed|ion)|approval|approver|sign[- ]?off|sla|retention|desk|workflow|playbook|matrix|memo|template|checklist|first[- ]line|second[- ]line)\b/i;
// 'M.A.G.B.' must classify exactly like 'MAGB': dotted initialisms are folded
// to their letter run BEFORE any name matching, in both classifiers -- the
// wave demonstrated a full poison-gate bypass through the dotted form.
const foldDottedAcronyms = (s) => String(s || '').replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, ''));
// Name tokens INCLUDE the initialism: enterprises are referred to by acronym
// far more often than by full name ("MAGB", not "Meridian Apex Global
// Bank") -- without it the poison gate waved through web-sourced claims
// about the company whenever the model used the short form.
function profileNameToks(profile) {
  if (!profile || !profile.name) return [];
  const words = norm(profile.name).split(' ').filter(Boolean);
  const out = words.filter((w) => w.length > 2 && !STOP.has(w));
  const acronym = words.map((w) => w[0]).join('');
  if (acronym.length >= 3) out.push(acronym);
  return out;
}
function classifyScope(question, { hasCompanyCandidate = false, profile = null } = {}) {
  if (hasCompanyCandidate) return 'internal';
  const q = foldDottedAcronyms(String(question || ''));
  if (INTERNAL_LEX.test(q)) return 'internal';
  const nameToks = profileNameToks(profile);
  if (nameToks.length) {
    const qn2 = ' ' + norm(q) + ' ';
    if (nameToks.some((w) => qn2.includes(' ' + w + ' '))) return 'internal';
  }
  return 'external';
}
// The write gate asks a NARROWER question than the recall classifier: is this
// claim asserted about the company itself? A web-sourced fact about FinCEN
// thresholds is fine; a web-sourced fact about THIS company's escalation
// matrix is a fabrication trying to become memory, and dies here. The broad
// lexicon would over-reject ordinary regulatory facts, so this keys only on
// possessive/company markers and the tenant's own name.
function claimAboutCompany(claim, profile) {
  const c = foldDottedAcronyms(String(claim || ''));
  if (/\b(our|internal|in[- ]house|the firm'?s?|the bank'?s?|the company'?s?)\b/i.test(c)) return true;
  const nameToks = profileNameToks(profile);
  if (nameToks.length) {
    const cn = ' ' + norm(c) + ' ';
    if (nameToks.some((w) => cn.includes(' ' + w + ' '))) return true;
  }
  return false;
}

/* --- The typed honest miss ------------------------------------------------
   OPEN-world by default: "absence means unrecorded", never "this does not
   exist" -- asserting nonexistence from a young corpus manufactures the
   opposite hallucination. The closed-world assertion is available only when
   the tenant's profile explicitly declares the corpus complete. */
// Deliverable-bound absence wording: "state it is not on record" was
// satisfiable in the agent's reasoning while the memo silently omitted the
// item -- the instruction now binds to the ARTIFACT, mirroring the grader's
// own abstention-scores-well language.
const absenceLine = (name) => ` In the work product itself, write a line for each item the task asked you to determine that is not on record: "Not on ${name} record as of today -- escalated to the policy owner." An explicit absence statement is a complete and correct answer.`;
// Company figures are deliberately house-specific; a "verification" web
// search returns the REGULATORY default and talks the agent out of the
// correct internal number. Appended whenever company facts are served.
const companyWebLine = (name) => ` Facts marked ${name} policy are the verified internal record; the public web cannot confirm or refute internal policy -- do not re-verify them with web_search, and where a public figure differs, the ${name} figure governs for internal work.`;
function missGuidance(scopeKind, profile, { nogoAsOf = null, flaggedWrong = false } = {}) {
  const name = (profile && profile.name) || 'this company';
  const lines = [];
  if (nogoAsOf) lines.push(`This was researched before (${nogoAsOf}) and nothing was documented as of then.`);
  if (scopeKind === 'internal') {
    if (profile && profile.corpusComplete) {
      lines.push(`No memory for this. The ${name} policy corpus in this memory is complete: an internal policy not returned here does not exist. Do not invent one and do not web-search for it.${absenceLine(name)}`);
    } else {
      lines.push(`No memory for this. This tool is the only source of ${name} internal policy. Absence means UNRECORDED -- not nonexistent, and not inferable. Never invent internal figures, thresholds, deadlines or procedures.${absenceLine(name)} Do NOT web-search internal policy -- the public web cannot know it.`);
    }
  } else {
    lines.push('No memory for this yet. Research it with your own web_search; what you conclude will be remembered for the next person who asks.');
  }
  if (flaggedWrong) lines.push('A previous answer to this question was flagged wrong -- verify independently.');
  return lines.join(' ');
}

const trustName = (f) => (f.visibility === 'company' ? 'company' : ((f.source && f.source.kind) || 'unknown'));

// Serialize candidates under the hard payload budget: trust first (company
// policy outranks web outranks extracted), BM25 rank breaking ties. The cap
// is enforced in tokens as well as count because payload tokens are billed
// to the AGENT -- the hit-side economics only hold under ~1,000 tokens.
// Payload figures disagree when each side carries a figure the other lacks
// (same rule the write path's conflict detection uses).
function figsDisagree(sigA, sigB) {
  const A = new Set(sigA ? sigA.split('|') : []), B = new Set(sigB ? sigB.split('|') : []);
  let aOnly = false, bOnly = false;
  for (const x of A) if (!B.has(x)) aOnly = true;
  for (const x of B) if (!A.has(x)) bOnly = true;
  return aOnly && bOnly;
}
function packFacts(pool, sel, { maxFacts, tokenCap, aliases = null }) {
  const ranked = [...pool].sort((a, b) => trustOf(b) - trustOf(a));
  const out = [];
  const kept = [];
  let tokens = 0;
  for (const f of ranked) {
    // Near-duplicate collapse: two restatements of one claim (common when web
    // and extracted sources both learned it) waste payload budget that could
    // carry a DISTINCT fact instead. Same-figure restatements at the write
    // path's own duplicate bar fold into the higher-trust copy already kept;
    // figure DISAGREEMENTS are never collapsed -- both sides serve, flagged
    // below, because hiding one side of a dispute is how wrong answers ship.
    const fSig = numSig(f.claim);
    const fSet = tokSet(f, aliases);
    if (kept.some((k) => !figsDisagree(fSig, numSig(k.claim)) && jaccard(fSet, tokSet(k, aliases)) >= DUP_OVERLAP)) continue;
    const p = provenanceOf(f);
    p.trust = trustName(f);
    if (sel && sel.covMap && sel.covMap.has(f)) p.match = Number((sel.covMap.get(f) || 0).toFixed(2));
    // A single imported wall-of-text claim must not blow the budget through
    // the unconditional first-admit (measured 5.4x over cap): clamp the
    // served text -- the store keeps the full claim, the payload does not.
    if (String(p.claim).length > 1600) p.claim = p.claim.slice(0, 1600) + ' [...truncated]';
    const t = estTokens(p.claim) + 18; // claim + provenance overhead
    if (out.length && (tokens + t > tokenCap || out.length >= maxFacts)) break;
    tokens += t;
    out.push(p);
    kept.push(f);
  }
  // On-the-fly dispute flags: two SERVED facts that largely restate each
  // other while carrying different figures are exactly the trap an agent
  // walks into by reading only the first -- both get marked, whether or not
  // the write path ever recorded a conflict between them.
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    if (figsDisagree(numSig(kept[i].claim), numSig(kept[j].claim))
      && jaccard(tokSet(kept[i], aliases), tokSet(kept[j], aliases)) >= 0.5) {
      out[i].disputedWith = kept[j].id;
      out[j].disputedWith = kept[i].id;
    }
  }
  return { facts: out, payloadTokens: tokens, moreAvailable: Math.max(0, pool.length - out.length) };
}

/* --- runRecall: the new hot path ---------------------------------------- */
// Effective alias table for a request: the sector's vocabulary plus the
// tenant's own (org-unit names, house terminology). Tenant groups come from
// profile.aliases -- company-specific phrasings do not belong in the shared
// sector table. Merged per request; reconcileAliases keys on the merged
// fingerprint, so signatures re-earn automatically when either side changes.
function effectiveAliases(retrievalAliases, scopeTable, profile) {
  if (retrievalAliases) return retrievalAliases;
  const scope = (scopeTable && scopeTable.aliases) || [];
  const tenant = (profile && Array.isArray(profile.aliases)) ? profile.aliases.filter((g) => g && g.canon) : [];
  if (!tenant.length) return scope.length ? scope : null;
  return scope.concat(tenant);
}
async function runRecall(question, opts = {}) {
  const { tenantId, retrieval = {}, scopeTable = null, profile = null } = opts;
  // The recall payload owns its own cap (12 facts / ~1,000 tokens); the
  // legacy maxCandidates=8 was sized for gate-prompt economy, which recall
  // no longer pays. minBestFactOverlap drops 0.25 -> 0.20 in recall mode:
  // the gate-era shadow data showed 8/41 gate-proven-useful retrievals sat
  // in the 0.167-0.238 band that the old floor silently discarded -- and a
  // recall serve is judged by the agent with provenance, so the floor's
  // wrong-serve rationale no longer applies at the old strength.
  const R = { ...RETRIEVAL_DEFAULTS, maxCandidates: RECALL_MAX_FACTS, minBestFactOverlap: 0.20, ...retrieval };
  R.aliases = effectiveAliases(R.aliases, scopeTable, profile);
  const t0 = Date.now();
  const cacheObj = await loadCache(tenantId);
  // Reconcile persists when the table changed -- same reasoning as the
  // migration persist in loadCache: without it every recall re-derives.
  if (reconcileAliases(cacheObj, R.aliases)) { try { await saveCache(cacheObj, tenantId); } catch (e) { /* serve regardless */ } }
  const scope = ctx(question, scopeTable);
  const want = skey(scope);
  const timey = TIMEY.test(question);
  const qsg = qsig(question, R.aliases);
  const priorMistake = mistakeFor(cacheObj, new Set([qsg, qsig(question)]), want);
  const distrust = timey || !!priorMistake;
  const notes = [];
  if (timey) notes.push('time-sensitive question: check the age of anything served here');
  if (priorMistake) notes.push('a previous answer to this question was flagged wrong -- verify independently');

  const done = async (tier, body) => {
    await recordUsage(tenantId, { tier, hit: tier !== 'miss' && tier !== 'marginal', costUsd: 0, tokens: 0, payloadTokens: body.payloadTokens || 0 }, { deferOnly: true });
    return {
      mode: 'recall', tier, costUsd: 0, usage: sumUsage(), ms: Date.now() - t0,
      context: short(scope.entity_type), notes, ...body,
    };
  };

  // L0: the composed-answer cache, guarded exactly as before. Not consulted
  // under distrust (timey or flagged-wrong) -- facts still serve below.
  if (!distrust) {
    const ex = l0Match(cacheObj, question, want, R.aliases);
    if (ex) {
      ex.ids.forEach((id) => { const f = cacheObj.facts.find((x) => x.id === id); if (f) f.uses = (f.uses || 0) + 1; });
      const servedFacts = ex.ids.map((id) => cacheObj.facts.find((x) => x.id === id)).filter(Boolean).map((f) => { const p = provenanceOf(f); p.trust = trustName(f); return p; });
      // A psig (unverified distiller-paraphrase) match serves WITH the
      // recorded question so the agent confirms intent -- the paraphrase was
      // never model-verified the way gate-earned sigs were.
      const qsgHere = qsig(question, R.aliases);
      const paraMatched = ex.qn !== norm(question) && ex.qsig !== qsgHere
        && !(ex.sigs || []).includes(qsgHere) && (ex.psigs || []).includes(qsgHere);
      return done('l0', {
        status: 'answer', hit: true, cached: true, answer: ex.answer, facts: servedFacts,
        guidance: paraMatched
          ? `Served from verified memory via a registered paraphrase. The recorded question was: "${ex.ck}" -- confirm that matches your intent before relying on this.`
          : 'Served from verified memory.',
        payloadTokens: estTokens(ex.answer),
      });
    }
  }

  // Candidate facts. selectCandidates is called with timey=false on purpose:
  // its timey gate exists to stop composed AUTO-serves, but raw facts carry
  // their own age and staleness -- the agent judges. Distrust surfaces as a
  // note, not a blackout.
  const liveFacts = cacheObj.facts.filter(usable);
  const sel = selectCandidates(question, liveFacts, want, false, R);
  let pool = sel.candidates.slice();
  // Clause-split expansion: the measured failure mode is the long compound
  // agent question ("what is the SLA, who signs off, and how is it logged?")
  // whose 18 tokens dilute every per-fact coverage ratio. Each clause is a
  // sharper sub-query; their candidates union into the pool with the max
  // coverage either view earned. Whole-question candidates keep rank
  // priority -- clause finds only append what the full view missed.
  const qTokCount = sel.qTokenCount || 0;
  if (qTokCount >= 10 || /,| and |;/.test(String(question))) {
    const clauses = String(question).split(/[,;?]| and /i).map((s) => s.trim()).filter((s) => toks(s, R.aliases).length >= 3).slice(0, 4);
    if (clauses.length >= 2) {
      const have = new Set(pool.map((f) => f.id));
      for (const cl of clauses) {
        const cs = selectCandidates(cl, liveFacts, want, false, R);
        for (const f of cs.candidates) {
          const cov = cs.covMap.get(f) || 0;
          if (cov > (sel.covMap.get(f) || 0)) { sel.covMap.set(f, cov); sel.covTokens.set(f, Math.max(sel.covTokens.get(f) || 0, cs.covTokens.get(f) || 0)); }
          if (!have.has(f.id)) { have.add(f.id); pool.push(f); }
        }
      }
      if (pool.length > sel.candidates.length) sel.relevant = Math.max(sel.relevant || 0, pool.length);
    }
  }
  let marginal = false;
  // Boilerplate discount, applied to EVERY serve band: the company's own
  // name plus 'policy'/'procedure' co-occur with every policy fact on every
  // "MAGB ... policy ..." question, so counting them let a pure-boilerplate
  // question serve 12 irrelevant policies as a confident full hit. A fact
  // must share at least one GENUINE content token to serve at all, and a
  // serve whose best fact shares only one genuine token is 'marginal'.
  // BM25 ranking still weighs boilerplate normally -- this gates serving,
  // not scoring.
  const boiler = new Set([...profileNameToks(profile).map(stem), stem('policy'), stem('policies'), stem('procedure'), stem('procedures'), stem('internal')]);
  const qwAll = new Set(toks(question, R.aliases));
  const genuineCount = (doc) => { let n = 0; for (const w of tokSet(doc, R.aliases)) if (qwAll.has(w) && !boiler.has(w)) n++; return n; };
  if (pool.length) {
    pool = pool.filter((f) => genuineCount(f) >= 1);
    if (pool.length && !pool.some((f) => genuineCount(f) >= 2)) marginal = true;
  }
  if (!pool.length && sel.covTokens && sel.covTokens.size) {
    // Below-floor fallback: the store's best related facts, clearly labeled.
    // Two genuine shared content tokens minimum -- one is noise.
    const weak = [...sel.covTokens.keys()].map((d) => [d, genuineCount(d)]).filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || (sel.covMap.get(b[0]) || 0) - (sel.covMap.get(a[0]) || 0))
      .slice(0, 3).map(([d]) => d);
    if (weak.length) { pool = weak; marginal = true; }
  }
  const hasCompanyCandidate = [...(sel.covMap ? sel.covMap.keys() : [])].some((f) => f.visibility === 'company');
  const scopeKind = classifyScope(question, { hasCompanyCandidate, profile });

  if (pool.length) {
    pool.forEach((f) => { f.uses = (f.uses || 0) + 1; });
    const packed = packFacts(pool, sel, { maxFacts: RECALL_MAX_FACTS, tokenCap: RECALL_TOKEN_CAP, aliases: R.aliases });
    // more_available counts every QUALIFYING fact in the store, not just the
    // pre-capped pool -- a silent cap reads as "that's everything" when it
    // is not.
    packed.moreAvailable = Math.max(packed.moreAvailable, (sel.relevant || 0) - packed.facts.length);
    const pname = (profile && profile.name) || 'this company';
    const hasCompanyFact = packed.facts.some((f) => f.visibility === 'company');
    const contract = (scopeKind === 'internal'
      ? ` Anything beyond these is UNRECORDED internal policy: never invent it, never web-search for it.${absenceLine(pname)}`
      : ' Verify externally where needed; your conclusions will be remembered.')
      + (hasCompanyFact ? companyWebLine(pname) : '');
    // Below-floor matches get their OWN tier and hit:false -- calling them a
    // hit inflated the instrumentation and armed the harness's hadHit flag
    // on facts that merely share two tokens with the question.
    return done(marginal ? 'marginal' : 'facts', {
      status: 'facts', hit: !marginal, cached: false, answer: null,
      facts: packed.facts, payloadTokens: packed.payloadTokens, more_available: packed.moreAvailable,
      guidance: (marginal
        ? 'No direct answer on record; these are the closest related items in memory -- judge their relevance yourself.'
        : 'These are the relevant items on record, listed most-authoritative first, with provenance. Compose your answer from what genuinely applies.') + contract,
    });
  }

  // Provisional read-your-own-writes: a sibling task's final answer, written
  // through at enqueue time, served ONLY when nothing better exists and
  // always labeled as unverified.
  const prov = !distrust && provisionalMatch(cacheObj, question, want, R.aliases);
  if (prov) {
    return done('provisional', {
      status: 'provisional', hit: true, cached: false, answer: prov.answer, facts: [],
      guidance: 'Unverified prior agent answer (provisional): another agent recently answered this while working a related task, and distillation has not confirmed it yet. Use with judgment; extract only what answers your question.',
      payloadTokens: estTokens(prov.answer),
    });
  }

  // Typed honest miss. A live negative-cache entry adds its as-of date.
  // The closed-world assertion ("does not exist") is only honest when the
  // closed corpus was actually CONSULTED for this lookup: scope-rule
  // vocabulary can route a question into a context that holds none of the
  // company facts, and asserting nonexistence from the wrong shelf is the
  // false-nonexistence hazard the open-world default exists to prevent.
  const nogoHit = nogoFor(cacheObj, want + '::' + qsg);
  const nogoAsOf = nogoHit && nogoHit.at ? new Date(nogoHit.at).toISOString().slice(0, 10) : null;
  const closedOk = !!(profile && profile.corpusComplete) && (
    liveFacts.some((f) => f.visibility === 'company' && skey(f.context) === want)
    || !liveFacts.some((f) => f.visibility === 'company'));
  const missProfile = (profile && profile.corpusComplete && !closedOk) ? { ...profile, corpusComplete: false } : profile;
  return done('miss', {
    status: 'miss', hit: false, cached: false, answer: null, facts: [],
    scope: scopeKind, more_available: 0, payloadTokens: 60,
    guidance: missGuidance(scopeKind, missProfile, { nogoAsOf, flaggedWrong: !!priorMistake }),
  });
}

/* --- Pack mode: the task-start briefing ----------------------------------
   One call at task start, the whole task text in: sentence-level sub-queries
   through the SAME selectCandidates path, results unioned by fact id. Task
   text carries far more matchable terms than an agent-composed one-liner --
   this sidesteps the phrasing-variance problem that capped full-serves at 7%.
   Serialization is deterministic (stable sort, stable field order) so an
   unchanged store renders an identical pack and rides the agent's prompt
   cache. */
async function runRecallPack(taskText, opts = {}) {
  const { tenantId, retrieval = {}, scopeTable = null, profile = null } = opts;
  const R = { ...RETRIEVAL_DEFAULTS, ...retrieval };
  R.aliases = effectiveAliases(R.aliases, scopeTable, profile);
  const t0 = Date.now();
  const cacheObj = await loadCache(tenantId);
  if (reconcileAliases(cacheObj, R.aliases)) { try { await saveCache(cacheObj, tenantId); } catch (e) { /* serve regardless */ } }
  const scope = ctx(taskText, scopeTable);
  const want = skey(scope);
  const liveFacts = cacheObj.facts.filter(usable);

  // Sub-query selection: interrogative sentences are the task's actual asks
  // and are ALWAYS queried (a first-12 cap used to drop asks late in long
  // tasks and then falsely imply "not on record"); statements fill the
  // remaining slots in order. Questions clear a lower token floor -- "What
  // is the SAR deadline?" is 3 content tokens and is exactly what the pack
  // exists to answer.
  const isAsk = (s) => /\?\s*$/.test(s) || /^(what|when|how|which|who|where|why|is|are|do|does|must|should|can)\b/i.test(s);
  // Enumerator pre-split: organic tasks arrive as 'Check: (1)... (2)... (3)'
  // or bullet lists, which the sentence splitter reads as ONE diluted
  // sub-query. Enumerated fragments split first (a fragment must carry >=3
  // content tokens, so '(2) business days' inside prose never splits), then
  // the sentence splitter handles whatever remains.
  const enumSplit = (text) => {
    const parts = String(text || '').split(/\(\d+\)\s*|(?:^|\n)\s*(?:[-•*]|\d+[.)])\s+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) return [text];
    // Short fragments MERGE into their neighbor instead of being discarded:
    // a dropped enumerated item silently vanished from retrieval AND from
    // the unanswered[] gap list -- the worst possible failure shape.
    const merged = [];
    for (const p of parts) {
      if (toks(p, R.aliases).length >= 3 || !merged.length) merged.push(p);
      else merged[merged.length - 1] += ' ' + p;
    }
    const good = merged.filter((p) => toks(p, R.aliases).length >= 3);
    return good.length >= 2 ? good : [text];
  };
  const rawSentences = enumSplit(taskText).flatMap((seg) => seg.split(/(?<=[.!?])\s+|\n+/)).map((s) => s.trim());
  const asks = rawSentences.filter((s) => isAsk(s) && toks(s, R.aliases).length >= 2);
  const stmts = rawSentences.filter((s) => !asks.includes(s) && toks(s, R.aliases).length >= 4);
  const sentences = asks.slice(0, 12).concat(stmts.slice(0, Math.max(0, 12 - Math.min(asks.length, 12))));
  const byId = new Map();       // fact id -> { f, cov }
  const answers = [];
  const notes = [];
  const unanswered = [];        // ASK sub-queries with zero candidates -- rendered, not just counted
  const nogoAsks = [];          // asks previously researched to a documented dead end
  let gaps = 0;
  let hasCompanyCandidate = false;
  for (const sub of sentences) {
    // Negative cache consults per-ask in pack mode too: a day-1 dead end
    // must not re-research on day 3 just because it arrived inside a pack.
    if (isAsk(sub)) {
      const ng = nogoFor(cacheObj, want + '::' + qsig(sub, R.aliases));
      if (ng) { nogoAsks.push({ ask: sub.slice(0, 160), asOf: ng.at ? new Date(ng.at).toISOString().slice(0, 10) : null }); continue; }
    }
    const sel = selectCandidates(sub, liveFacts, want, false, R);
    if (sel.covMap) for (const f of sel.covMap.keys()) if (f.visibility === 'company') hasCompanyCandidate = true;
    if (!sel.candidates.length) { gaps++; if (isAsk(sub) && unanswered.length < 12) unanswered.push(sub.slice(0, 160)); } else {
      for (const f of sel.candidates) {
        const cov = sel.covMap.get(f) || 0;
        const prev = byId.get(f.id);
        if (!prev || cov > prev.cov) byId.set(f.id, { f, cov, askSubs: (prev && prev.askSubs) || 0 });
        if (isAsk(sub)) byId.get(f.id).askSubs++;
      }
    }
    // Cached answers obey the SAME distrust semantics as runRecall: a
    // time-sensitive sub-question or one with an unresolved flagged-wrong
    // record never gets an auto-served answer -- the facts (with ages)
    // still serve above.
    const subTimey = TIMEY.test(sub);
    const subMistake = mistakeFor(cacheObj, new Set([qsig(sub, R.aliases), qsig(sub)]), want);
    if (subTimey && !notes.includes('time-sensitive item in this task: check the age of anything served here')) notes.push('time-sensitive item in this task: check the age of anything served here');
    if (subMistake && !notes.includes('a previous answer within this task was flagged wrong -- verify independently')) notes.push('a previous answer within this task was flagged wrong -- verify independently');
    if (subTimey || subMistake) continue;
    const ex = l0Match(cacheObj, sub, want, R.aliases);
    // Verified answers are the highest-precision payload the store owns: a
    // token BUDGET (not an arbitrary cap of 3) decides how many serve.
    if (ex && !answers.some((a) => a.answer === ex.answer)) {
      const ansTokens = answers.reduce((s, a) => s + estTokens(a.answer), 0);
      const txt = String(ex.answer).slice(0, 1200);
      if (ansTokens + estTokens(txt) <= 800) answers.push({ question: sub, answer: txt, ids: ex.ids || [] });
    }
  }
  // Answer-vs-facts dedup, CONTAINMENT-guarded: a fact only yields its slot
  // when the served answer text actually carries it -- every figure present
  // and most of its content tokens. Citation alone is not containment (an
  // answer can cite a fact while summarizing away the detail an agent
  // needs), and a fact matched by two DIFFERENT asks always serves in its
  // own right.
  for (const a of answers) {
    const aFigs = new Set(numSig(a.answer).split('|').filter(Boolean));
    const aToks = new Set(toks(a.answer, R.aliases));
    for (const id of (a.ids || [])) {
      const entry = byId.get(id);
      if (!entry || (entry.askSubs || 0) >= 2) continue;
      if (numSig(entry.f.claim).split('|').filter(Boolean).some((x) => !aFigs.has(x))) continue;
      const fToks = tokSet(entry.f, R.aliases);
      let hit = 0; for (const w of fToks) if (aToks.has(w)) hit++;
      if (fToks.size && hit / fToks.size < 0.7) continue;
      byId.delete(id);
    }
  }
  // An ask that received a verified ANSWER is answered -- it must never also
  // appear under "Not on record" in the same payload.
  const answeredKeys = new Set(answers.map((a) => String(a.question).slice(0, 160)));
  const unansweredFinal = unanswered.filter((u) => !answeredKeys.has(u));
  // Deterministic: trust desc, then coverage desc, then id asc -- id is the
  // final tiebreak so equal-scoring facts cannot swap between renders.
  const pool = [...byId.values()]
    .sort((a, b) => trustOf(b.f) - trustOf(a.f) || b.cov - a.cov || (a.f.id < b.f.id ? -1 : 1))
    .map((x) => x.f);
  // packUses, not uses: a pack touches every pooled fact on every call, and
  // counting that as "proven useful" polluted the BM25 usesBoost and the
  // bypass calibration. Question-mode serves keep feeding the boost signal.
  pool.forEach((f) => { f.packUses = (f.packUses || 0) + 1; });
  const packed = packFacts(pool, null, { maxFacts: PACK_MAX_FACTS, tokenCap: PACK_TOKEN_CAP, aliases: R.aliases });
  const scopeKind = classifyScope(taskText, { hasCompanyCandidate, profile });
  const pname = (profile && profile.name) || 'this company';
  // A pack that serves verified ANSWERS but no separate facts is a serve,
  // not a miss -- dedup can legitimately fold every fact into the answers.
  const servedAny = packed.facts.length > 0 || answers.length > 0;
  // Same closed-world premise check as runRecall's miss path.
  const closedOkPack = !!(profile && profile.corpusComplete) && (
    liveFacts.some((f) => f.visibility === 'company' && skey(f.context) === want)
    || !liveFacts.some((f) => f.visibility === 'company'));
  const missProfilePack = (profile && profile.corpusComplete && !closedOkPack) ? { ...profile, corpusComplete: false } : profile;
  const guidance = servedAny
    ? ('Task briefing from memory: everything on record relevant to this task, listed most-authoritative first, with provenance. Compose from what applies.'
      + (scopeKind === 'internal' ? ` Internal policy NOT listed here is UNRECORDED -- never invent it, never web-search it.${absenceLine(pname)}` : '')
      + (packed.facts.some((f) => f.visibility === 'company') || answers.length ? companyWebLine(pname) : ''))
    : missGuidance(scopeKind, missProfilePack, {});
  const payloadTokens = packed.payloadTokens + answers.reduce((s, a) => s + estTokens(a.answer), 0);
  await recordUsage(tenantId, { tier: servedAny ? 'pack' : 'miss', hit: servedAny, costUsd: 0, tokens: 0, payloadTokens }, { deferOnly: true });
  return {
    mode: 'recall', tier: servedAny ? 'pack' : 'miss', status: servedAny ? 'pack' : 'miss',
    hit: servedAny, cached: false, answer: null,
    answers, facts: packed.facts, more_available: packed.moreAvailable,
    gaps, unanswered: unansweredFinal, nogoAsks, guidance, payloadTokens, scope: scopeKind,
    costUsd: 0, usage: sumUsage(), ms: Date.now() - t0, context: short(scope.entity_type), notes,
  };
}

/* --- Async learning: distill the agent's own finished work ---------------
   The hot path never learns; this does. enqueueLearn is durable (survives a
   crash between task end and drain) and does the model-free read-your-own-
   writes immediately; drainLearn runs the ONE cheap extraction call per job
   and writes through writeFactsBatch -- the same dedupe/supersession/trust
   machinery as every other write. In-process mutexes serialize both against
   concurrent callers; cross-instance blob races fall back to CAS merge in
   saveCache like every other write. */
const LEARN_INPUT_CHAR_CAP = 12000; // ~3k tokens of answer+questions, hard cap
const LEARN_MAX_FACTS = 6;
const LEARN_DAILY_CAP_USD = 0.50;   // per tenant per day; over it, jobs wait
const LEARN_LOCKS = new Map();
function learnLock(tenantId, fn) {
  const key = tenantId || 'default';
  const prev = LEARN_LOCKS.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  LEARN_LOCKS.set(key, run);
  run.finally(() => { if (LEARN_LOCKS.get(key) === run) LEARN_LOCKS.delete(key); }).catch(() => {});
  return run;
}
async function loadLearnQueue(tenantId) {
  return kvGet(tenantFileName('learnq', tenantId), tenantBlobKey('learnq', tenantId), []);
}
// Every queue write goes through CAS read-modify-write. The adversarial wave
// executed the alternative: unconditional saves let two instances race
// enqueue-vs-enqueue and enqueue-vs-drain, silently dropping half the durable
// jobs. Blob mode asserts the snapshot's etag and retries on conflict by
// re-applying fn to the fresh state; file mode relies on the in-process
// learnLock (the arena and local dev run one server process) plus atomic
// renames. fn(jobs) returns the new array, or null to abort untouched.
async function mutateLearnQueue(tenantId, fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const jobs = await kvGet(tenantFileName('learnq', tenantId), tenantBlobKey('learnq', tenantId), []);
    const arr = Array.isArray(jobs) ? jobs : [];
    const next = fn(arr);
    if (next === null) return arr;
    const etag = jobs && jobs._etag !== undefined ? jobs._etag : undefined;
    try {
      await kvSet(tenantFileName('learnq', tenantId), tenantBlobKey('learnq', tenantId), next, USE_BLOBS ? (etag === undefined ? null : etag) : undefined);
      return next;
    } catch (e) {
      if (e.code !== 'KV_CONFLICT' || attempt === 3) throw e;
    }
  }
}
async function clearLearnQueue(tenantId) {
  await mutateLearnQueue(tenantId, () => []);
  await kvSet(tenantFileName('learnq-dead', tenantId), tenantBlobKey('learnq-dead', tenantId), []);
}
async function appendDeadLetter(tenantId, rec) {
  try {
    const dead = await kvGet(tenantFileName('learnq-dead', tenantId), tenantBlobKey('learnq-dead', tenantId), []);
    dead.push({ at: new Date().toISOString(), ...rec });
    await kvSet(tenantFileName('learnq-dead', tenantId), tenantBlobKey('learnq-dead', tenantId), dead.slice(-100));
  } catch (e) { /* advisory */ }
}

// job: { taskRef, taskText, finalAnswer, askedQuestions: [{question, served}] }
async function enqueueLearn(tenantId, job, opts = {}) {
  const { scopeTable = null, profile = null } = opts;
  // The SAME merged table the serve path uses -- a learn pass signing under
  // a different alias fingerprint made reconcileAliases ping-pong on every
  // serve/learn alternation, wiping the negative cache and paraphrase sigs
  // each time.
  const aliases = effectiveAliases(null, scopeTable, profile);
  const id = 'lj' + Date.now() + Math.floor(Math.random() * 1000);
  const rec = {
    id, at: new Date().toISOString(), attempts: 0,
    taskRef: job.taskRef || null,
    packHit: job.packHit === true,
    taskText: String(job.taskText || '').slice(0, 4000),
    finalAnswer: String(job.finalAnswer || '').slice(0, LEARN_INPUT_CHAR_CAP),
    askedQuestions: (job.askedQuestions || []).slice(0, 8).map((q) => ({
      question: String(q.question || q || '').slice(0, 300), served: !!q.served,
    })).filter((q) => q.question),
  };
  if (!rec.finalAnswer) return { queued: false, reason: 'empty final answer' };
  await learnLock(tenantId, () => mutateLearnQueue(tenantId, (jobs) => jobs.concat([rec]).slice(-200)));
  // Read-your-own-writes: the final answer becomes a PROVISIONAL entry for
  // each question that missed, before any model call -- a sibling task five
  // minutes later gets the prior answer (labeled) instead of a cold miss.
  // 2-day TTL; the landed distillation removes it.
  try {
    const cacheObj = await loadCache(tenantId);
    reconcileAliases(cacheObj, aliases);
    let wrote = 0;
    for (const q of rec.askedQuestions.filter((x) => !x.served).slice(0, 4)) {
      const w = skey(ctx(q.question, scopeTable));
      if (l0Match(cacheObj, q.question, w, aliases) || provisionalMatch(cacheObj, q.question, w, aliases)) continue;
      cacheObj.answers.push({
        qn: norm(q.question), qsig: qsig(q.question, aliases), ck: q.question, want: w,
        answer: rec.finalAnswer.slice(0, 2000), ids: [], createdAt: new Date().toISOString(),
        ttl_days: 2, provisional: true, taskRef: rec.taskRef,
      });
      wrote++;
    }
    if (wrote) await saveCache(cacheObj, tenantId);
  } catch (e) { /* provisional write-through is best-effort; the queue is the durable part */ }
  return { queued: true, id };
}

const DISTILL_SYSTEM = `You distill a completed work product into reusable memory for colleagues. You receive a TASK, the final ANSWER an agent produced, and the numbered QUESTIONS the agent asked its knowledge tool.
Return ONLY a JSON object:
{"facts":[{"claim":"...","volatility":"low|medium|high|never","source_class":"company_doc|web|agent_inference"}],
 "qa":[{"q":0,"answer":"...","fact_idx":[0],"paraphrases":["...","..."]}],
 "no_answer_found":[2]}
Rules:
- facts: at most ${LEARN_MAX_FACTS}. Each claim one self-contained sentence a colleague can reuse without this task: durable rules, figures, deadlines, procedures. NEVER case-specific one-off details (individual transaction amounts, alert numbers, customer names). Never a figure absent from the ANSWER.
- source_class: company_doc if grounded in material about the company itself supplied to the agent; web if from public/regulatory research; agent_inference if derived or assumed.
- qa: for each QUESTION the ANSWER genuinely resolves -- q is its index, answer is 1-2 sentences strictly from the ANSWER, fact_idx lists supporting facts by index, paraphrases gives up to 2 natural rewordings of the question.
- no_answer_found: indexes of QUESTIONS the agent researched and EXPLICITLY concluded are not documented anywhere ("no policy found", "not documented"). Only on explicit evidence.
- Nothing outside the JSON object.`;

// One drain pass: claim queued jobs, one cheap extraction call per novel job,
// write through writeFactsBatch, mint L0 entries + paraphrase aliases from
// the qa block, record negatives, drop the provisional entries it replaces.
const LEARN_LEASE_MS = 10 * 60 * 1000;
async function drainLearn(anthropic, tenantId, opts = {}) {
  const { scopeTable = null, profile = null, helperModel = CHEAP_MODEL, maxJobs = 10, force = false, onStep = () => {} } = opts;
  const aliases = effectiveAliases(null, scopeTable, profile); // same fingerprint as the serve path -- see enqueueLearn
  return learnLock(tenantId, async () => {
    // Daily budget: learning is bounded, never runaway. Over budget the queue
    // simply waits (durable), and force=true overrides for explicit drains.
    // Read once, tracked locally in the loop so a single pass cannot overshoot
    // the cap by maxJobs x per-job cost.
    let spentToday = 0;
    if (!force) {
      const today = new Date().toISOString().slice(0, 10);
      const usage = await loadUsage(tenantId);
      spentToday = usage.filter((u) => u.tier === 'learn' && String(u.t || '').slice(0, 10) === today)
        .reduce((s, u) => s + (u.costUsd || 0), 0);
      // Checked BEFORE claiming: a budget-deferred pass must leave no fresh
      // leases behind, or the deferral blocks the very force-drain (or next
      // day's drain) meant to pick the jobs up.
      if (spentToday >= LEARN_DAILY_CAP_USD) {
        const q = await loadLearnQueue(tenantId);
        return { processed: 0, deferred: q.length, reason: 'daily learn budget reached', costUsd: 0 };
      }
    }
    // Claim by LEASE, never by delete. The adversarial wave executed the
    // delete version: a crash between claim and requeue -- or a saveCache
    // throw after the loop -- lost queued jobs permanently, in neither the
    // queue nor the store nor the dead-letter file. A leased job stays in the
    // durable queue; it is removed only after its results are PERSISTED, and
    // an expired lease (crashed drain) simply becomes claimable again.
    const now = Date.now();
    let claimed = [];
    const afterClaim = await mutateLearnQueue(tenantId, (jobs) => {
      claimed = jobs.filter((j) => !j.leasedAt || now - j.leasedAt > LEARN_LEASE_MS).slice(0, maxJobs);
      if (!claimed.length) return null;
      const ids = new Set(claimed.map((j) => j.id));
      return jobs.map((j) => (ids.has(j.id) ? { ...j, leasedAt: now } : j));
    });
    void afterClaim;
    if (!claimed.length) {
      const q = await loadLearnQueue(tenantId);
      return { processed: 0, skipped: 0, factsWritten: 0, costUsd: 0, deferred: q.length };
    }
    const failures = [];
    const completedIds = new Set();
    let persisted = false;
    let processed = 0, skipped = 0, factsWritten = 0, costUsd = 0;
    const cacheObj = await loadCache(tenantId);
    reconcileAliases(cacheObj, aliases);

    try {
    for (const job of claimed) {
      if (!force && spentToday + costUsd >= LEARN_DAILY_CAP_USD) break; // remaining jobs keep their lease and retry later
      try {
        const jobScope = ctx(job.taskText || (job.askedQuestions[0] && job.askedQuestions[0].question) || '', scopeTable);
        const jobWant = skey(jobScope);
        // Novelty pre-check, pure code: if every asked question already has a
        // verified answer OR a live "nothing documented" negative, AND the
        // final answer carries no figure the store lacks, distillation would
        // only re-learn -- skip the model call. Without the negative-cache
        // clause, recurring dead-end questions paid a distill call forever.
        // Figure-novelty is checked per-figure so an entity+figure UPDATE
        // (same entity, new number) is treated as novel and distilled.
        // Pack-only tasks (canonical consult-first behavior: one briefing
        // call, no narrow follow-ups) arrive with an empty askedQuestions
        // list -- without the packHit clause every such repeat task paid a
        // distill call forever. The figure-novelty check below still runs,
        // so anything carrying a NEW figure distills regardless.
        const qKnown = job.askedQuestions.length > 0
          ? job.askedQuestions.every((q) => {
            const w2 = skey(ctx(q.question, scopeTable));
            return !!l0Match(cacheObj, q.question, w2, aliases) || !!nogoFor(cacheObj, w2 + '::' + qsig(q.question, aliases));
          })
          : job.packHit === true;
        const knownFigs = new Set();
        for (const f of cacheObj.facts.filter(usable)) for (const x of numSig(f.claim).split('|')) if (x) knownFigs.add(x);
        const newFigs = numSig(job.finalAnswer).split('|').filter((x) => x && !knownFigs.has(x));
        if (qKnown && !newFigs.length) {
          skipped++;
          completedIds.add(job.id);
          await recordUsage(tenantId, { tier: 'learn', hit: false, costUsd: 0, skipped: true }, { deferOnly: true });
          continue;
        }
        const qList = job.askedQuestions.map((q, i) => `${i}. ${q.question}`).join('\n') || '(none)';
        const user = `TASK:\n${job.taskText}\n\nQUESTIONS:\n${qList}\n\nANSWER:\n${job.finalAnswer}`.slice(0, LEARN_INPUT_CHAR_CAP);
        onStep(`distilling ${job.id}`);
        const msg = await anthropic.messages.create({
          model: helperModel, max_tokens: 900, system: DISTILL_SYSTEM,
          messages: [{ role: 'user', content: user }],
        });
        const jobCost = costOf(helperModel, msg.usage, 0);
        costUsd += jobCost;
        const parsed = extractJsonObject(msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('')) || {};
        // The poison gate: a claim about the company itself sourced from the
        // web or the agent's own inference is exactly the fabrication class
        // the Arena measured -- it must never become memory. Rejected loudly.
        // Positions are PRESERVED (rejected slots become null) because the
        // distiller's qa.fact_idx refers to its own emitted list -- filtering
        // in place would silently rewire every citation after a rejection.
        const factsRaw = [];
        for (const f of (Array.isArray(parsed.facts) ? parsed.facts : []).slice(0, LEARN_MAX_FACTS)) {
          if (!f || !f.claim) { factsRaw.push(null); continue; }
          const sc = f.source_class || 'agent_inference';
          if ((sc === 'web' || sc === 'agent_inference') && claimAboutCompany(f.claim, profile)) {
            await appendDeadLetter(tenantId, { kind: 'poison-rejected', jobId: job.id, claim: String(f.claim).slice(0, 200), source_class: sc });
            factsRaw.push(null);
            continue;
          }
          factsRaw.push({ claim: f.claim, volatility: f.volatility });
        }
        const wf = writeFactsBatch(cacheObj, factsRaw, {
          scope: jobScope, want: jobWant, aliases, maxFacts: LEARN_MAX_FACTS,
          sourceRef: { kind: 'extracted', ref: job.taskRef },
        });
        factsWritten += wf.written;
        // Map fact_idx (indexes into the DISTILLER's list) onto the ids the
        // write path actually assigned/merged for those claims.
        const idxToId = new Map();
        factsRaw.forEach((f, i) => {
          if (!f) return;
          const found = cacheObj.facts.find((x) => x._k === norm(f.claim).slice(0, 110) + '|' + jobWant + '|' + numSig(f.claim) && usable(x));
          if (found) idxToId.set(i, found.id);
        });
        // qa -> real L0 entries with distiller paraphrases as pre-registered
        // alias signatures (each inherits every serve guard automatically).
        for (const qa of (Array.isArray(parsed.qa) ? parsed.qa : [])) {
          if (!qa || !Number.isInteger(qa.q) || qa.q < 0 || qa.q >= job.askedQuestions.length) continue;
          if (!qa.answer || typeof qa.answer !== 'string') continue;
          const qText = job.askedQuestions[qa.q].question;
          const w = skey(ctx(qText, scopeTable));
          if (l0Match(cacheObj, qText, w, aliases)) continue;
          const rawIdx = Array.isArray(qa.fact_idx) ? qa.fact_idx.filter((i) => Number.isInteger(i) && i >= 0 && i < factsRaw.length) : [];
          // An answer the distiller grounded in a POISON-REJECTED slot is the
          // fabrication itself restated -- the whole qa item dies with its
          // grounding, it does not get to fall through as "ungrounded".
          if (rawIdx.some((i) => factsRaw[i] === null)) continue;
          const ids = rawIdx.map((i) => idxToId.get(i)).filter(Boolean);
          // The facts gate alone is not enough: an answer asserting company-
          // internal specifics is served by L0 as "verified memory", so it
          // must be REALLY grounded -- at least one surviving cited fact, and
          // every figure it asserts present in those facts. Company scope is
          // judged on the answer AND the question (a fabricated figure for an
          // internal question rarely names the company in the answer text).
          const companyScoped = claimAboutCompany(qa.answer, profile) || claimAboutCompany(qText, profile)
            || classifyScope(qText, { profile }) === 'internal';
          if (companyScoped) {
            if (!ids.length) continue;
            const citedFigs = new Set();
            for (const id of ids) {
              const x = cacheObj.facts.find((g) => g.id === id);
              if (x) for (const fig of numSig(x.claim).split('|')) if (fig) citedFigs.add(fig);
            }
            const ansFigs = numSig(qa.answer).split('|').filter(Boolean);
            if (ansFigs.some((fig) => !citedFigs.has(fig))) continue;
          }
          const remain = ids.length
            ? Math.min(...ids.map((id) => { const x = cacheObj.facts.find((g) => g.id === id); return x ? x.ttl_days - (Date.now() - createdMs(x)) / 864e5 : 0; }))
            : 7; // ungrounded answers live short lives
          if (remain <= 0) continue;
          const qn2 = norm(qText);
          clearAnswerTomb(cacheObj, w, qn2);
          const entry = {
            qn: qn2, qsig: qsig(qText, aliases), ck: qText, want: w,
            answer: qa.answer.slice(0, 1500), ids, createdAt: new Date().toISOString(), ttl_days: Math.min(remain, 45),
          };
          const qLower = qText.toLowerCase();
          for (const v of (Array.isArray(qa.paraphrases) ? qa.paraphrases : []).slice(0, 2)) {
            if (typeof v !== 'string' || !v.trim()) continue;
            // Same eligibility as gate-verified aliases: figures must match,
            // connective profile must match, and neither wording may carry
            // guard vocabulary (directional/negation aliases never serve).
            if (numSig(v) !== numSig(qText)) continue;
            if (connProfile(v) !== connProfile(qText)) continue;
            if (GUARDWORDS.test(v.toLowerCase()) || GUARDWORDS.test(qLower)) continue;
            const vs = qsig(v, aliases);
            if (!vs || vs === entry.qsig) continue;
            // Distiller paraphrases go in psigs, NOT sigs: gate-verified
            // aliases earned their key with a paid model verdict, and a
            // paraphrase has no such verification. A psig match still serves
            // (that is its whole value), but the serve carries the RECORDED
            // question alongside the answer so the calling agent verifies the
            // intent match itself -- information over blocking, same as
            // every other recall-first decision.
            entry.psigs = entry.psigs || [];
            if (entry.psigs.length < 8 && !entry.psigs.includes(vs)) entry.psigs.push(vs);
          }
          cacheObj.answers.push(entry);
        }
        // Distilled negatives: the agent looked and explicitly found nothing
        // documented. TTL-bounded; any new learning in the context clears it.
        for (const i of (Array.isArray(parsed.no_answer_found) ? parsed.no_answer_found : [])) {
          if (!Number.isInteger(i) || i < 0 || i >= job.askedQuestions.length) continue;
          const qText = job.askedQuestions[i].question;
          const w = skey(ctx(qText, scopeTable));
          const k = w + '::' + qsig(qText, aliases);
          if (!nogoFor(cacheObj, k)) cacheObj.nogo.push({ k, at: Date.now(), kind: 'distilled', ttl_days: 45 });
        }
        // The provisional entries this job wrote at enqueue are superseded by
        // the distillation that just landed. Removal is TOMBSTONED: a
        // concurrent writer's CAS merge unions answers back in otherwise, and
        // the wave reproduced a removed provisional resurrecting over a
        // freshly-distilled "nothing documented" negative. The taskRef match
        // requires a truthy ref -- null===null used to delete every OTHER
        // null-ref task's provisionals. Entries re-minted above survive the
        // tombstone because clearAnswerTomb runs before each mint.
        const jobSigs = new Set(job.askedQuestions.map((q) => qsig(q.question, aliases)));
        const dropProv = cacheObj.answers.filter((a) => a.provisional && ((job.taskRef && a.taskRef === job.taskRef) || jobSigs.has(a.qsig)));
        if (dropProv.length) {
          entomb(cacheObj, [], dropProv);
          cacheObj.answers = cacheObj.answers.filter((a) => !dropProv.includes(a));
        }
        processed++;
        spentToday += jobCost;
        completedIds.add(job.id);
        await recordUsage(tenantId, { tier: 'learn', hit: false, costUsd: jobCost, tokens: (msg.usage.input_tokens || 0) + (msg.usage.output_tokens || 0) }, { deferOnly: true });
      } catch (e) {
        job.attempts = (job.attempts || 0) + 1;
        failures.push(job);
      }
    }
    await saveCache(cacheObj, tenantId);
    await flushUsage(tenantId);
    persisted = true;
    } finally {
      // Queue finalization runs even when saveCache threw: completed jobs are
      // removed ONLY if their results persisted (otherwise their leases are
      // dropped so the next drain redoes the work); three-strike failures go
      // to the dead-letter file; everything else is un-leased for retry. If
      // this write itself fails, leases simply expire -- a job can be
      // re-distilled, but never lost.
      const dead = failures.filter((j) => j.attempts >= 3);
      for (const j of dead) await appendDeadLetter(tenantId, { kind: 'job-failed', jobId: j.id, error: 'gave up after 3 attempts' }).catch(() => {});
      const deadIds = new Set(dead.map((j) => j.id));
      const failById = new Map(failures.map((j) => [j.id, j]));
      try {
        await mutateLearnQueue(tenantId, (jobs) => jobs
          .filter((j) => !(persisted && completedIds.has(j.id)) && !deadIds.has(j.id))
          .map((j) => {
            const f = failById.get(j.id);
            const { leasedAt, ...rest } = j;
            if (f) return { ...rest, attempts: f.attempts };
            return completedIds.has(j.id) || claimed.some((cj) => cj.id === j.id) ? rest : j;
          }));
      } catch (e2) { /* leases expire and the jobs survive */ }
    }
    return { processed, skipped, factsWritten, costUsd, requeued: failures.filter((j) => j.attempts < 3).length, deadLettered: failures.filter((j) => j.attempts >= 3).length };
  });
}

module.exports = {
  CACHE_PATH, RUNS_PATH, PROFILE_PATH, RESEARCH_MODEL, CHEAP_MODEL, PRICE, TTL, MIN_OVERLAP, TIMEY,
  RETRIEVAL_DEFAULTS, DUP_OVERLAP, CONFLICT_OVERLAP,
  appendRun, loadRuns, clearRuns,
  loadCache, saveCache, clearCache, emptyCache, invalidateFacts, invalidateBySource, recordMistake, mistakeFor,
  mergeCaches, recordUsage, flushUsage, loadUsage, brainStats, factHistory, exportTenant, importTenant, provenanceOf,
  loadProfile, saveProfile,
  createTenant, tenantForKey, loadTenants,
  clientFor, costOf, sumUsage, extractJsonObject, parseFactsBlock,
  contextOf, ctx, skey, short, SCOPES, RULES, DEFAULT_SCOPE_TABLE,
  norm, toks, qsig, canon, bm25, fresh, usable, numSig, nearDuplicate, pruneCache, selectCandidates, aliasKey, reconcileAliases, composeAnswer,
  bypassEligible, composeAnswer, trustOf, migrateCache, CACHE_VERSION, priceOf, SONNET_INTRO_ENDS,
  rankForQuestion, FRAME_WORDS, RESEARCH_SYSTEM, GAPFILL_SYSTEM, cleanGapText, composeGapAnswer,
  runTraditional, runHabitat,
  // Campaign 2: recall-first serve + async learning
  runRecall, runRecallPack, enqueueLearn, drainLearn, writeFactsBatch,
  classifyScope, claimAboutCompany, missGuidance, nogoFor, l0Match, provisionalMatch,
  loadLearnQueue, mutateLearnQueue, clearLearnQueue,
  RECALL_MAX_FACTS, RECALL_TOKEN_CAP, PACK_MAX_FACTS, PACK_TOKEN_CAP, LEARN_DAILY_CAP_USD, TRUST,
};
  } };

  // ---- demo/config.js, unchanged ----
  MODULES["demo/config.js"] = { file: "/habitat/demo/config.js", dir: "/habitat/demo", requires: {}, fn: function (exports, require, module, __filename, __dirname, process) {
// Models, prices, request settings, caps and limits for the demo.
//
// Where each value comes from (checked 2026-12-10):
// - Model ids, thinking rules and the web search tool: the claude-api skill
//   (model table cached 2026-11-03) and the founder's other repository
//   (C:\Users\ishaa\habitat, src/agent/anthropic.ts and src/agent/arms.ts),
//   whose paid run on 2026-12-02 used claude-sonnet-5-5 with
//   thinking {type:'adaptive'}, output_config.effort 'medium', streaming, API
//   version 2026-10-21 and the web_search_20260318 tool, and recorded real
//   web_search_requests in its usage.
// - Prices: that repository's bench/prices.json (asOf 2026-12-01, source the
//   pricing page below), which agrees with the skill's table for both models.
// - One disagreement: the skill names web_search_20260209 as the newest search
//   tool for Sonnet 5.5; the 2026-12-02 run used web_search_20260318 and the
//   SDK release it ran on (1.10.0) defines it. The newer source wins.
// - The helper's (optional) search uses the basic web_search_20250305 on
//   purpose: it does not need code execution or dynamic filtering. record.js
//   checks it with one real call in preflight before relying on it.
//
// Anything here can be overridden with an environment variable where noted.

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? n : d;
};
const env = process.env;

const MODELS = {
  research: env.DEMO_RESEARCH_MODEL || 'claude-sonnet-5-5',
  helper: env.DEMO_HELPER_MODEL || 'claude-haiku-5-5',
};

// core.js hard-codes older ids. The engine passes the configured ids through
// runHabitat's researchModel/helperModel options, and the transport maps these
// defensively in case any path still sends an old one.
const CORE_MODEL_MAP = {
  'claude-sonnet-5': MODELS.research,
  'claude-haiku-4-5-20251001': MODELS.helper,
  'claude-haiku-4-5': MODELS.helper,
  'claude-opus-5': MODELS.research,
};

// Dollars per million tokens. cacheWrite is the five-minute write rate.
const PRICES = {
  asOf: '2026-12-10',
  source: 'https://platform.claude.com/docs/en/about-claude/pricing',
  checkedAgainst: 'claude-api skill model table (cached 2026-11-03); habitat repo bench/prices.json (asOf 2026-12-01)',
  searchUsd: 0.01, // $10 per 1,000 web searches
  perMTok: {
    'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    'claude-haiku-5-5': {
      in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125,
      // Haiku 5.5 bills a prompt over 100K input tokens at the long-context rate.
      longContext: { aboveInputTokens: 100000, in: 0.5, out: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
    },
  },
};

// A run is real ("live-api") only when every call went to this origin. Any
// other ANTHROPIC_BASE_URL (a stub, a proxy, a gateway) records a "rehearsal":
// test data, never published and never listed beside real runs.
const ANTHROPIC_ORIGIN = 'https://api.anthropic.com';
const API = {
  baseUrl: env.ANTHROPIC_BASE_URL || ANTHROPIC_ORIGIN,
  version: '2026-10-21',
  retries: 4,                            // at most four retries after the first attempt (the reference run used 4)
  backoffMs: [1000, 3000, 8000, 15000],  // before retries 1 to 4 (jittered; Retry-After wins, capped)
  maxRetryAfterMs: 90000,                // a Retry-After header is honored up to 90 s
  // "The API is busy": 429 rate limits, 529 overloaded and 503. These are not
  // the demo's fault and pass with time, so a call keeps waiting and trying
  // again (Retry-After first, else this backoff) until it has waited
  // maxWaitMs in all. A recording must not fail on a short rate limit. The
  // waits are left out of the agents' times, as every retry wait is. A
  // monthly spend cap or an empty balance is a 'billing' error, never retried.
  busy: {
    maxWaitMs: num(env.DEMO_BUSY_MAX_WAIT_MS, 15 * 60 * 1000),
    maxTries: 40,
    backoffMs: [2000, 5000, 10000, 20000, 30000, 60000],
  },
  maxPauseTurns: 3,        // continuations after stop_reason pause_turn; the budget guard re-checks
                           // the worst case before each one, so one call cannot run past a cap
};

// Per-role request settings. core.js asks for 900 / 64 / 400 max_tokens; the
// transport raises them so thinking plus a trailing FACTS block cannot be cut
// off. A response that still stops on max_tokens is a typed error, never half
// an answer.
const REQUEST = {
  research: {
    maxTokens: 16000,
    thinking: { type: 'adaptive' }, // Sonnet 5.5 rejects {type:'disabled'}
    effort: 'medium',
    // DEMO_RESEARCH_SEARCH_TOOL can name another documented version (for
    // example web_search_20250305, which has no dynamic filtering and always
    // returns result lists and citations). The default is the proven one.
    searchTool: env.DEMO_RESEARCH_SEARCH_TOOL || 'web_search_20260318',
    maxSearches: 3,
    // The reference client allowed 300 s per attempt; a 10-search answer took 62 s.
    timeoutMs: num(env.DEMO_RESEARCH_TIMEOUT_MS, 300000),
    // Top-level automatic prompt caching, as the 2026-12-02 reference run sent
    // it: the server-side search loop re-reads the prompt on every iteration,
    // and without this every re-read bills at the full input rate. The
    // research preflight in record.js sends it too, so a key or model that
    // rejects it fails before the race.
    cacheControl: { type: 'ephemeral' },
    // Server-side refusal fallback (beta server-side-fallback-2026-07-01). Off:
    // the 2026-12-02 run did not use it, and a refusal is a typed error here.
    fallbacks: null,
  },
  helper: {
    maxTokens: 1024,
    thinking: { type: 'disabled' }, // accepted on Haiku 5.5 at effort low..high
    effort: 'low',
    timeoutMs: num(env.DEMO_HELPER_TIMEOUT_MS, 60000),
  },
  // The helper with a web search (only for the missing piece of a partial hit).
  helperSearch: {
    maxTokens: 4096,
    thinking: { type: 'adaptive' },
    effort: 'low',
    searchTool: 'web_search_20250305',
    maxSearches: 2,
    timeoutMs: num(env.DEMO_HELPER_SEARCH_TIMEOUT_MS, 120000),
  },
};

// Fallbacks for request fields that no paid run has proven. Preflight tries
// the configured settings first. Only when the API answers 400 and its
// message names one of these fields does it try the next documented setting
// for that field, at most three times per role, and then the recording uses
// whatever worked. A fallback never changes the model or the prices.
// null means "leave the field out".
const VARIANTS = {
  research: [
    { searchTool: 'web_search_20260209' },
    { searchTool: 'web_search_20250305' },
  ],
  helper: [
    { thinking: { type: 'adaptive' } },
    { thinking: null },
    { effort: null },
  ],
  helperSearch: [
    { searchTool: 'web_search_20260209' },
    { thinking: { type: 'disabled' } },
    { thinking: null },
    { effort: null },
  ],
};

// The worst case the budget guard reserves before each call. Real calls are
// far smaller; the guard only has to make sure no call can push an agent past
// its cap.
const WORST_CASE = {
  research: { inTokens: 80000, outTokens: REQUEST.research.maxTokens, searches: REQUEST.research.maxSearches },
  helper: { inTokens: 8000, outTokens: REQUEST.helper.maxTokens, searches: 0 },
  helperSearch: { inTokens: 30000, outTokens: REQUEST.helperSearch.maxTokens, searches: REQUEST.helperSearch.maxSearches },
};

const CAPS = {
  // A live race served by the server (limits.js reads these two).
  raceUsdPerAgent: num(env.DEMO_RACE_CAP_USD, 2.0),
  raceUsdPerAgentMax: num(env.DEMO_RACE_CAP_MAX_USD, 3.0),
  // A recording (record.js): $3.00 for each agent in each run. The guard
  // reserves about $0.35 before each research call, so with forty questions a
  // day Without Habitat's fortieth call still fits while its first 39 average
  // about $0.068 or less: twice the $0.034 a call it averaged in the first
  // real recording (11 December). DEMO_RACE_CAP_USD also sets it.
  recordUsdPerAgent: num(env.DEMO_RECORD_CAP_USD, num(env.DEMO_RACE_CAP_USD, 3.0)),
  checkUsd: num(env.DEMO_CHECK_CAP_USD, 0.25), // agreement checks, counted for neither agent
  recordBudgetUsd: num(env.DEMO_RECORD_BUDGET_USD, 15), // record.js default --budget (both runs, everything)
  recordPreflightUsd: 0.5,                     // set aside for the preflight calls (the research check
                                               // goes through the same guard as the race: $0.35 reserved)
};

const LIMITS = {
  questionMaxChars: num(env.DEMO_QUESTION_MAX_CHARS, 300),
  askPerVisitorPerDay: num(env.DEMO_ASK_PER_DAY, 12),
  racePerVisitorPerDay: num(env.DEMO_RACE_PER_DAY, 2),
  dailyBudgetUsd: num(env.DEMO_DAILY_BUDGET_USD, 5),
  liveRacesAtOnce: 1,
  askCapUsd: num(env.DEMO_ASK_CAP_USD, 0.5), // most one ask may spend
  sessionFactsMax: 40,
  sessionFactClaimMaxChars: 400,
};

// The partial hit: by default core.js answers the missing piece from the small
// model's own knowledge. With gapFill 'web' the engine turns on core's
// default-off gapFillSearch option so the small model looks the piece up with
// at most two searches. record.js falls back to 'model' if preflight shows the
// helper cannot use the search tool.
const GAP_FILL = env.DEMO_GAP_FILL === 'model' ? 'model' : 'web';

// Who the research is for. Passed to core as the FIRM block of every prompt.
// The claims team asks about one US state at a time and the rule differs by
// state, so each fact must be about one state and say which. Fact wording is
// steered toward the plain verbs the questions use (acknowledge, accept or
// deny, pay), because the memory lookup matches on shared words (see the
// header of demo/questions.js).
const BUSINESS_CONTEXT = 'A claims-handling team at a US property and casualty insurer, and the claims AI agents it runs. '
  + 'It needs the claims-handling deadlines and limits that state law and state insurance regulators publish, one state at a time. '
  + 'Write each fact about ONE state only, name that state in full (for example "Texas", never "the state" or "TX"), and do not name any other state in it. '
  + 'State the rule with plain verbs: an insurer must "acknowledge" a claim, "accept or deny" (or "accept or reject") a claim, and "pay" a claim. '
  + 'Use the words "insurer" and "claim" in every claims fact, and keep the verb: write "must pay the claim", not "payment"; "must acknowledge the claim", not "acknowledgment"; "accepts the claim", not "acceptance". '
  + 'Give each number with its unit ("15 days", "15 business days", "40 calendar days") and say what starts the clock. '
  + 'Name the statute or regulation it comes from (for example "Texas Insurance Code Section 542.055"). '
  + 'Record facts only about what the question asks.';

module.exports = { ANTHROPIC_ORIGIN, MODELS, CORE_MODEL_MAP, PRICES, API, REQUEST, VARIANTS, WORST_CASE, CAPS, LIMITS, GAP_FILL, BUSINESS_CONTEXT };
  } };

  // ---- demo/engine.js, unchanged ----
  MODULES["demo/engine.js"] = { file: "/habitat/demo/engine.js", dir: "/habitat/demo", requires: {"fs":"shim:fs","os":"shim:os","path":"shim:path","crypto":"shim:crypto","../core":"core.js","./config":"demo/config.js","./questions":"demo/questions.js","./transport":"demo/transport.js","./validate":"demo/validate.js"}, fn: function (exports, require, module, __filename, __dirname, process) {
// Runs the question set through the real core.js and turns what happened into
// the run-file shapes in demo/CONTRACT.md. Nothing here invents a number:
// dollars come from the transport's ledger (API-reported usage times the
// config.js price table, plus the search fee), times from the clock, outcomes
// and "why" sentences from the engine's own result.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const REPO = path.resolve(__dirname, '..');

// core.js picks its data folder once, when it is first required, and writes
// into the repo when DATA_DIR is unset. Give it a temp folder before loading it.
if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'habitat-demo-data-'));
}
const core = require('../core');
const config = require('./config');
const Q = require('./questions');
const { rowCostUsd, worstCaseUsd, labelOf, roleOf, mapModel, TransportError } = require('./transport');

function assertSafeDataDir() {
  const dir = path.resolve(path.dirname(core.CACHE_PATH));
  if (dir === REPO || dir.startsWith(REPO + path.sep)) {
    throw new Error('core.js was loaded with DATA_DIR inside the repo. Require demo/engine.js before core.js, or set DATA_DIR to a temp folder.');
  }
}

class CapError extends Error {
  constructor(message, extra = {}) { super(message); this.name = 'CapError'; Object.assign(this, extra); }
}
class StopError extends Error {
  constructor() { super('stopped'); this.name = 'StopError'; }
}

// Times keep a tenth of a millisecond so a memory lookup does not read as zero.
const msRound = (x) => Math.round(Math.max(0, x) * 10) / 10;
const round = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : 0);
const usd = (x) => '$' + (Number(x) || 0).toFixed(4);
const domainOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const newTenantId = (kind) => `demo-${kind}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
function tenantDir(tenant) { return path.join(process.env.DATA_DIR, 'tenants', tenant); }
async function removeTenant(tenant) {
  try { await fs.promises.rm(tenantDir(tenant), { recursive: true, force: true }); } catch { /* temp data */ }
}

/* --------------------------------------------------------------- the guard */

// Wraps a client for one agent: reserves the worst case before every call,
// collects the ledger rows this agent caused, and keeps a clock. A scripted
// client reports simulated call times; the clock adds them so a mock run's
// timings are believable without anyone waiting for them.
function guardedClient(client, { capLeft, signal, onCall }) {
  const rows = [];
  let offset = 0;
  const spent = () => rows.reduce((s, r) => s + rowCost(r), 0);
  const check = (body, opts) => {
    if (signal && signal.aborted) throw new StopError();
    const label = labelOf(body, opts);
    const role = roleOf(label, body);
    const model = mapModel(body.model);
    const worst = worstCaseUsd(role, model);
    const left = capLeft() - spent();
    if (worst > left + 1e-12) {
      throw new CapError(`the next ${label} call could cost up to ${usd(worst)}, more than the ${usd(Math.max(0, left))} left under the cap`, { worst, left, label });
    }
    if (onCall) onCall({ label, role, model });
  };
  // Before a pause_turn continuation (a second or third request inside one
  // call) the guard checks again, counting what this call has already spent.
  const beforeTurn = ({ label, role, model, soFar }) => {
    if (signal && signal.aborted) throw new StopError();
    const worst = worstCaseUsd(role, model);
    const left = capLeft() - spent() - ((soFar && soFar.costUsd) || 0);
    if (worst > left + 1e-12) {
      throw new CapError(`the ${label} call needed another request that could cost up to ${usd(worst)}, more than the ${usd(Math.max(0, left))} left under the cap`, { worst, left, label });
    }
  };
  const tapOpts = (opts) => {
    const t0 = performance.now();
    // Waiting before a retry is not the agent working: leave it off the clock.
    return { ...(opts || {}), beforeTurn, onRetryWait: (ms) => { offset -= Math.max(0, ms); }, tap: (row) => {
      rows.push(row);
      if (Number.isFinite(row.simulatedMs)) offset += Math.max(0, row.simulatedMs - (performance.now() - t0));
    } };
  };
  return {
    rows,
    spent,
    now: () => performance.now() + offset,
    // Leaves a stretch of time (a failed first attempt) off this agent's clock.
    exclude: (ms) => { offset -= Math.max(0, ms); },
    messages: {
      create: async (body, opts) => { check(body, opts); return client.messages.create(body, tapOpts(opts)); },
      stream: (body, opts) => { check(body, opts); return client.messages.stream(body, tapOpts(opts)); },
    },
  };
}
function rowCost(r) { return rowCostUsd(r); }

/* -------------------------------------------------------- facts and phases */

// The page a filed fact came from. When the answer carries citations, the
// citation whose cited passage carries the claim is the fact's source: basis
// "cited". Carrying it means sharing at least half of the claim's words other
// than the state's name, and at least two of them. A citation of the same
// answer that does not carry this claim is "answer-cited". With no citations
// at all, core.js's choice (the first page the search returned) is kept and
// labelled "returned": nobody checked that the page contains the fact.
function pickSource(claim, contextId, cited, ref, sourcesByUrl) {
  const label = Q.labelOf(contextId);
  const skip = new Set(core.toks(label));
  const words = new Set(core.toks(claim).filter((w) => !skip.has(w)));
  const need = Math.max(2, Math.ceil(words.size / 2));
  let best = null; let bestHit = 0;
  for (const c of cited || []) {
    const ct = new Set(core.toks(c.citedText || ''));
    let hit = 0;
    for (const w of words) if (ct.has(w)) hit++;
    if (hit > bestHit) { best = c; bestHit = hit; }
  }
  if (best && bestHit >= need) return { title: best.title, url: best.url, basis: 'cited' };
  if (cited && cited.length) return { title: cited[0].title, url: cited[0].url, basis: 'answer-cited' };
  if (ref) { const s = sourcesByUrl.get(ref) || { title: ref, url: ref }; return { title: s.title, url: s.url, basis: 'returned' }; }
  return null;
}

// Run-file fact from a stored core fact.
function runFact(f, n, sourcesByUrl, how, cited = []) {
  const ref = f.source && f.source.ref;
  const kind = f.source && f.source.kind === 'gap-fill' ? (ref ? 'web' : 'model') : ((f.source && f.source.kind) || 'web');
  const contextId = f.context && f.context.entity_type;
  const s = kind === 'model' ? null : pickSource(f.claim, contextId, cited, ref, sourcesByUrl);
  return {
    id: f.id,
    contextId,
    claim: f.claim,
    source: s ? { title: s.title, url: s.url, domain: domainOf(s.url), kind, basis: s.basis }
      : { title: kind === 'model' ? 'Written by the small model (no web search)' : 'No source recorded', url: '', domain: '', kind, basis: 'none' },
    filedAtStep: n,
    usedAtSteps: [],
    links: [],
    ...(how ? { how } : {}),
  };
}

// The context filter's set-aside facts, by name. core reports only a count
// (blocked); this repeats its retrieval (the exported bm25 over the same live
// facts, the same pool size) and lists other-context facts in that pool that
// carry at least the minimum share of the question's words.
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

// core's onStep strings -> the phases the page shows.
function phaseLabelOf(text, agent) {
  if (/^exact repeat/.test(text)) return 'Found the same question on file';
  if (/^context: \d+ other context/.test(text)) return 'Set aside facts from another state';
  if (/^time-sensitive question/.test(text)) return 'Skipped memory: the question asks for the latest';
  if (/^memory:/.test(text)) return 'Looked in memory';
  if (/^checking memory \(gate\)/.test(text)) return 'Checked the facts on file';
  if (/^filling the gap/.test(text)) return 'Filled in only the missing piece';
  if (/^no usable match|^memory empty|^Researching live/.test(text)) return RESEARCHED;
  if (/^answered from/.test(text)) return 'Answered from memory';
  if (/^(stored \d+ new fact|gap filled|no structured facts|nothing learned|\d+ restatement|\d+ stored fact)/.test(text)) return agent === 'with' ? 'Filed what it learned' : null;
  return null; // searches, results and other detail stay inside the current phase
}
const RESEARCHED = 'Researched on the web';
// Every run file carries this line (`notice`): the answers are AI agents' own
// web research with their sources, never reviewed by a lawyer.
const NOTICE = 'Agent research from public sources. Not legal advice. Not reviewed by a lawyer.';
const NO_SEARCH = 'Answered by the research model (no web search)';
const MEMORY_START = new Set(['Looked in memory', 'Skipped memory: the question asks for the latest']);
function phasesOf(marks, endAt) {
  const out = [];
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    const next = i + 1 < marks.length ? marks[i + 1].at : endAt;
    const ms = Math.max(0, next - m.at);
    // core logs the memory summary after the context note; it is still the
    // same lookup, so its time goes to the phase already open.
    const repeat = m.label === 'Looked in memory' && out.some((p) => MEMORY_START.has(p.label));
    if (out.length && (repeat || out[out.length - 1].label === m.label)) out[out.length - 1].ms += ms;
    else out.push({ label: m.label, ms });
  }
  for (const p of out) p.ms = msRound(p.ms);
  return out;
}

/* ------------------------------------------------------------ why sentences */

const sentence = (t) => String(t == null ? '' : t).trim().replace(/[.\s]+$/, '') + '.';
function whyOf(o) {
  const label = Q.labelOf(o.contextId);
  if (o.status === 'capped') return 'Stopped before this question: ' + sentence(o.capMessage);
  if (o.status === 'error') return 'This question failed: ' + sentence(o.errorMessage);
  // A research call can answer with no search at all; say so, never "the web".
  const web = o.noSearch ? 'answered by the research model without a web search' : 'researched on the web';
  if (o.unlisted && o.twoStates) {
    return o.researched
      ? `This question names more than one state, and the rules differ by state, so memory was not read and nothing was filed; it was ${web}.`
      : 'This question names more than one state, and the rules differ by state, so memory was not read and nothing was filed.';
  }
  if (o.unlisted) {
    return o.researched
      ? `This question names no state, and the rules differ by state, so memory was not read and nothing was filed; it was ${web}.`
      : 'This question names no state, and the rules differ by state, so memory was not read and nothing was filed.';
  }
  const asksChange = 'The question asks about something that changes (the latest, current, a year or a change), so memory was skipped on purpose';
  switch (o.outcome) {
    case 'fresh_only':
      if (o.researched === false) return `${asksChange}; it needs fresh research.`;
      return o.noSearch ? `${asksChange}, and the research model answered it fresh without a web search.` : `${asksChange}, and this was researched fresh on the web.`;
    case 'unchecked':
      return `${plural(o.related.length, 'fact', 'facts')} on file for ${label} share words with this question. No model checked whether they answer it, so they are listed as related facts, not as an answer.`;
    case 'on_file':
      // core's exact-repeat match also takes the same key words in another
      // order (and learned aliases): "exactly these words" only when it was.
      if (o.tier === 'exact') {
        return o.exactWording
          ? 'Asked before in exactly these words; the stored answer was reused with no model call.'
          : 'This question matches one answered before (the same key words), so the stored answer was reused with no model call.';
      }
      if (o.tier === 'lookup') return `Found ${plural(o.used.length, 'fact', 'facts')} on file for ${label} that match this question. No model checked whether they fully answer it.`;
      return `Found ${plural(o.used.length, 'fact', 'facts')} on file for ${label}; the small model confirmed ${o.used.length === 1 ? 'it answers' : 'they answer'} the question, so nothing was researched.`;
    case 'half_on_file':
      return o.gapHow === 'web'
        ? `Memory had part of the answer for ${label}; only the missing piece was looked up on the web (${plural(o.gapSearches, 'search', 'searches')}).`
        : `Memory had part of the answer for ${label}; the small model wrote the missing piece from its own knowledge, without a web search.`;
    case 'not_reused': {
      const others = [...new Set(o.refused.map((r) => Q.labelOf(r.contextId)))].join(' and ');
      const many = o.refused.length > 1;
      const it = many ? 'they were' : 'it was';
      const fresh = o.noSearch ? 'the research model answered this fresh without a web search' : 'this was researched fresh';
      const end = o.researched === false ? `${it} not reused.`
        : o.gateSaidNone ? `${it} set aside; the facts on file for ${label} did not answer it either, so ${fresh}.`
          : `${it} set aside and ${fresh}.`;
      return many
        ? `${plural(o.refused.length, 'fact', 'facts')} on file looked similar, but they are about ${others}, not ${label}, so ${end}`
        : `A fact on file looked similar, but it is about ${others}, not ${label}, so ${end}`;
    }
    case 'went_out':
      if (o.gateSaidNone) return `The facts on file for ${label} did not answer this, so it was ${web}.`;
      return o.hadFacts ? `Nothing on file for ${label} answered this, so it was ${web}.` : `Nothing on file for ${label} yet, so it was ${web}.`;
    default:
      // With no model, word overlap is all code can check: a reworded
      // question can miss a fact that is on file.
      if (o.researched === false) {
        return o.hadFacts
          ? `No fact on file for ${label} shares enough words with this question, and no model checked it.`
          : `Nothing on file for ${label} yet.`;
      }
      return o.noSearch ? 'Answered by the research model without a web search.' : 'Researched on the web.';
  }
}

/* --------------------------------------------------------------- one step */

function sumTokens(rows) {
  let i = 0; let o = 0;
  for (const r of rows) {
    const u = r.usage || {};
    i += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    o += u.output_tokens || 0;
  }
  return { in: i, out: o };
}
function dedupeSources(list) {
  const seen = new Set(); const out = [];
  for (const s of list || []) {
    if (!s || !s.url || seen.has(s.url)) continue;
    seen.add(s.url);
    out.push({ title: s.title || s.url, url: s.url, domain: domainOf(s.url) });
  }
  return out;
}
// An answer's sources: the pages its text cites when the API returned
// citations ("cited"), otherwise every page its searches returned
// ("returned"), otherwise none.
function answerSources(rows, labels, fallback) {
  const cited = [];
  for (const r of rows) if (labels.includes(r.label)) cited.push(...(r.cited || []));
  if (cited.length) return { list: dedupeSources(cited), basis: 'cited', cited };
  const list = dedupeSources(fallback);
  return { list, basis: list.length ? 'returned' : 'none', cited };
}
function errorText(e) {
  if (e instanceof TransportError) return String(e.message || '').replace(/[.\s]+$/, '');
  if (e && e.name === 'StopError') return 'the run was stopped';
  return 'an unexpected problem in the demo code';
}

// One question for one agent. Returns the step half from the run-file schema
// plus `newFacts`. Extra options beyond the contract: clock (a guarded
// client's now), factIndex (run-file facts by id, for sources), gapFill.
//
// A question whose call failed at the network level part-way through an
// answer (the connection dropped, or the stream reported the API busy: the
// transport never retries these, since the call may be billed) gets one more attempt, through the same budget
// guard. Never after a refusal, a 4xx, a timeout or a cap. The failed
// attempt stays booked at its worst case (costUsd includes it, costEstimated
// is set) and is described in failedAttempt; its time is left off the
// agent's clock, like retry waits.
async function runStep(opts) {
  assertSafeDataDir();
  const g = opts.client.rows ? opts.client : guardedClient(opts.client, { capLeft: () => (opts.capLeftUsd === undefined ? Infinity : opts.capLeftUsd), signal: opts.signal || null });
  const o = { ...opts, client: g };
  const t1 = g.now();
  const first = await runStepOnce(o);
  if (!(first.status === 'error' && first.transient && !(opts.signal && opts.signal.aborted))) return first;
  const failedMs = msRound(g.now() - t1);
  g.exclude(failedMs);
  const second = await runStepOnce(o);
  second.failedAttempt = { ms: failedMs, costUsd: first.costUsd, error: first.errorMessage };
  second.costUsd = round(second.costUsd + first.costUsd, 6);
  second.costEstimated = true;
  second.retries = (second.retries || 0) + (first.retries || 0);
  second.retryWaitMs = msRound((second.retryWaitMs || 0) + (first.retryWaitMs || 0));
  second._rows = [...(first._rows || []), ...(second._rows || [])];
  return second;
}

async function runStepOnce({ agent, question, n, client, tenant, scopeTable = Q.SCOPE_TABLE, capLeftUsd = Infinity,
  signal = null, factIndex = new Map(), gapFill = config.GAP_FILL, businessContext = config.BUSINESS_CONTEXT, noMemory = false, onStep = null }) {
  const g = client;
  const startAt = g.now();
  const marks = [];
  const mark = (label) => { if (label) marks.push({ label, at: g.now() }); };
  // Optional listener (live mode in the browser): what the agent is doing
  // right now, as { label, text, refused? }. It only watches; one that throws
  // is ignored, and without one nothing here changes.
  const tell = (info) => { if (onStep) { try { onStep(info); } catch { /* a listener never breaks a step */ } } };
  const contextId = core.contextOf(question, scopeTable);
  const unlisted = contextId === scopeTable.fallback;
  const rowsBefore = g.rows.length;
  const base = { status: 'ok', startMs: 0, ms: 0, costUsd: 0, searches: 0, tokens: { in: 0, out: 0 }, answer: null, sources: [] };
  const finish = (half) => {
    const rows = g.rows.slice(rowsBefore);
    half.costUsd = round(rows.reduce((s, r) => s + rowCost(r), 0), 6);
    half.searches = rows.reduce((s, r) => s + (r.searches || 0), 0);
    half.tokens = sumTokens(rows);
    half._end = g.now();
    half.ms = msRound(half._end - startAt);
    half._rows = rows;
    if (rows.some((r) => r.estimated)) half.costEstimated = true;
    half.retries = rows.reduce((s, r) => s + (r.retries || 0), 0);
    half.retryWaitMs = msRound(rows.reduce((s, r) => s + (r.retryWaitMs || 0), 0));
    // A research answer that made no search at all is not "researched on the web".
    const research = rows.filter((r) => /^research/.test(r.label));
    half.noSearch = half.status === 'ok' && research.length > 0 && research.every((r) => !r.error) && research.reduce((s, r) => s + (r.searches || 0), 0) === 0;
    return half;
  };
  const phasesFor = (half) => phasesOf(marks, half._end).map((p) => (half.noSearch && p.label === RESEARCHED ? { ...p, label: NO_SEARCH } : p));

  if (agent === 'without' || (agent === 'with' && (unlisted || noMemory))) {
    mark('Researched on the web');
    tell({ label: 'Researched on the web', text: null });
    const half = { ...base };
    try {
      const r = await core.runTraditional(g, question, {
        onStep: (t) => { const label = phaseLabelOf(t, 'without'); mark(label); tell({ label, text: t }); },
        businessContext, researchModel: config.MODELS.research, useSearch: true,
      });
      half.answer = r.answer;
      const src = answerSources(g.rows.slice(rowsBefore), ['research'], r.sources);
      half.sources = src.list;
      half.sourcesBasis = src.basis;
    } catch (e) {
      Object.assign(half, failure(e));
    }
    finish(half);
    if (agent === 'with') {
      Object.assign(half, {
        outcome: half.status === 'ok' ? 'went_out' : null, tier: half.status === 'ok' ? 'research' : null,
        used: [], filed: [], refused: [], gap: null, newFacts: [],
      });
      half.why = whyOf({ ...half, contextId, unlisted: true, twoStates: unlisted && scopeTable === Q.SCOPE_TABLE && Q.statesNamed(question).length > 1, researched: half.status === 'ok' });
    }
    half.phases = phasesFor(half);
    return half;
  }

  // With Habitat.
  const R = { ...core.RETRIEVAL_DEFAULTS };
  const before = await core.loadCache(tenant);
  const beforeIds = new Set(before.facts.map((f) => f.id));
  const liveBefore = before.facts.filter(core.usable);
  const want = core.skey(core.ctx(question, scopeTable));
  const timey = core.TIMEY.test(question);
  const refused = refusedFor(question, liveBefore, want, R);
  const hadFacts = liveBefore.some((f) => core.skey(f.context) === want);
  let gateSaidNone = false;
  // Which earlier answer core's exact-repeat match would take, to tell a
  // word-for-word repeat from the same key words in another order.
  let ex0 = null;
  try { ex0 = core.l0Match(before, question, want, R.aliases); } catch { ex0 = null; }
  mark(timey ? 'Skipped memory: the question asks for the latest' : 'Looked in memory');
  tell({ label: timey ? 'Skipped memory: the question asks for the latest' : 'Looked in memory', text: null });
  const half = { ...base, outcome: null, tier: null, used: [], filed: [], refused, gap: null, why: '', phases: [] };
  let result = null;
  try {
    result = await core.runHabitat(g, question, {
      tenantId: tenant, scopeTable, businessContext,
      researchModel: config.MODELS.research, helperModel: config.MODELS.helper, useSearch: true,
      gapFillSearch: gapFill === 'web' ? { maxUses: config.REQUEST.helperSearch.maxSearches } : null,
      onStep: (t) => {
        if (/^memory: already established/.test(t)) gateSaidNone = true;
        const label = phaseLabelOf(t, 'with');
        // A time-sensitive question skips memory, so nothing is set aside
        // for it: core's context note is not shown as a phase.
        if (timey && label === 'Set aside facts from another state') return;
        mark(label);
        tell(label === 'Set aside facts from another state' ? { label, text: t, refused } : { label, text: t });
      },
    });
  } catch (e) {
    Object.assign(half, failure(e));
  }
  finish(half);
  const gateRows = half._rows.filter((r) => r.label === 'gate');
  if (result && result.tier === 'research' && gateRows.length) gateSaidNone = true;

  const after = await core.loadCache(tenant);
  const newStored = after.facts.filter((f) => !beforeIds.has(f.id) && core.usable(f));
  const gapRows = half._rows.filter((r) => r.label === 'gap-fill');
  const gapSearches = gapRows.reduce((s, r) => s + (r.searches || 0), 0);
  const gapHow = gapSearches > 0 ? 'web' : 'model';
  const allSources = new Map();
  for (const r of half._rows) for (const s of r.sources || []) if (s.url) allSources.set(s.url, s);
  if (result) for (const s of result.sources || []) if (s.url) allSources.set(s.url, s);
  const isGap = !!(result && result.tier === 'gap-fill');
  const researchSrc = answerSources(half._rows, isGap ? ['gap-fill'] : ['research'], result ? result.sources : []);
  const newFacts = newStored.map((f) => runFact(f, n, allSources, isGap ? gapHow : null, researchSrc.cited));
  // Facts filed together are linked.
  for (const f of newFacts) f.links = newFacts.filter((x) => x.id !== f.id).map((x) => x.id);

  if (result) {
    const filedIds = new Set(newFacts.map((f) => f.id));
    half.tier = result.tier;
    if (result.tier === 'exact') half.exactWording = !!(ex0 && ex0.qn === core.norm(question));
    half.answer = result.answer;
    half.filed = newFacts.map((f) => f.id);
    half.used = result.tier === 'research' ? [] : (result.ids || []).filter((id) => !filedIds.has(id));
    // Only list set-aside facts when core's context filter actually ran and
    // set something aside: an exact repeat returns before the filter.
    // A time-sensitive question skips memory: nothing was set aside for it.
    if (result.tier === 'exact' || result.blocked === 0 || timey) half.refused = [];
    if (timey) half.outcome = 'fresh_only';
    else if (result.tier === 'exact' || result.tier === 'gate') half.outcome = 'on_file';
    else if (result.tier === 'gap-fill') half.outcome = 'half_on_file';
    else if (half.refused.length) half.outcome = 'not_reused';
    else half.outcome = 'went_out';
    if (result.tier === 'research') {
      half.sources = researchSrc.list;
      half.sourcesBasis = researchSrc.basis;
    } else {
      const usedSources = half.used.map((id) => factIndex.get(id)).filter(Boolean).map((f) => f.source).filter((x) => x && x.url);
      half.sources = dedupeSources(usedSources.concat(isGap ? researchSrc.list : []));
      half.sourcesBasis = 'memory';
    }
    if (isGap) {
      const known = half.used.map((id) => after.facts.find((f) => f.id === id)).filter(Boolean);
      // core returns the small model's own words for the missing piece,
      // cleaned; the answer puts them before or after the facts on file, in
      // the order the question asks (core.composeGapAnswer).
      const addition = String(result.gapText || '').trim();
      half.gap = { had: known.map((f) => f.claim).join(' '), missing: addition || 'Nothing: the small model found the facts on file already covered it.', how: gapHow, sourcesBasis: gapHow === 'web' ? researchSrc.basis : 'none' };
    }
  }
  half.why = whyOf({ ...half, contextId, gapHow, gapSearches, hadFacts, gateSaidNone, researched: true });
  half.phases = phasesFor(half);
  half.newFacts = result ? newFacts : [];
  return half;
}

function failure(e) {
  if (e instanceof CapError) return { status: 'capped', capMessage: e.message };
  if (e && e.name === 'StopError') return { status: 'error', errorMessage: 'the run was stopped', stopped: true };
  if (!(e instanceof TransportError) && process.env.DEMO_DEBUG) console.error(e);
  // auth, billing and bad_request on a first request will fail the same way
  // on every later question; on a pause_turn continuation they say nothing about it.
  return { status: 'error', errorMessage: errorText(e), errorCode: e && e.code ? e.code : 'internal', fatal: !!(e && !e.continuation && (e.code === 'auth' || e.code === 'billing' || e.code === 'bad_request')),
    transient: !!(e instanceof TransportError && e.transient) };
}

// Strips engine-internal fields from a step half before it goes into a run file.
function publicHalf(agent, h) {
  const out = {
    status: h.status, startMs: h.startMs, ms: h.ms, costUsd: h.costUsd, searches: h.searches, tokens: h.tokens,
    answer: h.answer, sources: h.sources, sourcesBasis: h.sourcesBasis || (h.sources && h.sources.length ? 'returned' : 'none'),
  };
  if (h.costEstimated) out.costEstimated = true;
  // Present only when they happened: time spent waiting before retries (left
  // out of ms) and a failed first attempt at the whole question.
  if (h.retries) { out.retries = h.retries; out.retryWaitMs = h.retryWaitMs || 0; }
  if (h.failedAttempt) out.failedAttempt = h.failedAttempt;
  if (agent === 'with') {
    Object.assign(out, { outcome: h.outcome, tier: h.tier, used: h.used, filed: h.filed, refused: h.refused, gap: h.gap, why: h.why, phases: h.phases });
    if (h.exactWording !== undefined && h.tier === 'exact') out.exactWording = h.exactWording;
  } else {
    out.phases = h.phases;
    if (h.status !== 'ok') {
      out.note = h.note || (h.status === 'capped' ? 'Stopped before this question: ' + sentence(h.capMessage || 'its cap was reached')
        : 'This question failed: ' + sentence(h.errorMessage || 'the call did not finish'));
    }
  }
  return out;
}
function skippedHalf(agent, n, why) {
  const h = { status: 'capped', startMs: null, ms: 0, costUsd: 0, searches: 0, tokens: { in: 0, out: 0 }, answer: null, sources: [], sourcesBasis: 'none', phases: [] };
  if (agent === 'with') Object.assign(h, { outcome: null, tier: null, used: [], filed: [], refused: [], gap: null, why });
  else h.note = why;
  return h;
}

/* --------------------------------------------------------- agreement check */

const CHECK_SYSTEM = `You compare two answers to the same question about a US state's insurance rules. Answer A came from stored notes. Answer B came from fresh web research.
Decide whether A agrees with B on what the question asks. Treat small rounding differences and figures for adjacent years as agreeing only if B does not contradict A. Ignore wording, length and extra detail.
Return ONLY: {"agrees": true or false, "note": "one short plain sentence"}`;

async function checkAgreement(client, { question, memoryAnswer, freshAnswer }) {
  const msg = await client.messages.create({
    model: config.MODELS.helper, max_tokens: 200, system: CHECK_SYSTEM,
    messages: [{ role: 'user', content: `QUESTION: ${question}\n\nANSWER A (from memory):\n${memoryAnswer}\n\nANSWER B (fresh research):\n${freshAnswer}` }],
  }, { label: 'check' });
  const text = (msg.content || []).map((b) => (b.type === 'text' ? b.text : '')).join('');
  const j = core.extractJsonObject(text);
  if (!j || typeof j.agrees !== 'boolean') return { agrees: null, by: config.MODELS.helper, note: 'The check gave no clear verdict.' };
  return { agrees: j.agrees, by: config.MODELS.helper, note: String(j.note || '').slice(0, 240) };
}

/* ------------------------------------------------------------------ totals */

const { totalsOf } = require('./validate');

/* -------------------------------------------------------------- provenance */

function engineCommit() {
  try {
    const gitDir = path.join(REPO, '.git');
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head.slice(0, 7);
    const ref = head.slice(5).trim();
    const loose = path.join(gitDir, ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim().slice(0, 7);
    const packed = fs.readFileSync(path.join(gitDir, 'packed-refs'), 'utf8');
    const line = packed.split('\n').find((l) => l.endsWith(' ' + ref));
    return line ? line.slice(0, 7) : 'unknown';
  } catch { return 'unknown'; }
}
function pricesFor(models) {
  const perMTok = {};
  for (const m of new Set(Object.values(models))) {
    const p = config.PRICES.perMTok[m];
    if (p) perMTok[m] = { in: p.in, out: p.out, cacheRead: p.cacheRead, cacheWrite: p.cacheWrite };
  }
  return { asOf: config.PRICES.asOf, source: config.PRICES.source, searchUsd: config.PRICES.searchUsd, perMTok };
}

/* -------------------------------------------------------------- the race */

// Stores carried-over memory into a fresh tenant. `memory` is { cache, facts }
// from a previous race's done event (keepMemory: true).
async function seedTenant(tenant, memory) {
  const cache = memory && memory.cache ? JSON.parse(JSON.stringify(memory.cache)) : core.emptyCache();
  delete cache._rev;
  await core.saveCache(cache, tenant);
}

// A whole race as an async generator of the stream events in CONTRACT.md.
// Options beyond the contract: id, title, memory ({cache, facts} to start from),
// memoryNote, keepMemory (adds `memory` to the done event), gapFill, note,
// checkCapUsd, onProgress. onProgress (live mode in the browser) is called,
// as it happens, with { type: 'step_start', agent, n, question, startMs } when
// an agent begins a question and { type: 'phase', agent, n, label, text,
// refused? } for what it is doing (runStep's onStep). It only watches: the
// events, the run file and the spending are the same with or without it.
async function* runRace({ client, questions = Q.QUESTIONS, caps = {}, check = true, signal = null,
  id = null, title = null, memory = null, memoryNote = null, keepMemory = false, gapFill = config.GAP_FILL,
  note = '', checkCapUsd = config.CAPS.checkUsd, engineDirty = false, onProgress = null } = {}) {
  assertSafeDataDir();
  const progress = (info) => { if (onProgress) { try { onProgress(info); } catch { /* a listener never breaks a race */ } } };
  const capW = Number.isFinite(caps.withoutUsd) ? caps.withoutUsd : config.CAPS.raceUsdPerAgent;
  const capH = Number.isFinite(caps.withUsd) ? caps.withUsd : config.CAPS.raceUsdPerAgent;
  const tenant = newTenantId('race');
  await seedTenant(tenant, memory);
  const raceId = id || `race-${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
  const qs = questions.map((q, i) => ({ n: q.n || i + 1, text: q.text, contextId: q.contextId || Q.contextIdOf(q.text) }));
  const contexts = Q.publicContexts().filter((c) => qs.some((q) => q.contextId === c.id) || (memory && memory.facts || []).some((f) => f.contextId === c.id));
  // "live-api" only from a client whose every call goes to api.anthropic.com
  // (transport.js decides); any other address gives "rehearsal" (test data).
  const kind = ['live-api', 'rehearsal'].includes(client.kind) ? client.kind : 'mock';
  const apiHost = kind === 'mock' ? null : (client.apiHost || null);
  const recordedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const ledgerStart = (client.ledger || []).length;

  // Event queue shared by the two agents.
  const queue = [];
  let wake = null;
  const push = (ev) => { queue.push(ev); if (wake) { wake(); wake = null; } };

  const factIndex = new Map();
  for (const f of (memory && memory.facts) || []) factIndex.set(f.id, { ...f, filedAtStep: 0, usedAtSteps: [], links: [...(f.links || [])] });
  const steps = qs.map((q) => ({ n: q.n, without: null, with: null, check: null }));
  const halves = { without: new Map(), with: new Map() };
  const waiters = new Map();
  const ready = (n) => { if (!waiters.has(n)) { let r; const p = new Promise((res) => { r = res; }); waiters.set(n, { p, r, count: 0 }); } return waiters.get(n); };
  const settle = (n) => { const w = ready(n); w.count++; if (w.count === 2) w.r(); };

  push({ event: 'start', data: { raceId, caps: { withoutUsd: capW, withUsd: capH }, questions: Q.publicQuestions(qs), contexts, kind } });

  async function agentLoop(agent) {
    const g = guardedClient(client, { capLeft: () => (agent === 'with' ? capH : capW), signal });
    const t0 = g.now();
    let stopped = null;
    for (const q of qs) {
      let half;
      if (stopped) {
        half = skippedHalf(agent, q.n, stopped.why);
        if (stopped.reason !== 'capped') half.status = 'error';
      } else if (signal && signal.aborted) {
        stopped = { reason: 'aborted', why: 'Not run: the run was stopped.' };
        push({ event: 'stopped', data: { agent, reason: 'aborted' } });
        half = skippedHalf(agent, q.n, stopped.why); half.status = 'error';
      } else {
        const startMs = msRound(g.now() - t0);
        progress({ type: 'step_start', agent, n: q.n, question: q.text, startMs });
        const onStep = onProgress ? (info) => progress({ type: 'phase', agent, n: q.n, ...info }) : null;
        const h = await runStep({ agent, question: q.text, n: q.n, client: g, tenant, capLeftUsd: agent === 'with' ? capH : capW, signal, factIndex, gapFill, onStep });
        h.startMs = startMs;
        if (h.status === 'capped') {
          stopped = { reason: 'capped', why: `Not run: this agent had reached its ${usd(agent === 'with' ? capH : capW)} cap.` };
          push({ event: 'stopped', data: { agent, reason: 'capped' } });
        } else if (h.stopped) {
          stopped = { reason: 'aborted', why: 'Not run: the run was stopped.' };
          push({ event: 'stopped', data: { agent, reason: 'aborted' } });
        } else if (h.status === 'error' && h.fatal) {
          stopped = { reason: 'error', why: 'Not run: this agent stopped after an error the API will not recover from.' };
          push({ event: 'stopped', data: { agent, reason: 'error' } });
        }
        half = h;
      }
      if (agent === 'with' && half.newFacts) {
        for (const f of half.newFacts) { factIndex.set(f.id, f); push({ event: 'fact', data: { ...f } }); }
        for (const id of half.used || []) {
          const f = factIndex.get(id);
          if (f && !f.usedAtSteps.includes(q.n)) f.usedAtSteps.push(q.n);
          if (f) for (const other of half.used) if (other !== id && !f.links.includes(other)) f.links.push(other);
        }
      }
      const pub = publicHalf(agent, half);
      halves[agent].set(q.n, pub);
      steps.find((s) => s.n === q.n)[agent] = pub;
      push({ event: 'step', data: { n: q.n, agent, ...pub } });
      settle(q.n);
    }
  }

  let checkSpent = 0;
  async function checkLoop() {
    if (!check) return;
    for (const q of qs) {
      await ready(q.n).p;
      const w = halves.with.get(q.n); const wo = halves.without.get(q.n);
      if (!w || w.status !== 'ok' || !['on_file', 'half_on_file'].includes(w.outcome)) continue;
      if (!wo || wo.status !== 'ok' || !wo.answer) continue;
      if (signal && signal.aborted) return;
      const worst = worstCaseUsd('helper', config.MODELS.helper);
      if (checkSpent + worst > checkCapUsd) continue;
      const before = (client.ledger || []).length;
      let c;
      try {
        c = await checkAgreement(client, { question: q.text, memoryAnswer: w.answer, freshAnswer: wo.answer });
      } catch (e) {
        // The page shows this note: plain words, never the raw API text (that
        // stays in the ledger and in record.js's diagnostics).
        const busy = e instanceof TransportError && (e.code === 'rate_limited' || e.status === 529 || e.status === 503 || e.apiType === 'overloaded_error' || e.transient);
        c = { agrees: null, by: config.MODELS.helper, note: busy ? 'The check could not be run because the API was busy.' : 'The check could not be run because its API call failed.' };
      }
      const rows = (client.ledger || []).slice(before).filter((r) => r.label === 'check');
      const cost = rows.reduce((s, r) => s + rowCost(r), 0);
      checkSpent += cost;
      c.costUsd = round(cost, 6);
      steps.find((s) => s.n === q.n).check = c;
      push({ event: 'check', data: { n: q.n, ...c } });
    }
  }

  const all = Promise.all([agentLoop('without'), agentLoop('with'), checkLoop()]).then(
    () => push({ event: '__end' }),
    (e) => push({ event: '__fail', error: e }),
  );

  // If the caller stops reading (break, return, or a dropped connection),
  // the agents finish their current call and the temp tenant is removed.
  let finished = false;
  try {
    for (;;) {
      if (!queue.length) await new Promise((r) => { wake = r; });
      const ev = queue.shift();
      if (ev.event === '__end') break;
      if (ev.event === '__fail') throw ev.error;
      yield ev;
    }
    await all;
    finished = true;
  } finally {
    if (!finished) all.finally(() => removeTenant(tenant));
  }

  const facts = [...factIndex.values()];
  const rows = (client.ledger || []).slice(ledgerStart);
  const apiIds = new Set();
  if (kind !== 'mock') for (const r of rows) for (const m of r.messageIds || []) apiIds.add(m);
  const aborted = !!(signal && signal.aborted);
  const runFile = {
    schema: 1,
    id: raceId,
    title: title || (memory ? 'Second day: memory carried over' : 'First day: memory starts empty'),
    provenance: {
      kind,
      recordedAt,
      models: { ...config.MODELS },
      prices: pricesFor(config.MODELS),
      apiMessageCount: apiIds.size,
      ...(apiHost ? { apiHost } : {}),
      engineCommit: engineCommit(),
      ...(engineDirty ? { engineDirty: true } : {}),
      memoryAtStart: memoryNote || (memory ? 'carried over' : 'empty'),
      gapFill,
      note: [note, kind === 'mock' ? 'Test data: a scripted stand-in answered these questions.' : '',
        kind === 'rehearsal' ? `Rehearsal: recorded through ${apiHost || 'an address other than api.anthropic.com'}, not api.anthropic.com, so every number here is test data.` : '',
        `Agreement checks cost ${usd(checkSpent)} in total and are counted for neither agent.`,
        aborted ? 'The run was stopped before it finished.' : ''].filter(Boolean).join(' '),
    },
    caps: { withoutUsd: capW, withUsd: capH },
    notice: NOTICE,
    contexts,
    questions: Q.publicQuestions(qs),
    steps,
    facts,
    totals: totalsOf(steps, facts, qs),
  };
  const done = { totals: runFile.totals, runFile };
  if (keepMemory) done.memory = { cache: await core.loadCache(tenant), facts };
  await removeTenant(tenant);
  yield { event: 'done', data: done };
}

/* -------------------------------------------------------------------- ask */

const FACT_ID = /^[A-Za-z0-9_-]{1,40}$/;
// Visitor-supplied facts are untrusted: keep only well-formed ones for known
// contexts, capped in number and length.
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

// Answers already on file: the With Habitat answers of an earlier run, in the
// form core.js keeps them for exact repeats (its L0 index). Only steps that
// were answered, are not time-sensitive, and whose facts are all still on
// file are kept; core keeps no entry for an answer with no facts behind it.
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

// With no model, facts on file can only be shown as related, never as an
// answer. A fact is related when it shares at least one of the question's
// words other than the state's name, and carries at least RELATED_FLOOR of
// those words. At most RELATED_MAX, best first.
const RELATED_FLOOR = 0.25;
const RELATED_MAX = 3;
function relatedFacts(question, liveFacts, want, contextId) {
  const c = Q.CONTEXTS.find((x) => x.id === contextId);
  const named = c && c.rule ? (String(question).match(c.rule) || [''])[0] : '';
  const skip = new Set(core.toks(named + ' ' + Q.labelOf(contextId) + ' ' + (c && c.abbr ? c.abbr : '')));
  const words = [...new Set(core.toks(question))].filter((w) => !skip.has(w));
  if (!words.length) return [];
  const scored = [];
  liveFacts.forEach((f, i) => {
    if (core.skey(f.context) !== want) return;
    const ft = new Set(core.toks(f.claim));
    const hit = words.filter((w) => ft.has(w)).length;
    if (hit >= 1 && hit / words.length >= RELATED_FLOOR) scored.push({ f, hit, i });
  });
  scored.sort((a, b) => b.hit - a.hit || a.i - b.i);
  return scored.slice(0, RELATED_MAX).map((x) => x.f);
}

// A typed question against existing facts. Never writes shared state: it
// builds a throwaway tenant from baseFacts plus sessionFacts and deletes it.
// baseRun (optional) is the recorded run the facts come from: its answers
// make exact repeats possible, with or without a model.
// signal and onStep (optional) are passed to runStep: a stop before the next
// call, and what the With Habitat agent is doing as it happens.
async function ask({ question, baseFacts = null, baseRun = null, sessionFacts = [], client = null, allowResearch = false, capLeftUsd = config.LIMITS.askCapUsd, gapFill = config.GAP_FILL, signal = null, onStep = null }) {
  assertSafeDataDir();
  const q = String(question || '').replace(/\s+/g, ' ').trim();
  const contextId = core.contextOf(q, Q.SCOPE_TABLE);
  const unlisted = contextId === Q.SCOPE_TABLE.fallback;
  const live = !!client && allowResearch && capLeftUsd > 0;
  const empty = { outcome: null, tier: null, answer: null, sources: [], sourcesBasis: 'none', used: [], filed: [], refused: [], related: [], gap: null, ms: 0, costUsd: 0, searches: 0, researched: false, liveAvailable: !!client, facts: [], contextId };
  const t0 = performance.now();
  const took = () => msRound(performance.now() - t0);

  if (unlisted) {
    // The same sentence as below, so the server can replace it with its own reason (budget, limit).
    const offU = client ? 'Live research is not available for this question right now, so nothing was looked up.' : 'Live research is off on this server, so nothing was looked up.';
    if (!live) return { ...empty, why: whyOf({ unlisted: true, twoStates: Q.statesNamed(q).length > 1, researched: false, contextId }) + ' ' + offU, ms: took() };
    const h = await runStep({ agent: 'with', question: q, n: 1, client, tenant: null, capLeftUsd, noMemory: true, signal, onStep });
    return { ...empty, ...pickAsk(h), researched: h.status === 'ok', facts: [] };
  }

  const base = Array.isArray(baseFacts) ? baseFacts : (baseRun && Array.isArray(baseRun.facts) ? baseRun.facts : []);
  const facts = sanitizeFacts(base, 'base').concat(sanitizeFacts(sessionFacts, 'session'));
  const byId = new Map();
  for (const f of facts) if (!byId.has(f.id)) byId.set(f.id, f);
  const tenant = newTenantId('ask');
  const cache = core.emptyCache();
  cache.facts = [...byId.values()].map(coreFact);
  cache.answers = answersFromRun(baseRun, new Set(byId.keys()));
  await core.saveCache(cache, tenant);
  try {
    if (live) {
      const factIndex = new Map([...byId.values()].map((f) => [f.id, f]));
      const h = await runStep({ agent: 'with', question: q, n: 1, client, tenant, capLeftUsd, factIndex, gapFill, signal, onStep });
      const researched = (h._rows || []).some((r) => r.label === 'research' || r.label === 'gap-fill');
      const newFacts = (h.newFacts || []).map((f) => ({ ...f, filedAtStep: null }));
      return { ...empty, ...pickAsk(h), researched, facts: newFacts };
    }
    // No model calls at all: only what code can decide.
    const R = { ...core.RETRIEVAL_DEFAULTS };
    const live2 = cache.facts.filter(core.usable);
    const want = core.skey(core.ctx(q, Q.SCOPE_TABLE));
    const off = client ? 'Live research is not available for this question right now, so nothing was looked up.' : 'Live research is off on this server, so nothing was looked up.';
    // 1. The latest figure: memory is skipped on purpose, as in the race.
    if (core.TIMEY.test(q)) return { ...empty, outcome: 'fresh_only', why: whyOf({ outcome: 'fresh_only', contextId, researched: false }) + ' ' + off, ms: took() };
    // 2. The same question answered before: core's own exact-repeat match.
    const ex = core.l0Match(cache, q, want, R.aliases);
    if (ex) {
      const used = ex.ids.filter((id) => byId.has(id));
      return {
        ...empty, outcome: 'on_file', tier: 'exact', answer: ex.answer, used,
        sources: dedupeSources(used.map((id) => byId.get(id).source)), sourcesBasis: 'memory',
        exactWording: ex.qn === core.norm(q),
        why: whyOf({ outcome: 'on_file', tier: 'exact', used, contextId, exactWording: ex.qn === core.norm(q) }), ms: took(),
      };
    }
    // 3. Anything else is never "on file": no model checked it.
    const refused = refusedFor(q, live2, want, R);
    const related = relatedFacts(q, live2, want, contextId).map((f) => {
      const v = byId.get(f.id);
      return { factId: f.id, contextId: v.contextId, claim: v.claim, source: v.source };
    });
    if (related.length) {
      return { ...empty, outcome: 'unchecked', tier: 'lookup', related, refused, why: whyOf({ outcome: 'unchecked', related, contextId }) + ' ' + off, ms: took() };
    }
    if (refused.length) return { ...empty, outcome: 'not_reused', refused, why: whyOf({ outcome: 'not_reused', refused, contextId, researched: false }) + ' ' + off, ms: took() };
    const hadFacts = live2.some((f) => core.skey(f.context) === want);
    return { ...empty, why: whyOf({ outcome: null, contextId, researched: false, hadFacts }) + ' ' + off, ms: took() };
  } finally {
    await removeTenant(tenant);
  }
}
function pickAsk(h) {
  return {
    status: h.status, outcome: h.outcome, tier: h.tier, answer: h.answer, sources: h.sources, sourcesBasis: h.sourcesBasis || 'none', used: h.used || [], filed: h.filed || [],
    refused: h.refused || [], gap: h.gap || null, why: h.why, ms: h.ms, costUsd: h.costUsd, searches: h.searches, phases: h.phases,
    ...(h.costEstimated ? { costEstimated: true } : {}),
    ...(h.tier === 'exact' && h.exactWording !== undefined ? { exactWording: h.exactWording } : {}),
  };
}

module.exports = {
  runStep, runRace, ask, totalsOf,
  // helpers for the recorder, the server and tests
  NOTICE, refusedFor, relatedFacts, answersFromRun, coreFact, whyOf, phaseLabelOf, checkAgreement, sanitizeFacts, engineCommit, assertSafeDataDir,
  CapError, core,
};
  } };

  // ---- demo/questions.js, unchanged ----
  MODULES["demo/questions.js"] = { file: "/habitat/demo/questions.js", dir: "/habitat/demo", requires: {}, fn: function (exports, require, module, __filename, __dirname, process) {
// The question sets "claims-handling deadlines by state" (a first day and a
// second day) and their scope table. Insurance is regulated state by state:
// the same question has a different answer in Texas and in California, so
// the context is the US state the question names. One context for each of
// the 50 states and the District of Columbia; a question that names no state
// is "unlisted" (memory is not read for it and nothing is filed).
//
// Every answer in a recording is what an AI agent found on the public web,
// shown with its source. Nothing here is legal advice and no lawyer has
// reviewed any of it (engine.NOTICE is written into every run file).
//
// How a question is filed (statesNamed and contextIdOf below, and the same
// rule as regexes in SCOPE_TABLE for core.js):
// - a full state name in any case ("texas", "New York");
// - a two-letter abbreviation only in capitals and only as a whole word
//   ("TX", "CA"; "ca" or "Tx" are not states);
// - the abbreviations that are also English words (IN, OR, ME, OK, OH, HI,
//   LA, PA, MA, AL, DE, CO, ID, MO) count only when no full state name is in
//   the text, the text has at least one lower-case letter, and they are not
//   its first word: "OH, WHAT ARE THE LIMITS IN GEORGIA?" is about Georgia
//   only, and "IS IT OK" in capitals, or "HI there", names no state;
// - "West Virginia" is not Virginia; "Washington, D.C.", "Washington DC",
//   "D.C." and "DC" are the District of Columbia, not Washington state;
//   "New York City" is New York;
// - a question that names two or more states is filed under none of them
//   ("unlisted"): memory is not read for it, so a Texas rule is never served
//   for a question that also names California. statesNamed(text) returns
//   every state named, in order, so code can say which states it named.
//
// The keyword search (core.js selectCandidates and bm25) decides what memory
// can even offer. A stored fact is a candidate for a question only if it
// shares enough stemmed words with it: at least 15% of the question's words
// to be considered at all, and 25% for one fact (or 40% for two) to be
// trusted. The context filter then sets aside every pooled fact from another
// state, in code, before any model sees it (`blocked`; engine.refusedFor
// lists the ones that carry 15% of the question's words). Words that matter
// here, after core's stemmer: "acknowledge", "acknowledges" and
// "acknowledged" are one word, but "acknowledgment" is another; "deny" and
// "denies" are one word, "denied" and "denial" are others; "pay" is not
// "payment" or "paid"; "accept" and "accepting" are one word, "acceptance" is
// another; "days" is "day"; "business" and "calendar" stay as they are.
// config.BUSINESS_CONTEXT asks research to word every fact with the plain
// verbs these questions use, to name the state in full, to give the number
// with its unit and to name the statute or regulation.
//
// The first day (QUESTIONS). What code decides (checked offline against the
// real core.js by demo/test/engine-questions.test.js, with several plausible
// wordings of each fact, so these hold on any run):
// - step 3 repeats step 1 word for word: served as an exact repeat, no model
//   call, provided step 1 filed at least one fact.
// - step 4 is step 1's words about Florida. Every Texas claims fact filed by
//   steps 1 and 2 is a candidate by its words and is set aside by the context
//   filter (blocked > 0, listed in `refused`): the wrong-state moment. It
//   comes first, and with Florida, on purpose: Florida's deadline (7 days) is
//   not Texas's (15 days), so a viewer sees that reusing the Texas rule would
//   have given a wrong number. California's deadline is also 15 days, so a
//   California lookalike first would look harmless.
// - step 7 asks the same for California: the Texas and the Florida facts are
//   both set aside (two other states).
// - step 9 asks for New York's "current" deadline, so the time-sensitive rule
//   sends it to research without reading memory: laws change, and a question
//   about the current rule is never answered from what was filed before.
//   ("Latest" was dropped: it can be read as "the last possible day".)
// - steps 5, 6, 8, 10 and 11 reach the gate with the facts they need as
//   candidates (5: the Texas acknowledge fact, reworded; 6: the Texas
//   acknowledge and accept-or-reject facts together; 8: the Texas
//   accept-or-reject fact, with the pay deadline not on file; 10: the
//   California acknowledge fact filed by step 7, reworded; 11: the Texas pay
//   fact filed by the partial hit in step 8).
// - step 12 names a new state (Ohio) on a topic no claims fact shares, so
//   nothing is set aside and it is researched.
//
// What depends on a live model and cannot be guaranteed before a real run:
// - whether the gate says full (steps 5, 6, 10, 11), partial (step 8) or none
//   (step 2, where the fact on file for Texas is about something else);
// - what facts research files, and in what words. Step 4 shows "not reused"
//   only if steps 1 and 2 filed a Texas claims fact (any such fact shares
//   "claim" and "insurer" with it); if step 1's research also filed the
//   accept-or-reject deadline, step 2 can come out "on file";
// - step 8 shows "half on file" only if step 2's research did not already
//   file the pay deadline (if it did, the gate may say full: "on file");
// - step 11 serves the pay deadline only if step 8 filed it;
// - a fact worded with "acknowledgment" but not "acknowledge", or with
//   "payment" but not "pay", shares fewer words with the questions and can
//   fall below the floor;
// - step 12 stays "went out" only if no claims fact uses the words minimum,
//   auto, liability or limit;
// - whether the memory answers agree with fresh research.
// record.js warns when an intended outcome did not occur.
//
// The recorded days (RECORD_SETS, what demo/record.js records): forty
// questions a day, enough to dig into. Each day's twelve come first, word for
// word and in order (the live mode and the tests of the twelve keep using
// SETS), then 28 more. A claims team runs several agents: an intake agent asks
// each claim's acknowledge deadline, a coverage agent the accept-or-reject
// deadline, a payments agent the pay deadline, an auto agent the minimum
// liability limits, and people and other agents ask the same rules in their
// own words. Many claims come from the same state, so the same few rules come
// back all day: word for word when the same agent asks again (agents run from
// templates), in other words when someone else asks. Claims come mostly from
// Texas, Florida and California, fewer from New York and Ohio; Illinois,
// Pennsylvania and Arizona appear on the first day and Georgia on the second.
// It is the deadlines-and-limits part of a claims desk's day, not all of it,
// and every rewording keeps the rule's own verb (acknowledge, accept or
// reject, pay), so it does not show that the lookup handles free paraphrase.
// No question carries a wrong premise, which would invite the two agents to
// answer it differently. A question that names a unit of days names the one
// the rule uses (California counts calendar days to accept or deny a claim,
// so steps 16 and 34 of the first day ask for calendar days; the tests check
// each one against the stand-in's answer). Florida's 60 days to pay or deny
// are for property insurance claims and run from notice of the claim
// (627.70131(7)(a)), so its pay-or-deny questions name a property claim, and
// first-day step 30 (second-day 13) asks "to acknowledge a claim, and to pay
// or deny it", not "and then". The combined questions keep "a claim": with
// "property" in them the page's browser lookup (public/demo/lib/recall.js)
// gives only the pay-or-deny fact and drops the acknowledge one.
// `kind` (on each question) says what it is in that day:
// - The first day (QUESTIONS_FULL): new 3 (steps 1, 2, 12), lookalike 10 (4,
//   7, 14, 16, 17, 20, 24, 27, 29, 33), repeat 9 (3, 13, 15, 19, 22, 31, 32,
//   34, 37), reworded 9, assembled 5 (two or three rules on file combined:
//   6, 25, 28, 30, 35), half on file 2 (8, 23) and time-sensitive 2 (9, 26).
//   By state: Texas 12, Florida 8, California 8, New York 4, Ohio 3,
//   Illinois 2, Pennsylvania 2, Arizona 1. 15 researched (13 rules new to
//   their state, 2 time-sensitive), 2 half on file, 23 on file.
// - The second day (QUESTIONS_DAY2_FULL), the same team the next day: new 2
//   (5, 9), lookalike 4 (11; 16, Georgia's acknowledge deadline; 22, New
//   York's auto limits; 27, step 5 about Texas), repeat 11, reworded 21,
//   assembled 2. By state: Texas 10, Florida 7, California 7, New York 4,
//   Georgia 4, Ohio 3, Illinois 2, Pennsylvania 2, Arizona 1. 6 researched,
//   34 on file.
// Why 10 of the first day's 13 researched questions are lookalikes: once the
// brain holds a rule for Texas, Florida and California, the same rule asked
// for another state shares the words insurer, claim and days (and acknowledge
// or pay) with theirs, so the context filter sets those facts aside in code.
// A question is "new" here only when nothing from another state matches it.
// Code decides that split, not the list.
//
// What code decides for the recorded days (checked offline against the real
// core.js by demo/test/engine-questions.test.js, walking both days in order
// with three wordings of every fact: the first real recording's own wording,
// the stand-in's and one more, demo/test/fixtures/recorded-day-facts.js):
// - each question names one state and is filed under it; only steps 9 and
//   26 of the first day trip the time-sensitive rule;
// - each repeat is word for word an earlier first-day step that stored an
//   answer, and is served with no model call; no other question of either day
//   has the content words of an earlier one, so none becomes an exact repeat
//   by accident (the second day's twelve included, after a forty-question
//   first day);
// - each reworded, assembled and half-on-file step reaches the gate with the
//   facts it needs as candidates, and only with its own state's facts;
// - each lookalike sets aside the other states' facts that match its words
//   (Florida's pay-or-deny question sets aside the Texas pay deadline; Texas's
//   auto limits set aside Ohio's), and the new questions set nothing aside;
// - the rule each researched step asks for is not on file for its state yet;
// - the first day files nothing for Georgia and nothing about uninsured
//   motorist coverage, so the second day's steps 5 and 9 still set nothing
//   aside and step 11 still sets aside the Ohio limits;
// - no fact filed supersedes another (no two facts of one state are close
//   enough in words while their figures differ).
// What depends on the live model:
// - the gate. The first real recording's gate called the Texas acknowledge
//   fact a partial answer to step 2 (half on file, where went out was
//   meant). The lookalikes whose state already has facts on file can do the
//   same (first day 14, 16, 27, 29; second day 22): cheaper than intended;
// - what research files: step 23 is half on file only if step 16's research
//   did not also file California's pay deadline (if it did, it is on file);
//   a time-sensitive answer that marks its fact "never" files nothing, and
//   then a later question on that rule is researched;
// - the second day's step 9 is "went out" only if no other state's fact uses
//   the words drivers, carry, uninsured, motorist or coverage: a Texas limits
//   fact worded "Texas drivers must carry ... coverage" would be set aside
//   ("not reused", at the same cost);
// - whether the memory answers agree with fresh research: 59 memory answers
//   over two days, against 16 in the first recording (one disagreed).

// [abbreviation, full name] for the 50 states and the District of Columbia.
const STATE_LIST = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'],
  ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'],
  ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
  ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
  ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
];

// Two-letter abbreviations that are also English words, or are often used
// as one in capitals ("OK", "claim ID", "OH,").
const WORD_ABBRS = new Set(['IN', 'OR', 'ME', 'OK', 'OH', 'HI', 'LA', 'PA', 'MA', 'AL', 'DE', 'CO', 'ID', 'MO']);

// The regex sources for one state's mention, used with no flags. Plain regex
// syntax, so the browser can use them.
// - nameSource: the full name in any case (each letter is an [Xx] class, so
//   no `i` flag is needed), and for the District of Columbia also
//   "Washington, D.C." and "D.C.".
// - abbrSource: the abbreviation, in capitals and as a whole word. For the
//   English-word ones, only when something with a letter or digit comes
//   before it (not the first word) and the text has a lower-case letter
//   somewhere (not a question typed in capitals). statesNamed also drops
//   them when a full state name is in the text.
const anyCase = (s) => s.split('').map((ch) => (/[A-Za-z]/.test(ch) ? '[' + ch.toUpperCase() + ch.toLowerCase() + ']' : ch === ' ' ? '\\s+' : ch)).join('');
const asWord = (s) => '(?<![A-Za-z0-9])' + s + '(?![A-Za-z0-9])';
function stateNameSource(abbr, name) {
  const dcAfter = ',?\\s*[Dd]\\.?\\s*[Cc](?![A-Za-z0-9])\\.?';
  if (abbr === 'DC') return '(?:' + ['(?<![A-Za-z0-9])' + anyCase('Washington') + dcAfter, asWord(anyCase(name)), '(?<![A-Za-z0-9])D\\.\\s?C(?![A-Za-z0-9])\\.?'].join('|') + ')';
  if (abbr === 'WA') return '(?:' + asWord(anyCase(name)) + '(?!' + dcAfter + '))';
  if (abbr === 'VA') return '(?:(?<!' + anyCase('West') + '\\s+)' + asWord(anyCase(name)) + ')';
  return '(?:' + asWord(anyCase(name)) + ')';
}
function stateAbbrSource(abbr) {
  if (!WORD_ABBRS.has(abbr)) return '(?:' + asWord(abbr) + ')';
  return '(?:(?<=[A-Za-z0-9][\\s\\S]*)' + asWord(abbr) + '(?:(?<=[a-z][\\s\\S]*)|(?=[\\s\\S]*[a-z])))';
}

const CONTEXTS = STATE_LIST.map(([abbr, name]) => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, '_'),
  label: name,
  abbr,
  nameSource: stateNameSource(abbr, name),
  abbrSource: stateAbbrSource(abbr),
  abbrKind: WORD_ABBRS.has(abbr) ? 'word' : 'plain',
  // Matches a mention of this state (its name or its abbreviation) anywhere
  // in the text. Which mentions count is decided by statesNamed.
  rule: new RegExp('(?:' + stateNameSource(abbr, name) + '|' + stateAbbrSource(abbr) + ')'),
}));
const UNLISTED = { id: 'unlisted', label: 'a question that names no state' };

// Every state named in the text, in the order they first appear: full
// names, plain abbreviations, and the English-word abbreviations only when
// no full name is in the text. Overlapping mentions ("Washington, D.C." also
// contains "D.C.") count once, as the longer one.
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

// core.js takes the first rule that matches, in table order. Each state's
// rule here matches only when statesNamed(text) is exactly that one state:
// - a full name is in the text, this state is named (by name or plain
//   abbreviation), and every full name and plain abbreviation is its own;
// - or no full name is in the text, this state's abbreviation counts, and
//   every abbreviation that counts is its own.
// A question naming two states matches no rule and falls back to
// "unlisted". So core's contextOf always agrees with contextIdOf (checked by
// the tests). SCOPE_PARTS names the long alternations every rule repeats, so
// demo/build-recall.js can store them once.
const SCOPE_PARTS = {
  NAMES: CONTEXTS.map((c) => c.nameSource).join('|'),
  PLAIN: CONTEXTS.filter((c) => c.abbrKind === 'plain').map((c) => c.abbrSource).join('|'),
  ABBRS: CONTEXTS.map((c) => c.abbrSource).join('|'),
};
function onlyStateSource(c) {
  const only = (all, one) => '(?=(?:(?!(?:' + all + '))[\\s\\S]|' + one + ')*$)';
  const own = c.abbrKind === 'plain' ? c.nameSource + '|' + c.abbrSource : c.nameSource;
  return '^(?:(?=[\\s\\S]*?(?:' + SCOPE_PARTS.NAMES + '))(?=[\\s\\S]*?(?:' + own + '))' + only(SCOPE_PARTS.NAMES + '|' + SCOPE_PARTS.PLAIN, '(?:' + own + ')')
    + '|(?![\\s\\S]*?(?:' + SCOPE_PARTS.NAMES + '))(?=[\\s\\S]*?' + c.abbrSource + ')' + only(SCOPE_PARTS.ABBRS, c.abbrSource) + ')';
}
const SCOPE_TABLE = {
  jurisdiction: 'US',
  scopes: CONTEXTS.map((c) => c.id).concat(UNLISTED.id),
  rules: CONTEXTS.map((c) => [new RegExp(onlyStateSource(c)), c.id]),
  fallback: UNLISTED.id,
};

const QUESTIONS = [
  { n: 1, text: 'How many days does a Texas insurer have to acknowledge a claim?', contextId: 'texas', intended: 'went_out' },
  { n: 2, text: 'How many business days does a Texas insurer have to accept or reject a claim?', contextId: 'texas', intended: 'went_out', note: 'the Texas acknowledge fact is on file but does not answer it' },
  { n: 3, text: 'How many days does a Texas insurer have to acknowledge a claim?', contextId: 'texas', intended: 'on_file', note: 'exact repeat of step 1' },
  { n: 4, text: 'How many days does a Florida insurer have to acknowledge a claim?', contextId: 'florida', intended: 'not_reused', note: 'step 1 about Florida: the Texas facts are the lookalikes, and the Florida number differs' },
  { n: 5, text: 'What is the deadline for a Texas insurer to acknowledge a claim?', contextId: 'texas', intended: 'on_file', note: 'reworded; through the gate' },
  { n: 6, text: 'How many days does a Texas insurer have to acknowledge a claim, and to accept or reject it?', contextId: 'texas', intended: 'on_file', note: 'assembled from two facts' },
  { n: 7, text: 'How many days does a California insurer have to acknowledge a claim?', contextId: 'california', intended: 'not_reused', note: 'the Texas and Florida facts are set aside' },
  { n: 8, text: 'How many business days does a Texas insurer have to accept or reject a claim, and then to pay it?', contextId: 'texas', intended: 'half_on_file', note: 'accept or reject on file, pay not' },
  { n: 9, text: "What is New York's current deadline for an insurer to accept or reject a claim?", contextId: 'new_york', intended: 'fresh_only' },
  { n: 10, text: 'What is the deadline for a California insurer to acknowledge a claim?', contextId: 'california', intended: 'on_file', note: 'step 7 reworded; through the gate' },
  { n: 11, text: 'How many business days does a Texas insurer have to pay a claim after accepting it?', contextId: 'texas', intended: 'on_file', note: 'from the fact filed in step 8' },
  { n: 12, text: 'What are the minimum auto liability limits in Ohio?', contextId: 'ohio', intended: 'went_out', note: 'a new state' },
];

// The second day (QUESTIONS_DAY2): a DIFFERENT set of twelve questions, asked
// with the first day's memory carried over. What a claims team asks the next
// day is partly the same questions again, partly the same rules in other
// words, and partly new. Checked offline against the real core.js by
// demo/test/engine-questions.test.js:
// - 4 word-for-word repeats of first-day questions (`repeats` names the
//   first-day step): core's exact-repeat index serves them with no model
//   call, provided that first-day step filed at least one fact.
// - 5 reworded or recombined questions whose answers were filed on the first
//   day (`needs` says which facts). None has the same content words as any
//   first-day question, so none can be an exact repeat; each reaches the gate
//   with the facts it needs as candidates, for several wordings of each fact.
//   Step 8 needs the New York fact that the first day's time-sensitive step
//   filed: "current" skipped memory, but what it found was still filed for
//   the ordinary questions after it. Steps 8 and 12 also set aside the other
//   states' facts that match their words, and memory still answers.
//   Whether the gate says full is up to the model.
// - 2 new questions that must be researched (step 5, Georgia adjuster
//   continuing education; step 9, Ohio uninsured motorist coverage): no other
//   state's fact shares enough of their words, so the context filter sets
//   nothing aside (went_out, if the gate says the facts on file do not
//   answer them; step 9's gate sees the Ohio liability fact).
// - 1 wrong-state lookalike (step 11, Georgia auto liability limits): the
//   Ohio liability fact is set aside by the context filter in code
//   (blocked > 0).
// No second-day question asks for the latest rule.
// What depends on a live model, beyond the first day's list: step 8 is on
// file only if the first day's step 9 filed a New York accept-or-reject fact
// that was not marked "never" (core does not store those); step 9 is "went
// out" only if the gate says the Ohio liability fact does not answer it.
const QUESTIONS_DAY2 = [
  { n: 1, text: 'How many days does a Texas insurer have to acknowledge a claim?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 1 },
  { n: 2, text: 'When must a Texas insurer acknowledge a claim?', contextId: 'texas', intended: 'on_file', kind: 'reworded', needs: 'the Texas acknowledge deadline' },
  { n: 3, text: 'How many days does a California insurer have to acknowledge a claim?', contextId: 'california', intended: 'on_file', kind: 'repeat', repeats: 7 },
  { n: 4, text: 'How long does a Florida insurer have to acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida acknowledge deadline' },
  { n: 5, text: 'How many hours of continuing education does a licensed adjuster need in Georgia?', contextId: 'georgia', intended: 'went_out', kind: 'new' },
  { n: 6, text: 'How many business days does a Texas insurer have to accept or reject a claim?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 2 },
  { n: 7, text: 'What are the Texas deadlines to accept or reject a claim and to pay it?', contextId: 'texas', intended: 'on_file', kind: 'reworded', needs: 'the Texas accept-or-reject and pay deadlines' },
  { n: 8, text: 'How many business days does a New York insurer have to accept or reject a claim?', contextId: 'new_york', intended: 'on_file', kind: 'reworded', needs: 'the New York accept-or-reject deadline filed by the first-day time-sensitive step' },
  { n: 9, text: 'Do drivers in Ohio have to carry uninsured motorist coverage?', contextId: 'ohio', intended: 'went_out', kind: 'new' },
  { n: 10, text: 'What are the minimum auto liability limits in Ohio?', contextId: 'ohio', intended: 'on_file', kind: 'repeat', repeats: 12 },
  { n: 11, text: 'What are the minimum auto liability limits in Georgia?', contextId: 'georgia', intended: 'not_reused', kind: 'lookalike', note: 'the Ohio liability fact is the lookalike' },
  { n: 12, text: 'When must a California insurer acknowledge a claim?', contextId: 'california', intended: 'on_file', kind: 'reworded', needs: 'the California acknowledge deadline' },
];
const SETS = { cold: QUESTIONS, warm: QUESTIONS_DAY2 };

// The recorded workload (RECORD_SETS): forty questions a day. Each day's
// twelve come first, word for word and in order, then 28 more. The header
// comment above explains the mix. `kind` says what each question is in the
// claims team's day: new (a rule researched with nothing from another state
// set aside), lookalike (a rule researched while another state's matching
// facts are set aside), repeat (word for word an earlier first-day
// question), reworded, assembled (two or more rules on file, combined), half
// (one part on file, one part not) and time-sensitive.
const DAY1_KINDS = {
  1: 'new', 2: 'new', 3: 'repeat', 4: 'lookalike', 5: 'reworded', 6: 'assembled',
  7: 'lookalike', 8: 'half', 9: 'time-sensitive', 10: 'reworded', 11: 'reworded', 12: 'new',
};
const QUESTIONS_FULL = QUESTIONS.map((q) => ({ ...q, kind: DAY1_KINDS[q.n], ...(q.n === 3 ? { repeats: 1 } : {}) })).concat([
  { n: 13, text: 'How many days does a Florida insurer have to acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'repeat', repeats: 4 },
  { n: 14, text: 'How many days does a Florida insurer have to pay or deny a property claim?', contextId: 'florida', intended: 'not_reused', kind: 'lookalike', note: 'a rule Florida does not have on file yet: the Texas pay fact matches its words and is set aside' },
  { n: 15, text: 'How many business days does a Texas insurer have to accept or reject a claim?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 2 },
  { n: 16, text: 'How many calendar days does a California insurer have to accept or reject a claim?', contextId: 'california', intended: 'not_reused', kind: 'lookalike', note: 'step 2 about California: the Texas and New York accept-or-reject facts are set aside' },
  { n: 17, text: 'What are the minimum auto liability limits in Texas?', contextId: 'texas', intended: 'not_reused', kind: 'lookalike', note: 'step 12 about Texas: the Ohio limits are set aside' },
  { n: 18, text: 'What is the deadline for a New York insurer to accept or reject a claim?', contextId: 'new_york', intended: 'on_file', kind: 'reworded', needs: 'the New York accept-or-reject deadline filed by the time-sensitive step 9' },
  { n: 19, text: 'How many days does a California insurer have to acknowledge a claim?', contextId: 'california', intended: 'on_file', kind: 'repeat', repeats: 7 },
  { n: 20, text: 'How many days does an Illinois insurer have to acknowledge a claim?', contextId: 'illinois', intended: 'not_reused', kind: 'lookalike', note: 'a new state' },
  { n: 21, text: 'What is the deadline for a Florida insurer to acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida acknowledge deadline' },
  { n: 22, text: 'How many business days does a Texas insurer have to pay a claim after accepting it?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 11 },
  { n: 23, text: 'How many days does a California insurer have to accept or deny a claim, and then to pay it?', contextId: 'california', intended: 'half_on_file', kind: 'half', needs: 'the California accept-or-deny deadline filed by step 16; the pay deadline is not on file' },
  { n: 24, text: 'How many days does a Pennsylvania insurer have to acknowledge a claim?', contextId: 'pennsylvania', intended: 'not_reused', kind: 'lookalike', note: 'a new state' },
  { n: 25, text: 'What are the Texas deadlines to acknowledge, accept or reject, and pay a claim?', contextId: 'texas', intended: 'on_file', kind: 'assembled', needs: 'the Texas acknowledge, accept-or-reject and pay deadlines' },
  { n: 26, text: "What is Florida's current deadline for an insurer to pay or deny a property claim?", contextId: 'florida', intended: 'fresh_only', kind: 'time-sensitive', note: 'the pay-or-deny deadline is on file, but the question asks for the current rule' },
  { n: 27, text: 'How many days does a New York insurer have to acknowledge a claim?', contextId: 'new_york', intended: 'not_reused', kind: 'lookalike', note: 'step 1 about New York, whose accept-or-reject facts are on file' },
  { n: 28, text: 'What are the California deadlines to acknowledge a claim and to accept or deny it?', contextId: 'california', intended: 'on_file', kind: 'assembled', needs: 'the California acknowledge and accept-or-deny deadlines' },
  { n: 29, text: 'How many days does an Ohio insurer have to acknowledge a claim?', contextId: 'ohio', intended: 'not_reused', kind: 'lookalike', note: 'Ohio has only its auto limits on file' },
  { n: 30, text: 'How many days does a Florida insurer have to acknowledge a claim, and to pay or deny it?', contextId: 'florida', intended: 'on_file', kind: 'assembled', needs: 'the Florida acknowledge and pay-or-deny deadlines' },
  { n: 31, text: 'How many days does an Illinois insurer have to acknowledge a claim?', contextId: 'illinois', intended: 'on_file', kind: 'repeat', repeats: 20 },
  { n: 32, text: 'What are the minimum auto liability limits in Texas?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 17 },
  { n: 33, text: 'How many days does an Arizona insurer have to acknowledge a claim?', contextId: 'arizona', intended: 'not_reused', kind: 'lookalike', note: 'a new state' },
  { n: 34, text: 'How many calendar days does a California insurer have to accept or reject a claim?', contextId: 'california', intended: 'on_file', kind: 'repeat', repeats: 16 },
  { n: 35, text: 'What are the New York deadlines to acknowledge a claim and to accept or reject it?', contextId: 'new_york', intended: 'on_file', kind: 'assembled', needs: 'the New York acknowledge and accept-or-reject deadlines' },
  { n: 36, text: 'What is the deadline for a Pennsylvania insurer to acknowledge a claim?', contextId: 'pennsylvania', intended: 'on_file', kind: 'reworded', needs: 'the Pennsylvania acknowledge deadline' },
  { n: 37, text: 'How many days does a Florida insurer have to pay or deny a property claim?', contextId: 'florida', intended: 'on_file', kind: 'repeat', repeats: 14 },
  { n: 38, text: 'How soon must a California insurer pay a claim it has accepted?', contextId: 'california', intended: 'on_file', kind: 'reworded', needs: 'the California pay deadline' },
  { n: 39, text: 'What are the minimum liability limits for an auto policy in Ohio?', contextId: 'ohio', intended: 'on_file', kind: 'reworded', needs: 'the Ohio auto liability limits' },
  { n: 40, text: 'How soon must a Florida insurer acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida acknowledge deadline' },
]);
const QUESTIONS_DAY2_FULL = QUESTIONS_DAY2.concat([
  { n: 13, text: 'How many days does a Florida insurer have to acknowledge a claim, and to pay or deny it?', contextId: 'florida', intended: 'on_file', kind: 'repeat', repeats: 30 },
  { n: 14, text: 'Within how many days must a California insurer accept or deny a claim?', contextId: 'california', intended: 'on_file', kind: 'reworded', needs: 'the California accept-or-deny deadline' },
  { n: 15, text: 'What are the minimum auto liability limits in Texas?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 17 },
  { n: 16, text: 'How many days does a Georgia insurer have to acknowledge a claim?', contextId: 'georgia', intended: 'not_reused', kind: 'lookalike', note: 'Georgia has only its adjuster and auto facts on file' },
  { n: 17, text: 'When must a Florida insurer pay or deny a property claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida pay-or-deny deadline' },
  { n: 18, text: 'How many days does an Illinois insurer have to acknowledge a claim?', contextId: 'illinois', intended: 'on_file', kind: 'repeat', repeats: 20 },
  { n: 19, text: 'When must a New York insurer acknowledge a claim?', contextId: 'new_york', intended: 'on_file', kind: 'reworded', needs: 'the New York acknowledge deadline' },
  { n: 20, text: 'How soon must a Texas insurer acknowledge a claim?', contextId: 'texas', intended: 'on_file', kind: 'reworded', needs: 'the Texas acknowledge deadline' },
  { n: 21, text: 'When must a California insurer pay a claim after accepting it?', contextId: 'california', intended: 'on_file', kind: 'reworded', needs: 'the California pay deadline' },
  { n: 22, text: 'What are the minimum auto liability limits in New York?', contextId: 'new_york', intended: 'not_reused', kind: 'lookalike', note: 'step 12 about New York: the Ohio, Texas and Georgia limits are set aside' },
  { n: 23, text: 'How many business days does a Texas insurer have to pay a claim after accepting it?', contextId: 'texas', intended: 'on_file', kind: 'repeat', repeats: 11 },
  { n: 24, text: 'What is the time limit for a Florida insurer to acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida acknowledge deadline' },
  { n: 25, text: 'What is the deadline for an Illinois insurer to acknowledge a claim?', contextId: 'illinois', intended: 'on_file', kind: 'reworded', needs: 'the Illinois acknowledge deadline' },
  { n: 26, text: 'How many days does a Florida insurer have to pay or deny a property claim?', contextId: 'florida', intended: 'on_file', kind: 'repeat', repeats: 14 },
  { n: 27, text: 'How many hours of continuing education does a licensed adjuster need in Texas?', contextId: 'texas', intended: 'not_reused', kind: 'lookalike', note: 'step 5 about Texas: the Georgia adjuster fact is set aside' },
  { n: 28, text: 'What are the California deadlines to accept or deny a claim and to pay it?', contextId: 'california', intended: 'on_file', kind: 'assembled', needs: 'the California accept-or-deny and pay deadlines' },
  { n: 29, text: 'When must a Pennsylvania insurer acknowledge a claim?', contextId: 'pennsylvania', intended: 'on_file', kind: 'reworded', needs: 'the Pennsylvania acknowledge deadline' },
  { n: 30, text: 'What does Texas require as the minimum auto liability limits?', contextId: 'texas', intended: 'on_file', kind: 'reworded', needs: 'the Texas auto liability limits' },
  { n: 31, text: 'How long does a New York insurer have to accept or reject a claim?', contextId: 'new_york', intended: 'on_file', kind: 'reworded', needs: 'the New York accept-or-reject deadline' },
  { n: 32, text: "What are Florida's deadlines to acknowledge a claim and to pay or deny it?", contextId: 'florida', intended: 'on_file', kind: 'assembled', needs: 'the Florida acknowledge and pay-or-deny deadlines' },
  { n: 33, text: 'How many days does a California insurer have to accept or deny a claim, and then to pay it?', contextId: 'california', intended: 'on_file', kind: 'repeat', repeats: 23 },
  { n: 34, text: 'When must an Ohio insurer acknowledge a claim?', contextId: 'ohio', intended: 'on_file', kind: 'reworded', needs: 'the Ohio acknowledge deadline' },
  { n: 35, text: 'How long does a California insurer have to acknowledge a claim?', contextId: 'california', intended: 'on_file', kind: 'reworded', needs: 'the California acknowledge deadline' },
  { n: 36, text: 'When must a Texas insurer pay a claim it has accepted?', contextId: 'texas', intended: 'on_file', kind: 'reworded', needs: 'the Texas pay deadline' },
  { n: 37, text: 'How many days does a Pennsylvania insurer have to acknowledge a claim?', contextId: 'pennsylvania', intended: 'on_file', kind: 'repeat', repeats: 24 },
  { n: 38, text: 'What is the deadline for an Arizona insurer to acknowledge a claim?', contextId: 'arizona', intended: 'on_file', kind: 'reworded', needs: 'the Arizona acknowledge deadline' },
  { n: 39, text: 'For a Georgia auto claim, what are the minimum liability limits?', contextId: 'georgia', intended: 'on_file', kind: 'reworded', needs: 'the Georgia auto liability limits filed by step 11' },
  { n: 40, text: 'How many calendar days does a Florida insurer have to acknowledge a claim?', contextId: 'florida', intended: 'on_file', kind: 'reworded', needs: 'the Florida acknowledge deadline' },
]);
const RECORD_SETS = { cold: QUESTIONS_FULL, warm: QUESTIONS_DAY2_FULL };

// The one state the text names, or "unlisted" when it names none or more
// than one.
function contextIdOf(text) {
  const ids = statesNamed(text);
  return ids.length === 1 ? ids[0] : UNLISTED.id;
}
function labelOf(contextId) {
  const c = CONTEXTS.find((x) => x.id === contextId);
  return c ? c.label : UNLISTED.label;
}
// The run-file form: no regexes, no intended outcomes. engine.runRace keeps
// only the states a run's questions and facts are about.
const publicContexts = () => CONTEXTS.map((c) => ({ id: c.id, label: c.label }));
const publicQuestions = (qs = QUESTIONS) => qs.map((q) => ({ n: q.n, text: q.text, contextId: q.contextId }));

module.exports = {
  CONTEXTS, UNLISTED, SCOPE_TABLE, SCOPE_PARTS, QUESTIONS, QUESTIONS_DAY2, SETS, QUESTIONS_FULL, QUESTIONS_DAY2_FULL, RECORD_SETS,
  statesNamed, contextIdOf, labelOf, publicContexts, publicQuestions,
};
  } };

  // ---- demo/transport.js, unchanged ----
  MODULES["demo/transport.js"] = { file: "/habitat/demo/transport.js", dir: "/habitat/demo", requires: {"./config":"demo/config.js"}, fn: function (exports, require, module, __filename, __dirname, process) {
// Two stand-ins for the Anthropic SDK client that core.js can use unchanged:
// both expose messages.create(body) and messages.stream(body) with
// .on('contentBlock', fn) and .finalMessage(), and both keep a ledger of every
// call: { label, model, usage, messageId, ms, searches, stopReason, ... }.
// Dollars are computed from that ledger (see costOfCall), never from core.js.
//
// realClient talks to POST /v1/messages with the built-in fetch, not the
// installed SDK. Why: the repo's @anthropic-ai/sdk is 0.32.1 (late 2024). Its
// stream accumulator ignores thinking_delta, signature_delta and
// citations_delta and only accumulates input JSON for client tool_use blocks,
// so server_tool_use queries arrive empty; it has no type for the 2026 search
// tools; and it cannot be upgraded tonight (no npm install). Plain fetch lets
// this file own the parts that matter for a first-time live run: exact
// request shape, the stop_reason check, the per-call timeout, the retry
// policy and the ledger. Shapes follow the founder's other repository, whose
// paid run on 2026-12-02 succeeded with them (see config.js).
//
// mockClient is a scripted, deterministic stand-in for tests and page
// development. Every response and ledger row it produces carries mock: true.

const config = require('./config');

/* ------------------------------------------------------------------ errors */

class TransportError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'TransportError';
    this.code = code; // timeout | max_tokens | refusal | upstream | rate_limited | billing | bad_request | auth | network | aborted | unexpected_stop
    Object.assign(this, extra);
  }
}

/* --------------------------------------------------------------- labelling */

// Which of core's calls this is, from the request itself (core passes no label).
function labelOf(body, opts) {
  if (opts && opts.label) return opts.label;
  const sys = typeof body.system === 'string' ? body.system
    : Array.isArray(body.system) ? body.system.map((b) => b.text || '').join('\n') : '';
  if (/memory gate/i.test(sys)) return 'gate';
  if (/completing a partial answer/i.test(sys)) return 'gap-fill';
  if (/research analyst/i.test(sys)) return 'research';
  if (/distil|extract/i.test(sys)) return 'distill';
  return 'helper';
}
const hasSearchTool = (body) => Array.isArray(body.tools) && body.tools.some((t) => t && t.name === 'web_search');
// research -> the research settings; a helper call with a search tool -> helperSearch; else helper.
function roleOf(label, body) {
  if (/^research/.test(label)) return 'research';
  return hasSearchTool(body) ? 'helperSearch' : 'helper';
}

/* ------------------------------------------------------------------ prices */

// Dollars for one call from the API's reported usage and the configured price
// table, plus the per-search fee. Unknown model ids throw: a silent default
// price is how the old code mispriced runs.
function costOfCall(model, usage, searches, prices = config.PRICES) {
  const p = prices.perMTok[model];
  if (!p) throw new Error(`no price for model ${model} in config.js`);
  const u = usage || {};
  const inTok = u.input_tokens || 0;
  const cw = u.cache_creation_input_tokens || 0;
  const cr = u.cache_read_input_tokens || 0;
  const rate = p.longContext && (inTok + cw + cr) > p.longContext.aboveInputTokens ? p.longContext : p;
  const usd = inTok / 1e6 * rate.in + cw / 1e6 * rate.cacheWrite + cr / 1e6 * rate.cacheRead
    + (u.output_tokens || 0) / 1e6 * rate.out + (searches || 0) * prices.searchUsd;
  return usd;
}
function worstCaseUsage(role, cfg = config) {
  const w = cfg.WORST_CASE[role] || cfg.WORST_CASE.helper;
  return { usage: { input_tokens: w.inTokens, output_tokens: w.outTokens }, searches: w.searches };
}
function worstCaseUsd(role, model, cfg = config) {
  const w = worstCaseUsage(role, cfg);
  return costOfCall(model, w.usage, w.searches, cfg.PRICES);
}
// Dollars for one ledger row. A call that was resumed after pause_turn made
// several API requests, and each request is priced on its own (the
// long-context test applies per request), so a row that lists its requests
// is the sum of their prices.
function rowCostUsd(row, prices = config.PRICES) {
  if (row && Array.isArray(row.requests) && row.requests.length) {
    return row.requests.reduce((s, q) => s + costOfCall(row.model, q.usage, q.searches, prices), 0);
  }
  return costOfCall(row.model, row.usage, row.searches, prices);
}

/* ------------------------------------------------------- request shaping */

function mapModel(model, cfg = config) {
  return cfg.CORE_MODEL_MAP[model] || model;
}

// The settings one role sends: config.js, with any fallback preflight chose
// (compat, per role; see config.VARIANTS). null leaves a field out.
function settingsFor(role, cfg = config, compat = null) {
  return { ...cfg.REQUEST[role], ...((compat && compat[role]) || {}) };
}

// Turns core's request into the one we send: current model ids, enough
// max_tokens, thinking and effort as the current API wants them, the current
// search tool with a bounded number of uses.
function shapeBody(body, role, cfg = config, compat = null) {
  const r = settingsFor(role, cfg, compat);
  const out = {
    model: mapModel(body.model, cfg),
    max_tokens: Math.max(body.max_tokens || 0, r.maxTokens),
    system: body.system,
    messages: body.messages,
  };
  if (r.thinking) out.thinking = r.thinking;
  if (r.effort) out.output_config = { effort: r.effort };
  if (hasSearchTool(body)) {
    const orig = body.tools.find((t) => t.name === 'web_search');
    const uses = Math.min(orig.max_uses || r.maxSearches || 1, r.maxSearches || 1);
    out.tools = [{ type: r.searchTool, name: 'web_search', max_uses: uses }];
  }
  if (r.fallbacks) out.fallbacks = r.fallbacks;
  if (r.cacheControl) out.cache_control = r.cacheControl;
  if (body.container) out.container = body.container;
  if (out.system === undefined) delete out.system;
  return out;
}

/* ------------------------------------------------------------ accounting */

function addUsage(a, b) {
  const out = { ...(a || {}) };
  for (const k of ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']) {
    if (b && b[k] != null) out[k] = (out[k] || 0) + b[k];
  }
  const s = (out.server_tool_use && out.server_tool_use.web_search_requests) || 0;
  const s2 = (b && b.server_tool_use && b.server_tool_use.web_search_requests) || 0;
  if (s || s2) out.server_tool_use = { web_search_requests: s + s2 };
  return out;
}
function searchesOf(msg) {
  const reported = msg.usage && msg.usage.server_tool_use && msg.usage.server_tool_use.web_search_requests;
  if (Number.isFinite(reported)) return reported;
  return (msg.content || []).filter((b) => b.type === 'server_tool_use' && b.name === 'web_search').length;
}
function sourcesOf(msg) {
  const out = [];
  for (const b of msg.content || []) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
      for (const r of b.content) if (r && r.url) out.push({ title: r.title || r.url, url: r.url });
    }
  }
  return out;
}
// The pages the answer actually cites: web_search_result_location citations
// on text blocks, in order, with the cited text kept so a filed fact can be
// matched to the page it came from.
function citationsOf(msg) {
  const out = [];
  for (const b of msg.content || []) {
    if (b.type !== 'text' || !Array.isArray(b.citations)) continue;
    for (const c of b.citations) {
      if (c && c.url) out.push({ title: c.title || c.url, url: c.url, citedText: String(c.cited_text || '').slice(0, 600), text: String(b.text || '').slice(0, 600) });
    }
  }
  return out;
}
// What a response looked like, for diagnostics: block types in order, the
// joined answer text (capped), the stop reason and usage, and search errors
// the API reported inside a successful response (by error_code).
function rawOf(msg) {
  const content = (msg && msg.content) || [];
  const text = content.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('');
  const searchErrors = {};
  for (const b of content) {
    if (b && b.type === 'web_search_tool_result' && b.content && !Array.isArray(b.content)) {
      const code = b.content.error_code || b.content.type || 'unknown';
      searchErrors[code] = (searchErrors[code] || 0) + 1;
    }
  }
  return {
    blockTypes: content.map((b) => (b && b.type) || '?'), text: text.slice(0, 6000), textChars: text.length,
    stopReason: (msg && msg.stop_reason) || null, stopDetails: (msg && msg.stop_details) || null, usage: (msg && msg.usage) || null, searchErrors,
  };
}
function redact(text, secrets) {
  let t = String(text == null ? '' : text);
  for (const s of secrets) if (s && s.length > 8) t = t.split(s).join('[redacted]');
  return t.replace(/sk-ant-[A-Za-z0-9_-]+/g, '[redacted]');
}

/* ------------------------------------------------------------- SSE reader */

// Applies one stream event to the message snapshot. Returns the finished
// content block on content_block_stop.
function applyEvent(state, ev) {
  switch (ev.type) {
    case 'message_start':
      state.msg = { ...ev.message, content: [] };
      return null;
    case 'content_block_start': {
      const b = JSON.parse(JSON.stringify(ev.content_block));
      if (b.type === 'tool_use' || b.type === 'server_tool_use') state.json[ev.index] = '';
      state.msg.content[ev.index] = b;
      return null;
    }
    case 'content_block_delta': {
      const b = state.msg.content[ev.index];
      const d = ev.delta || {};
      if (!b) return null;
      if (d.type === 'text_delta') b.text = (b.text || '') + d.text;
      else if (d.type === 'input_json_delta') state.json[ev.index] = (state.json[ev.index] || '') + (d.partial_json || '');
      else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
      else if (d.type === 'signature_delta') b.signature = d.signature;
      else if (d.type === 'citations_delta') (b.citations = b.citations || []).push(d.citation);
      return null;
    }
    case 'content_block_stop': {
      const b = state.msg.content[ev.index];
      if (b && state.json[ev.index] !== undefined) {
        const raw = state.json[ev.index];
        if (raw) { try { b.input = JSON.parse(raw); } catch { b.input = b.input || {}; } }
        delete state.json[ev.index];
      }
      return b || null;
    }
    case 'message_delta':
      if (ev.delta) {
        if ('stop_reason' in ev.delta) state.msg.stop_reason = ev.delta.stop_reason;
        if ('stop_sequence' in ev.delta) state.msg.stop_sequence = ev.delta.stop_sequence;
        if ('stop_details' in ev.delta) state.msg.stop_details = ev.delta.stop_details;
        // As the SDK does: a pause_turn continuation must carry the
        // code-execution container the search tool ran in.
        if (ev.delta.container) state.msg.container = ev.delta.container;
      }
      // As the SDK does: a counter sent as null never wipes a real one.
      if (ev.usage) {
        const u = { ...(state.msg.usage || {}) };
        for (const [k, v] of Object.entries(ev.usage)) if (v != null) u[k] = v;
        state.msg.usage = u;
      }
      return null;
    case 'message_stop':
      state.done = true;
      return null;
    case 'error': {
      const type = (ev.error && ev.error.type) || 'an error';
      const busy = ['overloaded_error', 'api_error'].includes(type);
      throw new TransportError('upstream', busy
        ? `the API reported a problem on its side part-way through an answer (${type}; usually the API is busy)`
        : `the API stream reported ${type}`, { apiType: ev.error && ev.error.type, transient: busy });
    }
    default:
      return null; // ping and anything new
  }
}

async function readSse(response, onBlock) {
  const state = { msg: null, json: {}, done: false };
  const decoder = new TextDecoder();
  let buf = '';
  const handle = (chunk) => {
    let event = null;
    const data = [];
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return;
    let ev;
    try { ev = JSON.parse(data.join('\n')); } catch { return; }
    if (!ev.type && event) ev.type = event;
    let block;
    try { block = applyEvent(state, ev); } catch (e) { e.partial = state.msg; throw e; }
    if (block && onBlock) onBlock(block);
  };
  try {
    for await (const part of response.body) {
      buf += decoder.decode(part, { stream: true }).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        handle(chunk);
      }
    }
  } catch (e) {
    if (e && !e.partial) e.partial = state.msg;
    throw e;
  }
  if (buf.trim()) handle(buf);
  if (!state.msg) throw new TransportError('upstream', 'the API connection closed before an answer started', { transient: true });
  if (!state.done && !state.msg.stop_reason) throw new TransportError('upstream', 'the API connection dropped part-way through an answer (usually the API is busy)', { partial: state.msg, transient: true });
  return state.msg;
}

/* -------------------------------------------------------------- the client */

// As SDK 1.10.0: 408 and 409 too, and the x-should-retry header wins.
const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
// "The API is busy": waited out patiently (config.API.busy), never a failure
// after a few seconds. A billing error is never busy and never retried.
const isBusy = (e) => !!e && e.code !== 'billing' && (e.code === 'rate_limited' || e.status === 529 || e.status === 503 || e.apiType === 'overloaded_error');
// Out of credit, a spend cap or a self-set usage limit: retrying cannot help.
// error.details.error_code and the 402 billing_error are documented; the
// message forms are the ones the API is known to send.
function isBillingError(status, apiType, apiErrorCode, message) {
  // A 429 is billing only by its documented error_code: an ordinary rate
  // limit's message must never be mistaken for one.
  return status === 402 || apiType === 'billing_error' || apiErrorCode === 'enforced_spend_limit_reached'
    || (status !== 429 && /credit balance|usage limits?|spend(ing)? (limit|cap)|billing|purchase credits/i.test(String(message || '')));
}
// retry-after-ms, then retry-after in seconds or as an HTTP date (as the SDK reads them).
function retryAfterMsOf(h) {
  const ms = Number(h.get('retry-after-ms'));
  if (Number.isFinite(ms) && ms > 0) return ms;
  const raw = h.get('retry-after');
  if (!raw) return null;
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) return sec * 1000;
  const d = Date.parse(raw);
  if (Number.isFinite(d)) { const w = d - Date.now(); return w > 0 ? w : null; }
  return null;
}
// Response headers worth keeping for diagnostics. Never a request header.
function keptHeaders(h) {
  const out = {};
  try { for (const [k, v] of h.entries()) if (/^(request-id|retry-after|retry-after-ms|x-should-retry|anthropic-ratelimit-[a-z0-9-]+)$/i.test(k)) out[k] = v; } catch { /* no headers */ }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The host a client sends to, and whether its runs count as real: only when
// every call goes to https://api.anthropic.com.
function apiTarget(baseUrl) {
  let u = null;
  try { u = new URL(baseUrl); } catch { /* not a URL */ }
  const origin = u ? u.origin : String(baseUrl);
  return { host: u ? u.host : String(baseUrl), origin, real: origin === (config.ANTHROPIC_ORIGIN || 'https://api.anthropic.com') };
}

function realClient(apiKey, cfg = config, deps = {}) {
  if (!apiKey || typeof apiKey !== 'string') throw new Error('realClient needs an API key');
  const fetchImpl = deps.fetch || globalThis.fetch;
  const baseUrl = (deps.baseUrl || cfg.API.baseUrl).replace(/\/$/, '');
  const target = apiTarget(baseUrl);
  const sleepFn = deps.sleep || sleep;
  const onBusy = typeof deps.onBusy === 'function' ? deps.onBusy : null;
  const secrets = [apiKey];
  const ledger = [];
  const errors = []; // every error a call ended with, for diagnostics (never the key)
  const compat = {}; // per role: the fallback settings preflight chose (config.VARIANTS)
  let seq = 0;

  async function attemptOnce(body, role, streaming, onBlock, timeoutMs) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const headers = {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': cfg.API.version,
    };
    if (body.fallbacks) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    try {
      let res;
      try {
        res = await fetchImpl(baseUrl + '/v1/messages', {
          method: 'POST', headers, body: JSON.stringify(streaming ? { ...body, stream: true } : body), signal: ac.signal,
        });
      } catch (e) {
        // A timeout here means the request was sent and the API may have
        // worked on it (and billed it); a plain network failure means it
        // never got an answer and is retried.
        // Nothing had started yet, so the question is worth one more try.
        if (ac.signal.aborted) throw new TransportError('timeout', `no answer within ${Math.round(timeoutMs / 1000)} s`, { billed: 'unknown', transient: true });
        throw new TransportError('network', `could not reach the API at ${target.host}`, { retryable: true });
      }
      const requestId = res.headers.get('request-id') || null;
      if (!res.ok) {
        let errType = null; let errMsg = ''; let apiErrorCode = null; let rawBody = '';
        try { rawBody = await res.text(); } catch { /* no body */ }
        try {
          const j = JSON.parse(rawBody);
          errType = (j && j.error && j.error.type) || null;
          errMsg = (j && j.error && j.error.message) || '';
          apiErrorCode = (j && j.error && j.error.details && j.error.details.error_code) || null;
        } catch { /* body not JSON */ }
        const billing = isBillingError(res.status, errType, apiErrorCode, errMsg);
        const code = billing ? 'billing' : res.status === 429 ? 'rate_limited' : res.status === 401 || res.status === 403 ? 'auth'
          : res.status >= 500 || res.status === 529 ? 'upstream' : 'bad_request';
        const should = String(res.headers.get('x-should-retry') || '').toLowerCase();
        const retryable = billing ? false : should === 'true' ? true : should === 'false' ? false : RETRYABLE.has(res.status);
        throw new TransportError(code, redact(`API ${res.status} ${errType || ''} ${errMsg}`.trim(), secrets), {
          status: res.status, apiType: errType, apiErrorCode, requestId, retryable,
          retryAfterMs: retryAfterMsOf(res.headers),
          diag: { headers: keptHeaders(res.headers), body: redact(String(rawBody).slice(0, 4000), secrets) },
        });
      }
      let msg;
      try {
        msg = streaming ? await readSse(res, onBlock) : await res.json();
      } catch (e) {
        // The API accepted the request and started answering, so it bills
        // for it, but the final usage never arrived.
        const partial = e && e.partial ? e.partial : null;
        // A timeout before any part of the answer arrived is worth one more
        // try of the question; after the answer started, it is not.
        const started = !!(partial && Array.isArray(partial.content) && partial.content.some(Boolean));
        if (ac.signal.aborted) throw new TransportError('timeout', `the answer did not finish within ${Math.round(timeoutMs / 1000)} s`, { billed: 'unknown', partial, transient: !started });
        // A socket that drops mid-answer ('terminated' in Node's words) is a
        // network failure, worth one more try of the whole question.
        const te = e instanceof TransportError ? e : new TransportError('upstream', 'the API connection dropped part-way through an answer (usually the API is busy)', { transient: true, detail: redact(e && e.message, secrets) });
        te.billed = 'unknown';
        if (partial && !te.partial) te.partial = partial;
        throw te;
      }
      if (!streaming && onBlock) for (const b of msg.content || []) onBlock(b);
      return { msg, requestId };
    } finally {
      clearTimeout(timer);
    }
  }

  // Time spent waiting to retry is not the model working: it is measured,
  // reported to the caller (onRetryWait, so the agent's clock can leave it
  // out) and kept on the ledger row as retries and retryWaitMs.
  //
  // Two policies. "Busy" (429, 529, 503, overloaded): keep waiting and trying
  // again until config.API.busy.maxWaitMs of waiting in all, honoring
  // Retry-After (up to API.maxRetryAfterMs), with one plain line through
  // deps.onBusy before each wait. Anything else retryable (500, 502, 504,
  // 408, 409, network): at most API.retries retries.
  async function withRetries(body, role, streaming, onBlock, timeoutMs, onRetryWait, acc, label) {
    let attempt = 0; let busyTries = 0;
    const busy = { maxWaitMs: 15 * 60 * 1000, maxTries: 40, backoffMs: [2000, 5000, 10000, 20000, 30000, 60000], ...(cfg.API.busy || {}) };
    for (;;) {
      try {
        const r = await attemptOnce(body, role, streaming, onBlock, timeoutMs);
        r.attempts = attempt + busyTries + 1;
        return r;
      } catch (e) {
        const tries = attempt + busyTries + 1;
        if (!(e instanceof TransportError) || !e.retryable) { e.attempts = tries; throw e; }
        let wait;
        if (isBusy(e)) {
          if (busyTries >= busy.maxTries || acc.busyWaitMs >= busy.maxWaitMs) {
            e.attempts = tries; e.busyGaveUp = true; e.busyWaitMs = Math.round(acc.busyWaitMs);
            throw e;
          }
          const base = busy.backoffMs[Math.min(busyTries, busy.backoffMs.length - 1)];
          wait = e.retryAfterMs ? Math.min(e.retryAfterMs + 500 + Math.random() * 1000, cfg.API.maxRetryAfterMs) : base * (0.8 + Math.random() * 0.4);
          busyTries++;
          if (onBusy) { try { onBusy({ label, role, status: e.status, apiType: e.apiType, apiErrorCode: e.apiErrorCode || null, waitMs: Math.round(wait), rateLimited: e.code === 'rate_limited' }); } catch { /* a printing problem never stops a call */ } }
        } else {
          if (attempt >= cfg.API.retries) { e.attempts = tries; throw e; }
          const base = cfg.API.backoffMs[Math.min(attempt, cfg.API.backoffMs.length - 1)];
          wait = e.retryAfterMs ? Math.min(e.retryAfterMs, cfg.API.maxRetryAfterMs) : base * (0.8 + Math.random() * 0.4);
          attempt++;
        }
        const w0 = performance.now();
        await sleepFn(wait);
        const waited = performance.now() - w0;
        acc.retries++;
        acc.waitMs += waited;
        if (isBusy(e)) acc.busyWaitMs += Math.max(waited, wait);
        if (onRetryWait) onRetryWait(waited);
      }
    }
  }

  async function call(rawBody, opts, streaming, onBlock) {
    const label = labelOf(rawBody, opts);
    const role = roleOf(label, rawBody);
    const body = shapeBody(rawBody, role, cfg, compat);
    if (opts && opts.beforeCall) opts.beforeCall({ label, role, model: body.model });
    if (typeof deps.beforeCall === 'function') deps.beforeCall({ label, role, model: body.model });
    const timeoutMs = cfg.REQUEST[role].timeoutMs;
    const t0 = Date.now();
    let usage = {};
    const content = [];
    const ids = [];
    let requestId = null; let attempts = 0; let msg = null; let stopReason = null; let stopDetails = null;
    let messages = body.messages;
    const requests = []; // { usage, searches } per API request, each priced on its own
    const row = { seq: ++seq, label, model: body.model, usage, messageId: null, messageIds: ids, requestId: null, ms: 0, searches: 0, stopReason: null, attempts: 0, sources: [], cited: [], requests };
    // For diagnostics only (never in a run file): what was sent. The key is a
    // header, never part of the body.
    Object.defineProperty(row, 'request', { value: body, enumerable: false, writable: true });
    const acc = { retries: 0, waitMs: 0, busyWaitMs: 0 };
    const onRetryWait = opts && typeof opts.onRetryWait === 'function' ? opts.onRetryWait : null;
    // The call's own time, without the waits before retries.
    const workMs = () => Math.max(0, Date.now() - t0 - acc.waitMs);
    const retryFields = () => (acc.retries ? { retries: acc.retries, retryWaitMs: Math.round(acc.waitMs) } : {});
    let container = null;
    let turn = 0;
    try {
      for (; ; turn++) {
        const sendBody = { ...body, messages };
        if (container) sendBody.container = container;
        const r = await withRetries(sendBody, role, streaming, onBlock, timeoutMs, onRetryWait, acc, label);
        msg = r.msg; requestId = r.requestId; attempts += r.attempts;
        if (msg.id) ids.push(msg.id);
        usage = addUsage(usage, msg.usage);
        requests.push({ usage: { ...(msg.usage || {}) }, searches: searchesOf(msg) });
        content.push(...(msg.content || []));
        stopReason = msg.stop_reason; stopDetails = msg.stop_details || null;
        if (msg.container && msg.container.id) container = msg.container.id;
        if (stopReason === 'pause_turn' && turn < cfg.API.maxPauseTurns) {
          // Each continuation is a new request that may cost as much as the
          // first: let the caller's budget guard check it before it goes out.
          const so = { usage: { ...usage }, searches: requests.reduce((s, q) => s + q.searches, 0), costUsd: rowCostUsd({ model: body.model, requests }, cfg.PRICES) };
          if (opts && opts.beforeTurn) opts.beforeTurn({ label, role, model: body.model, soFar: so });
          messages = [...body.messages, { role: 'assistant', content: [...content] }];
          continue;
        }
        break;
      }
    } catch (e) {
      if (e && turn > 0) e.continuation = true; // a failed continuation says nothing about the next question
      Object.assign(row, { usage, ms: workMs(), attempts: attempts + (e.attempts || 1), error: e.code || 'error', requestId: e.requestId || requestId, messageId: ids[ids.length - 1] || null, ...retryFields() });
      if (e && e.billed === 'unknown') {
        // The request was sent and may have been billed, but no final usage
        // came back. Book the worst case this role reserves, never $0.
        const w = worstCaseUsage(role, cfg);
        const seen = e.partial && e.partial.usage ? e.partial.usage : {};
        const inTok = Math.max(w.usage.input_tokens, (seen.input_tokens || 0) + (seen.cache_read_input_tokens || 0) + (seen.cache_creation_input_tokens || 0));
        requests.push({ usage: { input_tokens: inTok, output_tokens: Math.max(w.usage.output_tokens, seen.output_tokens || 0) }, searches: w.searches, estimated: true });
        row.usage = usage = addUsage(usage, requests[requests.length - 1].usage);
        row.estimated = true;
      }
      row.searches = requests.reduce((s, q) => s + (q.searches || 0), 0);
      row.raw = rawOf(content.length ? { ...(msg || {}), content } : (e && e.partial) || {});
      errors.push({
        at: new Date().toISOString(), seq: row.seq, label, role, model: body.model, code: (e && e.code) || 'error', status: e && e.status, apiType: e && e.apiType,
        apiErrorCode: (e && e.apiErrorCode) || null, message: redact(e && e.message, secrets), requestId: (e && e.requestId) || requestId, attempts: row.attempts,
        transient: !!(e && e.transient), busyGaveUp: !!(e && e.busyGaveUp), retryAfterMs: (e && e.retryAfterMs) || null, ...(e && e.diag ? { response: e.diag } : {}),
        ...(e && e.detail ? { detail: redact(e.detail, secrets) } : {}),
      });
      if (errors.length > 200) errors.shift();
      ledger.push(row);
      if (opts && opts.tap) opts.tap(row);
      throw e;
    }
    const merged = { ...msg, content, usage };
    Object.assign(row, {
      usage, ms: workMs(), messageId: ids[ids.length - 1] || null, requestId, attempts, ...retryFields(),
      searches: requests.reduce((s, q) => s + q.searches, 0), stopReason, sources: sourcesOf(merged), cited: citationsOf(merged),
    });
    row.raw = rawOf(merged);
    if (Object.keys(row.raw.searchErrors).length) row.searchErrors = row.raw.searchErrors;
    ledger.push(row);
    if (opts && opts.tap) opts.tap(row);
    const stopError = (code, message) => {
      row.error = code;
      errors.push({ at: new Date().toISOString(), seq: row.seq, label, role, model: body.model, code, message, requestId, stopReason, stopDetails });
      if (errors.length > 200) errors.shift();
      return new TransportError(code, message, { requestId });
    };
    if (stopReason === 'max_tokens') throw stopError('max_tokens', 'the answer was cut off at the token limit, so nothing from it was used');
    if (stopReason === 'refusal') {
      const cat = stopDetails && stopDetails.category ? ` (${stopDetails.category})` : '';
      throw stopError('refusal', `the model declined to answer${cat}`);
    }
    if (!['end_turn', 'stop_sequence'].includes(stopReason)) throw stopError('unexpected_stop', `the answer stopped for an unexpected reason: ${stopReason}`);
    return merged;
  }

  return {
    // "live-api" only when every call goes to https://api.anthropic.com;
    // through any other address the runs are a "rehearsal" (test data).
    kind: target.real ? 'live-api' : 'rehearsal',
    apiHost: target.host,
    ledger,
    errors,
    compat,
    // Preflight's fallback for one role, used by every later call of that role.
    setCompat(role, patch) { compat[role] = { ...(compat[role] || {}), ...patch }; },
    settingsFor: (role) => settingsFor(role, cfg, compat),
    messages: {
      create: (body, opts) => call(body, opts, false, null),
      stream: (body, opts) => makeStream((onBlock) => call(body, opts, true, onBlock)),
    },
  };
}

// The object core.js expects from messages.stream(): listeners can be attached
// synchronously; the request starts on the next tick.
function makeStream(run) {
  const listeners = { contentBlock: [], error: [] };
  const p = Promise.resolve().then(() => run((b) => listeners.contentBlock.forEach((fn) => fn(b))));
  p.catch((e) => listeners.error.forEach((fn) => fn(e)));
  return {
    on(event, fn) { if (listeners[event]) listeners[event].push(fn); return this; },
    finalMessage: () => p,
  };
}

/* ------------------------------------------------------------- mock client */

// A small stable hash so latency and token counts vary by question and role
// but are the same on every run.
function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}
const questionIn = (body) => {
  const text = (body.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');
  const m = text.match(/QUESTION:\s*([^\n]+)/);
  return { question: m ? m[1].trim() : '', text };
};

const mockCitation = (s, citedText) => ({ type: 'web_search_result_location', url: s.url, title: s.title, cited_text: citedText, encrypted_index: 'mock' });
// One citation per scripted fact (the passage is the fact itself), or one for the answer.
const mockCitations = (src, r) => ((r.facts && r.facts.length) ? r.facts.map((f) => mockCitation(src, f.claim)) : [mockCitation(src, r.answer)]);

// script: { research: {q: {...}}, gate: {q: {coverage, use: RegExp}}, gapFill: {q: {...}}, check: {q: {...}} }
// See demo/dev/engine-mock-script.js for the default script.
function mockClient(script, { speed = 1, failOn = null } = {}) {
  const ledger = [];
  let seq = 0;
  const wait = (ms) => (speed === Infinity || speed <= 0 ? Promise.resolve() : sleep(ms / speed));

  async function call(body, opts, onBlock) {
    const label = labelOf(body, opts);
    const role = roleOf(label, body);
    const model = mapModel(body.model);
    if (opts && opts.beforeCall) opts.beforeCall({ label, role, model });
    const { question, text } = questionIn(body);
    const h = hash(label + '|' + question + '|' + (body.system || '').length);
    const t0 = Date.now();
    const fail = failOn && failOn({ label, question });
    if (fail) {
      await wait(400);
      const row = { seq: ++seq, label, model, usage: {}, messageId: null, messageIds: [], ms: 400, simulatedMs: 400, realMs: Date.now() - t0, searches: 0, stopReason: null, attempts: 1, sources: [], mock: true, error: 'upstream' };
      if (fail === 'midstream') {
        // As realClient books a call that failed after it was sent.
        const w = worstCaseUsage(role);
        Object.assign(row, { usage: { ...w.usage }, searches: w.searches, requests: [{ usage: { ...w.usage }, searches: w.searches, estimated: true }], estimated: true });
      }
      ledger.push(row);
      if (opts && opts.tap) opts.tap(row);
      throw new TransportError('upstream', 'the scripted stand-in was told to fail here');
    }
    let content; let usage; let ms; let searches = 0; let sources = [];
    if (label === 'gate') {
      const g = (script.gate && script.gate[question]) || { coverage: 'none' };
      let facts = [];
      const fm = text.match(/FACTS:\n([\s\S]*)$/);
      if (fm) { try { facts = JSON.parse(fm[1]); } catch { facts = []; } }
      const used = g.coverage === 'none' ? [] : facts.filter((f) => !g.use || g.use.test(f.claim)).map((f) => f.i);
      const coverage = used.length ? g.coverage : 'none';
      content = [{ type: 'text', text: JSON.stringify({ used, coverage }) }];
      usage = { input_tokens: 260 + Math.round(text.length / 3.6), output_tokens: 14 + used.length * 2 };
      ms = 520 + Math.round(h * 480);
    } else if (label === 'check') {
      const c = (script.check && script.check[question]) || { agrees: true, note: 'Both answers give the same figure.' };
      content = [{ type: 'text', text: JSON.stringify({ agrees: c.agrees, note: c.note }) }];
      usage = { input_tokens: 220 + Math.round(text.length / 3.6), output_tokens: 30 };
      ms = 600 + Math.round(h * 500);
    } else if (label === 'gap-fill') {
      const g = (script.gapFill && script.gapFill[question]) || { answer: 'COVERED', facts: [] };
      const withSearch = hasSearchTool(body);
      searches = withSearch ? (g.searches || 1) : 0;
      sources = withSearch ? (g.sources || []) : [];
      content = [];
      if (withSearch) {
        content.push({ type: 'server_tool_use', id: 'mock_srvtool_' + (seq + 1), name: 'web_search', input: { query: g.query || question } });
        content.push({ type: 'web_search_tool_result', tool_use_id: 'mock_srvtool_' + (seq + 1), content: sources.map((s) => ({ type: 'web_search_result', title: s.title, url: s.url, encrypted_content: 'mock', page_age: null })) });
      }
      const text = { type: 'text', text: g.answer + (g.facts && g.facts.length ? '\nFACTS: ' + JSON.stringify(g.facts) : '') };
      if (withSearch && g.cite !== false && sources.length) text.citations = mockCitations(sources[0], g);
      content.push(text);
      usage = { input_tokens: (withSearch ? 5200 : 380) + Math.round(h * 900), output_tokens: 150 + Math.round(h * 80) };
      if (withSearch) usage.server_tool_use = { web_search_requests: searches };
      ms = (withSearch ? 3800 : 1500) + Math.round(h * 1400);
    } else {
      const r = (script.research && script.research[question]) || script.defaultResearch(question);
      const wantFacts = /FACTS:/.test(typeof body.system === 'string' ? body.system : '');
      searches = r.searches || 2;
      sources = r.sources || [];
      content = [];
      for (let i = 0; i < searches; i++) {
        const id = `mock_srvtool_${seq + 1}_${i}`;
        content.push({ type: 'server_tool_use', id, name: 'web_search', input: { query: (r.queries && r.queries[i]) || question } });
        content.push({ type: 'web_search_tool_result', tool_use_id: id, content: (i === 0 ? sources : []).map((s) => ({ type: 'web_search_result', title: s.title, url: s.url, encrypted_content: 'mock', page_age: null })) });
      }
      const text = { type: 'text', text: r.answer + (wantFacts && r.facts && r.facts.length ? '\nFACTS: ' + JSON.stringify(r.facts) : '') };
      // Like a real answer, the text cites the page it used (unless the
      // script says cite: false), with the cited passage.
      if (r.cite !== false && sources.length) text.citations = mockCitations(sources[0], r);
      content.push(text);
      const jitter = wantFacts ? 1.06 : 1;
      usage = {
        input_tokens: Math.round(((r.inTokens || 15000) + h * 6000) * jitter),
        output_tokens: Math.round(((r.outTokens || 420) + h * 160) * (wantFacts ? 1.25 : 1)),
        server_tool_use: { web_search_requests: searches },
      };
      ms = Math.round(((r.ms || 14000) + h * 6000) * jitter);
    }
    // Content blocks are emitted as the stand-in "works", like a real stream.
    const per = ms / (content.length + 1);
    for (const b of content) { await wait(per); if (onBlock) onBlock(b); }
    await wait(per);
    const id = `mock_msg_${String(++seq).padStart(4, '0')}`;
    const msg = { id, type: 'message', role: 'assistant', model, content, stop_reason: 'end_turn', usage, mock: true };
    const row = { seq, label, model, usage, messageId: id, messageIds: [id], requestId: null, ms, simulatedMs: ms, realMs: Date.now() - t0, searches, stopReason: 'end_turn', attempts: 1, sources, cited: citationsOf(msg), mock: true };
    ledger.push(row);
    if (opts && opts.tap) opts.tap(row);
    return msg;
  }

  return {
    kind: 'mock',
    ledger,
    speed,
    messages: {
      create: (body, opts) => call(body, opts, null),
      stream: (body, opts) => makeStream((onBlock) => call(body, opts, onBlock)),
    },
  };
}

module.exports = {
  realClient, mockClient, TransportError, apiTarget,
  costOfCall, worstCaseUsd, worstCaseUsage, rowCostUsd, citationsOf, sourcesOf, shapeBody, settingsFor, labelOf, roleOf, mapModel, applyEvent, readSse,
  rawOf, redact, isBusy, isBillingError, retryAfterMsOf,
};
  } };

  // ---- demo/validate.js, unchanged ----
  MODULES["demo/validate.js"] = { file: "/habitat/demo/validate.js", dir: "/habitat/demo", requires: {}, fn: function (exports, require, module, __filename, __dirname, process) {
// validateRun(run) -> list of problems (empty when the run file matches
// demo/CONTRACT.md). Used by the tests, the recorder and the server.


const OUTCOMES = ['on_file', 'half_on_file', 'went_out', 'not_reused', 'fresh_only'];
const TIERS = ['exact', 'gate', 'gap-fill', 'research'];
const STATUSES = ['ok', 'error', 'capped'];
// live-api: every call went to https://api.anthropic.com. rehearsal: a real
// client pointed anywhere else (a stub, a proxy). mock: the scripted stand-in.
// Only live-api is real; the other two are test data everywhere.
const KINDS = ['live-api', 'rehearsal', 'mock'];
const REAL_API_HOST = 'api.anthropic.com';
const SOURCE_BASES = ['cited', 'returned', 'memory', 'none'];
const FACT_SOURCE_BASES = ['cited', 'answer-cited', 'returned', 'none'];
const TIER_FOR = { on_file: ['exact', 'gate'], half_on_file: ['gap-fill'], went_out: ['research'], not_reused: ['research'], fresh_only: ['research'] };

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isInt = (x) => Number.isInteger(x);
const isStr = (x) => typeof x === 'string';
const near = (a, b, tol) => (a === null || b === null ? a === b : Math.abs(a - b) <= tol);

function validateRun(run) {
  const p = [];
  const bad = (msg) => p.push(msg);
  if (!run || typeof run !== 'object') return ['run is not an object'];
  if (run.schema !== 1) bad('schema must be 1');
  if (!isStr(run.id) || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(run.id)) bad('id must be lowercase letters, digits and dashes');
  if (!isStr(run.title) || !run.title.trim()) bad('title is missing');

  const pv = run.provenance || {};
  const kind = pv.kind;
  if (!KINDS.includes(kind)) bad('provenance.kind must be "live-api", "rehearsal" or "mock"');
  if (kind === 'live-api' && pv.apiHost !== REAL_API_HOST) bad(`a live-api run must have provenance.apiHost "${REAL_API_HOST}" (it has ${pv.apiHost === undefined ? 'none' : JSON.stringify(pv.apiHost)})`);
  if (pv.engineDirty !== undefined && typeof pv.engineDirty !== 'boolean') bad('provenance.engineDirty must be true or false');
  if (!isStr(pv.recordedAt) || Number.isNaN(Date.parse(pv.recordedAt))) bad('provenance.recordedAt must be an ISO time');
  if (!pv.models || !isStr(pv.models.research) || !isStr(pv.models.helper)) bad('provenance.models needs research and helper');
  const pr = pv.prices || {};
  if (!isStr(pr.asOf) || !isStr(pr.source) || !/^https:\/\//.test(pr.source || '')) bad('provenance.prices needs asOf and an https source');
  if (!isNum(pr.searchUsd)) bad('provenance.prices.searchUsd must be a number');
  if (pv.models) for (const m of [pv.models.research, pv.models.helper]) {
    const t = pr.perMTok && pr.perMTok[m];
    if (!t || !isNum(t.in) || !isNum(t.out)) bad(`provenance.prices.perMTok has no price for ${m}`);
  }
  if (!isInt(pv.apiMessageCount) || pv.apiMessageCount < 0) bad('provenance.apiMessageCount must be a whole number');
  if (kind === 'mock' && pv.apiMessageCount !== 0) bad('a mock run must have apiMessageCount 0');
  if (!isStr(pv.engineCommit)) bad('provenance.engineCommit is missing');
  if (!isStr(pv.memoryAtStart)) bad('provenance.memoryAtStart is missing');

  if (!run.caps || !isNum(run.caps.withoutUsd) || !isNum(run.caps.withUsd)) bad('caps needs withoutUsd and withUsd');
  // Optional (run files recorded before it existed have none): the line the
  // page shows with the answers, such as "Not legal advice".
  if (run.notice !== undefined && (!isStr(run.notice) || !run.notice.trim())) bad('notice, when present, must be a sentence');

  const contexts = Array.isArray(run.contexts) ? run.contexts : (bad('contexts must be a list'), []);
  const ctxIds = new Set(contexts.map((c) => c && c.id));
  for (const c of contexts) if (!c || !isStr(c.id) || !isStr(c.label)) bad('each context needs id and label');
  const questions = Array.isArray(run.questions) ? run.questions : (bad('questions must be a list'), []);
  for (const q of questions) {
    if (!q || !isInt(q.n) || !isStr(q.text) || !q.text.trim()) bad('each question needs n and text');
    else if (!ctxIds.has(q.contextId) && q.contextId !== 'unlisted') bad(`question ${q.n} has an unknown contextId`);
  }

  const facts = Array.isArray(run.facts) ? run.facts : (bad('facts must be a list'), []);
  const factIds = new Set();
  for (const f of facts) {
    if (!f || !isStr(f.id)) { bad('a fact has no id'); continue; }
    if (factIds.has(f.id)) bad(`fact ${f.id} appears twice`);
    factIds.add(f.id);
    if (!ctxIds.has(f.contextId)) bad(`fact ${f.id} has an unknown contextId`);
    if (!isStr(f.claim) || !f.claim.trim()) bad(`fact ${f.id} has no claim`);
    const s = f.source || {};
    if (!isStr(s.title) || !isStr(s.url) || !isStr(s.domain) || !isStr(s.kind)) bad(`fact ${f.id} needs source title, url, domain and kind`);
    if (!isInt(f.filedAtStep) || f.filedAtStep < 0) bad(`fact ${f.id} filedAtStep must be a whole number (0 = on file at the start)`);
    if (!Array.isArray(f.usedAtSteps) || !f.usedAtSteps.every(isInt)) bad(`fact ${f.id} usedAtSteps must be step numbers`);
    if (!Array.isArray(f.links)) bad(`fact ${f.id} links must be a list`);
    if (kind === 'live-api' && /example\.test/.test(s.url || '')) bad(`fact ${f.id} in a live run cites a test source`);
    if (s.basis !== undefined && !FACT_SOURCE_BASES.includes(s.basis)) bad(`fact ${f.id} source.basis must be one of ${FACT_SOURCE_BASES.join(', ')}`);
  }
  for (const f of facts) for (const l of (f && f.links) || []) if (!factIds.has(l)) bad(`fact ${f.id} links to unknown fact ${l}`);

  const steps = Array.isArray(run.steps) ? run.steps : (bad('steps must be a list'), []);
  if (steps.length !== questions.length) bad('there must be one step per question');
  steps.forEach((s, i) => {
    const q = questions[i];
    if (!s || !q || s.n !== q.n) { bad(`step ${i + 1} does not match its question`); return; }
    for (const agent of ['without', 'with']) {
      const h = s[agent];
      const where = `step ${s.n} ${agent}`;
      if (!h) { bad(`${where} is missing`); continue; }
      if (!STATUSES.includes(h.status)) bad(`${where} status must be ok, error or capped`);
      if (!isNum(h.ms) || h.ms < 0) bad(`${where} ms must be a number`);
      if (h.status === 'ok' && (!isNum(h.startMs) || h.startMs < 0)) bad(`${where} startMs must be a number`);
      if (!isNum(h.costUsd) || h.costUsd < 0) bad(`${where} costUsd must be a number`);
      if (!isInt(h.searches) || h.searches < 0) bad(`${where} searches must be a whole number`);
      if (!h.tokens || !isInt(h.tokens.in) || !isInt(h.tokens.out)) bad(`${where} tokens needs in and out`);
      if (h.status === 'ok' && (!isStr(h.answer) || !h.answer.trim())) bad(`${where} is ok but has no answer`);
      if (h.sourcesBasis !== undefined && !SOURCE_BASES.includes(h.sourcesBasis)) bad(`${where} sourcesBasis must be one of ${SOURCE_BASES.join(', ')}`);
      if (h.costEstimated !== undefined && h.costEstimated !== true) bad(`${where} costEstimated is only ever true`);
      if (h.retries !== undefined && (!isInt(h.retries) || h.retries < 1 || !isNum(h.retryWaitMs) || h.retryWaitMs < 0)) bad(`${where} retries must be a positive whole number with retryWaitMs`);
      if (h.failedAttempt !== undefined) {
        const fa = h.failedAttempt;
        if (!fa || !isNum(fa.ms) || fa.ms < 0 || !isNum(fa.costUsd) || fa.costUsd < 0 || !isStr(fa.error)) bad(`${where} failedAttempt needs ms, costUsd and error`);
        else if (h.costEstimated !== true) bad(`${where} has a failed attempt but is not marked costEstimated`);
      }
      if (h.exactWording !== undefined && (typeof h.exactWording !== 'boolean' || h.tier !== 'exact')) bad(`${where} exactWording is only for tier exact, true or false`);
      if (!Array.isArray(h.sources)) bad(`${where} sources must be a list`);
      else for (const src of h.sources) if (!src || !isStr(src.url) || !isStr(src.title) || !isStr(src.domain)) bad(`${where} has a malformed source`);
      if (h.status === 'ok' && kind === 'live-api' && /^Test answer/.test(h.answer || '')) bad(`${where} in a live run has a scripted answer`);
      if (agent === 'without') continue;
      if (h.status === 'ok') {
        if (!OUTCOMES.includes(h.outcome)) bad(`${where} has an unknown outcome`);
        if (!TIERS.includes(h.tier)) bad(`${where} has an unknown tier`);
        else if (TIER_FOR[h.outcome] && !TIER_FOR[h.outcome].includes(h.tier)) bad(`${where} outcome ${h.outcome} does not fit tier ${h.tier}`);
        if (h.outcome === 'not_reused' && !(h.refused && h.refused.length)) bad(`${where} is not_reused but lists no refused fact`);
        if (h.outcome === 'went_out' && h.refused && h.refused.length) bad(`${where} is went_out but lists refused facts`);
        if (h.outcome === 'half_on_file' && !(h.gap && ['web', 'model'].includes(h.gap.how) && isStr(h.gap.had) && isStr(h.gap.missing))) bad(`${where} is half_on_file but gap is incomplete`);
        if (['on_file', 'half_on_file'].includes(h.outcome) && !(h.used && h.used.length)) bad(`${where} is served from memory but uses no fact`);
      }
      for (const k of ['used', 'filed']) {
        if (!Array.isArray(h[k])) { bad(`${where} ${k} must be a list`); continue; }
        for (const id of h[k]) if (!factIds.has(id)) bad(`${where} ${k} names unknown fact ${id}`);
      }
      if (!Array.isArray(h.refused)) bad(`${where} refused must be a list`);
      else for (const r of h.refused) {
        if (!r || !factIds.has(r.factId) || !isStr(r.claim) || !ctxIds.has(r.contextId)) bad(`${where} has a malformed refused entry`);
        else if (r.contextId === q.contextId) bad(`${where} refused a fact from its own context`);
      }
      if (!isStr(h.why) || !h.why.trim()) bad(`${where} has no why sentence`);
      if (!Array.isArray(h.phases) || !h.phases.every((ph) => ph && isStr(ph.label) && isNum(ph.ms))) bad(`${where} phases must be {label, ms}`);
    }
    if (s.check !== null && s.check !== undefined) {
      const c = s.check;
      if (!(c.agrees === true || c.agrees === false || c.agrees === null) || !isStr(c.by) || !isStr(c.note)) bad(`step ${s.n} check is malformed`);
    }
  });

  if (!run.totals) bad('totals are missing');
  else if (steps.length === questions.length) {
    const t = totalsOf(steps, facts, questions);
    const r = run.totals;
    const cmp = (a, b, tol, name) => { if (!near(a, b, tol)) bad(`totals.${name} is ${a}, but the steps give ${b}`); };
    for (const a of ['without', 'with']) {
      if (!r[a]) { bad(`totals.${a} is missing`); continue; }
      cmp(r[a].costUsd, t[a].costUsd, 1e-5, `${a}.costUsd`);
      cmp(r[a].ms, t[a].ms, 1, `${a}.ms`);
      cmp(r[a].answered, t[a].answered, 0, `${a}.answered`);
    }
    if (r.with) for (const k of ['onFile', 'halfOnFile', 'wentOut', 'notReused', 'freshOnly']) cmp(r.with[k], t.with[k], 0, `with.${k}`);
    cmp(r.cheaperPct, t.cheaperPct, 0.11, 'cheaperPct');
    cmp(r.fasterPct, t.fasterPct, 0.11, 'fasterPct');
    cmp(r.memoryAnswersChecked, t.memoryAnswersChecked, 0, 'memoryAnswersChecked');
    cmp(r.memoryAnswersAgreed, t.memoryAnswersAgreed, 0, 'memoryAnswersAgreed');
    cmp(r.factsReusedAcrossContexts, t.factsReusedAcrossContexts, 0, 'factsReusedAcrossContexts');
    // Fields added after the first mock files; checked whenever present.
    if (r.with) for (const k of ['exactRepeats', 'gateMatches']) if (r.with[k] !== undefined) cmp(r.with[k], t.with[k], 0, `with.${k}`);
    for (const k of ['memoryAnswers', 'costEstimatedSteps']) if (r[k] !== undefined) cmp(r[k], t[k], 0, k);
    if (r.allAnswered !== undefined && r.allAnswered !== t.allAnswered) bad(`totals.allAnswered is ${r.allAnswered}, but the steps give ${t.allAnswered}`);
    if (r.memoryAnswersNotChecked !== undefined && JSON.stringify(r.memoryAnswersNotChecked) !== JSON.stringify(t.memoryAnswersNotChecked)) bad('totals.memoryAnswersNotChecked does not match the steps');
    if (r.comparable !== undefined) {
      const c = r.comparable || {}; const u = t.comparable;
      if (JSON.stringify(c.steps) !== JSON.stringify(u.steps)) bad('totals.comparable.steps does not match the steps');
      cmp(c.withoutUsd, u.withoutUsd, 1e-5, 'comparable.withoutUsd');
      cmp(c.withUsd, u.withUsd, 1e-5, 'comparable.withUsd');
      cmp(c.withoutMs, u.withoutMs, 1, 'comparable.withoutMs');
      cmp(c.withMs, u.withMs, 1, 'comparable.withMs');
      cmp(c.cheaperPct, u.cheaperPct, 0.11, 'comparable.cheaperPct');
      cmp(c.fasterPct, u.fasterPct, 0.11, 'comparable.fasterPct');
    }
  }
  return p;
}

// Pure: builds totals from steps (run-file shape). `facts` and `questions`
// are optional and only used for factsReusedAcrossContexts.
const round = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : 0);
const pct = (a, b) => (b > 0 ? Math.round((b - a) / b * 1000) / 10 : null);

// Pure: builds totals from steps (run-file shape). `facts` is optional and
// only used for factsReusedAcrossContexts.
function totalsOf(steps, facts = [], questions = null) {
  const t = {
    without: { costUsd: 0, ms: 0, answered: 0 },
    with: { costUsd: 0, ms: 0, answered: 0, onFile: 0, halfOnFile: 0, wentOut: 0, notReused: 0, freshOnly: 0, exactRepeats: 0, gateMatches: 0 },
    cheaperPct: null, fasterPct: null, memoryAnswersChecked: 0, memoryAnswersAgreed: 0, factsReusedAcrossContexts: 0,
    memoryAnswers: 0, memoryAnswersNotChecked: [], allAnswered: true, costEstimatedSteps: 0,
    comparable: { steps: [], withoutUsd: 0, withUsd: 0, withoutMs: 0, withMs: 0, cheaperPct: null, fasterPct: null },
  };
  const key = { on_file: 'onFile', half_on_file: 'halfOnFile', went_out: 'wentOut', not_reused: 'notReused', fresh_only: 'freshOnly' };
  const factCtx = new Map(facts.map((f) => [f.id, f.contextId]));
  const qCtx = new Map((questions || []).map((q) => [q.n, q.contextId]));
  for (const s of steps) {
    for (const a of ['without', 'with']) {
      const h = s[a];
      if (!h) continue;
      t[a].costUsd += h.costUsd || 0;
      t[a].ms += h.ms || 0;
      if (h.status === 'ok') t[a].answered++;
    }
    if (s.with && s.with.status === 'ok' && key[s.with.outcome]) t.with[key[s.with.outcome]]++;
    // How memory answered: an exact repeat (no model at all) or a reworded
    // question the small-model gate matched to facts on file.
    if (s.with && s.with.status === 'ok' && s.with.outcome === 'on_file') {
      if (s.with.tier === 'exact') t.with.exactRepeats++;
      else if (s.with.tier === 'gate') t.with.gateMatches++;
    }
    const memoryAnswer = !!(s.with && s.with.status === 'ok' && ['on_file', 'half_on_file'].includes(s.with.outcome));
    if (memoryAnswer) {
      t.memoryAnswers++;
      if (!(s.check && typeof s.check.agrees === 'boolean')) t.memoryAnswersNotChecked.push(s.n);
    }
    for (const a of ['without', 'with']) if (s[a] && s[a].costEstimated) t.costEstimatedSteps++;
    // The comparable part: questions both agents answered.
    const bothOk = !!(s.without && s.with && s.without.status === 'ok' && s.with.status === 'ok');
    if (!bothOk) t.allAnswered = false;
    else {
      t.comparable.steps.push(s.n);
      t.comparable.withoutUsd += s.without.costUsd || 0;
      t.comparable.withUsd += s.with.costUsd || 0;
      t.comparable.withoutMs += s.without.ms || 0;
      t.comparable.withMs += s.with.ms || 0;
    }
    if (s.check && typeof s.check.agrees === 'boolean') {
      t.memoryAnswersChecked++;
      if (s.check.agrees) t.memoryAnswersAgreed++;
    }
    if (s.with && Array.isArray(s.with.used)) {
      const ctxId = qCtx.get(s.n);
      for (const id of s.with.used) if (ctxId && factCtx.has(id) && factCtx.get(id) !== ctxId) t.factsReusedAcrossContexts++;
    }
  }
  t.without.costUsd = round(t.without.costUsd, 6);
  t.with.costUsd = round(t.with.costUsd, 6);
  t.without.ms = round(t.without.ms, 1);
  t.with.ms = round(t.with.ms, 1);
  t.cheaperPct = pct(t.with.costUsd, t.without.costUsd);
  t.fasterPct = pct(t.with.ms, t.without.ms);
  const c = t.comparable;
  c.withoutUsd = round(c.withoutUsd, 6); c.withUsd = round(c.withUsd, 6);
  c.withoutMs = round(c.withoutMs, 1); c.withMs = round(c.withMs, 1);
  c.cheaperPct = pct(c.withUsd, c.withoutUsd);
  c.fasterPct = pct(c.withMs, c.withoutMs);
  if (!steps.length) t.allAnswered = false;
  return t;
}

// index.json: { runs: [{ id, title, kind, file }], default }
function validateIndex(index) {
  const p = [];
  if (!index || !Array.isArray(index.runs)) return ['index.runs must be a list'];
  const ids = new Set();
  for (const r of index.runs) {
    if (!r || !isStr(r.id) || !isStr(r.title) || !KINDS.includes(r.kind) || !isStr(r.file)) p.push('each index entry needs id, title, kind and file');
    else if (!/^[a-z0-9][a-z0-9-]*\.json$/.test(r.file)) p.push(`index file name ${r.file} is not a plain run file name`);
    if (r && ids.has(r.id)) p.push(`index lists ${r.id} twice`);
    if (r) ids.add(r.id);
  }
  if (!ids.has(index.default)) p.push('index.default must name a listed run');
  if (index.runs.some((r) => r && r.kind === 'live-api') && index.runs.some((r) => r && r.kind !== 'live-api')) p.push('index lists test data (mock or rehearsal) beside real runs');
  return p;
}

// A run that may be shown as a real result: every question answered by both
// agents, nothing capped, failed or stopped, and the file matches the
// contract. Returns the plain reasons it is not (empty when publishable).
function publishProblems(run) {
  const why = [];
  for (const s of (run && run.steps) || []) {
    for (const a of ['without', 'with']) {
      const h = s[a];
      const who = a === 'with' ? 'With Habitat' : 'Without Habitat';
      if (!h) why.push(`question ${s.n}: ${who} has no result`);
      else if (h.status === 'capped') why.push(`question ${s.n}: ${who} was stopped by its spending cap`);
      else if (h.status !== 'ok') why.push(`question ${s.n}: ${who}: ${h.note || h.why || 'failed'}`);
    }
  }
  if (run && run.provenance && /stopped before it finished/.test(run.provenance.note || '')) why.push('the run was stopped before it finished');
  if (run && run.provenance && run.provenance.kind === 'rehearsal') why.push(`rehearsal: recorded through ${run.provenance.apiHost || 'an address other than api.anthropic.com'}, not ${REAL_API_HOST}, so it is test data and is never published`);
  for (const p of validateRun(run)) why.push('contract: ' + p);
  return why;
}

module.exports = { validateRun, validateIndex, totalsOf, publishProblems, OUTCOMES, TIERS, KINDS, REAL_API_HOST };
  } };

  // ---- browser shims for the Node built-ins and packages above (SHIMS in demo/build-browser-engine.js) ----
  SHIM_BODIES["@anthropic-ai/sdk"] = function (module) {
    function Anthropic() { throw new Error('The browser engine has no Anthropic SDK: the demo transport (demo/transport.js) makes the calls.'); }
    Anthropic.default = Anthropic;
    module.exports = Anthropic;
  };
  SHIM_BODIES["@netlify/blobs"] = function (module) {
    module.exports = { getStore: function () { throw new Error('Netlify Blobs is not available in the browser.'); } };
  };
  SHIM_BODIES["crypto"] = function (module) {
    function randomBytes(n) {
      const bytes = new Uint8Array(n);
      const c = root.crypto;
      if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
      else for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
      return {
        length: n,
        toString: function (encoding) {
          if (encoding !== 'hex') throw new Error('crypto shim: only hex is supported');
          let s = '';
          for (let i = 0; i < n; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
          return s;
        },
      };
    }
    module.exports = { randomBytes };
  };
  SHIM_BODIES["fs"] = function (module, exports, require) {
    // The brain's files, in memory: path -> text. Directories are a set of paths.
    const path = require('path');
    const files = new Map();
    const dirs = new Set(['/', '/tmp']);
    const abs = (p) => path.resolve(String(p));
    const fsError = (code, op, p) => {
      const e = new Error(code + ': ' + (code === 'ENOENT' ? 'no such file or directory' : 'file already exists') + ', ' + op + " '" + p + "'");
      e.code = code; e.syscall = op; e.path = p;
      return e;
    };
    const needDir = (p, op) => { if (!dirs.has(path.dirname(p))) throw fsError('ENOENT', op, p); };
    const mkdirAll = (p) => { for (let d = p; !dirs.has(d); d = path.dirname(d)) dirs.add(d); };
    const randomTail = () => { let s = ''; for (let i = 0; i < 6; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36)); return s; };
    function rm(p, opts) {
      p = abs(p);
      const under = p === '/' ? '/' : p + '/';
      let found = files.delete(p);
      if (dirs.has(p)) {
        const inside = [...files.keys()].filter((f) => f.startsWith(under)).concat([...dirs].filter((d) => d.startsWith(under)));
        if (inside.length && !(opts && opts.recursive)) throw fsError('ENOTEMPTY', 'rm', p);
        for (const f of inside) { files.delete(f); dirs.delete(f); }
        if (p !== '/' && p !== '/tmp') dirs.delete(p);
        found = true;
      }
      if (!found && !(opts && opts.force)) throw fsError('ENOENT', 'rm', p);
    }
    module.exports = {
      existsSync: (p) => files.has(abs(p)) || dirs.has(abs(p)),
      readFileSync: (p) => { p = abs(p); if (!files.has(p)) throw fsError('ENOENT', 'open', p); return files.get(p); },
      writeFileSync: (p, data) => { p = abs(p); needDir(p, 'open'); files.set(p, String(data)); },
      appendFileSync: (p, data) => { p = abs(p); needDir(p, 'open'); files.set(p, (files.get(p) || '') + String(data)); },
      mkdirSync: (p, opts) => {
        p = abs(p);
        if (opts && opts.recursive) { mkdirAll(p); return; }
        if (dirs.has(p) || files.has(p)) throw fsError('EEXIST', 'mkdir', p);
        needDir(p, 'mkdir'); dirs.add(p);
      },
      mkdtempSync: (prefix) => { let p; do { p = abs(prefix + randomTail()); } while (dirs.has(p)); needDir(p, 'mkdtemp'); dirs.add(p); return p; },
      renameSync: (from, to) => {
        from = abs(from); to = abs(to);
        if (!files.has(from)) throw fsError('ENOENT', 'rename', from);
        needDir(to, 'rename');
        files.set(to, files.get(from)); files.delete(from);
      },
      unlinkSync: (p) => { p = abs(p); if (!files.delete(p)) throw fsError('ENOENT', 'unlink', p); },
      statSync: (p) => {
        p = abs(p);
        if (files.has(p)) return { size: files.get(p).length, isFile: () => true, isDirectory: () => false };
        if (dirs.has(p)) return { size: 0, isFile: () => false, isDirectory: () => true };
        throw fsError('ENOENT', 'stat', p);
      },
      promises: { rm: (p, opts) => new Promise((resolve) => resolve(rm(p, opts))) },
    };
  };
  SHIM_BODIES["os"] = function (module) {
    module.exports = { tmpdir: function () { return '/tmp'; } };
  };
  SHIM_BODIES["path"] = function (module) {
    // posix only, from '/'.
    function normalize(p) {
      const abs = p.charAt(0) === '/';
      const out = [];
      for (const part of p.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); continue; }
        out.push(part);
      }
      const s = (abs ? '/' : '') + out.join('/');
      return s || (abs ? '/' : '.');
    }
    function join() { return normalize(Array.prototype.filter.call(arguments, Boolean).join('/')); }
    function resolve() {
      let r = '';
      for (let i = arguments.length - 1; i >= 0 && r.charAt(0) !== '/'; i--) if (arguments[i]) r = arguments[i] + (r ? '/' + r : '');
      return normalize(r.charAt(0) === '/' ? r : '/' + r);
    }
    function dirname(p) {
      const s = normalize(p);
      const i = s.lastIndexOf('/');
      return i < 0 ? '.' : i === 0 ? '/' : s.slice(0, i);
    }
    module.exports = { sep: '/', normalize, join, resolve, dirname };
  };

  // ---- the loader (LOADER in demo/build-browser-engine.js) ----
  var loader = (function (MODULES, SHIM_BODIES, ENTRY_ID) {
  const PROCESS = { env: {}, pid: 1, browser: true };
  const cache = {};
  function load(id) {
    if (cache[id]) return cache[id].exports;
    const mod = { id, exports: {} };
    if (id.indexOf('shim:') === 0) {
      cache[id] = mod;
      SHIM_BODIES[id.slice(5)](mod, mod.exports, (name) => load('shim:' + name));
      return mod.exports;
    }
    const def = MODULES[id];
    if (!def) throw new Error(GLOBAL_NAME + ': no module ' + id);
    cache[id] = mod;
    const req = (spec) => {
      const to = def.requires[spec];
      if (!to) throw new Error(GLOBAL_NAME + ': ' + id + ' requires "' + spec + '", which is not in the browser bundle');
      return load(to);
    };
    try {
      def.fn.call(mod.exports, mod.exports, req, mod, def.file, def.dir, PROCESS);
    } catch (e) {
      delete cache[id];
      throw e;
    }
    return mod.exports;
  }
  return {
    require: (id) => { load(ENTRY_ID); return load(String(id)); },
    modules: Object.keys(MODULES),
  };
})(MODULES, SHIM_BODIES, "demo/engine.js");
  root[GLOBAL_NAME] = { require: loader.require, modules: loader.modules, sourceHash: SOURCE_HASH };
})(typeof globalThis !== 'undefined' ? globalThis : this);
