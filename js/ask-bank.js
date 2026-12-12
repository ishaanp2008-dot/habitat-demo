// "Ask the brain yourself": the ready questions and the cost and time gap under every answer.
// Pure (no DOM), so the page checks run it in Node.
//
// The questions: every ready question is a recorded question, the same question for a state the brain
// has nothing on file for, or the same question in new words. Each one is kept only when the brain's own
// lookup (lib/recall.js, passed in as rec) gives the kind its group promises, so no chip can show a
// canned answer: the answer on screen is whatever rec.ask returns when the chip is pressed.
//
// The gap: what one answer from the brain cost in the recorded run (its small-model check included)
// against what Without Habitat paid to research the same question on the web, from the run files.
import { STATES } from './states.js';
import { itemOf } from './narrate.js';
import { reuseOf } from './compare.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const normText = (t) => String(t || '').toLowerCase().replace(/[?.!\s]+$/, '').replace(/\s+/g, ' ').trim();

// The rules the recorded questions ask about. test: a question about this rule only; fact: the words a
// fact must carry to answer it (a rewording is offered only when the fact the lookup puts first does).
export const TOPICS = [
  { id: 'ack', label: 'Acknowledge a claim', test: (t) => /acknowledg/i.test(t) && !/\b(accept|reject|deny|pay)\b/i.test(t), fact: /acknowledg/i },
  { id: 'decide', label: 'Accept or deny', test: (t) => /\baccept\b/i.test(t) && /\b(reject|deny)\b/i.test(t) && !/acknowledg|\bpay\b/i.test(t), fact: /\b(accept|reject|den)/i },
  { id: 'pay', label: 'Pay a claim', test: (t) => /\bpay\b/i.test(t) && !/acknowledg/i.test(t) && !/\baccept or (reject|deny)\b/i.test(t), fact: /\bpa(y|id|yment)/i },
  { id: 'limits', label: 'Auto liability limits', test: (t) => /liability limits/i.test(t), fact: /\$\s?\d|\d+\/\d+/ },
  { id: 'ce', label: 'Adjuster education', test: (t) => /continuing education/i.test(t), fact: /\bhours?\b/i },
];
export const topicOf = (t) => TOPICS.find((x) => x.test(t)) || null;

// New wordings for a rule, none of them a recorded question. {S} is the state's name, {aS} "a Texas"
// or "an Ohio".
const NEW_WORDS = {
  ack: ['{S} insurer: how long to acknowledge a claim?', 'Once a claim comes in, how fast must {aS} insurer acknowledge it?', 'What is the {S} time limit to acknowledge a new claim?'],
  decide: ['{S} insurer: deadline to accept or reject a claim?', 'In {S}, how long can an insurer take to accept or deny a claim?'],
  pay: ['In {S}, how long can an insurer wait to pay a claim it accepted?', '{S} insurer: how fast must an accepted claim be paid?'],
  limits: ['What liability coverage must a {S} driver carry at minimum?', '{S} car insurance: the lowest liability limits allowed?'],
  ce: ['{S} adjusters: how many continuing education hours do they need?'],
};
const article = (name) => (/^[AEIOU]/.test(name) ? 'an ' : 'a ') + name;

// "How many days does a Texas insurer ..." asked about another state, with the article fixed.
export function swapState(text, fromLabel, toLabel) {
  const re = new RegExp('\\b(?:(an?) )?' + fromLabel + '(\'s)?\\b');
  return String(text).replace(re, (m, a, poss) => (a ? article(toLabel) : toLabel) + (poss || ''));
}

// States the traps ask about when the brain has nothing on file for them: large markets first.
const TRAP_STATES = ['michigan', 'new_jersey', 'washington', 'north_carolina', 'colorado', 'nevada', 'virginia', 'massachusetts', 'tennessee', 'oregon'];

const BRAIN = new Set(['on_file', 'on_file_exact']);
const ask = (rec, t) => { try { return rec.ask(t); } catch (e) { return null; } };

// rec: HabitatRecall, already loaded with the brain. texts: every recorded question, in order.
// contexts: the brain's states [{ id, label }]. facts: the brain's facts (for which states hold any).
// Returns [{ id, label, chips: [{ text, label, state, kind }] }]; a group with no chip is left out.
export function askBank(rec, texts, contexts, facts) {
  const uniq = [...new Set((texts || []).map((t) => String(t || '').trim()).filter(Boolean))];
  const known = new Set(uniq.map(normText));
  const labelOf = (id) => (contexts.find((c) => c.id === id) || {}).label || (STATES[id] ? STATES[id][1] : id);
  const held = new Map();
  for (const f of facts || []) held.set(f.contextId, (held.get(f.contextId) || 0) + 1);
  // each recorded question with its state and rule, and what the brain says to it now
  const qs = [];
  for (const t of uniq) {
    const r = ask(rec, t);
    if (!r || !r.state) continue;
    qs.push({ text: t, state: r.state, topic: topicOf(t), kind: r.kind, r });
  }
  const answered = (q) => BRAIN.has(q.kind) && q.r.answer && q.r.state === q.state;
  const chip = (text, label, r) => ({ text, label, state: r.state, kind: r.kind });

  // By state: one question for every state the brain holds facts for, most facts first
  const states = contexts.filter((c) => held.get(c.id)).slice().sort((a, b) => held.get(b.id) - held.get(a.id));
  const byState = [];
  const used = new Set();
  for (const c of states) {
    const q = qs.find((x) => x.state === c.id && x.topic && answered(x)) || qs.find((x) => x.state === c.id && answered(x));
    if (q) { byState.push(chip(q.text, c.label, q.r)); used.add(q.text); }
  }

  // By rule: one question for each rule, each from a different state where it can be
  const byRule = [];
  const ruleStates = new Set();
  for (const tp of TOPICS) {
    const all = qs.filter((x) => x.topic === tp && answered(x));
    const q = all.find((x) => !ruleStates.has(x.state) && !used.has(x.text)) || all.find((x) => !used.has(x.text)) || all[0];
    if (!q) continue;
    ruleStates.add(q.state);
    byRule.push(chip(q.text, tp.label, q.r));
  }

  // In new words: a rule asked in words no recorded question used, answered from the brain's facts
  const reworded = [];
  const rwStates = new Set();
  const rwTopics = new Set();
  for (const pass of [0, 1]) {
    for (const tp of TOPICS) {
      if (reworded.length >= 4) break;
      if (pass === 0 && rwTopics.has(tp.id)) continue;
      for (const c of states) {
        if (reworded.length >= 4 || (pass === 0 && rwTopics.has(tp.id))) break;
        if (rwStates.has(c.id)) continue;
        if (!qs.some((x) => x.state === c.id && x.topic === tp && answered(x))) continue;
        for (const w of NEW_WORDS[tp.id] || []) {
          const t = w.replace('{aS}', article(c.label)).replace('{S}', c.label);
          if (known.has(normText(t))) continue;
          const r = ask(rec, t);
          const top = r && (r.facts || [])[0];
          if (!r || r.kind !== 'on_file' || r.state !== c.id || !top || !tp.fact.test(top.claim || '')) continue;
          reworded.push(chip(t, t, r));
          rwStates.add(c.id);
          rwTopics.add(tp.id);
          break;
        }
      }
    }
  }

  // Wrong-state traps: a rule asked for a state with nothing on file for it, so the matching rules from
  // other states are set aside. A state the brain holds other rules for comes first.
  const traps = [];
  const trapStates = new Set();
  const targets = [...states.map((c) => c.id), ...TRAP_STATES.filter((id) => !held.get(id))];
  for (const tp of [TOPICS[3], TOPICS[0], TOPICS[2], TOPICS[1], TOPICS[4]]) {
    if (traps.length >= 4) break;
    const src = qs.find((x) => x.topic === tp && answered(x));
    if (!src) continue;
    const from = labelOf(src.state);
    for (const id of targets) {
      if (id === src.state || trapStates.has(id) || !STATES[id]) continue;
      const to = labelOf(id);
      const t = swapState(src.text, from, to);
      if (t === src.text) break;
      const r = ask(rec, t);
      if (!r || r.kind !== 'wrong_state' || r.state !== id || !(r.setAside || []).length) continue;
      traps.push(chip(t, tp.label, r));
      trapStates.add(id);
      break;
    }
  }

  // and a rule with no state named: the brain asks which state instead of picking one
  const src = qs.find((x) => x.topic && x.topic.id === 'ack' && answered(x));
  if (src) {
    const t = src.text.replace(new RegExp('\\b(an?) ' + labelOf(src.state) + ' insurer\\b'), 'an insurer');
    const r = t !== src.text && ask(rec, t);
    if (r && r.kind === 'need_state') traps.push(chip(t, 'No state named', r));
  }

  return [
    { id: 'state', label: 'By state', chips: byState },
    { id: 'rule', label: 'By rule', chips: byRule },
    { id: 'words', label: 'In new words', chips: reworded },
    { id: 'trap', label: 'Wrong-state traps', chips: traps },
  ].filter((g) => g.chips.length);
}

// ---- the gap -----------------------------------------------------------------------------

// days: [{ model }], the recorded days in order. brain: one answer from the brain in the recorded run
// (compare.js reuseOf: every question With Habitat answered from the brain, its small-model check
// included). web: Without Habitat's research, on average over every question it answered, and for each
// question the first time it was asked.
export function gapBasis(days) {
  const list = (days || []).filter((d) => d && d.model);
  const reuse = reuseOf(list);
  const all = [];
  const byText = new Map();
  list.forEach(({ model }, day) => {
    for (const q of model.questions) {
      const it = itemOf(model, 'without', q.n);
      if (!it || !it.reached || !it.ok || !isNum(it.costUsd) || !isNum(it.ms)) continue;
      all.push(it);
      const k = normText(q.text);
      if (!byText.has(k)) byText.set(k, { usd: it.costUsd, ms: it.ms, day, n: q.n });
    }
  });
  return {
    brain: { usd: reuse.reuseUsd, ms: reuse.reuseMs, n: reuse.n },
    web: { usd: avg(all.map((i) => i.costUsd)), ms: avg(all.map((i) => i.ms)), n: all.length },
    byText,
  };
}

// The gap for one question: the same question's recorded research when it was asked, otherwise the
// average. Multiples and the per-1,000 figures are worked out here, never typed in.
export function gapOf(basis, text) {
  if (!basis || !basis.brain || !isNum(basis.brain.usd) || !isNum(basis.brain.ms) || !basis.web || !isNum(basis.web.usd)) return null;
  const same = basis.byText.get(normText(text)) || null;
  const web = same ? { usd: same.usd, ms: same.ms } : { usd: basis.web.usd, ms: basis.web.ms };
  const brain = { usd: basis.brain.usd, ms: basis.brain.ms };
  return {
    brain, web, same: !!same, day: same ? same.day : null, brainN: basis.brain.n, webN: basis.web.n,
    costX: brain.usd > 0 ? web.usd / brain.usd : null,
    timeX: brain.ms > 0 ? web.ms / brain.ms : null,
    per1000: { brain: brain.usd * 1000, web: web.usd * 1000 },
  };
}
