// The race: two agents replaying one run file, each on its own clock.
// Everything shown is a pure function of (run, place on the clock, cap), so
// pause, skip and the cap slider all re-ask the model and re-draw.
//
// One ledger: a row for each question, with what Without Habitat did and what
// With Habitat did side by side (stacked under the question on a phone).
import {
  AGENTS, AGENT_NAME, stateAt, allowedCount, notesFor, callFor, levelLine, phaseAt, rowWords,
  spokenOutcome, verdictOf, safeUrl, boostAt, simAtPlay, sourcesHeading, factSourceWords, madeNoSearch,
} from './model.js';
import { usd4, usdCell, usd2, secs, whole, plural } from './format.js';
import { $, el, glyph, setText, clear, sourceItem, reducedMotion, tableRoles } from './dom.js';

// Tier "exact" is said by the step's exactWording, never by the tier alone.
const EXACT_WORDS = {
  true: 'Exact repeat: the same question had already been answered in the same words, so no model was called.',
  false: 'Same question, reworded: an earlier question with the same key words had been answered, so no model was called.',
  missing: 'On file: answered before, so no model was called.',
};
// A research call that made no web search is still paid, but it did not go to the web.
const NO_SEARCH_WORDS = {
  research: 'Research: answered by the model without a search. The research call made no web search; it is still paid.',
  web: 'Partial hit: memory had part of the answer; the missing part was answered by the model without a search.',
};
const TIER_WORDS = {
  gate: 'Small-model check: a small model checked that the facts on file answer the question.',
  research: 'Research: a full lookup on the web.',
};
const GAP_WORDS = {
  web: 'Partial hit: memory had part of the answer, so only the missing part was looked up on the web.',
  model: 'Partial hit: memory had part of the answer. The small model wrote the missing part from what it already knew, with no web search.',
};
const NOTE_CLASS = { on_file: 'note-memory', half_on_file: 'note-memory', not_reused: 'note-refusal', fresh_only: '', disagreed: 'note-disagreed' };
const SHORT_NAME = { without: 'Without', with: 'With' };
const COUNT_UP_MS = 420;
const easeOut = (k) => 1 - (1 - k) * (1 - k);

export function createRace({ model, speed, announce, onChange, onLand, onShowOnMap }) {
  const reduced = reducedMotion();
  const total = model.questions.length;
  const qText = new Map(model.questions.map((q) => [q.n, q.text]));
  const notes = notesFor(model);
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  let phase = 'before'; // before | running | paused | done
  let playMs = 0;
  let simMs = null;
  let capUsd = model.maxCap;
  let raf = 0;
  let lastFrame = 0;
  let openN = null;
  let changeKey = '';

  const section = $('race');
  const table = $('ledger');
  const tbody = table.tBodies[0];
  clear(tbody);

  // ---- the two scoreboards ----
  const ui = {};
  for (const agent of AGENTS) {
    ui[agent] = {
      agent, lane: model.lanes[agent], prev: null,
      shownSpent: 0, spentTarget: 0, anim: null,
      laneEl: $('log-' + agent),
      spent: $('c-spent-' + agent), per: $('per-' + agent), time: $('c-time-' + agent), answered: $('c-answered-' + agent),
      of: $('c-of-' + agent), memory: $('c-memory-' + agent),
      fill: $('spend-fill-' + agent), capmark: $('spend-capmark-' + agent), spendText: $('spend-text-' + agent),
      stateEl: $('state-' + agent),
    };
    setText(ui[agent].of, ' of ' + total);
  }

  // ---- the ledger: one row for each question ----
  const rows = model.questions.map((q) => buildRow(q.n));
  tableRoles(table);

  function buildRow(n) {
    const id = 'detail-' + n;
    const btn = el('button', {
      class: 'rowbtn', type: 'button', 'aria-expanded': 'false', 'aria-controls': id, disabled: true,
      on: { click: () => (openN === n ? closeDetail() : openDetail(n, false)) },
    }, el('span', { text: qText.get(n) || '' }));
    const tr = el('tr', { class: 'row is-pending', role: 'row' },
      el('th', { scope: 'row', class: 'c-n', role: 'rowheader', text: String(n) }),
      el('td', { class: 'c-q', role: 'cell' }, btn));
    const cells = {};
    for (const agent of AGENTS) {
      const g = ' g-' + agent;
      const o = el('td', { class: 'c-o' + g, role: 'cell' });
      const t = el('td', { class: 'c-t' + g, role: 'cell' });
      const c = el('td', { class: 'c-c' + g, role: 'cell' });
      tr.append(o, t, c);
      cells[agent] = { o, t, c, key: '', item: model.lanes[agent].items.find((i) => i.n === n) || { n, reached: false } };
    }
    const detailTd = el('td', { colspan: '8', role: 'cell' });
    const detailTr = el('tr', { class: 'detail', id, role: 'row', hidden: true }, detailTd);
    tbody.append(tr, detailTr);
    return { n, tr, btn, cells, detailTr, detailTd, disagree: null };
  }

  // ---- notes kept under the ledger ----
  const notesList = $('notes-list');
  const notesEmpty = $('notes-empty');
  clear(notesList);
  const noteEls = notes.map((note) => {
    const li = el('li', { class: 'note ' + NOTE_CLASS[note.kind], hidden: true },
      el('p', { class: 'note-head' }, glyph(note.mark || note.kind, { gap: note.gap }), el('span', { text: note.title })));
    note.paras.forEach((text, i) => {
      li.append(el('p', { text }));
      if (i === 0 && note.quote) li.append(el('blockquote', { text: note.quote }));
    });
    li.append(el('button', { class: 'btn btn-small', type: 'button', text: 'Open question ' + note.n, on: { click: () => openDetail(note.n, true) } }));
    notesList.append(li);
    return { note, li };
  });

  // ---- the call beside the sheet ----
  const call = $('call');
  const callBody = $('call-body');
  const callTitle = $('call-title');
  const callText = $('call-text');
  const callLevel = $('call-level');
  const verdict = $('verdict');
  let callHead = '';
  let callParas = [];
  let verdictKey = '';

  function drawCall(states) {
    const done = phase === 'done';
    callBody.hidden = done;
    verdict.hidden = !done;
    callLevel.hidden = done || phase === 'before';
    if (done) { drawVerdict(); return; }
    verdictKey = '';
    // with reduced motion the gap is restated when a question lands, not every frame
    let at = simMs;
    if (reduced && at !== null) {
      const ends = AGENTS.flatMap((a) => ui[a].lane.items.filter((i) => i.reached && i.end <= simMs).map((i) => i.end));
      at = ends.length ? Math.max(...ends) : 0;
    }
    const c = callFor(model, { phase, simMs: phase === 'before' ? null : at, capUsd });
    const head = c.kind + '|' + c.title + '|' + (c.mark || '');
    if (head !== callHead) {
      callHead = head;
      clear(callTitle);
      if (c.mark) callTitle.append(glyph(c.mark, { gap: c.gap, size: 20 }));
      callTitle.append(el('span', { text: c.title }));
      call.dataset.kind = c.kind;
      call.dataset.mark = c.mark || '';
      clear(callText);
      callParas = [];
      if (c.kind === 'moment' && phase === 'running' && !reduced) {
        call.classList.add('is-fresh');
        later(() => call.classList.remove('is-fresh'), 1300);
      }
    }
    while (callParas.length < c.lines.length) { const p = el('p'); callText.append(p); callParas.push(p); }
    while (callParas.length > c.lines.length) callParas.pop().remove();
    c.lines.forEach((text, i) => setText(callParas[i], text));
    setText(callLevel, levelLine(model, states.with.doneCount, states.without.doneCount));
  }

  function drawVerdict() {
    const v = verdictOf(model, capUsd);
    const key = v.kind + '|' + v.line + '|' + v.nums.map((x) => x.value + x.word).join('|');
    if (key === verdictKey) return;
    verdictKey = key;
    callHead = '';
    call.dataset.kind = 'done';
    call.dataset.mark = '';
    const nums = $('verdict-nums');
    clear(nums);
    for (const x of v.nums) {
      nums.append(el('span', { class: 'vnum' + (x.saved ? ' is-saved' : '') },
        el('span', { class: 'vfig' }, el('span', { class: 'v', text: x.value }), x.unit ? el('span', { class: 'unit', text: x.unit.startsWith('of') ? ' ' + x.unit : x.unit }) : null),
        el('span', { class: 'vword', text: x.word })));
    }
    setText($('verdict-line'), v.line);
  }

  // ---- drawing one agent's cells in one row ----

  function setGroup(cell, cls) {
    const g = ' g-' + cell.agent;
    cell.o.className = 'c-o' + g + cls;
    cell.t.className = 'c-t' + g + cls;
    cell.c.className = 'c-c' + g + cls;
  }

  function setCell(a, row, key, st, cut) {
    const cell = row.cells[a.agent];
    cell.agent = a.agent;
    const item = cell.item;
    if (key === 'working') {
      const ph = phaseAt(item, st.currentElapsedMs || 0);
      if (cell.key === 'working') {
        setText(cell.words, ph.now);
        if (!reduced) setText(cell.t, secs(st.currentElapsedMs));
        return;
      }
      cell.key = key;
      clear(cell.o);
      if (a.agent === 'with') row.disagree = null;
      cell.words = el('span', { text: ph.now });
      cell.o.append(who(a.agent), el('span', { class: 'o-main' }, cell.words));
      setText(cell.t, reduced ? '' : secs(st.currentElapsedMs));
      setText(cell.c, '');
      setGroup(cell, ' is-working');
      return;
    }
    const full = key + (key === 'cut' ? '|' + cut : '');
    if (cell.key === full) return;
    cell.key = full;
    clear(cell.o);
    if (a.agent === 'with') row.disagree = null;
    cell.o.append(who(a.agent));
    let cls = ' is-' + key;
    if (key === 'pending') {
      setText(cell.t, '');
      setText(cell.c, '');
    } else if (key === 'cut') {
      // beyond the cap: this agent never ran this question
      const first = cut !== 'after';
      cell.o.append(el('span', { class: 'o-main', text: first ? (cut === 'reached' ? 'Stopped by the cap' : 'The cap stops it here') : 'Not run' }));
      setText(cell.t, '');
      setText(cell.c, '');
      if (first) cls += ' is-cutline';
    } else if (item.ok) {
      const r = rowWords(model, item);
      const main = el('span', { class: 'o-main' }, glyph(a.agent === 'with' ? item.outcomeKey : 'went_out', { gap: item.half && item.half.gap && item.half.gap.how === 'model' ? 'model' : undefined }),
        el('span', { class: 'o-words', text: r.words }));
      if (r.kind && (a.agent === 'with' || r.noSearch)) main.append(el('span', { class: 'o-kind', text: r.kind }));
      cell.o.append(main);
      if (a.agent === 'with' && r.sub) cell.o.append(el('span', { class: 'o-sub', text: r.sub }));
      if (a.agent === 'with' && r.disagreed) {
        // shown once both agents have answered the question: the check compares the two
        row.disagree = el('span', { class: 'o-sub o-disagree', text: 'did not match fresh research', hidden: true });
        cell.o.append(row.disagree);
      }
      if (item.fromMemory) cls += ' is-memory';
      if (a.agent === 'with' && item.outcomeKey === 'not_reused') cls += ' is-refused';
      setText(cell.t, secs(item.ms));
      setText(cell.c, usdCell(item.costUsd));
    } else {
      cell.o.append(el('span', { class: 'o-main', text: 'No answer: the call failed' }));
      cls += ' is-failed';
      setText(cell.t, secs(item.ms));
      setText(cell.c, usdCell(item.costUsd));
    }
    setGroup(cell, cls);
  }

  // "Without" / "With" in front of each result; shown only when the row is stacked.
  const who = (agent) => el('span', { class: 'who', text: SHORT_NAME[agent] });

  function land(a, row) {
    const cell = row.cells[a.agent];
    const item = cell.item;
    if (a.agent === 'with') {
      announce(spokenOutcome(model, item));
      const refused = item.ok && item.outcomeKey === 'not_reused';
      if ((item.fromMemory || refused) && !reduced) {
        const cls = refused ? 'is-landing-refused' : 'is-landing';
        for (const td of [cell.o, cell.t, cell.c]) td.classList.add(cls);
        if (item.fromMemory) a.memory.classList.add('is-landing-num');
        later(() => {
          for (const td of [cell.o, cell.t, cell.c]) td.classList.remove(cls);
          a.memory.classList.remove('is-landing-num');
        }, 1400);
      }
    }
    if (onLand) onLand(a.agent, item);
  }

  function drawAgent(a, live) {
    const st = stateAt(a.lane, simMs, capUsd);
    const prev = a.prev;
    const { allowed, byAppliedCap } = allowedCount(a.lane, capUsd);
    const showCut = allowed < total && (byAppliedCap || st.phase === 'capped');

    rows.forEach((row, i) => {
      let key = i < st.doneCount ? 'done' : (st.phase === 'working' && i === st.doneCount ? 'working' : 'pending');
      let cut = '';
      if (showCut && i >= allowed) { key = 'cut'; cut = i > allowed ? 'after' : st.phase === 'capped' ? 'reached' : 'ahead'; }
      const was = row.cells[a.agent].key;
      setCell(a, row, key, st, cut);
      if (live && key === 'done' && was !== 'done') land(a, row);
    });
    if (live && st.phase === 'capped' && prev && prev.phase !== 'capped') {
      announce(AGENT_NAME[a.agent] + ' was stopped by the cap ' + (st.stopAfterN > 0 ? 'after question ' + st.stopAfterN : 'before question 1') + '.');
    }

    // spent lands when a step completes, with a short count-up
    if (st.spentUsd !== a.spentTarget) {
      a.anim = live && !reduced && st.spentUsd > a.shownSpent ? { from: a.shownSpent, to: st.spentUsd, t0: performance.now() } : null;
      if (!a.anim) a.shownSpent = st.spentUsd;
      a.spentTarget = st.spentUsd;
    }
    if (a.anim) {
      const k = Math.min(1, (performance.now() - a.anim.t0) / COUNT_UP_MS);
      a.shownSpent = a.anim.from + (a.anim.to - a.anim.from) * easeOut(k);
      if (k >= 1 || !live) { a.shownSpent = a.anim.to; a.anim = null; }
    }
    setText(a.spent, usd4(a.shownSpent));
    // spend for each answer, so two agents at different places can be compared
    const each = st.answered > 0 ? st.spentUsd / st.answered : 0;
    setText(a.per, st.answered > 0 ? 'Spent, ' + (each > 0 && each < 0.00005 ? 'under $0.0001' : usd4(each)) + ' an answer' : 'Spent');

    const stepClock = st.doneCount > 0 ? a.lane.items[st.doneCount - 1].end : 0;
    setText(a.time, secs(reduced && st.phase === 'working' ? stepClock : st.clockMs));
    setText(a.answered, String(st.answered));
    setText(a.memory, String(st.fromMemory));
    a.laneEl.classList.toggle('has-memory', st.fromMemory > 0);

    const scale = a.lane.capUsd || a.lane.items.filter((i) => i.reached).reduce((m, i) => Math.max(m, i.cumUsd), 0) || 1;
    const shownCap = a.lane.capUsd === null ? null : Math.min(capUsd, a.lane.capUsd);
    a.fill.style.setProperty('width', Math.min(100, (st.spentUsd / scale) * 100).toFixed(2) + '%');
    a.capmark.style.setProperty('left', (shownCap === null ? 100 : Math.min(100, (shownCap / scale) * 100)).toFixed(2) + '%');
    setText(a.spendText, shownCap === null
      ? 'This run had no cap'
      : 'of a ' + usd2(shownCap) + ' cap' + (shownCap < a.lane.capUsd ? ', applied to the recorded spend' : ''));

    if (st.phase === 'waiting') setText(a.stateEl, 'Waiting');
    else if (st.phase === 'working') setText(a.stateEl, 'Question ' + st.currentN + ' of ' + total);
    else if (st.phase === 'done') setText(a.stateEl, 'Done in ' + secs(st.clockMs));
    else setText(a.stateEl, 'Stopped by the cap ' + (st.stopAfterN > 0 ? 'after question ' + st.stopAfterN : 'before question 1'));
    a.laneEl.dataset.phase = st.phase;
    a.prev = st;
    return st;
  }

  function draw(live) {
    const states = { without: drawAgent(ui.without, live), with: drawAgent(ui.with, live) };
    section.dataset.phase = phase;

    // a row opens once either agent has answered it; its number darkens once either has reached it
    for (const row of rows) {
      const keys = AGENTS.map((a) => row.cells[a].key);
      const reached = keys.some((k) => k === 'working' || k === 'done');
      const cls = 'row' + (reached ? ' is-reached' : ' is-pending') + (openN === row.n ? ' is-open' : '');
      if (row.tr.className !== cls) row.tr.className = cls;
      if (row.disagree) row.disagree.hidden = !keys.every((k) => k === 'done');
      const can = keys.includes('done') || openN === row.n;
      if (row.btn.disabled === can) row.btn.disabled = !can;
    }

    const withDone = states.with.doneCount;
    let shown = 0;
    for (const { note, li } of noteEls) {
      const idx = ui.with.lane.items.findIndex((i) => i.n === note.n);
      const show = idx > -1 && idx < withDone && (!note.needsBoth || idx < states.without.doneCount);
      li.hidden = !show;
      if (show) shown++;
    }
    notesEmpty.hidden = shown > 0;
    if (shown === 0) {
      const over = phase === 'done';
      setText(notesEmpty, over
        ? (notes.length === 0 ? 'Nothing in this run called for a note: every question was researched.' : 'The cap stopped the run before anything worth a note happened.')
        : 'Notes are kept here when something worth a note happens.');
    }

    drawCall(states);

    const fast = phase === 'running' && simMs !== null && boostAt(model, simMs, capUsd) > 1;
    const key = [phase, capUsd, states.without.phase, states.without.doneCount, states.with.phase, states.with.doneCount, fast].join('|');
    if (key !== changeKey) {
      changeKey = key;
      if (openN !== null) renderDetails();
      onChange({ phase, capUsd, states, live, fast });
    }
    return states;
  }

  const finished = (states) => AGENTS.every((a) => states[a].phase === 'done' || states[a].phase === 'capped');

  function frame(now) {
    if (phase !== 'running') return;
    // After a hidden tab comes back, carry on instead of jumping ahead. Never backwards:
    // the first frame after Start or Resume can carry a time from before the click, and a
    // clock that stepped back would take a landed step away and land it a second time.
    const dt = Math.max(0, Math.min(now - lastFrame, 1000));
    lastFrame = now;
    playMs += dt;
    simMs += dt * speed.factor * boostAt(model, simMs, capUsd);
    const states = draw(true);
    const counting = AGENTS.some((a) => ui[a].anim);
    if (finished(states) && !counting) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    cancelAnimationFrame(raf);
    phase = 'done';
    simMs = speed.longestMs;
    playMs = speed.playMs;
    draw(false);
    // one closing sentence with the headline result; anything still waiting is dropped
    announce.final(verdictOf(model, capUsd).spoken);
  }

  // ---- details: both agents' answers for one question, side by side ----

  function factLine(fact) {
    const li = el('li', {}, el('span', { text: fact.claim || '' }));
    const s = fact.source || {};
    li.append(el('span', { class: 'src-domain', text: ' ' + factSourceWords(s) }));
    return li;
  }

  function detailContent(agent, n) {
    const a = ui[agent];
    const row = rows.find((r) => r.n === n);
    const cell = row ? row.cells[agent] : null;
    const wrap = el('div', { class: 'detail-in detail-' + agent });
    wrap.append(el('h4', { class: 'detail-who', text: AGENT_NAME[agent] }));
    if (!cell || cell.key !== 'done') {
      const never = !cell || !cell.item.reached || (cell.key || '').startsWith('cut') || (a.prev && a.prev.phase === 'capped');
      wrap.append(el('p', { text: never ? 'It was stopped by the cap before this question.' : 'It has not reached this question yet.' }));
      return wrap;
    }
    const item = cell.item;
    const half = item.half;
    if (!item.ok) {
      wrap.append(el('p', { text: (half.note ? half.note + ' ' : '') + 'The call failed, so there is no answer. The time and cost up to the failure still count.' }));
      return wrap;
    }
    wrap.append(el('p', { class: 'answer', text: half.answer || 'The run file has no answer text for this step.' }));

    if (agent === 'with') {
      if (half.why) wrap.append(el('p', { text: half.why }));
      const used = (half.used || []).map((id) => model.factById.get(id)).filter(Boolean);
      if (used.length) wrap.append(el('h4', { text: 'Taken from memory' }), el('ul', {}, used.map(factLine)));
      if (half.gap) {
        const how = half.gap.how === 'web' ? 'Looked up on the web.' : half.gap.how === 'model' ? 'Written by the small model from what it already knew, with no web search and no outside source.' : 'Filled in.';
        wrap.append(el('h4', { text: 'The missing part' }), el('p', { text: (half.gap.missing || '') + ' ' + how }));
      }
      const refused = half.refused || [];
      if (refused.length) {
        wrap.append(el('h4', { text: 'Set aside: on file for a different company' }),
          el('ul', {}, refused.map((r) => el('li', {}, el('span', { text: r.claim || '' }), el('span', { class: 'src-domain', text: ' Belongs to ' + model.labelOf(r.contextId) })))));
      }
      const filed = (half.filed || []).map((id) => model.factById.get(id)).filter(Boolean);
      if (filed.length) wrap.append(el('h4', { text: 'Filed for next time' }), el('ul', {}, filed.map(factLine)));
    }

    const sources = half.sources || [];
    if (sources.length) wrap.append(el('h4', { text: sourcesHeading(half.sourcesBasis) }), el('ul', {}, sources.map((s) => sourceItem(s, safeUrl))));

    if (agent === 'with') {
      const step = model.stepByN.get(n) || {};
      if (step.check) {
        const by = step.check.by ? ' Compared by ' + step.check.by + '.' : '';
        wrap.append(el('h4', { text: 'Checked against fresh research' }),
          el('p', { class: step.check.agrees === false ? 'disagree' : '', text: (step.check.agrees === true ? 'The memory answer agrees with the fresh one.' : step.check.agrees === false ? 'The memory answer does not agree with the fresh one.' : 'The check gave no clear verdict, so this answer is not counted as checked.') + by + (step.check.note ? ' ' + step.check.note : '') }));
      }
    }

    const meta = [];
    if (typeof half.searches === 'number') meta.push(half.searches + ' web ' + plural(half.searches, 'search', 'searches'));
    if (half.tokens && typeof half.tokens.in === 'number') meta.push(whole(half.tokens.in) + ' tokens in, ' + whole(half.tokens.out) + ' out');
    if (half.costEstimated) meta.push('cost estimated, not reported by the API');
    if (meta.length) wrap.append(el('p', { class: 'meta', text: meta.join(' · ') }));
    if (agent === 'with') {
      const how = half.gap && half.gap.how;
      const tier = half.tier === 'exact' ? EXACT_WORDS[typeof half.exactWording === 'boolean' ? String(half.exactWording) : 'missing']
        : half.tier === 'gap-fill' ? ((how === 'web' && madeNoSearch(half) ? NO_SEARCH_WORDS.web : GAP_WORDS[how]) || 'Partial hit: memory had part of the answer, so only the missing part was filled in.')
          : half.tier === 'research' && madeNoSearch(half) ? NO_SEARCH_WORDS.research : TIER_WORDS[half.tier];
      if (tier) wrap.append(el('p', { class: 'meta', text: tier }));
    }
    if (Array.isArray(half.phases) && half.phases.length && agent === 'with') {
      wrap.append(el('p', { class: 'meta', text: half.phases.map((p, i) => (i === 0 ? String(p.label) : String(p.label).charAt(0).toLowerCase() + String(p.label).slice(1)) + ' ' + secs(p.ms)).join(', then ') + '.' }));
    }
    return wrap;
  }

  function renderDetails() {
    for (const row of rows) {
      const open = row.n === openN;
      row.detailTr.hidden = !open;
      row.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      row.tr.classList.toggle('is-open', open);
      clear(row.detailTd);
      if (!open) continue;
      const side = el('div', { class: 'detail-side' },
        el('p', { class: 'detail-q', text: 'Question ' + row.n }),
        el('div', { class: 'btn-row' },
          el('button', { class: 'btn btn-small', type: 'button', text: 'Show it on the map', on: { click: () => onShowOnMap(row.n) } }),
          el('button', { class: 'btn btn-small', type: 'button', text: 'Close', on: { click: () => { closeDetail(); row.btn.focus(); } } })));
      row.detailTd.append(el('div', { class: 'detail-grid' }, side, detailContent('without', row.n), detailContent('with', row.n)));
    }
  }

  function openDetail(n, scroll) {
    openN = n;
    renderDetails();
    draw(false);
    if (scroll) {
      const row = rows.find((r) => r.n === n);
      if (row) {
        row.tr.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
        row.btn.focus({ preventScroll: true });
      }
    }
  }
  function closeDetail() { openN = null; renderDetails(); draw(false); }

  // ---- controls ----

  function start() {
    cancelAnimationFrame(raf);
    for (const a of AGENTS) { ui[a].anim = null; ui[a].shownSpent = 0; ui[a].spentTarget = 0; }
    playMs = 0;
    simMs = 0;
    phase = 'running';
    announce('The race has started: two agents, ' + total + ' questions.');
    draw(false);
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function pause() {
    if (phase !== 'running') return;
    cancelAnimationFrame(raf);
    phase = 'paused';
    draw(false);
  }
  function resume() {
    if (phase !== 'paused') return;
    phase = 'running';
    draw(false);
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function skip() {
    if (phase === 'done') return;
    finish();
  }
  // Jump to a moment of the replay and hold there (seconds of the viewer's time).
  function seek(playSeconds) {
    cancelAnimationFrame(raf);
    playMs = Math.max(0, Math.min(speed.playMs, playSeconds * 1000));
    simMs = simAtPlay(model, speed, playMs, capUsd);
    phase = 'paused';
    draw(false);
  }
  function setCap(value) {
    capUsd = Math.max(0, Math.min(model.maxCap, value));
    draw(false);
  }
  function destroy() {
    cancelAnimationFrame(raf);
    for (const t of timers) clearTimeout(t);
    clear(tbody);
    clear(notesList);
    call.classList.remove('is-fresh');
  }

  draw(false);

  return {
    start, pause, resume, skip, seek, setCap, destroy, openDetail,
    get phase() { return phase; },
    get capUsd() { return capUsd; },
    states: () => ({ without: ui.without.prev, with: ui.with.prev }),
    stopSummary() {
      return AGENTS.map((a) => {
        const { allowed, byAppliedCap } = allowedCount(ui[a].lane, capUsd);
        if (!byAppliedCap) return null;
        const afterN = allowed > 0 ? ui[a].lane.items[allowed - 1].n : 0;
        return AGENT_NAME[a] + ' would have been stopped ' + (afterN > 0 ? 'after question ' + afterN : 'before question 1');
      }).filter(Boolean);
    },
  };
}
