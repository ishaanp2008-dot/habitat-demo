// The question box. Posts to /api/demo/ask and shows each result as one more
// ledger row. Every way this can go has a finished state: empty, too long,
// an unlisted company, live research off, rate limited, network failure, and
// no API at all (a static copy of the page).
//
// Without a model the server can only say three things: an exact repeat of a
// question already answered is "On file"; a fact that belongs to another
// company is "Not reused"; anything else is the closest facts on file, not
// checked against the question. That last one is never drawn as "On file".
import { describeReply, mentionsCompany, safeUrl } from './model.js';
import { usd4, secs, plural, listWords } from './format.js';
import { $, el, glyph, setText, clear, sourceItem, tableRoles, focusQuietly } from './dom.js';

const LIMIT = 300;
const STATUS_URL = '../api/demo/status';
const ASK_URL = '../api/demo/ask';

async function getJson(url, options, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctl.signal, credentials: 'same-origin', cache: 'no-store' });
    let body = null;
    const type = res.headers.get('content-type') || '';
    if (type.includes('json')) { try { body = await res.json(); } catch { body = null; } }
    return { reached: true, status: res.status, ok: res.ok, body };
  } catch {
    return { reached: false, status: 0, ok: false, body: null };
  } finally {
    clearTimeout(timer);
  }
}

export function createAsk({ announce, onStatus }) {
  const form = $('ask-form');
  const box = $('ask-q');
  const count = $('ask-count');
  const msg = $('ask-msg');
  const note = $('ask-note');
  const send = $('ask-send');
  const retry = $('ask-retry');
  const staticCopy = $('ask-static');
  const table = $('ask-ledger');
  const tbody = table.tBodies[0];
  const companies = $('ask-companies');

  let model = null;
  let sessionFacts = [];
  let busy = false;
  let lastQuestion = '';
  let liveNote = '';
  let canResearch = false; // from the server's status: a typed question can be researched right now
  let rowCount = 0;

  const say = (text, problem = false) => {
    setText(msg, text);
    msg.classList.toggle('is-problem', problem);
  };

  function setBusy(on) {
    busy = on;
    // not disabled, so keyboard focus is never dropped; a second press is ignored while busy
    send.setAttribute('aria-disabled', on ? 'true' : 'false');
    send.classList.toggle('is-busy', on);
  }

  function updateCount() {
    const n = box.value.length;
    const over = n - LIMIT;
    setText(count, over > 0 ? n + ' of ' + LIMIT + ' characters, ' + over + ' over' : n + ' of ' + LIMIT + ' characters');
    count.classList.toggle('is-over', over > 0);
  }

  const names = () => listWords(model ? model.run.contexts.map((c) => c.label) : []);

  function setModel(next) {
    model = next;
    clear(companies);
    for (const c of model.run.contexts) {
      companies.append(el('button', {
        class: 'btn btn-small', type: 'button', text: c.label,
        'aria-label': 'Put ' + c.label + ' into the question',
        on: { click: () => insertName(c.label) },
      }));
    }
    const first = model.questions[0];
    box.setAttribute('placeholder', first ? 'For example: ' + first.text : 'Type a question');
  }

  function insertName(label) {
    if (box.disabled) return;
    const start = box.selectionStart ?? box.value.length;
    const end = box.selectionEnd ?? box.value.length;
    box.value = box.value.slice(0, start) + label + box.value.slice(end);
    const at = start + label.length;
    box.focus();
    box.setSelectionRange(at, at);
    updateCount();
  }

  function showStatic() {
    form.hidden = true;
    staticCopy.hidden = false;
    if (onStatus) onStatus(null);
  }

  // Read again after every answer, so "you have N left" is always the server's own count.
  async function checkStatus() {
    const res = await getJson(STATUS_URL, { method: 'GET' }, 8000);
    if (!res.reached || !res.ok || !res.body || res.body.ok !== true) {
      if (!rowCount) showStatic();
      return;
    }
    form.hidden = false;
    staticCopy.hidden = true;
    const body = res.body;
    const limits = body.limits || {};
    const visitor = body.visitor || {};
    canResearch = body.liveAsk === true;
    if (onStatus) onStatus(body);
    const left = typeof visitor.asksLeft === 'number' ? visitor.asksLeft : null;
    let perDay = '';
    if (typeof limits.askPerVisitorPerDay === 'number') {
      perDay = ' Each visitor gets ' + limits.askPerVisitorPerDay + ' questions a day' + (left !== null ? '; you have ' + left + ' left.' : '.');
      if (canResearch && typeof visitor.researchAsksLeft === 'number') perDay += ' ' + visitor.researchAsksLeft + ' of them can be researched.';
    }
    if (canResearch) {
      liveNote = 'If the answer is on file it comes from memory. If not, it is researched live, which takes a while and costs real money. A question about any other company is researched without memory.' + perDay;
    } else {
      liveNote = (body.live === true ? 'Live research is not available right now' : 'Live research is switched off on this server')
        + ', so nothing new is researched and no model checks a typed question. Where memory cannot answer outright, the closest facts on file are listed, not checked against your question.' + perDay;
    }
    setText(note, liveNote);
  }

  function factOf(id) {
    return sessionFacts.find((f) => f.id === id) || (model && model.factById.get(id)) || null;
  }

  function addRow(question, r) {
    rowCount++;
    const id = 'ask-detail-' + rowCount;
    const d = describeReply(r, model ? (ctx) => model.contextById.has(ctx) : null);
    const hasAnswer = typeof r.answer === 'string' && r.answer.trim() !== '';
    const unchecked = d.mark === 'unchecked';
    const oCell = el('td', { class: 'c-o', role: 'cell' });
    const main = el('span', { class: 'o-main' }, d.mark ? glyph(d.mark, { gap: r.gap && r.gap.how === 'model' ? 'model' : undefined }) : null, el('span', { class: 'o-words', text: d.words }));
    if (d.kind) main.append(el('span', { class: 'o-kind', text: d.kind }));
    oCell.append(main);
    if (d.sub) oCell.append(el('span', { class: 'o-sub', text: d.sub }));
    const btn = el('button', { class: 'rowbtn', type: 'button', 'aria-expanded': 'true', 'aria-controls': id }, el('span', { text: question }));
    const tr = el('tr', { class: 'row is-reached' + d.cls, role: 'row' },
      el('td', { class: 'c-q', role: 'cell' }, btn), oCell,
      el('td', { class: 'c-t', role: 'cell', text: typeof r.ms === 'number' ? secs(r.ms) : '' }),
      el('td', { class: 'c-c', role: 'cell', text: typeof r.costUsd === 'number' ? usd4(r.costUsd) : '' }));

    const wrap = el('div', { class: 'detail-in' });
    if (hasAnswer && !unchecked) wrap.append(el('p', { class: 'answer', text: r.answer }));
    const related = Array.isArray(r.related) && r.related.length ? r.related : (unchecked ? (r.used || []).map(factOf).filter(Boolean) : []);
    if (unchecked && related.length) {
      wrap.append(el('h4', { text: 'Closest facts on file, not checked against your question' }),
        el('ul', {}, related.slice(0, 3).map((f) => el('li', {}, el('span', { text: f.claim || '' }),
          f.source && (f.source.domain || f.source.title) ? el('span', { class: 'src-domain', text: ' ' + (f.source.domain || f.source.title) }) : null))));
    }
    const why = r.why || r.notResearchedBecause;
    if (why) wrap.append(el('p', { text: why }));
    if (r.problem && r.problem.message && r.problem.message !== why) wrap.append(el('p', { text: r.problem.message }));
    if (!unchecked) {
      const used = (r.used || []).map(factOf).filter(Boolean);
      if (used.length) wrap.append(el('h4', { text: 'Taken from memory' }), el('ul', {}, used.map((f) => el('li', { text: f.claim || '' }))));
    }
    if (r.gap) wrap.append(el('h4', { text: 'The missing part' }), el('p', { text: (r.gap.missing || '') + (r.gap.how === 'model' ? ' Written by the small model from what it already knew, with no web search and no outside source.' : r.gap.how === 'web' ? ' Looked up on the web.' : '') }));
    const refused = r.refused || [];
    if (refused.length) {
      wrap.append(el('h4', { text: 'Set aside: on file for a different company' }),
        el('ul', {}, refused.map((x) => el('li', {}, el('span', { text: x.claim || '' }), el('span', { class: 'src-domain', text: ' Belongs to ' + (model ? model.labelOf(x.contextId) : 'another company') })))));
    }
    const sources = unchecked ? [] : (r.sources || []);
    if (sources.length) wrap.append(el('h4', { text: 'Sources' }), el('ul', {}, sources.map((s) => sourceItem(s, safeUrl))));
    const meta = [r.researched ? 'Researched live just now' : 'Nothing was researched for this'];
    if (typeof r.searches === 'number' && r.searches > 0) meta.push(r.searches + ' web ' + plural(r.searches, 'search', 'searches'));
    if (r.costEstimated) meta.push('cost estimated, not reported by the API');
    const newFacts = Array.isArray(r.facts) ? r.facts.length : 0;
    if (newFacts) meta.push(newFacts + ' new ' + plural(newFacts, 'fact', 'facts') + ' kept for your next question in this visit');
    wrap.append(el('p', { class: 'meta', text: meta.join(' · ') + '.' }));

    const detailTr = el('tr', { class: 'detail', id, role: 'row' }, el('td', { colspan: '4', role: 'cell' }, wrap));
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      detailTr.hidden = !open;
    });
    // newest first; older rows fold
    for (const b of tbody.querySelectorAll('.rowbtn[aria-expanded="true"]')) b.click();
    tbody.prepend(tr, detailTr);
    table.hidden = false;
    tableRoles(table);
    announce('Your question: ' + d.spoken + '.');
    // the answer is where the reader is now
    focusQuietly(btn);
  }

  async function ask(question) {
    setBusy(true);
    lastQuestion = question;
    retry.hidden = true;
    say(canResearch
      ? 'Looking in memory. If nothing is on file this is researched live, which can take half a minute.'
      : 'Looking in memory.');
    const res = await getJson(ASK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, sessionFacts }),
    }, 120000);
    setBusy(false);

    if (!res.reached) {
      say('The question did not reach the server. Check your connection and try again.', true);
      retry.hidden = false;
      return;
    }
    if ((res.status === 404 || res.status === 405) && !(res.body && res.body.error)) { showStatic(); return; }
    if (!res.ok || !res.body || res.body.error) {
      const err = (res.body && res.body.error) || {};
      const limited = err.code === 'rate_limited' || err.code === 'budget_reached' || res.status === 429;
      say(err.message || (limited ? 'You have reached the limit for questions today.' : 'The server could not answer that just now.'), true);
      retry.hidden = limited || err.code === 'bad_question' || err.code === 'too_large';
      return;
    }
    const r = res.body;
    if (Array.isArray(r.facts)) {
      for (const f of r.facts) if (f && f.id && !sessionFacts.some((x) => x.id === f.id)) sessionFacts.push(f);
    }
    addRow(question, r);
    box.value = '';
    updateCount();
    say('');
    checkStatus();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const question = box.value.trim();
    retry.hidden = true;
    if (!question) { say('Type a question first.', true); box.focus(); return; }
    if (box.value.length > LIMIT) {
      const over = box.value.length - LIMIT;
      say('That is ' + over + ' ' + plural(over, 'character', 'characters') + ' over the limit of ' + LIMIT + '. Shorten it and ask again.', true);
      box.focus();
      return;
    }
    // Only when nothing can be researched: a company that is not on file has nothing to show.
    if (!canResearch && model && !mentionsCompany(question, model.run.contexts)) {
      say('Live research is off, and this demo only has ' + names() + ' on file. Name one of them in your question.', true);
      box.focus();
      return;
    }
    ask(question);
  });
  box.addEventListener('input', () => {
    updateCount();
    if (msg.classList.contains('is-problem')) say('');
  });
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
  });
  retry.addEventListener('click', () => { if (!busy && lastQuestion) ask(lastQuestion); });

  updateCount();
  checkStatus();

  return { setModel };
}
