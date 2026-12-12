// Step 4, "Ask the brain yourself". Runs the brain's own lookup in the
// browser through lib/recall.js (window.HabitatRecall, demo/RECALL.md): no
// server, no key, no model call, measured in milliseconds. When nothing on
// file answers and the visitor has a checked key, the question can be
// researched live on that key (window.HabitatLive.ask); what it finds is
// filed in the brain, and the same question in other words then comes back
// from the brain. All text from a run or a reply is set as text.
import { $, el, clear } from './dom.js';
import { STATES, abbrOf, hueClass } from './states.js';
import { money, itemOf, sourceLine, secsWords } from './narrate.js';
import { factSourceWords, prepare } from './model.js';
import { listWords, plural } from './format.js';
import { askBank, gapBasis, gapOf, onRuleAsked } from './ask-bank.js';
import { multipleText, usdCard, usdFine, secsCard } from './compare.js';
import { rich } from './qtable.js';

// "a Alabama insurer" -> "an Alabama insurer" once a state name is swapped in
function fixArticle(t) {
  return t.replace(/\b([Aa])n? ([A-Z][a-z]+)/g, (m, a, w) => a + (/^[AEIOU]/.test(w) ? 'n ' : ' ') + w);
}

const KIND_TAG = {
  on_file_exact: { text: 'From the brain: asked before', tone: 'brain' },
  on_file: { text: 'From the brain', tone: 'brain' },
  wrong_state: { text: 'Wrong state set aside', tone: 'warn' },
  not_on_file: { text: 'Not on file yet', tone: '' },
  need_state: { text: 'Which state?', tone: '' },
  fresh_only: { text: 'Needs fresh research', tone: 'web' },
  two_states: { text: 'Two states named', tone: '' },
  closest: { text: 'Closest on file', tone: '' },
};
const KNOWN = new Set(Object.keys(KIND_TAG));
const RESEARCHABLE = new Set(['not_on_file', 'closest', 'wrong_state', 'fresh_only']);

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
      return labels.length ? 'Which state? The rule depends on the state. Facts on file for these words: ' + listWords(labels) + '.' : 'Nothing on file matches these words. Ask a claims question and name the state.';
    }
    case 'two_states':
      return r.note || 'This question names more than one state. The rules differ by state, so the brain gives no answer for it. Ask about one state at a time.';
    case 'fresh_only':
      return 'This asks about something that changes (the latest, a change, a year), so the brain is skipped on purpose. A full run researches it fresh.';
    case 'closest':
      return r.note || 'Closest on file. It does not answer this question.';
    default:
      return 'Not on file for this question.';
  }
}

// What a full run would do, and what researching a question cost in this run (left out where the
// gap under the answer already shows it).
export function wouldWords(r, cost = true) {
  return 'A full run would research it once on the web and file what it finds, so the next agent does not pay for it again.'
    + (cost && typeof r.wouldCostUsd === 'number' ? ' In this run, researching a question cost about ' + money(r.wouldCostUsd) + '.' : '');
}

// What each example chip shows, in the lookup's own kinds.
export const CHIP_KIND = {
  on_file_exact: 'Asked before', wrong_state: 'Wrong state', not_on_file: 'Not on file', need_state: 'No state given',
  on_file: 'New wording', fresh_only: 'Asks for the latest', closest: 'Nothing on file',
};

// Shorter chip words: "Texas: acknowledge a claim"
export function chipWords(text, stateLabelOf) {
  const t = String(text || '');
  let label = null;
  for (const id of Object.keys(STATES)) { const name = STATES[id][1]; if (new RegExp('\\b' + name + '\\b').test(t)) { label = stateLabelOf(id) || name; break; } }
  let topic = (t.match(/\bto ([^?,]+)/) || [])[1] || t.replace(/^(what are the|what is the|how many|how long does|when must|must every)\s+/i, '');
  topic = topic.replace(/\?$/, '').replace(/\b(in|for) [A-Z][a-z]+( [A-Z][a-z]+)?$/, '').trim();
  return (label || 'No state') + ': ' + topic;
}

// The same question in other words, for "ask it again". Only offered when the
// brain's own lookup brings it back on file, so it never promises what it cannot show.
export function rewordings(text) {
  const t = String(text || '').trim().replace(/\?$/, '');
  const out = [];
  let m = t.match(/^How many (?:business |calendar )?days does (an? [A-Z][\w ]*? insurer) have to (.+)$/i);
  if (m) out.push('When must ' + m[1] + ' ' + m[2] + '?', 'What is the deadline for ' + m[1] + ' to ' + m[2] + '?');
  m = t.match(/^What is the deadline for (an? [A-Z][\w ]*? insurer) to (.+)$/i);
  if (m) out.push('When must ' + m[1] + ' ' + m[2] + '?');
  m = t.match(/^When must (an? [A-Z][\w ]*? insurer) (.+)$/i);
  if (m) out.push('How long does ' + m[1] + ' have to ' + m[2] + '?');
  m = t.match(/^What are the (.+) in ([A-Z][a-z]+(?: [A-Z][a-z]+)?)$/);
  if (m) out.push('In ' + m[2] + ', what are the ' + m[1] + '?');
  m = t.match(/^How long does (an? [A-Z][\w ]*? insurer) have to (.+)$/i);
  if (m) out.push('When must ' + m[1] + ' ' + m[2] + '?');
  return [...new Set(out)].filter((x) => x.toLowerCase() !== (t + '?').toLowerCase());
}

export function createAsk({ center, getModel, getRuns, getLive, onNeedKey }) {
  const form = $('ask-form');
  const input = $('ask-input');
  const chipsBox = $('ask-chips');
  const out = $('ask-result');
  const where = $('ask-where');
  const sub = $('ask-sub');
  let model = null;       // the run the brain holds (with anything researched here added)
  let ready = false;
  let busy = null;        // an AbortController while a live research call runs

  const R = () => window.HabitatRecall || null;

  function setRun(m) {
    model = m;
    const n = m.run.contexts.length;
    input.placeholder = 'Ask about a claims rule in ' + (n > 3 ? 'one of the ' + n + ' states' : listWords(m.run.contexts.map((c) => c.label)));
    out.hidden = true;
    clear(out);
    where.hidden = true;
    load(m.run);
    saySub();
    buildChips();
  }
  // For a newcomer: what this is and what to do, with the brain's own counts (research here files more).
  function saySub() {
    const facts = model.run.facts.length;
    const states = new Set(model.run.facts.map((f) => f.contextId).filter(Boolean)).size;
    sub.textContent = 'This is the brain the agent on Habitat built in ' + (model.file ? 'the recorded run' : 'your live run') + ': '
      + facts + ' ' + plural(facts, 'fact', 'facts') + ' in ' + states + ' '
      + plural(states, 'state', 'states') + ', filed as it researched. Ask it a claims question the way the next agent would.';
  }
  function load(run) {
    const rec = R();
    if (!rec) { ready = false; return; }
    try { const l = rec.load(run); ready = !!(l && l.ok); } catch (e) { console.warn(e); ready = false; }
  }

  // The ready questions, grouped (js/ask-bank.js): every state the brain holds, every rule, the same rule in
  // new words, and wrong-state traps. Each is kept only when the lookup gives its group's kind; pressing one
  // runs the lookup again, so what shows is always the lookup's own answer.
  function buildChips() {
    clear(chipsBox);
    const rec = R();
    const labelOf = (id) => (model.run.contexts.find((c) => c.id === id) || {}).label || (STATES[id] ? STATES[id][1] : null);
    if (!ready || !rec) {
      input.disabled = true;
      const box = el('div', { class: 'bank-chips' });
      for (const q of model.questions.slice(0, 4)) box.append(chipButton(chipWords(q.text, labelOf).replace(/^[^:]+:s*/, ''), q.text, q.contextId, () => showRecorded(q.n)));
      chipsBox.append(box);
      return;
    }
    input.disabled = false;
    const texts = [];
    for (const m of [...(getRuns() || []), model]) for (const q of (m && m.questions) || []) texts.push(q.text);
    let groups = [];
    try { groups = askBank(rec, texts, model.run.contexts, model.run.facts); } catch (e) { console.warn(e); groups = []; }
    for (const g of groups) {
      const list = el('div', { class: 'bank-chips' });
      for (const c of g.chips) {
        const b = chipButton(c.label, c.text, c.state, () => { press(b); input.value = c.text; submit(); }, g.id);
        b.dataset.kind = c.kind;
        list.append(b);
      }
      chipsBox.append(el('div', { class: 'bank-g', role: 'group', 'aria-label': g.label, data: { group: g.id } }, el('p', { class: 'bank-k', 'aria-hidden': 'true', text: g.label }), list));
    }
  }
  function press(b) {
    for (const x of chipsBox.querySelectorAll('.chip[aria-pressed]')) x.setAttribute('aria-pressed', 'false');
    if (b) b.setAttribute('aria-pressed', 'true');
  }

  // A chip: the state's code in its brain color (amber for a trap, "Any" when no state is named), then the
  // words. A question in new words shows the question itself, since the wording is the point.
  function chipButton(words, title, stateId, fn, group) {
    const b = el('button', { type: 'button', class: 'chip' + (group === 'words' ? ' chip-q' : ''), title, 'aria-pressed': 'false' });
    const known = stateId && STATES[stateId];
    const onFile = known && model.run.contexts.some((c) => c.id === stateId) && model.run.facts.some((f) => f.contextId === stateId);
    const code = group === 'trap' && known ? 'st-code st-trap' : 'st-code ' + (known && onFile ? hueClass(stateId, model.run.contexts) : 'st-none');
    b.append(el('span', { class: code }, known ? abbrOf(stateId) : 'Any'));
    const w = String(words || '');
    b.append(el('span', { class: 'chip-w', text: w.charAt(0).toUpperCase() + w.slice(1) }));
    b.addEventListener('click', fn);
    return b;
  }

  function submit() {
    const rec = R();
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    if (!ready || !rec) return;
    let r;
    try { r = onRuleAsked(rec.ask(text), text); } catch (e) { r = null; }
    if (!r) r = { kind: 'not_on_file', failed: true, note: 'This question could not be read.', facts: [], setAside: [] };
    draw(r, text);
    react(r);
    const top = out.getBoundingClientRect().top;
    if (top > innerHeight * 0.6 || top < 0) out.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
    } else {
      const c = r.kind === 'closest' ? (r.closest || (r.facts || [])[0]) : null;
      center.focusFact(c ? c.id : null);
    }
    showWhere(r.state, r.stateLabel, r.kind === 'on_file' || r.kind === 'on_file_exact');
  }

  // Under the brain: the asked state and how many facts the brain holds for it now.
  function showWhere(stateId, label, answered = true) {
    const known = stateId && model.run.contexts.some((c) => c.id === stateId);
    const fileCount = stateId ? model.run.facts.filter((f) => f.contextId === stateId).length : 0;
    where.hidden = !label;
    if (label) where.textContent = label + ' · ' + (known && fileCount ? fileCount + ' ' + plural(fileCount, 'fact', 'facts') + (answered ? ' on file' : ', none on this') : 'nothing on file');
    if (center.keepClear) center.keepClear();
  }

  function factLine(f, aside) {
    return el('li', { class: aside ? 'is-aside' : '' },
      el('i', { class: 'mk ' + (aside ? 'mk-warn' : 'mk-brain'), 'aria-hidden': 'true' }),
      el('span', {}, el('span', { class: 'f-claim', text: f.claim }), el('small', { text: (f.stateLabel ? f.stateLabel + ' · ' : '') + factSourceWords(f.source) })));
  }

  function msText(ms) {
    if (typeof ms !== 'number') return null;
    return (ms < 1 ? ms.toFixed(2) : ms < 10 ? ms.toFixed(1) : Math.round(ms).toString()) + ' ms';
  }

  // The recorded figures behind the gap (js/ask-bank.js), worked out once per set of recorded runs.
  let basisFor = null;
  let basis = null;
  function gapFor(r, text) {
    if (r.failed || !['on_file', 'on_file_exact', 'wrong_state', 'not_on_file', 'closest'].includes(r.kind)) return null;
    const runs = (getRuns() || []).filter(Boolean);
    if (basisFor !== runs.map((m) => m.run.id).join('|')) {
      basisFor = runs.map((m) => m.run.id).join('|');
      try { basis = gapBasis(runs.map((m) => ({ model: m }))); } catch (e) { console.warn(e); basis = null; }
    }
    return gapOf(basis, text);
  }
  const secsGap = (ms) => (ms < 1000 ? (ms / 1000).toFixed(2) + ' s' : secsCard(ms));

  // An answer from the brain against researching it on the web, as two bars each for cost and time, with
  // the multiple in small type. Both sides are recorded averages over the same questions (js/ask-bank.js):
  // the questions With Habitat answered from the brain, and Without Habitat's research of those questions.
  function gapPanel(g, fromBrain) {
    const bar = (name, share, value, cls) => {
      const fill = el('i');
      fill.style.width = (Math.max(0, Math.min(1, share)) * 100).toFixed(2) + '%';
      return el('div', { class: 'gap-r ' + cls }, el('span', { class: 'gap-n', text: name }),
        el('span', { class: 'gap-t', 'aria-hidden': 'true' }, fill), el('b', { class: 'gap-v', text: value }));
    };
    const metric = (name, x, word, b, w, fmt) => el('div', { class: 'gap-m', data: { metric: name.split(' ')[0].toLowerCase() } },
      el('p', { class: 'gap-k' }, el('span', { text: name }), el('b', { class: 'gap-x', text: multipleText(x) + ' ' + word })),
      bar(fromBrain ? 'Brain' : 'Brain, next time', w > 0 ? b / w : 0, fmt(b), 'is-brain'),
      bar(fromBrain ? 'Web' : 'Web, this time', 1, fmt(w), 'is-web'));
    return el('div', { class: 'gap' + (fromBrain ? '' : ' is-next') },
      el('p', { class: 'gap-h', text: fromBrain ? 'In the recorded run, on average: an answer from the brain, against researching it on the web' : 'In the recorded run, on average: researched once on the web, then from the brain' }),
      el('div', { class: 'gap-ms' },
        metric('Cost per answer', g.costX, 'cheaper', g.brain.usd, g.web.usd, usdFine),
        metric('Time per answer', g.timeX, 'faster', g.brain.ms, g.web.ms, secsGap)),
      el('p', { class: 'gap-s' }, el('b', { text: 'Brain: ' }), 'With Habitat\'s average over the ' + g.n + ' ' + plural(g.n, 'question', 'questions') + ' it answered wholly from the brain'
        + (g.free ? ' (' + (g.n - g.free) + ' paid for the small-model check, ' + g.free + ' exact ' + plural(g.free, 'repeat', 'repeats') + ' cost $0). ' : ', each with the small-model check. '),
        el('b', { text: 'Web: ' }), 'Without Habitat\'s average on the same ' + g.n + '. This lookup in your browser cost $0.'),
      el('p', { class: 'gap-s gap-scale' }, 'Per 1,000 questions: ', el('b', { text: usdFine(g.per1000.brain) }), ' from the brain, ', el('b', { text: usdCard(g.per1000.web) }), ' on the web. Arithmetic on the recorded costs.'));
  }

  function draw(r, text) {
    if (busy) { busy.abort(); busy = null; }
    clear(out);
    out.hidden = false;
    // a question no fact matches at all (not a claims question) is said as that, not as a missing state
    const kt = r.kind === 'need_state' && !(r.byState || []).length ? { text: 'Nothing on file', tone: '' } : KIND_TAG[r.kind] || KIND_TAG.closest;
    const head = el('div', { class: 'r-head' }, el('span', { class: 'tag', data: kt.tone ? { tone: kt.tone } : {}, text: kt.text }));
    if (r.stateLabel) head.append(el('span', { class: 'r-state', text: r.stateLabel }));
    const ms = msText(r.ms);
    if (ms && !r.failed) head.append(el('span', { class: 'r-ms' }, el('b', { text: ms }), ' lookup in your browser · $0 · no model call'));
    out.append(head);
    if (r.failed) { out.append(el('p', { class: 'r-main', text: r.note || 'This question could not be read.' })); return; }
    const fromBrain = r.kind === 'on_file' || r.kind === 'on_file_exact';
    const gap = gapFor(r, text);
    const facts = (r.facts || []).filter(Boolean);
    // the answer: the stored answer, or the first fact the lookup found (with its source under it); a long
    // answer opens in full on request
    const lead = fromBrain && !r.answer ? facts[0] || null : null;
    const mainText = fromBrain ? r.answer || (lead && lead.claim) : null;
    if (mainText) {
      // a recorded answer's markdown (bold, bullet lines) as formatting, every character set as text
      const main = el('div', { class: 'r-main rt' + (mainText.length > 320 ? ' is-clamped' : '') }, rich(mainText));
      out.append(main);
      if (lead) out.append(el('p', { class: 'r-src', text: (lead.stateLabel ? lead.stateLabel + ' · ' : '') + factSourceWords(lead.source) }));
      if (mainText.length > 320) {
        const more = el('button', { type: 'button', class: 'linkbtn r-open', text: 'Show the whole answer' });
        more.addEventListener('click', () => { main.classList.remove('is-clamped'); more.remove(); });
        out.append(more);
      }
    }
    const said = gap ? { ...r, wouldCostUsd: null } : r;
    out.append(el('p', { class: 'r-detail' + (r.kind === 'wrong_state' ? ' is-warn' : ''), text: kindSentence(said, r.state ? model.run.facts.filter((f) => f.contextId === r.state).length : 0) }));
    if (r.kind === 'need_state' && (r.byState || []).length) {
      const row = el('div', { class: 'r-states' });
      for (const g of r.byState) {
        const q = fixArticle(text.replace(/\b(an?) insurer\b/i, 'a ' + g.stateLabel + ' insurer'));
        const ask = q === text ? text.replace(/\?$/, '') + ' in ' + g.stateLabel + '?' : q;
        row.append(el('button', { type: 'button', class: 'chip', on: { click: () => { input.value = ask; submit(); } } }, 'Ask for ' + g.stateLabel));
      }
      out.append(row);
    }
    if (r.kind === 'two_states' && (r.byState || []).length) {
      out.append(el('ul', { class: 'r-facts' }, r.byState.map((g) => { const k = (g.facts || []).length; return el('li', {}, el('i', { class: 'mk', 'aria-hidden': 'true' }), el('span', {}, el('span', { class: 'f-claim', text: g.stateLabel || g.state }), el('small', { text: k + ' ' + plural(k, 'fact', 'facts') + ' on file for these words' }))); })));
    }
    // a brain answer: the gap right under it, then the facts it came from with their sources
    if (fromBrain && gap) out.append(gapPanel(gap, true));
    const listed = lead ? facts.slice(1, 3) : facts.slice(0, 3);
    if (listed.length && r.kind !== 'need_state' && r.kind !== 'two_states') {
      out.append(el('p', { class: 'r-k', text: r.kind === 'closest' ? 'The closest facts on file' : lead ? 'Also found, with sources' : 'The facts behind it, with sources' }));
      out.append(el('ul', { class: 'r-facts' + (r.kind === 'closest' ? ' is-closest' : '') }, listed.map((f) => factLine(f, false))));
    }
    const aside = r.setAside || [];
    if (aside.length) {
      out.append(el('p', { class: 'r-k is-warn', text: 'Set aside: the words match, the state does not' }), el('ul', { class: 'r-facts' }, aside.slice(0, fromBrain ? 2 : 3).map((f) => factLine(f, true))));
      const shown = fromBrain ? 2 : 3;
      if (aside.length > shown) out.append(el('p', { class: 'r-more', text: 'And ' + (aside.length - shown) + ' more from ' + listWords([...new Set(aside.slice(shown).map((f) => f.stateLabel).filter(Boolean))]) + '.' }));
    }
    // nothing on file answers it: what researching it costs once, then research it live on the visitor's key
    if (!fromBrain && gap) out.append(gapPanel(gap, false));
    if (RESEARCHABLE.has(r.kind) && (r.state || r.kind === 'fresh_only')) researchOffer(r, text, !!gap);
    else if (!fromBrain && !gap && r.kind !== 'need_state' && r.kind !== 'two_states') out.append(el('p', { class: 'r-detail', text: wouldWords(r) }));
    const notice = r.disclaimer || model.run.notice;
    if (notice) out.append(el('p', { class: 'r-notice', text: notice }));
    if (r.testData !== false && model.isMock) out.append(el('p', { class: 'r-notice' }, el('span', { class: 'testtag', text: 'Test data' }), model.run.provenance.kind === 'rehearsal' ? ' These facts come from a rehearsal run, not the real API.' : ' These facts come from a scripted stand-in run.'));
  }

  function researchOffer(r, text, gapShown) {
    const live = getLive ? getLive() : null;
    const box = el('div', { class: 'r-live' });
    if (live && live.ready) {
      const cost = live.perQuestion ? ' (about ' + live.perQuestion + ' on your key)' : '';
      const b = el('button', { type: 'button', class: 'btn btn-mint' }, 'Research it live' + cost);
      b.addEventListener('click', () => research(r, text, box));
      box.append(b, el('p', { class: 'r-hint', text: 'Once researched, it is filed in the brain. Ask it again in other words and it comes back from the brain.' }));
    } else if (live && live.available) {
      const b = el('button', { type: 'button', class: 'linkbtn', text: 'Research it live: add an Anthropic API key in step 1' });
      b.addEventListener('click', () => { if (onNeedKey) onNeedKey(); });
      box.append(el('p', { class: 'r-hint', text: wouldWords(r, !gapShown) }), b);
    } else {
      box.append(el('p', { class: 'r-hint', text: wouldWords(r, !gapShown) }));
    }
    out.append(box);
  }

  async function research(r, text, box) {
    const live = getLive();
    if (!live || !live.ready || !window.HabitatLive) return;
    clear(box);
    let rehearsal = false;
    try { rehearsal = !!window.HabitatLive.target().rehearsal; } catch (e) { rehearsal = false; }
    const status = el('p', { class: 'r-working', text: rehearsal ? 'Researching it on the local test API…' : 'Researching it live on your key…' });
    box.append(status);
    busy = new AbortController();
    const signal = busy.signal;
    const t0 = performance.now();
    let reply;
    try {
      reply = await window.HabitatLive.ask({
        key: live.key(), run: model.run, text, research: true, signal,
        onEvent: (ev) => { const e = ev || {}; const t = e.text || e.message; if ((e.type === 'phase' || e.type === 'wait' || !e.type) && t) status.textContent = String(t).charAt(0).toUpperCase() + String(t).slice(1); if (e.type === 'wait' && e.seconds) status.textContent = 'The API asked us to wait ' + e.seconds + ' seconds.'; },
      });
    } catch (e) {
      if (signal.aborted) return;
      clear(box);
      box.append(el('p', { class: 'r-detail is-warn r-fail', text: 'The live research stopped: ' + String((e && e.message) || 'something went wrong').replace(/\.$/, '') + '.' }));
      return;
    } finally { if (busy && busy.signal === signal) busy = null; }
    if (signal.aborted) return;
    const res = reply && (reply.reply || reply.result || reply);
    if (res && res.problem && !(res.answer && String(res.answer).trim())) {
      clear(box);
      box.append(el('p', { class: 'r-detail is-warn r-fail', text: 'The live research stopped: ' + String(res.problem.message || 'something went wrong').replace(/\.$/, '') + '.' }));
      return;
    }
    // an answer from anywhere but the real API (a rehearsal against a local test API) is test data,
    // and so is a brain it was filed into
    const testKind = res && res.kind && res.kind !== 'live-api' ? res.kind : res && res.testData ? 'rehearsal' : null;
    // what it filed: the reply's own run, or its facts added to the run the brain holds
    let newRun = reply && reply.run && Array.isArray(reply.run.facts) ? reply.run : null;
    const filed = [].concat((res && res.facts) || (reply && reply.facts) || []).filter((f) => f && f.id);
    if (!newRun && filed.length) newRun = { ...model.run, facts: [...model.run.facts, ...filed.filter((f) => !model.run.facts.some((x) => x.id === f.id))] };
    if (newRun && testKind && newRun.provenance && newRun.provenance.kind === 'live-api') newRun = { ...newRun, provenance: { ...newRun.provenance, kind: testKind } };
    // the brain gets a region for a state it had no facts for
    if (newRun) {
      const ids = new Set(newRun.contexts.map((c) => c.id));
      const more = [];
      for (const f of newRun.facts) if (f.contextId && f.contextId !== 'unlisted' && !ids.has(f.contextId)) { ids.add(f.contextId); more.push({ id: f.contextId, label: f.contextId === r.state && r.stateLabel ? r.stateLabel : (STATES[f.contextId] ? STATES[f.contextId][1] : f.contextId) }); }
      if (more.length) newRun = { ...newRun, contexts: [...newRun.contexts, ...more] };
    }
    const before = new Set(model.run.facts.map((f) => f.id));
    clear(box);
    const answer = (res && (res.answer || res.text)) || '';
    const card = el('div', { class: 'r-new' });
    if (testKind) card.append(el('p', { class: 'r-label' }, el('span', { class: 'testtag', text: 'Test data' }), testKind === 'rehearsal' ? ' Researched on a local test API, not Anthropic' : ' Researched by a scripted stand-in'));
    else card.append(el('p', { class: 'r-label', text: 'Researched live on your key' }));
    if (answer) card.append(el('div', { class: 'r-main rt' }, rich(answer)));
    const sl = sourceLine({ sources: (res && res.sources) || [], sourcesBasis: res && res.sourcesBasis });
    if (sl) card.append(el('p', { class: 'r-detail' }, 'Source: ', el('b', { text: sl.domain }), sl.more ? ' and ' + sl.more + ' more' : '', ' · ' + sl.basis));
    const ms = res && typeof res.ms === 'number' ? res.ms : performance.now() - t0;
    const usd = res && typeof res.costUsd === 'number' ? res.costUsd : null;
    const added = newRun ? newRun.facts.filter((f) => !before.has(f.id)) : [];
    card.append(el('p', { class: 'r-meta' }, el('b', { text: secsWords(ms) }), usd !== null ? ' and ' + money(usd) + (testKind ? ' (test figures).' : ' on your key.') : '.', added.length ? ' Filed ' + added.length + ' ' + plural(added.length, 'fact', 'facts') + ' in the brain.' : ''));
    box.append(card);
    if (newRun && added.length) {
      let next = null;
      try { next = prepare(newRun); next.file = model.file; } catch (e) { console.warn(e); }
      if (next) {
        model = next;
        load(model.run);
        saySub();
        center.setRun(model, model.run.facts.map((f) => f.id).filter((id) => before.has(id) || added.some((f) => f.id === id)));
        center.play({ type: 'web', agent: 'with', stateId: r.state, factIds: [], setAsideIds: [], learnedIds: added.map((f) => f.id), durationMs: 2400, viaWeb: true });
        showWhere(r.state, r.stateLabel);
        // the same question in other words, only if the brain now brings it back
        const rec = R();
        const again = rewordings(text).find((t) => { try { const k = onRuleAsked(rec.ask(t), t).kind; return k === 'on_file' || k === 'on_file_exact'; } catch { return false; } });
        const b = el('button', { type: 'button', class: 'chip chip-again' }, again ? 'Now ask: “' + again + '”' : 'Now ask it again in your own words');
        b.addEventListener('click', () => { if (again) { input.value = again; submit(); } else { input.focus(); input.select(); } });
        box.append(b);
      }
    }
  }

  // No lookup script: the recorded With Habitat step, as it was.
  function showRecorded(n) {
    const q = model.questions.find((x) => x.n === n);
    const it = itemOf(model, 'with', n);
    clear(out);
    out.hidden = false;
    out.append(el('p', { class: 'r-detail', text: q.text }));
    if (it && it.reached) {
      out.append(el('div', { class: 'r-main rt' }, rich(it.half.answer || '')));
      const s = sourceLine(it.half);
      out.append(el('p', { class: 'r-meta', text: (s ? s.domain + ' · ' + s.basis + ' · ' : '') + 'recorded ' + secsWords(it.ms) + ', ' + money(it.costUsd) }));
    }
    if (model.run.notice) out.append(el('p', { class: 'r-notice', text: model.run.notice }));
  }

  return { setRun, ask: (t) => { input.value = t; submit(); }, get model() { return model; } };
}
