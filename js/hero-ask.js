// The opening's "Ask the brain": a few claims questions as chips under the measured strip. A click runs the
// brain's own lookup in the browser (lib/recall.js, window.HabitatRecall) on the recorded day-two brain with all
// its facts: no key, no model call, no API call. The opening's brain plays it (an agent flies in, the state's
// region lights), and a small card beside the brain gives the figure, its source, the measured lookup time and
// $0. A question that only other states' rules match shows them set aside in amber, and says it would go to the
// web. Every card is built from that lookup's own result; nothing on it is typed in. Test data never reaches
// the opening, and without the lookup script the chips do not show.
import { el, clear } from './dom.js';
import { abbrOf } from './states.js';
import { plural, listWords } from './format.js';
import { rich } from './qtable.js';
import { onRuleAsked } from './ask-bank.js';

// The questions the chips ask, in the words a claims desk uses. The answers come from the lookup.
export const HERO_ASKS = [
  { text: 'How many days does a Texas insurer have to acknowledge a claim?', short: 'Days to acknowledge', topic: 'to acknowledge a claim' },
  { text: 'How many days does a Florida insurer have to pay or deny a property insurance claim?', short: 'Days to pay or deny', topic: 'to pay or deny a property claim' },
  { text: 'How many calendar days does a California insurer have to accept or deny a claim?', short: 'Days to accept or deny', topic: 'to accept or deny a claim' },
  { text: 'What are the minimum auto liability limits in Pennsylvania?', short: 'Auto liability limits', topic: 'minimum auto liability limits' },
];

const NOTICE = 'Not legal advice. Not reviewed by a lawyer.';

// The main figure a rule's text states: "15 days" (also from "the 15th day"), "40 calendar days", "24 hours",
// "30/60/25" (dollar limits in thousands). null when the text states none of these.
export function figureOf(text) {
  const t = String(text || '');
  let m = t.match(/\b(\d{1,3})(?:st|nd|rd|th)?[\s-]+((?:calendar|business|working)[\s-]+)?days?\b/i);
  if (m) return m[1] + ' ' + (m[2] ? m[2].trim().toLowerCase() + ' ' : '') + (m[1] === '1' ? 'day' : 'days');
  m = t.match(/\b(\d{1,3})\s+(?:classroom\s+)?hours?\b/i);
  if (m) return m[1] + (m[1] === '1' ? ' hour' : ' hours');
  const money = [...t.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)/g)].map((x) => Number(x[1].replace(/,/g, '')));
  if (money.length >= 2 && money.every((v) => v >= 1000 && v % 1000 === 0)) return money.slice(0, 3).map((v) => v / 1000).join('/');
  return null;
}

// "tcss.legis.texas.gov" from a fact's source
function domainOf(src) {
  if (!src) return '';
  if (src.domain) return String(src.domain).replace(/^www\./, '');
  try { return new URL(src.url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
}

// "0.32 ms", "1.2 ms"
export function msWords(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  return (ms < 1 ? ms.toFixed(2) : ms < 10 ? ms.toFixed(1) : String(Math.round(ms))) + ' ms';
}

// What the card shows, from one lookup result (HabitatRecall.ask) and the chip that asked it. Pure.
export function cardOf(r, ask) {
  if (!r || r.failed) return null;
  const base = { state: r.state || null, stateLabel: r.stateLabel || null, kind: r.kind, ms: r.ms, topic: (ask && ask.topic) || '', text: (ask && ask.text) || r.question || '' };
  if (r.kind === 'on_file' || r.kind === 'on_file_exact') {
    const facts = (r.facts || []).filter(Boolean);
    // an answer asked before is the answer recorded then; otherwise the fact the lookup found
    const said = r.kind === 'on_file_exact' && r.answer ? r.answer : (facts[0] && facts[0].claim) || '';
    const src = facts.map((f) => f.source).find((s) => s && (s.domain || s.url)) || null;
    return {
      ...base, tone: 'brain', tag: r.kind === 'on_file_exact' ? 'From the brain · asked before' : 'From the brain',
      figure: figureOf(said), said, factIds: facts.map((f) => f.id),
      source: src ? { domain: domainOf(src), url: /^https?:\/\//.test(String(src.url || '')) ? src.url : null } : null,
    };
  }
  if (r.kind === 'wrong_state') {
    const aside = (r.setAside || []).filter(Boolean);
    const seen = new Set();
    const states = [];
    for (const f of aside) if (f.state && !seen.has(f.state)) { seen.add(f.state); states.push({ id: f.state, label: f.stateLabel || f.state, code: abbrOf(f.state) }); }
    // the header names the topic, so it never reads as "nothing on file for this state" when the state has other facts
    return { ...base, tone: 'aside', tag: 'Nothing on file' + (base.topic ? ': ' + base.topic : ''), count: aside.length, states, factIds: aside.map((f) => f.id) };
  }
  return { ...base, tone: 'none', tag: r.kind === 'need_state' ? 'Which state?' : 'Not on file', count: 0, states: [], factIds: [] };
}

// The opening's brain follows the viewer's pointer anywhere over the opening, not only over its own box: it
// leans toward it and a soft light follows it across the points (brain3d.js attend()). Mouse and pen only.
export function followPointer({ hero, center, reduced }) {
  if (!hero || reduced) return;
  let raf = 0;
  let last = null;
  const send = () => {
    raf = 0;
    const b = center && center.brain;
    if (!b || typeof b.attend !== 'function' || center.where !== 'hero') return;
    const host = hero.querySelector('.brain-host');
    if (!host || !last) { b.attend(null); return; }
    const r = host.getBoundingClientRect();
    b.attend(last.x - r.left, last.y - r.top);
  };
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    last = { x: e.clientX, y: e.clientY };
    if (!raf) raf = requestAnimationFrame(send);
  }, { passive: true });
  hero.addEventListener('pointerleave', () => {
    last = null;
    const b = center && center.brain;
    if (b && typeof b.attend === 'function') b.attend(null);
  });
}

export function createHeroAsk({ box, chips, card, center, onTry, reduced }) {
  let run = null;          // the run the opening's brain shows (the recorded day two)
  let getAskRun = null;    // the run "Ask the brain yourself" holds, so the shared lookup can be put back
  let current = null;      // { btn, c, pointed }
  let playTimer = 0;
  let showTimer = 0;
  const R = () => window.HabitatRecall || null;

  // One lookup on the opening's brain. The lookup script holds one brain at a time; when the demo's own
  // ask holds another (a live run, or facts researched there), it is put back right after.
  function lookup(text) {
    const rec = R();
    if (!rec || !run) return null;
    const other = getAskRun ? getAskRun() : null;
    let r = null;
    try {
      if (other !== run) rec.load(run);
      r = onRuleAsked(rec.ask(text), text);
    } catch (e) { console.warn('The opening could not ask the brain:', e); r = null; } finally {
      if (other && other !== run) { try { rec.load(other); } catch (e) { /* the demo's ask reloads on its next question */ } }
    }
    return r;
  }

  function brain() { const b = center && center.brain; return b && center.where === 'hero' ? b : null; }

  function letGo() {
    clearTimeout(playTimer);
    clearTimeout(showTimer);
    if (!current) return;
    const was = current;
    current = null;
    was.btn.removeAttribute('aria-pressed');
    was.btn.classList.remove('is-on', 'is-aside');
    const b = brain();
    if (b && was.pointed && !center.openStateId) { try { b.pointState(null); } catch (e) { /* optional */ } }
    if (center && typeof center.focusState === 'function') center.focusState(null);
    card.classList.remove('is-in');
    card.hidden = true;
    clear(card);
    if (center && center.keepClear) center.keepClear();
  }

  function drawCard(c) {
    clear(card);
    card.dataset.tone = c.tone;
    const head = el('p', { class: 'hq-tag' }, el('i', { 'aria-hidden': 'true' }),
      el('b', { text: c.stateLabel || 'No state named' }), el('span', { text: c.tag }));
    card.append(head);
    if (c.tone === 'brain') {
      card.append(el('p', { class: 'hq-fig', text: c.figure || '' }));
      card.append(c.figure ? el('p', { class: 'hq-topic', text: c.topic }) : el('div', { class: 'hq-topic rt' }, rich(c.said)));
      if (c.source && c.source.domain) {
        card.append(el('p', { class: 'hq-src' }, 'Source ',
          c.source.url ? el('a', { href: c.source.url, target: '_blank', rel: 'noopener noreferrer', text: c.source.domain }) : el('span', { text: c.source.domain })));
      }
      card.append(metaRow(c));
      card.append(el('p', { class: 'hq-note', text: NOTICE }));
    } else if (c.tone === 'aside') {
      card.append(el('p', { class: 'hq-fig', text: 'Set aside' }));
      card.append(el('p', { class: 'hq-states' },
        el('span', { class: 'hq-codes', 'aria-hidden': 'true' }, c.states.map((s) => el('i', { text: s.code || s.label }))),
        el('span', {}, c.count + ' ' + plural(c.count, 'fact', 'facts') + ' from ' + plural(c.states.length, 'this state', 'these states'),
          el('span', { class: 'sr-only', text: ' (' + listWords(c.states.map((s) => s.label)) + ')' }), ' matched the words. Wrong state, so none is used.')));
      card.append(metaRow(c));
      const go = el('p', { class: 'hq-go' }, el('span', { text: 'It goes to the web once, then it is filed.' }));
      if (onTry) go.append(el('button', { type: 'button', class: 'hq-try', on: { click: () => { const t = c.text; letGo(); onTry(t); } } }, 'Try it in the demo ', el('i', { 'aria-hidden': 'true', text: '→' })));
      card.append(go);
    } else {
      card.append(el('p', { class: 'hq-topic', text: 'Nothing on file answers this. A full run researches it once on the web and files it.' }));
      card.append(metaRow(c));
    }
    // the card stays until the visitor closes it, taps another chip, clicks elsewhere or presses Escape: it
    // never leaves on a timer while someone is reading its source (on a phone there is no hover to pause one)
    card.append(el('button', { type: 'button', class: 'hq-x', 'aria-label': 'Close', on: { click: () => letGo() } }, '×'));
    card.hidden = false;
    card.classList.remove('is-in');
    void card.offsetWidth;
    card.classList.add('is-in');
    if (center && center.keepClear) center.keepClear();
    // on a phone the card opens below the fold: bring it into view, so the tap shows its answer (at once: the
    // brain's own moment cancels a smooth scroll that starts with it)
    if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const r = card.getBoundingClientRect();
        const below = r.bottom - (window.innerHeight - 12);
        if (below > 0 && !card.hidden) window.scrollTo({ top: window.scrollY + Math.min(below, Math.max(0, r.top - 64)), behavior: 'instant' });
      }));
    }
  }

  function metaRow(c) {
    const ms = msWords(c.ms);
    return el('p', { class: 'hq-meta' },
      ms ? el('span', {}, el('b', { text: ms }), ' lookup in your browser') : null,
      el('span', {}, el('b', { text: '$0' })),
      el('span', { class: 'hq-dim', text: 'no model call' }));
  }

  function play(ask, btn) {
    const was = current && current.btn === btn;
    letGo();
    if (was) return;   // a second click on the same chip closes it
    const r = lookup(ask.text);
    const c = cardOf(r, ask);
    if (!c) return;
    current = { btn, c, pointed: false };
    btn.setAttribute('aria-pressed', 'true');
    btn.classList.add('is-on');
    if (c.tone === 'aside') btn.classList.add('is-aside');
    const b = brain();
    const has = b && typeof b.states === 'function' && c.state && b.states().some((s) => s.id === c.state);
    // the asked state turns toward the viewer and lights; then the agent goes in
    if (b && has) {
      try { b.pointState(c.state, { turn: true }); current.pointed = true; } catch (e) { /* optional */ }
      // the asked state stands out, the others step back while the card is up
      if (typeof center.focusState === 'function') center.focusState(c.state);
    }
    const ev = c.tone === 'brain'
      ? { type: c.factIds.length >= 2 ? 'assembled' : 'memory', agent: 'with', stateId: c.state, factIds: c.factIds.slice(0, 4), setAsideIds: [], learnedIds: [] }
      : c.tone === 'aside' ? { type: 'wrong_state', agent: 'with', stateId: c.state, factIds: [], setAsideIds: c.factIds, learnedIds: [] } : null;
    if (b && ev) playTimer = setTimeout(() => { if (current && current.c === c) center.play(ev); }, reduced ? 0 : 320);
    // the card comes in as the agent reaches the brain (the moment the brain shows it)
    showTimer = setTimeout(() => { if (current && current.c === c) drawCard(c); }, !b || reduced ? 0 : c.tone === 'aside' ? 1250 : 900);
  }

  function chipFor(ask) {
    const rec = R();
    let id = null;
    try { id = rec.contextIdOf(ask.text); } catch (e) { id = null; }
    const code = id ? abbrOf(id) : '';
    const b = el('button', { type: 'button', class: 'ha-chip', title: ask.text, 'aria-label': ask.text },
      code ? el('span', { class: 'ha-code', 'aria-hidden': 'true', text: code }) : null,
      el('span', { text: ask.short }));
    b.addEventListener('click', () => play(ask, b));
    return b;
  }

  // the next action closes the card: a click anywhere else, or Escape
  document.addEventListener('pointerdown', (e) => {
    if (!current || card.contains(e.target) || chips.contains(e.target)) return;
    letGo();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) letGo(); });

  return {
    // model: the run the opening shows; askRun: () => the run the demo's own ask holds
    setRun(model, askRun) {
      letGo();
      getAskRun = askRun || null;
      run = model && model.run ? model.run : null;
      clear(chips);
      const ok = !!(run && R() && model && !model.isMock);
      box.hidden = !ok;
      if (!ok) return;
      for (const a of HERO_ASKS) chips.append(chipFor(a));
    },
    close: letGo,
    get open() { return current ? current.c : null; },
  };
}
