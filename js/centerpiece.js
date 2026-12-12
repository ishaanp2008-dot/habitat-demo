// The one centerpiece instance (window.HabitatBrain from brain3d.js). It moves
// between the opening (your company brain, large, with the core brain under it
// and your agents at work), how it works (each part pointed at and shown in
// turn), the run, and ask the brain, so the brain the viewer watched fill up is
// the one he asks. Around it, in the page: a one-line legend and a quiet hint,
// and the list of a state's facts with their sources when a state is clicked,
// tapped or picked with the keyboard. If brain3d.js is missing or create()
// throws, the same states and facts show as a plain list, so the page is never
// blank and nothing is only in the picture.
import { el, clear, icon } from './dom.js';
import { hueClass, abbrOf, nameOf, factsOn, filedWhen, sourceOf, countsByState, GRID, idOfCode } from './states.js';
import { plural } from './format.js';

// The mode for each place, and the one to prefer when the brain knows it.
const MODE = { hero: 'hero', how: 'hero', run: 'race', ask: 'ask', next: 'rest' };
// the opening frames your company brain large, with the core brain under it and your agents at work (1.3.0);
// an older brain3d.js without that view shows the whole ecosystem
const PREFER = { hero: ['opening', 'ecosystem'], next: ['ecosystem'] };
// how it works can name a step the brain has no part for: the part it lights instead
const PART = { 'agents': 'agents', 'company': 'company', 'aside': 'company', 'web': 'web', 'core': 'core', 'meter': 'agents' };
const NOTICE = 'Not legal advice. Not reviewed by a lawyer.';

// A fact's short topic, for the brain's labels and hover cards ("Texas · acknowledge receipt of a claim").
// A special case is named as one (an exception is never labeled as the rule); otherwise the rule the fact's
// "must" clause states; otherwise the rule it is about; otherwise "Fact". Never the claim's opening words,
// which start with a state or a statute and read wrong once lowercased after the state's name.
const CASE_TOPIC = [
  [/\barson\b/i, 'Arson exception'],
  [/\bcatastroph\w*|\bnatural disaster/i, 'Catastrophe extension'],
  [/\bmore time\b/i, 'More time to decide'],
  [/\bresults? in (?:a )?death\b/i, 'Limits when someone dies'],
  [/\bto an agent\b/i, 'Notice given to an agent'],
  [/\bclassroom\b/i, 'Education hours cap'],
];
const RULE_TOPIC = [
  [/\$\s?\d|\b\d{2,3}\/\d{2,3}\b/, 'Auto liability limits'],
  [/\b(?:un|under)insured\b/i, 'Uninsured motorist coverage'],
  [/continuing education/i, 'Adjuster education'],
  [/\baccept(?:s|ed)?\s+or\s+reject/i, 'Accept or reject a claim'],
  [/\baccept(?:s|ed)?\s+or\s+den/i, 'Accept or deny a claim'],
  [/\bpay or deny\b/i, 'Pay or deny a claim'],
  [/\b(?:must|to)\s+pay\b/i, 'Pay a claim'],
  [/acknowledg/i, 'Acknowledge a claim'],
];
// "acknowledge receipt of a claim" from "In Texas, an insurer must acknowledge receipt of a claim within 15 days ..."
export function topicOf(claim) {
  const c = String(claim || '');
  const own = c.replace(/\b(?:not|non|other than)[\s-]+(?:an?\s+)?(?:eligible\s+)?surplus lines\b/gi, ' ');
  if (/\bsurplus lines\b/i.test(own)) return 'Surplus lines acknowledgment';
  for (const [re, label] of CASE_TOPIC) if (re.test(own)) return label;
  let t = (c.match(/\bmust\s+(?:not\s+)?(.*?)(?:\s+within\b|\s+\(|[,.;]|$)/i) || [])[1];
  // a "must" clause that is not a verb phrase ("must provide are $50,000") is no topic
  if (t && (/^[A-Z]/.test(t) || /\b(?:are|is)\s+\$/.test(t))) t = null;
  if (!t) { const hit = RULE_TOPIC.find(([re]) => re.test(c)); return hit ? hit[1] : 'Fact'; }
  t = t.trim();
  if (t.length > 32) t = t.slice(0, 31).replace(/\s+\S*$/, '') + '…';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Fact';
}

const isCarried = (run) => /^carried over/.test(String((run && run.provenance && run.provenance.memoryAtStart) || ''));
const isTest = (run) => !!(run && run.provenance && run.provenance.kind !== 'live-api');

// How it works shows each part with a moment from the run itself: a real answer from the brain, the first
// rule set aside for the wrong state, a real research trip that filed facts. Only facts on show are used.
export function demoEvent(run, part, visibleIds) {
  if (!run || !Array.isArray(run.steps)) return null;
  const vis = new Set(visibleIds || []);
  const ok = (ids) => Array.isArray(ids) && ids.length > 0 && ids.every((id) => vis.has(id));
  const qs = new Map((run.questions || []).map((q) => [q.n, q]));
  const steps = run.steps.slice().sort((a, b) => a.n - b.n);
  const base = (s) => ({ agent: 'with', stateId: (qs.get(s.n) || {}).contextId || null, factIds: [], setAsideIds: [], learnedIds: [] });
  if (part === 'company') {
    // the fact the run leaned on most, answered from the brain
    let best = null;
    for (const s of steps) {
      const w = s.with || {};
      if (w.outcome !== 'on_file' || !ok(w.used)) continue;
      const uses = (run.facts.find((f) => f.id === w.used[0]) || {}).usedAtSteps;
      const score = (Array.isArray(uses) ? uses.length : 0) * 10 - w.used.length;
      if (!best || score > best.score) best = { s, score };
    }
    if (!best) return null;
    const used = best.s.with.used.slice(0, 3);
    return { ...base(best.s), type: used.length >= 2 ? 'assembled' : 'memory', factIds: used, durationMs: 2600 };
  }
  if (part === 'aside') {
    for (const s of steps) {
      const w = s.with || {};
      const ids = (w.refused || []).map((r) => r.factId);
      if (w.outcome === 'not_reused' && ok(ids)) return { ...base(s), type: 'wrong_state', setAsideIds: ids.slice(0, 3), durationMs: 2600 };
    }
    return null;
  }
  if (part === 'web') {
    for (const s of steps) {
      const w = s.with || {};
      if ((w.outcome === 'went_out' || w.outcome === 'not_reused') && ok(w.filed)) {
        return { ...base(s), type: 'web', learnedIds: w.filed.slice(0, 3), viaWeb: (w.searches || 0) > 0, durationMs: 2800 };
      }
    }
    return null;
  }
  return null;
}

function waitForBrain(ms) {
  if (window.HabitatBrain) return Promise.resolve(window.HabitatBrain);
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (window.HabitatBrain) return resolve(window.HabitatBrain);
      if (performance.now() - t0 > ms) return resolve(null);
      setTimeout(tick, 60);
    };
    if (document.readyState === 'complete') tick();
    else window.addEventListener('load', tick, { once: true });
  });
}

// ?brain=2d draws the canvas version of the brain, ?brain=list the plain list (for checks and stills)
function brainParam() {
  try { return new URLSearchParams(location.search).get('brain'); } catch (e) { return null; }
}

// One state's facts with their sources, as a small panel. Shared by the brain and the map of the states.
// tint: the state's color as the brain draws it, when known.
export function factsPanel({ run, stateId, visibleIds, focusId, tint, onClose, labelId }) {
  const label = ((run.contexts || []).find((c) => c.id === stateId) || {}).label || nameOf(stateId, run.contexts) || stateId;
  const list = factsOn(run, stateId, visibleIds);
  const n = list.length;
  const carried = isCarried(run);
  const sq = el('i', { class: 'bp-sq ' + hueClass(stateId, run.contexts), 'aria-hidden': 'true' });
  if (tint) sq.style.background = tint;
  const head = el('div', { class: 'bp-head' },
    el('p', { class: 'bp-h', id: labelId, tabindex: '-1' }, sq, el('span', { text: label }), el('b', { text: n + ' ' + plural(n, 'fact', 'facts') + ' on file' })),
    isTest(run) ? el('span', { class: 'testtag', text: 'Test data' }) : null,
    el('button', { type: 'button', class: 'bp-x', 'aria-label': 'Close the list of ' + label + ' facts', on: { click: () => onClose && onClose() } }, icon('close')));
  const body = n
    ? el('ol', { class: 'bp-list' }, list.map((f) => {
      const s = sourceOf(f);
      return el('li', { class: f.id === focusId ? 'is-focus' : '', data: { fact: f.id } },
        el('p', { class: 'bp-claim', text: f.claim }),
        el('p', { class: 'bp-src' },
          s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.text }) : el('span', { text: s.text }),
          filedWhen(f, carried) ? el('span', { class: 'bp-when', text: filedWhen(f, carried) }) : null));
    }))
    : el('p', { class: 'bp-empty', text: 'Nothing on file for ' + label + ' yet.' });
  const panel = el('section', { class: 'bpanel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': labelId },
    head, body, el('p', { class: 'bp-note', text: NOTICE }));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (onClose) onClose(true); } });
  return panel;
}

// The brain's states drawn flat, as the country (why insurance first): a state with facts on file is lit in its
// color with its count and opens the same list of facts the brain does; a Texas rule heads for a Florida claim
// and is set aside on the way. Every width opens the facts: on a phone a lit tile's tap area reaches 44 px (app.css),
// and only the hover note is left out where there is no hover.
export function createStateMap({ box, figure, hint, model, visibleIds, reducedMotion }) {
  if (!box || !model) return null;
  const run = model.run;
  const counts = countsByState(run, visibleIds);
  // no hover (a touch screen): the count shows in the tile and in the list a tap opens, so no hover note
  const touchQ = window.matchMedia ? window.matchMedia('(hover: none), (pointer: coarse)') : null;
  const tip = el('p', { class: 'map-tip', 'aria-hidden': 'true', hidden: true });
  let tiles = {};
  let tints = {};
  let open = null;
  let seq = 0;
  figure.append(tip);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const path = document.createElementNS(NS, 'path');
  const x1 = document.createElementNS(NS, 'path');
  svg.setAttribute('class', 'tile-arrow');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('class', 'ta-line');
  x1.setAttribute('class', 'ta-x');
  svg.append(path, x1);
  function render() {
    const touch = !!(touchQ && touchQ.matches);
    closeList(false);
    hideTip();
    clear(box);
    tiles = {};
    for (const [code, r, c] of GRID) {
      const id = idOfCode(code);
      const n = (id && counts[id]) || 0;
      const label = id ? nameOf(id, run.contexts) || code : code;
      const cls = 'tile' + (n ? ' is-run ' + hueClass(id, run.contexts) : '') + (code === 'TX' ? ' is-tx' : code === 'FL' ? ' is-fl' : '');
      const t = n
        ? el('button', { type: 'button', class: cls, 'aria-label': label + ', ' + n + ' ' + plural(n, 'fact', 'facts') + ' on file' }, el('span', { class: 't-code', text: code }), el('span', { class: 't-n', text: String(n) }))
        : el('span', { class: cls, 'aria-hidden': 'true' }, el('span', { class: 't-code', text: code }), n ? el('span', { class: 't-n', text: String(n) }) : null);
      t.style.gridRow = String(r + 1);
      t.style.gridColumn = String(c + 1);
      if (tints[code]) t.style.setProperty('--st', tints[code]);
      if (n) {
        const say = () => showTip(t, label + ' · ' + n + ' ' + plural(n, 'fact', 'facts') + ' on file');
        if (!touch) {
          t.addEventListener('pointerenter', say);
          t.addEventListener('pointerleave', hideTip);
        }
        t.addEventListener('focus', () => { if (!touch) say(); });
        t.addEventListener('blur', hideTip);
        t.addEventListener('click', (e) => openList(id, e.detail === 0));
      }
      box.append(t);
      tiles[code] = t;
    }
    box.append(svg);
    if (hint) hint.textContent = touch ? 'Tap a lit state for its facts' : 'Hover or click a lit state for its facts';
    draw();
  }
  if (touchQ && touchQ.addEventListener) touchQ.addEventListener('change', render);
  function showTip(t, text) {
    const b = figure.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    tip.textContent = text;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.transform = 'translate(' + Math.round(Math.min(Math.max(0, r.left - b.left + r.width / 2 - w / 2), b.width - w)) + 'px,' + Math.round(r.top - b.top - tip.offsetHeight - 8) + 'px)';
  }
  function hideTip() { tip.hidden = true; }
  function openList(id, viaKey) {
    closeList(false);
    hideTip();
    const node = factsPanel({ run, stateId: id, visibleIds, labelId: 'map-p-' + (++seq), onClose: () => closeList(true) });
    node.classList.add('map-panel');
    open = { node, id };
    figure.append(node);
    // one column (a phone): the list opens under the map, so it is brought into view
    if (getComputedStyle(node).position !== 'absolute') node.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
    if (viaKey) node.querySelector('.bp-h').focus({ preventScroll: true });
  }
  function closeList(back) {
    if (!open) return;
    const id = open.id;
    open.node.remove();
    open = null;
    if (back) { const code = abbrOf(id); if (tiles[code]) tiles[code].focus({ preventScroll: true }); }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    e.preventDefault();
    closeList(true);
  });
  // a Texas rule heads for the Florida claim and is set aside on the way, in a lane under the bottom row
  // (Texas and Florida are both on it), so the arc and its X cross no other state's tile
  function draw() {
    const b = box.getBoundingClientRect();
    if (!b.width || !tiles.TX || !tiles.FL) return;
    const a = tiles.TX.getBoundingClientRect();
    const f = tiles.FL.getBoundingClientRect();
    svg.setAttribute('viewBox', '0 0 ' + b.width + ' ' + b.height);
    const ax = a.left - b.left + a.width / 2;
    const ay = a.bottom - b.top - a.height * 0.12;
    const fx = f.left - b.left + f.width / 2;
    const fy = f.bottom - b.top - f.height * 0.12;
    const mx = (ax + fx) / 2;
    const my = Math.max(ay, fy) + a.height * 0.6;
    path.setAttribute('d', 'M' + ax.toFixed(1) + ',' + ay.toFixed(1) + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + fx.toFixed(1) + ',' + fy.toFixed(1));
    const cx = 0.25 * ax + 0.5 * mx + 0.25 * fx;
    const cy = 0.25 * ay + 0.5 * my + 0.25 * fy;
    const s = Math.max(6, a.width * 0.2);
    x1.setAttribute('d', 'M' + (cx - s) + ',' + (cy - s) + 'L' + (cx + s) + ',' + (cy + s) + 'M' + (cx + s) + ',' + (cy - s) + 'L' + (cx - s) + ',' + (cy + s));
  }
  render();
  if (window.ResizeObserver) new ResizeObserver(draw).observe(box);
  if (!reducedMotion) box.classList.add('is-anim');
  return {
    // the colors the brain gives its regions, so a state is the same color on the map and in the brain
    tint(list) {
      for (const s of list || []) {
        const code = abbrOf(s.id);
        if (!s.tint || !counts[s.id]) continue;
        tints[code] = s.tint;
        if (tiles[code]) tiles[code].style.setProperty('--st', s.tint);
      }
    },
    open: openList,
    close: () => closeList(false),
    get openId() { return open ? open.id : null; },
  };
}

export function createCenterpiece({ slots, reducedMotion, start = 'hero' }) {
  // the piece that moves: the brain, the line under it, its panel, and a voice for the keyboard
  const wrap = el('div', { class: 'brain-wrap' });
  const host = el('div', { class: 'brain-host' });
  const keyRow = el('div', { class: 'bh-key' });
  const voice = el('p', { class: 'sr-only', 'aria-live': 'polite' });
  wrap.append(host, keyRow, voice);
  let brain = null;
  let failed = false;
  let where = start;
  let model = null;
  let visible = [];
  let part = null;
  let stateSig = '';
  let factSig = '';
  let panel = null;      // { node, id }
  let demoTimer = 0;
  let keyFocus = false;
  let panelSeq = 0;
  const listeners = { pick: [], hover: [], point: [] };
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  slots[where].append(wrap);
  wrap.dataset.place = where;
  drawKey();

  const want = brainParam();
  const ready = (want === 'list' ? Promise.resolve(null) : waitForBrain(5000)).then((HB) => {
    if (!HB) { failed = true; drawFallback(); return null; }
    try {
      brain = HB.create(host, { states: [], quality: 'auto', reducedMotion, mode: MODE[where] || 'hero', cards: true, _force2d: want === '2d' });
      for (const k of Object.keys(listeners)) brain.on(k, (x) => { onBrain(k, x); listeners[k].forEach((fn) => fn(x)); });
      setModeFor(where);
      if (model) applyRun(true);
      requestAnimationFrame(keepClear);
    } catch (e) {
      console.warn('The centerpiece could not start:', e);
      failed = true; brain = null; drawFallback();
    }
    return brain;
  });

  // ---- the line under the brain: what the two brains are, and what the viewer can do -------------
  function hintText() {
    if (failed) return '';
    if (keyFocus) return '↑ ↓ go through the states · Enter lists the facts';
    return coarse ? 'Drag to turn · tap a state' : 'Drag to turn · hover a state';
  }
  function drawKey() {
    clear(keyRow);
    if (where === 'hero') {
      keyRow.append(el('p', { class: 'bh-legend' },
        el('span', { class: 'lg lg-you' }, el('i', { 'aria-hidden': 'true' }), el('b', { text: 'Company brain' }), ' what your agents worked out'),
        el('span', { class: 'lg lg-core' }, el('i', { 'aria-hidden': 'true' }), el('b', { text: 'Core brain' }), ' the field’s shared, vetted knowledge')));
    }
    const h = hintText();
    if (h) keyRow.append(el('p', { class: 'bh-hint', text: h }));
    requestAnimationFrame(keepClear);
  }
  // the brain places none of its labels under the line (it measures the words, not the whole row), nor under
  // the page's own words over it (anything marked data-keep-clear beside the slot, like ask's state pill)
  function keepClear() {
    if (!brain || typeof brain.keepClear !== 'function') return;
    const b = host.getBoundingClientRect();
    const around = wrap.parentElement && wrap.parentElement.parentElement;
    const own = [...keyRow.querySelectorAll('.lg, .bh-hint')];
    const page = around ? [...around.querySelectorAll('[data-keep-clear]')].filter((n) => !n.hidden) : [];
    const rects = own.concat(page).map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height)
      .map((r) => ({ x: r.left - b.left - 6, y: r.top - b.top - 4, w: r.width + 12, h: r.height + 8 }));
    try { brain.keepClear(rects); } catch (e) { /* optional */ }
  }
  if (window.ResizeObserver) new ResizeObserver(() => keepClear()).observe(host);
  host.addEventListener('focus', () => { keyFocus = host.matches(':focus-visible'); if (keyFocus) drawKey(); });
  host.addEventListener('blur', () => { if (keyFocus) { keyFocus = false; drawKey(); } });

  // ---- the panel: one state's facts and their sources ---------------------------------------------
  function tintOf(id) {
    if (!brain || typeof brain.states !== 'function') return null;
    const s = brain.states().find((x) => x.id === id);
    return s && s.tint ? s.tint : null;
  }
  function openPanel(stateId, { focusId = null, viaKey = false, refresh = false } = {}) {
    if (!model || !stateId) return;
    const node = factsPanel({
      run: model.run, stateId, visibleIds: visible, focusId, tint: tintOf(stateId),
      labelId: 'bp-h-' + (++panelSeq), onClose: (byKey) => closePanel(true, byKey),
    });
    // the same state again (what is on file changed): swap the list in place, keep the brain as it is
    if (refresh && panel && panel.id === stateId) { panel.node.replaceWith(node); panel.node = node; return; }
    closePanel(false);
    panel = { node, id: stateId };
    wrap.append(node);
    wrap.classList.add('has-panel');
    if (brain && typeof brain.pointState === 'function') { try { brain.pointState(stateId, { turn: where !== 'run' }); } catch (e) { /* optional */ } }
    if (viaKey) node.querySelector('.bp-h').focus({ preventScroll: true });
    const f = focusId ? [...node.querySelectorAll('li[data-fact]')].find((li) => li.dataset.fact === focusId) : null;
    if (f) f.scrollIntoView({ block: 'nearest' });
  }
  function closePanel(returnFocus, byKey) {
    if (!panel) return;
    panel.node.remove();
    panel = null;
    wrap.classList.remove('has-panel');
    if (brain && typeof brain.pointState === 'function') { try { brain.pointState(null); } catch (e) { /* optional */ } }
    if (returnFocus && (byKey || wrap.contains(document.activeElement) || document.activeElement === document.body)) {
      if (failed) { const b = wrap.querySelector('.bf-state'); if (b) b.focus({ preventScroll: true }); } else host.focus({ preventScroll: true });
    }
  }

  // Escape closes an open list wherever the focus is (a list opened with the mouse does not hold the focus)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !panel || e.defaultPrevented) return;
    e.preventDefault();
    closePanel(true, true);
  });

  function onBrain(kind, x) {
    if (kind === 'pick' && x && model) {
      if (x.kind === 'state') openPanel(x.id, { viaKey: x.via === 'key' });
      else if (x.kind === 'fact') { const f = model.run.facts.find((y) => y.id === x.id); if (f) openPanel(f.contextId, { focusId: x.id }); }
    } else if (kind === 'point') {
      voice.textContent = x ? x.label + ', ' + x.facts + ' ' + plural(x.facts, 'fact', 'facts') + ' on file. Enter lists them.' : '';
    }
  }

  // ---- the setup ------------------------------------------------------------------------------------
  // The preferred mode when the brain has it ("opening" for the opening), else the plain one.
  function setModeFor(name) {
    if (!brain) return;
    try {
      for (const m of PREFER[name] || []) {
        brain.setMode(m);
        const now = brain._debug && brain._debug.mode;
        if (now === m) return;
      }
      brain.setMode(MODE[name] || 'rest');
    } catch (e) { console.warn(e); }
  }

  function applyRun(force) {
    if (!brain || !model) return;
    try {
      const states = model.run.contexts.map((c) => ({ id: c.id, label: c.label }));
      const sSig = states.map((s) => s.id).join(',');
      if (force || sSig !== stateSig) { stateSig = sSig; brain.setStates(states); factSig = ''; }
      const fSig = model.run.facts.map((f) => f.id).join(',');
      if (force || fSig !== factSig) {
        factSig = fSig;
        brain.setFacts(model.run.facts.map((f) => ({
          id: f.id, stateId: f.contextId, topic: topicOf(f.claim), claim: f.claim,
          source: { title: f.source && f.source.title, url: f.source && f.source.url, domain: f.source && f.source.domain, kind: f.source && f.source.kind },
          learnedAtStep: f.filedAtStep,
        })));
      }
      brain.setVisibleFacts(visible);
    } catch (e) { console.warn(e); }
  }

  // Without the 3D model: what is on file, state by state; each state lists its facts like the brain does.
  function drawFallback() {
    clear(host);
    host.removeAttribute('tabindex');
    const box = el('div', { class: 'brain-fallback' });
    box.append(el('p', { text: 'The 3D brain did not load in this browser. What is on file, by state:' }));
    const row = el('div', { class: 'bf-states' });
    if (model) {
      const on = new Set(visible);
      const counts = countsByState(model.run, visible);
      for (const c of model.run.contexts) {
        const facts = model.run.facts.filter((f) => f.contextId === c.id);
        const marks = el('i', { 'aria-hidden': 'true' }, facts.map((f) => el('b', { class: on.has(f.id) ? '' : 'off' })));
        const n = counts[c.id] || 0;
        row.append(el('button', {
          type: 'button', class: 'bf-state ' + hueClass(c.id, model.run.contexts), 'aria-label': c.label + ', ' + n + ' ' + plural(n, 'fact', 'facts') + ' on file',
          on: { click: (e) => openPanel(c.id, { viaKey: e.detail === 0 }) },
        }, marks, el('span', { class: 'bf-code', text: abbrOf(c.id) }), el('span', { text: c.label + ' · ' + n })));
      }
    }
    box.append(row);
    host.append(box);
    drawKey();
  }

  // ---- how it works: each step shown with a moment from the run --------------------------------------
  function demo(p) {
    clearTimeout(demoTimer);
    if (!brain || where !== 'how' || !model || !p) return;
    const ev = demoEvent(model.run, p, visible);
    if (!ev) return;
    try { brain.play(ev); } catch (e) { return; }
    if (!reducedMotion) demoTimer = setTimeout(() => { if (part === p) demo(p); }, 5600);
  }

  const api = {
    ready,
    // the brain once its model is built and its regions colored (null without the 3D brain)
    booted: ready.then((b) => (b && b._debug && b._debug.ready ? b._debug.ready.then(() => b) : b)),
    get kind() { return brain ? brain.kind : failed ? 'none' : 'loading'; },
    get brain() { return brain; },
    setRun(m, startVisible) {
      model = m;
      visible = startVisible || [];
      if (panel) closePanel(false);
      if (brain) applyRun(false);
      else if (failed) drawFallback();
    },
    setVisible(ids) {
      visible = ids;
      if (brain) { try { brain.setVisibleFacts(ids); } catch (e) { console.warn(e); } } else if (failed) drawFallback();
      // an open list follows what is on file now
      if (panel && model) openPanel(panel.id, { refresh: true });
    },
    play(ev) {
      if (!ev) return Promise.resolve();
      if (ev.learnedIds && ev.learnedIds.length) {
        visible = [...new Set([...visible, ...ev.learnedIds])];
        if (panel && model) openPanel(panel.id, { refresh: true });
      }
      if (!brain) { if (failed) drawFallback(); return Promise.resolve(); }
      try { return Promise.resolve(brain.play(ev)).catch(() => {}); } catch (e) { console.warn(e); return Promise.resolve(); }
    },
    focusState(id) { if (brain) try { brain.focusState(id || null); } catch (e) { /* optional */ } },
    focusFact(id) { if (brain) try { brain.focusFact(id || null); } catch (e) { /* optional */ } },
    focusAgent(a) { if (brain && brain.focusAgent) try { brain.focusAgent(a || null); } catch (e) { /* optional */ } },
    // 'agents' | 'company' | 'core' | 'web' | 'aside' | null: points at one part (how it works), and shows it
    highlight(p) {
      part = p || null;
      const lit = part ? PART[part] || null : null;
      if (brain && typeof brain.highlight === 'function') { try { brain.highlight(lit); } catch (e) { /* optional */ } }
      demo(part);
    },
    get canHighlight() { return !!(brain && typeof brain.highlight === 'function'); },
    // the page changed its words over the brain (data-keep-clear): the brain's labels make room again
    keepClear() { requestAnimationFrame(keepClear); },
    // the list of one state's facts, as the brain would open it (the map of the states uses this too)
    openState(id) { openPanel(id); },
    closeState() { closePanel(false); },
    get openStateId() { return panel ? panel.id : null; },
    moveTo(name) {
      if (!slots[name] || where === name) return;
      where = name;
      wrap.dataset.place = name;
      closePanel(false);
      clearTimeout(demoTimer);
      slots[name].append(wrap);
      drawKey();
      if (name !== 'how' && part) api.highlight(null);
      if (brain) {
        setModeFor(name);
        try { brain.resize(); } catch (e) { /* optional */ }
      }
    },
    get where() { return where; },
    on(kind, fn) { (listeners[kind] = listeners[kind] || []).push(fn); },
  };
  return api;
}
