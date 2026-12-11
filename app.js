// Habitat demo page (v3). Reads data/index.json and the runs it lists
// (demo/CONTRACT.md), then builds every screen from them: the opening, the
// run dashboard, ask the brain, the results and where this goes. The
// centerpiece is window.HabitatBrain (brain3d.js); one instance moves
// between the opening, the run and the ask screens.
import { $, el, reducedMotion, createAnnouncer } from './js/dom.js';
import { prepare, problems } from './js/model.js';
import { dateLong } from './js/format.js';
import { createCenterpiece } from './js/centerpiece.js';
import { createDash } from './js/dash.js';
import { createAsk } from './js/ask.js';
import { renderResults, renderNext } from './js/results.js';
import { visibleFactIds } from './js/narrate.js';

const params = new URLSearchParams(location.search);
const announce = createAnnouncer($('announce'));
const body = document.body;

// ---- the centerpiece ---------------------------------------------------------------
const center = createCenterpiece({
  slots: { open: $('slot-open'), run: $('slot-run'), ask: $('slot-ask'), next: $('slot-next') },
  reducedMotion: reducedMotion(),
});

let models = [];        // one per day, in index order
let day = 0;
let dash = null;
let ask = null;

// ---- loading -----------------------------------------------------------------------
async function getJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
  return r.json();
}

async function loadRuns() {
  const index = await getJson('data/index.json');
  const entries = (index.runs || []).filter((r) => r && r.file);
  if (!entries.length) throw new Error('The run list is empty.');
  const out = [];
  for (const e of entries.slice(0, 2)) {
    const run = await getJson('data/' + encodeURIComponent(String(e.file).split('/').pop()));
    const bad = problems(run);
    if (bad.length) throw new Error(bad.join(' '));
    out.push({ run, file: e.file });
  }
  // day two carries day one's memory: order by memoryAtStart, empty first
  out.sort((a, b) => (a.run.provenance.memoryAtStart === 'empty' ? 0 : 1) - (b.run.provenance.memoryAtStart === 'empty' ? 0 : 1));
  return out.map((x, i) => {
    const m = prepare(x.run, i > 0 ? out[0].run : undefined);
    m.file = x.file;
    return m;
  });
}

function failLoad(err) {
  console.error(err);
  $('now-line').textContent = 'The recorded runs could not be loaded, so there is nothing to replay. The brain above is empty.';
  $('open-count').textContent = 'The recorded runs could not be loaded';
  for (const id of ['t-play', 't-replay', 't-back', 't-fwd', 't-end']) $(id).disabled = true;
  $('cta-run').disabled = true;
  center.setRun({ run: { contexts: [], facts: [] } }, []);
}

// ---- the run on screen ---------------------------------------------------------------
function showDay(i, { keepScroll = true } = {}) {
  if (!models[i]) return;
  day = i;
  const m = models[i];
  for (const b of document.querySelectorAll('#day-seg button')) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === i));
  // test data or recorded: the strip and the badge
  const test = m.isMock;
  $('teststrip').hidden = !test;
  document.documentElement.classList.toggle('has-strip', test);
  // a test run says so once, in the strip; a recorded run names its date and models in the bar
  const badge = $('run-badge');
  const p = m.run.provenance;
  const models2 = p.models || {};
  badge.hidden = test;
  badge.textContent = test ? '' : 'Recorded ' + dateLong(p.recordedAt) + (models2.research ? ' · ' + [models2.research, models2.helper].filter(Boolean).join(', ') : '');
  const n = m.run.contexts.length;
  $('open-kicker').textContent = 'Insurance claims rules in ' + n + ' states';
  // the opening shows the brain as it stands after the selected run
  const end = visibleFactIds(m, m.lanes.with.reachedCount);
  $('open-count').textContent = 'Company brain · ' + end.length + ' facts on file after ' + (i > 0 ? 'day two' : 'day one');
  center.setRun(m, end);
  dash.load(m);
  ask.setRun(m);
  void keepScroll;
}

// ---- sections: the step indicator and where the centerpiece sits ---------------------
const sections = ['open', 'run', 'ask', 'results', 'next'].map((id) => $(id));
const ratios = new Map();
const io = new IntersectionObserver((entries) => {
  for (const e of entries) ratios.set(e.target.id, e.intersectionRatio * e.boundingClientRect.height / Math.max(1, innerHeight));
  let best = null;
  let bestV = -1;
  for (const s of sections) { const v = ratios.get(s.id) || 0; if (v > bestV) { bestV = v; best = s.id; } }
  for (const a of document.querySelectorAll('#steps a')) {
    if (a.dataset.step === best) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
  }
  const slotOf = ['open', 'run', 'ask', 'next'];
  let host = null;
  let hostV = 0;
  for (const id of slotOf) { const v = ratios.get(id) || 0; if (v > hostV) { hostV = v; host = id; } }
  if (host && hostV > 0.05) center.moveTo(host);
  body.classList.toggle('in-run', (ratios.get('run') || 0) > 0.15);
}, { threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
for (const s of sections) io.observe(s);
addEventListener('scroll', () => body.classList.toggle('scrolled', scrollY > 8), { passive: true });

// ---- controls ------------------------------------------------------------------------
function goRun(andPlay) {
  const run = $('run');
  run.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  if (andPlay && dash) setTimeout(() => { if (!dash.playing) dash.play(); }, 400);
}
$('cta-run').addEventListener('click', () => goRun(true));
for (const b of document.querySelectorAll('#day-seg button')) b.addEventListener('click', () => showDay(Number(b.dataset.day)));

document.addEventListener('keydown', (e) => {
  if (!dash || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  const tag = (t && t.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY';
  if (e.key === ' ' && !onControl) { e.preventDefault(); dash.toggle(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); dash.pause(); dash.stepFwd(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); dash.pause(); dash.stepBack(); }
  else if (e.key === 'r' || e.key === 'R') { dash.restart(); dash.play(); }
  else if (e.key === '1' || e.key === '2' || e.key === '4') dash.setSpeed(Number(e.key));
  else if (e.key === 'd' || e.key === 'D') { if (models.length > 1) showDay(day === 0 ? 1 : 0); }
  else if (e.key === 'Escape') { center.focusFact(null); }
});

// a lobe picked on the centerpiece isolates that state in the ledger
center.on('pick', (x) => {
  if (!dash || !x || x.kind !== 'state') return;
  dash.setFilter(x.id);
  center.focusState(x.id);
});

// ---- boot ----------------------------------------------------------------------------
dash = createDash({ center, announce, onEnd: () => {}, onFilter: () => center.focusState(null), getOther: () => models[day === 0 ? 1 : 0] || null });
ask = createAsk({ center, getModel: () => models[day], getRuns: () => models });

loadRuns().then((ms) => {
  models = ms;
  const wantDay = params.get('day') === '2' && ms.length > 1 ? 1 : 0;
  showDay(wantDay);
  renderResults(models);
  renderNext(models);
  if (models.length < 2) { $('day-seg').hidden = true; }
  // query parameters, for stills and tests
  const cap = parseFloat(params.get('cap'));
  if (Number.isFinite(cap)) dash.setCap(cap);
  const screen = params.get('screen');
  // solo=1 (stills only): show just that screen at the top, so a headless screenshot needs no scrolling
  if (screen && $(screen) && params.get('solo') === '1') for (const sec of sections) if (sec.id !== screen) sec.hidden = true;
  const at = params.get('at');
  if (at === 'end') dash.skipEnd();
  else if (at && /^\d+$/.test(at)) dash.atStep(Number(at));
  if (params.get('play') === '1') dash.play();
  if (screen && $(screen)) {
    requestAnimationFrame(() => { $(screen).scrollIntoView({ block: 'start' }); });
  }
  if (params.get('ask')) {
    $('ask-input').value = params.get('ask');
    $('ask-form').requestSubmit();
  }
  // once the 3D model exists, show the same moment on it
  center.ready.then(() => { if (at === 'end') dash.skipEnd(); else if (at && /^\d+$/.test(at)) dash.atStep(Number(at)); });
}).catch(failLoad);

// for page checks
window.__habitat = { get dash() { return dash; }, get models() { return models; }, center, el };
