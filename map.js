// The survey map: an interactive model of what Habitat has on file.
//
//   import('./map.js') -> { mount }
//   mount(container, run, opts) -> controller
//     opts: { reducedMotion?: boolean, onSelectFact?: (factId|null) => void,
//             onSelectContext?: (contextId|null) => void, compact?: boolean }
//     controller: showStep(n|null), replayStep(n) -> Promise, isolateContext(id|null),
//                 highlightFact(id|null), setRun(run), setRaceProgress({ withDone, withoutDone }),
//                 seek(n, fraction) (hold a walk part-way; for tests and stills), destroy()
//
// showStep(n) and replayStep(n) show the sheet as it stood after question n: facts filed later
// are not drawn yet. showStep(null) shows everything on file at the end of the run.
//
// opts.compact is the race strip: the sheet alone, filling its container, with no controls and
// nothing for assistive technology (the ledger beside it carries the meaning). Its layout is
// fixed by the whole run, so nothing moves as the race goes on. It starts as the sheet stood
// before the first question. setRaceProgress({ withDone, withoutDone }) draws it as it stood
// after With Habitat finished question withDone and updates the two tallies of paid trips to
// the web in the margin; replayStep(n) walks question n's trail quickly. A new call always
// replaces the one before it: nothing queues.
//
// Every drawn thing comes from the run file (demo/CONTRACT.md); the table at
// the top of demo/DESIGN-SPEC.md says what each one stands for. No libraries,
// no external requests; run text only ever goes in as text nodes, never as markup.

import { normalizeRun, OUTCOMES, OUTCOME_ORDER, onFileAt, reuseCountAt, listWords, plural, meansOf, tripsSoFar, NO_SEARCH } from './mapjs/model.js';
import { computeLayout } from './mapjs/layout.js';
import { buildTrail } from './mapjs/trails.js';
import { contourRings, LEVELS } from './mapjs/contours.js';
import { glyph, mark } from './mapjs/symbols.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COLS_FROM = 940; // container width at which the fact panel sits beside the sheet
const NARROW_BELOW = 700; // below this the map is static and the list is open
const TRI = 'M0 -7.2L6.4 3.9L-6.4 3.9Z';
const TRI_HALO = 'M0 -13L11.4 6.9L-11.4 6.9Z';
const NEW_TAB = ' (opens in a new tab)';
let instances = 0;

function h(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) node.setAttribute(k, attrs[k]);
  if (text != null) node.textContent = text;
  return node;
}

function s(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) node.setAttribute(k, attrs[k]);
  if (text != null) node.textContent = text;
  return node;
}

function ensureStylesheet() {
  const href = new URL('./map.css', import.meta.url).href;
  for (const link of document.querySelectorAll('link[rel~="stylesheet"]')) if (link.href === href) return;
  const link = h('link', { rel: 'stylesheet', href });
  link.dataset.hmMap = '';
  document.head.appendChild(link);
}

// A link to a source always opens a new tab, and says so.
function sourceLink(url, title) {
  const a = h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, title);
  a.appendChild(h('span', { class: 'hm-vh' }, NEW_TAB));
  return a;
}

// How a half-on-file step filled its gap, for the drawing: 'model' means no web trip.
const gapOf = (step) => (step && step.outcome === 'half_on_file' && !step.goesOut ? 'model' : undefined);

export function mount(container, run, opts = {}) {
  if (!container) throw new Error('map: mount needs a container element');
  ensureStylesheet();
  const uid = 'hm' + (++instances);
  const compact = !!opts.compact;

  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const state = {
    model: normalizeRun(run),
    layout: null,
    sizeBy: null, // the fact counts the territories are sized for (kept while the same run grows)
    step: compact ? 0 : null, // the selected question number; 0 is the sheet before the first question
    prog: { withDone: compact ? 0 : null, withoutDone: compact ? 0 : null }, // null: the whole run
    pinned: null, // fact id kept in the panel
    hover: null, // fact id under the pointer or focus
    iso: null, // isolated context id
    allTrails: false,
    anim: null,
    narrow: false,
    cols: false,
    sheetW: 0,
    sheetH: 0,
    destroyed: false,
    held: null,
  };
  const reduced = () => (typeof opts.reducedMotion === 'boolean' ? opts.reducedMotion : !!(mq && mq.matches));
  const isStatic = () => state.narrow || reduced();
  const sizeKey = (m) => m.id + '|' + m.contexts.map((c) => c.id).join(',');
  const sizeFor = (m, keep) => (keep && keep.key === sizeKey(m) ? keep
    : { key: sizeKey(m), counts: new Map(m.contexts.map((c) => [c.id, c.facts.length])) });
  state.sizeBy = sizeFor(state.model, null);

  // ---------- the fixed frame ----------
  // Reading order and tab order: the questions, what the chosen question did, the sheet, the chosen fact.
  // The words sit right under the question buttons so a replayed question's reason is on screen with
  // the top of the sheet on a laptop, not below the fold (review R2-35).
  const root = h('div', { class: 'hm' + (compact ? ' hm--compact' : '') });
  const sheet = h('div', { class: 'hm-sheet' });
  const qBox = h('section', { class: 'hm-qbox', 'aria-label': 'Questions in this run' });
  const qHead = h('h3', { class: 'hm-h' }, 'Questions');
  const qHint = h('p', { class: 'hm-hint' }, 'Choose one to walk its path.');
  const qList = h('ol', { class: 'hm-qs' });
  const allLabel = h('label', { class: 'hm-all' });
  const allBox = h('input', { type: 'checkbox' });
  allLabel.append(allBox, h('span', null, 'Show every trail'));
  const caption = h('div', { class: 'hm-caption' });
  const capQ = h('p', { class: 'hm-cap-q' });
  const capWhy = h('p', { class: 'hm-cap-why' });
  const capNote = h('p', { class: 'hm-cap-note' });
  caption.append(capQ, capWhy, capNote);
  const panel = h('section', { class: 'hm-box hm-panel', 'aria-label': 'Fact on file' });
  const legend = h('section', { class: 'hm-box hm-legend', 'aria-label': 'Legend' });
  const list = h('details', { class: 'hm-list' });
  // Spoken once when the visitor chooses a question here; a race driving the map stays silent.
  const sayEl = h('p', { class: 'hm-vh', 'aria-live': 'polite' });
  if (compact) {
    root.setAttribute('aria-hidden', 'true');
    root.appendChild(sheet);
  } else {
    const qTop = h('div', { class: 'hm-qhead' });
    qTop.append(qHead, qHint);
    qBox.append(qTop, qList, allLabel);
    const under = h('div', { class: 'hm-under' });
    under.append(panel);
    root.append(qBox, caption, sheet, under, legend, list, sayEl);
  }
  container.appendChild(root);

  // Filled by renderSheet.
  let dom = null;
  let trailCache = new Map();
  let ringCache = new Map();
  const waapi = new Set();
  let animToken = 0;

  const trailFor = (n) => {
    if (!trailCache.has(n)) trailCache.set(n, buildTrail(state.model, state.layout, state.model.stepByN.get(n)));
    return trailCache.get(n);
  };

  // ---------- the parts that depend only on the run ----------
  function renderRunParts() {
    if (compact) return;
    const { model } = state;
    // Questions: a strip of numbered buttons, each with the mark of what happened.
    qList.textContent = '';
    for (const n of model.questionNumbers) {
      const step = model.stepByN.get(n);
      const q = model.questions.get(n);
      const text = (q && q.text) || (step && step.text) || 'Question ' + n;
      const out = step && step.outcome ? OUTCOMES[step.outcome] : null;
      const word = out ? out.word : step ? 'Not answered' : 'Not run yet';
      const btn = h('button', { type: 'button', class: 'hm-q', 'aria-pressed': 'false', title: text + ' (' + word + ')' });
      btn.dataset.n = String(n);
      btn.setAttribute('aria-label', 'Question ' + n + ': ' + text + ' ' + word + '.');
      btn.appendChild(h('span', { class: 'hm-q-n' }, String(n)));
      if (out) btn.appendChild(glyph(step.outcome, { size: 14, decorative: true, gap: gapOf(step) }));
      else btn.appendChild(h('span', { class: 'hm-q-none' }, step ? 'not answered' : 'not run'));
      const li = h('li');
      li.appendChild(btn);
      qList.appendChild(li);
    }
    const none = model.questionNumbers.length === 0;
    qHint.textContent = none ? 'No questions have been asked yet.' : 'Choose one to walk its path.';
    allLabel.hidden = model.steps.length === 0;

    // Legend
    legend.textContent = '';
    const col = (title) => {
      const box = h('div', { class: 'hm-leg-col' });
      box.appendChild(h('h3', { class: 'hm-h' }, title));
      const ul = h('ul', { class: 'hm-leg-list' });
      box.appendChild(ul);
      legend.appendChild(box);
      return ul;
    };
    const item = (ul, drawing, strong, text) => {
      const li = h('li', { class: 'hm-leg-item' });
      li.appendChild(drawing);
      const p = h('span', { class: 'hm-leg-text' });
      if (strong) p.appendChild(h('strong', null, strong));
      p.appendChild(document.createTextNode((strong ? ' ' : '') + text));
      li.appendChild(p);
      ul.appendChild(li);
    };
    const a = col('On the sheet');
    const many = model.contexts.length > 1;
    item(a, mark('boundary', { size: 22 }), 'Boundary.', 'One context: here, one company. Habitat does not serve a fact across a boundary.' + (many ? ' Choose a company name on the sheet to see it alone.' : ''));
    item(a, mark('marker', { size: 22 }), 'Marker.', 'One fact on file, with its source. ×2 means it was reused twice.');
    item(a, mark('rings', { size: 22 }), 'Rings.', 'How much is on file there. More facts, more rings.');
    item(a, mark('link', { size: 22 }), 'Hairline.', 'Facts filed or served together.');
    item(a, mark('head', { size: 22 }), 'Trailhead.', 'Where a question about that company starts.');

    const b = col('Paths in this run');
    const asked = model.steps.filter((x) => x.outcome).length;
    if (!asked) b.appendChild(h('li', { class: 'hm-leg-item hm-leg-none' }, 'No questions answered yet, so no paths to show.'));
    for (const k of OUTCOME_ORDER) {
      const c = model.counts[k];
      if (!c) continue; // the legend only lists what this run contains
      const o = OUTCOMES[k];
      const word = k === 'fresh_only' ? o.word + ', memory skipped' : o.word;
      const means = meansOf(model, k);
      const allModel = k === 'half_on_file' && model.steps.every((x) => x.outcome !== k || !x.goesOut);
      item(b, glyph(k, { size: 22, decorative: true, gap: allModel ? 'model' : undefined }), word + '.',
        means[0].toUpperCase() + means.slice(1) + '. ' + c + ' of ' + asked + ' ' + plural(asked, 'question', 'questions') + '.');
    }

    // The same facts as text
    list.textContent = '';
    const total = model.facts.length;
    list.appendChild(h('summary', null, total
      ? 'The same ' + (total === 1 ? 'fact' : total + ' facts') + ' as a list, by company'
      : 'The facts on file as a list'));
    if (!total) list.appendChild(h('p', { class: 'hm-list-none' }, 'Nothing on file yet.'));
    for (const ctx of model.contexts) {
      if (!ctx.facts.length) continue;
      list.appendChild(h('h4', { class: 'hm-list-h' }, ctx.label));
      const ul = h('ul', { class: 'hm-list-ul' });
      for (const f of ctx.facts) {
        const li = h('li');
        li.appendChild(h('span', { class: 'hm-list-claim' }, f.claim));
        const meta = h('span', { class: 'hm-list-meta' });
        appendSource(meta, f);
        meta.appendChild(document.createTextNode(' ' + filedSentence(f) + ' ' + reusedSentence(f)));
        li.appendChild(meta);
        ul.appendChild(li);
      }
      list.appendChild(ul);
    }
  }

  function appendSource(node, f) {
    const title = f.source.title || f.source.domain || 'Source';
    node.appendChild(document.createTextNode('Source: '));
    if (f.source.url) node.appendChild(sourceLink(f.source.url, title));
    else node.appendChild(document.createTextNode(title));
    if (f.source.domain && f.source.domain !== title) node.appendChild(document.createTextNode(' (' + f.source.domain + ')'));
    node.appendChild(document.createTextNode('.'));
  }
  const filedSentence = (f) => (f.filedAtStep != null ? 'Filed by question ' + f.filedAtStep + '.' : 'On file before this run started.');
  function reusedSentence(f) {
    const k = f.usedAtSteps.length;
    if (!k) return 'Not reused in this run.';
    return 'Reused ' + (k === 1 ? 'once' : k + ' times') + ', by ' + plural(k, 'question', 'questions') + ' ' + listWords(f.usedAtSteps) + '.';
  }

  // ---------- the sheet ----------
  function renderSheet() {
    const { model } = state;
    const L = computeLayout(model, state.sheetW || (compact ? 520 : 780), {
      narrow: state.narrow, compact, height: state.sheetH || 0, sizeBy: state.sizeBy.counts,
    });
    state.layout = L;
    trailCache = new Map();
    ringCache = new Map();
    sheet.textContent = '';
    const total = model.facts.length;
    const svg = s('svg', { class: 'hm-svg', viewBox: '0 0 ' + L.W + ' ' + L.H, width: L.W, height: L.H, focusable: 'false' });
    if (compact) svg.setAttribute('aria-hidden', 'true');
    else {
      svg.setAttribute('role', 'group');
      svg.setAttribute('aria-label', 'Survey map of Habitat memory: ' + (total ? total + ' ' + plural(total, 'fact', 'facts') + ' on file' : 'nothing on file yet')
        + (model.contexts.length ? ' across ' + model.contexts.length + ' ' + plural(model.contexts.length, 'company', 'companies') : '')
        + '. The same facts are listed as text below the map.');
    }
    const defs = s('defs');
    svg.appendChild(defs);
    const g = (cls, decorative) => svg.appendChild(s('g', { class: cls, 'aria-hidden': decorative ? 'true' : null }));
    // In the interactive map only markers and company names are controls; every other
    // piece of text in the drawing is decoration that the svg's own label already covers.
    const quiet = { 'aria-hidden': 'true' };

    // Margin: the open web. Trails that leave the sheet come here; nothing else does.
    const margin = g('hm-margin', true);
    const ml = L.margin.label;
    margin.appendChild(s('text', ml.flat
      ? { class: 'hm-margin-label', x: ml.x, y: ml.y, 'text-anchor': 'end' }
      : { class: 'hm-margin-label', x: ml.x, y: ml.y, 'text-anchor': 'middle', transform: 'rotate(-90 ' + ml.x + ' ' + ml.y + ')' }, 'open web'));
    // The strip's two tallies: paid trips to the web so far, counted from the run.
    let tally = null;
    if (L.margin.tally) {
      const t = L.margin.tally;
      tally = {};
      margin.appendChild(s('text', { class: 'hm-tally-cap', x: t.x, y: t.captionY, 'text-anchor': 'end' }, 'paid trips'));
      for (const row of t.rows) {
        margin.appendChild(s('text', { class: 'hm-tally-label', x: t.x, y: row.labelY, 'text-anchor': 'end' }, row.key === 'with' ? 'With' : 'Without'));
        tally[row.key] = margin.appendChild(s('text', { class: 'hm-tally-num' + (t.num < 20 ? ' hm-tally-num--tight' : ''), x: t.x, y: row.numY, 'text-anchor': 'end' }, '0'));
      }
    }

    const terrG = g('hm-terrs');
    const linkG = g('hm-links');
    svg.appendChild(s('path', { class: 'hm-ticks', d: L.ticks }));
    svg.appendChild(s('rect', { class: 'hm-neat', x: L.neat.x0, y: L.neat.y0, width: L.neat.x1 - L.neat.x0, height: L.neat.y1 - L.neat.y0 }));
    const allG = g('hm-trails-all');
    const nowG = g('hm-trail-now', true);
    const headG = g('hm-heads');
    const labelG = g('hm-labels');
    const markerG = g('hm-markers');
    const blockG = g('hm-block', true);

    const hitR = state.narrow ? 22 : 13; // a 44px target on a phone; the drawn mark stays the same size
    const terrs = new Map();
    for (const t of L.terrs) {
      const clipId = uid + '-clip-' + terrs.size;
      const clip = s('clipPath', { id: clipId });
      clip.appendChild(s('path', { d: t.d }));
      defs.appendChild(clip);
      const tg = s('g', { class: 'hm-terr' });
      tg.dataset.ctx = t.id;
      tg.appendChild(s('path', { class: 'hm-tint', d: t.d }));
      const rg = s('g', { class: 'hm-rings', 'clip-path': 'url(#' + clipId + ')' });
      const rings = LEVELS.map(() => rg.appendChild(s('path', { class: 'hm-ringpath' })));
      tg.appendChild(rg);
      tg.appendChild(s('path', { class: 'hm-bound', d: t.d }));
      terrG.appendChild(tg);

      const head = s('circle', { class: 'hm-head', cx: t.trailhead.x, cy: t.trailhead.y, r: compact ? 3 : 3.6 });
      head.dataset.ctx = t.id;
      headG.appendChild(head);

      const k = model.contextById.get(t.id).facts.length;
      const lg = s('g', compact ? { class: 'hm-label' } : {
        class: 'hm-label', tabindex: 0, role: 'button', 'aria-pressed': 'false',
        'aria-label': t.label + ': ' + (k ? k + ' ' + plural(k, 'fact', 'facts') + ' on file' : 'nothing on file') + '. Show only this company.',
      });
      lg.dataset.ctx = t.id;
      const lb = t.labelAt.box;
      if (!compact) {
        const hw = Math.max(lb.w + 4, state.narrow ? 44 : 0);
        const hh = Math.max(lb.h + 6, state.narrow ? 44 : 0);
        lg.appendChild(s('rect', { class: 'hm-label-hit', x: lb.x + lb.w / 2 - hw / 2, y: lb.y + lb.h / 2 - hh / 2, width: hw, height: hh }));
        lg.appendChild(s('rect', { class: 'hm-label-ring', x: lb.x - 2, y: lb.y - 3, width: lb.w + 4, height: lb.h + 6 }));
      }
      const tx = s('text', { x: t.labelAt.x, y: t.labelAt.y + 4.5 });
      t.labelAt.lines.forEach((line, i) => tx.appendChild(s('tspan', { x: t.labelAt.x, dy: i ? (compact ? 14 : 16) : 0 }, line)));
      lg.appendChild(tx);
      labelG.appendChild(lg);
      terrs.set(t.id, { g: tg, rings, head, label: lg });
    }

    const links = L.links.map((l) => {
      const a = L.markers.get(l.a);
      const b = L.markers.get(l.b);
      const line = s('line', { class: 'hm-link', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      linkG.appendChild(line);
      return { ...l, line };
    });

    const markers = new Map();
    const mk = L.markerK; // the strip draws its markers a little smaller
    for (const t of L.terrs) {
      for (const id of t.markerIds) {
        const f = model.factById.get(id);
        const p = L.markers.get(id);
        const mg = s('g', compact ? { class: 'hm-marker', transform: 'translate(' + p.x + ' ' + p.y + ')' } : {
          class: 'hm-marker', tabindex: 0, role: 'button', 'aria-pressed': 'false',
          transform: 'translate(' + p.x + ' ' + p.y + ')',
          'aria-label': 'Fact on file for ' + t.label + ': ' + f.claim,
        });
        mg.dataset.fact = id;
        if (!compact) {
          mg.appendChild(s('circle', { class: 'hm-hit', r: hitR }));
          mg.appendChild(s('circle', { class: 'hm-sel', r: 13 }));
        }
        const stamp = s('g', { class: 'hm-stamp' });
        const body = stamp.appendChild(s('g', { transform: mk === 1 ? null : 'scale(' + mk + ')' }));
        body.appendChild(s('path', { class: 'hm-halo', d: TRI_HALO }));
        body.appendChild(s('path', { class: 'hm-tri', d: TRI }));
        const flash = s('path', { class: 'hm-flash', d: TRI });
        body.appendChild(flash);
        mg.appendChild(stamp);
        const count = s('text', { class: 'hm-count', x: 9 * mk, y: 4.5, display: L.small ? 'none' : null, ...quiet });
        mg.appendChild(count);
        markerG.appendChild(mg);
        markers.set(id, { g: mg, stamp, flash, count, fact: f });
      }
    }

    // The trail of the selected question, drawn through a mask so it can draw itself dot by dot.
    const maskId = uid + '-mask';
    const mask = s('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: L.W, height: L.H });
    const maskPath = s('path', { class: 'hm-mask-path' });
    mask.appendChild(maskPath);
    defs.appendChild(mask);
    const line = s('path', { class: 'hm-trail-line' });
    // Where a lookalike was set aside: the turn-back at the other company's boundary, and its label.
    const hook = s('path', { class: 'hm-hook' });
    const hookMore = s('path', { class: 'hm-hook is-aside' }); // further companies whose lookalikes were set aside
    const hookLabel = s('text', { class: 'hm-hook-label' });
    nowG.append(line, hook, hookMore, hookLabel);

    // Title block and scale bar, from the run's own numbers.
    if (L.title) {
      const tb = L.title;
      blockG.appendChild(s('path', {
        class: 'hm-rule',
        d: tb.stack ? 'M' + tb.x + ' ' + tb.y + 'H' + (tb.x + tb.w) + 'M' + tb.x + ' ' + (tb.y + tb.h) + 'H' + (tb.x + tb.w)
          : 'M' + tb.x + ' ' + tb.y + 'H' + (tb.x + tb.w) + 'V' + (tb.y + tb.h),
      }));
      for (const l of tb.lines) {
        blockG.appendChild(s('text', { class: 'hm-title-line' + (l.bold ? ' hm-title-name' : '') + (l.flag ? ' hm-title-test' : ''), x: l.x, y: l.y }, l.text));
      }
      for (const row of L.scale.rows) {
        for (const l of row.lines) blockG.appendChild(s('text', { class: 'hm-scale-text', x: L.scale.x, y: l.y }, l.text));
        if (!row.barW) continue;
        const x = L.scale.x;
        const y = row.barY;
        if (row.kind === 'trip') {
          blockG.appendChild(s('rect', { class: 'hm-scale-box', x, y, width: row.barW, height: 5 }));
          const q = row.barW / 4;
          blockG.appendChild(s('path', { class: 'hm-scale-fill', d: 'M' + x + ' ' + y + 'h' + q + 'v5h-' + q + 'zM' + (x + 2 * q) + ' ' + y + 'h' + q + 'v5h-' + q + 'z' }));
        } else {
          blockG.appendChild(s('rect', { class: 'hm-scale-fill', x, y, width: row.barW, height: 5 }));
        }
      }
      if (L.scale.note && L.scale.rows.length) {
        const first = L.scale.rows[0];
        blockG.appendChild(s('text', { class: 'hm-scale-note', x: L.scale.x + L.scale.barMax + 10, y: first.barY + 6 }, L.scale.note));
      }
    }

    // An honest empty sheet: said on the sheet itself whenever nothing is on file at the moment shown.
    const empty = s('text', {
      class: 'hm-empty', x: L.emptyAt.x, y: L.terrs.length ? L.neat.y0 + L.G / 2 + 4.5 : L.emptyAt.y, 'text-anchor': 'middle', ...quiet,
    }, 'Nothing on file yet');
    svg.appendChild(empty);

    sheet.appendChild(svg);
    dom = { svg, terrs, links, markers, line, hook, hookMore, hookLabel, mask, maskPath, maskId, allG, empty, tally, allBuilt: false };
  }

  function buildAllTrails() {
    if (dom.allBuilt) return;
    dom.allBuilt = true;
    for (const step of state.model.steps) {
      const t = trailFor(step.n);
      if (!t || !t.d) continue;
      const p = s('path', { class: 'hm-trail-faint', d: t.d });
      p.dataset.ctx = t.contextId;
      p.dataset.n = String(step.n);
      dom.allG.appendChild(p);
    }
  }

  // ---------- everything that changes with the selection ----------
  function paint() {
    if (state.destroyed || !dom) return;
    const { model, layout: L } = state;
    const n = state.step;
    const step = n != null ? model.stepByN.get(n) : null;
    const anim = state.anim;
    const trail = step ? trailFor(n) : null;
    const asOf = n != null && !state.allTrails;

    // What is on file at this moment of the story.
    let onFile;
    if (!asOf) onFile = new Set(model.facts.map((f) => f.id));
    else if (anim) {
      onFile = new Set(onFileAt(model, n, true).map((f) => f.id));
      for (const id of anim.stamped) onFile.add(id);
    } else onFile = new Set(onFileAt(model, n, false).map((f) => f.id));

    const hit = new Set();
    const refused = new Set();
    const hollow = new Set(trail ? trail.hollow : []);
    if (trail) {
      if (anim) {
        for (const id of anim.hit) hit.add(id);
        if (anim.refused) for (const id of trail.refusedIds) refused.add(id);
      } else {
        for (const e of trail.events) if (e.type === 'hit') hit.add(e.id);
        for (const id of trail.refusedIds) refused.add(id);
      }
    }
    const shown = state.hover || state.pinned;
    const shownFact = shown ? model.factById.get(shown) : null;
    const dim = (ctx) => state.iso != null && ctx !== state.iso;

    for (const [id, m] of dom.markers) {
      const f = m.fact;
      const on = onFile.has(id);
      const c = m.g.classList;
      c.toggle('is-off', !on);
      c.toggle('is-hit', hit.has(id));
      c.toggle('is-refused', refused.has(id));
      c.toggle('is-hollow', hollow.has(id));
      if (!compact) {
        c.toggle('is-pinned', state.pinned === id);
        c.toggle('is-hover', state.hover === id && state.pinned !== id);
        c.toggle('is-dim', dim(f.contextId));
        m.g.setAttribute('tabindex', on ? '0' : '-1');
        m.g.setAttribute('aria-pressed', state.pinned === id ? 'true' : 'false');
        if (on) m.g.removeAttribute('aria-hidden');
        else m.g.setAttribute('aria-hidden', 'true');
      }
      let k = asOf ? reuseCountAt(f, n, !!anim) : f.usedAtSteps.length;
      if (anim && anim.hit.has(id)) k += 1;
      const label = k > 0 ? '×' + k : '';
      if (m.count.textContent !== label) m.count.textContent = label;
    }

    for (const l of dom.links) {
      const c = l.line.classList;
      c.toggle('is-off', !(onFile.has(l.a) && onFile.has(l.b)));
      c.toggle('is-dim', dim(l.contextId));
      c.toggle('is-strong', !!shownFact && (l.a === shownFact.id || l.b === shownFact.id));
    }

    for (const t of L.terrs) {
      const d = dom.terrs.get(t.id);
      const ids = t.markerIds.filter((id) => onFile.has(id));
      const key = t.id + '|' + ids.join(',');
      if (!ringCache.has(key)) ringCache.set(key, contourRings(ids.map((id) => L.markers.get(id)), t.box, L.ringSigma));
      if (d.ringKey !== key) {
        d.ringKey = key;
        const paths = ringCache.get(key);
        d.rings.forEach((p, i) => p.setAttribute('d', paths[i] || ''));
      }
      if (compact) continue;
      const off = dim(t.id);
      d.g.classList.toggle('is-dim', off);
      d.head.classList.toggle('is-dim', off);
      d.label.classList.toggle('is-dim', off);
      d.label.setAttribute('aria-pressed', state.iso === t.id ? 'true' : 'false');
    }

    // The trail of the selected question, and the turn-back where a lookalike was set aside.
    const d = trail && trail.d ? trail.d : '';
    if (dom.line.getAttribute('d') !== d) dom.line.setAttribute('d', d);
    const showHook = !!trail && !!trail.hook && (!anim || anim.refused);
    dom.hook.setAttribute('d', showHook ? trail.hook : '');
    dom.hook.classList.toggle('is-aside', !!trail && !!trail.aside);
    dom.hookMore.setAttribute('d', showHook && trail.hookMore ? trail.hookMore : '');
    const hl = showHook ? trail.hookLabel : null;
    if (hl) {
      dom.hookLabel.setAttribute('x', hl.x);
      dom.hookLabel.setAttribute('y', hl.y);
      dom.hookLabel.setAttribute('text-anchor', hl.anchor);
    }
    const hlText = hl ? hl.text : '';
    if (dom.hookLabel.textContent !== hlText) dom.hookLabel.textContent = hlText;
    const trailDim = !!trail && state.iso != null && trail.contextId !== state.iso && !trail.otherContextIds.includes(state.iso);
    dom.line.classList.toggle('is-dim', trailDim);
    dom.hook.classList.toggle('is-dim', trailDim);
    dom.hookMore.classList.toggle('is-dim', trailDim);
    dom.hookLabel.classList.toggle('is-dim', trailDim);

    dom.empty.setAttribute('display', onFile.size === 0 && !anim ? 'inline' : 'none');

    if (compact) {
      paintTally();
      return;
    }

    if (state.allTrails) buildAllTrails();
    dom.allG.classList.toggle('is-on', state.allTrails);
    if (dom.allBuilt) {
      for (const p of dom.allG.children) {
        p.classList.toggle('is-dim', dim(p.dataset.ctx));
        p.classList.toggle('is-off', n != null && p.dataset.n === String(n));
      }
    }

    for (const btn of qList.querySelectorAll('.hm-q')) btn.setAttribute('aria-pressed', btn.dataset.n === String(n) ? 'true' : 'false');

    paintCaption(step, n, asOf ? onFile.size : null, trail);
    paintPanel(shownFact, !!shownFact && !onFile.has(shownFact.id) ? n : null);
  }

  // The strip's tallies: paid trips to the web so far by each agent. While a trail is being
  // walked, With Habitat's figure goes up at the moment the trail reaches the open web.
  function paintTally() {
    if (!dom || !dom.tally) return;
    const a = state.anim;
    const t = tripsSoFar(state.model, a ? a.n : state.prog.withDone, state.prog.withoutDone);
    const step = a ? state.model.stepByN.get(a.n) : null;
    const withTrips = t.with - (step && step.goesOut && !a.web ? 1 : 0);
    if (dom.tally.with.textContent !== String(withTrips)) dom.tally.with.textContent = String(withTrips);
    if (dom.tally.without.textContent !== String(t.without)) dom.tally.without.textContent = String(t.without);
  }

  let captionKey = '';
  function paintCaption(step, n, onFileCount, trail) {
    const { model } = state;
    const key = [model.id, n, onFileCount, state.allTrails, state.anim ? 'a' : 's'].join('|');
    if (key === captionKey) return;
    captionKey = key;
    capQ.textContent = '';
    capWhy.textContent = '';
    capNote.textContent = '';
    const total = model.facts.length;
    if (n == null) {
      if (!total) capQ.textContent = ''; // the sheet and the panel already say so
      else if (model.steps.length) {
        capQ.textContent = 'This is everything on file at the end of the run. Choose a question to walk its path, or a marker to read the fact and its source.';
      } else capQ.textContent = 'Choose a marker to read the fact and its source.';
      capQ.classList.add('hm-cap-idle');
      return;
    }
    if (n === 0) {
      capQ.textContent = onFileCount ? 'Before the first question: ' + onFileCount + ' of ' + total + ' facts were already on file.'
        : 'Before the first question: nothing on file yet.';
      capQ.classList.add('hm-cap-idle');
      return;
    }
    capQ.classList.remove('hm-cap-idle');
    const q = model.questions.get(n);
    capQ.append(h('span', { class: 'hm-cap-n' }, 'Question ' + n), document.createTextNode(' ' + ((q && q.text) || (step && step.text) || '')));
    if (!step) {
      capWhy.textContent = 'This question has not been run yet.';
      return;
    }
    if (!step.outcome) {
      capWhy.textContent = step.status === 'capped' ? 'Not answered: the agent had reached its spending cap.' : 'Not answered.' + (step.why ? ' ' + step.why : '');
      return;
    }
    const o = OUTCOMES[step.outcome];
    capWhy.appendChild(h('strong', { class: 'hm-tag hm-tag--' + step.outcome }, o.word));
    if (o.sub) capWhy.appendChild(h('span', { class: 'hm-cap-sub' }, ' ' + o.sub + '.'));
    // A research call that made no web search: still paid, but the trail stays on the sheet.
    if (step.noSearch) capWhy.appendChild(h('span', { class: 'hm-cap-sub' }, ' ' + NO_SEARCH[0].toUpperCase() + NO_SEARCH.slice(1) + '.'));
    if (step.why) capWhy.appendChild(document.createTextNode(' ' + step.why));
    if (state.anim) return; // the notes appear once the path has been walked
    const notes = [];
    // A lookalike set aside on a step that memory still answered: said in words too.
    // Lookalikes set aside are said in words too: all of them when memory still answered,
    // the ones beyond the first company when the step's own sentence already names that one.
    if (trail && trail.refusedIds.length && (trail.aside || trail.otherContextIds.length > 1)) {
      const k = trail.refusedIds.length;
      const names = trail.otherContextIds.map((id) => model.contextById.get(id).label);
      notes.push((trail.aside ? 'Also set aside: ' : 'Set aside in all: ') + k + ' ' + plural(k, 'fact', 'facts') + ' on file for ' + listWords(names)
        + ' that ' + plural(k, 'shares', 'share') + ' words with the question. ' + plural(k, 'It', 'They') + ' stayed there.');
    }
    if (onFileCount != null && onFileCount < total) {
      notes.push('The sheet shows what was on file after question ' + n + ': ' + onFileCount + ' of ' + total + ' facts.');
    } else if (state.allTrails) {
      notes.push('Every trail is drawn, so the sheet shows everything on file at the end of the run.');
    }
    capNote.textContent = notes.join(' ');
  }

  // The words above the sheet keep the height of the longest thing they can say about this run at
  // this width, so choosing a question (or a fact) never pushes the sheet down. Call paint() after.
  function reserveCaption() {
    if (compact || !caption.style || typeof caption.getBoundingClientRect !== 'function') return;
    const { model } = state;
    const saved = { anim: state.anim, allTrails: state.allTrails };
    state.anim = null; // the notes are said once a walk is over: measure with them
    state.allTrails = true;
    caption.style.minHeight = '';
    let tallest = 0;
    for (const n of [null, 0, ...model.questionNumbers]) {
      const count = n == null ? null : onFileAt(model, n, false).length;
      captionKey = '';
      paintCaption(n ? model.stepByN.get(n) : null, n, count, n ? trailFor(n) : null);
      tallest = Math.max(tallest, caption.getBoundingClientRect().height || 0);
    }
    state.anim = saved.anim;
    state.allTrails = saved.allTrails;
    captionKey = '';
    if (tallest > 0) caption.style.minHeight = Math.ceil(tallest) + 'px';
  }

  let panelKey = null;
  function paintPanel(f, notYetAt) {
    const key = (f ? f.id : '') + '|' + (state.pinned || '') + '|' + (notYetAt == null ? '' : notYetAt);
    if (key === panelKey) return;
    panelKey = key;
    panel.textContent = '';
    panel.classList.toggle('is-empty', !f);
    panel.appendChild(h('h3', { class: 'hm-h' }, 'Fact on file'));
    if (!f) {
      panel.appendChild(h('p', { class: 'hm-hint' }, state.model.facts.length
        ? 'Choose a marker on the sheet to read the fact, where it came from, and which questions used it.'
        : 'Nothing on file yet.'));
      return;
    }
    const ctx = state.model.contextById.get(f.contextId);
    panel.appendChild(h('p', { class: 'hm-panel-ctx' }, ctx ? ctx.label : f.contextId));
    panel.appendChild(h('p', { class: 'hm-panel-claim' }, f.claim));
    const dl = h('dl', { class: 'hm-panel-dl' });
    const row = (term) => {
      dl.appendChild(h('dt', null, term));
      return dl.appendChild(h('dd'));
    };
    const src = row('Source');
    const title = f.source.title || f.source.domain || 'No title recorded';
    if (f.source.url) src.appendChild(sourceLink(f.source.url, title));
    else src.appendChild(document.createTextNode(title));
    if (f.source.domain) src.appendChild(h('span', { class: 'hm-panel-domain' }, f.source.domain));
    const qref = (n) => {
      const b = h('button', { type: 'button', class: 'hm-qref' }, 'question ' + n);
      b.dataset.n = String(n);
      return b;
    };
    const filed = row('Filed');
    if (f.filedAtStep != null) filed.append(document.createTextNode('by '), qref(f.filedAtStep));
    else filed.textContent = 'before this run started';
    const reused = row('Reused');
    const k = f.usedAtSteps.length;
    if (!k) reused.textContent = 'not in this run';
    else {
      reused.appendChild(document.createTextNode((k === 1 ? 'once' : k + ' times') + ', by '));
      f.usedAtSteps.forEach((n, i) => {
        if (i) reused.appendChild(document.createTextNode(i === k - 1 ? ' and ' : ', '));
        reused.appendChild(qref(n));
      });
    }
    panel.appendChild(dl);
    if (notYetAt != null) {
      panel.appendChild(h('p', { class: 'hm-hint hm-panel-note' }, notYetAt === 0 ? 'Not on file yet before the first question, so it is not on the sheet right now.'
        : 'Not on file yet at question ' + notYetAt + ', so it is not on the sheet right now.'));
    }
    if (state.pinned === f.id) {
      const clear = h('button', { type: 'button', class: 'hm-clear' }, 'Clear');
      clear.dataset.clear = 'fact';
      panel.appendChild(clear);
    }
  }

  // ---------- animation ----------
  function stopAnim() {
    animToken += 1;
    const a = state.anim;
    if (a) {
      cancelAnimationFrame(a.raf);
      clearTimeout(a.timer);
      state.anim = null;
      if (dom) dom.line.removeAttribute('mask');
      a.resolve();
    }
    for (const w of waapi) {
      try { w.cancel(); } catch { /* already finished */ }
    }
    waapi.clear();
  }

  function play(node, frames, timing) {
    if (!node || typeof node.animate !== 'function') return;
    const w = node.animate(frames, timing);
    waapi.add(w);
    const done = () => waapi.delete(w);
    w.onfinish = done;
    w.oncancel = done;
  }

  function fire(e, quiet) {
    const a = state.anim;
    const m = e.id ? dom.markers.get(e.id) : null;
    if (e.type === 'hit') {
      a.hit.add(e.id);
      paint();
      if (m && !quiet) play(m.flash, [{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: compact ? 600 : 900, easing: 'ease-out' });
    } else if (e.type === 'stamp') {
      a.stamped.add(e.id);
      paint();
      if (m && !quiet) play(m.stamp, [{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    } else if (e.type === 'refuse') {
      a.refused = true;
      paint();
    } else if (e.type === 'web') {
      a.web = true;
      paintTally();
    }
  }

  // Start walking a trail: the line is hidden behind its mask and revealed as far as "drawn".
  function begin(n, trail, resolve) {
    const token = ++animToken;
    const a = {
      n, token, hit: new Set(), stamped: new Set(), refused: false, web: false, next: 0, resolve, raf: 0, timer: 0,
      events: trail.events.slice().sort((p, q) => p.at - q.at),
    };
    state.anim = a;
    dom.maskPath.setAttribute('d', trail.d);
    dom.maskPath.setAttribute('stroke-dasharray', trail.length + ' ' + (trail.length + 10));
    dom.maskPath.setAttribute('stroke-dashoffset', String(trail.length));
    dom.line.setAttribute('mask', 'url(#' + dom.maskId + ')');
    paint();
    return a;
  }
  function advance(a, trail, drawn, quiet) {
    dom.maskPath.setAttribute('stroke-dashoffset', String(Math.max(0, trail.length - drawn)));
    while (state.anim === a && a.next < a.events.length && a.events[a.next].at <= drawn + 0.5) {
      a.next += 1;
      fire(a.events[a.next - 1], quiet);
    }
  }

  // How long a walk takes. The strip is quick: about 0.6 s for an answer from memory and never
  // more than 1.5 s for a trip to the web. The full map takes the time to be followed by eye.
  function walkMs(trail) {
    const len = trail.length;
    if (compact) return trail.goesOut ? Math.min(1500, Math.max(900, len / 0.45)) : 600;
    return trail.goesOut ? Math.min(2600, Math.max(1400, len / 0.62)) : Math.max(600, len / 0.5);
  }

  // asProgress: n counts finished questions (0 is before the first), so any whole number up to the last question is a moment of the run.
  function selectStep(n, animate, asProgress) {
    state.held = null;
    stopAnim(); // the walk before this one, if any, is cut short; the new state below includes its end
    const { model } = state;
    const last = model.questionNumbers.length ? model.questionNumbers[model.questionNumbers.length - 1] : 0;
    const valid = n != null && (asProgress ? Number.isInteger(n) && n >= 0 && n <= last : model.stepByN.has(n) || model.questions.has(n));
    if (compact && n != null && !valid) {
      paint(); // not a moment of this run: the strip stays where it is
      return Promise.resolve();
    }
    state.step = valid ? n : null;
    if (compact) state.prog.withDone = state.step;
    const trail = valid && model.stepByN.has(n) ? trailFor(n) : null;
    const visible = sheet.clientWidth > 0 && !(typeof document !== 'undefined' && document.hidden);
    const still = compact ? reduced() : isStatic();
    if (!animate || !trail || !trail.d || still || !visible || typeof requestAnimationFrame !== 'function') {
      paint();
      return Promise.resolve();
    }
    const len = trail.length;
    const duration = walkMs(trail);
    return new Promise((resolve) => {
      const a = begin(n, trail, resolve);
      const token = a.token;
      const finish = () => {
        if (token !== animToken || state.anim !== a) return;
        cancelAnimationFrame(a.raf);
        clearTimeout(a.timer);
        state.anim = null;
        dom.line.removeAttribute('mask');
        paint();
        resolve();
      };
      const t0 = performance.now();
      const frame = (now) => {
        if (token !== animToken) return;
        const p = Math.min(1, Math.max(0, (now - t0) / duration));
        advance(a, trail, len * p, false);
        if (token !== animToken) return;
        if (p < 1) a.raf = requestAnimationFrame(frame);
        else finish();
      };
      a.raf = requestAnimationFrame(frame);
      // If the tab is put in the background the frames stop; still end in the right state.
      a.timer = setTimeout(finish, duration + 700);
    });
  }

  // ---------- selection ----------
  function setPinned(id, fromUser) {
    const next = id != null && state.model.factById.has(String(id)) ? String(id) : null;
    if (next === state.pinned) return;
    state.pinned = next;
    paint();
    // on a phone the fact panel sits under the sheet: bring it up when it is out of view
    if (fromUser && next && state.narrow && typeof panel.getBoundingClientRect === 'function' && typeof window !== 'undefined') {
      const b = panel.getBoundingClientRect();
      if ((b.top > window.innerHeight - 80 || b.bottom < 0) && typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    }
    if (fromUser && typeof opts.onSelectFact === 'function') opts.onSelectFact(next);
  }
  function setIso(id, fromUser) {
    const next = id != null && state.model.contextById.has(String(id)) ? String(id) : null;
    if (next === state.iso) return;
    state.iso = next;
    paint();
    if (fromUser && typeof opts.onSelectContext === 'function') opts.onSelectContext(next);
  }
  function setHover(id) {
    if (id === state.hover) return;
    state.hover = id;
    paint();
  }
  // What a screen reader hears when the visitor chooses a question: its outcome and the reason, once.
  function say(n) {
    const step = n != null ? state.model.stepByN.get(n) : null;
    const o = step && step.outcome ? OUTCOMES[step.outcome] : null;
    sayEl.textContent = n == null ? 'No question chosen. The sheet shows everything on file.'
      : 'Question ' + n + '. ' + (o ? o.word + '. ' + (step.why || '') : step ? 'Not answered.' : 'Not run yet.');
  }
  function userStep(n, toggle) {
    if (toggle && state.step === n && !state.anim) {
      selectStep(null, false);
      say(null);
    } else {
      // a company or a fact chosen earlier gives way when the question walks somewhere else
      const m = state.model;
      const ctx = (m.stepByN.get(n) || m.questions.get(n) || {}).contextId;
      const dropIso = state.iso != null && state.iso !== ctx;
      const dropPin = state.pinned != null && (m.factById.get(state.pinned) || {}).contextId !== ctx;
      if (dropIso) state.iso = null;
      if (dropPin) state.pinned = null;
      selectStep(n, true);
      say(n);
      if (dropPin && typeof opts.onSelectFact === 'function') opts.onSelectFact(null);
      if (dropIso && typeof opts.onSelectContext === 'function') opts.onSelectContext(null);
    }
  }

  // ---------- events ----------
  const markerOf = (e) => (e.target && e.target.closest ? e.target.closest('.hm-marker') : null);
  const labelOf = (e) => (e.target && e.target.closest ? e.target.closest('.hm-label') : null);
  // On a phone the hit areas are 44px across and can overlap: the marker nearest the finger wins.
  function markerAt(e) {
    const direct = markerOf(e);
    if (!direct || !state.narrow || !dom || typeof e.clientX !== 'number' || typeof dom.svg.getBoundingClientRect !== 'function') return direct;
    const box = dom.svg.getBoundingClientRect();
    if (!(box.width > 0)) return direct;
    const k = state.layout.W / box.width;
    const x = (e.clientX - box.left) * k;
    const y = (e.clientY - box.top) * k;
    let best = direct;
    let bestD = Infinity;
    for (const [id, m] of dom.markers) {
      if (m.g.classList.contains('is-off')) continue;
      const p = state.layout.markers.get(id);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = m.g;
      }
    }
    return best;
  }
  function onSheetClick(e) {
    const m = markerAt(e);
    if (m) {
      setPinned(state.pinned === m.dataset.fact ? null : m.dataset.fact, true);
      return;
    }
    const l = labelOf(e);
    if (l) setIso(state.iso === l.dataset.ctx ? null : l.dataset.ctx, true);
  }
  function onSheetKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (!markerOf(e) && !labelOf(e)) return;
    e.preventDefault();
    onSheetClick(e);
  }
  function onOver(e) {
    const m = e.type === 'focusin' ? markerOf(e) : markerAt(e);
    if (m) setHover(m.dataset.fact);
  }
  function onOut(e) {
    const m = markerOf(e);
    if (!m) return;
    const to = e.relatedTarget;
    if (to && m.contains(to)) return;
    // Focus moving from a marker into the fact it shows (its source link) keeps that fact
    // in the panel; clearing it here would remove the link and drop focus to the page.
    if (e.type === 'focusout' && to && panel.contains(to)) return;
    setHover(null);
  }
  function onPanelOut(e) {
    if (state.hover == null) return;
    if (e.relatedTarget && panel.contains(e.relatedTarget)) return;
    setHover(null);
  }
  function onRootClick(e) {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    const q = t.closest('.hm-q, .hm-qref');
    if (q) {
      userStep(Number(q.dataset.n), !q.classList.contains('hm-qref'));
      return;
    }
    if (t.closest('.hm-clear')) setPinned(null, true);
  }
  function onRootKey(e) {
    if (e.key !== 'Escape') return;
    // First the fact and the company, then the question.
    if (state.pinned != null || state.iso != null || state.hover != null) {
      state.hover = null;
      const hadFact = state.pinned != null;
      const hadIso = state.iso != null;
      state.pinned = null;
      state.iso = null;
      paint();
      if (hadFact && typeof opts.onSelectFact === 'function') opts.onSelectFact(null);
      if (hadIso && typeof opts.onSelectContext === 'function') opts.onSelectContext(null);
    } else if (state.step != null) {
      selectStep(null, false);
      say(null);
    }
  }
  function onAll() {
    state.allTrails = allBox.checked;
    paint();
  }
  // The strip has no controls, so it listens for nothing.
  if (!compact) {
    sheet.addEventListener('click', onSheetClick);
    sheet.addEventListener('keydown', onSheetKey);
    sheet.addEventListener('pointerover', onOver);
    sheet.addEventListener('pointerout', onOut);
    sheet.addEventListener('focusin', onOver);
    sheet.addEventListener('focusout', onOut);
    panel.addEventListener('focusout', onPanelOut);
    root.addEventListener('click', onRootClick);
    root.addEventListener('keydown', onRootKey);
    allBox.addEventListener('change', onAll);
  }

  // ---------- size ----------
  let wasStatic = null;
  function applyMode() {
    if (compact) {
      root.classList.toggle('hm--static', reduced());
      return;
    }
    const st = isStatic();
    root.classList.toggle('hm--narrow', state.narrow);
    root.classList.toggle('hm--cols', state.cols);
    root.classList.toggle('hm--static', st);
    if (st !== wasStatic) {
      // The list is the fallback on a phone and under reduced motion: open it there.
      if (st) list.open = true;
      else if (wasStatic) list.open = false;
      wasStatic = st;
      if (st && state.anim) {
        stopAnim();
        paint();
      }
    }
  }
  function measure() {
    if (state.destroyed) return;
    const rw = root.clientWidth;
    const known = rw > 0;
    const width = known ? rw : compact ? 520 : 1100; // not visible yet: assume a desktop column until we can measure
    const narrow = !compact && width < NARROW_BELOW;
    const cols = !compact && width >= COLS_FROM;
    const modeChanged = narrow !== state.narrow || cols !== state.cols;
    state.narrow = narrow;
    state.cols = cols;
    applyMode();
    const sw = known ? sheet.clientWidth : width - 2;
    const sh = compact && known ? sheet.clientHeight || 0 : 0; // the strip fills the box it is given
    if (modeChanged || Math.abs(sw - state.sheetW) >= 1 || Math.abs(sh - state.sheetH) >= 1 || !dom) {
      stopAnim();
      state.sheetW = sw;
      state.sheetH = sh;
      renderSheet();
      reserveCaption();
      panelKey = null;
      captionKey = '';
      paint();
      if (state.held) controller.seek(state.held.n, state.held.fraction);
    }
  }
  let ro = null;
  let roFrame = 0;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(roFrame);
      roFrame = requestAnimationFrame(measure);
    });
    ro.observe(root);
  }
  const onMotion = () => {
    applyMode();
    if (state.anim && reduced()) stopAnim();
    paint();
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', onMotion);

  renderRunParts();

  const whole = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0);
  const controller = {
    showStep(n) {
      if (state.destroyed) return;
      selectStep(n == null ? null : Number(n), false, compact);
    },
    replayStep(n) {
      if (state.destroyed) return Promise.resolve();
      return selectStep(n == null ? null : Number(n), true, compact);
    },
    // The race so far: the sheet as it stood after With Habitat finished question withDone
    // (0: before the first), and how many questions Without Habitat has finished, for its tally.
    setRaceProgress(progress) {
      if (state.destroyed) return;
      const last = state.model.questionNumbers.length ? state.model.questionNumbers[state.model.questionNumbers.length - 1] : 0;
      const withDone = Math.min(last, whole(progress && progress.withDone));
      state.prog.withoutDone = whole(progress && progress.withoutDone);
      // A walk into this very state is already under way: let it finish.
      if (state.anim && !state.held && state.anim.n === withDone) paintTally();
      else if (state.anim || state.step !== withDone || state.held) selectStep(withDone, false, true);
      else {
        state.prog.withDone = withDone;
        paintTally();
      }
    },
    // For tests and stills: hold question n's walk at a fraction of the way (0 to 1). No timers.
    seek(n, fraction) {
      if (state.destroyed) return;
      stopAnim();
      state.held = { n, fraction }; // kept through a re-layout
      const num = Number(n);
      if (compact && !state.model.stepByN.has(num)) {
        state.held = null;
        paint(); // not a question of this run: the strip stays where it is
        return;
      }
      state.step = state.model.stepByN.has(num) ? num : null;
      if (compact) state.prog.withDone = state.step;
      const trail = state.step != null ? trailFor(num) : null;
      if (!trail || !trail.d) {
        paint();
        return;
      }
      const a = begin(num, trail, () => {});
      advance(a, trail, trail.length * Math.min(1, Math.max(0, Number(fraction) || 0)), true);
    },
    isolateContext(id) {
      if (!state.destroyed && !compact) setIso(id, false);
    },
    highlightFact(id) {
      if (!state.destroyed && !compact) setPinned(id, false);
    },
    setRun(next) {
      if (state.destroyed) return;
      stopAnim();
      const keep = { step: state.step, pinned: state.pinned, iso: state.iso };
      state.model = normalizeRun(next);
      const m = state.model;
      // The same run with more in it (a run still being recorded) keeps its territories where they are.
      state.sizeBy = sizeFor(m, state.sizeBy);
      state.held = null;
      if (compact) {
        state.step = 0;
        state.prog = { withDone: 0, withoutDone: 0 };
      } else {
        state.step = keep.step != null && (keep.step === 0 || m.stepByN.has(keep.step) || m.questions.has(keep.step)) ? keep.step : null;
      }
      state.pinned = keep.pinned != null && m.factById.has(keep.pinned) ? keep.pinned : null;
      state.iso = keep.iso != null && m.contextById.has(keep.iso) ? keep.iso : null;
      state.hover = null;
      renderRunParts();
      renderSheet();
      reserveCaption();
      panelKey = null;
      captionKey = '';
      paint();
    },
    destroy() {
      if (state.destroyed) return;
      stopAnim();
      state.destroyed = true;
      if (ro) ro.disconnect();
      cancelAnimationFrame(roFrame);
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMotion);
      root.remove();
      dom = null;
    },
  };
  measure();
  return controller;
}
