// Compared with what agents use today: four ways an agent can answer a claims question, each with one
// figure from the recorded run, worked out from the run files by the page's own functions (never typed in):
// - web search on every question: what Without Habitat spent and how long it took (hero.js overallOf);
// - a cache keyed on exact wording: what it would have saved (compare.js cacheOf), against Habitat's saving;
// - agent memory or a vector store: the plain-memory what-if (js/plainmemory.js, through hero.js plainOf),
//   graded by the page's grader;
// - Habitat: how much cheaper and faster (overallOf) and its wrong answers (hero.js accuracyOf).
// The approach and its one line are in index.html, so they read without JavaScript. The figures are shown
// only for a real recording: for test data they stay hidden and the rows keep their words.
import { el } from './dom.js';
import { plural } from './format.js';
import { overallOf, accuracyOf, plainOf } from './hero.js';
import { cacheOf, overallOf as daysOverallOf, usdCard, secsCard, pctCard } from './compare.js';
import { plainSentence } from './plainmemory.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
export const ROWS = ['web', 'cache', 'memory', 'habitat'];

// Everything the rows need, from the existing functions. null for test data or a missing figure.
export function differentOf(models, grader) {
  const list = (models || []).filter(Boolean);
  const o = overallOf(list);
  if (!o) return null;
  const G = grader === undefined ? (typeof window !== 'undefined' ? window.HabitatGrade : null) : grader;
  const days = list.map((model) => ({ model }));
  const acc = accuracyOf(list, G);
  return {
    o,
    all: daysOverallOf(days).all,
    cache: cacheOf(days),
    acc,
    pm: acc ? plainOf(list, G) : null,
  };
}

// Each row's figure as parts: a string, { b } a figure in the row's color, { m } a figure in mint (Habitat's),
// { sep } the dot between two figures, { tag } the what-if mark. v is the figure line, s the line under it.
// A row without its figure is null (it then shows its words alone).
export function differentRows(d) {
  if (!d) return null;
  const { o, all, cache: c, acc, pm } = d;
  const q = o.questions;
  const qs = q + ' ' + plural(q, 'question', 'questions');
  const pct = (p, better, worse) => [{ b: pctCard(p) }, ' ' + (p < 0 ? worse : better)];
  return {
    web: isNum(o.withoutUsd) && isNum(o.withoutMs)
      ? { v: [{ b: usdCard(o.withoutUsd) }, { sep: true }, { b: secsCard(o.withoutMs) }], s: [all ? 'for all ' + qs : 'for the ' + qs + ' both agents answered'] }
      : null,
    cache: c && isNum(c.cacheUsd) && isNum(c.habitatUsd)
      ? { v: [{ b: usdCard(c.cacheUsd) }, ' saved'], s: c.habitatUsd >= 0 ? ['Habitat saved ', { m: usdCard(c.habitatUsd) }] : ['Habitat spent ', { m: usdCard(-c.habitatUsd) }, ' more'] }
      : null,
    memory: pm
      ? { v: [{ tag: 'What-if' }, { b: String(pm.wrong) }, ' wrong'], s: ['at the ' + pm.moments + ' wrong-state ' + plural(pm.moments, 'match', 'matches')], title: plainSentence(pm) }
      : null,
    habitat: isNum(o.cheaperPct) && isNum(o.fasterPct)
      ? {
        v: [...pct(o.cheaperPct, 'cheaper', 'more expensive'), { sep: true }, ...pct(o.fasterPct, 'faster', 'slower')],
        s: acc ? [{ b: String(acc.with.wrong) }, ' wrong in ' + acc.with.answers + ' ' + plural(acc.with.answers, 'answer', 'answers')] : [],
      }
      : null,
  };
}

// The parts as the words on screen: "$2.74 · 587 s", "What-if 11 wrong"
export const partsWords = (parts) => (parts || []).map((x) => (typeof x === 'string' ? x : x.sep ? ' · ' : x.tag ? x.tag + ' ' : x.b || x.m)).join('');

// The caption: what the figures were measured on (the same words as the opening's)
export const capWords = (o) => ['Recorded run · real Anthropic API calls', o.questions + ' insurance claims ' + plural(o.questions, 'question', 'questions') + (o.days > 1 ? ', ' + o.days + ' days' : '')];

const shownSig = new WeakMap();
export function fillDifferent({ section, cap }, models) {
  if (!section) return null;
  const d = differentOf(models);
  const rows = differentRows(d);
  // the page fills this on every redraw; rebuilding the same figures would restart their entrance each time,
  // so on a busy page the numbers would never finish arriving. Same figures as on screen: leave them be.
  const sig = JSON.stringify([rows, d && d.o]);
  if (shownSig.get(section) === sig) return rows;
  shownSig.set(section, sig);
  // real spaces around the dot and after the mark, so the words read whole ("$2.74 · 587 s", "What-if 11 wrong")
  // to a screen reader and in a copy; the layout's own gaps are unchanged (flex drops spaces between its items)
  const node = (x) => (typeof x === 'string' ? x
    : x.sep ? [' ', el('span', { class: 'df-sep', 'aria-hidden': 'true', text: '·' }), ' ']
      : x.tag ? [el('span', { class: 'df-if', text: x.tag }), ' ']
        : x.m ? el('b', { class: 'df-m', text: x.m }) : el('b', { text: x.b }));
  let shown = 0;
  for (const id of ROWS) {
    const box = section.querySelector('#df-' + id);
    if (!box) continue;
    const r = rows && rows[id];
    box.removeAttribute('title');
    if (!r) { box.hidden = true; box.replaceChildren(); continue; }
    box.replaceChildren(el('p', { class: 'df-v' }, ...r.v.flatMap(node)), r.s.length ? el('p', { class: 'df-s' }, ...r.s.flatMap(node)) : null);
    if (r.title) box.title = r.title;
    box.hidden = false;
    shown++;
  }
  section.classList.toggle('has-figs', shown > 0);
  if (cap) {
    if (d && shown) {
      const [rec, what] = capWords(d.o);
      cap.replaceChildren(el('span', { class: 'rec', text: rec }), ' ', el('span', { text: what }));
      cap.hidden = false;
    } else { cap.hidden = true; cap.replaceChildren(); }
  }
  return rows;
}
