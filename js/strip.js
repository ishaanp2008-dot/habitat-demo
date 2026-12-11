// The survey strip's queue. The ledger is the record and lands every step at
// its recorded moment; the strip is the picture, and a picture needs time to be
// read. So every With Habitat step's trail is walked on the strip, one after
// another in order, and each stays up long enough to be seen. Two steps that
// land in the same frame (an answer from memory takes about a millisecond) are
// both drawn, and the "Not reused" turn-back is held before anything replaces
// it. The strip may therefore run a little behind the ledger.
//
// No DOM in here: the page hands in the strip's own calls, so the timing can be
// checked offline (demo/dev/page-model.test.js).

export const STRIP_TIMES = {
  // the least time a trail is up, from the moment it starts, by what the step did
  min: { memory: 600, web: 900 },
  // after a trail has been walked it rests this long before the next one starts
  rest: 400,
  // the turn-back and its "set aside" mark stay this long after the trail is complete; never shortened
  refusal: 1600,
  // with more than this many steps waiting, ordinary steps give up their rest
  behind: 3,
};

// What a With Habitat step is to the strip: 'refusal' (Not reused), 'web' (the
// trail leaves the sheet) or 'memory' (it stops at a marker, or there is no trail).
// A research call that made no web search (searches: 0) does not leave the sheet.
export function stripKindOf(item) {
  if (!item || !item.ok) return 'memory';
  if (item.outcomeKey === 'not_reused') return 'refusal';
  if (item.half && typeof item.half.searches === 'number' && item.half.searches <= 0) return 'memory';
  if (item.outcomeKey === 'half_on_file') return item.half && item.half.gap && item.half.gap.how === 'model' ? 'memory' : 'web';
  return item.fromMemory ? 'memory' : 'web';
}

// walk(n): start walking question n's trail; returns a promise that settles when the
//          walk is over (at once when nothing moves: reduced motion, a hidden tab).
// snap(n): draw the sheet as it stood after question n, at once, ending any walk.
// tally(withDone, withoutDone): the strip's own place, and Without Habitat's count for its tally.
// onShow(n, waiting): the question now on the strip and how many are waiting behind it.
export function createStripQueue({
  kindOf, walk, snap, tally, onShow = () => {}, onError = () => {}, times = STRIP_TIMES,
  now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
}) {
  let shown = 0; // the question the strip shows or is walking; 0 is before the first
  let ledger = 0; // the last question With Habitat has finished in the ledger
  let withoutDone = 0;
  let cur = null; // { n, kind, t0, walkEnd } while its time on the strip is being kept
  let pending = []; // landed, not yet walked
  let timer = null;
  let turn = 0;

  const stopTimer = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  // When the next trail may replace the one on the strip; null while the walk is still going.
  function dueAt() {
    const c = cur;
    if (!c) return 0;
    if (c.walkEnd === null) return null;
    if (c.kind === 'refusal') return c.walkEnd + times.refusal;
    const min = times.min[c.kind] || times.min.memory;
    // far behind: an ordinary trail is still walked to its end and kept its least time, with no rest
    if (pending.length > times.behind) return Math.max(c.walkEnd, c.t0 + min);
    return Math.max(c.walkEnd + times.rest, c.t0 + min + times.rest);
  }

  function plan() {
    stopTimer();
    if (!pending.length) return;
    const due = dueAt();
    if (due === null) return; // the walk's own promise calls plan() again
    const wait = due - now();
    if (wait <= 0) next();
    else timer = setTimer(() => { timer = null; guarded(next); }, wait);
  }

  function next() {
    stopTimer();
    if (!pending.length) return;
    const n = pending.shift();
    const c = { n, kind: kindOf(n), t0: now(), walkEnd: null };
    const mine = ++turn;
    cur = c;
    shown = n;
    onShow(n, pending.length);
    const walked = walk(n);
    tally(n, withoutDone);
    const over = () => {
      if (mine !== turn || cur !== c) return;
      c.walkEnd = now();
      guarded(plan);
    };
    if (walked && typeof walked.then === 'function') walked.then(over, over);
    else over();
  }

  function guarded(fn) {
    try { fn(); } catch (err) { drop(); onError(err); }
  }

  function drop() {
    stopTimer();
    turn += 1;
    pending = [];
    cur = null;
  }

  // Everything waiting is let go and the strip shows the ledger's own place, at once.
  function flush() {
    drop();
    shown = ledger;
    snap(ledger);
    tally(ledger, withoutDone);
    onShow(ledger, 0);
  }

  return {
    // Called on every change of the race.
    //   landed: the questions With Habitat has just finished, in order (empty when nothing landed)
    //   mode: 'run' while the replay is playing, 'drain' when it has played to its end (what is
    //         waiting is still walked), 'stop' for a pause or any held moment (nothing stays queued)
    sync({ withDone, withoutDone: wo, landed = [], mode = 'stop' }) {
      const before = ledger;
      ledger = withDone;
      withoutDone = wo;
      const tail = pending.length ? pending[pending.length - 1] : shown;
      // these landings carry straight on from what the strip already has or is waiting to walk
      if (mode === 'run' && landed.length && landed[landed.length - 1] === withDone && tail === before) {
        for (const n of landed) pending.push(n);
        onShow(shown, pending.length);
        plan();
      } else if (tail !== withDone || (mode === 'stop' && pending.length)) {
        // a jump (skip, replay, a cap, a held moment), or a pause with trails still waiting
        flush();
        return;
      }
      tally(shown, withoutDone);
    },
    flush,
    // A new run on the strip: back to before the first question, nothing waiting. Draws nothing.
    reset() {
      drop();
      shown = 0;
      ledger = 0;
      withoutDone = 0;
      onShow(0, 0);
    },
    get shown() { return shown; },
    get waiting() { return pending.length; },
  };
}
