// The one centerpiece instance (window.HabitatBrain from brain3d.js, see
// SPEC-B section 6). It moves between the opening, the run and the ask
// screens, so the brain the viewer watched fill up is the one he asks.
// If brain3d.js is missing or create() throws, a plain list of what is on
// file takes its place, so the page is never blank.
import { el, clear } from './dom.js';
import { hueClass } from './states.js';

const MODES = { open: 'hero', run: 'race', ask: 'ask', next: 'rest' };

// "acknowledge receipt of a claim" from "In Texas, an insurer must acknowledge receipt of a claim within 15 days ..."
export function topicOf(claim) {
  const c = String(claim || '');
  let t = (c.match(/\bmust\s+(?:not\s+)?(.*?)(?:\s+within\b|\s+\(|[,.;]|$)/i) || [])[1];
  if (!t) t = c.replace(/^In [A-Z][a-zA-Z.]*(?: [A-Z][a-zA-Z.]*)*,\s*/, '').replace(/\s*\(.*$/, '');
  t = t.trim();
  if (t.length > 32) t = t.slice(0, 31).replace(/\s+\S*$/, '') + '…';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Fact';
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

export function createCenterpiece({ slots, reducedMotion }) {
  const host = el('div', { class: 'brain-host' });
  let brain = null;
  let failed = false;
  let where = null;
  let model = null;
  let visible = [];
  const listeners = { pick: [], hover: [] };
  slots.open.append(host);
  where = 'open';

  const ready = waitForBrain(4000).then((HB) => {
    if (!HB) { failed = true; drawFallback(); return null; }
    try {
      brain = HB.create(host, { states: [], quality: 'auto', reducedMotion, mode: MODES[where] || 'hero', cards: true });
      for (const k of Object.keys(listeners)) brain.on(k, (x) => listeners[k].forEach((fn) => fn(x)));
      if (model) applyRun();
    } catch (e) {
      console.warn('The centerpiece could not start:', e);
      failed = true; brain = null; drawFallback();
    }
    return brain;
  });

  function applyRun() {
    if (!brain || !model) return;
    try {
      brain.setStates(model.run.contexts.map((c) => ({ id: c.id, label: c.label })));
      brain.setFacts(model.run.facts.map((f) => ({
        id: f.id, stateId: f.contextId, topic: topicOf(f.claim), claim: f.claim,
        source: { title: f.source && f.source.title, url: f.source && f.source.url, domain: f.source && f.source.domain, kind: f.source && f.source.kind },
        learnedAtStep: f.filedAtStep,
      })));
      brain.setVisibleFacts(visible);
    } catch (e) { console.warn(e); }
  }

  // Without the 3D model: what is on file, state by state, as small squares.
  function drawFallback() {
    clear(host);
    const box = el('div', { class: 'brain-fallback' });
    box.append(el('p', { text: 'The 3D brain did not load in this browser. What is on file, by state:' }));
    const row = el('div', { class: 'bf-states' });
    if (model) {
      const on = new Set(visible);
      for (const c of model.run.contexts) {
        const facts = model.run.facts.filter((f) => f.contextId === c.id);
        const marks = el('i', { 'aria-hidden': 'true' }, facts.map((f) => el('b', { class: on.has(f.id) ? '' : 'off' })));
        row.append(el('span', { class: 'bf-state ' + hueClass(c.id, model.run.contexts) }, marks, c.label + ' ' + facts.filter((f) => on.has(f.id)).length));
      }
    }
    box.append(row);
    host.append(box);
  }

  const api = {
    ready,
    get kind() { return brain ? brain.kind : failed ? 'none' : 'loading'; },
    setRun(m, startVisible) {
      model = m;
      visible = startVisible || [];
      if (brain) applyRun();
      else if (failed) drawFallback();
    },
    setVisible(ids) {
      visible = ids;
      if (brain) { try { brain.setVisibleFacts(ids); } catch (e) { console.warn(e); } } else if (failed) drawFallback();
    },
    play(ev) {
      if (!ev) return Promise.resolve();
      if (ev.learnedIds && ev.learnedIds.length) visible = [...new Set([...visible, ...ev.learnedIds])];
      if (!brain) { if (failed) drawFallback(); return Promise.resolve(); }
      try { return Promise.resolve(brain.play(ev)).catch(() => {}); } catch (e) { console.warn(e); return Promise.resolve(); }
    },
    focusState(id) { if (brain) try { brain.focusState(id || null); } catch (e) { /* optional */ } },
    focusFact(id) { if (brain) try { brain.focusFact(id || null); } catch (e) { /* optional */ } },
    focusAgent(a) { if (brain && brain.focusAgent) try { brain.focusAgent(a || null); } catch (e) { /* optional */ } },
    moveTo(name) {
      if (!slots[name] || where === name) return;
      where = name;
      slots[name].append(host);
      if (brain) {
        try { brain.setMode(MODES[name] || 'rest'); brain.resize(); } catch (e) { console.warn(e); }
      }
    },
    get where() { return where; },
    on(kind, fn) { (listeners[kind] = listeners[kind] || []).push(fn); },
  };
  return api;
}
