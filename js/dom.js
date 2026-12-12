// Small DOM helpers. Run text is only ever set with textContent.

export const $ = (id) => document.getElementById(id);

// el('p', { class: 'fine', text: 'hello' }, child, child)
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'class') node.className = value;
    else if (key === 'on') for (const [evt, fn] of Object.entries(value)) node.addEventListener(evt, fn);
    else if (key === 'data') for (const [k, v] of Object.entries(value)) node.dataset[k] = v;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

// Touch the DOM only when the words change (clocks call this every frame).
export function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The transport's icons, drawn as 16px strokes in currentColor.
const ICONS = {
  play: 'M5 3.5v9l7.5-4.5z',
  pause: 'M5 3.5h2v9H5zM9 3.5h2v9H9z',
  back: 'M4 3.5h1.6v9H4zM12 3.5v9L6.4 8z',
  fwd: 'M10.4 3.5H12v9h-1.6zM4 3.5v9L9.6 8z',
  end: 'M2.5 3.5v9L7 8zM7 3.5v9L11.5 8zM11.7 3.5h1.6v9h-1.6z',
  replay: 'M3.5 8a4.5 4.5 0 1 0 1.4-3.3M3.5 3v2.5H6',
  close: 'M4 4l8 8M12 4l-8 8',
  stop: 'M4.5 4.5h7v7h-7z',
  arrow: 'M3 8h9.5M9 4.5 12.5 8 9 11.5',
  check: 'M3.5 8.5l3 3 6-7',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name]);
  const filled = name === 'play' || name === 'pause' || name === 'end' || name === 'back' || name === 'fwd' || name === 'stop';
  p.setAttribute('fill', filled ? 'currentColor' : 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', filled ? '0.6' : '1.5');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

// One polite voice for the whole page; messages that arrive close together are joined.
export function createAnnouncer(node, gapMs = 1600) {
  let waiting = [];
  let timer = 0;
  let last = 0;
  const put = (text) => {
    last = Date.now();
    node.append(el('p', { text }));
    while (node.childElementCount > 3) node.firstElementChild.remove();
  };
  const flush = () => {
    timer = 0;
    if (!waiting.length) return;
    const text = waiting.join(' ');
    waiting = [];
    put(text);
  };
  const say = (text) => {
    if (!text) return;
    waiting.push(text);
    if (timer) return;
    timer = setTimeout(flush, Math.max(0, gapMs - (Date.now() - last)));
  };
  say.final = (text) => {
    clearTimeout(timer);
    timer = 0;
    waiting = [];
    if (text) put(text);
  };
  return say;
}
