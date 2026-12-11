// Where everything sits on the sheet. Pure geometry from the run data and a
// width: same data and width in, same sheet out, on every load.

import {
  hash, rng, clamp, r1, dist, pointInPoly, distToPoly, verticalCross, horizontalSpan, closedCurve,
} from './geom.js';
import { costAndTime, plural } from './model.js';

export const NARROW_BELOW = 640;
export const LABEL_PX = 13;
// The strip sets its names at 12px in the page's own font, which runs narrower than the estimate below.
const COMPACT_LABEL_PX = 10.4;
// Text is laid out before there is a DOM to measure it in, so widths are estimated per glyph
// class. The figures are tuned to bold Arial, the widest font in the fallback stack (measured:
// the estimate runs 0.99 to 1.09 times bold Arial, about 1.2 times Archivo at width 88).
export function textWidth(s, px = 12) {
  let w = 0;
  for (const ch of String(s)) {
    if (" .,:;'!|()[]".includes(ch)) w += 0.3;
    else if ('ijlftr-'.includes(ch)) w += 0.34;
    else if ('mw'.includes(ch)) w += 0.84;
    else if ('MW'.includes(ch)) w += 0.96;
    else if (ch >= 'a' && ch <= 'z') w += 0.57;
    else if (ch >= 'A' && ch <= 'Z') w += 0.71;
    else if ((ch >= '0' && ch <= '9') || ch === '$') w += 0.57;
    else w += 0.7;
  }
  return w * px;
}

function splitLabel(label) {
  const words = label.split(' ');
  if (words.length < 2) return [label];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const score = Math.max(a.length, b.length);
    if (!best || score < best.score) best = { score, lines: [a, b] };
  }
  return best.lines;
}

// Wrap a sentence into lines no wider than max. Two lines are balanced, so no word is left alone.
function wrapText(s, px, max) {
  const words = String(s).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && textWidth(next, px) > max) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length !== 2) return lines;
  // A label and its figure: break after the colon when both halves fit, so the figure stays in one piece.
  const colon = String(s).indexOf(': ');
  if (colon > 0) {
    const head = String(s).slice(0, colon + 1);
    const tail = String(s).slice(colon + 2);
    if (textWidth(head, px) <= max && textWidth(tail, px) <= max) return [head, tail];
  }
  let best = lines;
  let bestGap = Math.abs(lines[0].length - lines[1].length);
  for (let i = 1; i < words.length; i++) {
    const first = words.slice(0, i).join(' ');
    const second = words.slice(i).join(' ');
    if (textWidth(first, px) > max || textWidth(second, px) > max) continue;
    const gap = Math.abs(first.length - second.length);
    if (gap < bestGap) {
      bestGap = gap;
      best = [first, second];
    }
  }
  return best;
}

function scaleRows(model) {
  const rows = [];
  const { trip, lookup } = model.scale;
  const say = (avg) => costAndTime(avg.costUsd, avg.ms);
  if (trip) rows.push({ kind: 'trip', text: 'One trip to the web: ' + say(trip) + ' in this run', ms: trip.ms, count: trip.count });
  if (lookup) rows.push({ kind: 'lookup', text: 'One answer on file: ' + say(lookup), ms: lookup.ms, count: lookup.count });
  return rows;
}

// opts: { narrow, compact, height, sizeBy }
//   compact: the sheet alone, drawn to fill a box of width by opts.height (the race strip).
//   sizeBy: Map of context id to the fact count that territory is sized for. A run that is still
//     growing passes the counts it started with, so territories never re-flow as facts arrive.
export function computeLayout(model, width, opts = {}) {
  const compact = !!opts.compact;
  const W = Math.round(clamp(width || 860, compact ? 240 : 300, 1400));
  const narrow = compact ? false : opts.narrow != null ? !!opts.narrow : W < NARROW_BELOW;
  const n = model.contexts.length;
  const Hc = compact ? Math.round(clamp(opts.height || W * 0.47, 150, 420)) : 0;
  const pad = compact ? (W < 460 ? 4 : 6) : narrow ? 6 : 10;
  // In the strip the margin is wide enough to hold the two tallies beside the turning trails.
  const marginW = compact ? clamp(Math.round(W * 0.2), 84, 116) : narrow ? 44 : clamp(Math.round(W * 0.11), 76, 104);
  // The open ground between rows, where trails run. A wide sheet gets more of it, so the turn-back mark can be large.
  const G = compact ? clamp(Math.round(Hc * 0.1), 20, 30) : narrow ? 28 : W >= 900 ? 44 : 34;
  const edge = compact ? 8 : 14;
  const colGap = compact ? 8 : 14;
  const neat = { x0: pad, y0: pad, x1: W - marginW, y1: 0 };
  const areaX0 = neat.x0 + edge;
  const areaX1 = neat.x1 - (compact ? 16 : 22);
  const areaW = areaX1 - areaX0;
  // The strip draws its markers smaller, and on the smallest boxes leaves the reuse counts off.
  const small = compact && W < 520;
  const markerK = compact ? (small ? 0.72 : 0.85) : 1;
  const sized = (c) => (opts.sizeBy && opts.sizeBy.has(c.id) ? opts.sizeBy.get(c.id) : c.facts.length);

  // ---- the strip along the bottom: title block and scale bar ----
  // Side by side when everything fits on one line each; stacked when it does not.
  // Nothing here is ever cut short: a figure with its unit chopped off would be worse than a taller strip.
  const neatW = neat.x1 - neat.x0;
  const factCount = model.facts.length;
  const onFile = factCount ? factCount + ' ' + plural(factCount, 'fact', 'facts') + ' on file' : 'Nothing on file yet';
  const recorded = model.recorded ? 'recorded ' + model.recorded : '';
  const titleLines = (split) => {
    const t = [{ text: 'Habitat memory', bold: true }];
    if (model.title) t.push({ text: model.title });
    if (split || !recorded) {
      t.push({ text: onFile });
      if (recorded) t.push({ text: recorded[0].toUpperCase() + recorded.slice(1) });
    } else t.push({ text: onFile + ', ' + recorded });
    if (model.mock) t.push({ text: model.kind === 'rehearsal' ? 'Test data from a rehearsal, not the Anthropic API' : 'Test data from a scripted stand-in', flag: true });
    return t;
  };
  const widthOf = (lines) => Math.max(...lines.map((l) => textWidth(l.text, l.bold ? 13 : 12)));
  const rowsOfScale = compact ? [] : scaleRows(model);
  const lineH = 15;
  let titleText = titleLines(false);
  let stack = narrow;
  if (!stack && !compact) {
    const tW = Math.round(widthOf(titleText) + 24);
    if (tW > neatW * 0.5 || (rowsOfScale.length && neatW - tW - 40 < 230)) stack = true;
  }
  if (stack) titleText = titleLines(true);
  let titleH = 13 + titleText.length * lineH;
  let titleW;
  let stripH;
  const scale = { rows: [], note: null };
  if (compact) {
    stripH = 0;
    titleW = 0;
  } else if (stack) {
    titleW = neatW;
    const maxText = titleW - 20;
    // A long run title wraps instead of being cut.
    titleText = titleText.flatMap((l) => wrapText(l.text, l.bold ? 13 : 12, maxText).map((text) => ({ ...l, text })));
    titleH = 13 + titleText.length * lineH;
    let y = titleH + 6;
    for (const row of rowsOfScale) {
      const lines = wrapText(row.text, 12, maxText);
      scale.rows.push({ ...row, lines: lines.map((text, i) => ({ text, dy: y + 12 + i * lineH })), barDy: y + 12 + (lines.length - 1) * lineH + 7 });
      y += lines.length * lineH + 22;
    }
    scale.barMax = clamp(titleW - 20 - 118, 60, 260);
    scale.x = neat.x0 + 10;
    stripH = rowsOfScale.length ? y + 2 : titleH;
  } else {
    titleW = Math.max(190, Math.round(widthOf(titleText) + 24));
    const sx = neat.x0 + titleW + 26;
    const avail = neat.x1 - 14 - sx;
    scale.x = sx;
    scale.barMax = clamp(avail - 124, 60, 260);
    const laid = rowsOfScale.map((row) => ({ row, lines: wrapText(row.text, 12, avail) }));
    const block = laid.reduce((sum, r) => sum + r.lines.length * lineH + 17, 0);
    // Never less than the 76 the sheet's height allows for, so the territories above do not
    // depend on how many lines the strip holds (a run that is still growing gains a line).
    stripH = Math.max(titleH, block + 10, 76);
    let y = (stripH - block) / 2 + 2;
    for (const r of laid) {
      scale.rows.push({ ...r.row, lines: r.lines.map((text, i) => ({ text, dy: y + 11 + i * lineH })), barDy: y + 11 + (r.lines.length - 1) * lineH + 7 });
      y += r.lines.length * lineH + 17;
    }
  }

  // Bars are drawn to time: the longer of the two averages fills the bar.
  const msMax = Math.max(0, ...scale.rows.map((r) => r.ms || 0));
  for (const row of scale.rows) {
    row.barW = msMax && row.ms ? Math.max(2, r1((row.ms / msMax) * scale.barMax)) : 0;
  }
  if (scale.rows.filter((r) => r.barW).length === 2) scale.note = 'Bars drawn to time';

  // ---- rows of territories ----
  let rows = 0;
  if (n > 0) {
    if (narrow) rows = Math.ceil(n / (n <= 2 ? 1 : 2));
    else if (compact) {
      // The strip's box is short: one row or two, whichever gives each territory more usable ground.
      // A row is only an option if every territory in it is wide enough for a name, and a tall thin
      // territory counts for less than a wide one (trails and names run across).
      const ground = (r) => {
        const cols = Math.ceil(n / r);
        const cw = (areaW - colGap * (cols - 1)) / cols;
        const ch = (Hc - pad * 2 - (r + 1) * G) / r;
        if (cw < 104 && r === 1) return -1;
        return Math.min(cw, ch * 2.7) * ch * Math.min(1, cw / ch / 0.9);
      };
      rows = ground(1) > ground(2) ? 1 : 2;
    } else {
      const maxCols = Math.max(1, Math.floor((areaW + colGap) / (172 + colGap)));
      rows = n <= Math.min(3, maxCols) ? Math.ceil(n / maxCols) : Math.max(2, Math.ceil(n / maxCols));
    }
  }
  const perRow = [];
  for (let r = 0; r < rows; r++) perRow.push(Math.floor(n / rows) + (r < n % rows ? 1 : 0));

  const maxFacts = Math.max(0, ...model.contexts.map(sized));
  let H;
  let cellH;
  if (compact) {
    H = Hc;
    cellH = rows ? Math.max(30, (H - pad * 2 - (rows + 1) * G) / rows) : 0;
  } else if (narrow) {
    cellH = rows ? (n <= 2 ? clamp(120 + 9 * maxFacts, 140, 250) : clamp(128 + 14 * maxFacts, 156, 290)) : 0;
    H = pad * 2 + (rows ? rows * cellH + (rows + 1) * G : 150) + stripH;
  } else {
    H = (rows <= 1 ? clamp(Math.round(W * 0.5), 380, 470) : clamp(Math.round(W * 0.68), 450, 620) + (rows - 2) * 200) + Math.max(0, stripH - 76);
    cellH = rows ? (H - pad * 2 - stripH - (rows + 1) * G) / rows : 0;
  }
  neat.y1 = H - pad;
  const stripY = neat.y1 - stripH;

  // The middle of each band of open ground: hy[r] is above row r, hy[rows] below the last.
  const hy = [];
  for (let r = 0; r <= rows; r++) hy.push(neat.y0 + G / 2 + r * (cellH + G));

  // ---- territories ----
  const terrs = [];
  const terr = new Map();
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    const members = model.contexts.slice(idx, idx + perRow[r]);
    idx += perRow[r];
    const raw = members.map((c) => Math.pow(1 + Math.min(sized(c), 14), 0.55));
    const top = Math.max(...raw);
    const weight = raw.map((w) => Math.max(w, top * 0.62));
    const usable = areaW - colGap * (members.length - 1);
    const sum = weight.reduce((a, b) => a + b, 0);
    let widths = weight.map((w) => (usable * w) / sum);
    // Keep any one territory from stretching into a ribbon.
    const cap = cellH * (compact ? 2.7 : 1.95);
    widths = widths.map((w) => Math.min(w, cap));
    if (compact && members.length > 1) {
      // In the strip a territory is also wide enough for its name on one line, where its neighbors can spare the room.
      const need = members.map((c) => Math.min(textWidth(c.label, COMPACT_LABEL_PX) + 40, usable * 0.6));
      const short = widths.map((w, i) => Math.max(0, need[i] - w));
      const spare = widths.map((w, i) => Math.max(0, w - need[i]));
      const want = short.reduce((a, b) => a + b, 0);
      const have = spare.reduce((a, b) => a + b, 0);
      const move = Math.min(want, have);
      if (move > 0) widths = widths.map((w, i) => w + (move * short[i]) / want - (move * spare[i]) / have);
    }
    const used = widths.reduce((a, b) => a + b, 0) + colGap * (members.length - 1);
    let x = areaX0 + (areaW - used) / 2;
    const y = neat.y0 + G + r * (cellH + G);
    members.forEach((c, i) => {
      const cell = { x, y, w: widths[i], h: cellH };
      x += widths[i] + colGap;
      const t = buildTerritory(c, cell, r, narrow, compact, small);
      terrs.push(t);
      terr.set(c.id, t);
    });
  }

  // ---- markers ----
  const markers = new Map();
  for (const t of terrs) placeMarkers(t, model.contextById.get(t.id).facts, markers, narrow, compact, markerK);

  // ---- hairlines between related facts (never across a boundary) ----
  const links = [];
  const seen = new Set();
  for (const f of model.facts) {
    for (const id of f.links) {
      const g = model.factById.get(id);
      if (!g || g.contextId !== f.contextId) continue;
      const key = f.id < g.id ? f.id + '|' + g.id : g.id + '|' + f.id;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ a: f.id, b: g.id, contextId: f.contextId });
    }
  }

  // ---- graticule ticks along the neat line ----
  let ticks = '';
  const nx = Math.max(2, Math.round((neat.x1 - neat.x0) / 92));
  const nyT = Math.max(2, Math.round((neat.y1 - neat.y0) / 92));
  for (let i = 1; i < nx; i++) {
    const x = r1(neat.x0 + ((neat.x1 - neat.x0) * i) / nx);
    ticks += 'M' + x + ' ' + neat.y0 + 'v5M' + x + ' ' + neat.y1 + 'v-5';
  }
  for (let j = 1; j < nyT; j++) {
    const y = r1(neat.y0 + ((neat.y1 - neat.y0) * j) / nyT);
    ticks += 'M' + neat.x0 + ' ' + y + 'h5M' + neat.x1 + ' ' + y + 'h-5';
  }

  const title = compact ? null : {
    x: neat.x0, y: stripY, w: titleW, h: stack ? titleH : stripH, stack,
    lines: titleText.map((l, i) => ({ ...l, x: neat.x0 + 10, y: stripY + 19 + i * lineH })),
  };
  for (const row of scale.rows) {
    for (const l of row.lines) l.y = stripY + l.dy;
    row.barY = stripY + row.barDy;
  }

  return {
    W, H, narrow, compact, small, markerK, G, neat, hy, rows,
    ringSigma: compact ? (small ? 11 : 15) : 20,
    stripY, stripH,
    edgeX: neat.x1 - 10,
    areaX0, areaX1,
    margin: {
      x0: neat.x1, x1: W, w: marginW,
      // Trails turn around in the inner part of the margin; the label runs up the outer edge.
      // In the strip the outer part holds the label and the two tallies, set flat.
      reach: compact ? [0.1, 0.3] : narrow ? [0.26, 0.5] : [0.3, 0.62],
      label: compact ? { x: W - 6, y: neat.y0 + 12, flat: true } : { x: W - (narrow ? 8 : 12), y: neat.y0 + (stripY - neat.y0) / 2 },
      tally: compact ? tallyAt(W - 6, neat.y0 + 18, neat.y1 - 2) : null,
    },
    title, scale,
    terrs, terr, markers, links, ticks,
    emptyAt: { x: (neat.x0 + neat.x1) / 2, y: neat.y0 + (stripY - neat.y0) / 2 },
  };
}

// Where the two tallies sit in the strip's margin: a small caption, then a label and a figure for each agent.
function tallyAt(x, top, bottom) {
  const room = bottom - top;
  const tight = room < 122;
  const block = tight ? 78 : 96;
  const y = top + Math.max(6, (room - block) / 2);
  const num = tight ? 18 : 22;
  const gap = tight ? 17 : 22;
  const rows = [];
  let at = y + 12 + (tight ? 15 : 18);
  for (const key of ['without', 'with']) {
    rows.push({ key, labelY: r1(at), numY: r1(at + gap) });
    at += gap + (tight ? 16 : 20);
  }
  return { x, captionY: r1(y + 10), num, rows };
}

function buildTerritory(ctx, cell, row, narrow, compact, small) {
  const rand = rng('terr:' + ctx.id);
  const cx = cell.x + cell.w / 2 + (rand() - 0.5) * cell.w * 0.03;
  const cy = cell.y + cell.h / 2 + (rand() - 0.5) * cell.h * 0.03;
  const a = (cell.w / 2) * 0.95;
  const b = (cell.h / 2) * 0.95;
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const p3 = rand() * Math.PI * 2;
  const p4 = rand() * Math.PI * 2;
  const K = 20;
  const e = 2.7;
  const pts = [];
  for (let k = 0; k < K; k++) {
    const th = (k / K) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const se = 1 / Math.pow(Math.pow(Math.abs(c / a), e) + Math.pow(Math.abs(s / b), e), 1 / e);
    // A slow wobble for the overall shape and a faster, smaller one so no two edges run alike.
    const wob = 0.5 + 0.5 * (0.46 * Math.sin(2 * th + p1) + 0.28 * Math.sin(3 * th + p2) + 0.16 * Math.sin(5 * th + p3) + 0.1 * Math.sin(8 * th + p4));
    const rr = se * (0.82 + 0.18 * wob);
    pts.push({
      x: clamp(cx + rr * c, cell.x + 1, cell.x + cell.w - 1),
      y: clamp(cy + rr * s, cell.y + 1, cell.y + cell.h - 1),
    });
  }
  const { d, poly } = closedCurve(pts, 8);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const box = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

  // The label sits just inside the top of the region, on one line if it fits.
  const topY = verticalCross(poly, cx, cell.y - 4, cy) ?? minY;
  let label = null;
  const tryLines = [[ctx.label], splitLabel(ctx.label)];
  const labelDrop = compact ? 15 : 21; // from the top of the region to the first baseline
  const labelInset = compact ? 5 : 10;
  const labelPx = compact ? COMPACT_LABEL_PX : LABEL_PX;
  outer: for (const lines of tryLines) {
    const w = Math.max(...lines.map((l) => textWidth(l, labelPx)));
    for (let k = 0; k < 5; k++) {
      const y = topY + labelDrop + k * (compact ? 3 : 5);
      const spanTop = horizontalSpan(poly, y - 8);
      const spanBot = horizontalSpan(poly, y + (lines.length - 1) * (compact ? 14 : 16) + 6);
      if (!spanTop || !spanBot) continue;
      const lo = Math.max(spanTop.lo, spanBot.lo) + labelInset;
      const hi = Math.min(spanTop.hi, spanBot.hi) - labelInset;
      if (hi - lo >= w) {
        const x = clamp(cx, lo + w / 2, hi - w / 2);
        label = { x, y, w, lines };
        break outer;
      }
    }
  }
  if (!label) {
    const lines = splitLabel(ctx.label);
    label = { x: cx, y: topY + labelDrop + 3, w: Math.max(...lines.map((l) => textWidth(l, labelPx))), lines };
  }
  const lineH = compact ? 14 : 16;
  label.box = compact ? { x: label.x - label.w / 2 - 2, y: label.y - 9, w: label.w + 4, h: label.lines.length * lineH }
    : { x: label.x - label.w / 2 - 6, y: label.y - 11, w: label.w + 12, h: label.lines.length * lineH + 4 };

  // The trailhead: where a question about this company starts, on the side away from the open web.
  const thY = cy + (rand() - 0.5) * b * 0.5 + b * 0.12;
  const span = horizontalSpan(poly, thY);
  const trailhead = { x: span ? span.lo : minX, y: thY };

  return {
    id: ctx.id, label: ctx.label, row, cell, cx, cy, a, b, d, poly, box,
    labelAt: label, trailhead, narrow, anchor: { x: cx, y: cy }, markerIds: [],
  };
}

// The count beside a marker needs room to its right, so spacing is wider across than down.
const sep = (p, q) => Math.hypot((p.x - q.x) / 1.4, p.y - q.y);

function placeMarkers(t, facts, markers, narrow, compact, k = 1) {
  if (!facts.length) return;
  const inset = compact ? Math.round(13 * k) : narrow ? 15 : 18;
  const countRoom = compact && k < 0.8 ? 8 : 26 * k; // room to the right of a marker for its reuse count
  const lb = t.labelAt.box;
  const cand = [];
  const step = compact ? 5 : 8;
  let rowN = 0;
  for (let y = t.box.y + inset; y <= t.box.y + t.box.h - inset; y += step, rowN++) {
    for (let x = t.box.x + inset + (rowN % 2 ? step / 2 : 0); x <= t.box.x + t.box.w - inset; x += step) {
      if (!pointInPoly(t.poly, x, y)) continue;
      if (distToPoly(t.poly, x, y) < inset) continue;
      if (!pointInPoly(t.poly, x + countRoom, y) || distToPoly(t.poly, x + countRoom, y) < 5) continue;
      if (x > lb.x - (countRoom + 6) && x < lb.x + lb.w + (compact ? 14 : 12) && y > lb.y - 12 * k && y < lb.y + lb.h + (compact ? 13 * k : 13)) continue;
      if (Math.hypot(x - t.trailhead.x, y - t.trailhead.y) < 26 * k) continue;
      cand.push({ x, y });
    }
  }
  if (!cand.length) cand.push({ x: t.cx, y: t.cy + 10 });
  let ax = 0;
  let ay = 0;
  for (const c of cand) {
    ax += c.x;
    ay += c.y;
  }
  t.anchor = { x: ax / cand.length, y: ay / cand.length };

  const placed = [];
  for (const f of facts) {
    const rand = rng('fact:' + f.id);
    const mates = placed.filter((p) => (f.filedAtStep != null && p.fact.filedAtStep === f.filedAtStep)
      || (f.filedAtStep == null && p.fact.filedAtStep == null && (f.links.includes(p.fact.id) || p.fact.links.includes(f.id))));
    let target;
    if (mates.length) {
      target = { x: mates.reduce((s, p) => s + p.x, 0) / mates.length, y: mates.reduce((s, p) => s + p.y, 0) / mates.length };
    } else if (!placed.length) {
      target = { x: t.anchor.x + (rand() - 0.5) * t.a * 0.5, y: t.anchor.y + (rand() - 0.5) * t.b * 0.3 };
    } else target = t.anchor;
    const steps = mates.length ? [27, 23, 19, 15] : [48, 40, 32, 26, 21, 16];
    let best = null;
    for (const full of steps) {
      const min = full * k;
      for (let i = 0; i < cand.length; i++) {
        const c = cand[i];
        let ok = true;
        for (const p of placed) {
          if (sep(c, p) < min) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        const score = dist(c, target) + (mates.length ? 0.1 * dist(c, t.anchor) : 0) + ((hash(f.id + ':' + i) % 100) / 100) * 4;
        if (!best || score < best.score) best = { score, c };
      }
      if (best) break;
    }
    if (!best) {
      // The territory is full: take the candidate farthest from everything placed.
      let far = -1;
      for (const c of cand) {
        const dmin = Math.min(...placed.map((p) => sep(c, p)));
        if (dmin > far) {
          far = dmin;
          best = { c };
        }
      }
    }
    const pos = { x: best.c.x, y: best.c.y, fact: f };
    placed.push(pos);
    markers.set(f.id, { x: pos.x, y: pos.y, contextId: t.id });
    t.markerIds.push(f.id);
  }
}
