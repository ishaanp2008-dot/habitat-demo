// The marks: one small drawing for each outcome, in the sheet's own symbol
// language. The map's legend, the ledger rows and the notes all call glyph(),
// so there is exactly one symbol set on the page.
//
//   glyph(outcome, { size, gap, title, decorative }) -> <svg>
//     outcome: 'on_file' | 'half_on_file' | 'went_out' | 'not_reused' | 'fresh_only' | 'unchecked'
//     size: height in CSS px (default 16); the drawing is 2.75 times as wide as it is tall
//     gap: 'model' draws a half-on-file step whose missing piece was written without a web trip
//     title: other words for the <title>; decorative: true hides the drawing from assistive
//       technology (use it when the outcome's words are printed right beside it)
//   mark(kind, { size }) -> <svg> for the other things on the sheet (the map's legend):
//     'boundary' | 'marker' | 'rings' | 'link' | 'head'
//
// No dependencies, no stylesheet needed: ink is currentColor, the accent and the
// paper come from the page's tokens with the spec's values as fallbacks. Colors
// are set through the CSSOM, never a style attribute, so the page's CSP allows it.

const SVG_NS = 'http://www.w3.org/2000/svg';
const VB_W = 44;
const VB_H = 16;
const FLAG = 'var(--flag, #D9421C)';
const PAPER = 'var(--paper, #F1EEE4)';

export const GLYPH_WORDS = {
  on_file: 'On file',
  half_on_file: 'Half on file',
  went_out: 'Went out for it',
  not_reused: 'Not reused',
  fresh_only: 'Went out for it: latest asked, memory skipped',
  unchecked: 'Closest facts on file, not checked',
};

function node(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}

function frame(cls, size) {
  const hgt = Number(size) > 0 ? Number(size) : VB_H;
  return node('svg', {
    class: cls, viewBox: '0 0 ' + VB_W + ' ' + VB_H, width: Math.round(hgt * (VB_W / VB_H) * 100) / 100, height: hgt,
    fill: 'none', stroke: 'currentColor', overflow: 'visible', focusable: 'false',
  });
}

// The pieces. Each one is drawn the way the sheet draws it.
function pen(svg) {
  const add = (tag, attrs) => svg.appendChild(node(tag, attrs));
  const r = (x) => Math.round(x * 100) / 100;
  const tri = (x, y, k) => 'M' + r(x) + ' ' + r(y - 7.2 * k) + 'L' + r(x + 6.4 * k) + ' ' + r(y + 3.9 * k) + 'L' + r(x - 6.4 * k) + ' ' + r(y + 3.9 * k) + 'Z';
  return {
    add,
    // A dotted trail: the map symbol for a footpath. One question's path.
    trail: (d) => add('path', { class: 'hm-g-trail', d, 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '0.1 3.3' }),
    // A survey marker: one fact on file.
    marker: (x, y, k = 0.8) => add('path', { class: 'hm-g-marker', d: tri(x, y, k), fill: 'currentColor', 'stroke-width': 1, 'stroke-linejoin': 'round' }),
    // A marker that was not used: drawn hollow.
    hollow: (x, y, k = 0.8) => {
      const p = add('path', { class: 'hm-g-marker hm-g-marker--hollow', d: tri(x, y, k), 'stroke-width': 1.2, 'stroke-linejoin': 'round' });
      p.style.fill = PAPER;
      return p;
    },
    // The neat line: the edge of the sheet. Past it is the open web.
    border: (x) => add('path', { class: 'hm-g-border', d: 'M' + x + ' 0.5V15.5', 'stroke-width': 1.25 }),
    // A company's boundary: dash-dot.
    bound: (d) => add('path', { class: 'hm-g-bound', d, 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-dasharray': '4.5 2.2 0.6 2.2' }),
    // The turn-back: the one place the accent color is used.
    turn: (d) => {
      const p = add('path', { class: 'hm-g-turn', d, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      p.style.stroke = FLAG;
      return p;
    },
  };
}

const DRAW = {
  // A trail that stops at a marker.
  on_file(p) {
    p.trail('M3 9H29');
    p.marker(36, 9.6);
  },
  // Half and half: memory supplied a marker, the rest came from outside (or, with gap 'model', was written with no trip).
  half_on_file(p, opts) {
    if (opts.gap === 'model') {
      p.trail('M2 9H30');
      p.marker(13, 9.6);
      p.marker(36, 9.6);
      return;
    }
    p.trail('M2 9H42');
    p.marker(14, 9.6);
    p.border(31);
  },
  // A trail that leaves the sheet through the border.
  went_out(p) {
    p.trail('M3 8H42');
    p.border(31);
  },
  // A trail turned back at another company's boundary; the fact stays on its own side.
  not_reused(p) {
    p.bound('M27 0.5V15.5');
    p.trail('M2 4.4H17');
    p.trail('M13 11.6H2');
    p.turn('M17.5 4.4H19.4A3.6 3.6 0 0 1 19.4 11.6H15M17.6 8.8L14.6 11.6L17.6 14.4');
    p.marker(37, 9.6);
  },
  // Memory skipped on purpose: the trail passes what is on file and goes out.
  fresh_only(p) {
    p.trail('M3 12.6H42');
    p.hollow(15, 6.6, 0.62);
    p.border(31);
  },
  // The closest fact on file, with nothing checked: the trail stops short of a hollow marker.
  unchecked(p) {
    p.trail('M3 9H20');
    p.hollow(36, 9.6);
  },
};

export function glyph(outcome, opts = {}) {
  const kind = DRAW[outcome] ? outcome : null;
  const svg = frame('hm-glyph' + (kind ? ' hm-glyph--' + kind : ''), opts.size);
  if (kind) svg.setAttribute('data-outcome', kind);
  const words = typeof opts.title === 'string' && opts.title ? opts.title : kind ? GLYPH_WORDS[kind] : '';
  if (opts.decorative || !words) svg.setAttribute('aria-hidden', 'true');
  else {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', words);
  }
  if (words) svg.appendChild(node('title', {})).textContent = words;
  if (kind) DRAW[kind](pen(svg), opts);
  return svg;
}

const MARKS = {
  boundary(p) {
    p.bound('M2 11C9 3 19 13 28 7.5S38 5.5 42 9');
  },
  marker(p) {
    p.marker(15, 9.6);
    const t = p.add('text', { class: 'hm-g-count', x: 23, y: 12.4, stroke: 'none', fill: 'currentColor', 'font-size': 8.5, 'font-weight': 650 });
    t.textContent = '×2';
  },
  rings(p) {
    for (const [rx, ry, cx] of [[18, 7, 22], [11.5, 4.3, 21.4], [5.4, 2, 20.8]]) {
      const e = p.add('ellipse', { class: 'hm-g-ring', cx, cy: 8, rx, ry, 'stroke-width': 0.8 });
      e.style.stroke = 'var(--moss, #4F6F52)';
    }
  },
  link(p) {
    p.add('path', { class: 'hm-g-link', d: 'M10 9H34', 'stroke-width': 0.6 });
    p.marker(10, 9.6);
    p.marker(34, 9.6);
  },
  head(p) {
    p.trail('M12 8H42');
    const c = p.add('circle', { class: 'hm-g-head', cx: 8, cy: 8, r: 2.6, 'stroke-width': 1.1 });
    c.style.fill = PAPER;
  },
};

// The other things on the sheet, for the map's legend. Always beside their words, so always decorative.
export function mark(kind, opts = {}) {
  const svg = frame('hm-glyph hm-glyph--' + (MARKS[kind] ? kind : 'none'), opts.size);
  svg.setAttribute('aria-hidden', 'true');
  if (MARKS[kind]) MARKS[kind](pen(svg));
  return svg;
}
