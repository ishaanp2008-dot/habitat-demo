// Small DOM helpers. Run text is only ever set with textContent.
import { glyph as drawGlyph } from '../mapjs/symbols.js';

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

// One of the four marks, drawn by the map's own symbol module so the ledger,
// the notes, the legend and the sheet all use one set. Always printed beside
// its words here, so it is hidden from assistive technology.
export function glyph(outcome, opts = {}) {
  const svg = drawGlyph(outcome, { size: opts.size || 16, gap: opts.gap, decorative: true });
  svg.classList.add('glyph');
  return svg;
}

// Touch the DOM only when the words change (clocks call this every frame).
export function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

// A source link, or plain text when the url is not http(s).
export function sourceItem(source, safeUrl) {
  const title = source.title || source.domain || source.url || 'Source';
  const url = safeUrl(source.url);
  const li = el('li');
  if (url) {
    li.append(el('a', { href: url, rel: 'noopener noreferrer', target: '_blank' },
      el('span', { text: title }), el('span', { class: 'sr-only', text: ' (opens in a new tab)' })));
  } else li.append(el('span', { text: title }));
  if (source.domain && source.domain !== title) li.append(el('span', { class: 'src-domain', text: ' ' + source.domain }));
  return li;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function scrollToEl(node, block = 'start') {
  node.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block });
}

// Move keyboard focus without yanking the page; bring the element into view
// only when part of it is off screen or under the test-data banner, which is
// pinned to the bottom of the window.
export function focusQuietly(node) {
  if (!node) return;
  node.focus({ preventScroll: true });
  const under = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--banner-b')) || 0;
  const r = node.getBoundingClientRect();
  const seen = r.top >= 0 && r.bottom <= window.innerHeight - under;
  if (!seen) scrollToEl(node, r.height > window.innerHeight - under ? 'start' : 'nearest');
}

// Explicit roles, because the ledger rows are laid out as grids on a phone
// and some browsers drop table semantics when display changes.
export function tableRoles(table) {
  table.setAttribute('role', 'table');
  for (const g of table.querySelectorAll('thead, tbody')) g.setAttribute('role', 'rowgroup');
  for (const r of table.querySelectorAll('tr')) r.setAttribute('role', 'row');
  for (const h of table.querySelectorAll('thead th')) h.setAttribute('role', 'columnheader');
}

// One polite voice for the whole page. Each message is added as its own
// element, so a screen reader reads every one in order instead of a later
// message replacing an earlier one. Messages that arrive close together are
// joined into one, and a final message drops whatever is still waiting.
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
    const wait = Math.max(0, gapMs - (Date.now() - last));
    timer = setTimeout(flush, wait);
  };
  say.final = (text) => {
    clearTimeout(timer);
    timer = 0;
    waiting = [];
    if (text) put(text);
  };
  return say;
}
