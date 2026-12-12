// Habitat demo page (v4). Reads data/index.json and the runs it lists
// (demo/CONTRACT.md) and builds the page around them: the opening, the short
// sections (the problem, how it works, compared with what agents use today,
// why it matters, why insurance), and the
// demo in four steps: choose how to run (live on your key, or a recorded run),
// watch the agents, see the results, ask the brain yourself. The centerpiece
// is window.HabitatBrain (brain3d.js); one instance moves between the opening,
// how it works, the run and ask the brain.
//
// Query parameters, for stills and checks: ?step=1..4 opens a step of the demo;
// with ?step=2, ?at=<question> holds the recorded run at the moment that
// question lands for With Habitat (?at=4 is the wrong-state moment on day one)
// or ?at=end, ?day=2 picks day two, ?play=1 plays; ?step=4&ask=<text> asks the
// brain; ?how=<1..5> picks a step of how it works; ?screen=<section id> scrolls
// there and ?solo=1 shows only that section. On localhost only, ?api= with a
// 127.0.0.1 address sends live mode to a local stub API (lib/live.js, demo/LIVE.md).
import { $, reducedMotion, createAnnouncer } from './js/dom.js';
import { prepare, problems } from './js/model.js';
import { createCenterpiece, createStateMap } from './js/centerpiece.js';
import { fillHeroProof } from './js/hero.js';
import { createHeroAsk, followPointer } from './js/hero-ask.js';
import { createDash } from './js/dash.js';
import { createAsk } from './js/ask.js';
import { createResults } from './js/results.js';
import { createLiveMode, fillRecordedOption } from './js/livemode.js';
import { initStory } from './js/story.js';
import { fillDifferent } from './js/different.js';
import { visibleFactIds, isCarried } from './js/narrate.js';

const params = new URLSearchParams(location.search);
const reduced = reducedMotion();
const announce = createAnnouncer($('announce'));
const body = document.body;

// ---- the centerpiece ------------------------------------------------------------------
const center = createCenterpiece({
  slots: { hero: $('slot-hero'), how: $('slot-how'), run: $('slot-run'), ask: $('slot-ask') },
  reducedMotion: reduced,
});

let recorded = [];   // [{ model, label }]: day one, then day two
let liveDays = [];   // the visitor's own live runs, the same shape
let step = 1;

// ---- loading ------------------------------------------------------------------------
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
    return { model: m, label: isCarried(m) ? 'Day two' : 'Day one' };
  });
}

// ---- the demo's four steps --------------------------------------------------------------
const panels = [1, 2, 3, 4].map((n) => $('p' + n));
// the same four steps in the bar, while the demo is on screen
const barflow = $('flow').cloneNode(true);
barflow.id = 'barflow';
barflow.className = 'flow barflow';
barflow.setAttribute('aria-label', 'Demo steps');
$('bar').insertBefore(barflow, $('bar-try'));

// head: from the "Try the demo" links, step 1 opens at the demo's heading, so the two-agent line and the
// models line above the steps are in view, not scrolled past
function goStep(n, { scroll = true, head = false } = {}) {
  step = n;
  panels.forEach((p, i) => { p.hidden = i + 1 !== n; });
  for (const b of document.querySelectorAll('.flow [data-step]')) {
    const k = Number(b.dataset.step);
    if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('is-done', k < n);
  }
  if (n === 2) { center.moveTo('run'); ensureDash(); }
  if (n === 4) center.moveTo('ask');
  if (dash && n !== 2) dash.closeLedger();
  if (scroll) {
    const target = n === 1 ? (head && document.querySelector('#demo .demo-head')) || $('flow') : panels[n - 1];
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }));
  }
}
for (const b of document.querySelectorAll('.flow [data-step]')) b.addEventListener('click', () => goStep(Number(b.dataset.step)));
for (const a of document.querySelectorAll('a[href="#demo"]')) a.addEventListener('click', (e) => { e.preventDefault(); goStep(step, { head: true }); });

// step 2 with nothing chosen yet: the recorded day one, ready to play
function ensureDash() {
  if (dash && !dash.mode && recorded.length) dash.loadReplay(recorded[0].model);
}

// ---- the run ---------------------------------------------------------------------------
const otherDay = (m) => {
  const i = recorded.findIndex((d) => d.model === m);
  return i < 0 ? null : (recorded[i === 0 ? 1 : 0] || {}).model || null;
};
const dash = createDash({
  center, announce,
  getOther: otherDay,
  onEnded: ({ mode, model, session, notes }) => {
    if (mode === 'replay') results.show('recorded');
    else {
      // livemode names the run ("Today" on yesterday's brain) and says when it is a live first day's day two
      const label = (session && session.dayLabel) || (session && session.set === 'day2' ? 'Day two' : session && session.set === 'quick' ? 'Quick run' : 'Day one');
      const entry = { model, label };
      liveDays = session && session.pairWithLive && liveDays.length ? [liveDays[0], entry] : [entry];
      results.setRuns('live', liveDays, notes);
      ask.setRun(model);
      live.ended({ model, session });
    }
  },
  onResults: () => goStep(3),
  onNext: (action) => {
    if (action.kind === 'day2' && recorded[1]) { dash.loadReplay(recorded[1].model); dash.play(); }
    else if (action.kind === 'live-day2') live.start('day2');
  },
  onBack: () => goStep(1),
  onStop: () => live.stop(),
});

const results = createResults({ onAsk: () => goStep(4) });
const ask = createAsk({
  center,
  getModel: () => ask.model,
  getRuns: () => recorded.map((d) => d.model),
  getLive: () => live.live(),
  onNeedKey: () => { goStep(1); setTimeout(() => $('key').focus({ preventScroll: true }), 500); },
});
const live = createLiveMode({ dash, getRecorded: () => recorded, goStep });

// ---- the recorded option -----------------------------------------------------------------
// Each recorded day's own result, from its run file, with no date (js/livemode.js). The live
// option's default starts from the recorded day one's brain, so it is told the runs are in.
function fillRecorded() {
  fillRecordedOption(recorded);
  live.recordedReady();
}

// In the opening: what the recorded run measured, both days together, from its run files
// (js/hero.js). Only for real recordings; test data never reaches the opening. No date.
function fillProof(days) {
  fillHeroProof({ box: $('hero-proof'), list: $('proof'), cap: $('proof-cap') }, days.map((d) => d.model));
  // ask the brain from the opening: the brain as it stands after the last recorded day, looked up in the
  // browser (js/hero-ask.js); "Try it in the demo" opens step 4 with the same question
  heroAsk.setRun(days[days.length - 1].model, () => (ask.model ? ask.model.run : null));
}
const heroAsk = createHeroAsk({
  box: $('hero-ask'), chips: $('hero-ask-chips'), card: $('hero-card'), center, reduced,
  onTry: (text) => { goStep(4); ask.ask(text); },
});
followPointer({ hero: $('top'), center, reduced });
$('rec-play').addEventListener('click', () => { goStep(2); dash.loadReplay(recorded[0].model); dash.play(); });
$('rec-day2').addEventListener('click', () => { if (!recorded[1]) return; goStep(2); dash.loadReplay(recorded[1].model); dash.play(); });

// ---- where the centerpiece sits, which section the bar marks ------------------------------
const slotIds = { hero: 'slot-hero', how: 'slot-how', run: 'slot-run', ask: 'slot-ask' };
const ratios = new Map();
const io = new IntersectionObserver((entries) => {
  for (const e of entries) ratios.set(e.target.id, e.isIntersecting ? e.intersectionRect.height / Math.max(1, innerHeight) : 0);
  let best = null;
  let bestV = 0.04;
  for (const [name, id] of Object.entries(slotIds)) { const v = ratios.get(id) || 0; if (v > bestV) { bestV = v; best = name; } }
  if (best) center.moveTo(best);
}, { threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
for (const id of Object.values(slotIds)) io.observe($(id));

const secIds = ['problem', 'how', 'why', 'insurance', 'demo'];
const secRatio = new Map();
const io2 = new IntersectionObserver((entries) => {
  for (const e of entries) secRatio.set(e.target.id, e.isIntersecting ? e.intersectionRect.height / Math.max(1, innerHeight) : 0);
  let best = null;
  let bestV = 0.25;
  for (const id of secIds) { const v = secRatio.get(id) || 0; if (v > bestV) { bestV = v; best = id; } }
  for (const a of document.querySelectorAll('#nav a')) { if (a.dataset.sec === best) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
  body.classList.toggle('in-demo', best === 'demo');
}, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
for (const id of secIds) io2.observe($(id));
addEventListener('scroll', () => body.classList.toggle('scrolled', scrollY > 8), { passive: true });
// the bar takes over the demo's step row once that row has scrolled out of view
new IntersectionObserver((es) => { for (const e of es) body.classList.toggle('flow-gone', !e.isIntersecting); }, { rootMargin: '-120px 0px 0px 0px' }).observe($('flow'));

// keys for the replay: Space plays or pauses while the run is on screen
document.addEventListener('keydown', (e) => {
  if (step !== 2 || e.ctrlKey || e.metaKey || e.altKey || dash.mode !== 'replay') return;
  const t = e.target;
  const tag = (t && t.tagName) || '';
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY'].includes(tag) || (t && t.isContentEditable)) return;
  if (e.key === ' ') { e.preventDefault(); dash.toggle(); }
});

// ---- the short sections ---------------------------------------------------------------------
const story = initStory({ center, reduced, howStart: Number(params.get('how')) || 0 });

// ---- boot ------------------------------------------------------------------------------------
function failLoad(err) {
  console.error(err);
  $('rec-prov').textContent = 'The recorded runs could not be loaded on this copy of the page.';
  $('rec-play').disabled = true;
  center.setRun({ run: { contexts: [], facts: [] } }, []);
}

loadRuns().then((days) => {
  recorded = days;
  const test = days.some((d) => d.model.isMock);
  $('teststrip').hidden = !test;
  document.documentElement.classList.toggle('has-strip', test);
  // the opening shows the brain as it stands after the last recorded day
  const last = days[days.length - 1].model;
  center.setRun(last, visibleFactIds(last, last.lanes.with.reachedCount));
  fillRecorded();
  fillProof(days);
  // compared with what agents use today: one figure per approach, from the run files (js/different.js)
  fillDifferent({ section: $('different'), cap: $('diff-cap') }, days.map((d) => d.model));
  // why it matters: the recorded run question by question, and what each day cost (js/story.js)
  story.why(days);
  // why insurance first: the same brain's states as a map, in the brain's own colors
  const map = createStateMap({ box: $('statemap'), figure: $('usmap'), hint: $('map-hint'), model: last, visibleIds: visibleFactIds(last, last.lanes.with.reachedCount), reducedMotion: reduced });
  if (map) center.booted.then((b) => { if (b && typeof b.states === 'function') map.tint(b.states()); });
  results.setRuns('recorded', days);
  ask.setRun(last);

  // query parameters, for stills and tests
  const screen = params.get('screen');
  const solo = params.get('solo') === '1';
  const want = Number(params.get('step')) || 0;
  if (want >= 1 && want <= 4) {
    const dayI = params.get('day') === '2' && days[1] ? 1 : 0;
    if (want === 2) {
      dash.loadReplay(days[dayI].model);
      const at = params.get('at');
      goStep(2, { scroll: false });
      if (at === 'end') dash.skipEnd();
      else if (at && /^\d+$/.test(at)) dash.atStep(Number(at));
      if (params.get('play') === '1') dash.play();
      center.ready.then(() => { if (at === 'end') dash.skipEnd(); else if (at && /^\d+$/.test(at)) dash.atStep(Number(at)); });
    } else goStep(want, { scroll: false });
    if (want === 4 && params.get('ask')) ask.ask(params.get('ask'));
  }
  if (solo && (screen || want)) {
    const keep = screen || 'demo';
    for (const s of document.querySelectorAll('main > section')) if (s.id !== keep && !(keep === 'hero' && s.id === 'top')) s.hidden = true;
    $('foot').hidden = keep !== 'foot';
  }
  const target = screen === 'hero' ? $('top') : screen ? $(screen) : want >= 2 ? panels[want - 1] : want === 1 ? $('demo') : null;
  if (target) requestAnimationFrame(() => requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' })));
}).catch(failLoad);

// for page checks
window.__habitat = {
  get dash() { return dash; }, get models() { return recorded.map((d) => d.model); }, get recorded() { return recorded; },
  get live() { return live; }, get liveDays() { return liveDays; }, get step() { return step; },
  center, results, ask, story, goStep,
};
