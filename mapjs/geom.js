// Small deterministic helpers for the survey map. No DOM in this file.

// FNV-1a over a string: the seed for everything that needs to look
// hand-drawn but must come out the same on every load.
export function hash(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rng(seed) {
  let a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const r1 = (x) => Math.round(x * 10) / 10;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function pointInPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function segPointDist(ax, ay, bx, by, px, py) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distToPoly(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d = segPointDist(poly[j].x, poly[j].y, poly[i].x, poly[i].y, x, y);
    if (d < best) best = d;
  }
  return best;
}

function segsCross(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  return o1 > 0 !== o2 > 0 && o3 > 0 !== o4 > 0;
}

// rect = { x, y, w, h }
export function segHitsRect(a, b, rect) {
  const inside = (p) => p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;
  if (inside(a) || inside(b)) return true;
  const c = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  for (let i = 0; i < 4; i++) if (segsCross(a, b, c[i], c[(i + 1) % 4])) return true;
  return false;
}

// Where the vertical line at x first meets the outline, walking from yFrom toward yTo.
export function verticalCross(poly, x, yFrom, yTo) {
  let best = null;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    if (a.x === b.x) continue;
    if (a.x > x === b.x > x) continue;
    const y = a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
    if (y < Math.min(yFrom, yTo) || y > Math.max(yFrom, yTo)) continue;
    if (best === null || Math.abs(y - yFrom) < Math.abs(best - yFrom)) best = y;
  }
  return best;
}

// The horizontal extent of the outline at height y, or null.
export function horizontalSpan(poly, y) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    if (a.y === b.y) continue;
    if (a.y > y === b.y > y) continue;
    const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return hi > lo ? { lo, hi } : null;
}

// A closed Catmull-Rom curve through pts, as cubic Bezier segments.
// Returns the SVG path and a dense polygon of the same curve.
export function closedCurve(pts, samples = 8) {
  const n = pts.length;
  let d = 'M' + r1(pts[0].x) + ' ' + r1(pts[0].y);
  const poly = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += 'C' + r1(c1.x) + ' ' + r1(c1.y) + ' ' + r1(c2.x) + ' ' + r1(c2.y) + ' ' + r1(p2.x) + ' ' + r1(p2.y);
    for (let s = 0; s < samples; s++) {
      const t = s / samples;
      const u = 1 - t;
      poly.push({
        x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
        y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y,
      });
    }
  }
  return { d: d + 'Z', poly };
}

// Turn waypoints into a polyline with rounded corners. A waypoint with
// { sharp: true } keeps its corner (a trail touches a marker exactly).
// Returns the points, the path, its exact length, and for every waypoint
// the distance along the line at which it is reached.
export function roundedLine(way, radius = 7) {
  const out = [];
  const at = [];
  let len = 0;
  const push = (x, y) => {
    if (out.length) {
      const p = out[out.length - 1];
      const seg = Math.hypot(x - p.x, y - p.y);
      if (seg < 0.01) return;
      len += seg;
    }
    out.push({ x, y });
  };
  for (let i = 0; i < way.length; i++) {
    const p = way[i];
    const prev = way[i - 1];
    const next = way[i + 1];
    if (!prev || !next || p.sharp) {
      push(p.x, p.y);
      at.push(len);
      continue;
    }
    const d1 = Math.hypot(p.x - prev.x, p.y - prev.y);
    const d2 = Math.hypot(next.x - p.x, next.y - p.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.75) {
      push(p.x, p.y);
      at.push(len);
      continue;
    }
    const a = { x: p.x - ((p.x - prev.x) / d1) * r, y: p.y - ((p.y - prev.y) / d1) * r };
    const b = { x: p.x + ((next.x - p.x) / d2) * r, y: p.y + ((next.y - p.y) / d2) * r };
    push(a.x, a.y);
    for (const t of [0.25, 0.5, 0.75]) {
      const u = 1 - t;
      push(u * u * a.x + 2 * u * t * p.x + t * t * b.x, u * u * a.y + 2 * u * t * p.y + t * t * b.y);
      if (t === 0.5) at.push(len);
    }
    push(b.x, b.y);
  }
  let d = '';
  for (let i = 0; i < out.length; i++) d += (i ? 'L' : 'M') + r1(out[i].x) + ' ' + r1(out[i].y);
  return { points: out, d, length: len, at };
}
