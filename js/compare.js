// Pure: what the results show, worked out from the run files (model.js prepare()).
// The three headline metrics (cheaper, faster, right answers), what happened,
// day one against day two, the exact-wording cache, the cost of both agents
// as the questions accumulate, and one row per question with everything the
// row opens to. No DOM, so demo/dev/page-compare.test.js can check every
// figure against the run files. Nothing here is typed in: every number is a
// count, a sum or an average of the steps the runs recorded.
import { itemOf, markOf, stateLabel, headline, kindOf } from './narrate.js';
import { STATES } from './states.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const avg = (xs) => (xs.length ? sum(xs) / xs.length : null);
const pctLess = (a, b) => (b > 0 ? (1 - a / b) * 100 : null);

// Cheaper overall: the whole run with Habitat against the whole run without it.
// When the two agents did not answer the same questions, only the ones both answered.
export function cheaperCard(model) {
  const h = headline(model);
  return {
    pct: isNum(h.cheaper) ? h.cheaper : null,
    withUsd: h.w, withoutUsd: h.wo,
    all: h.all, n: h.n,
    more: isNum(h.cheaper) && h.cheaper < 0,
  };
}

// Faster: total time with Habitat against total time without it, on the same questions.
export function fasterCard(model) {
  const h = headline(model);
  return {
    pct: isNum(h.faster) ? h.faster : null,
    withMs: h.wMs, withoutMs: h.woMs,
    all: h.all, n: h.n,
    slower: isNum(h.faster) && h.faster < 0,
  };
}

// Per reused answer: on the questions Habitat answered from the brain, what its
// answer cost against what researching the same question cost the other agent.
// A word-for-word repeat costs nothing (no model call), so the average can be 0;
// then there is no multiple to give and the card says the answer was free.
function reusePairs(model) {
  return model.lanes.with.items
    .filter((i) => i.reached && i.ok && i.outcomeKey === 'on_file')
    .map((w) => ({ w, wo: itemOf(model, 'without', w.n) }))
    .filter((p) => p.wo && p.wo.reached && p.wo.ok);
}
function reuseOfPairs(pairs) {
  if (!pairs.length) return { n: 0, reuseUsd: null, researchUsd: null, multiple: null, free: false, reuseMs: null, researchMs: null, steps: [] };
  const reuseUsd = avg(pairs.map((p) => p.w.costUsd));
  const researchUsd = avg(pairs.map((p) => p.wo.costUsd));
  return {
    n: pairs.length,
    steps: pairs.map((p) => p.w.n),
    reuseUsd, researchUsd,
    multiple: reuseUsd > 0 ? researchUsd / reuseUsd : null,
    free: reuseUsd === 0,
    reuseMs: avg(pairs.map((p) => p.w.ms)),
    researchMs: avg(pairs.map((p) => p.wo.ms)),
  };
}
export function reuseCard(model) {
  return reuseOfPairs(reusePairs(model));
}

// Checked: each answer that came from the brain (whole or half) was compared with fresh
// research of the same question (the run's agreement check). How many matched, from the
// steps themselves, so a live run is counted the same way as a recorded one. wrongState is
// the run's own count of facts used for a question in another state (validate.js).
export function checkedCard(model) {
  const checks = model.lanes.with.items
    .filter((i) => i.reached && i.ok && i.fromMemory)
    .map((i) => (model.stepByN.get(i.n) || {}).check)
    .filter((c) => c && typeof c.agrees === 'boolean');
  const t = model.run.totals || {};
  return {
    n: checks.length,
    agreed: checks.filter((c) => c.agrees).length,
    wrongState: isNum(t.factsReusedAcrossContexts) ? t.factsReusedAcrossContexts : null,
  };
}

// Both agents' spend, added up question by question. null once an agent has
// no recorded answer for a question (stopped by a cap, or a live run stopped).
export function costSeries(model) {
  return model.questions.map((q) => {
    const wo = itemOf(model, 'without', q.n);
    const w = itemOf(model, 'with', q.n);
    return {
      n: q.n,
      without: wo && wo.reached ? wo.cumUsd : null,
      with: w && w.reached ? w.cumUsd : null,
      withoutStep: wo && wo.reached ? wo.costUsd : null,
      withStep: w && w.reached ? w.costUsd : null,
      mark: (markOf(model, 'with', q.n) || {}).mark || null,
    };
  });
}

// One row per question: both agents' time and cost, how With Habitat answered, and what it saved.
export function tableRows(model) {
  return model.questions.map((q) => {
    const wo = itemOf(model, 'without', q.n);
    const w = itemOf(model, 'with', q.n);
    const half = (it) => (it && it.reached ? { ms: it.ms, usd: it.costUsd, ok: it.ok } : null);
    const a = half(wo);
    const b = half(w);
    const savedPct = a && b && a.ok && b.ok && a.usd > 0 ? (1 - b.usd / a.usd) * 100 : null;
    const stateId = q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
    return {
      n: q.n, text: q.text, stateId, state: stateId ? stateLabel(model, stateId) : null,
      without: a, with: b, mark: markOf(model, 'with', q.n), savedPct,
    };
  });
}

// "1,388×", "23×", "4.2×"
export function multipleText(x) {
  if (!isNum(x) || x <= 0) return '—';
  if (x >= 100) return Math.round(x).toLocaleString('en-US') + '×';
  if (x >= 10) return Math.round(x) + '×';
  return (Math.round(x * 10) / 10).toString() + '×';
}

// Dollars in a card: two places from a cent up, otherwise enough places to show the amount.
export function usdCard(x) {
  if (!isNum(x)) return '—';
  const a = Math.abs(x);
  const sign = x < 0 ? '-' : '';
  if (a === 0) return '$0';
  if (a >= 0.01) return sign + '$' + a.toFixed(2);
  if (a >= 0.001) return sign + '$' + a.toFixed(3);
  if (a >= 0.0001) return sign + '$' + a.toFixed(4);
  return sign + '$' + a.toFixed(5);
}

// A small amount with two significant digits, so a reader can divide the two figures shown:
// "$0.000048", "$0.032". From a dime up, as usdCard.
export function usdFine(x) {
  if (!isNum(x)) return '—';
  const a = Math.abs(x);
  if (a === 0 || a >= 0.1) return usdCard(x);
  const places = Math.min(8, Math.max(2, 1 - Math.floor(Math.log10(a))));
  return (x < 0 ? '-' : '') + '$' + a.toFixed(places);
}

// A table cell: "$0" only for nothing at all, "<$0.001" for a paid sliver, then cents.
export function usdCell(x) {
  if (!isNum(x)) return '—';
  if (x === 0) return '$0';
  if (x > 0 && x < 0.001) return '<$0.001';
  return '$' + x.toFixed(x < 0.01 ? 3 : 2);
}

// Seconds in a card: "132 s"; under ten seconds with one place, "0.8 s"; under 0.1 s, "under 0.1 s".
export function secsCard(ms) {
  if (!isNum(ms)) return '—';
  if (ms < 50) return 'under 0.1 s';
  const s = ms / 1000;
  return (s < 10 ? s.toFixed(1) : Math.round(s).toLocaleString('en-US')) + ' s';
}

// "40%": whole numbers, the same rounding as the sentences above the cards; "under 1%" for a sliver.
export function pctCard(x) {
  if (!isNum(x)) return '—';
  const a = Math.abs(x);
  return a > 0 && a < 0.5 ? 'under 1%' : Math.round(a) + '%';
}

// Round tick marks for a dollar axis from 0 to at least max: 3 to 5 steps.
export function usdTicks(max) {
  if (!isNum(max) || max <= 0) return [0];
  const steps = [0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
  const step = steps.find((s) => max / s <= 4) || 100;
  const out = [];
  for (let v = 0; v < max + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// ===================================================================================
// The whole recording: every day together. days: [{ model, label }], in order.
// ===================================================================================

// How With Habitat answered one landed step, in the results' four kinds (the run strip's
// colors): 'brain' (whole from the brain), 'half', 'warn' (another state's rule matched
// the words and was set aside, then researched), 'web' (researched), or 'none'.
export function kindKey(model, n) {
  const m = markOf(model, 'with', n);
  return m ? m.mark : 'none';
}

// The questions both agents answered: the only ones the money and time figures compare.
function bothAnswered(model) {
  return model.questions.map((q) => q.n).filter((n) => {
    const a = itemOf(model, 'without', n);
    const b = itemOf(model, 'with', n);
    return Boolean(a && b && a.reached && a.ok && b.reached && b.ok);
  });
}

// An answer that used a fact filed for another state than the one it was asked about.
function usedWrongState(model, n) {
  const it = itemOf(model, 'with', n);
  const q = model.questions.find((x) => x.n === n);
  if (!it || !it.reached || !it.ok || !q || !q.contextId || q.contextId === 'unlisted') return false;
  return (it.half.used || []).some((id) => {
    const f = model.factById.get(id);
    return f && f.contextId && f.contextId !== q.contextId;
  });
}

// One day's counts, all from its steps.
export function dayCounts(model) {
  const items = model.lanes.with.items.filter((i) => i.reached && i.ok);
  const k = (i) => kindOf(i.half);
  const exact = items.filter((i) => k(i) === 'exact' && i.half.exactWording !== false).length;
  const meaning = items.filter((i) => k(i) === 'memory' || (k(i) === 'exact' && i.half.exactWording === false)).length;
  const half = items.filter((i) => k(i) === 'half').length;
  const wrong = items.filter((i) => k(i) === 'wrong').length;
  const fresh = items.filter((i) => k(i) === 'fresh').length;
  const web = items.filter((i) => ['web', 'wrong', 'fresh'].includes(k(i))).length;
  const both = new Set(bothAnswered(model));
  const searches = (agent) => sum(model.lanes[agent].items.filter((i) => i.reached && both.has(i.n)).map((i) => (isNum(i.half && i.half.searches) ? i.half.searches : 0)));
  const checks = items.filter((i) => i.fromMemory).map((i) => ({ n: i.n, c: (model.stepByN.get(i.n) || {}).check })).filter((x) => x.c && typeof x.c.agrees === 'boolean');
  const facts = model.run.facts;
  const landed = new Set(model.lanes.with.items.filter((i) => i.reached).map((i) => i.n));
  return {
    questions: model.questions.length,
    answered: items.length,
    whole: exact + meaning, exact, meaning, half, fromBrain: exact + meaning + half,
    web, wrong, fresh,
    searchesWithout: searches('without'), searchesWith: searches('with'),
    checked: checks.length,
    matched: checks.filter((x) => x.c.agrees).length,
    notMatched: checks.filter((x) => !x.c.agrees).map((x) => x.n),
    wrongStateUsed: items.filter((i) => usedWrongState(model, i.n)).length,
    factsStart: facts.filter((f) => f.filedAtStep === 0).length,
    factsEnd: facts.filter((f) => !isNum(f.filedAtStep) || f.filedAtStep === 0 || landed.has(f.filedAtStep)).length,
  };
}

// One day: its counts and its money and time (headline(): the file's totals when both
// agents answered everything, otherwise only the questions both answered).
export function dayOf(model) {
  const h = headline(model);
  return { ...dayCounts(model), all: h.all, n: h.n, withUsd: h.w, withoutUsd: h.wo, withMs: h.wMs, withoutMs: h.woMs, cheaperPct: h.cheaper, fasterPct: h.faster };
}

// Every day added up. The percentages are worked out from the sums, never averaged.
export function overallOf(days) {
  const per = days.map((d) => dayOf(d.model));
  const add = (k) => sum(per.map((p) => (isNum(p[k]) ? p[k] : 0)));
  const o = {
    days: per.length,
    all: per.every((p) => p.all),
    n: add('n'),
    withUsd: add('withUsd'), withoutUsd: add('withoutUsd'),
    withMs: add('withMs'), withoutMs: add('withoutMs'),
  };
  for (const k of ['questions', 'answered', 'whole', 'exact', 'meaning', 'half', 'fromBrain', 'web', 'wrong', 'fresh', 'searchesWithout', 'searchesWith', 'checked', 'matched', 'wrongStateUsed']) o[k] = add(k);
  o.notMatched = per.flatMap((p, i) => p.notMatched.map((n) => ({ day: i, n })));
  o.cheaperPct = pctLess(o.withUsd, o.withoutUsd);
  o.fasterPct = pctLess(o.withMs, o.withoutMs);
  o.searchesAvoided = o.searchesWithout - o.searchesWith;
  o.perDay = per;
  return o;
}

// What a cache keyed on exact wording alone would have saved: the Without Habitat cost of
// the questions With Habitat answered as a word-for-word repeat, over all Without Habitat
// spent (both on the questions both agents answered). Habitat's own saving beside it.
export function cacheOf(days) {
  let cacheUsd = 0;
  let repeats = 0;
  for (const { model } of days) {
    const both = new Set(bothAnswered(model));
    for (const it of model.lanes.with.items) {
      if (!both.has(it.n) || it.outcomeKey !== 'on_file' || it.half.tier !== 'exact' || it.half.exactWording === false) continue;
      repeats++;
      cacheUsd += itemOf(model, 'without', it.n).costUsd;
    }
  }
  const o = overallOf(days);
  return {
    repeats, cacheUsd,
    withoutUsd: o.withoutUsd,
    cachePct: o.withoutUsd > 0 ? (cacheUsd / o.withoutUsd) * 100 : null,
    habitatPct: o.cheaperPct,
    habitatUsd: o.withoutUsd - o.withUsd,
  };
}

// Per reused answer, every day pooled.
export function reuseOf(days) {
  return reuseOfPairs(days.flatMap((d) => reusePairs(d.model)));
}

// Both agents' spend added up question by question across every day, in order. day: which day.
export function seriesOf(days) {
  const out = [];
  let wo0 = 0;
  let w0 = 0;
  days.forEach(({ model }, day) => {
    const rows = costSeries(model);
    for (const r of rows) {
      out.push({
        ...r, day,
        without: r.without === null ? null : wo0 + r.without,
        with: r.with === null ? null : w0 + r.with,
      });
    }
    const lastOf = (k) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i][k] !== null) return rows[i][k]; return 0; };
    wo0 += lastOf('without');
    w0 += lastOf('with');
  });
  return out;
}

// ---- right answers (window.HabitatGrade, when the page has it) -----------------------

// Accuracy is right answers out of every answer the agent gave: an answer code could not grade
// counts as not right, never as right, and is said beside the figure. Not counted at all: a
// question the agent never answered (a cap, Stop, a failure) and a question the answer key does
// not hold (nothing to grade either agent against). The grader's own reasons say which is which.
const NO_ANSWER = /^No answer to grade/;
const NOT_KEYED = /^(?:This question is not in the answer key|The question's state does not match the answer key)/;
// "not graded" because the answer left the rule's unit or period open (grade.js: "15 days ...
// without saying working days", "24 hours ... without the period")
const LEFT_OPEN = /\bwithout (?:saying (?:working|business) days|the period)\b/;

// grades: one grade(runFile) result per day (or null). Every day added up, per agent:
// { right, wrong, notGraded, open (not graded: unit or period left open), graded, answers, pct }.
export function gradeTotals(grades) {
  const list = (grades || []).filter((g) => g && g.totals && g.totals.with && g.totals.without);
  if (!list.length || list.length !== (grades || []).length) return null;
  const side = (agent) => {
    let right = 0;
    let wrong = 0;
    let notGraded = 0;
    let open = 0;
    for (const g of list) {
      if (!Array.isArray(g.steps) || !g.steps.length) {
        // only totals: every answer they count
        const t = g.totals[agent];
        right += isNum(t.right) ? t.right : 0;
        wrong += isNum(t.wrong) ? t.wrong : 0;
        notGraded += isNum(t.notGraded) ? t.notGraded : 0;
        continue;
      }
      for (const s of g.steps) {
        const v = s && s[agent];
        if (!v) continue;
        const why = String(v.why || '');
        if (NO_ANSWER.test(why) || NOT_KEYED.test(why)) continue;
        if (v.verdict === 'right') right++;
        else if (v.verdict === 'wrong') wrong++;
        else {
          notGraded++;
          const ng = (v.rules || []).filter((r) => r && r.verdict !== 'right' && r.verdict !== 'wrong');
          if (ng.length && ng.every((r) => LEFT_OPEN.test(String(r.why || '')))) open++;
        }
      }
    }
    const answers = right + wrong + notGraded;
    return { right, wrong, notGraded, open, graded: right + wrong, answers, pct: answers > 0 ? (right / answers) * 100 : null };
  };
  const t = { with: side('with'), without: side('without') };
  return t.with.answers > 0 || t.without.answers > 0 ? t : null;
}

// "100%" only when every answer was right; otherwise one place where it needs one ("97.5%"),
// and never rounded up to 100%.
export function accuracyText(right, answers) {
  if (!isNum(right) || !isNum(answers) || answers <= 0) return '—';
  if (right >= answers) return '100%';
  let v = Math.round((right / answers) * 1000) / 10;
  if (v >= 100) v = 99.9;
  return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + '%';
}

// The one small line under the accuracy figure: what the answers that were not right did, for
// each agent that has any, and whether any was wrong. '' when every answer of both was right.
// "Without Habitat: 2 answers left out part of the rule. None was wrong."
export function accuracyNote(t) {
  if (!t) return '';
  const name = { with: 'With Habitat', without: 'Without Habitat' };
  const parts = [];
  for (const agent of ['with', 'without']) {
    const x = t[agent];
    if (!x || !x.notGraded) continue;
    parts.push(name[agent] + ': ' + x.notGraded + ' ' + (x.notGraded === 1 ? 'answer' : 'answers') + ' '
      + (x.open === x.notGraded ? 'left out part of the rule' : 'could not be graded by code') + '.');
  }
  const wrongs = ['with', 'without'].filter((a) => t[a] && t[a].wrong);
  if (wrongs.length) for (const a of wrongs) parts.push(name[a] + ': ' + t[a].wrong + ' wrong.');
  else if (parts.length) parts.push('None was wrong.');
  return parts.join(' ');
}

// ---- the facts behind a brain answer, most relevant to the question first -------------
// Plain code, no model: the rule the fact states (the word after "must", or after "... days
// to") is looked for in the question; a fact about an exception the question does not ask
// about (an extension, a catastrophe, surplus lines, arson) comes after the main rules.
const STOP = new Set(('a an and are as at be by can claim claims do does for from has have how i if in insurer insurers is it its '
  + 'many of on or that the their them then there to under what when which who will with within day days').split(' '));
// state names say which state, not which rule: every fact of a state shares them
const STATE_WORDS = new Set(Object.values(STATES).flatMap(([, name]) => name.toLowerCase().split(/\s+/)));
const FINE = ['extend', 'extens', 'catastroph', 'disaster', 'surplus', 'arson'];
const stem = (w) => w.toLowerCase().replace(/(ments?|ings?|ed|es|s)$/, '').replace(/e$/, '');
const raw = (text) => (String(text || '').toLowerCase().match(/[a-z]+/g) || []).filter((w) => !STOP.has(w) && !STATE_WORDS.has(w));
const words = (text) => raw(text).map(stem).filter((w) => w.length > 1);
// An exception the fact is about, not one it rules out ("an insurer that is not an eligible
// surplus lines insurer must ..." is the main rule).
function finePrint(claim, markers) {
  const c = String(claim || '').toLowerCase();
  for (const m of markers) {
    const re = new RegExp('\\b' + m, 'g');
    let hit;
    while ((hit = re.exec(c))) {
      if (!/\bnot\b|\bnon-?|\bother than\b/.test(c.slice(Math.max(0, hit.index - 30), hit.index))) return true;
    }
  }
  return false;
}
function ruleWord(claim) {
  const c = String(claim || '');
  const m = /\bmust\s+(?:not\s+)?(?:also\s+)?(?:first\s+)?([a-z]+)/i.exec(c) || /\b(?:ha(?:ve|s)|gives?|gets?|allows?)\b[^.]*?\bto\s+([a-z]+)/i.exec(c);
  return m ? stem(m[1]) : null;
}
export function rankFacts(questionText, facts) {
  const q = words(questionText);
  const qs = new Set(q);
  const asked = raw(questionText);
  const fine = FINE.filter((f) => !asked.some((w) => w.startsWith(f)));
  return facts
    .map((f, i) => {
      const ws = words(f.claim);
      const hits = [...new Set(ws.filter((w) => qs.has(w)))];
      const first = hits.length ? Math.min(...hits.map((w) => q.indexOf(w))) : 99;
      const rw = ruleWord(f.claim);
      const pos = rw && qs.has(rw) ? q.indexOf(rw) : 100 + first;
      const isFine = finePrint(f.claim, fine);
      return { f, i, key: [isFine ? 1 : 0, pos, -hits.length, i] };
    })
    .sort((a, b) => { for (let k = 0; k < a.key.length; k++) if (a.key[k] !== b.key[k]) return a.key[k] - b.key[k]; return 0; })
    .map((x) => x.f);
}

// ---- one row per question, with everything the row opens to ---------------------------

const bullets = (claims) => claims.map((c) => '• ' + c).join('\n');
const sameText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// How a brain answer is shown: the recorded answer when it is exactly the facts it used, one
// bullet each (then the facts are shown one by one, most relevant first), or exactly those
// facts plus the piece looked up now (a half answer: the gap's own two parts). Anything else
// is shown as recorded. Nothing is ever dropped or added.
export function answerParts(model, n, questionText) {
  const it = itemOf(model, 'with', n);
  if (!it || !it.reached) return null;
  const h = it.half || {};
  const used = (h.used || []).map((id) => model.factById.get(id)).filter(Boolean);
  const answer = String(h.answer || '');
  const claims = used.map((f) => f.claim);
  const set = (xs) => JSON.stringify([...xs].sort());
  const lines = answer.split('\n');
  const isBullets = (ls) => ls.length === claims.length && ls.every((l) => l.startsWith('• ')) && set(ls.map((l) => l.slice(2))) === set(claims);
  if (h.outcome === 'on_file' && h.tier !== 'exact' && claims.length && isBullets(lines)) {
    return { kind: 'facts', facts: rankFacts(questionText, used) };
  }
  if (h.outcome === 'half_on_file' && h.gap && typeof h.gap.missing === 'string') {
    const cut = answer.indexOf('\n\n');
    if (cut > 0 && answer.slice(cut + 2) === h.gap.missing && isBullets(answer.slice(0, cut).split('\n'))) {
      return { kind: 'half', facts: rankFacts(questionText, used), missing: h.gap.missing, how: h.gap.how || null };
    }
  }
  return { kind: 'text', text: answer, facts: rankFacts(questionText, used) };
}

// days: [{ model, label }]; grades: one grade(runFile) result per day, or null. plain: plainMemoryOf() of the
// same days' runs, in the same order (js/plainmemory.js), or null: each row where With Habitat set another
// state's rule aside gets what a memory without the state check would have served there (row.plain).
export function rowsOf(days, grades, plain) {
  const plainAt = (day, n) => (plain && Array.isArray(plain.items) ? plain.items.find((it) => it && it.runIndex === day && it.n === n) || null : null);
  const asked = [];
  const out = [];
  days.forEach(({ model, label }, day) => {
    const g = grades && grades[day];
    const gradeOf = (n) => (g && Array.isArray(g.steps) ? g.steps.find((s) => s && s.n === n) || null : null);
    for (const q of model.questions) {
      const wo = itemOf(model, 'without', q.n);
      const w = itemOf(model, 'with', q.n);
      const step = model.stepByN.get(q.n) || {};
      const stateId = q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
      const half = (it) => (it && it.reached ? {
        ok: it.ok, usd: it.costUsd, ms: it.ms, searches: isNum(it.half.searches) ? it.half.searches : null,
        answer: it.half.answer || '', note: it.half.note || '', sources: Array.isArray(it.half.sources) ? it.half.sources : [], sourcesBasis: it.half.sourcesBasis || null,
      } : null);
      const a = half(wo);
      const b = half(w);
      const fact = (id) => model.factById.get(id) || null;
      const kind = w && w.reached ? kindKey(model, q.n) : 'none';
      // a word-for-word repeat: the earlier question it repeats (this day or a day before)
      let repeatOf = null;
      if (w && w.reached && w.half.tier === 'exact') {
        const t = sameText(q.text);
        repeatOf = asked.find((x) => x.t === t && (x.day < day || x.n < q.n)) || null;
      }
      asked.push({ day, n: q.n, t: sameText(q.text) });
      const gr = gradeOf(q.n);
      out.push({
        day, dayLabel: label, n: q.n, text: q.text, stateId, state: stateId ? stateLabel(model, stateId) : null,
        kind, mark: markOf(model, 'with', q.n),
        without: a, with: b,
        savedPct: a && b && a.ok && b.ok && a.usd > 0 ? (1 - b.usd / a.usd) * 100 : null,
        outcome: w && w.reached ? w.half.outcome : null,
        tier: w && w.reached ? w.half.tier : null,
        exactWording: w && w.reached ? w.half.exactWording : undefined,
        repeatOf: repeatOf ? { day: repeatOf.day, n: repeatOf.n } : null,
        parts: b ? answerParts(model, q.n, q.text) : null,
        filed: b ? (w.half.filed || []).map(fact).filter(Boolean) : [],
        refused: b ? (w.half.refused || []).map((r) => ({ ...r, claim: r.claim || (fact(r.factId) || {}).claim || '', state: stateLabel(model, r.contextId) || 'another state' })) : [],
        gap: b && w.half.gap ? w.half.gap : null,
        check: step.check && typeof step.check === 'object' ? step.check : null,
        disagreed: Boolean(w && w.fromMemory && step.check && step.check.agrees === false),
        wrongStateUsed: usedWrongState(model, q.n),
        grade: gr ? { with: gr.with || null, without: gr.without || null } : null,
        plain: plainAt(day, q.n),
      });
    }
  });
  return out;
}

// An answer the accuracy figure counts (an answer was given, and the key holds the question).
export const counted = (v) => !!(v && v.verdict) && !NO_ANSWER.test(String(v.why || '')) && !NOT_KEYED.test(String(v.why || ''));
// Counted, and neither right nor wrong: code could not grade it (for example the unit or the
// period the law sets was left out). These are the answers behind "97.5%".
export const incomplete = (v) => counted(v) && v.verdict !== 'right' && v.verdict !== 'wrong';

// The figure an answer gave for the rule that decided its verdict, as the grader read it ("7 calendar days"),
// or null: a grade() step side or a gradeAnswer() result.
export function gradedFigure(v) {
  const rules = v && Array.isArray(v.rules) ? v.rules.filter(Boolean) : [];
  const r = rules.find((x) => x.verdict === v.verdict && typeof x.found === 'string' && x.found) || rules.find((x) => typeof x.found === 'string' && x.found);
  return r ? r.found : null;
}

// What a memory without Habitat's state check would have answered, beside With Habitat's own verdicts at the
// same moments: { moments, plainWrong, plainNotGraded, plainRight, withWrong, withRight, withOther, even }.
// rows: rowsOf() with plain items and grades. even: the two wrong counts are the same, said once, never
// "0 vs 0". null when there is no such moment or no grade to set beside it.
export function plainTileOf(rows, plain) {
  if (!plain || !plain.moments) return null;
  const at = (rows || []).filter((r) => r.plain);
  if (!at.length || at.some((r) => !r.grade || !r.grade.with)) return null;
  const v = (r) => r.grade.with.verdict;
  const withWrong = at.filter((r) => v(r) === 'wrong').length;
  return {
    moments: plain.moments, plainWrong: plain.wrong, plainNotGraded: plain.notGraded, plainRight: plain.rightByChance,
    withWrong,
    withRight: at.filter((r) => v(r) === 'right').length,
    withOther: at.filter((r) => v(r) !== 'right' && v(r) !== 'wrong').length,
    rows: at.length,
    even: withWrong === plain.wrong,
  };
}

// The table's filters, with how many rows each keeps. A filter with no rows is left out. "From
// the brain" is every answer from the brain, whole or half (the same count as what happened and
// day one against day two); "Half" is a part of it. "Researched" is every researched answer;
// "Wrong state set aside" is a part of it, and "Plain memory would be wrong" a part of that: where
// the fact a memory without the state check would have served is graded wrong.
// split: the main tabs, which split every question once (From the brain + Researched = All). only: views
// inside those (Half is part of From the brain, Wrong state set aside part of Researched) or across them;
// they overlap, so they are drawn apart from the split and never read as more parts of it.
export const FILTERS = [
  { id: 'all', words: 'All', keep: () => true, group: 'split' },
  { id: 'brain', words: 'From the brain', keep: (r) => r.kind === 'brain' || r.kind === 'half', group: 'split' },
  { id: 'web', words: 'Researched', keep: (r) => r.kind === 'web' || r.kind === 'warn', group: 'split' },
  { id: 'half', words: 'Half', keep: (r) => r.kind === 'half', group: 'only', parent: 'brain' },
  { id: 'warn', words: 'Wrong state set aside', keep: (r) => r.kind === 'warn', group: 'only', parent: 'web' },
  { id: 'plain', words: 'Plain memory would be wrong', keep: (r) => !!(r.plain && r.plain.verdict === 'wrong'), group: 'only' },
  { id: 'nomatch', words: 'Differs from research', keep: (r) => r.disagreed, group: 'only' },
  { id: 'incomplete', words: 'Incomplete answers', keep: (r) => !!(r.grade && (incomplete(r.grade.with) || incomplete(r.grade.without))), group: 'only' },
  { id: 'wrong', words: 'Graded wrong', keep: (r) => !!(r.grade && ((r.grade.with && r.grade.with.verdict === 'wrong') || (r.grade.without && r.grade.without.verdict === 'wrong'))), group: 'only' },
];
export function filtersOf(rows) {
  return FILTERS.map((f) => ({ id: f.id, words: f.words, group: f.group, parent: f.parent || null, count: rows.filter(f.keep).length })).filter((f) => f.id === 'all' || f.count > 0);
}
export function applyFilter(rows, id) {
  const f = FILTERS.find((x) => x.id === id) || FILTERS[0];
  return rows.filter(f.keep);
}
