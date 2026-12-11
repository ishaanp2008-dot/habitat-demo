// Contour rings: a smoothed density field over the real marker positions,
// cut at fixed levels with marching squares. More facts close together,
// more levels crossed, more rings. No markers, no rings.

import { r1 } from './geom.js';

export const SIGMA = 20; // px: how far one fact's weight spreads
export const LEVELS = [0.25, 0.7, 1.2, 1.75, 2.35];
const STEP = 6; // px: grid spacing

// points: [{x, y}]; box: { x, y, w, h } (the territory's bounding box).
// sigma: how far one fact's weight spreads; the small race strip passes a smaller figure
// because its markers sit closer together.
// Returns one SVG path per level reached, outermost first.
export function contourRings(points, box, sigma = SIGMA) {
  if (!points.length) return [];
  const spread = sigma > 0 ? sigma : SIGMA;
  const step = Math.max(3, (STEP * spread) / SIGMA);
  const pad = step * 2;
  const x0 = box.x - pad;
  const y0 = box.y - pad;
  const nx = Math.ceil((box.w + pad * 2) / step) + 1;
  const ny = Math.ceil((box.h + pad * 2) / step) + 1;
  const f = new Float32Array(nx * ny);
  const reach2 = spread * spread * 9;
  const k = 1 / (2 * spread * spread);
  let max = 0;
  for (let j = 1; j < ny - 1; j++) {
    const y = y0 + j * step;
    for (let i = 1; i < nx - 1; i++) {
      const x = x0 + i * step;
      let v = 0;
      for (let p = 0; p < points.length; p++) {
        const dx = x - points[p].x;
        const dy = y - points[p].y;
        const d2 = dx * dx + dy * dy;
        if (d2 < reach2) v += Math.exp(-d2 * k);
      }
      f[j * nx + i] = v; // the outermost grid line stays 0, so every ring closes
      if (v > max) max = v;
    }
  }
  const paths = [];
  for (const level of LEVELS) {
    if (max <= level) break;
    const d = traceLevel(f, nx, ny, x0, y0, level, step);
    if (d) paths.push(d);
  }
  return paths;
}

// How many rings a set of points earns (used by tests and the list view).
export function ringCount(points, box) {
  return contourRings(points, box).length;
}

function traceLevel(f, nx, ny, x0, y0, level, STEP) { // STEP: the grid spacing this field was sampled at
  // Edge ids: horizontal edge (i,j)-(i+1,j) -> 2*(j*nx+i); vertical (i,j)-(i,j+1) -> 2*(j*nx+i)+1.
  const pts = new Map();
  const links = new Map();
  const H = (i, j) => 2 * (j * nx + i);
  const V = (i, j) => 2 * (j * nx + i) + 1;
  const point = (id, i, j, horizontal) => {
    if (pts.has(id)) return;
    const a = f[j * nx + i];
    const b = horizontal ? f[j * nx + i + 1] : f[(j + 1) * nx + i];
    const t = (level - a) / (b - a);
    pts.set(id, horizontal
      ? { x: x0 + (i + t) * STEP, y: y0 + j * STEP }
      : { x: x0 + i * STEP, y: y0 + (j + t) * STEP });
  };
  const link = (a, b) => {
    if (!links.has(a)) links.set(a, []);
    if (!links.has(b)) links.set(b, []);
    links.get(a).push(b);
    links.get(b).push(a);
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const tl = f[j * nx + i] > level ? 1 : 0;
      const tr = f[j * nx + i + 1] > level ? 1 : 0;
      const br = f[(j + 1) * nx + i + 1] > level ? 1 : 0;
      const bl = f[(j + 1) * nx + i] > level ? 1 : 0;
      const code = tl * 8 + tr * 4 + br * 2 + bl;
      if (code === 0 || code === 15) continue;
      const T = H(i, j);
      const B = H(i, j + 1);
      const L = V(i, j);
      const R = V(i + 1, j);
      const need = (id) => {
        if (id === T) point(id, i, j, true);
        else if (id === B) point(id, i, j + 1, true);
        else if (id === L) point(id, i, j, false);
        else point(id, i + 1, j, false);
      };
      const seg = (a, b) => {
        need(a);
        need(b);
        link(a, b);
      };
      switch (code) {
        case 1: case 14: seg(L, B); break;
        case 2: case 13: seg(B, R); break;
        case 3: case 12: seg(L, R); break;
        case 4: case 11: seg(T, R); break;
        case 6: case 9: seg(T, B); break;
        case 7: case 8: seg(L, T); break;
        case 5: case 10: {
          const mid = (f[j * nx + i] + f[j * nx + i + 1] + f[(j + 1) * nx + i + 1] + f[(j + 1) * nx + i]) / 4;
          const joined = mid > level;
          if ((code === 5) === joined) { seg(L, T); seg(B, R); } else { seg(L, B); seg(T, R); }
          break;
        }
        default: break;
      }
    }
  }
  const seen = new Set();
  let d = '';
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = -1;
    let cur = start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      loop.push(pts.get(cur));
      const nb = links.get(cur);
      const next = nb[0] !== prev ? nb[0] : nb[1];
      prev = cur;
      cur = next;
    }
    if (loop.length < 4) continue;
    // Smooth closed curve: the traced points act as control points.
    const n = loop.length;
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const m0 = mid(loop[n - 1], loop[0]);
    d += 'M' + r1(m0.x) + ' ' + r1(m0.y);
    for (let i = 0; i < n; i++) {
      const m = mid(loop[i], loop[(i + 1) % n]);
      d += 'Q' + r1(loop[i].x) + ' ' + r1(loop[i].y) + ' ' + r1(m.x) + ' ' + r1(m.y);
    }
    d += 'Z';
  }
  return d;
}
