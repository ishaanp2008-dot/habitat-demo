// One question's path across the sheet, built from what the step recorded:
// which facts it used, which it filed, which it had to leave alone, and
// whether it paid for a trip to the open web. Pure geometry, no DOM.
//
// Trails keep to the open ground between rows of territories, so a trail only
// ever crosses the boundary of its own company.

import { clamp, dist, rng, segPointDist, segHitsRect, pointInPoly, verticalCross, roundedLine } from './geom.js';
import { onFileAt } from './model.js';

const CLEARANCE = 9;
const LANE = 5; // half the gap between the lane a trail walks up to a boundary and the lane it walks back
const ASIDE = 'set aside';

// The turn-back: a U with an arrow tip, drawn where a trail was stopped at another company's
// boundary. Large enough to read at a glance; map.js colors it.
function turnBack(layout, T2, m2, h2) {
  const dir = Math.sign(m2.y - layout.hy[h2]) || 1;
  const big = layout.G >= 40; // a wide sheet has the room for a larger mark
  const half = big ? 7 : LANE;
  const xa = m2.x - half;
  const xb = m2.x + half;
  const ya = verticalCross(T2.poly, xa, layout.hy[h2], m2.y);
  const yb = verticalCross(T2.poly, xb, layout.hy[h2], m2.y);
  const edgeY = dir > 0 ? Math.min(ya ?? T2.cell.y, yb ?? T2.cell.y) : Math.max(ya ?? T2.cell.y + T2.cell.h, yb ?? T2.cell.y + T2.cell.h);
  // Each leg stops 5 px short of the boundary where that leg meets it, so on a sloping stretch
  // (a territory's rounded corner) the bottom of the U follows the boundary instead of sitting
  // level with the nearer crossing and leaving the other leg stopped far outside it.
  const stopY = (ya ?? edgeY) - dir * 5;
  const stopYb = (yb ?? edgeY) - dir * 5;
  const nearY = edgeY - dir * 5;
  const back = clamp(Math.abs(nearY - layout.hy[h2]) - 2, 5, big ? 20 : 14);
  const tipY = nearY - dir * back;
  const u = roundedLine([{ x: xa, y: tipY }, { x: xa, y: stopY }, { x: xb, y: stopYb }, { x: xb, y: tipY }], big ? 6 : 4).d;
  const barb = big ? 5 : 3.6;
  const tip = 'M' + (xb - barb) + ' ' + (tipY + dir * barb * 1.15) + 'L' + xb + ' ' + tipY + 'L' + (xb + barb) + ' ' + (tipY + dir * barb * 1.15);
  // The label sits beside the mark, on the side the outbound lane does not use, if there is room.
  const wide = ASIDE.length * (big ? 6.4 : 5.6);
  const left = xa - 8 - wide >= layout.neat.x0 + 4;
  const label = { text: ASIDE, x: left ? xa - 8 : xb + 8, y: nearY - dir * (back / 2) + 4.2, anchor: left ? 'end' : 'start' };
  return { dir, xa, xb, stopY, stopYb, d: u + tip, label };
}

// Which bands of open ground lead from territory T toward a marker in territory T2.
function bandsToward(layout, T, T2, m2, from) {
  const own = [T.row, T.row + 1];
  const other = [T2.row, T2.row + 1];
  const shared = own.filter((h) => other.includes(h));
  if (shared.length) {
    const h = shared.slice().sort((p, q) => Math.abs(layout.hy[p] - m2.y) + Math.abs(layout.hy[p] - from.y)
      - Math.abs(layout.hy[q] - m2.y) - Math.abs(layout.hy[q] - from.y))[0];
    return [h, h];
  }
  return T2.row > T.row ? [T.row + 1, T2.row] : [T.row, T2.row + 1];
}

export function buildTrail(model, layout, step) {
  if (!step || !step.outcome) return null;
  const T = layout.terr.get(step.contextId);
  if (!T) return null;
  const pos = (id) => layout.markers.get(id);
  const mine = (id) => {
    const m = pos(id);
    return m && m.contextId === T.id ? { id, x: m.x, y: m.y } : null;
  };
  const before = new Set(onFileAt(model, step.n, true).map((f) => f.id));
  const after = new Set(onFileAt(model, step.n, false).map((f) => f.id));
  const rand = rng('trail:' + step.n + ':' + T.id);

  // Obstacles are the markers on file by the end of this step, and the label.
  const clear = (terr, a, b, ignore) => {
    for (const id of terr.markerIds) {
      if (!after.has(id) || (ignore && ignore.includes(id))) continue;
      const m = pos(id);
      if (segPointDist(a.x, a.y, b.x, b.y, m.x, m.y) < CLEARANCE) return false;
    }
    return !segHitsRect(a, b, terr.labelAt.box);
  };

  const way = [];
  const events = [];
  const put = (x, y, extra) => {
    way.push({ x, y, ...(extra || {}) });
    return way[way.length - 1];
  };
  const mark = (type, id) => events.push({ type, id, index: way.length - 1 });

  // From a to b inside the territory, with one bend if something is in the way.
  const walk = (a, b, ignore) => {
    if (!clear(T, a, b, ignore)) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const len = dist(a, b) || 1;
      const px = -(b.y - a.y) / len;
      const py = (b.x - a.x) / len;
      for (const off of [14, -14, 26, -26, 40, -40]) {
        const mid = { x: mx + px * off, y: my + py * off };
        if (!pointInPoly(T.poly, mid.x, mid.y)) continue;
        if (clear(T, a, mid, ignore) && clear(T, mid, b, ignore)) {
          put(mid.x, mid.y);
          break;
        }
      }
    }
  };

  // Where to cross this territory's own boundary: which band of open ground, and at what x.
  // "across" keeps the crossing near preferX, so a trail that starts at the trailhead walks
  // over the territory before it leaves instead of slipping out by the nearest edge.
  const gate = (p, preferX, ignore, bands, favor, across) => {
    let best = null;
    for (const h of bands) {
      for (const dx of across ? [0, 16, -16, 32, -32] : [0, 16, -16, 32, -32, 48, -48, 64, -64]) {
        const x = clamp(preferX + dx, T.cell.x + 12, T.cell.x + T.cell.w - 12);
        const q = { x, y: layout.hy[h] };
        const cost = dist(p, q) + (clear(T, p, q, ignore) ? 0 : 500) + Math.abs(dx) * 0.2 + (favor != null && h !== favor ? 400 : 0);
        if (!best || cost < best.cost) best = { cost, h, x };
      }
    }
    return best;
  };
  const ownBands = [T.row, T.row + 1];

  const nearestFirst = (from, list) => {
    const rest = list.slice();
    const out = [];
    let cur = from;
    while (rest.length) {
      let bi = 0;
      for (let i = 1; i < rest.length; i++) if (dist(cur, rest[i]) < dist(cur, rest[bi])) bi = i;
      cur = rest.splice(bi, 1)[0];
      out.push(cur);
    }
    return out;
  };

  let cur = { x: T.trailhead.x, y: T.trailhead.y };
  put(cur.x, cur.y, { sharp: true });

  // 1. What memory supplied.
  const used = step.outcome === 'on_file' || step.outcome === 'half_on_file'
    ? nearestFirst(cur, step.used.map(mine).filter(Boolean)) : [];
  for (const m of used) {
    walk(cur, m, [m.id, cur.id].filter(Boolean));
    put(m.x, m.y, { sharp: true });
    mark('hit', m.id);
    cur = m;
  }

  // Fresh only: memory is skipped on purpose. The trail passes what is on file without stopping.
  const hollow = [];
  if (step.outcome === 'fresh_only') {
    const existing = T.markerIds.filter((id) => before.has(id)).map(mine);
    hollow.push(...existing.map((m) => m.id));
    if (existing.length) {
      const m = nearestFirst({ x: (cur.x + T.anchor.x) / 2, y: (cur.y + T.anchor.y) / 2 }, existing)[0];
      const side = [{ x: m.x, y: m.y + 12 }, { x: m.x, y: m.y - 12 }, { x: m.x - 13, y: m.y }]
        .find((p) => pointInPoly(T.poly, p.x, p.y) && clear(T, cur, p, [m.id])) || { x: m.x, y: m.y + 12 };
      put(side.x, side.y);
      mark('pass', m.id);
      cur = side;
    }
  }

  // 2. A lookalike on file for another company is set aside, whatever the outcome.
  //    Not reused: that is the headline, so the trail walks to the other boundary and is turned
  //    back there. Any other outcome: memory still answered, so only the mark is drawn, at the
  //    boundary the lookalike stayed behind.
  let hook = null;
  let hookLabel = null;
  let aside = false;
  let onBand = null;
  let turnDir = 0;
  let home = null; // after a turn-back: the way home along the band it went out by
  const refusedIds = [];
  let otherContextId = null;
  for (const r of step.refused) {
    const m = pos(r.factId);
    if (m && m.contextId !== T.id && before.has(r.factId) && !refusedIds.includes(r.factId)) refusedIds.push(r.factId);
  }
  const m2 = refusedIds.length ? pos(refusedIds[0]) : null;
  const T2 = m2 ? layout.terr.get(m2.contextId) : null;
  if (T2) {
    otherContextId = T2.id;
    const [h1, h2] = bandsToward(layout, T, T2, m2, cur);
    const turn = turnBack(layout, T2, m2, h2);
    hook = turn.d;
    hookLabel = turn.label;
    if (step.outcome === 'not_reused') {
      const lane = { approach: -LANE * turn.dir, out: 0 };
      const toward = clamp(m2.x, T.cell.x + 12, T.cell.x + T.cell.w - 12);
      const g = gate(cur, (toward + T.cx) / 2, [cur.id].filter(Boolean), [h1]);
      put(g.x, layout.hy[h1] + lane.approach);
      if (h1 !== h2) {
        put(layout.edgeX, layout.hy[h1] + lane.approach);
        put(layout.edgeX, layout.hy[h2] + lane.approach);
      }
      put(turn.xa, layout.hy[h2] + lane.approach);
      put(turn.xa, turn.stopY);
      mark('refuse', refusedIds[0]);
      put(turn.xb, turn.stopYb);
      put(turn.xb, layout.hy[h2] + lane.out);
      onBand = h2;
      turnDir = turn.dir;
      home = { h: h1, way: (h1 !== h2 ? [{ x: layout.edgeX, y: layout.hy[h2] + lane.out }, { x: layout.edgeX, y: layout.hy[h1] + lane.out }] : [])
        .concat([{ x: g.x, y: layout.hy[h1] + lane.out }]) };
    } else aside = true;
  }
  // Lookalikes in further companies were set aside too: the same mark at each of their boundaries.
  let hookMore = '';
  const otherContextIds = T2 ? [T2.id] : [];
  for (const id of refusedIds) {
    const m3 = pos(id);
    if (otherContextIds.includes(m3.contextId)) continue;
    const T3 = layout.terr.get(m3.contextId);
    if (!T3) continue;
    otherContextIds.push(T3.id);
    hookMore += turnBack(layout, T3, m3, bandsToward(layout, T, T3, m3, { x: T.trailhead.x, y: T.trailhead.y })[1]).d;
  }

  // 3. The trip to the open web, and 4. coming back with what was learned.
  const filed = step.filed.map(mine).filter(Boolean);
  if (step.goesOut) {
    let hOut = onBand;
    if (hOut == null) {
      const fromHead = way.length === 1;
      const preferX = fromHead ? T.cx + T.a * 0.42 : cur.x + 26;
      let g = gate(cur, preferX, [cur.id].filter(Boolean), ownBands, null, fromHead);
      // Leave by the band the trail will come back by, so the way out and the way back run side
      // by side instead of closing a loop around a neighboring company (review R2-13).
      if (filed.length) {
        const first = filed.slice().sort((p, q) => q.x - p.x)[0];
        const back = gate(first, first.x + 14, [first.id], ownBands, null);
        const same = gate(cur, preferX, [cur.id].filter(Boolean), [back.h], null, fromHead);
        if (same.cost < 500 || g.cost >= 500) g = same;
      }
      hOut = g.h;
      put(g.x, layout.hy[hOut]);
    }
    const [near, far] = layout.margin.reach;
    const mx = layout.neat.x1 + layout.margin.w * (near + (far - near) * rand());
    if (filed.length) {
      // Come in beside the new marker nearest the web side.
      const first = filed.slice().sort((p, q) => q.x - p.x)[0];
      const gIn = gate(first, first.x + 14, [first.id], ownBands, hOut);
      put(mx, layout.hy[hOut]);
      mark('web');
      if (gIn.h !== hOut && ownBands.includes(hOut)) {
        // The marker can only be reached from the other band. Coming back along that band would
        // outline every company between this one and the margin, so the trail comes back beside
        // its way out and turns down (or up) the open ground on this company's near side.
        // After a turn-back the band holds its approach lane and its mark: come back just outside the approach lane.
        const lane = turnDir ? -turnDir * Math.min(LANE + 4, layout.G / 2 - 1) : 5;
        const x = T.cell.x - 5;
        put(mx, layout.hy[hOut] + lane);
        put(x, layout.hy[hOut] + lane);
        put(x, layout.hy[gIn.h] + 5);
      } else put(mx, layout.hy[gIn.h] + 5);
      put(gIn.x, layout.hy[gIn.h] + 5);
      put(first.x, first.y, { sharp: true });
      mark('stamp', first.id);
      cur = first;
      for (const m of nearestFirst(cur, filed.filter((f) => f.id !== first.id))) {
        walk(cur, m, [m.id, cur.id]);
        put(m.x, m.y, { sharp: true });
        mark('stamp', m.id);
        cur = m;
      }
    } else {
      // Nothing was filed: the answer goes back to where the question started.
      // It comes back by the band it left by (when that band is this company's own), so the way
      // out and the way back never close a loop around a neighboring company (review R2-13).
      const hBack = ownBands.includes(hOut) ? hOut
        : ownBands.slice().sort((p, q) => Math.abs(layout.hy[p] - T.trailhead.y) - Math.abs(layout.hy[q] - T.trailhead.y))[0];
      const lane = hBack === hOut && turnDir ? -turnDir * Math.min(LANE + 4, layout.G / 2 - 1) : 5;
      const x = T.cell.x - 5;
      put(mx, layout.hy[hOut]);
      mark('web');
      put(mx, layout.hy[hBack] + lane);
      put(x, layout.hy[hBack] + lane);
      put(x, T.trailhead.y);
      put(T.trailhead.x, T.trailhead.y, { sharp: true });
    }
  } else {
    // No trip: anything filed came from what was already known (or from a research call that made
    // no web search). After a turn-back the trail first comes home beside its way out, then in by a gate.
    let rest = filed;
    if (home) {
      for (const p of home.way) put(p.x, p.y);
      cur = home.way[home.way.length - 1];
      if (filed.length) {
        const first = nearestFirst(cur, filed)[0];
        put(gate(first, first.x + 14, [first.id], [home.h]).x, layout.hy[home.h]);
        put(first.x, first.y, { sharp: true });
        mark('stamp', first.id);
        cur = first;
        rest = filed.filter((f) => f.id !== first.id);
      }
    }
    for (const m of nearestFirst(cur, rest)) {
      walk(cur, m, [m.id, cur.id].filter(Boolean));
      put(m.x, m.y, { sharp: true });
      mark('stamp', m.id);
      cur = m;
    }
  }

  // A lookalike set aside without a walk to it is known from the first step of the trail.
  const first = aside ? [{ type: 'refuse', id: refusedIds[0], at: 0 }] : [];
  if (way.length < 2) {
    // Nothing to walk to (for example an answer on file with no fact named): stop at the trailhead.
    return { n: step.n, contextId: T.id, otherContextId, otherContextIds, d: '', length: 0, events: first, hook, hookMore, hookLabel, aside, refusedIds, hollow, goesOut: false, end: cur };
  }
  const line = roundedLine(way, 7);
  return {
    n: step.n,
    contextId: T.id,
    otherContextId,
    d: line.d,
    points: line.points,
    length: line.length,
    events: first.concat(events.map((e) => ({ type: e.type, id: e.id, at: line.at[e.index] }))),
    hook,
    hookMore,
    hookLabel,
    aside,
    otherContextIds,
    refusedIds,
    hollow,
    goesOut: !!step.goesOut,
    end: cur,
  };
}
