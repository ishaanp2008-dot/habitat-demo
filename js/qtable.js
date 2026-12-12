// Every question, one row each: the state, the question, how With Habitat answered it, and
// both agents' cost and time. A row opens to both answers side by side, as they were
// recorded, with their sources; for With Habitat also what the brain did (the facts it used,
// most relevant first; for a half answer what was on file and what was looked up now; what
// it set aside and from which state; what it filed), the agreement check and, when the page
// can grade answers, each answer's verdict. Under the filter "Plain memory would be wrong", a
// row says what a memory without the state check would have served (its figure and state)
// against With Habitat's figure, and opens to that fact with the grader's reason beside With
// Habitat's real answer. Rows come from compare.js rowsOf(). All text is set as text: an
// answer's **bold** and its bullet lines become elements, nothing else.
import { el, clear } from './dom.js';
import { usdCell, secsCard, incomplete, gradedFigure } from './compare.js';
import { abbrOf, hueClass, nameOf } from './states.js';
import { plural, listWords } from './format.js';

const MARK_WORDS = { brain: 'From the brain', half: 'Half from the brain', web: 'Researched', warn: 'Wrong state set aside', none: 'Not answered' };
const BASIS = {
  cited: 'Cited by the answer',
  returned: 'Pages the search returned',
  memory: 'Sources of the facts used',
};
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null);

// "99%" saved; "3% more" when With Habitat paid more on that question (it also files what it found).
export function savedWords(pct) {
  const r = Math.round(Math.abs(pct));
  if (r === 0) return 'even';
  return pct > 0 ? r + '%' : r + '% more';
}
// The phrase on With Habitat's side of a row: "saved 99%", or "cost 5% more" when it paid more on
// that question (a research call that also files what it found), nothing when the two are about
// even. A paid answer is never "saved 100%": $0.00008 against $0.04 is "saved over 99%".
export function savedPhrase(pct, usd) {
  if (!isNum(pct)) return '';
  const r = Math.round(Math.abs(pct));
  if (r === 0) return '';
  if (pct < 0) return 'cost ' + r + '% more';
  return 'saved ' + (isNum(usd) && usd > 0 && r >= 100 ? 'over 99%' : r + '%');
}

// An answer's text as paragraphs and lists. "**x**" is bold; lines that start with "- ", "* "
// or "• " are list items. Every character of the text is kept, except the marks themselves.
export function textBlocks(text) {
  const out = [];
  for (const para of String(text || '').split(/\n\s*\n/)) {
    const lines = para.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    let list = null;
    for (const line of lines) {
      const m = /^\s*(?:[-*•])\s+(.*)$/.exec(line);
      if (m) {
        if (!list) { list = { type: 'list', items: [] }; out.push(list); }
        list.items.push(m[1]);
      } else {
        list = null;
        const last = out[out.length - 1];
        if (last && last.type === 'p' && last.open) last.text += '\n' + line;
        else out.push({ type: 'p', text: line, open: true });
      }
    }
    for (const b of out) delete b.open;
  }
  return out;
}
function inline(text) {
  const parts = String(text).split(/\*\*(.+?)\*\*/g);
  return parts.map((s, i) => (i % 2 ? el('b', { text: s }) : s));
}
// An answer as elements: paragraphs, bullet lists and bold, every character set as text (never as HTML).
// An answer that is one bullet and nothing else is a paragraph: a lone "• " says nothing.
export function rich(text) {
  const blocks = textBlocks(text);
  if (blocks.length === 1 && blocks[0].type === 'list' && blocks[0].items.length === 1) return [el('p', { class: 'rt-p' }, inline(blocks[0].items[0]))];
  return blocks.map((b) => (b.type === 'list'
    ? el('ul', { class: 'rt-ul' }, b.items.map((t) => el('li', {}, inline(t))))
    : el('p', { class: 'rt-p' }, inline(b.text))));
}

function money(h) { return h && h.ok ? usdCell(h.usd) : '—'; }
function time(h) { return h && h.ok ? secsCard(h.ms) : ''; }
function searchesWords(n) { return isNum(n) ? (n === 0 ? 'no web search' : n + ' web ' + plural(n, 'search', 'searches')) : ''; }

function sourcesList(sources, basis, limit = 4) {
  const seen = new Set();
  const list = (sources || []).filter((s) => { const k = s.domain || s.title || s.url; if (!k || seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return null;
  const items = list.slice(0, limit).map((s) => {
    const url = safeUrl(s.url);
    const label = s.domain || s.title;
    return url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', title: s.title || label, text: label }) : el('span', { text: label });
  });
  const joined = [];
  items.forEach((x, i) => { if (i) joined.push(', '); joined.push(x); });
  if (list.length > limit) joined.push(' and ' + (list.length - limit) + ' more');
  return el('p', { class: 'src' }, el('span', { class: 'src-k', text: (BASIS[basis] || 'Pages listed with the answer') + ': ' }), joined);
}

function factItem(f, model) {
  const s = f.source || {};
  const url = safeUrl(s.url);
  const where = s.domain || s.title || '';
  return el('li', { class: 'fact' },
    el('span', { class: 'st-code ' + hueClass(f.contextId, model.run.contexts), title: (model.run.contexts.find((c) => c.id === f.contextId) || {}).label || '' }, abbrOf(f.contextId)),
    el('span', { class: 'fact-t' }, f.claim, where ? el('span', { class: 'fact-src' }, ' · ', url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: where }) : where) : null));
}

function gradeLine(g) {
  if (!g || !g.verdict) return null;
  const v = String(g.verdict);
  const cls = v === 'right' ? 'is-right' : v === 'wrong' ? 'is-wrong' : 'is-none';
  // an answer the accuracy figure counts but code could not grade right is "Incomplete" (the same
  // word as the filter); one it does not count (not in the answer key, no answer) is "Not graded"
  const word = v === 'right' ? 'Graded right' : v === 'wrong' ? 'Graded wrong' : incomplete(g) ? 'Incomplete, not counted as right' : 'Not graded';
  // the reason goes on its own line under the verdict (app.css .grade-why)
  return el('p', { class: 'grade ' + cls }, el('i', { 'aria-hidden': 'true' }), el('b', { text: word }), typeof g.why === 'string' && g.why.trim() ? el('span', { class: 'grade-why', text: g.why.trim() }) : null);
}

// The Without Habitat side of an opened row.
function withoutSide(r) {
  const h = r.without;
  const box = el('div', { class: 'side side-wo' }, el('p', { class: 'side-h' }, el('i', { 'aria-hidden': 'true' }), 'Without Habitat'));
  if (!h) { box.append(el('p', { class: 'muted', text: 'Not run.' })); return box; }
  box.append(el('p', { class: 'side-m' }, [money(h), time(h), searchesWords(h.searches)].filter(Boolean).join(' · ')));
  if (!h.ok) { box.append(el('p', { class: 'muted', text: h.note || 'No answer: the call failed.' })); return box; }
  // the verdict first, with the grader's reason
  const g = gradeLine(r.grade && r.grade.without);
  if (g) box.append(g);
  box.append(el('div', { class: 'rt' }, rich(h.answer)));
  const src = sourcesList(h.sources, h.sourcesBasis);
  if (src) box.append(src);
  return box;
}

// The With Habitat side: what the brain did, then the answer as recorded.
function withSide(r, model, days) {
  const h = r.with;
  const box = el('div', { class: 'side side-w' }, el('p', { class: 'side-h' }, el('i', { 'aria-hidden': 'true' }), 'With Habitat'));
  if (!h) { box.append(el('p', { class: 'muted', text: 'Not run.' })); return box; }
  box.append(el('p', { class: 'side-m' }, [money(h), time(h), searchesWords(h.searches), savedPhrase(r.savedPct, h.usd)].filter(Boolean).join(' · ')));
  if (!h.ok) { box.append(el('p', { class: 'muted', text: h.note || 'No answer: the call failed.' })); return box; }
  // the verdict first, with the grader's reason
  const g = gradeLine(r.grade && r.grade.with);
  if (g) box.append(g);
  // what was set aside first: it happened before anything else
  if (r.refused.length) {
    const owners = [...new Set(r.refused.map((x) => x.state))];
    const det = el('details', { class: 'aside' },
      el('summary', {}, el('i', { 'aria-hidden': 'true' }), 'Set aside, wrong state: ' + r.refused.length + ' ' + plural(r.refused.length, 'fact', 'facts') + ' from ' + listWords(owners) + ' matched the words'),
      el('ul', { class: 'facts' }, r.refused.map((x) => el('li', { class: 'fact is-aside' },
        el('span', { class: 'st-code ' + hueClass(x.contextId, model.run.contexts) }, abbrOf(x.contextId)), el('span', { class: 'fact-t', text: x.claim })))));
    box.append(det);
  }
  const p = r.parts;
  if (p && p.kind === 'facts') {
    box.append(el('p', { class: 'blk-k is-brain' }, 'From the brain · ' + p.facts.length + ' ' + plural(p.facts.length, 'fact', 'facts') + ', most relevant first'));
    box.append(el('ul', { class: 'facts' }, p.facts.map((f) => factItem(f, model))));
  } else if (p && p.kind === 'half') {
    box.append(el('p', { class: 'blk-k is-brain' }, 'On file · ' + p.facts.length + ' ' + plural(p.facts.length, 'fact', 'facts')));
    box.append(el('ul', { class: 'facts' }, p.facts.map((f) => factItem(f, model))));
    box.append(el('p', { class: 'blk-k is-web' }, p.how === 'model' ? 'Written now by the small model (no web search)' : 'Looked up now'));
    box.append(el('div', { class: 'rt' }, rich(p.missing)));
  } else {
    if (r.tier === 'exact') {
      const rep = r.repeatOf ? (r.repeatOf.day !== r.day ? ((days[r.repeatOf.day] || {}).label || 'an earlier run').toLowerCase() + ', question ' + r.repeatOf.n : 'question ' + r.repeatOf.n) : null;
      box.append(el('p', { class: 'blk-k is-brain' }, (r.exactWording === false ? 'From the brain · the same key words as an earlier question' : 'From the brain · asked before word for word') + (rep ? ' (' + rep + ')' : '')));
    }
    box.append(el('div', { class: 'rt' }, rich(p ? p.text : h.answer)));
    if (r.tier === 'exact' && p && p.facts.length) {
      box.append(el('details', { class: 'more' }, el('summary', {}, 'The ' + p.facts.length + ' ' + plural(p.facts.length, 'fact', 'facts') + ' behind it'), el('ul', { class: 'facts' }, p.facts.map((f) => factItem(f, model)))));
    }
  }
  if (!(p && (p.kind === 'facts')) && r.tier !== 'exact') {
    // a half answer's list mixes the facts' pages with the pages looked up now: said as a plain list
    const src = sourcesList(h.sources, p && p.kind === 'half' ? null : h.sourcesBasis);
    if (src) box.append(src);
  }
  if (r.filed.length) {
    box.append(el('details', { class: 'more filed' }, el('summary', {}, 'Filed for next time: ' + r.filed.length + ' ' + plural(r.filed.length, 'fact', 'facts')),
      el('ul', { class: 'facts' }, r.filed.map((f) => factItem(f, model)))));
  }
  return box;
}

// The agreement check, under the two answers: a difference is a note (both answers carry their
// own verdict above), never an error. The check's own note is shown as recorded; it calls the
// brain's answer A and the fresh research B, so the page says which is which first.
function checkLine(r) {
  if (!r.check || typeof r.check.agrees !== 'boolean') return null;
  const ok = r.check.agrees;
  const note = typeof r.check.note === 'string' && r.check.note.trim() ? r.check.note.trim() : '';
  const ab = /\bAnswer [AB]\b/.test(note);
  return el('div', { class: 'check ' + (ok ? 'is-ok' : 'is-note') },
    el('p', { class: 'check-h' }, el('i', { 'aria-hidden': 'true' }), ok ? 'The brain answer matched fresh research of the same question' : 'The brain answer differs from fresh research of the same question'),
    note ? el('p', { class: 'check-n' }, el('span', { class: 'check-k', text: ab ? 'The check’s note (A = the brain’s answer, B = fresh research): ' : 'The check’s note: ' }), note) : null);
}

// A plain memory's verdict, in the grader's words: the same three verdicts as the agents', never "Incomplete"
// (that word is for the answers the accuracy figure counts).
const PLAIN_WORDS = { right: 'Graded right', wrong: 'Graded wrong' };

// What a memory without Habitat's state check would have served at this question: the closest fact on file,
// of any state (usually another state's rule). Not an answer anyone gave, so it is said as "would have"; the verdict and the grader's
// reason come first, as on the two real answers.
function plainSide(r, model) {
  const p = r.plain;
  const ctx = model.run.contexts;
  const name = nameOf(p.servedState, ctx) || 'another state';
  const v = String(p.verdict || '');
  return el('div', { class: 'side side-pm' },
    el('p', { class: 'side-h' }, el('i', { 'aria-hidden': 'true' }), 'Plain memory (no state check) · what-if'),
    el('p', { class: 'side-m', text: 'Would have served the closest fact on file, from ' + name + (p.sameState ? ' itself, on another question' : '') }),
    el('p', { class: 'grade pm-grade is-' + (v === 'right' || v === 'wrong' ? v : 'none') }, el('i', { 'aria-hidden': 'true' }),
      el('b', { text: PLAIN_WORDS[v] || 'Not graded' }), p.why ? el('span', { class: 'grade-why', text: p.why }) : null),
    el('ul', { class: 'facts' }, el('li', { class: 'fact is-served' },
      el('span', { class: 'st-code ' + hueClass(p.servedState, ctx), title: name }, abbrOf(p.servedState)),
      el('span', { class: 'fact-t', text: p.servedClaim }))));
}

// One line under the question: the figure the plain memory would have given, from which state, against the
// figure With Habitat gave (both as the grader read them).
function plainLine(r, model) {
  const p = r.plain;
  const ctx = model.run.contexts;
  const w = r.grade && r.grade.with;
  const wFig = gradedFigure(w);
  const wv = w && w.verdict;
  // the spaces between the parts are words for a screen reader (and for copied text); the flex gap draws them
  return el('span', { class: 'pm-line' },
    el('span', { class: 'pm-l pm-l-p', title: PLAIN_WORDS[p.verdict] || 'Not graded' },
      el('i', { class: 'pm-mk', 'aria-hidden': 'true' }), el('span', { class: 'pm-l-k', text: 'Plain memory' }), ' ',
      el('span', { class: 'st-code ' + hueClass(p.servedState, ctx), title: nameOf(p.servedState, ctx) || '' }, abbrOf(p.servedState)), ' ',
      el('b', { text: p.found || 'no figure for this' }),
      el('span', { class: 'sr-only', text: ', ' + (PLAIN_WORDS[p.verdict] || 'not graded').toLowerCase() + '.' })),
    wFig ? ' ' : null,
    wFig ? el('span', { class: 'pm-l pm-l-w' + (wv === 'right' ? ' is-right' : ''), title: PLAIN_WORDS[wv] || 'Not graded' },
      el('i', { class: 'pm-mk', 'aria-hidden': 'true' }), el('span', { class: 'pm-l-k', text: 'With Habitat' }), ' ', el('b', { text: wFig }),
      el('span', { class: 'sr-only', text: ', ' + (PLAIN_WORDS[wv] || 'not graded').toLowerCase() + '.' })) : null);
}

function detail(r, model, days, plain = false) {
  // under "Plain memory would be wrong": the fact a plain memory would have served next to With Habitat's real
  // answer; Without Habitat's answer is one click below
  if (plain && r.plain) {
    return el('div', { class: 'qr-detail is-pm' },
      el('div', { class: 'sides' }, plainSide(r, model), withSide(r, model, days)),
      el('details', { class: 'more pm-wo' }, el('summary', {}, 'Without Habitat’s answer'), withoutSide(r)),
      checkLine(r));
  }
  return el('div', { class: 'qr-detail' },
    el('div', { class: 'sides' }, withoutSide(r), withSide(r, model, days)),
    checkLine(r));
}

// rows: compare.js rowsOf() (filtered). days: [{ model, label }]. open: a Set of "day:n" keys,
// kept by the caller so a redraw keeps rows open. onToggle(key) after a row opens or closes.
// plain: the rows are the filter "Plain memory would be wrong" (each says what it would have served).
export function renderRows(box, rows, { days, open = new Set(), groups = false, onToggle = null, plain = false } = {}) {
  clear(box);
  if (!rows.length) { box.append(el('p', { class: 'qr-none', text: 'No question here.' })); return; }
  const list = el('ol', { class: 'qr-list' });
  list.append(el('li', { class: 'qr-head', 'aria-hidden': 'true' },
    el('span', { class: 'c-n', text: '#' }), el('span', { class: 'c-q', text: 'Question' }), el('span', { class: 'c-how', text: 'How With Habitat answered' }),
    el('span', { class: 'c-wo', text: 'Without' }), el('span', { class: 'c-w', text: 'With' }), el('span', { class: 'c-x' })));
  let lastDay = -1;
  for (const r of rows) {
    const model = days[r.day].model;
    if (groups && r.day !== lastDay) {
      lastDay = r.day;
      list.append(el('li', { class: 'qr-day' }, el('b', { text: days[r.day].label }), ' · ' + (r.day === 0 && !/^carried/.test(String(model.run.provenance.memoryAtStart || '')) ? 'brain starts empty' : 'brain carried over')));
    }
    const key = r.day + ':' + r.n;
    const isOpen = open.has(key);
    const flag = r.grade && r.grade.with && r.grade.with.verdict === 'wrong' ? el('span', { class: 'flag', text: 'graded wrong' })
      : r.disagreed ? el('span', { class: 'flag is-note', title: 'The brain answer differs from fresh research of the same question; open the row for both verdicts' }, 'differs from research') : null;
    const sum = el('button', { type: 'button', class: 'qr-sum', 'aria-expanded': String(isOpen) },
      el('span', { class: 'c-n', text: String(r.n) }),
      el('span', { class: 'c-q' + (plain && r.plain ? ' has-pm' : '') },
        r.stateId ? el('span', { class: 'st-code ' + hueClass(r.stateId, model.run.contexts), title: r.state || '' }, abbrOf(r.stateId)) : null,
        el('span', { class: 'qtext', text: r.text }),
        plain && r.plain ? plainLine(r, model) : null),
      el('span', { class: 'c-how' }, el('span', { class: 'qhow m-' + r.kind }, el('i', { 'aria-hidden': 'true' }), MARK_WORDS[r.kind] || ''), flag,
        // an answer behind the accuracy figure is marked where it sits, for either agent
        ...['without', 'with'].filter((a) => r.grade && incomplete(r.grade[a])).map((a) => el('span', { class: 'flag is-open', title: 'Counted as not right: the grader’s reason is in the row' }, (a === 'with' ? 'With' : 'Without') + ': incomplete'))),
      el('span', { class: 'c-wo num' }, el('b', { text: money(r.without) }), el('small', { text: time(r.without) })),
      el('span', { class: 'c-w num' }, el('b', { text: money(r.with) }), el('small', { text: time(r.with) })),
      el('span', { class: 'c-x', 'aria-hidden': 'true' }));
    const li = el('li', { class: 'qr' + (isOpen ? ' is-open' : ''), data: { key } }, sum);
    if (isOpen) li.append(detail(r, model, days, plain));
    sum.addEventListener('click', () => {
      const now = !li.classList.contains('is-open');
      li.classList.toggle('is-open', now);
      sum.setAttribute('aria-expanded', String(now));
      const d = li.querySelector('.qr-detail');
      if (now && !d) li.append(detail(r, model, days, plain));
      if (!now && d) d.remove();
      if (onToggle) onToggle(key);
    });
    list.append(li);
  }
  box.append(list);
}
