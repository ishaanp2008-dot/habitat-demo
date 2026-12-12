// The opening's measured strip: what the recorded run measured, both days
// together, worked out from the run files (never typed in): how much cheaper,
// how much faster, how accurate (right answers out of all answers, graded by
// window.HabitatGrade), and the wrong-state matches set aside, with what a
// memory without Habitat's state check would have answered there (graded the
// same way, js/plainmemory.js). Shown only for a real recording; test data
// never reaches the opening, and no date is shown.
import { el } from './dom.js';
import { headline } from './narrate.js';
import { plural, listWords } from './format.js';
import { plainOfModels, plainSentence } from './plainmemory.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// Both days added up: dollars and seconds of each agent over the questions both
// answered (each day's own fair comparison), the rules used in the wrong state,
// and how many questions that covers. null when any day is test data or a
// figure is missing.
export function overallOf(models) {
  const list = (models || []).filter(Boolean);
  if (!list.length || list.some((m) => m.isMock)) return null;
  let w = 0;
  let wo = 0;
  let wMs = 0;
  let woMs = 0;
  let wrong = 0;
  let aside = 0;
  let questions = 0;
  for (const m of list) {
    const h = headline(m);
    if (![h.w, h.wo, h.wMs, h.woMs].every(isNum)) return null;
    w += h.w; wo += h.wo; wMs += h.wMs; woMs += h.woMs;
    const r = m.run.totals && m.run.totals.factsReusedAcrossContexts;
    if (!isNum(r)) return null;
    wrong += r;
    aside += (m.run.steps || []).filter((s) => s && s.with && s.with.outcome === 'not_reused').length;
    questions += h.all ? m.questions.length : h.n;
  }
  return {
    days: list.length,
    questions,
    withUsd: w, withoutUsd: wo, withMs: wMs, withoutMs: woMs,
    cheaperPct: wo > 0 ? (1 - w / wo) * 100 : null,
    fasterPct: woMs > 0 ? (1 - wMs / woMs) * 100 : null,
    wrongState: wrong,
    setAside: aside,
  };
}

// Accuracy, both days together: right answers out of all answers (right, wrong and
// not graded), per agent, from grader.grade(run) (window.HabitatGrade, lib/grade.js).
// null without the grader, when it throws, for test data, or when a total is missing.
export function accuracyOf(models, grader) {
  const G = grader === undefined ? (typeof window !== 'undefined' ? window.HabitatGrade : null) : grader;
  const list = (models || []).filter(Boolean);
  if (!G || typeof G.grade !== 'function' || !list.length || list.some((m) => m.isMock)) return null;
  const side = () => ({ right: 0, wrong: 0, notGraded: 0, misses: [] });
  const t = { with: side(), without: side() };
  try {
    for (const m of list) {
      const g = G.grade(m.run);
      for (const a of ['with', 'without']) {
        const x = g && g.totals && g.totals[a];
        if (!x || ![x.right, x.wrong, x.notGraded].every(isNum)) return null;
        t[a].right += x.right; t[a].wrong += x.wrong; t[a].notGraded += x.notGraded;
        for (const st of (g && Array.isArray(g.steps) ? g.steps : [])) {
          const v = st && st[a];
          if (!v || v.verdict === 'right') continue;
          const rule = (Array.isArray(v.rules) ? v.rules : []).find((x) => x && x.verdict === v.verdict) || {};
          const ctx = (m.run.contexts || []).find((c) => c.id === st.contextId);
          t[a].misses.push({ verdict: v.verdict, state: ctx ? ctx.label : null, found: rule.found || null, expected: rule.expected || null });
        }
      }
    }
  } catch (e) {
    console.warn('The accuracy check could not grade the recorded run:', e);
    return null;
  }
  for (const a of ['with', 'without']) {
    const s = t[a];
    s.answers = s.right + s.wrong + s.notGraded;
    s.pct = s.answers > 0 ? (s.right / s.answers) * 100 : null;
  }
  if (!isNum(t.with.pct) || !isNum(t.without.pct)) return null;
  return { ...t, definition: typeof G.DEFINITION === 'string' ? G.DEFINITION : '' };
}

// What a memory without Habitat's state check would have answered where With Habitat set another state's rule aside
// (js/plainmemory.js), graded by the page's grader. null without the grader, when it throws, for test data,
// or when no answer set another state's rule aside (then there is nothing to say).
export function plainOf(models, grader) {
  const G = grader === undefined ? (typeof window !== 'undefined' ? window.HabitatGrade : null) : grader;
  return plainOfModels(models, G);
}

// The amber line under the numbers, as parts (a number is { n }, the dot between its two halves { dot }): "13
// wrong-state matches set aside · a plain memory would get 12 wrong", one line on a laptop. Without the
// plain-memory count: "13 wrong-state matches set aside · 0 used" (the answers that used a rule from the wrong
// state, from the run files).
export function wrongStateParts(o, pm) {
  const head = [{ n: o.setAside }, ' wrong-state ' + plural(o.setAside, 'match', 'matches') + ' set aside', { dot: true }];
  if (!pm) return [...head, { n: o.wrongState }, ' used'];
  if (pm.moments === 1) return [...head, pm.wrong ? 'a plain memory would get it wrong' : 'a plain memory would not get it wrong'];
  return [...head, ...(pm.wrong ? ['a plain memory would get ', { n: pm.wrong }, ' wrong'] : ['a plain memory would get none of them wrong'])];
}
// the same parts as plain text, " · " for the dot
export const partsText = (parts) => parts.map((x) => (typeof x === 'string' ? x : x.dot ? ' · ' : String(x.n))).join('');

// "100%" or "97.5%": a whole number only when the share is whole, never rounded up to 100%.
export function sharePct(p) {
  if (!isNum(p)) return '';
  if (Math.abs(p - Math.round(p)) < 1e-9) return Math.round(p) + '%';
  const r = Math.min(99.9, Math.max(0.1, Math.round(p * 10) / 10));
  return r.toFixed(1) + '%';
}

// "71%" for 70.8; a result that went the other way says so in its own words
function pctItem(pct, better, worse) {
  if (!isNum(pct)) return null;
  const r = Math.round(Math.abs(pct));
  if (r === 0) return el('li', { class: 'pf-plain' }, el('b', { text: 'Even' }), better === 'cheaper' ? 'on cost' : 'on time');
  return pct > 0
    ? el('li', { class: 'pf-mint' }, el('b', { text: r + '%' }), better)
    : el('li', { class: 'pf-coral' }, el('b', { text: r + '%' }), worse);
}

// A "?" that opens the words behind a figure, one click (or a hover, title) away. Opening one closes the strip's
// other one, so a single explanation shows at a time.
function askButton(box, panel, label, title) {
  const q = el('button', { type: 'button', class: 'pf-q', 'aria-expanded': 'false', 'aria-controls': panel.id, 'aria-label': label, title: title || null }, '?');
  q.addEventListener('click', () => {
    const open = panel.hidden;
    for (const other of box.querySelectorAll('.pf-q[aria-expanded="true"]')) {
      if (other === q) continue;
      const p = box.querySelector('#' + other.getAttribute('aria-controls'));
      if (p) p.hidden = true;
      other.setAttribute('aria-expanded', 'false');
    }
    panel.hidden = !open;
    q.setAttribute('aria-expanded', String(open));
  });
  return q;
}

// "100% accurate", with "0 wrong in 80 answers" under it: With Habitat's own count, from the grader. The other
// agent's share is not set against it here: its 2 incomplete answers came from web research on questions both
// agents researched, so the gap is not the brain's doing (the results show both agents and say so). Only if
// With Habitat were less accurate does the opening say so, with the other agent's share. Never "100% vs 100%".
// The grader's definition is one click away.
export function accuracyLine(acc) {
  const w = sharePct(acc.with.pct);
  const worse = sharePct(acc.without.pct) !== w && acc.with.pct < acc.without.pct;
  return {
    pct: w, worse,
    sub: worse ? 'vs ' + sharePct(acc.without.pct) + ' without Habitat' : acc.with.wrong + ' wrong in ' + acc.with.answers + ' ' + plural(acc.with.answers, 'answer', 'answers'),
  };
}
function accuracyItem(acc, def, box) {
  const a = accuracyLine(acc);
  const q = askButton(box, def, 'How accuracy is graded');
  return el('li', { class: 'pf-acc ' + (a.worse ? 'pf-coral' : 'pf-mint'), title: acc.definition || null },
    el('b', { text: a.pct }),
    el('span', { class: 'pf-k' }, 'accurate', q),
    el('span', { class: 'pf-vs', text: a.sub }));
}

// The definition and the counts behind the accuracy number, in plain words. An answer that was neither right
// nor wrong is named with what it left out: "“15 days” where Illinois law says 15 working days".
export function accuracyWords(acc) {
  const missWords = (x) => (x.found && x.expected
    ? '“' + x.found + '” where ' + (x.state ? x.state + ' law' : 'the law') + ' says ' + x.expected
    : null);
  const line = (who, s) => {
    let t = who + ': ' + s.right + ' of ' + s.answers + ' right, ' + (s.wrong ? s.wrong + ' wrong' : 'none wrong') + '.';
    if (s.notGraded) {
      const open = (s.misses || []).filter((x) => x.verdict !== 'wrong').map(missWords);
      t += open.length === s.notGraded && open.every(Boolean)
        ? ' ' + (s.notGraded === 1 ? 'The other one' : 'The other ' + s.notGraded) + ' left out part of the rule: ' + listWords(open) + '.'
        : ' ' + s.notGraded + ' could not be graded by code, so they do not count as right.';
    }
    return t;
  };
  return [acc.definition, line('With Habitat', acc.with), line('Without Habitat', acc.without)].filter(Boolean);
}

export function fillHeroProof({ box, list, cap }, models) {
  const o = overallOf(models);
  if (!o) { box.hidden = true; return null; }
  const acc = accuracyOf(models);
  // the definition behind the accuracy number, and the wrong-state line, sit between the numbers and the caption
  let def = box.querySelector('.proof-def:not(.proof-pm)');
  if (!def) { def = el('div', { class: 'proof-def', id: 'proof-def', hidden: true }); box.insertBefore(def, cap); }
  def.hidden = true;
  def.replaceChildren(...(acc ? accuracyWords(acc).map((t) => el('p', { text: t })) : []));
  let ws = box.querySelector('.proof-ws');
  if (!ws) { ws = el('p', { class: 'proof-ws' }); box.insertBefore(ws, cap); }
  // under it, the counterfactual in one sentence, behind the line's own "?"
  let pmDef = box.querySelector('.proof-pm');
  if (!pmDef) { pmDef = el('div', { class: 'proof-def proof-pm', id: 'proof-pm-def', hidden: true }); box.insertBefore(pmDef, cap); }
  pmDef.hidden = true;
  // "13 wrong-state matches set aside · a plain memory would get 11 wrong": the questions where With Habitat set another state's
  // rule aside (from the run files), and what a memory serving the closest fact on file would have answered
  // there, graded by the page's grader. Without the grader: "13 wrong-state matches set aside · 0 used".
  const pm = acc ? plainOf(models) : null;
  const sentence = pm ? plainSentence(pm) : '';
  pmDef.replaceChildren(...(sentence ? [el('p', { text: sentence })] : []));
  const parts = wrongStateParts(o, pm);
  const node = (x) => (typeof x === 'string' ? x : x.dot ? el('span', { class: 'ws-dot', 'aria-hidden': 'true', text: '·' }) : el('b', { text: String(x.n) }));
  ws.classList.toggle('has-pm', !!pm);
  ws.removeAttribute('title');
  if (pm) {
    // two halves that each stay whole: a narrow screen breaks the line at the dot, never inside a half
    const cut = parts.findIndex((x) => x && x.dot);
    ws.title = sentence;
    ws.replaceChildren(el('i', { 'aria-hidden': 'true' }), el('span', { class: 'ws-t' },
      el('span', { class: 'ws-a' }, ...parts.slice(0, cut).map(node)), ' ', node(parts[cut]), ' ',
      el('span', { class: 'ws-b' }, ...parts.slice(cut + 1).map(node), ' ',
        askButton(box, pmDef, 'What a plain memory would have answered', sentence))));
  } else ws.replaceChildren(el('i', { 'aria-hidden': 'true' }), ...parts.map(node));
  const items = [
    pctItem(o.cheaperPct, 'cheaper', 'more expensive'),
    pctItem(o.fasterPct, 'faster', 'slower'),
    acc ? accuracyItem(acc, def, box) : null,
  ].filter(Boolean);
  list.replaceChildren(...items);
  list.classList.toggle('has-acc', !!acc);
  list.setAttribute('aria-label', 'Measured on the recorded run, ' + (o.days > 1 ? 'both days together' : 'one day'));
  cap.replaceChildren(
    el('span', { class: 'rec', text: 'Recorded run · real Anthropic API calls' }),
    el('span', { text: o.questions + ' insurance claims ' + plural(o.questions, 'question', 'questions') + (o.days > 1 ? ', ' + o.days + ' days' : '') }),
  );
  box.hidden = false;
  return { ...o, accuracy: acc };
}
