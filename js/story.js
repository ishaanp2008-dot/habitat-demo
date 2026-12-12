// The short sections around the demo: the problem's loop, how it works (each
// step points at its part of the brain), and why it matters: the recorded run,
// question by question, with what each day cost both agents. The numbers in
// "why it matters" are worked out from the run files (never typed in), and the
// figure stays hidden for test data. The map of the states for "why insurance
// first" is js/centerpiece.js createStateMap.
import { $, el, clear } from './dom.js';
import { headline } from './narrate.js';
import { usd2, plural } from './format.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// ---- The problem: an agent's loop on a web made for people ----------------------------
// A dot goes round Search, Read, Guess, Pay, Forget; each lap pays for the same answer again.
function loop(reduced) {
  const dot = $('loop-dot');
  const n = $('loop-n');
  const stops = [...document.querySelectorAll('.loop-stops li')];
  if (!dot || !n) return;
  const R = 150;
  const C = 200;
  const place = (a) => { dot.setAttribute('cx', (C + R * Math.cos(a)).toFixed(1)); dot.setAttribute('cy', (C + R * Math.sin(a)).toFixed(1)); };
  // the stops sit at -90, -18, 54, 126, 198 degrees
  const angles = [-90, -18, 54, 126, 198].map((d) => (d * Math.PI) / 180);
  const lit = (i) => stops.forEach((s, k) => s.classList.toggle('is-on', k === i));
  if (reduced) { place(angles[3]); lit(3); n.textContent = '×3'; return; }
  const LAP = 6400;
  let t0 = null;
  // the counter sits over "the same question, paid for again": the first lap shown is already the second payment
  let laps = 2;
  let visible = false;
  const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); }, { threshold: 0.1 });
  io.observe($('loop'));
  const tick = (t) => {
    requestAnimationFrame(tick);
    if (!visible) { t0 = null; return; }
    if (t0 === null) { t0 = t; laps = 2; n.textContent = '×2'; }
    const p = ((t - t0) % LAP) / LAP;
    const lap = Math.floor((t - t0) / LAP) + 2;
    if (lap !== laps) { laps = lap; n.textContent = '×' + Math.min(laps, 99); n.classList.remove('is-bump'); void n.offsetWidth; n.classList.add('is-bump'); }
    const a = -Math.PI / 2 + p * Math.PI * 2;
    place(a);
    // the stop the dot has just reached stays lit until the next one
    let at = 0;
    for (let i = 0; i < angles.length; i++) { const rel = ((angles[i] + Math.PI / 2) / (Math.PI * 2) + 1) % 1; if (p >= rel - 0.004) at = i; }
    lit(at);
  };
  requestAnimationFrame(tick);
}

// ---- How it works: five steps, each pointing at its part of the brain --------------------
function how(center, reduced, start) {
  const list = $('steps');
  if (!list) return { select() {} };
  const items = [...list.querySelectorAll('li')];
  let cur = -1;
  let timer = 0;
  let inView = false;
  let held = false;
  const STEP_MS = 4200;
  const select = (i, { auto = false } = {}) => {
    cur = (i + items.length) % items.length;
    items.forEach((li, k) => {
      li.classList.toggle('is-on', k === cur);
      li.querySelector('button').setAttribute('aria-current', k === cur ? 'step' : 'false');
      li.classList.toggle('is-auto', k === cur && auto && !reduced);
    });
    const part = items[cur].dataset.part;
    center.highlight(part === 'meter' ? 'agents' : part);
    clearTimeout(timer);
    if (auto && !reduced) timer = setTimeout(() => { if (inView && !held) select(cur + 1, { auto: true }); }, STEP_MS);
  };
  items.forEach((li, k) => {
    const b = li.querySelector('button');
    b.addEventListener('click', () => { held = true; select(k); });
    b.addEventListener('focus', () => { held = true; if (cur !== k) select(k); });
  });
  list.addEventListener('pointerenter', () => { held = true; clearTimeout(timer); });
  list.addEventListener('pointerleave', () => { held = false; if (inView) select(cur, { auto: true }); });
  const io = new IntersectionObserver((es) => {
    const was = inView;
    inView = es.some((e) => e.isIntersecting && e.intersectionRatio > 0.35);
    if (inView && !was) select(cur < 0 ? 0 : cur, { auto: true });
    if (!inView && was) { clearTimeout(timer); center.highlight(null); }
  }, { threshold: [0, 0.35, 0.6] });
  io.observe($('how'));
  if (start) select(start - 1);
  return { select: (i) => { held = true; select(i); } };
}

// ---- Why it matters: the recorded run, question by question ------------------------------
// One row per recorded day: With Habitat's answers in the order asked (from the brain, half
// from the brain, researched on the web, or researched after another state's rule was set aside: the same four
// kinds and colors as the run's strip and the results), how many came from the brain, and what the day cost
// each agent (the same comparison as the results: the questions both answered). Pure; null for
// test data or when a figure is missing.
const CELL = { on_file: 'is-brain', half_on_file: 'is-half', not_reused: 'is-warn' };
const ANSWERED = new Set([undefined, 'answered', 'ok']);
export function whyRows(days) {
  const list = (days || []).filter((d) => d && d.model);
  if (!list.length || list.some((d) => d.model.isMock)) return null;
  const rows = [];
  for (const { model, label } of list) {
    const steps = ((model.run && model.run.steps) || []).slice().sort((a, b) => a.n - b.n);
    const h = headline(model);
    if (!steps.length || !isNum(h.w) || !isNum(h.wo)) return null;
    const cells = steps.map((s) => (!s.with || !ANSWERED.has(s.with.status) ? 'is-none' : CELL[s.with.outcome] || 'is-web'));
    rows.push({
      label: label || 'Day ' + (rows.length + 1),
      cells,
      questions: steps.length,
      fromBrain: cells.filter((c) => c === 'is-brain' || c === 'is-half').length,
      // the half answers among them, said as the results' day tiles say them ("27/40 from the brain · 5 half")
      half: cells.filter((c) => c === 'is-half').length,
      withUsd: h.w,
      withoutUsd: h.wo,
    });
  }
  return rows;
}

function why(days, reduced) {
  const fig = $('fill');
  const box = $('fill-days');
  const say = $('fill-say');
  if (!fig || !box) return null;
  const rows = whyRows(days);
  if (!rows) { fig.hidden = true; return null; }
  clear(box);
  let k = 0;
  for (const r of rows) {
    const cells = r.cells.map((c) => { const li = el('li', { class: c }); li.style.setProperty('--i', String(k++)); return li; });
    box.append(el('div', { class: 'fd' },
      el('p', { class: 'fd-day', text: r.label }),
      el('ol', { class: 'fill-row', 'aria-hidden': 'true' }, cells),
      el('p', { class: 'fd-n' }, el('b', { text: String(r.fromBrain) }), el('span', { text: 'of ' + r.questions + ' from the brain' + (r.half ? ' · ' + r.half + ' half' : '') })),
      el('p', { class: 'fd-c' }, el('b', { text: usd2(r.withUsd) }), el('span', { text: 'vs ' + usd2(r.withoutUsd) + ' without Habitat' }))));
  }
  if (say) {
    say.textContent = 'Measured on the recorded run. ' + rows.map((r) => r.label + ': ' + r.fromBrain + ' of ' + r.questions + ' '
      + plural(r.questions, 'answer', 'answers') + ' from the brain' + (r.half ? ' (' + r.half + ' of them half)' : '') + '; With Habitat cost ' + usd2(r.withUsd) + ', Without Habitat ' + usd2(r.withoutUsd) + '.').join(' ');
  }
  fig.hidden = false;
  // the cells fill in, left to right, the first time the figure comes into view
  if (reduced || !window.IntersectionObserver) fig.classList.add('is-in');
  else {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { fig.classList.add('is-in'); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(fig);
  }
  return rows;
}

export function initStory({ center, reduced, howStart }) {
  loop(reduced);
  const h = how(center, reduced, howStart);
  return {
    how: h,
    // days: [{ model, label }], the recorded days in order (app.js, once the run files are in)
    why: (days) => why(days, reduced),
  };
}
