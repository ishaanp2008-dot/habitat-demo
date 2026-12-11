// Screens 4 and 5. The results: one sentence a viewer can repeat, one chart
// of what each day cost each agent, three quiet numbers, a spending cap in
// words, why this is not a cache, and the projection. Then what is real here.
// Every figure comes from the run files through narrate.js.
import { $, el, clear } from './dom.js';
import { allowedCount } from './model.js';
import { dateLong, plural } from './format.js';
import { money, pctWhole, finalMetrics, notACache, headline, isCarried, visibleFactIds } from './narrate.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// "Day two: 73% less spent, 72% faster." Said plainly when Habitat cost more.
export function resultLine(model, label) {
  const h = headline(model);
  if (!isNum(h.cheaper)) return label + ': there is no figure to compare.';
  if (h.cheaper < 0) return label + ': With Habitat spent ' + pctWhole(h.cheaper) + ' more.';
  const fast = isNum(h.faster) ? (h.faster >= 0 ? ', ' + pctWhole(h.faster) + ' faster' : ', ' + pctWhole(h.faster) + ' slower') : '';
  return label + ': ' + pctWhole(h.cheaper) + ' less spent' + fast + '.';
}

// The smallest whole-cent cap that lets With Habitat finish, and where it stops Without Habitat.
export function capLine(model, label) {
  const total = (lane) => (lane.reachedCount ? lane.items[lane.reachedCount - 1].cumUsd : 0);
  const w = total(model.lanes.with);
  const cap = Math.ceil(w * 100 - 1e-9) / 100;
  if (!(cap > 0)) return '';
  const wo = allowedCount(model.lanes.without, cap);
  const wi = allowedCount(model.lanes.with, cap);
  if (!wo.byAppliedCap || wi.byAppliedCap) return '';
  const stopN = model.lanes.without.items[wo.allowed] ? model.lanes.without.items[wo.allowed].n : wo.allowed + 1;
  return label + ', a $' + cap.toFixed(2) + ' spending cap stops Without Habitat at Q' + stopN + '. With Habitat finishes all ' + model.questions.length + '.';
}

export function renderResults(models) {
  if (!models.length) return;
  const labels = ['Day one', 'Day two'];
  const lastI = models.length - 1;
  const last = models[lastI];
  const lastLabel = labels[lastI] || 'This run';
  $('results-h').textContent = resultLine(last, lastLabel);
  // the sub line: where day two started, and day one's own figures
  const sub = [];
  if (models.length > 1 && isCarried(last)) {
    const carried = visibleFactIds(last, 0).length;
    sub.push('Day two started with the ' + carried + ' ' + plural(carried, 'fact', 'facts') + ' day one filed.');
    const h1 = headline(models[0]);
    if (isNum(h1.cheaper)) sub.push('Day one, from an empty brain: ' + pctWhole(h1.cheaper) + (h1.cheaper >= 0 ? ' less' : ' more') + (isNum(h1.faster) ? ', ' + pctWhole(h1.faster) + (h1.faster >= 0 ? ' faster' : ' slower') : '') + '.');
  } else sub.push('The brain started empty and filled as the agent worked.');
  $('res-sub').textContent = sub.join(' ');

  // one chart: what each agent spent, the latest day first
  const bars = $('res-bars');
  clear(bars);
  const order = models.map((m, i) => ({ m, label: labels[i] || m.run.title })).reverse();
  const max = Math.max(...order.map(({ m }) => Math.max(headline(m).wo || 0, headline(m).w || 0)), 1e-9);
  for (const { m, label } of order) {
    const h = headline(m);
    const g = el('div', { class: 'bar-group' }, el('p', { class: 'bar-day', text: label + (isCarried(m) ? ' · brain carried over' : ' · brain starts empty') }));
    for (const [who, v, cls] of [['Without', h.wo, 'web'], ['With Habitat', h.w, 'brain']]) {
      const pct = isNum(v) ? Math.max(0.5, v / max * 100) : 0;
      // set through the CSSOM: the page's CSP blocks style attributes
      const bar = el('i', { class: 'bar bar-' + cls });
      bar.style.width = 'calc((100% - 150px) * ' + (pct / 100).toFixed(4) + ')';
      g.append(el('div', { class: 'bar-row' },
        el('span', { class: 'bar-who', text: who }),
        el('span', { class: 'bar-track' }, bar, el('span', { class: 'bar-v', text: isNum(v) ? money(v) : '—' }), cls === 'brain' && isNum(h.cheaper) ? el('span', { class: 'bar-d', text: h.cheaper >= 0 ? pctWhole(h.cheaper) + ' less' : pctWhole(h.cheaper) + ' more' }) : null)));
    }
    bars.append(g);
  }
  bars.append(el('figcaption', { text: 'What each agent spent on the same ' + last.questions.length + ' questions' + (last.isMock ? ', from test data.' : ', from the recorded runs.') }));

  // three quiet numbers, for the latest day
  const x = finalMetrics(last);
  $('res-nums-h').textContent = models.length > 1 ? 'On ' + lastLabel.toLowerCase() : 'In this run';
  const nums = $('res-nums');
  clear(nums);
  for (const [k, v] of [['Answers from the brain', x.fromBrain + '/' + x.total], ['Facts on file', String(x.facts)], ['Set aside: wrong state', String(x.setAside)]]) {
    nums.append(el('div', {}, el('dt', { text: k }), el('dd', { text: v })));
  }

  $('res-cap').textContent = capLine(last, 'On ' + lastLabel.toLowerCase());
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
  list.append(el('li', { text: 'The spending cap in the results is applied to recorded spend. The live engine is stricter: it reserves the worst case before each call.' }));
  list.append(el('li', { text: 'Insurance answers are agent research from public sources, not reviewed by a lawyer.' }));
  const files = el('li', {}, 'Run files: ');
  models.forEach((mm, i) => {
    if (i) files.append(', ');
    files.append(el('a', { href: 'data/' + encodeURIComponent(mm.file || mm.run.id + '.json'), text: (i === 0 ? 'day one' : 'day two') }));
  });
  list.append(files);
}
