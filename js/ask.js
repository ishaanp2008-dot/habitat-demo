// Ask the brain. Runs the brain's own memory lookup in the browser through
// lib/recall.js (window.HabitatRecall, see demo/RECALL.md): no server, no
// key, no model call. Each kind of result gets the RECALL.md sentence, the
// facts with their source, the measured milliseconds and the cost.
import { $, el, clear } from './dom.js';
import { STATES, abbrOf } from './states.js';
import { money, itemOf, sourceLine, secsWords } from './narrate.js';
import { factSourceWords } from './model.js';
import { listWords, plural } from './format.js';

// "a Alabama insurer" -> "an Alabama insurer" once a state name is swapped in
function fixArticle(t) {
  return t.replace(/\b([Aa])n? ([A-Z][a-z]+)/g, (m, a, w) => a + (/^[AEIOU]/.test(w) ? 'n ' : ' ') + w);
}

const KIND_CHIP = {
  on_file_exact: { text: 'On file, exact repeat', tone: 'brain' },
  on_file: { text: 'On file', tone: 'brain' },
  wrong_state: { text: 'Set aside: wrong state', tone: 'warn' },
  not_on_file: { text: 'Nothing on file', tone: '' },
  need_state: { text: 'Which state?', tone: '' },
  fresh_only: { text: 'Fresh research needed', tone: 'web' },
  two_states: { text: 'Two states named', tone: '' },
  closest: { text: 'Closest on file', tone: '' },
};
const KNOWN = new Set(Object.keys(KIND_CHIP).filter((k) => k !== 'closest'));

// RECALL.md's sentence for each kind, word for word.
// haveOnFile: facts this run has for the asked state, so wrong_state never says
// "nothing on file" for a state that has facts on other topics.
export function kindSentence(r, haveOnFile = 0) {
  const state = r.stateLabel || 'that state';
  const others = listWords([...new Set((r.setAside || []).map((f) => f.stateLabel).filter(Boolean))]);
  const n = (r.setAside || []).length;
  switch (r.kind) {
    case 'on_file_exact':
      return r.exactWording === false
        ? 'Asked before with the same key words. This is the answer recorded then, served with no model call.'
        : 'Asked before in exactly these words. This is the answer recorded then, served with no model call.';
    case 'on_file':
      return r.note || 'Found by the brain\'s lookup. In a full run a small model checks the match before answering.';
    case 'wrong_state':
      return 'Nothing on file for ' + state + (haveOnFile ? ' about this' : '') + ' yet. ' + n + ' ' + plural(n, 'fact', 'facts') + ' about ' + others + ' matched the words and ' + plural(n, 'was', 'were') + ' set aside: a rule from one state is not a rule for another.';
    case 'not_on_file':
      return 'Nothing on file for ' + state + ' matches this question. A full run would research it once on the web and file what it finds, so the next agent does not pay for it again.'
        + (typeof r.wouldCostUsd === 'number' ? ' In this run, researching a question cost about $' + r.wouldCostUsd.toFixed(2) + '.' : '');
    case 'need_state': {
      const labels = (r.byState || []).map((g) => g.stateLabel);
      return labels.length ? 'Which state? The rule depends on the state. Facts on file for these words: ' + listWords(labels) + '.' : 'Nothing on file matches these words. Claims rules differ by state, so name one.';
    }
    case 'two_states':
      return r.note || 'This question names more than one state. The rules differ by state, so the brain gives no answer for it. Ask about one state at a time.';
    case 'fresh_only':
      return 'This asks about something that changes (the latest, a change, a year), so the brain is skipped on purpose. A full run researches it fresh.';
    default:
      // "closest" and any kind this page does not know: same-state facts exist, none about this
      return 'Not on file for this question.';
  }
}

// What a full run would do, and what researching a question cost in this run.
export function wouldWords(r) {
  return 'A full run would research it once on the web and file what it finds, so the next agent does not pay for it again.'
    + (typeof r.wouldCostUsd === 'number' ? ' In this run, researching a question cost about ' + money(r.wouldCostUsd) + '.' : '');
}

// Shorter chip words: "Texas: acknowledge a claim"
export function chipWords(text, stateLabelOf) {
  const t = String(text || '');
  const ids = Object.keys(STATES);
  let label = null;
  for (const id of ids) { const name = STATES[id][1]; if (new RegExp('\\b' + name + '\\b').test(t)) { label = stateLabelOf(id) || name; break; } }
  let topic = (t.match(/\bto ([^?,]+)/) || [])[1] || t.replace(/^(what are the|what is the|how many|how long does|when must|must every)\s+/i, '');
  topic = topic.replace(/\?$/, '').replace(/\b(in|for) [A-Z][a-z]+( [A-Z][a-z]+)?$/, '').trim();
  let s = (label || 'No state') + ': ' + topic;
  return s;
}

export function createAsk({ center, getModel, getRuns }) {
  const form = $('ask-form');
  const input = $('ask-input');
  const chipsBox = $('ask-chips');
  const hint = $('ask-hint');
  const out = $('ask-result');
  const where = $('ask-where');
  let model = null;
  let ready = false;

  function R() { return window.HabitatRecall || null; }

  function setRun(m) {
    model = m;
    const n = m.run.contexts.length;
    input.placeholder = 'Ask about a claims rule in one of the ' + n + ' ' + plural(n, 'state', 'states');
    out.hidden = true;
    clear(out);
    where.hidden = true;
    const rec = R();
    if (rec) {
      try { const l = rec.load(m.run); ready = !!(l && l.ok); } catch (e) { console.warn(e); ready = false; }
    } else ready = false;
    buildChips();
  }

  // Four chips, four different kinds, from the run's own questions and states.
  function buildChips() {
    clear(chipsBox);
    const rec = R();
    const runs = getRuns();
    const labelOf = (id) => (model.run.contexts.find((c) => c.id === id) || {}).label || (STATES[id] ? STATES[id][1] : null);
    if (!ready || !rec) {
      hint.textContent = 'Free typing is coming. For now, pick a recorded question.';
      input.disabled = true;
      for (const q of model.questions.slice(0, 6)) chipsBox.append(chipButton(chipWords(q.text, labelOf), q.text, q.contextId, () => showRecorded(q.n)));
      return;
    }
    input.disabled = false;
    hint.textContent = '';
    const base = [];
    for (const r of runs) for (const q of r.questions) base.push(q.text);
    const cands = [...new Set(base)];
    // other states swapped in, and the state taken out
    const onFile = new Set(model.run.contexts.map((c) => c.id));
    const swaps = [];
    for (const t of cands) {
      for (const c of model.run.contexts) {
        if (!new RegExp('\\b' + c.label + '\\b').test(t)) continue;
        for (const id of Object.keys(STATES)) {
          if (onFile.has(id)) continue;
          swaps.push(fixArticle(t.replace(new RegExp('\\b' + c.label + '\\b'), STATES[id][1])));
          if (swaps.length > 400) break;
        }
        swaps.push(t.replace(new RegExp('\\b(a|an) ' + c.label + ' insurer\\b'), 'an insurer').replace(new RegExp('\\s+in ' + c.label + '\\b'), ''));
      }
    }
    const want = ['on_file_exact', 'wrong_state', 'not_on_file', 'need_state'];
    const fallback = ['on_file', 'fresh_only'];
    const found = {};
    const tryText = (t) => {
      let r;
      try { r = rec.ask(t); } catch { return; }
      if (r && r.kind && !found[r.kind] && t !== found._last) found[r.kind] = t;
    };
    for (const t of cands) tryText(t);
    for (const t of swaps) { if (want.every((k) => found[k])) break; tryText(t); }
    const picks = [];
    for (const k of [...want, ...fallback]) { if (found[k] && picks.length < 4 && !picks.some((p) => p.t === found[k])) picks.push({ k, t: found[k] }); }
    for (const p of picks) {
      const r = rec.ask(p.t);
      chipsBox.append(chipButton(chipWords(p.t, labelOf), p.t, r.state, () => { input.value = p.t; grow(); submit(); }));
    }
  }

  function chipButton(words, title, stateId, fn) {
    const b = el('button', { type: 'button', title });
    b.append(el('span', { class: 'code' }, stateId && STATES[stateId] ? abbrOf(stateId) : 'Any'));
    let w = words.replace(/^[^:]+:\s*/, '');
    if (w.length > 30) w = w.slice(0, 29).replace(/\s+\S*$/, '') + '…';
    b.append(w);
    b.addEventListener('click', fn);
    return b;
  }

  function submit() {
    const rec = R();
    const text = input.value.trim();
    grow();
    if (!text) { input.focus(); return; }
    if (!ready || !rec) return;
    let r;
    try { r = rec.ask(text); } catch (e) { r = null; }
    if (!r) r = { kind: 'not_on_file', failed: true, note: 'This question could not be read.', facts: [], setAside: [] };
    draw(r, text);
    react(r);
    // on a phone the answer sits above the brain: bring it into view
    if (window.matchMedia('(max-width: 760px)').matches) out.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  // one row that grows to three lines; Enter asks, Shift+Enter is a new line
  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 3 * 22 + 26) + 'px';
  }
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  });

  // The centerpiece's reply.
  function react(r) {
    const known = r.state && model.run.contexts.some((c) => c.id === r.state);
    center.focusState(known ? r.state : null);
    if (r.kind === 'on_file' || r.kind === 'on_file_exact') {
      const ids = (r.facts || []).map((f) => f.id);
      center.play({ type: ids.length >= 2 ? 'assembled' : 'memory', agent: 'with', stateId: r.state, factIds: ids, setAsideIds: (r.setAside || []).map((f) => f.id), learnedIds: [] });
      if (ids[0]) center.focusFact(ids[0]);
    } else if (r.kind === 'wrong_state') {
      center.focusFact(null);
      center.play({ type: 'wrong_state', agent: 'with', stateId: r.state, factIds: [], setAsideIds: (r.setAside || []).map((f) => f.id), learnedIds: [] });
    } else if (r.kind === 'need_state') {
      const first = (r.facts || [])[0];
      if (first) center.focusFact(first.id);
    } else {
      const c = closestOf(r);
      center.focusFact(c ? c.id : null);
    }
    // where the question points on the brain, in words
    const fileCount = r.state ? model.run.facts.filter((f) => f.contextId === r.state).length : 0;
    where.hidden = !r.stateLabel;
    if (r.stateLabel) where.textContent = r.stateLabel + ' · ' + (known && fileCount ? fileCount + ' ' + plural(fileCount, 'fact', 'facts') + ' on file' : 'nothing on file');
  }

  // "closest": the nearest same-state fact; an unknown kind is read the same way
  function closestOf(r) {
    if (KNOWN.has(r.kind)) return null;
    return r.closest || (r.facts || [])[0] || null;
  }

  // three styles: the answer (15/22 text-1), detail (13/18 text-2), the notice (mono 11 text-3)
  function factLine(f, aside) {
    return el('li', { class: aside ? 'is-aside' : '' },
      el('i', { class: 'mk ' + (aside ? 'mk-warnout' : 'mk-brain'), 'aria-hidden': 'true' }),
      el('span', {}, f.claim, el('small', { text: ' ' + (f.stateLabel ? f.stateLabel + ' · ' : '') + factSourceWords(f.source) })));
  }

  function draw(r, text) {
    clear(out);
    out.hidden = false;
    const known = KNOWN.has(r.kind);
    const kc = KIND_CHIP[r.kind] || KIND_CHIP.closest;
    const head = el('div', { class: 'r-head' }, el('span', { class: 'chip', data: kc.tone ? { tone: kc.tone } : {}, text: kc.text }));
    if (r.stateLabel) head.append(el('span', { class: 'r-state', text: r.stateLabel }));
    out.append(head);
    if (r.failed) { out.append(el('p', { class: 'r-main', text: r.note || 'This question could not be read.' })); return; }
    if (!known) {
      // not on file for this question; the nearest fact on file, then what a full run would do
      out.append(el('p', { class: 'r-main', text: 'Not on file for this question.' }));
      const c = closestOf(r);
      if (c) out.append(el('p', { class: 'r-detail r-label', text: 'Closest fact on file:' }), el('ul', { class: 'r-facts' }, factLine(c, false)));
      if ((r.setAside || []).length) out.append(el('p', { class: 'r-detail r-label', text: 'Set aside: the words match, the state does not' }), el('ul', { class: 'r-facts' }, r.setAside.slice(0, 3).map((f) => factLine(f, true))));
      out.append(el('p', { class: 'r-detail', text: wouldWords(r) }));
    } else {
      if (r.answer) out.append(el('p', { class: 'r-main', text: r.answer }));
      const haveOnFile = r.state ? model.run.facts.filter((f) => f.contextId === r.state).length : 0;
      out.append(el('p', { class: 'r-detail' + (r.kind === 'wrong_state' ? ' is-warn' : ''), text: kindSentence(r, haveOnFile) }));
      if (r.kind === 'need_state' && (r.byState || []).length) {
        const row = el('div', { class: 'r-head' });
        for (const g of r.byState) {
          const q = fixArticle(text.replace(/\b(an?) insurer\b/i, 'a ' + g.stateLabel + ' insurer'));
          const ask = q === text ? text.replace(/\?$/, '') + ' in ' + g.stateLabel + '?' : q;
          row.append(el('button', { type: 'button', class: 'chip', on: { click: () => { input.value = ask; grow(); submit(); } } }, g.stateLabel));
        }
        out.append(row);
      }
      if (r.kind === 'two_states' && (r.byState || []).length) {
        out.append(el('ul', { class: 'r-facts' }, r.byState.map((g) => { const k = (g.facts || []).length; return el('li', {}, el('i', { class: 'mk', 'aria-hidden': 'true' }), el('span', {}, g.stateLabel || g.state, el('small', { text: ' · ' + k + ' ' + plural(k, 'fact', 'facts') + ' on file for these words' }))); })));
      }
      const facts = (r.facts || []).filter(Boolean);
      if (facts.length && r.kind !== 'need_state') out.append(el('ul', { class: 'r-facts' }, facts.slice(0, 4).map((f) => factLine(f, false))));
      if ((r.setAside || []).length) {
        out.append(el('p', { class: 'r-detail r-label', text: 'Set aside: the words match, the state does not' }), el('ul', { class: 'r-facts' }, r.setAside.slice(0, 3).map((f) => factLine(f, true))));
      }
    }
    const fromBrain = r.kind === 'on_file' || r.kind === 'on_file_exact';
    const ms = typeof r.ms === 'number' ? 'Lookup ' + (r.ms < 1 ? r.ms.toFixed(2) : r.ms.toFixed(1)) + ' ms · ' : '';
    out.append(el('p', { class: 'r-detail r-meta', text: ms + (fromBrain ? '$0.00, no model call' : '$0.00, nothing researched') }));
    if (r.kind === 'wrong_state') out.append(el('p', { class: 'r-detail', text: wouldWords(r) }));
    const notice = r.disclaimer || model.run.notice;
    if (notice) out.append(el('p', { class: 'r-notice', text: notice + (r.testData !== false && model.isMock ? ' From test data.' : '') }));
    else if (r.testData !== false && model.isMock) out.append(el('p', { class: 'r-notice', text: 'From test data.' }));
  }

  // No lookup script: the recorded With Habitat step, as it was.
  function showRecorded(n) {
    const q = model.questions.find((x) => x.n === n);
    const it = itemOf(model, 'with', n);
    clear(out);
    out.hidden = false;
    out.append(el('p', { class: 'r-detail', text: q.text }));
    if (it && it.reached) {
      out.append(el('p', { class: 'r-main', text: it.half.answer || '' }));
      const s = sourceLine(it.half);
      out.append(el('p', { class: 'r-detail r-meta', text: (s ? s.domain + ' · ' + s.basis + ' · ' : '') + 'recorded ' + secsWords(it.ms) + ', ' + money(it.costUsd) }));
    }
    if (model.run.notice) out.append(el('p', { class: 'r-notice', text: model.run.notice }));
  }

  return { setRun };
}
