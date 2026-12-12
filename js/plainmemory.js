// Pure: what a memory without Habitat's state check would have answered.
//
// Most agent memory serves the stored fact that best matches the question's
// words, whatever state it is about. With Habitat checks the state, sets
// another state's facts aside (outcome "not_reused") and researches instead.
//
// For every set-aside moment in the runs, this ranks all the facts on file at
// that step (filed before it, of any state) with the brain's own word lookup
// (core.js bm25, as bundled in lib/recall.js, with the same settings the runs
// used), takes the top one, and grades it as if a plain memory had served it
// as the answer, with the same grader the page shows (HabitatGrade). When the
// top fact is the asked state's own, that moment is not a wrong-state answer;
// it is still graded. Nothing is typed in: every count comes from the run
// files, the lookup and the grader. No DOM, so a test can check it.

// The lookup: window.HabitatRecall._core on the page (lib/recall.js); a test passes its own.
function lookupOf(lookup) {
  if (lookup) return lookup;
  const g = typeof globalThis !== 'undefined' ? globalThis : null;
  return g && g.HabitatRecall && g.HabitatRecall._core ? g.HabitatRecall._core : null;
}

// The facts on file just before step n, as the lookup's documents. A fact's "uses" is how many earlier steps
// used it (core gives a small lift to facts used before): its uses in this run before step n, plus, for a fact
// carried over from an earlier run (filed at step 0), all its uses in the earlier runs.
export function factsOnFileAt(run, n, priorUses, jurisdiction) {
  const facts = Array.isArray(run && run.facts) ? run.facts : [];
  const out = [];
  for (const f of facts) {
    if (!f || typeof f.claim !== 'string' || !f.claim.trim() || !Number.isInteger(f.filedAtStep) || f.filedAtStep >= n) continue;
    const used = Array.isArray(f.usedAtSteps) ? f.usedAtSteps.filter((u) => Number.isInteger(u) && u < n).length : 0;
    const carried = f.filedAtStep === 0 && priorUses ? priorUses.get(f.id) || 0 : 0;
    out.push({ id: f.id, claim: f.claim, context: { entity_type: f.contextId, jurisdiction: jurisdiction || 'US' }, uses: used + carried });
  }
  return out;
}

export function plainMemoryOf(runs, grader, lookup) {
  if (!grader || typeof grader.gradeAnswer !== 'function') return null;
  const L = lookupOf(lookup);
  if (!L || typeof L.bm25 !== 'function') return null;
  const R = Object.assign({}, L.RETRIEVAL_DEFAULTS || {});
  const table = L.SCOPE_TABLE || {};
  if (!R.aliases && table.aliases) R.aliases = table.aliases;
  const out = { moments: 0, wrong: 0, rightByChance: 0, notGraded: 0, otherState: 0, sameState: 0, items: [] };
  const priorUses = new Map();
  (runs || []).forEach((run, runIndex) => {
    if (!run || !Array.isArray(run.steps)) return;
    const questions = Array.isArray(run.questions) ? run.questions : [];
    for (const step of run.steps) {
      const w = step && step.with;
      if (!w || w.outcome !== 'not_reused') continue;
      const q = questions.find((x) => x && x.n === step.n);
      if (!q || typeof q.text !== 'string') continue;
      let ranked = [];
      try { ranked = L.bm25(q.text, factsOnFileAt(run, step.n, priorUses, table.jurisdiction), R) || []; } catch { ranked = []; }
      const top = ranked[0] && ranked[0].doc;
      if (!top) continue;
      const refused = Array.isArray(w.refused) ? w.refused : [];
      const setAside = refused.find((f) => f && typeof f.claim === 'string' && f.claim.trim()) || null;
      let g = null;
      try { g = grader.gradeAnswer(q.text, top.claim, q.contextId); } catch { g = null; }
      const verdict = g && g.verdict;
      // the figure the served fact gives and the one the law sets, as the grader read them ("30th business
      // day" against "7 calendar days"), from the rule that decided the verdict
      const rules = g && Array.isArray(g.rules) ? g.rules.filter(Boolean) : [];
      const rule = rules.find((x) => x.verdict === verdict) || rules[0] || null;
      const servedState = (top.context && top.context.entity_type) || null;
      const sameState = servedState === q.contextId;
      out.moments++;
      if (sameState) out.sameState++; else out.otherState++;
      if (verdict === 'wrong') out.wrong++;
      else if (verdict === 'right') out.rightByChance++;
      else out.notGraded++;
      out.items.push({
        runId: run.id,
        runIndex,
        n: step.n,
        question: q.text,
        contextId: q.contextId,
        servedFactId: top.id,
        servedState,
        servedClaim: top.claim,
        sameState,
        setAsideState: setAside ? setAside.contextId || null : null,
        verdict: verdict || 'not graded',
        why: (g && g.why) || '',
        found: rule && typeof rule.found === 'string' && rule.found ? rule.found : null,
        expected: rule && typeof rule.expected === 'string' && rule.expected ? rule.expected : null,
      });
    }
    // what this run used, for the facts the next run carries over
    for (const f of Array.isArray(run.facts) ? run.facts : []) {
      if (f && f.id && Array.isArray(f.usedAtSteps)) priorUses.set(f.id, (priorUses.get(f.id) || 0) + f.usedAtSteps.length);
    }
  });
  return out;
}

// The same for the page's prepared runs (model.js prepare()): null without the grader or the lookup, when it
// throws, for test data (a run that is not a real recording or a live run on the visitor's key), or when no
// answer set another state's rule aside (then there is nothing to say).
export function plainOfModels(models, grader, lookup) {
  const list = (models || []).filter(Boolean);
  if (!grader || typeof grader.gradeAnswer !== 'function' || !list.length || list.some((m) => m.isMock || !m.run)) return null;
  let pm = null;
  try { pm = plainMemoryOf(list.map((m) => m.run), grader, lookup); } catch { pm = null; }
  return pm && pm.moments > 0 ? pm : null;
}

// The counterfactual in plain words, from the counts (behind the "?" on the opening, and under the tile on the
// results): "Plain memory is a what-if: a memory that serves the stored fact closest in words, with no state
// check. At these 13 questions it would have served another state's rule 11 times. Graded: 11 wrong, 2 not
// graded." '' when there is no such moment.
export function plainSentence(pm) {
  if (!pm || !pm.moments) return '';
  const parts = [];
  if (pm.wrong) parts.push(pm.wrong + ' wrong');
  if (pm.rightByChance) parts.push(pm.rightByChance + ' right');
  if (pm.notGraded) parts.push(pm.notGraded + ' not graded');
  const other = Number.isInteger(pm.otherState) ? pm.otherState : pm.moments;
  const at = pm.moments === 1 ? 'At this question' : 'At these ' + pm.moments + ' questions';
  const served = pm.moments === 1
    ? (other ? 'it would have served another state’s rule.' : 'it would have served a fact about the right state.')
    : other === pm.moments ? 'it would have served another state’s rule each time.'
      : 'it would have served another state’s rule ' + other + (other === 1 ? ' time.' : ' times.');
  return 'Plain memory is a what-if: a memory that serves the stored fact closest in words, with no state check. '
    + at + ' ' + served + (parts.length ? ' Graded: ' + parts.join(', ') + '.' : '');
}
