// Number and date formats. Every number on the page goes through here so
// the unit is always attached and the width never jumps.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// $0.0412 for per-question money.
export function usd4(x) {
  return isNum(x) ? '$' + x.toFixed(4) : 'no figure';
}

// In a table cell a paid amount that rounds to $0.0000 is "<$0.0001", so it never reads as free;
// only a step whose recorded cost is exactly 0 shows $0.0000.
export function usdCell(x) {
  return isNum(x) && x > 0 && x < 0.00005 ? '<$0.0001' : usd4(x);
}

// $2.00 for caps.
export function usd2(x) {
  return isNum(x) ? '$' + x.toFixed(2) : 'no figure';
}

// $1,234 for monthly projections; keeps cents under $100.
export function usdRound(x) {
  if (!isNum(x)) return 'no figure';
  if (Math.abs(x) < 100) return '$' + x.toFixed(2);
  return '$' + Math.round(x).toLocaleString('en-US');
}

// 38.2 s
export function secs(ms) {
  return isNum(ms) ? (ms / 1000).toFixed(1) + ' s' : 'no figure';
}

// In a sentence a memory answer is "under 0.1 s" and "no cost", never
// "0.0 s for $0.0000". The same wording as the map's scale bar.
export function secsSaid(ms) {
  if (!isNum(ms)) return 'no figure';
  return ms < 50 ? 'under 0.1 s' : secs(ms);
}
export function usdSaid(x) {
  if (!isNum(x)) return 'no figure';
  if (x === 0) return 'no cost';
  if (x < 0.00005) return 'under $0.0001';
  return usd4(x);
}

// 44.9%
export function pct1(x) {
  return isNum(x) ? Math.abs(x).toFixed(1) + '%' : 'no figure';
}

export function whole(x) {
  return isNum(x) ? Math.round(x).toLocaleString('en-US') : 'no figure';
}

// 1,240 hours, 12.4 hours, 0.3 hours
export function hours(ms) {
  if (!isNum(ms)) return 'no figure';
  const h = ms / 3600000;
  if (h >= 100) return Math.round(h).toLocaleString('en-US') + ' hours';
  return h.toFixed(1) + ' hours';
}

// 11 December 2026, on the viewer's own calendar, so a run recorded in the
// evening does not read as tomorrow's.
export function dateLong(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'an unknown date';
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}

// 2.5x, 3x, 12x. Below 1 the replay is slower than the recording.
export function speedText(factor) {
  if (!isNum(factor) || factor <= 0) return '1x';
  if (factor >= 10) return Math.round(factor) + 'x';
  const r = Math.round(factor * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)) + 'x';
}

export function plural(n, one, many) {
  return n === 1 ? one : many;
}

// "Cargill", "Cargill and Publix", "Cargill, Publix and Bechtel"
export function listWords(items) {
  const xs = items.filter(Boolean);
  if (xs.length <= 1) return xs.join('');
  return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

// ---- Slider scales (pure, so the tests can check both directions) ------------

// Two significant figures: 1,000 1,100 ... 9,900 10,000 11,000 ...
export function round2sig(x) {
  if (!isNum(x) || x <= 0) return 0;
  return Number(x.toPrecision(2));
}

// A slider over round figures: position 0..steps walks every two-significant-figure
// value from min to max (1,000 1,100 ... 9,900 10,000 11,000 ...), so each step of
// the slider is a different number. posOf gives the nearest position to any value.
export function sigScale(min, max) {
  const values = [];
  for (let e = Math.floor(Math.log10(min)); values.length < 2000; e++) {
    let over = false;
    for (let m = 10; m <= 99; m++) {
      const v = Number((m * Math.pow(10, e - 1)).toPrecision(2));
      if (v < min * (1 - 1e-9)) continue;
      if (v > max * (1 + 1e-9)) { over = true; break; }
      values.push(v);
    }
    if (over) break;
  }
  const steps = values.length - 1;
  const clamp = (pos) => Math.min(steps, Math.max(0, Math.round(Number(pos) || 0)));
  return {
    steps,
    valueAt: (pos) => values[clamp(pos)],
    posOf: (value) => {
      let best = 0;
      for (let i = 1; i <= steps; i++) {
        if (Math.abs(Math.log(values[i] / value)) < Math.abs(Math.log(values[best] / value))) best = i;
      }
      return best;
    },
  };
}

// A log slider: position 0..steps maps to min..max.
export function logScale(min, max, steps) {
  const span = Math.log10(max / min);
  return {
    valueAt: (pos) => min * Math.pow(10, (Math.min(steps, Math.max(0, pos)) / steps) * span),
    posOf: (value) => Math.round((Math.log10(Math.min(max, Math.max(min, value)) / min) / span) * steps),
  };
}
