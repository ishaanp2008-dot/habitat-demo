// Screens 4 and 5: the two days side by side (the same six metrics, final),
// the projection, why this is not a cache, and what is real here.
import { $, el, clear } from './dom.js';
import { comparisonOf } from './model.js';
import { dateLong, plural } from './format.js';
import { hueClass } from './states.js';
import { money, moneyTile, clock, pctWhole, finalMetrics, visibleFactIds, notACache } from './narrate.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

function tile(label, mark, value, caption, hero) {
  return el('div', { class: 'tile' + (hero ? ' tile-hero' : '') },
    el('p', { class: 'tl' }, mark ? el('i', { class: 'mk ' + mark, 'aria-hidden': 'true' }) : null, label),
    typeof value === 'string' ? el('p', { class: 'tn', text: value }) : value,
    el('p', { class: 'tc', text: caption }));
}

function dayColumn(model, label, heroKey) {
  const x = finalMetrics(model);
  const t = model.run.totals || {};
  const p = model.run.provenance;
  const col = el('div', { class: 'day' });
  col.append(el('div', { class: 'day-head' },
    el('h3', { text: label }),
    el('span', { class: 'badge', text: model.isMock ? 'Test data' : 'Recorded ' + dateLong(p.recordedAt) }),
    el('span', { class: 'mlabel', text: /^carried over/.test(String(p.memoryAtStart || '')) ? 'brain carried over' : 'brain starts empty' })));
  const pair = el('div', { class: 'tn tn-pair' },
    el('span', {}, el('i', { class: 'mk mk-web', 'aria-hidden': 'true' }), el('em', { text: 'Without' }), moneyTile(x.perQ.without)),
    el('span', {}, el('i', { class: 'mk mk-brain', 'aria-hidden': 'true' }), el('em', { text: 'With' }), moneyTile(x.perQ.with)));
  const cmp = comparisonOf(model);
  const scope = cmp.all ? '' : ' on ' + cmp.n + ' both answered';
  const tiles = el('div', { class: 'day-tiles' },
    tile('Money saved', 'mk-brain', moneyTile(x.savedUsd), (x.savedUsd < 0 ? 'With Habitat cost more' : pctWhole(x.savedPct) + ' less') + scope, heroKey === 'saved'),
    tile('Time saved', 'mk-brain', clock(Math.max(0, x.savedMs)), (x.savedMs < 0 ? 'With Habitat was slower' : pctWhole(x.fasterPct) + ' faster') + scope, heroKey === 'time'),
    tile('Answers from the brain', 'mk-brain', x.fromBrain + '/' + x.total, x.onFile + ' on file' + (x.half ? ', ' + x.half + ' half' : ''), heroKey === 'brain'),
    tile('Facts on file', 'mk-states', String(x.facts), x.factStates + ' ' + plural(x.factStates, 'state', 'states'), heroKey === 'facts'),
    tile('Set aside: wrong state', x.setAside ? 'mk-warn' : 'mk-off', String(x.setAside), x.setAside ? x.setAsideCaption : 'none in this run', false),
    tile('Cost per question', null, pair, 'average over the run', false));
  col.append(tiles);
  // the brain, filled: facts on file by state at the end of the day
  const fill = el('div', { class: 'day-fill' });
  const on = new Set(visibleFactIds(model, model.lanes.with.reachedCount));
  for (const c of model.run.contexts) {
    const facts = model.run.facts.filter((f) => f.contextId === c.id);
    fill.append(el('span', { class: 'bf-state ' + hueClass(c.id, model.run.contexts) },
      el('i', { 'aria-hidden': 'true' }, facts.map((f) => el('b', { class: on.has(f.id) ? '' : 'off' }))),
      c.label + ' ' + facts.filter((f) => on.has(f.id)).length));
  }
  col.append(fill);
  void t;
  return { col, x };
}

export function renderResults(models) {
  const days = $('days');
  clear(days);
  if (!models.length) return;
  const labels = ['Day one', 'Day two'];
  models.forEach((m, i) => {
    if (i > 0) days.append(el('div', { class: 'rule', 'aria-hidden': 'true' }));
    const { col } = dayColumn(m, labels[i] || m.run.title, 'saved');
    col.dataset.col = String(i);
    if (i > 0) col.classList.add('is-hidden');
    days.append(col);
  });
  for (const b of document.querySelectorAll('#days-seg button')) {
    b.onclick = () => {
      for (const x of document.querySelectorAll('#days-seg button')) x.setAttribute('aria-pressed', String(x === b));
      for (const c of days.querySelectorAll('.day')) c.classList.toggle('is-hidden', c.dataset.col !== b.dataset.col);
    };
  }
  const last = models[models.length - 1];
  const nc = notACache(last, models.length > 1 ? 'On day two' : '');
  $('notcache').textContent = nc || '';
  renderProjection(last, models.length > 1);
}

function renderProjection(model, isDayTwo) {
  const range = $('proj-range');
  const min = 1000, max = 1000000;
  const valueAt = (pos) => {
    const v = min * Math.pow(max / min, pos / 1000);
    const mag = Math.pow(10, Math.floor(Math.log10(v)) - 1);
    return Math.round(v / mag) * mag;
  };
  const posOf = (v) => Math.round(Math.log(v / min) / Math.log(max / min) * 1000);
  // with Habitat: the run's own average cost per question, scaled
  const perQ = finalMetrics(model).perQ;
  const update = () => {
    const q = valueAt(Number(range.value));
    $('proj-q').textContent = q.toLocaleString('en-US');
    const wo = isNum(perQ.without) ? perQ.without * q : null;
    const w = isNum(perQ.with) ? perQ.with * q : null;
    $('proj-wo').textContent = wo === null ? '—' : usdMonth(wo);
    $('proj-w').textContent = w === null ? '—' : usdMonth(w);
    range.setAttribute('aria-valuetext', q.toLocaleString('en-US') + ' questions a month');
  };
  if (!range.dataset.wired) { range.value = String(posOf(10000)); range.addEventListener('input', update); range.dataset.wired = '1'; }
  $('proj-note').textContent = 'Uses ' + (isDayTwo ? 'day two’s' : 'this run’s') + ' recorded cost per question. Real reuse depends on how often questions repeat.';
  update();
}

function usdMonth(x) {
  if (x >= 100) return '$' + Math.round(x).toLocaleString('en-US');
  return '$' + x.toFixed(2);
}

export function renderNext(models) {
  // the core brain as a small still wireframe icosahedron
  const svg = $('core-still');
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const a = 0.5, b = 0.35;
  const P = V.map(([x, y, z]) => {
    const x1 = x * Math.cos(a) + z * Math.sin(a); const z1 = -x * Math.sin(a) + z * Math.cos(a);
    const y2 = y * Math.cos(b) - z1 * Math.sin(b);
    return [x1 * 26, y2 * 26];
  });
  const ns = 'http://www.w3.org/2000/svg';
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const d = Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]);
    if (Math.abs(d - 2) > 0.01) continue;
    const l = document.createElementNS(ns, 'line');
    l.setAttribute('x1', P[i][0].toFixed(2)); l.setAttribute('y1', P[i][1].toFixed(2));
    l.setAttribute('x2', P[j][0].toFixed(2)); l.setAttribute('y2', P[j][1].toFixed(2));
    svg.append(l);
  }
  // what is real here
  const list = $('real-list');
  clear(list);
  const m = models[0];
  if (!m) return;
  const p = m.run.provenance;
  const models2 = p.models || {};
  if (m.isMock) list.append(el('li', { text: 'Test data: a scripted stand-in answered every question. No API was called and none of the numbers are real.' }));
  else list.append(el('li', { text: 'Recorded ' + dateLong(p.recordedAt) + ' on the real API' + (models2.research ? ': ' + [models2.research, models2.helper].filter(Boolean).join(' and ') : '') + '. The page replays the recording.' }));
  list.append(el('li', { text: 'Every number on the page is computed from the run files. Nothing is typed in.' }));
  list.append(el('li', { text: 'The cap is applied to recorded spend. The live engine is stricter: it reserves the worst case before each call.' }));
  list.append(el('li', { text: 'Insurance answers are agent research from public sources, not reviewed by a lawyer.' }));
  const files = el('li', {}, 'Run files: ');
  models.forEach((mm, i) => {
    if (i) files.append(', ');
    files.append(el('a', { href: 'data/' + encodeURIComponent(mm.file || mm.run.id + '.json'), text: (i === 0 ? 'day one' : 'day two') }));
  });
  list.append(files);
}
