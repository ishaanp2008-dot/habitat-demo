// Ask the brain. Runs the brain's own memory lookup in the browser through
// lib/recall.js (window.HabitatRecall, see demo/RECALL.md): no server, no
// key, no model call. Each kind of result gets the RECALL.md sentence, the
// facts with their source, the measured milliseconds and the cost.
import { $, el, clear } from './dom.js';
import { STATES, hueClass, abbrOf } from './states.js';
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
};

// RECALL.md's sentence for each kind, word for word.
export function kindSentence(r) {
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
      return 'Nothing on file for ' + state + ' yet. ' + n + ' ' + plural(n, 'fact', 'facts') + ' about ' + others + ' matched the words and ' + plural(n, 'was', 'were') + ' set aside: a rule from one state is not a rule for another.';
    case 'not_on_file':
      return 'Nothing on file for ' + state + ' matches this question. A full run would research it once on the web and file what it finds, so the next agent does not pay for it again.'
        + (typeof r.wouldCostUsd === 'number' ? ' In this run, researching a question cost about $' + r.wouldCostUsd.toFixed(2) + '.' : '');
    case 'need_state': {
      const labels = (r.byState || []).map((g) => g.stateLabel);
      return labels.length ? 'Which state? The rule depends on the state. Facts on file for these words: ' + listWords(labels) + '.' : 'Nothing on file matches these words. Claims rules differ by state, so name one.';
    }
    case 'fresh_only':
      return 'This asks about something that changes (the latest, a change, a year), so the brain is skipped on purpose. A full run researches it fresh.';
    default:
      return r.note || '';
  }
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
  let model = null;
  let ready = false;

  function R() { return window.HabitatRecall || null; }

  function setRun(m) {
    model = m;
    const n = m.run.contexts.length;
    input.placeholder = 'Ask about a claims rule in one of the ' + n + ' ' + plural(n, 'state', 'states');
    out.hidden = true;
    clear(out);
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
      chipsBox.append(chipButton(chipWords(p.t, labelOf), p.t, r.state, () => { input.value = p.t; submit(); }));
    }
  }

  function chipButton(words, title, stateId, fn) {
    const b = el('button', { type: 'button', title });
    if (stateId && STATES[stateId]) b.append(el('span', { class: 'c-st ' + hueClass(stateId, model.run.contexts) }, el('i', { 'aria-hidden': 'true' }), abbrOf(stateId)));
    else b.append(el('span', { class: 'c-st st-other' }, el('i', { 'aria-hidden': 'true' }), 'Any'));
    let w = words.replace(/^[^:]+:\s*/, '');
    if (w.length > 30) w = w.slice(0, 29).replace(/\s+\S*$/, '') + '…';
    b.append(w);
    b.addEventListener('click', fn);
    return b;
  }

  function submit() {
    const rec = R();
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    if (!ready || !rec) return;
    let r;
    try { r = rec.ask(text); } catch (e) { r = null; }
    if (!r) { draw({ kind: 'not_on_file', note: 'This question could not be read.', facts: [], setAside: [] }, text); return; }
    draw(r, text);
    react(r);
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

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
    } else center.focusFact(null);
  }

  function factItem(f, aside) {
    return el('li', { class: aside ? 'is-aside' : '' },
      el('i', { class: 'mk ' + (aside ? 'mk-warnout' : 'mk-brain'), 'aria-hidden': 'true' }),
      el('p', { text: f.claim }),
      el('small', { text: (f.stateLabel ? f.stateLabel + ' · ' : '') + factSourceWords(f.source) }));
  }

  function draw(r, text) {
    clear(out);
    out.hidden = false;
    const kc = KIND_CHIP[r.kind] || { text: 'Result', tone: '' };
    const head = el('div', { class: 'r-states' }, el('span', { class: 'chip', data: kc.tone ? { tone: kc.tone } : {}, text: kc.text }));
    if (r.stateLabel) head.append(el('span', { class: 'chip chip-state ' + hueClass(r.state, model.run.contexts) }, el('i', { class: 'sq', 'aria-hidden': 'true' }), r.stateLabel));
    out.append(head, el('p', { class: 'r-q', text: text }));
    if (r.answer) out.append(el('p', { class: 'r-answer', text: r.answer }));
    out.append(el('p', { class: 'r-says' + (r.kind === 'wrong_state' ? ' is-warn' : ''), text: kindSentence(r) }));
    if (r.kind === 'need_state' && (r.byState || []).length) {
      const row = el('div', { class: 'r-states' });
      for (const g of r.byState) {
        const q = fixArticle(text.replace(/\b(an?) insurer\b/i, 'a ' + g.stateLabel + ' insurer'));
        const ask = q === text ? text.replace(/\?$/, '') + ' in ' + g.stateLabel + '?' : q;
        row.append(el('button', { type: 'button', class: 'chip chip-state ' + hueClass(g.state, model.run.contexts), on: { click: () => { input.value = ask; submit(); } } }, el('i', { class: 'sq', 'aria-hidden': 'true' }), g.stateLabel));
      }
      out.append(row);
    }
    const facts = (r.facts || []).filter(Boolean);
    if (facts.length && r.kind !== 'need_state') {
      out.append(el('ul', { class: 'r-facts' }, el('h3', { text: 'From the brain' }), facts.slice(0, 4).map((f) => factItem(f, false))));
    }
    if ((r.setAside || []).length) {
      out.append(el('ul', { class: 'r-facts' }, el('h3', { text: 'Set aside: the words match, the state does not' }), r.setAside.slice(0, 3).map((f) => factItem(f, true))));
    }
    const meta = el('div', { class: 'r-meta' });
    if (typeof r.ms === 'number') meta.append(el('span', {}, el('em', { text: 'lookup' }), (r.ms < 1 ? r.ms.toFixed(2) : r.ms.toFixed(1)) + ' ms'));
    const fromBrain = r.kind === 'on_file' || r.kind === 'on_file_exact';
    meta.append(el('span', {}, el('em', { text: 'cost' }), fromBrain ? '$0.00' : '$0.00, nothing researched'));
    if (typeof r.wouldCostUsd === 'number' && !fromBrain) meta.append(el('span', { class: 'r-would', text: 'A full run would research this once and file it. In this run a researched question cost about ' + money(r.wouldCostUsd) + '.' }));
    out.append(meta);
    const notice = r.disclaimer || model.run.notice;
    if (notice) out.append(el('p', { class: 'r-notice', text: notice }));
    if (r.testData !== false && model.isMock) out.append(el('p', { class: 'r-notice', text: 'From test data.' }));
  }

  // No lookup script: the recorded With Habitat step, as it was.
  function showRecorded(n) {
    const q = model.questions.find((x) => x.n === n);
    const it = itemOf(model, 'with', n);
    clear(out);
    out.hidden = false;
    out.append(el('p', { class: 'r-q', text: q.text }));
    if (it && it.reached) {
      out.append(el('p', { class: 'r-answer', text: it.half.answer || '' }));
      const s = sourceLine(it.half);
      if (s) out.append(el('p', { class: 'source' }, el('b', { text: s.domain }), ' · ' + s.basis));
      out.append(el('div', { class: 'r-meta' }, el('span', {}, el('em', { text: 'recorded' }), secsWords(it.ms)), el('span', {}, el('em', { text: 'cost' }), money(it.costUsd))));
    }
    if (model.run.notice) out.append(el('p', { class: 'r-notice', text: model.run.notice }));
  }

  return { setRun };
}
