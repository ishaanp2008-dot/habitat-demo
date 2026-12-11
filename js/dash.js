// The run dashboard: plays a recorded run on two agent clocks, drives the
// centerpiece with one brain.play(event) per step and agent, and keeps the
// now line, the agent panels, the ledger, the six metrics and the cap in
// step with it. Every number comes from the run file through narrate.js.
import { $, el, setText, clear, icon } from './dom.js';
import { allowedCount, fastForwardFrom, FAST_FORWARD } from './model.js';
import { speedText, plural } from './format.js';
import { abbrOf, hueClass } from './states.js';
import {
  money, moneyTile, cellMoney, clock, cellSecs, secsWords, pctWhole, question, stateLabel, itemOf, kindOf, brainEvent,
  withSentence, withoutSentence, capSentence, endSentence, searchesSoFar, agentStatus, landedChip,
  settingAsideChip, outcomeChip, sourceLine, markOf, metricsAt, visibleFactIds, statesAt,
} from './narrate.js';

const AGENTS = ['without', 'with'];
const BEAT_MS = 1600;
const BEAT_RATE = 0.35;
const CHIP_HOLD = 2400;
const MIN_HOLD = 1800;
const TARGET_PLAY_MS = 38000;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const times = (x) => speedText(x).replace(/x$/, '×');

// The replay rate that makes the default speed take about 38 s of the
// viewer's time, counting the fast-forward and the slow beats.
export function baseFactor(model) {
  const w = model.lanes.with.endMs;
  const wo = model.lanes.without.endMs;
  const from = fastForwardFrom(model, null);
  const plainSim = from === null ? Math.max(w, wo) : from + (wo - from) / FAST_FORWARD;
  const beats = model.lanes.with.items.filter((i) => i.reached && ['exact', 'memory', 'half', 'wrong'].includes(kindOf(i.half))).length;
  const budget = Math.max(16000, TARGET_PLAY_MS - beats * BEAT_MS * (1 - BEAT_RATE));
  const f = plainSim / budget;
  return f >= 1 ? Math.round(f * 2) / 2 : Math.max(0.25, Math.round(f * 4) / 4);
}

export function createDash({ center, announce, onEnd, onFilter }) {
  const ag = {};
  for (const a of AGENTS) {
    const root = $('agent-' + a);
    const q = (k) => root.querySelector('[data-k="' + k + '"]');
    ag[a] = { root, chip: q('chip'), clock: q('clock'), spent: q('spent'), done: q('done'), searches: q('searches'), words: q('words'), alabel: q('alabel'), answer: q('answer'), source: q('source'), outcome: q('outcome'), check: q('check') };
  }
  const nowBox = $('now');
  const nowLine = $('now-line');
  const nowQn = $('now-qn');
  const nowState = $('now-state');
  const nowQtext = $('now-qtext');
  const tRate = $('t-rate');
  const coach = $('coach');
  const ledgerBody = $('ledger-body');
  const ledgerTotal = $('ledger-total');
  const tiles = {};
  for (const t of document.querySelectorAll('#metrics .tile')) tiles[t.dataset.m] = { root: t, v: t.querySelector('[data-v]'), c: t.querySelector('[data-c]') };
  const capBox = $('cap');
  const capRange = $('cap-range');
  const capRead = $('cap-read');
  const capCall = $('cap-call');
  const tickWo = $('tick-wo');
  const tickW = $('tick-w');
  const seeResults = $('see-results');
  const tPlay = $('t-play');
  const transport = $('transport');
  const replaying = $('t-replaying');
  const replayingText = $('t-replaying-text');
  const phoneAnswer = $('phone-answer');
  const noticeRun = $('notice-run');

  $('t-replay').append(icon('replay'));
  $('t-back').append(icon('back'));
  $('t-fwd').append(icon('fwd'));
  $('t-end').append(icon('end'));
  const playIcon = icon('play');
  const pauseIcon = icon('pause');
  tPlay.append(playIcon);

  let m = null;
  let factor = 1;
  let mult = 1;
  let simMs = null;          // null: not started
  let playing = false;
  let ended = false;
  let capUsd = null;         // null: no cap applied
  let capMax = 1;
  let replayN = null;
  let filterState = null;
  let playClock = 0;         // the viewer's time, ms
  let lastFrame = 0;
  let beatUntil = 0;
  let flash = {};            // agent -> { chip, tone, words, until }
  let narr = null;           // { text, tone, n, at }
  let pendingNarr = null;
  let rowsBuilt = [];
  let lastSig = '';
  let shownCoach = new Set();
  let coachTimer = 0;
  let phoneWho = 'with';
  let tweens = {};
  let rafId = 0;

  // ---- loading a run -------------------------------------------------------------

  function load(model) {
    m = model;
    factor = baseFactor(model);
    const totals = AGENTS.map((a) => { const l = model.lanes[a]; return l.reachedCount ? l.items[l.reachedCount - 1].cumUsd : 0; });
    capMax = Math.max(0.01, Math.max(...totals) * 1.1);
    capUsd = null;
    capRange.value = capRange.max;
    tickWo.style.left = (totals[0] / capMax * 100) + '%';
    tickW.style.left = (totals[1] / capMax * 100) + '%';
    tickWo.title = 'Without Habitat spent ' + money(totals[0]);
    tickW.title = 'With Habitat spent ' + money(totals[1]);
    if (model.run.notice) { noticeRun.textContent = model.run.notice; noticeRun.hidden = false; } else noticeRun.hidden = true;
    shownCoach = new Set();
    buildLedger();
    renderCap();
    reset();
  }

  function reset() {
    simMs = null; playing = false; ended = false; replayN = null; beatUntil = 0; flash = {}; narr = null; pendingNarr = null;
    for (const k of Object.keys(tweens)) delete tweens[k];
    hideCoach();
    tiles.saved.root.classList.remove('is-final');
    seeResults.hidden = true;
    center.setVisible(visibleFactIds(m, 0));
    setNarr(introSentence(), 'plain', null, true);
    render(true);
  }

  function introSentence() {
    const n = m.questions.length;
    const carried = /^carried over/.test(String(m.run.provenance.memoryAtStart || ''));
    const facts = visibleFactIds(m, 0).length;
    return carried
      ? 'Day two: ' + n + ' new questions, and the brain starts with the ' + facts + ' facts day one filed. Press play.'
      : 'Two agents get the same ' + n + ' questions. The brain starts empty. Press play.';
  }

  // ---- the ledger ------------------------------------------------------------------

  function buildLedger() {
    clear(ledgerBody);
    rowsBuilt = m.questions.map((q) => {
      const row = el('button', { type: 'button', class: 'lg-row is-empty', role: 'row', 'aria-disabled': 'true', data: { n: q.n } });
      const st = q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
      const cN = el('span', { class: 'c-n', role: 'cell', text: String(q.n) });
      const cSt = el('span', { class: 'c-st ' + (st ? hueClass(st, m.run.contexts) : 'st-other'), role: 'cell' }, el('i', { 'aria-hidden': 'true' }), st ? abbrOf(st) : '—');
      const cQ = el('span', { class: 'c-q', role: 'cell', text: '', title: q.text });
      const cells = {};
      for (const a of AGENTS) {
        cells[a] = { root: el('span', { class: 'c-a', role: 'cell' }), mk: el('i', { class: 'mk', 'aria-hidden': 'true' }), w: el('span', { class: 'w' }), t: el('span', { class: 'v' }), c: el('span', { class: 'v' }) };
        cells[a].root.append(cells[a].mk, cells[a].w, cells[a].t, cells[a].c);
      }
      row.append(cN, cSt, cQ, cells.without.root, cells.with.root);
      row.addEventListener('click', () => { if (row.getAttribute('aria-disabled') !== 'true') replayRow(q.n); });
      ledgerBody.append(row);
      return { n: q.n, row, cQ, cells, st, q, landed: { without: false, with: false } };
    });
    clear(ledgerTotal);
    ledgerTotal.append(el('span', { class: 'c-n' }), el('span', { class: 'c-st' }), el('span', { class: 'c-q', role: 'cell', text: 'Total' }));
    for (const a of AGENTS) ledgerTotal.append(el('span', { class: 'c-a', role: 'cell', data: { a } }, el('i', { class: 'mk', 'aria-hidden': 'true' }), el('span', { class: 'w' }), el('span', { class: 'v' }), el('span', { class: 'v' })));
  }

  function renderLedger(st) {
    // the current row is the question the now line is about
    const curN = replayN !== null ? replayN : narr && narr.n ? narr.n : st.with.phase === 'working' ? st.with.currentN : st.without.phase === 'working' ? st.without.currentN : null;
    const allowed = { without: allowedCount(m.lanes.without, capUsd).allowed, with: allowedCount(m.lanes.with, capUsd).allowed };
    for (const r of rowsBuilt) {
      const idx = m.lanes.with.items.findIndex((i) => i.n === r.n);
      const reached = AGENTS.some((a) => {
        const s = st[a];
        return s.doneCount > idx || (s.phase === 'working' && s.currentN === r.n);
      });
      const landedAny = AGENTS.some((a) => st[a].doneCount > idx);
      setText(r.cQ, reached ? r.q.text : '');
      r.row.classList.toggle('is-empty', !reached);
      r.row.classList.toggle('is-waiting', reached && !landedAny);
      r.row.setAttribute('aria-disabled', landedAny ? 'false' : 'true');
      r.row.classList.toggle('is-current', r.n === curN);
      // past a cap stop: that agent's cell dims; the whole row only when both stopped before it
      r.row.classList.toggle('is-off', capUsd !== null && idx >= allowed.without && idx >= allowed.with);
      r.row.classList.toggle('is-dim', !!filterState && r.st !== filterState);
      for (const a of AGENTS) {
        const c = r.cells[a];
        const landed = st[a].doneCount > idx;
        if (landed && !r.landed[a] && simMs !== null) { r.row.classList.remove('is-new'); void r.row.offsetWidth; r.row.classList.add('is-new'); }
        r.landed[a] = landed;
        c.root.classList.toggle('is-off', capUsd !== null && idx >= allowed[a]);
        if (!landed) {
          c.mk.className = 'mk';
          c.mk.hidden = true;
          setText(c.w, '');
          setText(c.t, ''); setText(c.c, '');
          continue;
        }
        const it = itemOf(m, a, r.n);
        const mk = markOf(m, a, r.n) || { mark: 'none', words: '' };
        c.mk.hidden = false;
        c.mk.className = 'mk ' + ({ web: 'mk-web', brain: 'mk-brain', half: 'mk-half', warn: 'mk-warnout' }[mk.mark] || '');
        setText(c.w, mk.words);
        c.w.title = mk.words;
        setText(c.t, cellSecs(it.ms));
        setText(c.c, cellMoney(it.costUsd));
      }
    }
    // the total row, once both lanes are over
    const over = AGENTS.every((a) => st[a].phase === 'done' || st[a].phase === 'capped');
    ledgerTotal.classList.toggle('is-empty', !over);
    for (const a of AGENTS) {
      const cell = ledgerTotal.querySelector('[data-a="' + a + '"]');
      const vs = cell.querySelectorAll('.v');
      setText(vs[0], over ? cellSecs(st[a].clockMs) : '');
      setText(vs[1], over ? cellMoney(st[a].spentUsd) : '');
    }
  }

  // ---- the metrics -----------------------------------------------------------------

  function tween(key, node, to, fmt) {
    const t = tweens[key];
    const from = t ? t.cur : to;
    if (t && t.to === to) return;
    tweens[key] = { from, to, cur: from, t0: performance.now(), node, fmt };
    if (from === to) setText(node, fmt(to));
  }
  function stepTweens(now) {
    for (const k of Object.keys(tweens)) {
      const t = tweens[k];
      const p = Math.min(1, (now - t.t0) / 420);
      const e = 1 - Math.pow(1 - p, 4);
      t.cur = t.from + (t.to - t.from) * e;
      setText(t.node, t.fmt(p >= 1 ? t.to : t.cur));
    }
  }
  function flashTile(name, hue) {
    const t = tiles[name];
    if (!t) return;
    t.root.dataset.flash = hue;
    t.root.classList.add('is-flash');
    requestAnimationFrame(() => requestAnimationFrame(() => t.root.classList.remove('is-flash')));
  }

  function renderMetrics(st) {
    const x = metricsAt(m, st);
    tween('saved', tiles.saved.v, x.savedUsd, moneyTile);
    setText(tiles.saved.c, x.compared === 0 ? 'nothing compared yet'
      : x.savedUsd < 0 ? 'cost more so far'
        : pctWhole(x.savedPct) + ' less than without' + (x.compared < x.total ? ' · ' + x.compared + ' of ' + x.total + ' compared' : ''));
    // signed, like money saved: a slower start shows as a minus, never as 0:00.0
    tween('time', tiles.time.v, x.savedMs, (v) => (v < -50 ? '−' : '') + clock(Math.abs(v)));
    setText(tiles.time.c, x.compared === 0 ? 'nothing compared yet' : x.savedMs < 0 ? 'slower so far' : pctWhole(x.fasterPct) + ' faster');
    setText(tiles.brain.v, x.fromBrain + '/' + x.total);
    setText(tiles.brain.c, x.withDone === 0 ? 'none answered yet' : x.onFile + ' on file' + (x.half ? ', ' + x.half + ' half' : ''));
    tween('facts', tiles.facts.v, x.facts, (v) => String(Math.round(v)));
    if (!(tiles.facts.until > playClock)) setText(tiles.facts.c, x.factStates + ' ' + plural(x.factStates, 'state', 'states'));
    tween('aside', tiles.aside.v, x.setAside, (v) => String(Math.round(v)));
    tiles.aside.root.classList.toggle('has-aside', x.setAside > 0);
    setText(tiles.aside.c, x.setAsideCaption);
    const pair = tiles.perq.v;
    if (!pair.firstChild) {
      for (const a of AGENTS) pair.append(el('span', {}, el('i', { class: 'mk ' + (a === 'with' ? 'mk-brain' : 'mk-web'), 'aria-hidden': 'true' }), el('em', { text: a === 'with' ? 'With' : 'Without' }), el('b', { class: 'num', data: { a } })));
    }
    for (const a of AGENTS) {
      const b = pair.querySelector('[data-a="' + a + '"]');
      setText(b, x.perQ[a] === null ? '—' : moneyTile(x.perQ[a]));
    }
    setText(tiles.perq.c, 'average so far');
    return x;
  }

  // ---- the cap ---------------------------------------------------------------------

  function setCap(usd) {
    capUsd = isNum(usd) ? Math.max(0, usd) : null;
    if (capUsd !== null) capRange.value = String(Math.round(Math.min(1, capUsd / capMax) * 1000));
    renderCap();
    if (simMs !== null) render(true);
    else render(true);
  }
  capRange.addEventListener('input', () => {
    const v = Number(capRange.value);
    capUsd = v >= 1000 ? null : Math.round(v / 1000 * capMax * 1000) / 1000;
    renderCap();
    render(true);
  });
  function renderCap() {
    const shown = capUsd === null ? capMax : capUsd;
    setText(capRead, '$' + shown.toFixed(2));
    const stops = AGENTS.map((a) => ({ a, ...allowedCount(m.lanes[a], capUsd) }));
    const binding = stops.filter((s) => s.byAppliedCap);
    capBox.classList.toggle('is-binding', binding.length > 0);
    tickWo.classList.toggle('is-binding', stops[0].byAppliedCap);
    tickW.classList.toggle('is-binding', stops[1].byAppliedCap);
    if (binding.length) {
      const total = m.questions.length;
      const said = (s) => (s.a === 'with' ? 'With Habitat' : 'Without Habitat') + (s.byAppliedCap ? ' stops at Q' + (m.lanes[s.a].items[s.allowed] ? m.lanes[s.a].items[s.allowed].n : s.allowed + 1) : ' finishes all ' + total);
      setText(capCall, said(stops[0]) + '. ' + said(stops[1]) + '.');
    } else setText(capCall, '');
  }

  // ---- narration -------------------------------------------------------------------

  function setNarr(text, tone, n, force) {
    if (!text) return;
    if (narr && narr.text === text) return;
    if (!force && narr && playClock - narr.at < MIN_HOLD) { pendingNarr = { text, tone, n }; return; }
    pendingNarr = null;
    narr = { text, tone, n, at: playClock };
    nowLine.classList.add('is-swapping');
    setTimeout(() => {
      setText(nowLine, narr.text);
      nowLine.classList.remove('is-swapping');
      nowBox.classList.toggle('is-warn', narr.tone === 'warn');
      if (announce && simMs !== null) announce(narr.text);
    }, force ? 0 : 180);
    renderQuestion(n);
  }
  function renderQuestion(n) {
    const q = n ? question(m, n) : null;
    setText(nowQn, q ? 'Q' + q.n + ' of ' + m.questions.length : m.questions.length + ' questions');
    const st = q && q.contextId && q.contextId !== 'unlisted' ? q.contextId : null;
    nowState.hidden = !st;
    if (st) {
      nowState.className = 'chip chip-state ' + hueClass(st, m.run.contexts);
      setText(nowState.lastElementChild, stateLabel(m, st));
    }
    setText(nowQtext, q ? q.text : stateList());
  }
  function stateList() {
    return 'Insurance claims rules in ' + m.run.contexts.map((c) => c.label).join(', ') + '.';
  }

  // The sentence for the moment the viewer jumped to (no history needed).
  function narrationAt(st) {
    if (simMs === null) return { text: introSentence(), tone: 'plain', n: null };
    if (isOver(st)) { const e = endSentence(m, capUsd); return { ...e, n: null }; }
    for (const a of AGENTS) {
      if (st[a].phase === 'capped' && st[a].stopKind === 'applied' && lastStopShown !== a + st[a].stopAfterN) {
        lastStopShown = a + st[a].stopAfterN;
        return { ...capSentence(m, a, st[a].stopAfterN, capUsd), n: st[a].stopAfterN + 1 };
      }
    }
    if (st.with.phase === 'working') { const s = withSentence(m, st.with.currentN); return { ...s, n: st.with.currentN }; }
    if (st.without.phase === 'working') {
      const left = st.without.total - st.without.doneCount;
      if (st.with.phase === 'done' && boostNow(st) > 1) {
        return { text: 'With Habitat is done. Without Habitat still has ' + left + ' ' + plural(left, 'question', 'questions') + ' to research, so the replay fast-forwards.', tone: 'plain', n: st.without.currentN };
      }
      const s = withoutSentence(m, st.without.currentN, searchesSoFar(m.lanes.without, st.without.doneCount, true));
      return { ...s, n: st.without.currentN };
    }
    return { text: '', tone: 'plain', n: null };
  }
  let lastStopShown = '';

  // ---- the per-frame view ------------------------------------------------------------

  function isOver(st) {
    return AGENTS.every((a) => st[a].phase === 'done' || st[a].phase === 'capped');
  }
  function boostNow(st) {
    const from = fastForwardFrom(m, capUsd);
    return from !== null && simMs !== null && simMs >= from && st.without.phase === 'working' ? FAST_FORWARD : 1;
  }

  function render(full) {
    if (!m) return;
    const st = statesAt(m, simMs, capUsd);
    // agent panels
    for (const a of AGENTS) renderAgent(a, st);
    renderPhoneAnswer(st);
    // ledger, metrics: only when something landed or changed
    const sig = [simMs === null ? 'x' : '', st.without.doneCount, st.with.doneCount, st.without.currentN, st.with.currentN, st.without.phase, st.with.phase, capUsd, replayN, filterState].join('|');
    if (full || sig !== lastSig) {
      lastSig = sig;
      renderLedger(st);
      const x = renderMetrics(st);
    }
    renderRate(st);
    // transport
    tPlay.replaceChildren(playing ? pauseIcon : playIcon);
    tPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    transport.classList.toggle('is-replaying', replayN !== null);
    replaying.hidden = replayN === null;
    if (replayN !== null) setText(replayingText, 'Replaying Q' + replayN);
    $('t-back').disabled = simMs === null || simMs <= 0;
    $('t-fwd').disabled = ended;
    $('t-end').disabled = ended;
    return st;
  }

  function renderRate(st) {
    const rate = factor * mult;
    const ff = simMs !== null && boostNow(st) > 1;
    setText(tRate, ff ? times(rate * FAST_FORWARD) + ' fast-forward' : times(rate) + ' real time');
    tRate.classList.toggle('is-ff', ff);
    tRate.title = 'The replay runs ' + times(rate) + ' faster than the recording. The clocks show the recorded seconds.';
  }

  function renderAgent(a, st) {
    const v = ag[a];
    const s = st[a];
    const lane = m.lanes[a];
    const rn = replayN;
    if (rn !== null) {
      const it = itemOf(m, a, rn);
      const idx = lane.items.findIndex((i) => i.n === rn);
      setText(v.clock, clock(it && it.reached ? it.ms : 0));
      setText(v.spent, money(it && it.reached ? it.costUsd : 0));
      setText(v.done, 'Q' + rn);
      setText(v.searches, String(it && it.reached ? Math.max(0, it.half.searches || 0) : 0));
      const ch = a === 'with' ? (landedChip(m, rn) || (kindOf(it && it.half) === 'wrong' ? settingAsideChip(m, rn) : null)) : null;
      const out = a === 'with' ? outcomeChip(m, rn) : { text: 'Went to the web', tone: 'web' };
      setChip(v.chip, 'Replaying Q' + rn, '');
      setText(v.words, ch ? ch.words : (it && it.reached ? (a === 'with' ? (withSentence(m, rn) || {}).text || '' : 'Researched it on the web in ' + secsWords(it.ms) + '.') : ''));
      renderAnswer(v, a, it && it.reached ? rn : null, idx >= 0);
      void out;
      return;
    }
    setText(v.clock, clock(s.clockMs));
    setText(v.spent, money(s.spentUsd));
    setText(v.done, s.doneCount + '/' + s.total);
    setText(v.searches, String(searchesSoFar(lane, s.doneCount, false)));
    let status = agentStatus(m, a, s);
    const f = flash[a];
    if (f && f.until > playClock && s.phase !== 'capped') status = f;
    setChip(v.chip, status.chip, status.tone);
    setText(v.words, status.words);
    v.root.classList.toggle('is-stopped', s.phase === 'capped');
    const lastN = s.doneCount > 0 ? lane.items[s.doneCount - 1].n : null;
    renderAnswer(v, a, lastN, true);
  }

  function setChip(node, text, tone) {
    setText(node, text);
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
  }

  function renderAnswer(v, a, n, _known) {
    const key = a + ':' + n + ':' + (replayN || '');
    if (v.answer.dataset.key === key) return;
    v.answer.dataset.key = key;
    if (n === null) {
      setText(v.alabel, 'Answer');
      setText(v.answer, a === 'with' ? 'Its first answer lands here, with its source.' : 'Its first answer lands here, with its source.');
      v.answer.classList.add('is-empty');
      setText(v.source, '');
      if (v.outcome) { clear(v.outcome); setText(v.check, ''); }
      return;
    }
    const it = itemOf(m, a, n);
    const h = it.half || {};
    setText(v.alabel, 'Answer to Q' + n);
    v.answer.classList.remove('is-empty');
    setText(v.answer, h.answer || (h.note || 'No answer recorded.'));
    v.answer.classList.toggle('is-short', String(h.answer || '').length < 160);
    clear(v.source);
    const s = sourceLine(h);
    if (s) {
      v.source.append(el('b', { text: s.domain }), s.more > 0 ? ' +' + s.more : '', el('span', { class: 'basis', text: ' · ' + s.basis }));
      v.source.title = s.basis + ': ' + (h.sources || []).map((x) => x.domain || x.title).join(', ');
    }
    if (v.outcome) {
      clear(v.outcome);
      const oc = outcomeChip(m, n);
      if (oc) v.outcome.append(el('span', { class: 'chip', data: { tone: oc.tone }, text: oc.text }));
      const step = m.stepByN.get(n);
      const chk = step && step.check;
      setText(v.check, chk && (chk.agrees === true || chk.agrees === false) ? 'Checked against fresh research: ' + (chk.agrees ? 'agrees' : 'did not match') : '');
    }
  }

  function renderPhoneAnswer(st) {
    if (!phoneAnswer) return;
    const a = phoneWho;
    const lane = m.lanes[a];
    const n = replayN !== null ? replayN : st[a].doneCount > 0 ? lane.items[st[a].doneCount - 1].n : null;
    const key = a + ':' + n;
    if (phoneAnswer.dataset.key === key) return;
    phoneAnswer.dataset.key = key;
    clear(phoneAnswer);
    const it = n !== null ? itemOf(m, a, n) : null;
    phoneAnswer.append(el('p', { class: 'mlabel', text: n !== null ? 'Answer to Q' + n : 'Answer' }));
    phoneAnswer.append(el('p', { class: 'answer' + (it ? '' : ' is-empty'), text: it ? (it.half.answer || 'No answer recorded.') : 'The first answer lands here, with its source.' }));
    if (it) {
      const s = sourceLine(it.half);
      if (s) phoneAnswer.append(el('p', { class: 'source' }, el('b', { text: s.domain }), el('span', { class: 'basis', text: ' · ' + s.basis })));
      if (a === 'with') { const oc = outcomeChip(m, n); if (oc) phoneAnswer.append(el('p', {}, el('span', { class: 'chip', data: { tone: oc.tone }, text: oc.text }))); }
    }
    if (m.run.notice) phoneAnswer.append(el('p', { class: 'pa-notice', text: m.run.notice }));
  }

  // ---- the clock -------------------------------------------------------------------

  function startEvents(prev, next) {
    // items whose start falls in (prev, next]: one brain.play per agent and step
    const rateNow = factor * mult;
    for (const a of AGENTS) {
      const { allowed } = allowedCount(m.lanes[a], capUsd);
      m.lanes[a].items.slice(0, allowed).forEach((it) => {
        if (it.start > prev && it.start <= next || (prev < 0 && it.start === 0 && next >= 0)) onStart(a, it, rateNow);
        if (it.end > prev && it.end <= next) onLand(a, it);
      });
    }
  }

  function onStart(a, it, rateNow) {
    const playMs = it.ms / rateNow;
    center.play(brainEvent(m, it.n, a, playMs));
    if (a === 'without') {
      const st = statesAt(m, simMs, capUsd);
      if (st.with.phase !== 'working' || (narr && playClock - narr.at > 4200 && kindOf(itemOf(m, 'with', st.with.currentN).half) === 'web')) {
        const s = narrationAt(st);
        setNarr(s.text, s.tone, s.n);
      }
      return;
    }
    const k = kindOf(it.half);
    if (['exact', 'memory', 'half', 'wrong'].includes(k)) beatUntil = playClock + BEAT_MS;
    const s = withSentence(m, it.n);
    if (s) setNarr(s.text, s.tone, it.n, k === 'wrong' || k === 'half');
    if (k === 'wrong') {
      const c = settingAsideChip(m, it.n);
      if (c) flash.with = { ...c, until: playClock + CHIP_HOLD };
      flashTile('aside', 'warn');
      coachOnce('wrong', 'First wrong-state match: set aside, not used.', 'var(--warn)');
    }
  }

  function onLand(a, it) {
    if (a !== 'with') return;
    const k = kindOf(it.half);
    const c = landedChip(m, it.n);
    if (c) flash.with = { ...c, until: playClock + CHIP_HOLD };
    if (k === 'exact' || k === 'memory') {
      flashTile('saved', 'brain'); flashTile('brain', 'brain');
      coachOnce('memory', 'First answer from the brain: no web search, ' + secsWords(it.ms) + '.', 'var(--brain)');
    } else if (k === 'half') {
      flashTile('brain', 'brain');
      coachOnce('half', 'Half from the brain: only the missing piece was researched.', 'var(--brain)');
    }
    const learned = (it.half.filed || []).length;
    if (learned) {
      flashTile('facts', 'brand');
      tiles.facts.until = playClock + 3000;
      setText(tiles.facts.c, '+' + learned + ' this question');
    }
  }

  function coachOnce(kind, text, hue) {
    if (shownCoach.has(kind)) return;
    shownCoach.add(kind);
    coach.textContent = text;
    coach.style.setProperty('--coach', hue);
    coach.hidden = false;
    clearTimeout(coachTimer);
    coachTimer = setTimeout(hideCoach, 3000);
  }
  function hideCoach() { coach.hidden = true; clearTimeout(coachTimer); }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(100, lastFrame ? now - lastFrame : 16);
    lastFrame = now;
    stepTweens(now);
    if (!m) return;
    if (playing && replayN === null) {
      playClock += dt;
      const st0 = statesAt(m, simMs, capUsd);
      const beat = playClock < beatUntil ? BEAT_RATE : 1;
      const rate = factor * mult * boostNow(st0) * beat;
      const prev = simMs;
      simMs = simMs + dt * rate;
      startEvents(prev, simMs);
      const st = statesAt(m, simMs, capUsd);
      if (pendingNarr && playClock - narr.at >= MIN_HOLD) setNarr(pendingNarr.text, pendingNarr.tone, pendingNarr.n);
      for (const a of AGENTS) {
        if (st[a].phase === 'capped' && st0[a].phase !== 'capped' && st[a].stopKind === 'applied') {
          const s = capSentence(m, a, st[a].stopAfterN, capUsd);
          setNarr(s.text, s.tone, st[a].stopAfterN + 1, true);
        }
      }
      if (isOver(st)) finish();
      render(false);
    } else {
      playClock += 0;
      render(false);
    }
  }

  function finish() {
    playing = false;
    ended = true;
    const e = endSentence(m, capUsd);
    setNarr(e.text, e.tone, null, true);
    tiles.saved.root.classList.add('is-final');
    flashTile('saved', 'brain');
    seeResults.hidden = false;
    if (onEnd) onEnd();
  }

  // ---- controls --------------------------------------------------------------------

  function play() {
    if (!m) return;
    if (replayN !== null) backToLive();
    if (ended) restart();
    if (simMs === null) {
      simMs = -1;
      startEvents(-1, 0);
      simMs = 0;
    }
    playing = true;
    render(true);
  }
  function pause() { playing = false; render(true); }
  function toggle() { if (playing) pause(); else play(); }
  function restart() {
    reset();
    simMs = -1; startEvents(-1, 0); simMs = 0;
  }
  function boundaries() {
    const b = new Set();
    for (const a of AGENTS) {
      const { allowed } = allowedCount(m.lanes[a], capUsd);
      for (const it of m.lanes[a].items.slice(0, allowed)) { b.add(it.start); b.add(it.end); }
    }
    return [...b].sort((x, y) => x - y);
  }
  // Jump to a moment on the recorded clock, paused. No animation: the brain is set, not played.
  function seek(ms, { keepPlaying = false } = {}) {
    if (replayN !== null) { replayN = null; }
    const end = boundaries().pop() || 0;
    simMs = Math.max(0, Math.min(end, ms));
    playing = keepPlaying && simMs < end;
    const st = statesAt(m, simMs, capUsd);
    ended = isOver(st);
    flash = {};
    center.setVisible(visibleFactIds(m, st.with.doneCount));
    lastStopShown = '';
    const s = narrationAt(st);
    narr = null;
    setNarr(s.text || introSentence(), s.tone, s.n, true);
    tiles.saved.root.classList.toggle('is-final', ended);
    seeResults.hidden = !ended;
    for (const k of Object.keys(tweens)) delete tweens[k];
    tiles.facts.until = 0;
    render(true);
  }
  function stepFwd() {
    if (simMs === null) { simMs = 0; }
    const next = boundaries().find((b) => b > simMs + 0.5);
    if (next === undefined) return;
    // show what happens at the next landing: play the steps that start there
    const prev = simMs;
    seek(next + 0.01);
    startEvents(prev, simMs);
    const st = statesAt(m, simMs, capUsd);
    const s = narrationAt(st);
    setNarr(s.text, s.tone, s.n, true);
    if (ended) finish();
  }
  function stepBack() {
    if (simMs === null) return;
    const prev = boundaries().filter((b) => b < simMs - 0.5).pop();
    seek(prev === undefined ? 0 : prev + 0.01);
  }
  function skipEnd() {
    seek(Infinity);
    if (ended) finish();
  }
  function setSpeed(x) {
    mult = x;
    for (const b of document.querySelectorAll('#speed-seg button')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === x));
    render(true);
  }

  // Click a landed row: that moment again, in the brain, the now line and both panels.
  function replayRow(n) {
    const it = itemOf(m, 'with', n);
    const wo = itemOf(m, 'without', n);
    playing = false;
    replayN = n;
    const before = m.lanes.with.items.findIndex((i) => i.n === n);
    center.setVisible(visibleFactIds(m, Math.max(0, before)));
    if (it && it.reached) center.play(brainEvent(m, n, 'with', Math.min(4200, Math.max(2400, it.ms / factor))));
    if (wo && wo.reached) center.play(brainEvent(m, n, 'without', Math.min(4200, Math.max(2400, wo.ms / factor))));
    const s = withSentence(m, n) || { text: '', tone: 'plain' };
    narr = null;
    setNarr(s.text, s.tone, n, true);
    lastSig = '';
    render(true);
    transport.querySelector('#t-live').focus({ preventScroll: true });
  }
  function backToLive() {
    replayN = null;
    const st = statesAt(m, simMs, capUsd);
    center.setVisible(visibleFactIds(m, st.with.doneCount));
    const s = narrationAt(st);
    narr = null;
    setNarr(s.text || introSentence(), s.tone, s.n, true);
    lastSig = '';
    render(true);
  }

  function setFilter(stateId) {
    filterState = stateId || null;
    const chip = $('ledger-filter');
    chip.hidden = !filterState;
    if (filterState) chip.textContent = stateLabel(m, filterState) + ' only · clear';
    lastSig = '';
    render(true);
  }
  $('ledger-filter').addEventListener('click', () => { setFilter(null); if (onFilter) onFilter(null); });

  // wiring
  tPlay.addEventListener('click', toggle);
  $('t-replay').addEventListener('click', () => { restart(); playing = true; render(true); });
  $('t-back').addEventListener('click', () => { playing = false; stepBack(); });
  $('t-fwd').addEventListener('click', () => { playing = false; stepFwd(); });
  $('t-end').addEventListener('click', skipEnd);
  $('t-live').addEventListener('click', backToLive);
  for (const b of document.querySelectorAll('#speed-seg button')) b.addEventListener('click', () => setSpeed(Number(b.dataset.speed)));
  for (const b of document.querySelectorAll('#answers-seg button')) {
    b.addEventListener('click', () => {
      phoneWho = b.dataset.who;
      for (const x of document.querySelectorAll('#answers-seg button')) x.setAttribute('aria-pressed', String(x === b));
      if (phoneAnswer) phoneAnswer.dataset.key = '';
      render(true);
    });
  }
  rafId = requestAnimationFrame(frame);

  return {
    load, play, pause, toggle, restart, stepFwd, stepBack, skipEnd, setSpeed, seek, setCap, replayRow, backToLive, setFilter,
    get playing() { return playing; },
    get started() { return simMs !== null; },
    get ended() { return ended; },
    get simMs() { return simMs; },
    get factor() { return factor; },
    atStep(n) {
      // the moment just after question n landed for With Habitat (for stills and tests)
      const it = itemOf(m, 'with', n);
      if (!it || !it.reached) return;
      const k = kindOf(it.half);
      // a memory answer is shown just after it lands; anything else at its start
      const memory = k === 'exact' || k === 'memory' || k === 'half';
      const at = memory ? it.end + 0.01 : it.start + 0.01;
      seek(at);
      // only this step's own moments, so the next step's start does not fire
      onStart('with', it, factor * mult);
      if (memory) onLand('with', it);
      const s = withSentence(m, n);
      if (s) { narr = null; setNarr(s.text, s.tone, n, true); }
      const c = memory ? landedChip(m, n) : k === 'wrong' ? settingAsideChip(m, n) : null;
      if (c) flash.with = { ...c, until: playClock + 1e9 };
      render(true);
    },
    destroy() { cancelAnimationFrame(rafId); },
  };
}
