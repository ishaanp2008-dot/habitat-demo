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
export const normText = (t) => String(t || '').toLowerCase().replace(/[?.!\s]+$/, '').replace(/\s+/g, ' ').trim();

// Other words for acknowledging a claim, which the lookup has no word for: "confirm it got my claim",
// "confirm receipt", "send a receipt", "got my claim", "confirm my claim".
export const ACK_WORDS = /\bconfirm\w*\b[^?]*?\b(?:got|gets|getting|recei\w*)\b|\bconfirm\w*\s+(?:my|the|a|our|their|your|this)\s+claim\b|\breceipt\b|\b(?:got|received?)\s+(?:my|the|a|our|their|your|this)\s+claim\b/i;

// The rules the recorded questions ask about. test: a question about this rule only; fact: the words a
// fact must carry to answer it (a rewording is offered only when the fact the lookup puts first does).
export const TOPICS = [
  { id: 'ack', label: 'Acknowledge a claim', test: (t) => (/acknowledg/i.test(t) || ACK_WORDS.test(t)) && !/\b(accept|reject|deny|pay)\b/i.test(t), fact: /acknowledg/i },
  { id: 'decide', label: 'Accept or deny', test: (t) => /\baccept\b/i.test(t) && /\b(reject|deny)\b/i.test(t) && !/acknowledg|\bpay\b/i.test(t), fact: /\b(accept|reject|den)/i },
  { id: 'pay', label: 'Pay a claim', test: (t) => /\bpay\b/i.test(t) && !/acknowledg/i.test(t) && !/\baccept or (reject|deny)\b/i.test(t), fact: /\bpa(y|id|yment)/i },
  { id: 'limits', label: 'Auto liability limits', test: (t) => /liability limits/i.test(t), fact: /\$\s?\d|\d+\/\d+/ },
  { id: 'ce', label: 'Adjuster education', test: (t) => /continuing education/i.test(t), fact: /\bhours?\b/i },
];
export const topicOf = (t) => TOPICS.find((x) => x.test(t)) || null;

// ---- "From the brain" only for the rule asked --------------------------------------------
// The lookup (lib/recall.js) finds the facts whose words match; a question typed in new words can match
// a fact about another rule of the same state ("confirm it got my claim" against an education rule) or a
// special case of the right rule (the death-case limits for "minimum liability coverage"). So a typed
// question is shown as answered from the brain only when a fact the lookup found states the rule the
// question asks, and is not a special case the question does not name; that fact leads. Otherwise the
// answer is the lookup's own "Closest on file" path. Errs toward "closest", never toward a wrong answer.
// q: the words that ask for a rule. fact: the words a fact uses to state that rule (its own clause, not a
// passing mention: "unless the insurer pays the claim" in an acknowledgment rule is not the rule to pay).
export const RULES_ASKED = [
  { id: 'ack', q: new RegExp('acknowledg|' + ACK_WORDS.source, 'i'), fact: /acknowledg/i },
  { id: 'decide', q: /\baccept\w*|\breject\w*|\bden(?:y|ies|ied|ial)\b|\bdecid\w*|\bdecision\b|\bapprov\w*/i,
    fact: /\baccept(?:s|ed)?\s+or\s+(?:reject|den)\w*|\bpay or deny\b|\b(?:reject|deny)\s+(?:a|the)\s+claim\b/i },
  { id: 'pay', q: /\bpa(?:y|ys|id|ying|yment)\b/i, fact: /\b(?:must|to)\s+pay\b|\bpay or deny\b/i },
  { id: 'um', q: /\b(?:un|under)insured\b/i, fact: /\b(?:un|under)insured\b/i },
  { id: 'limits', q: /\bliabilit\w*|\bbodily injury\b|\bproperty damage\b|\b(?:auto|car|vehicle|driver)s?\b[^?]*\b(?:coverage|insurance|limits?|minimum)\b|\bminimum (?:coverage|limits?)\b/i,
    fact: /\$\s?\d|\b\d{2,3}\/\d{2,3}\b/ },
  { id: 'ce', q: /continuing education|\bce\b|\bhours?\b|\bcredits?\b|\bcourses?\b|\btraining\b/i, fact: /continuing education|\bhours?\b/i },
];
// Special cases a fact can be about: an exception, an extension, another case. Such a fact answers only a
// question that names its case. "Not an eligible surplus lines insurer" names the rule's own case.
export const SPECIAL_CASES = [
  { fact: /\bsurplus lines\b/i, q: /surplus/i },
  { fact: /\barson\b/i, q: /\barson\b|\bfire\b|\bsuspect/i },
  { fact: /\bcatastroph\w*|\bnatural disaster/i, q: /catastroph|disaster|hurricane|storm|weather|flood/i },
  { fact: /\bmore time\b/i, q: /more time|extension|\bextend|longer than|\bdelay/i },
  { fact: /\bresults? in (?:a )?death\b/i, q: /\bdeath\b|\bdies\b|\bdied\b|\bfatal|\bkilled\b/i },
  { fact: /\bto an agent\b/i, q: /\bagent\b/i },
  { fact: /\bnot in writing\b/i, q: /\bwrit|\boral\b|\bverbal\b|\bphone\b|\brecord/i },
  { fact: /\bclassroom\b/i, q: /classroom|\b20 years\b|\btwenty years\b/i },
];
const OWN_CASE = /\b(?:not|non|other than)[\s-]+(?:an?\s+)?(?:eligible\s+)?surplus lines\b(?:\s+insurers?)?/gi;
export function rulesAsked(text) {
  const t = String(text || '');
  const ids = RULES_ASKED.filter((x) => x.q.test(t));
  return ids.some((x) => x.id === 'um') ? ids.filter((x) => x.id !== 'limits') : ids;
}
// Does this fact state a rule the question asks, and only a case the question names?
export function statesRuleAsked(text, fact) {
  const claim = String((fact && fact.claim) || '');
  const asked = rulesAsked(text);
  if (!claim || !asked.length || !asked.some((x) => x.fact.test(claim))) return false;
  const own = claim.replace(OWN_CASE, ' ');
  return !SPECIAL_CASES.some((c) => c.fact.test(own) && !c.q.test(String(text || '')));
}
// r: one lookup result (HabitatRecall.ask). An answer found by the lookup ("on_file") keeps its kind only
// when one of its facts states the rule asked; that fact is shown first. Otherwise it becomes the lookup's
// "closest" kind with the same facts, said as not answering the question. Recorded answers asked before
// ("on_file_exact") are the run's own answers to that question and are left as they are.
export function onRuleAsked(r, text) {
  if (!r || r.kind !== 'on_file') return r;
  const facts = (r.facts || []).filter(Boolean);
  // a question that names a case ("when someone dies", "a surplus lines insurer") is answered by that case
  const named = SPECIAL_CASES.filter((c) => c.q.test(String(text || '')));
  const ofCase = (f) => named.some((c) => c.fact.test(String(f.claim || '').replace(OWN_CASE, ' ')));
  let i = named.length ? facts.findIndex((f) => statesRuleAsked(text, f) && ofCase(f)) : -1;
  if (i < 0) i = facts.findIndex((f) => statesRuleAsked(text, f));
  if (i === 0) return r;
  if (i > 0) return { ...r, facts: [facts[i], ...facts.slice(0, i), ...facts.slice(i + 1)] };
  return { ...r, kind: 'closest', closest: facts[0] || null, note: 'Closest on file. It does not answer this question.' };
}

// A typed question, asked of the brain: as typed first. When it asks to acknowledge a claim in other words
// (ACK_WORDS) and no fact found states that rule, it is asked once more with the rule's own verb; that answer
// is kept only when its lead fact states the rule the question asks (onRuleAsked on the words as typed).
export function askTyped(rec, text) {
  const t = String(text || '');
  const r = onRuleAsked(rec.ask(t), t);
  if (!r || r.kind === 'on_file' || r.kind === 'on_file_exact' || /acknowledg/i.test(t) || !ACK_WORDS.test(t)) return r;
  const t2 = t.replace(new RegExp('(?:' + ACK_WORDS.source + ')(?:\\s+(?:of|for)\\s+(?:my|the|a|our|their|your|this)\\s+claim)?', 'i'), 'acknowledge the claim');
  const r2 = onRuleAsked(rec.ask(t2), t);
  if (!r2 || r2.kind !== 'on_file' || r2.state !== r.state) return r;
  return { ...r2, question: r.question, ms: (Number(r.ms) || 0) + (Number(r2.ms) || 0) };
}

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
const ask = (rec, t) => { try { return onRuleAsked(rec.ask(t), t); } catch (e) { return null; } };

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

// days: [{ model }], the recorded days in order. One basis for both sides, so the two figures compare
// like with like: every question With Habitat answered from the brain in the recorded run (compare.js
// reuseOf), With Habitat's recorded average on those questions against Without Habitat's research of the
// same questions. free: how many of those brain answers cost $0 (an exact repeat, no model call); the
// rest paid for the small-model check that confirms the match.
export function gapBasis(days) {
  const list = (days || []).filter((d) => d && d.model);
  const reuse = reuseOf(list);
  let zero = 0;
  for (const { model } of list) {
    for (const it of model.lanes.with.items) {
      if (!it.reached || !it.ok || it.outcomeKey !== 'on_file') continue;
      const wo = itemOf(model, 'without', it.n);
      if (wo && wo.reached && wo.ok && it.costUsd === 0) zero++;
    }
  }
  return {
    brain: { usd: reuse.reuseUsd, ms: reuse.reuseMs, n: reuse.n, free: zero },
    web: { usd: reuse.researchUsd, ms: reuse.researchMs, n: reuse.n },
  };
}

// The gap: the same recorded averages for every question asked here (a single question's cost against an
// average would not compare like with like). Multiples and the per-1,000 figures are worked out here,
// never typed in.
export function gapOf(basis, text) {
  if (!basis || !basis.brain || !isNum(basis.brain.usd) || !isNum(basis.brain.ms) || !basis.web || !isNum(basis.web.usd) || !isNum(basis.web.ms)) return null;
  const web = { usd: basis.web.usd, ms: basis.web.ms };
  const brain = { usd: basis.brain.usd, ms: basis.brain.ms };
  return {
    brain, web, n: basis.brain.n, free: basis.brain.free,
    costX: brain.usd > 0 ? web.usd / brain.usd : null,
    timeX: brain.ms > 0 ? web.ms / brain.ms : null,
    per1000: { brain: brain.usd * 1000, web: web.usd * 1000 },
  };
}
