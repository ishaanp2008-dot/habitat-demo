/* Habitat centerpiece: the web rebuilt for agents, with the brain at its center.
 * Defines window.HabitatBrain.create(container, options). See SPEC-B (section 6) for the interface.
 * Two views of one scene:
 *   'ecosystem': the whole place. The core brain (the field's shared, vetted knowledge) is the base, your
 *                company brain sits on top of it, other companies' private brains around it, your agents at
 *                work, and the open web as the far field.
 * highlight('agents' | 'company' | 'core' | 'web' | null) makes one part stand out in either view.
 *   'hero' | 'race' | 'ask' | 'rest': the camera moves in to your company brain (live), with the core brain
 *                still in view below it as the layer underneath.
 *   'opening' (1.3.0): the ecosystem framed on your company brain, large: the core brain rising under it, the
 *                open web a ring around it, your agents at work; only the two brains are labeled at rest.
 * WebGL through three.js r128 (global THREE) when present; otherwise a canvas2d version of the same model.
 * In the company brain every mark is data: regions are the run's states, nodes are the run's facts, pulses are
 * recorded steps. The ecosystem view adds an illustration of agents at work: no numbers (a trip into the brain
 * lights a fact that is really on file).
 * 1.3.0 also: a state says "Texas · 7 facts on file" on hover and emits pick on click, tap or Enter (the arrow
 * keys go through the states); states(), stateAnchor(id), pointState(id, opt), keepClear(rects), the 'point'
 * event, --brain-zoom on the container; play() captions its moments ("Texas · from the brain", "Texas rule
 * set aside", "Filed 2 facts"); every label is 13px or more. */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  var DEFAULT_NOTICE = 'Agent research from public sources. Not legal advice. Not reviewed by a lawyer.';
  // Each token is read from the container's CSS; a list means "the first one that is set".
  var TOKENS = {
    bg: [['--brain-bg'], '#07080A'], ink: [['--brain-ink'], '#C9D2E3'], accent: [['--brain-accent', '--brain'], '#45F0A5'],
    company: [['--brain-company', '--brain-accent'], '#45F0A5'], agents: [['--brain-agents', '--brain-accent'], '#6CCBFF'],
    refuse: [['--brain-refuse', '--warn'], '#FFC444'], other: [['--brain-other'], '#FF7B5C'], trip: [['--brain-trip', '--brain-other'], '#FF7B5C'],
    web: [['--brain-web'], '#4A4F66'], dim: [['--brain-dim'], '#5B6478'], core: [['--brain-core'], '#A896FF'], core2: [['--brain-core-2'], ''],
    ghost: [['--brain-ghost'], '#9AA7C0']
  };
  // oc: points per other company's brain; core: points on the core brain's contour lines
  var TIERS = {
    high: { cortex: 26000, core: 12000, web: 3000, oc: 1500, pr: 2 },
    auto: { cortex: 18000, core: 9000, web: 2400, oc: 1100, pr: 1.5 },
    low: { cortex: 9000, core: 5200, web: 1400, oc: 650, pr: 1 },
    c2d: { cortex: 3500, core: 2600, web: 600, oc: 320, pr: 1 }
  };
  var MODES = {
    // fill: the brain's height as a share of the box height; fillW: its length as a share of the box width
    // (the smaller wins); ring: the open web's radius as a multiple of the brain's half length;
    // lift: how far the brain sits above the box's center, as a share of its height (room for the core below)
    ecosystem: { eco: 1, yaw: -18, pitch: 13, fill: 0.84, fillW: 0.9, ring: 1.22, base: 1.9, gain: 1.75 },
    // the opening: the same place, framed on your company brain (large and dense), the core brain rising under it, the open web a ring around it,
    // your agents at work around it; only the two brains are labeled at rest
    opening: { eco: 1, you: 1, wring: 0, yaw: -16, pitch: 14, fill: 0.46, fillW: 0.5, ring: 1.65, base: 2.35, gain: 1.75, lift: 0.13 },
    hero: { yaw: -62, pitch: 18, fill: 0.7, fillW: 0.62, ring: 1.22, base: 2.3, gain: 1.7, lift: 0.07 },
    race: { yaw: -58, pitch: 22, fill: 0.68, fillW: 0.64, ring: 1.10, base: 2.1, gain: 1.65, lift: 0.04 },
    ask: { yaw: -58, pitch: 22, fill: 0.68, fillW: 0.64, ring: 1.12, base: 2.1, gain: 1.6, lift: 0.04 },
    rest: { yaw: -62, pitch: 16, fill: 0.60, fillW: 0.60, ring: 1.22, base: 2.3, gain: 1.7, lift: 0.07 }
  };
  var PARTS = ['agents', 'company', 'core', 'web'];
  // The ecosystem's layout, relative to the core brain's center (y up, z toward the viewer of the ecosystem view):
  // [angle around the core in degrees, distance from its axis, height above its center, scale].
  // The first row is your company brain (on top of the core, so the core stays under it in the company view);
  // the rest are other companies around it.
  var ECO = {
    coreScale: 1.7, coreRot: 72,
    rows: [[-30, 0.55, 2.6, 1], [58, 3.05, 1.55, 0.5], [108, 3.15, 2.3, 0.46], [158, 2.95, 1.7, 0.44],
      [-150, 3.0, 2.35, 0.45], [-96, 3.15, 1.5, 0.47]],
    // how each brain is turned in the ecosystem view: a three-quarter side view, swaying a little
    face: [64, 74, 84, 60, 80, 70],
    webR: 7.2
  };
  // State hues: the page's own tokens when it has them (--brain-st-<id>, --st-ca ..., --brain-state-N), so a CA
  // row and the CA region match. The defaults keep clear of the event colors (mint brain, amber refusal, coral web).
  var HUE_KEY = { california: 'ca', florida: 'fl', georgia: 'ga', new_york: 'ny', ohio: 'oh', texas: 'tx' };
  var STATE_HUES = { tx: [0.76, 0.14, 32], ca: [0.78, 0.115, 232], fl: [0.80, 0.115, 190], ny: [0.75, 0.135, 322], oh: [0.85, 0.115, 98], ga: [0.79, 0.12, 0] };
  var EXTRA_HUES = [262, 210, 345, 120, 20, 300, 180, 50];
  function oklch(L, C, hDeg) {
    var h = hDeg * Math.PI / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    var l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    var l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    var r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, bb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    function gam(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
    return [gam(r), gam(g), gam(bb)];
  }
  function stateName(id) {
    return String(id || '').split('_').map(function (w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }).join(' ');
  }
  var DEG = Math.PI / 180;
  var OPEN_FACE = 70;   // the opening's view: the brain turned this many degrees from the camera, a three-quarter side view
  var BRAIN_C = [0, 0.02, -0.06];   // a point well inside the cerebrum, used for directions
  var TARGET_Y = 0.0;

  // State centroids: postal, snake_case id, latitude, longitude.
  var STATE_ROWS = ('AL alabama 32.8 -86.8|AK alaska 61.4 -152.3|AZ arizona 34.3 -111.7|AR arkansas 34.9 -92.4|' +
    'CA california 37.2 -119.5|CO colorado 39.0 -105.5|CT connecticut 41.6 -72.7|DE delaware 39.0 -75.5|' +
    'DC district_of_columbia 38.9 -77.0|FL florida 28.6 -82.4|GA georgia 32.7 -83.4|HI hawaii 20.8 -156.3|' +
    'ID idaho 44.4 -114.6|IL illinois 40.0 -89.2|IN indiana 39.9 -86.3|IA iowa 42.1 -93.5|KS kansas 38.5 -98.4|' +
    'KY kentucky 37.5 -85.3|LA louisiana 31.1 -92.0|ME maine 45.4 -69.2|MD maryland 39.0 -76.8|' +
    'MA massachusetts 42.3 -71.8|MI michigan 44.3 -85.4|MN minnesota 46.3 -94.3|MS mississippi 32.7 -89.7|' +
    'MO missouri 38.4 -92.5|MT montana 47.0 -109.6|NE nebraska 41.5 -99.8|NV nevada 39.3 -116.6|' +
    'NH new_hampshire 43.7 -71.6|NJ new_jersey 40.2 -74.7|NM new_mexico 34.4 -106.1|NY new_york 42.9 -75.5|' +
    'NC north_carolina 35.6 -79.4|ND north_dakota 47.5 -100.5|OH ohio 40.3 -82.8|OK oklahoma 35.6 -97.5|' +
    'OR oregon 43.9 -120.6|PA pennsylvania 40.9 -77.8|RI rhode_island 41.7 -71.5|SC south_carolina 33.9 -80.9|' +
    'SD south_dakota 44.4 -100.2|TN tennessee 35.9 -86.4|TX texas 31.5 -99.3|UT utah 39.3 -111.7|' +
    'VT vermont 44.1 -72.7|VA virginia 37.5 -78.9|WA washington 47.4 -120.5|WV west_virginia 38.6 -80.6|' +
    'WI wisconsin 44.6 -89.9|WY wyoming 43.0 -107.6').split('|');
  var GEO = {};
  STATE_ROWS.forEach(function (row) {
    var p = row.split(' '); var v = { lat: +p[2], lon: +p[3] };
    GEO[p[0].toLowerCase()] = v; GEO[p[1]] = v;
  });

  function hashStr(s) {
    s = String(s); var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function v3(x, y, z) { return [x, y, z]; }
  function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vlen(a) { return Math.sqrt(vdot(a, a)); }
  function vnorm(a) { var l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function vlerp(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function vdist(a, b) { return vlen(vsub(a, b)); }
  function rotY(p, s) { var c = Math.cos(s), n = Math.sin(s); return [p[0] * c + p[2] * n, p[1], -p[0] * n + p[2] * c]; }

  // ---------------------------------------------------------------------------------------------
  // Geometry. Self-contained so it can run inside a Worker made from its own source.
  function Geo() {
    function mulberry32(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }
    function makeNoise(seed) {
      var rnd = mulberry32(seed), p = new Uint8Array(256), i;
      for (i = 0; i < 256; i++) p[i] = i;
      for (i = 255; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = p[i]; p[i] = p[j]; p[j] = t; }
      var perm = new Uint8Array(512), pm = new Uint8Array(512);
      for (i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
      var g = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1];
      var F3 = 1 / 3, G3 = 1 / 6;
      return function (xin, yin, zin) {
        var n0 = 0, n1 = 0, n2 = 0, n3 = 0;
        var s = (xin + yin + zin) * F3;
        var i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
        var t = (i + j + k) * G3;
        var x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
        var i1, j1, k1, i2, j2, k2;
        if (x0 >= y0) {
          if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
          else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
          else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
        } else {
          if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
          else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
          else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
        }
        var x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
        var x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
        var x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
        var ii = i & 255, jj = j & 255, kk = k & 255, gi, tt;
        tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
        if (tt > 0) { gi = pm[ii + perm[jj + perm[kk]]] * 3; tt *= tt; n0 = tt * tt * (g[gi] * x0 + g[gi + 1] * y0 + g[gi + 2] * z0); }
        tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
        if (tt > 0) { gi = pm[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; tt *= tt; n1 = tt * tt * (g[gi] * x1 + g[gi + 1] * y1 + g[gi + 2] * z1); }
        tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
        if (tt > 0) { gi = pm[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; tt *= tt; n2 = tt * tt * (g[gi] * x2 + g[gi + 1] * y2 + g[gi + 2] * z2); }
        tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
        if (tt > 0) { gi = pm[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; tt *= tt; n3 = tt * tt * (g[gi] * x3 + g[gi + 1] * y3 + g[gi + 2] * z3); }
        return 32 * (n0 + n1 + n2 + n3);
      };
    }
    var SEED = 0x4841;
    var sn = makeNoise(SEED);
    var rndO = mulberry32(SEED ^ 0x9e37);
    var OFF = []; for (var oi = 0; oi < 18; oi++) OFF.push(rndO() * 200 - 100);

    // part table: center x (times h), y, z, radii, kind (0 cortex, 1 cerebellum)
    var PT = [
      [0.43, 0.12, -0.06, 0.42, 0.70, 0.88, 0],
      [0.40, 0.06, 0.50, 0.38, 0.52, 0.50, 0],
      [0.35, -0.02, -0.70, 0.33, 0.44, 0.36, 0],
      [0.55, -0.30, 0.18, 0.27, 0.24, 0.50, 0],
      [0.25, -0.46, -0.60, 0.30, 0.20, 0.27, 1]
    ];
    var EC = [], EB = [];
    [-1, 1].forEach(function (h) {
      PT.forEach(function (r) {
        var e = { c: [h * r[0], r[1], r[2]], r: [r[3], r[4], r[5]] };
        (r[6] ? EB : EC).push(e);
      });
    });
    var STEM_A = [0, -0.30, -0.24], STEM_B = [0, -0.96, -0.40];

    function ss(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
    function sdE(x, y, z, e) {
      var c = e.c, r = e.r;
      var X = (x - c[0]) / r[0], Y = (y - c[1]) / r[1], Z = (z - c[2]) / r[2];
      var k0 = Math.sqrt(X * X + Y * Y + Z * Z);
      var X1 = X / r[0], Y1 = Y / r[1], Z1 = Z / r[2];
      var k1 = Math.sqrt(X1 * X1 + Y1 * Y1 + Z1 * Z1);
      if (k1 < 1e-9) return -0.2;
      return k0 * (k0 - 1) / k1;
    }
    function smin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
    function smax(a, b, k) { return -smin(-a, -b, k); }
    function dCortex(x, y, z) {
      var d = sdE(x, y, z, EC[0]);
      for (var i = 1; i < EC.length; i++) d = smin(d, sdE(x, y, z, EC[i]), 0.12);
      var flat = smax(d, -(y + 0.46), 0.10);
      var m = Math.max(1 - ss(0.36, 0.48, Math.abs(x)), 1 - ss(-0.16, -0.04, z));
      d = d + (flat - d) * m;
      var fis = smax(d, 0.032 - Math.abs(x), 0.02);
      d = d + (fis - d) * ss(-0.30, -0.16, y);
      return d;
    }
    function dCereb(x, y, z) { return smin(sdE(x, y, z, EB[0]), sdE(x, y, z, EB[1]), 0.06); }
    function dStem(x, y, z) {
      var pax = x - STEM_A[0], pay = y - STEM_A[1], paz = z - STEM_A[2];
      var bax = STEM_B[0] - STEM_A[0], bay = STEM_B[1] - STEM_A[1], baz = STEM_B[2] - STEM_A[2];
      var h = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz);
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      var dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - (0.12 - 0.03 * h);
    }
    var lastPart = 0;
    function sdf(x, y, z) {
      var a = dCortex(x, y, z), b = dCereb(x, y, z), c = dStem(x, y, z);
      if (a <= b && a <= c) { lastPart = 0; return a; }
      if (b <= c) { lastPart = 1; return b; }
      lastPart = 2; return c;
    }
    var G = [0, 0, 0];
    function grad(x, y, z) {
      var e = 0.0015;
      var a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
      var gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d;
      var l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      G[0] = gx / l; G[1] = gy / l; G[2] = gz / l; return G;
    }
    function project(p, steps) {
      for (var s = 0; s < steps; s++) {
        var d = sdf(p[0], p[1], p[2]); var g = grad(p[0], p[1], p[2]);
        p[0] -= d * g[0]; p[1] -= d * g[1]; p[2] -= d * g[2];
      }
      return sdf(p[0], p[1], p[2]);
    }
    function foldS(x, y, z) {
      var wx = x + 0.30 * sn(1.35 * x + OFF[0], 1.35 * y + OFF[1], 1.35 * z + OFF[2]) + 0.12 * sn(2.9 * x + OFF[9], 2.9 * y + OFF[10], 2.9 * z + OFF[11]);
      var wy = y + 0.30 * sn(1.35 * x + OFF[3], 1.35 * y + OFF[4], 1.35 * z + OFF[5]) + 0.12 * sn(2.9 * x + OFF[12], 2.9 * y + OFF[13], 2.9 * z + OFF[14]);
      var wz = z + 0.30 * sn(1.35 * x + OFF[6], 1.35 * y + OFF[7], 1.35 * z + OFF[8]) + 0.12 * sn(2.9 * x + OFF[15], 2.9 * y + OFF[16], 2.9 * z + OFF[17]);
      return sn(1.00 * wx * 2.45, 0.85 * wy * 2.45, 1.15 * wz * 2.45);
    }
    // groove, crest and depth factor for a surface point of a given part
    function folds(x, y, z, part, out) {
      var groove = 0, crest = 0, deep = 1;
      if (part === 0) {
        var s = Math.abs(foldS(x, y, z));
        groove = 1 - ss(0.0, 0.26, s); crest = ss(0.40, 0.80, s);
        if (Math.abs(x) > 0.30 && z > -0.42 && z < 0.58 && y < 0.25) {
          var dS = Math.abs(y - (-0.07 - 0.30 * (z - 0.05)));
          var gs = (1 - ss(0, 0.05, dS)) * ss(-0.42, -0.25, z) * (1 - ss(0.42, 0.58, z)) * ss(0.30, 0.40, Math.abs(x));
          if (gs > groove) groove = gs;
          deep = 1 + 0.8 * gs; crest *= 1 - gs;
        }
      } else if (part === 1) {
        var yl = y + 0.46;
        var sv = Math.abs(Math.sin(46 * (yl * 0.9 + 0.15 * sn(3 * x, 3 * y, 3 * z))));
        groove = 1 - ss(0, 0.25, sv); crest = ss(0.6, 0.95, sv);
      }
      out[0] = groove; out[1] = crest; out[2] = deep;
    }
    function ellArea(r) {
      var p = 1.6075, a = Math.pow(r[0], p), b = Math.pow(r[1], p), c = Math.pow(r[2], p);
      return 4 * Math.PI * Math.pow((a * b + a * c + b * c) / 3, 1 / p);
    }

    function build(opt) {
      var N = opt.n, NC = opt.core;
      var rnd = mulberry32(SEED + 7);
      var prims = [];
      EC.forEach(function (e) { prims.push({ t: 'e', e: e, a: ellArea(e.r) }); });
      EB.forEach(function (e) { prims.push({ t: 'e', e: e, a: ellArea(e.r) }); });
      var sl = Math.sqrt(0.66 * 0.66 + 0.16 * 0.16);
      prims.push({ t: 's', a: 2 * Math.PI * 0.105 * sl });
      var totA = 0; prims.forEach(function (p) { totA += p.a; });
      var M = Math.round(N * 5 + 6000), MX = Math.round(M * 1.6);
      var cand = new Float32Array(MX * 3), cn = new Float32Array(MX * 3), cg = new Float32Array(MX), cc = new Float32Array(MX),
        cd = new Float32Array(MX), cp = new Uint8Array(MX);
      var kept = 0, tried = 0, out = [0, 0, 0];
      var ba = [STEM_B[0] - STEM_A[0], STEM_B[1] - STEM_A[1], STEM_B[2] - STEM_A[2]];
      var bl = Math.sqrt(ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2]);
      var bu = [ba[0] / bl, ba[1] / bl, ba[2] / bl];
      var e1 = [1, 0, 0], e2 = [0, bu[2], -bu[1]]; var l2 = Math.sqrt(e2[1] * e2[1] + e2[2] * e2[2]); e2[1] /= l2; e2[2] /= l2;
      for (var pi = 0; pi < prims.length; pi++) {
        var pr = prims[pi]; var cnt = Math.round(M * pr.a / totA);
        for (var q = 0; q < cnt; q++) {
          var p;
          if (pr.t === 'e') {
            var r = pr.e.r, mx = Math.max(r[1] * r[2], r[0] * r[2], r[0] * r[1]), u;
            for (;;) {
              var zz = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rr = Math.sqrt(1 - zz * zz);
              u = [rr * Math.cos(th), rr * Math.sin(th), zz];
              var w = Math.sqrt(Math.pow(u[0] * r[1] * r[2], 2) + Math.pow(u[1] * r[0] * r[2], 2) + Math.pow(u[2] * r[0] * r[1], 2));
              if (rnd() * mx < w) break;
            }
            p = [pr.e.c[0] + u[0] * r[0], pr.e.c[1] + u[1] * r[1], pr.e.c[2] + u[2] * r[2]];
          } else {
            var hh = rnd(), an = rnd() * Math.PI * 2, rad = 0.12 - 0.03 * hh;
            p = [STEM_A[0] + ba[0] * hh + (e1[0] * Math.cos(an) + e2[0] * Math.sin(an)) * rad,
              STEM_A[1] + ba[1] * hh + (e1[1] * Math.cos(an) + e2[1] * Math.sin(an)) * rad,
              STEM_A[2] + ba[2] * hh + (e1[2] * Math.cos(an) + e2[2] * Math.sin(an)) * rad];
          }
          tried++;
          var d0 = sdf(p[0], p[1], p[2]);
          if (d0 < -0.15) continue;
          var o0 = p[0], o1 = p[1], o2 = p[2];
          var d = project(p, 3);
          if (Math.abs(d) > 0.004) continue;
          var mv = Math.sqrt((p[0] - o0) * (p[0] - o0) + (p[1] - o1) * (p[1] - o1) + (p[2] - o2) * (p[2] - o2));
          if (mv > 0.15) continue;
          sdf(p[0], p[1], p[2]); var part = lastPart;
          var g = grad(p[0], p[1], p[2]);
          folds(p[0], p[1], p[2], part, out);
          if (kept >= MX - 4) break;
          // grooves get extra candidates nearby, so the thinning can pack them densely
          var extra = out[0] > 0.35 ? 2 : 0;
          for (var xe = 0; xe < extra && kept < MX - 4; xe++) {
            var jp = [p[0] + (rnd() - 0.5) * 0.02, p[1] + (rnd() - 0.5) * 0.02, p[2] + (rnd() - 0.5) * 0.02];
            if (Math.abs(project(jp, 2)) > 0.004) continue;
            sdf(jp[0], jp[1], jp[2]); if (lastPart !== part) continue;
            var o2 = [0, 0, 0]; folds(jp[0], jp[1], jp[2], part, o2);
            var gj = grad(jp[0], jp[1], jp[2]);
            cand[kept * 3] = jp[0]; cand[kept * 3 + 1] = jp[1]; cand[kept * 3 + 2] = jp[2];
            cn[kept * 3] = gj[0]; cn[kept * 3 + 1] = gj[1]; cn[kept * 3 + 2] = gj[2];
            cg[kept] = o2[0]; cc[kept] = o2[1]; cd[kept] = o2[2]; cp[kept] = part; kept++;
          }
          g = grad(p[0], p[1], p[2]);
          cand[kept * 3] = p[0]; cand[kept * 3 + 1] = p[1]; cand[kept * 3 + 2] = p[2];
          cn[kept * 3] = g[0]; cn[kept * 3 + 1] = g[1]; cn[kept * 3 + 2] = g[2];
          cg[kept] = out[0]; cc[kept] = out[1]; cd[kept] = out[2]; cp[kept] = part;
          kept++;
        }
      }
      var area = totA * kept / Math.max(1, tried);
      // order of processing: a seeded shuffle
      var order = new Uint32Array(kept); for (var i = 0; i < kept; i++) order[i] = i;
      for (i = kept - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = order[i]; order[i] = order[j]; order[j] = t; }

      function thin(target, bias, fac) {
        var r0 = fac * Math.sqrt(area / target), cell = 1.25 * r0, grid = new Map(), res = [], rads = new Float32Array(kept);
        for (var oi = 0; oi < kept; oi++) {
          var k = order[oi];
          var ri = bias ? r0 * (1.25 + (0.68 - 1.25) * cg[k]) : r0;
          var x = cand[k * 3], y = cand[k * 3 + 1], z = cand[k * 3 + 2];
          var ix = Math.floor(x / cell), iy = Math.floor(y / cell), iz = Math.floor(z / cell), ok = true;
          for (var a = -1; a <= 1 && ok; a++) for (var b = -1; b <= 1 && ok; b++) for (var c = -1; c <= 1 && ok; c++) {
            var lst = grid.get(((ix + a) * 73856093) ^ ((iy + b) * 19349663) ^ ((iz + c) * 83492791));
            if (!lst) continue;
            for (var m = 0; m < lst.length; m++) {
              var o = lst[m], dx = cand[o * 3] - x, dy = cand[o * 3 + 1] - y, dz = cand[o * 3 + 2] - z, rr2 = (ri + rads[o]) * 0.5;
              if (dx * dx + dy * dy + dz * dz < rr2 * rr2) { ok = false; break; }
            }
          }
          if (!ok) continue;
          rads[k] = ri;
          var key = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
          var l = grid.get(key); if (!l) { l = []; grid.set(key, l); } l.push(k);
          res.push(k);
        }
        // seeded shuffle of the kept set, then cut to the target
        for (var s = res.length - 1; s > 0; s--) { var j2 = Math.floor(rnd() * (s + 1)); var t2 = res[s]; res[s] = res[j2]; res[j2] = t2; }
        return res;
      }
      // the area estimate is rough (parts overlap), so correct the spacing once from the first count
      var fac = 0.72, keep = thin(N, true, fac);
      if (keep.length < N * 0.95 || keep.length > N * 1.3) { fac *= Math.sqrt(keep.length / (N * 1.04)); keep = thin(N, true, fac); }
      if (keep.length > N) keep.length = N;
      var n = keep.length;
      var pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), groove = new Float32Array(n), crest = new Float32Array(n),
        deep = new Float32Array(n), part = new Float32Array(n);
      for (i = 0; i < n; i++) {
        var k = keep[i];
        pos[i * 3] = cand[k * 3]; pos[i * 3 + 1] = cand[k * 3 + 1]; pos[i * 3 + 2] = cand[k * 3 + 2];
        nrm[i * 3] = cn[k * 3]; nrm[i * 3 + 1] = cn[k * 3 + 1]; nrm[i * 3 + 2] = cn[k * 3 + 2];
        groove[i] = cg[k]; crest[i] = cc[k]; deep[i] = cd[k]; part[i] = cp[k];
      }
      void NC;
      return { n: n, pos: pos, nrm: nrm, groove: groove, crest: crest, deep: deep, part: part, area: area };
    }

    // The core brain's material: the same anatomy cut into even horizontal slices, each slice's outline drawn as
    // a fine dotted line. It reads as a mapped, structured atlas next to the company brain's organic cloud.
    // Returns about `total` points; per point its slice height (0 bottom .. 1 top) and its hemisphere.
    function contours(total, levels) {
      var LV = levels || 26, y0 = -0.50, y1 = 0.79, runs = [], len = 0, NA = 300;
      for (var li = 0; li < LV; li++) {
        var y = y0 + (y1 - y0) * li / (LV - 1);
        for (var hs = -1; hs <= 1; hs += 2) {
          var cx = hs * 0.40, cz = -0.08, pts = [], prev = -1;
          for (var ai = 0; ai <= NA; ai++) {
            var an = (ai % NA) / NA * Math.PI * 2 + (hs > 0 ? Math.PI : 0), dx = Math.cos(an), dz = Math.sin(an);
            var hit = -1, r, k;
            if (prev < 0) {
              for (k = 0; k <= 80; k++) { r = 1.6 - k * 0.02; if (sdf(cx + dx * r, y, cz + dz * r) < 0) { hit = r; break; } }
            } else {
              r = prev + 0.12;
              if (sdf(cx + dx * r, y, cz + dz * r) < 0) { for (k = 0; k < 40 && sdf(cx + dx * r, y, cz + dz * r) < 0; k++) r += 0.02; hit = r - 0.02; }
              else { for (k = 0; k < 90; k++) { r -= 0.02; if (r < 0.01) break; if (sdf(cx + dx * r, y, cz + dz * r) < 0) { hit = r; break; } } }
            }
            if (hit < 0) { prev = -1; pts.push(null); continue; }
            var lo = hit, hi = hit + 0.02;
            for (var b = 0; b < 7; b++) { var m = (lo + hi) / 2; if (sdf(cx + dx * m, y, cz + dz * m) < 0) lo = m; else hi = m; }
            prev = (lo + hi) / 2;
            var px = cx + dx * prev, pz = cz + dz * prev;
            // the gap between the hemispheres stays open; the stem is not part of the atlas
            if (px * hs < 0.05) { pts.push(null); continue; }
            sdf(px, y, pz); if (lastPart === 2) { pts.push(null); continue; }
            pts.push([px, y, pz]);
          }
          // split into runs at the gaps, keep the runs long enough to read as lines
          var cur = [];
          for (var q = 0; q < pts.length; q++) {
            var p = pts[q], last = cur.length ? cur[cur.length - 1] : null;
            if (!p || (last && Math.hypot(p[0] - last[0], p[2] - last[2]) > 0.09)) { if (cur.length > 3) runs.push({ pts: cur, lv: li / (LV - 1), hs: hs }); cur = []; if (!p) continue; }
            cur.push(p);
          }
          if (cur.length > 3) runs.push({ pts: cur, lv: li / (LV - 1), hs: hs });
        }
      }
      runs.forEach(function (rn) { var L = 0; for (var i = 1; i < rn.pts.length; i++) L += Math.hypot(rn.pts[i][0] - rn.pts[i - 1][0], rn.pts[i][2] - rn.pts[i - 1][2]); rn.L = L; len += L; });
      var step = len / Math.max(200, total), out = [], lev = [], side = [];
      runs.forEach(function (rn) {
        var acc = step * 0.5, P = rn.pts;
        for (var i = 1; i < P.length; i++) {
          var a = P[i - 1], c = P[i], sl = Math.hypot(c[0] - a[0], c[2] - a[2]);
          while (acc <= sl) { var t = acc / (sl || 1); out.push(a[0] + (c[0] - a[0]) * t, a[1], a[2] + (c[2] - a[2]) * t); lev.push(rn.lv); side.push(rn.hs); acc += step; }
          acc -= sl;
        }
      });
      // each point's state: the 50 states laid over the surface by geography (west at the back, north on top),
      // as a shade from 0 to 1 that changes from one state's patch to the next
      var shade = new Float32Array(lev.length), rows = [];
      for (var si = 0; si < 50; si++) {
        var u = (si % 10 + 0.5) / 10, v = (Math.floor(si / 10) + 0.5) / 5;
        var th = (-150 + u * 300) * Math.PI / 180, yy = -0.42 + v * 1.12;
        rows.push([-Math.cos(th) * 0.8, yy, Math.sin(th) * 1.0, ((si * 37) % 50) / 49]);
      }
      for (var pi = 0; pi < lev.length; pi++) {
        var px = out[pi * 3], py = out[pi * 3 + 1], pz = out[pi * 3 + 2], bd = 1e9, bs = 0;
        var pl = Math.sqrt(px * px + (py - 0.1) * (py - 0.1) + pz * pz) || 1;
        for (var ri = 0; ri < 50; ri++) {
          var R = rows[ri], rl = Math.sqrt(R[0] * R[0] + (R[1] - 0.1) * (R[1] - 0.1) + R[2] * R[2]) || 1;
          var dd = 1 - (px * R[0] + (py - 0.1) * (R[1] - 0.1) + pz * R[2]) / (pl * rl);
          if (dd < bd) { bd = dd; bs = R[3]; }
        }
        shade[pi] = bs;
      }
      return { pos: new Float32Array(out), lev: new Float32Array(lev), side: new Float32Array(side), shade: shade, lv: LV };
    }

    function web(count) {
      // 96 sites: tight clumps of 10 to 18 points, so a trip out has a destination
      var rnd = mulberry32(SEED + 99), C = 96, centers = [], i;
      for (i = 0; i < C; i++) {
        var y = 0.86 * (1 - 2 * (i + 0.5) / C), r = Math.sqrt(1 - y * y), th = i * 2.399963 + (rnd() - 0.5) * 0.4;
        var d = [r * Math.cos(th), y + (rnd() - 0.5) * 0.06, r * Math.sin(th)];
        var l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); centers.push([d[0] / l, d[1] / l, d[2] / l]);
      }
      var sizes = [], tot = 0;
      for (i = 0; i < C; i++) { var s = 10 + Math.floor(rnd() * 9); sizes.push(s); tot += s; }
      var scale = Math.min(1, count / tot);
      var pts = [], off = [], clump = [], ctr = [];
      function gauss() { return (rnd() + rnd() + rnd() - 1.5) * 1.15; }
      for (i = 0; i < C; i++) {
        var c = centers[i], m = Math.max(4, Math.round(sizes[i] * scale));
        for (var j = 0; j < m; j++) {
          var p = [c[0] + gauss() * 0.045 / 3.0, c[1] + gauss() * 0.045 / 3.0, c[2] + gauss() * 0.045 / 3.0];
          var L = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
          pts.push(p[0] / L, p[1] / L, p[2] / L); off.push((rnd() * 2 - 1) * 0.08); clump.push(i); ctr.push(c[0], c[1], c[2]);
        }
      }
      return { centers: centers, pos: new Float32Array(pts), off: new Float32Array(off), clump: new Float32Array(clump), ctr: new Float32Array(ctr) };
    }
    return { build: build, web: web, contours: contours, sdf: sdf, grad: grad, project: project, noise: sn };
  }

  var GEO_MAIN = null;
  function geoMain() { return GEO_MAIN || (GEO_MAIN = Geo()); }

  function buildAsync(opt, sync) {
    return new Promise(function (resolve) {
      function local() { var g = geoMain(), r = g.build(opt); r.cc = g.contours(opt.core, opt.coreLv); resolve(r); }
      if (sync || typeof Worker === 'undefined' || typeof Blob === 'undefined' || !window.URL) { setTimeout(local, 0); return; }
      var w, url, done = false;
      try {
        var src = 'var G=(' + Geo.toString() + ')();onmessage=function(e){var r=G.build(e.data);r.cc=G.contours(e.data.core,e.data.coreLv);' +
          'postMessage(r,[r.pos.buffer,r.nrm.buffer,r.groove.buffer,r.crest.buffer,r.deep.buffer,r.part.buffer,r.cc.pos.buffer,r.cc.lev.buffer,r.cc.side.buffer,r.cc.shade.buffer]);};';
        url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        w = new Worker(url);
      } catch (e) { setTimeout(local, 0); return; }
      w.onmessage = function (e) { if (done) return; done = true; w.terminate(); URL.revokeObjectURL(url); resolve(e.data); };
      w.onerror = function () { if (done) return; done = true; try { w.terminate(); } catch (e2) { /* ignore */ } URL.revokeObjectURL(url); local(); };
      w.postMessage(opt);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Regions: the run's states laid onto the cortex, balanced, with borders and border distance.
  function buildKnn(cl) {
    var n = cl.n, P = cl.pos, K = 8;
    var cell = 2.6 * Math.sqrt(cl.area / n), grid = new Map(), i;
    function key(a, b, c) { return (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); }
    for (i = 0; i < n; i++) {
      var k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell));
      var l = grid.get(k); if (!l) { l = []; grid.set(k, l); } l.push(i);
    }
    var nb = new Int32Array(n * K).fill(-1), nd = new Float32Array(n * K).fill(1e9);
    for (i = 0; i < n; i++) {
      var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      var ix = Math.floor(x / cell), iy = Math.floor(y / cell), iz = Math.floor(z / cell), base = i * K;
      for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) for (var c = -1; c <= 1; c++) {
        var lst = grid.get(key(ix + a, iy + b, iz + c)); if (!lst) continue;
        for (var m = 0; m < lst.length; m++) {
          var j = lst[m]; if (j === i) continue;
          var dx = P[j * 3] - x, dy = P[j * 3 + 1] - y, dz = P[j * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d >= nd[base + K - 1]) continue;
          var s = K - 1;
          while (s > 0 && nd[base + s - 1] > d) { nd[base + s] = nd[base + s - 1]; nb[base + s] = nb[base + s - 1]; s--; }
          nd[base + s] = d; nb[base + s] = j;
        }
      }
      for (var q = 0; q < K; q++) nd[base + q] = Math.sqrt(nd[base + q]);
    }
    return { nb: nb, nd: nd, K: K };
  }

  function stateGeo(id) {
    var g = GEO[String(id).toLowerCase()];
    if (g) return { lon: clamp(g.lon, -125, -67), lat: clamp(g.lat, 25, 49) };
    var h = hashStr(id); return { lon: -125 + (h % 1000) / 1000 * 58, lat: 38 + ((h >>> 10) % 1000) / 1000 * 11 };
  }
  function stateDir(id) {
    var g = stateGeo(id);
    var th = (-150 + (g.lon + 125) / 58 * 300) * DEG;
    var y = -0.15 + (g.lat - 25) / 24 * 0.7;
    return vnorm([-Math.cos(th) * 0.8, y - BRAIN_C[1], Math.sin(th) * 1.0]);
  }
  // Where each state's region starts. The hub (the state with the most facts) straddles the top of both
  // hemispheres; the rest are hemisphere-local, west on the left hemisphere (the one the camera faces first),
  // east on the right, spread back to front by longitude and low to high by latitude.
  function regionPlan(states, hubId) {
    var K = states.length, plan = states.map(function () { return { side: 0, dir: [0, 1, 0] }; });
    if (!K) return plan;
    var hub = -1;
    for (var i = 0; i < K; i++) if (states[i].id === hubId) hub = i;
    var rest = []; for (i = 0; i < K; i++) if (i !== hub) rest.push(i);
    rest.sort(function (a, b) { return stateGeo(states[a].id).lon - stateGeo(states[b].id).lon || a - b; });
    if (hub < 0) { hub = rest[(rest.length - 1) >> 1]; rest.splice((rest.length - 1) >> 1, 1); }
    // an odd count left over would overfill one hemisphere: the middle one also straddles, at the back
    var hub2 = -1;
    if (rest.length % 2 === 1) { hub2 = rest[(rest.length - 1) >> 1]; rest.splice((rest.length - 1) >> 1, 1); }
    var west = rest.length / 2;
    plan[hub] = { side: 0, dir: vnorm([0, 1, 0.3]) };
    if (hub2 >= 0) plan[hub2] = { side: 0, dir: vnorm([0, 0.75, -0.7]) };
    [rest.slice(0, west), rest.slice(west)].forEach(function (grp, gi) {
      var side = gi === 0 ? -1 : 1, m = grp.length;
      grp.forEach(function (si, j) {
        var g = stateGeo(states[si].id), u = m === 1 ? 0.5 : j / (m - 1);
        // the west of each group sits at the front, next to the hub
        var z = lerp(0.75, -0.75, u);
        var y = lerp(-0.25, 0.35, (g.lat - 25) / 24) + (m > 2 ? (j % 2 ? -0.18 : 0.18) : 0);
        plan[si] = { side: side, dir: vnorm([side * 0.9, y, z]) };
      });
    });
    return plan;
  }

  function assignRegions(cl, knn, states, hubId) {
    var n = cl.n, P = cl.pos, part = cl.part, K = states.length;
    var region = new Float32Array(n).fill(-1);
    if (!K) return finishRegions(cl, knn, states, region, []);
    var cortex = []; for (var i = 0; i < n; i++) if (part[i] === 0) cortex.push(i);
    // borders meander like natural sulci: regions are decided on a gently warped copy of the surface
    var sn = geoMain().noise, WP = new Float32Array(n * 3);
    for (var wi = 0; wi < cortex.length; wi++) {
      var q0 = cortex[wi], x0 = P[q0 * 3], y0 = P[q0 * 3 + 1], z0 = P[q0 * 3 + 2];
      WP[q0 * 3] = x0 + 0.075 * sn(2.3 * x0 + 31.1, 2.3 * y0 + 7.7, 2.3 * z0 + 3.3);
      WP[q0 * 3 + 1] = y0 + 0.075 * sn(2.3 * x0 + 13.9, 2.3 * y0 + 51.2, 2.3 * z0 + 17.4);
      WP[q0 * 3 + 2] = z0 + 0.075 * sn(2.3 * x0 + 71.3, 2.3 * y0 + 29.8, 2.3 * z0 + 41.6);
    }
    // fixed anchors from the plan; a capacity-balanced power diagram makes the regions equal in area
    var plan = regionPlan(states, hubId), anchors = [], sideA = [], used = {};
    plan.forEach(function (pl) {
      var best = -1, bv = -2;
      for (var m = 0; m < cortex.length; m++) {
        var j = cortex[m]; if (used[j]) continue;
        if (pl.side && P[j * 3] * pl.side < 0.05) continue;
        var v = vnorm([P[j * 3] - BRAIN_C[0], P[j * 3 + 1] - BRAIN_C[1], P[j * 3 + 2] - BRAIN_C[2]]);
        var dt = vdot(v, pl.dir); if (dt > bv) { bv = dt; best = j; }
      }
      if (best < 0) best = cortex[0];
      used[best] = 1; anchors.push([WP[best * 3], WP[best * 3 + 1], WP[best * 3 + 2]]); sideA.push(pl.side);
    });
    var w = new Float64Array(K), cnt = new Int32Array(K), target = cortex.length / K;
    var side = new Int8Array(n);
    for (var m0 = 0; m0 < cortex.length; m0++) { var q1 = cortex[m0]; side[q1] = P[q1 * 3] >= 0 ? 1 : -1; }
    function assign() {
      cnt.fill(0);
      for (var m = 0; m < cortex.length; m++) {
        var j = cortex[m], x = WP[j * 3], y = WP[j * 3 + 1], z = WP[j * 3 + 2], bi = 0, bd = 1e9, sj = side[j];
        for (var a = 0; a < K; a++) {
          var dx = anchors[a][0] - x, dy = anchors[a][1] - y, dz = anchors[a][2] - z;
          var d = dx * dx + dy * dy + dz * dz - w[a] + (sideA[a] && sideA[a] !== sj ? 4 : 0);
          if (d < bd) { bd = d; bi = a; }
        }
        region[j] = bi; cnt[bi]++;
      }
    }
    for (var it = 0; it < 60; it++) {
      assign();
      var worst = 0;
      for (var a = 0; a < K; a++) { var e = (target - cnt[a]) / target; worst = Math.max(worst, Math.abs(e)); w[a] += (it < 30 ? 0.12 : 0.05) * e; }
      if (worst < 0.03) break;
    }
    // stray islands go to the neighbor they touch most
    var nb = knn.nb, KK = knn.K, comp = new Int32Array(n).fill(-1), stack = [];
    for (var pass = 0; pass < 2; pass++) {
      comp.fill(-1);
      var comps = [];
      for (var m1 = 0; m1 < cortex.length; m1++) {
        var s0 = cortex[m1]; if (comp[s0] >= 0) continue;
        var id = comps.length, members = [s0]; comp[s0] = id; stack.length = 0; stack.push(s0);
        while (stack.length) {
          var c = stack.pop();
          for (var q = 0; q < KK; q++) {
            var o = nb[c * KK + q]; if (o < 0 || part[o] !== 0 || comp[o] >= 0 || region[o] !== region[c]) continue;
            comp[o] = id; members.push(o); stack.push(o);
          }
        }
        comps.push({ r: region[s0], pts: members });
      }
      var biggest = {};
      comps.forEach(function (cp, ci) { if (biggest[cp.r] == null || cp.pts.length > comps[biggest[cp.r]].pts.length) biggest[cp.r] = ci; });
      var moved = 0;
      comps.forEach(function (cp, ci) {
        if (ci === biggest[cp.r] || cp.pts.length > Math.max(40, 0.12 * target)) return;
        var touch = {};
        cp.pts.forEach(function (j) {
          for (var q = 0; q < KK; q++) { var o = nb[j * KK + q]; if (o >= 0 && part[o] === 0 && region[o] !== cp.r) touch[region[o]] = (touch[region[o]] || 0) + 1; }
        });
        var bestR = -1, bc = 0; Object.keys(touch).forEach(function (k) { if (touch[k] > bc) { bc = touch[k]; bestR = +k; } });
        if (bestR >= 0) { cp.pts.forEach(function (j) { region[j] = bestR; }); moved++; }
      });
      if (!moved) break;
    }
    return finishRegions(cl, knn, states, region, sideA);
  }

  // Border distance, per-region info and the borders as polylines (each pair of neighboring states).
  function finishRegions(cl, knn, states, region, sideA) {
    var n = cl.n, P = cl.pos, part = cl.part, N = cl.nrm, K = states.length, i;
    var dB = new Float32Array(n).fill(9), info = [];
    var cortex = []; for (i = 0; i < n; i++) if (part[i] === 0 && region[i] >= 0) cortex.push(i);
    var nb = knn.nb, nd = knn.nd, KK = knn.K, queue = [], inq = new Uint8Array(n);
    var mids = {};
    cortex.forEach(function (j) {
      for (var q = 0; q < KK; q++) {
        var o = nb[j * KK + q]; if (o < 0 || part[o] !== 0 || region[o] < 0) continue;
        if (region[o] !== region[j]) {
          if (dB[j] !== 0) { dB[j] = 0; queue.push(j); inq[j] = 1; }
          if (o < j) continue;
          var ra = Math.min(region[j], region[o]), rb = Math.max(region[j], region[o]);
          // the gap between the hemispheres is anatomy, not a border: skip edges that cross it
          if (P[j * 3] * P[o * 3] < 0 && Math.abs(P[j * 3]) < 0.12 && Math.abs(P[o * 3]) < 0.12) continue;
          var key = ra + ':' + rb, L = mids[key] || (mids[key] = []);
          L.push([(P[j * 3] + P[o * 3]) / 2, (P[j * 3 + 1] + P[o * 3 + 1]) / 2, (P[j * 3 + 2] + P[o * 3 + 2]) / 2,
            N[j * 3] + N[o * 3], N[j * 3 + 1] + N[o * 3 + 1], N[j * 3 + 2] + N[o * 3 + 2]]);
        }
      }
    });
    for (var h = 0; h < queue.length; h++) {
      var j = queue[h]; inq[j] = 0;
      for (var q = 0; q < KK; q++) {
        var o = nb[j * KK + q]; if (o < 0 || part[o] !== 0 || region[o] !== region[j]) continue;
        var nv = dB[j] + nd[j * KK + q];
        if (nv < dB[o] - 1e-5) { dB[o] = nv; if (!inq[o]) { inq[o] = 1; queue.push(o); } }
      }
      if (queue.length > n * 40) break;
    }
    for (var a = 0; a < K; a++) info.push({ maxD: 0, count: 0, c: [0, 0, 0], ci: -1, n: [0, 1, 0], pts: [], mean: [0, 0, 0] });
    cortex.forEach(function (j) {
      var f = info[region[j]]; if (!f) return;
      if (dB[j] > 5) dB[j] = 0.5;
      f.count++; f.pts.push(j); if (dB[j] > f.maxD) f.maxD = dB[j];
      f.c[0] += P[j * 3]; f.c[1] += P[j * 3 + 1]; f.c[2] += P[j * 3 + 2];
    });
    info.forEach(function (f) {
      if (!f.count) return;
      f.c = vscale(f.c, 1 / f.count); f.mean = f.c.slice();
      // the region's anchor point is its deepest interior point (farthest from any border), near the mean
      // only points on the outer surface: not the inner wall between the hemispheres, not the underside
      var best = -1, bv = -1e9;
      for (var pass = 0; pass < 2 && best < 0; pass++) f.pts.forEach(function (j) {
        if (!pass && (N[j * 3] * (P[j * 3] >= 0 ? 1 : -1) < -0.15 || N[j * 3 + 1] < -0.45)) return;
        var d = Math.hypot(P[j * 3] - f.c[0], P[j * 3 + 1] - f.c[1], P[j * 3 + 2] - f.c[2]);
        var v = dB[j] * 1.0 - d * 0.35; if (v > bv) { bv = v; best = j; }
      });
      f.ci = best; f.c = [P[best * 3], P[best * 3 + 1], P[best * 3 + 2]];
      f.n = [N[best * 3], N[best * 3 + 1], N[best * 3 + 2]];
    });
    // chain each pair's border midpoints into ordered runs, smooth, resample every 0.02 and lift off the surface
    var borders = [];
    Object.keys(mids).forEach(function (key) {
      var raw = mids[key], grid = {}, pts = [];
      raw.forEach(function (p) {
        var gk = Math.round(p[0] / 0.014) + ',' + Math.round(p[1] / 0.014) + ',' + Math.round(p[2] / 0.014);
        if (grid[gk]) return; grid[gk] = 1; pts.push(p);
      });
      if (pts.length < 4) return;
      var usedP = new Uint8Array(pts.length), left = pts.length, runs = [];
      function d2(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; }
      while (left > 0) {
        // start at an end: the unused point with the fewest unused neighbors close by
        var start = -1, fewest = 1e9;
        for (var s = 0; s < pts.length; s++) {
          if (usedP[s]) continue;
          var c = 0; for (var t = 0; t < pts.length; t++) if (!usedP[t] && t !== s && d2(pts[s], pts[t]) < 0.0016) c++;
          if (c < fewest) { fewest = c; start = s; if (c <= 1) break; }
        }
        var run = [pts[start]]; usedP[start] = 1; left--;
        var cur = start;
        for (;;) {
          var nx = -1, bd = 0.0025;
          for (var u = 0; u < pts.length; u++) { if (usedP[u]) continue; var dd = d2(pts[cur], pts[u]); if (dd < bd) { bd = dd; nx = u; } }
          if (nx < 0) break;
          usedP[nx] = 1; left--; run.push(pts[nx]); cur = nx;
        }
        if (run.length >= 4) runs.push(run);
      }
      var parts = key.split(':'), out = [];
      runs.forEach(function (run) {
        for (var pass = 0; pass < 2; pass++) {
          run = run.map(function (p, k) {
            var a0 = run[Math.max(0, k - 1)], a2 = run[Math.min(run.length - 1, k + 1)];
            return [(a0[0] + 2 * p[0] + a2[0]) / 4, (a0[1] + 2 * p[1] + a2[1]) / 4, (a0[2] + 2 * p[2] + a2[2]) / 4,
              a0[3] + p[3] + a2[3], a0[4] + p[4] + a2[4], a0[5] + p[5] + a2[5]];
          });
        }
        var res = [], nrm = [], acc = 0, prev = run[0];
        function push(p) { var nn = vnorm([p[3], p[4], p[5]]); res.push(vadd([p[0], p[1], p[2]], vscale(nn, 0.012))); nrm.push(nn); }
        push(run[0]);
        for (var k = 1; k < run.length; k++) {
          var seg = Math.sqrt(d2(prev, run[k])); acc += seg; prev = run[k];
          if (acc >= 0.02 || k === run.length - 1) { push(run[k]); acc = 0; }
        }
        if (res.length >= 3) {
          var cum = [0]; for (k = 1; k < res.length; k++) cum.push(cum[k - 1] + vdist(res[k - 1], res[k]));
          out.push({ pts: res, nrm: nrm, cum: cum, L: cum[cum.length - 1] });
        }
      });
      if (out.length) borders.push({ a: +parts[0], b: +parts[1], runs: out });
    });
    return { region: region, dB: dB, info: info, borders: borders, sideA: sideA };
  }
  function borderOf(reg, a, b) {
    var lo = Math.min(a, b), hi = Math.max(a, b);
    for (var i = 0; i < reg.borders.length; i++) if (reg.borders[i].a === lo && reg.borders[i].b === hi) return reg.borders[i];
    return null;
  }
  // A temporary region for a state the run has no region for (Ask can name any state): carved next to the
  // lookalike fact's region so the refusal has a border to happen at. Facts keep their own regions.
  function carveGhost(cl, knn, states, base, gi, nearP, nearR, keepPts) {
    var n = cl.n, P = cl.pos, region = new Float32Array(base.region), target = 0, i;
    var counts = {}; for (i = 0; i < n; i++) if (region[i] >= 0) counts[region[i]] = (counts[region[i]] || 0) + 1;
    Object.keys(counts).forEach(function (k) { target += counts[k]; }); target = target / Math.max(1, Object.keys(counts).length) * 0.8;
    // the ghost's center: a point of the lookalike's region 0.32 away from the fact, on its border side
    var info = base.info[nearR], best = -1, bv = 1e9;
    info.pts.forEach(function (j) {
      var d = Math.hypot(P[j * 3] - nearP[0], P[j * 3 + 1] - nearP[1], P[j * 3 + 2] - nearP[2]);
      var v = Math.abs(d - 0.34) + base.dB[j] * 1.5 - Math.max(0, P[j * 3 + 1]) * 0.2; if (v < bv) { bv = v; best = j; }
    });
    var C = [P[best * 3], P[best * 3 + 1], P[best * 3 + 2]], sx = C[0] >= 0 ? 1 : -1;
    var cand = [];
    for (i = 0; i < n; i++) {
      if (region[i] < 0 || P[i * 3] * sx < 0) continue;
      var ok = true;
      for (var k = 0; k < keepPts.length; k++) if (Math.hypot(P[i * 3] - keepPts[k][0], P[i * 3 + 1] - keepPts[k][1], P[i * 3 + 2] - keepPts[k][2]) < 0.14) { ok = false; break; }
      if (!ok) continue;
      cand.push([Math.hypot(P[i * 3] - C[0], P[i * 3 + 1] - C[1], P[i * 3 + 2] - C[2]), i]);
    }
    cand.sort(function (a, b) { return a[0] - b[0]; });
    for (i = 0; i < Math.min(cand.length, target); i++) region[cand[i][1]] = gi;
    return finishRegions(cl, knn, states, region, base.sideA.concat([sx]));
  }

  // A path over the cortex between two local points: slerp around the center, projected to the surface, lifted.
  function surfacePath(a, b, lift, samples) {
    var G = geoMain(), C = BRAIN_C, da = vsub(a, C), db = vsub(b, C);
    var la = vlen(da), lb = vlen(db), ua = vscale(da, 1 / la), ub = vscale(db, 1 / lb);
    var om = Math.acos(clamp(vdot(ua, ub), -1, 1)), so = Math.sin(om), pts = [];
    var S = samples || Math.max(8, Math.ceil(om / 0.06));
    for (var i = 0; i <= S; i++) {
      var t = i / S, u;
      if (so < 1e-4) u = vnorm(vlerp(ua, ub, t));
      else u = vadd(vscale(ua, Math.sin((1 - t) * om) / so), vscale(ub, Math.sin(t * om) / so));
      var p = vadd(C, vscale(u, lerp(la, lb, t) + 0.05));
      G.project(p, 3);
      var g = G.grad(p[0], p[1], p[2]);
      pts.push([p[0] + g[0] * lift, p[1] + g[1] * lift, p[2] + g[2] * lift]);
    }
    return mkPath(pts);
  }
  function mkPath(pts) {
    var cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + vdist(pts[i - 1], pts[i]));
    return { pts: pts, cum: cum, L: cum[cum.length - 1] || 1e-6 };
  }
  function joinPaths(a, b) { return mkPath(a.pts.concat(b.pts.slice(1))); }
  function pathAt(path, u) {
    u = clamp(u, 0, 1); var d = u * path.L, c = path.cum, i = 1;
    while (i < c.length - 1 && c[i] < d) i++;
    var seg = c[i] - c[i - 1] || 1e-6, t = clamp((d - c[i - 1]) / seg, 0, 1);
    return vlerp(path.pts[i - 1], path.pts[i], t);
  }

  // ---------------------------------------------------------------------------------------------
  var STYLE_ID = 'hb-style-v3';
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style'); s.id = STYLE_ID;
    s.textContent = [
      '.hb-root{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;touch-action:pan-y;-webkit-user-select:none;user-select:none;opacity:0;transition:opacity .6s ease;-webkit-tap-highlight-color:transparent}',
      '.hb-root canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:pan-y}',
      '.hb-labels{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none}',
      // every label is 13px or more, so it reads on a laptop and a phone
      '.hb-l{position:absolute;left:0;top:0;white-space:nowrap;font-size:13px;line-height:16px;letter-spacing:.005em;color:var(--hb-ink);will-change:transform,opacity;font-feature-settings:"tnum" 1}',
      '.hb-l.st{font-size:13px;color:var(--hb-ink)}',
      '.hb-l.st.on{color:#fff}',
      '.hb-l.ld{color:var(--hb-ink)}',
      '.hb-l.ld b{font-weight:500;color:#fff}',
      '.hb-l.mute{color:var(--hb-dim)}',
      '.hb-l.ag{color:var(--hb-agents);font-weight:600}',
      '.hb-l.ago{color:var(--hb-other);font-weight:600}',
      '.hb-l.q{font-size:13px;color:var(--hb-agents)}',
      '.hb-l.qo{font-size:13px;color:var(--hb-other)}',
      '.hb-l.fact{color:#fff;padding:2px 7px;border-radius:4px;background:rgba(8,9,12,.78);border:1px solid rgba(69,240,165,.35)}',
      '.hb-l.refuse{color:var(--hb-refuse);padding:2px 7px;border-radius:4px;background:rgba(8,9,12,.8);border:1px solid rgba(255,196,68,.45)}',
      '.hb-card{position:absolute;left:0;top:0;max-width:300px;min-width:0;box-sizing:border-box;padding:9px 13px 10px;border-radius:10px;background:rgba(9,11,17,.95);border:1px solid rgba(201,210,227,.16);box-shadow:0 10px 30px rgba(0,0,0,.45);color:var(--hb-ink);font-size:13.5px;line-height:1.45;pointer-events:none;display:none;z-index:2}',
      '.hb-card .k{font-size:13px;color:var(--hb-dim);margin-bottom:2px}',
      '.hb-card .t{color:#fff;font-weight:650;font-size:14.5px;margin-bottom:2px;white-space:nowrap}',
      '.hb-card .t .sq{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:8px;vertical-align:0;background:var(--sq,#9AA1A8)}',
      '.hb-card .c{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:2px 0 6px}',
      '.hb-card a{color:var(--hb-accent);text-decoration:none}',
      '.hb-card .n{margin-top:6px;font-size:13px;color:var(--hb-dim)}',
      '.hb-card .m{color:var(--hb-dim);font-size:13px}',
      '.hb-root .hb-labels .hb-l{text-shadow:0 0 2px #0A0C0F,0 0 2px #0A0C0F,0 0 5px #0A0C0F}',
      '.hb-root .hb-labels .hb-l.sl{font:600 13px/17px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);font-stretch:normal;letter-spacing:0;text-transform:none;color:var(--text-2,#ACB2B9);padding:2px 8px 2px 7px;border-radius:5px;background:rgba(7,8,10,.74);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.sl::before{content:"";display:inline-block;width:7px;height:7px;border-radius:2px;background:var(--sq,#9AA1A8);margin-right:7px;vertical-align:1px}',
      '.hb-root .hb-labels .hb-l.sl.on{color:var(--text-1,#EEF0F3)}',
      '.hb-root .hb-labels .hb-l.sl.warn{color:var(--hb-refuse)}',
      '.hb-root .hb-labels .hb-l.refuse{font:650 13px/17px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);font-stretch:normal;letter-spacing:0;color:var(--hb-refuse);padding:3px 9px;border-radius:999px;background:rgba(10,12,15,.92);border:1px solid var(--hb-refuse);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.refuse-s{font-size:13px;color:var(--hb-refuse)}',
      '.hb-root .hb-labels .hb-l.fact{padding:2px 7px;border-radius:5px;background:rgba(10,12,15,.86);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.cnt{font-size:13px;color:var(--text-3,#9AA3B8)}',
      '.hb-root .hb-labels .hb-l.site{font-size:13px;color:var(--hb-ink)}',
      '.hb-root .hb-labels .hb-l.cap{font-size:13px;color:var(--text-3,#9AA3B8)}',
      '.hb-root .hb-labels .hb-l.ld.lead{color:var(--text-1,#EEF0F3)}',
      '.hb-root .hb-labels .hb-l.ld.off{color:var(--text-3,#9AA3B8);padding:1px 8px;border-radius:999px;border:1px dashed rgba(201,210,227,.28);background:rgba(10,12,15,.7);text-shadow:none}',
      // what just happened, beside the state it happened in: mint from the brain, amber set aside, coral the web
      '.hb-root .hb-labels .hb-l.ev{font:650 13px/17px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);letter-spacing:0;padding:3px 10px 3px 9px;border-radius:999px;background:rgba(7,9,14,.9);text-shadow:none;color:var(--hb-accent);box-shadow:inset 0 0 0 1px rgba(69,240,165,.5)}',
      '.hb-root .hb-labels .hb-l.ev::before{content:"";display:inline-block;width:7px;height:7px;border-radius:999px;margin-right:7px;vertical-align:1px;background:currentColor}',
      '.hb-root .hb-labels .hb-l.ev.warn{color:var(--hb-refuse);box-shadow:inset 0 0 0 1px rgba(255,196,68,.6)}',
      '.hb-root .hb-labels .hb-l.ev.web{color:var(--hb-trip);box-shadow:inset 0 0 0 1px rgba(255,123,92,.55)}',
      // the parts of the place: a title, a short second line, and an optional dashed tag
      '.hb-root .hb-labels .hb-l.part{font:650 14px/18px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);font-stretch:normal;letter-spacing:-.005em;text-transform:none;color:var(--text-1,#EEF0F3);white-space:normal;width:max-content;max-width:250px;text-shadow:0 0 3px #090B0E,0 0 7px #090B0E,0 0 12px #090B0E}',
      '.hb-root .hb-labels .hb-l.part.r{text-align:right}',
      // a phone wraps a part's second line at 190 px
      '@media (max-width:560px){.hb-root .hb-labels .hb-l.part{max-width:190px}}',
      // a label at the stage's edge on a phone (the other companies) wraps at 160 px
      '.hb-root .hb-labels .hb-l.part.nw{max-width:160px}',
      '.hb-root .hb-labels .hb-l.part i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:8px;vertical-align:1px;background:var(--c,#C9D2E3)}',
      '.hb-root .hb-labels .hb-l.part i.o{background:transparent;box-shadow:inset 0 0 0 1.5px var(--c,#C9D2E3)}',
      '.hb-root .hb-labels .hb-l.part em{font:500 13px/16px var(--sans,"Archivo Local",system-ui,sans-serif);font-style:normal;letter-spacing:0;margin-left:8px;padding:0 7px 1px;border-radius:999px;border:1px dashed rgba(201,210,227,.38);color:var(--text-2,#C9CFDE);vertical-align:0;white-space:nowrap;text-shadow:none;background:rgba(9,11,14,.6)}',
      '.hb-root .hb-labels .hb-l.part span{display:block;margin-top:2px;font:400 13px/17px var(--sans,"Archivo Local",system-ui,sans-serif);letter-spacing:0;color:var(--text-2,#C9CFDE)}',
      '.hb-root .hb-labels .hb-l.part.hl{color:#fff}',
      '.hb-root .hb-labels .hb-l.part.hl span{color:var(--text-1,#EEF0F3)}',
      '.hb-root .hb-labels .hb-l.wall{font:700 13px/17px var(--sans,"Archivo Local",system-ui,sans-serif);letter-spacing:.04em;text-transform:uppercase;color:#0B0D10;background:var(--hb-refuse);padding:2px 8px;border-radius:4px;text-shadow:none}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function parseColor(v) {
    v = String(v || '').trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) {
      var h = m[1]; if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
    }
    m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
    if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    return null;
  }
  function tok(rgb, raw) {
    var r = Math.round(rgb[0] * 255), g = Math.round(rgb[1] * 255), b = Math.round(rgb[2] * 255), pre = 'rgba(' + r + ',' + g + ',' + b + ',';
    return { css: raw || 'rgb(' + r + ',' + g + ',' + b + ')', rgb: rgb, s: function (a) { return pre + (a <= 0 ? '0' : a >= 1 ? '1' : a.toFixed(3)) + ')'; } };
  }
  function readTokens(el) {
    var cs = window.getComputedStyle(el), o = {};
    Object.keys(TOKENS).forEach(function (k) {
      var names = TOKENS[k][0], raw = '', rgb = null;
      for (var i = 0; i < names.length && !rgb; i++) { raw = cs.getPropertyValue(names[i]).trim(); rgb = parseColor(raw); }
      if (!rgb && TOKENS[k][1]) { raw = TOKENS[k][1]; rgb = parseColor(raw); }
      if (rgb) o[k] = tok(rgb, raw);
    });
    // the core's top slices: a cool, lighter step of its color unless the page gives one
    if (!o.core2) { var c = o.core.rgb; o.core2 = tok([lerp(c[0], 0.84, 0.5), lerp(c[1], 0.93, 0.5), lerp(c[2], 1, 0.5)]); }
    return o;
  }

  // ---------------------------------------------------------------------------------------------
  // GL shaders
  var VS_CORTEX = [
    'attribute float aG; attribute float aC; attribute float aP; attribute float aR; attribute float aB; attribute float aK; attribute float aD;',
    'uniform float uSharp[64]; uniform vec3 uTint[16]; uniform vec4 uLight; uniform vec2 uVP; uniform float uHoverK;',
    'uniform float uPR; uniform float uBase; uniform float uRef; uniform float uOpen; uniform float uFocus; uniform float uFocusN; uniform float uHover; uniform float uBMix; uniform float uAlpha; uniform float uGain;',
    'uniform vec3 uInk; uniform vec3 uRefuse; uniform vec2 uWarn; uniform vec2 uGhost; uniform float uCut;',
    'uniform vec4 uWall; uniform vec2 uWallR; uniform vec4 uScan; uniform float uScanR; uniform vec4 uTrace; uniform vec2 uTraceRA;',
    'varying vec4 vC;',
    'void main(){',
    '  float isC = (aP < 0.5 && aR > -0.5) ? 1.0 : 0.0;',
    '  int ri = int(max(aR, 0.0) + 0.5);',
    '  int ti = int(mod(float(ri), 16.0));',
    '  float sr = uSharp[ri];',
    '  float sh = mix(1.0, sr, isC); float dm = mix(1.0, 0.6 + 0.4 * (sr - 0.55) / 0.45, isC);',
    '  float bg = isC * (1.0 - smoothstep(0.0, 0.035, aB)) * uBMix;',
    '  float g = max(aG, 0.55 * bg);',
    '  float lit = 0.0; float extra = 0.0; float lift = 0.0;',
    '  if (uWall.w > 0.001 && bg > 0.2) {',
    '    float inR = (abs(aR - uWallR.x) < 0.5 || abs(aR - uWallR.y) < 0.5) ? 1.0 : 0.0;',
    '    float k = inR * uWall.w * (1.0 - smoothstep(0.12, 0.25, distance(position, uWall.xyz))) * bg;',
    '    lift = k;',
    '  }',
    '  if (uTraceRA.y > 0.001 && bg > 0.2 && abs(aR - uTraceRA.x) < 0.5) {',
    '    float d = distance(position, uTrace.xyz);',
    '    lit = max(lit, (1.0 - smoothstep(0.0, 0.35, d - uTrace.w)) * uTraceRA.y * bg * 0.6);',
    '  }',
    '  if (uScan.w > -0.5 && abs(aR - uScanR) < 0.5) {',
    '    float d = distance(position, uScan.xyz); float x = (d - uScan.w * 1.6) / 0.10;',
    '    float band = exp(-x * x) * (1.0 - uScan.w * 0.5);',
    '    extra += band * 0.25 * (0.4 + g); lit = max(lit, band * 0.35);',
    '  }',
    '  float disp = -0.045 * aG * dm * aD - 0.045 * bg * dm + 0.010 * aC + 0.05 * lift;',
    '  float o = clamp((uOpen - aK * 0.5) / 0.5, 0.0, 1.0); o = 1.0 - pow(1.0 - o, 3.0);',
    '  vec3 p = (position + normal * disp) * mix(1.08, 1.0, o);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  float vz = -mv.z;',
    // cerebellum and stem stay plain ink and quieter: they are not knowledge
    '  float a = (aP < 0.5 ? mix(0.10, 0.80, g) * sh : (aP < 1.5 ? 0.55 * mix(0.10, 0.80, g) : 0.30)) * uGain;',
    '  if (aP > 0.5) a *= 0.8;',
    '  float t = clamp((vz - (uRef - 1.2)) / 2.4, 0.0, 1.0);',
    '  a *= mix(1.0, 0.18, pow(t, 1.2));',
    '  vec3 nv = normalize(normalMatrix * normal);',
    '  float f = dot(nv, normalize(-mv.xyz));',
    '  a *= mix(0.35, 1.0, smoothstep(-0.2, 0.3, f));',
    '  a *= 1.0 + 0.5 * pow(1.0 - abs(f), 3.0);',
    // each state is a region in its own hue: grooves carry the color, crests catch a little light;
    // neighbors are also alternately a touch brighter and dimmer so they part even in gray
    '  vec3 tint = uTint[ti];',
    '  vec3 col = mix(uInk, tint, isC);',
    '  col = clamp(mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, mix(1.0, 1.3, isC)), 0.0, 1.0);',
    '  col = mix(col * 0.86, min(col * 1.08 + 0.06, vec3(1.0)), aC * isC);',
    '  a *= mix(1.0, mix(0.9, 1.1, mod(float(ri), 2.0)), isC);',
    '  if (uGhost.y > 0.001 && abs(aR - uGhost.x) < 0.5) a *= mix(1.0, 0.55, uGhost.y);',
    '  if (uFocus > -0.5) { if (abs(aR - uFocus) < 0.5) { col = mix(min(tint * 1.12, vec3(1.0)), vec3(0.93), uFocusN); a *= 1.25; } else { a *= 0.55; } }',
    '  float hv = (uHover > -0.5 && abs(aR - uHover) < 0.5) ? 1.0 : 0.0;',
    '  if (hv > 0.5) { col = mix(col, vec3(1.0), 0.22 + 0.1 * uHoverK); a *= 1.45 + 0.35 * uHoverK; }',
    '  if (uWarn.y > 0.001 && abs(aR - uWarn.x) < 0.5) { col = mix(col, uRefuse, 0.78 * uWarn.y); a *= 1.0 + 0.7 * uWarn.y; }',
    '  if (uCut > 0.001) {',
    '    vec4 cv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec3 rel = mv.xyz - cv.xyz;',
    '    a *= 1.0 - uCut * smoothstep(0.08, 0.22, rel.x) * smoothstep(-0.05, 0.12, rel.z) * isC;',
    '  }',
    '  col = mix(col, vec3(1.0), lit);',
    '  a = a + extra + lit * 0.7;',
    '  vec4 cp0 = projectionMatrix * mv; float L = 0.0;',
    '  if (uLight.w > 0.001) { vec2 lp = (cp0.xy / cp0.w * 0.5 + 0.5) * uVP; float dl = length(lp - uLight.xy) / uLight.z; L = uLight.w * exp(-dl * dl * 2.2) * smoothstep(-0.15, 0.35, f); }',
    '  col = mix(col, min(col * 1.2 + 0.16, vec3(1.0)), L); a *= 1.0 + 1.6 * L;',
    '  a *= o * uAlpha;',
    '  gl_PointSize = clamp(uBase * mix(0.9, 1.15, g) * (uRef / vz) * (1.0 + 0.7 * L + 0.22 * hv * uHoverK), 1.0, 5.5) * uPR;',
    '  vC = vec4(col * a, a);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  // The core brain: the same anatomy, larger, as a stack of fine contour lines in its own cool color.
  // Nearer and higher slices are brighter. Hidden where your company brain covers it on screen.
  var VS_CORE = [
    'attribute float aLev; attribute float aSide; attribute float aShade;',
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform vec3 uCol; uniform vec3 uCol2; uniform float uMosaic;',
    'uniform vec4 uBC; uniform vec2 uView; uniform float uMask; uniform float uDepth; uniform vec4 uLight; uniform vec2 uWave;',
    'varying vec4 vC;',
    'void main(){',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0); float vz = -mv.z;',
    '  vec4 cp = projectionMatrix * mv;',
    '  vec4 cv = modelViewMatrix * vec4(0.0, 0.15, 0.0, 1.0);',
    '  float t = clamp((vz - (-cv.z - uDepth)) / (2.0 * uDepth), 0.0, 1.0);',
    '  float a = uAlpha * mix(1.0, 0.30, t) * (0.62 + 0.5 * aLev) * mix(1.0, 0.62 + 0.76 * aShade, uMosaic);',
    '  vec3 col = mix(uCol, uCol2, smoothstep(0.1, 1.0, aLev) * (1.0 - 0.5 * t) + uMosaic * 0.35 * (aShade - 0.5));',
    '  vec2 px = (cp.xy / cp.w * 0.5 + 0.5) * uView;',
    '  vec2 dd = (px - uBC.xy) / uBC.zw;',
    '  a *= mix(1.0, smoothstep(0.86, 1.08, length(dd)), uMask);',
    '  float wv = uWave.y * exp(-pow((aLev - uWave.x) / 0.07, 2.0)); a *= 1.0 + 1.2 * wv; col = mix(col, vec3(1.0), 0.22 * wv);',
    '  float L = 0.0; if (uLight.w > 0.001) { float dl = length(px - uLight.xy) / uLight.z; L = uLight.w * exp(-dl * dl * 2.0); }',
    '  a *= 1.0 + 1.3 * L; col = mix(col, vec3(1.0), 0.2 * L);',
    '  gl_PointSize = clamp(uSize * (uRef / vz) * (1.0 + 0.5 * L + 0.25 * wv), 1.0, 3.8) * uPR;',
    '  vC = vec4(col * a, a); gl_Position = cp;',
    '}'
  ].join('\n');
  // Other companies' brains: a light sample of the same cloud, one draw call for all of them,
  // each placed, scaled and turned by its own uniforms. Ghosted: they are the network around your brain.
  var VS_OTH = [
    'attribute float aI; attribute float aG; attribute float aP;',
    'uniform vec4 uO[8]; uniform float uR[8]; uniform vec3 uTn[8];',
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform vec3 uCol; uniform vec4 uBC; uniform vec2 uView;',
    'varying vec4 vC;',
    'void main(){',
    '  int i = int(aI + 0.5);',
    '  vec4 o = uO[i]; float r = uR[i]; float c = cos(r), s = sin(r);',
    '  vec3 q = position * o.w;',
    '  q = vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c) + o.xyz;',
    '  vec4 mv = viewMatrix * vec4(q, 1.0); float vz = -mv.z;',
    '  vec4 cp = projectionMatrix * mv;',
    '  float a = uAlpha * mix(0.22, 0.8, aG) * (aP > 0.5 ? 0.55 : 1.0);',
    '  vec4 cv = viewMatrix * vec4(o.xyz, 1.0);',
    '  float f = clamp((vz + cv.z) / (o.w * 1.6) * 0.5 + 0.5, 0.0, 1.0); a *= mix(1.0, 0.4, f);',
    '  vec3 col = mix(uCol, uTn[i], 0.55);',
    '  vec2 px = (cp.xy / cp.w * 0.5 + 0.5) * uView;',
    '  vec2 dd = (px - uBC.xy) / uBC.zw;',
    '  a *= smoothstep(0.9, 1.1, length(dd));',
    '  gl_PointSize = clamp(uSize * (uRef / vz), 1.0, 2.6) * uPR;',
    '  vC = vec4(col * a, a); gl_Position = cp;',
    '}'
  ].join('\n');
  var VS_WEB = [
    'attribute float aOff; attribute float aL; attribute vec3 aCtr;',
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform float uShell; uniform vec3 uCol; uniform vec4 uLit; uniform vec4 uBC; uniform vec2 uView;',
    'uniform vec3 uWC; uniform float uFace; uniform vec3 uLitCol; uniform float uBack; uniform vec4 uBC2; uniform float uSpread;',
    'varying vec4 vC;',
    'void main(){',
    '  vec3 p = normalize(mix(aCtr, position, uSpread)) * (uShell + aOff);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0); float vz = -mv.z;',
    '  vec3 wp = (modelMatrix * vec4(position, 0.0)).xyz;',
    '  float facing = dot(normalize(wp), normalize(cameraPosition - uWC));',
    '  float a = uAlpha * max(1.0 - smoothstep(uFace * 0.3, uFace, abs(facing)), uBack * 0.55 * smoothstep(-0.15, -0.55, facing));',
    '  float t = clamp((vz - (uRef - uShell)) / (2.0 * uShell), 0.0, 1.0); a *= mix(1.0, 0.35, t);',
    '  float lit = 0.0;',
    '  if (abs(aL - uLit.x) < 0.5) lit = max(lit, uLit.y);',
    '  if (abs(aL - uLit.z) < 0.5) lit = max(lit, uLit.w);',
    '  a = max(a, lit * 0.8);',
    '  vec3 col = mix(uCol, uLitCol, lit * 0.85);',
    '  gl_PointSize = max(1.0, (uSize + lit * 0.8) * uPR);',
    '  vec4 cp = projectionMatrix * mv;',
    '  vec2 px = (cp.xy / cp.w * 0.5 + 0.5) * uView;',
    '  vec2 dd = (px - uBC.xy) / vec2(uBC.z, uBC.w);',
    '  a *= smoothstep(1.0, 1.3, length(dd));',
    '  vec2 d2 = (px - uBC2.xy) / uBC2.zw; a *= smoothstep(0.9, 1.15, length(d2));',
    '  a = max(a, lit * 0.8);',
    '  vC = vec4(col * a, a); gl_Position = cp;',
    '}'
  ].join('\n');
  var FS_POINT = [
    'uniform float uRound; varying vec4 vC;',
    'void main(){',
    '  float m = 1.0;',
    '  if (uRound > 0.5) m = 1.0 - smoothstep(0.38, 0.5, length(gl_PointCoord - 0.5));',
    '  if (m <= 0.0) discard;',
    '  gl_FragColor = vC * m;',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------------------------------------
  function create(container, options) {
    if (!container || !container.appendChild) throw new Error('HabitatBrain.create needs a container element');
    var testCanvas = document.createElement('canvas');
    if (!testCanvas.getContext || !testCanvas.getContext('2d')) throw new Error('No canvas support');
    options = options || {};
    injectStyle();

    var nowFn = typeof options._now === 'function' ? options._now : function () { return performance.now(); };
    var reduced = typeof options.reducedMotion === 'boolean' ? options.reducedMotion
      : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var cardsOn = options.cards !== false;
    var notice = typeof options.notice === 'string' && options.notice ? options.notice : DEFAULT_NOTICE;
    var hasThree = typeof window.THREE !== 'undefined' && window.THREE && window.THREE.WebGLRenderer && !options._force2d;
    var tierName = options.quality === 'high' ? 'high' : options.quality === 'low' ? 'low'
      : (coarse || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'auto');
    if (!hasThree) tierName = 'c2d';
    var tier = TIERS[tierName];

    // DOM
    if (window.getComputedStyle(container).position === 'static') container.style.position = 'relative';
    if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '0');
    container.setAttribute('role', 'img');
    var root = document.createElement('div'); root.className = 'hb-root';
    var glCanvas = document.createElement('canvas'); glCanvas.className = 'hb-gl';
    var ov = document.createElement('canvas'); ov.className = 'hb-ov';
    var labelsEl = document.createElement('div'); labelsEl.className = 'hb-labels';
    var card = document.createElement('div'); card.className = 'hb-card';
    root.appendChild(glCanvas); root.appendChild(ov); root.appendChild(labelsEl); root.appendChild(card);
    function place(el, extra) { var st = el.style; st.position = 'absolute'; st.left = '0'; st.top = '0'; if (extra) Object.keys(extra).forEach(function (k) { st[k] = extra[k]; }); }
    place(root, { right: '0', bottom: '0', overflow: 'hidden' });
    place(glCanvas, { width: '100%', height: '100%', display: 'block' }); place(ov, { width: '100%', height: '100%', display: 'block' });
    place(labelsEl, { right: '0', bottom: '0', pointerEvents: 'none' }); place(card, { display: 'none' });
    container.appendChild(root);
    var octx = ov.getContext('2d');

    var col = readTokens(container);
    function applyCssVars() {
      ['ink', 'accent', 'company', 'agents', 'refuse', 'other', 'web', 'dim', 'core', 'trip', 'ghost'].forEach(function (k) { root.style.setProperty('--hb-' + k, col[k].css); });
    }
    applyCssVars();

    var W = 1, H = 1, DPR = 1, zoomK = 1;
    var kind = hasThree ? 'webgl' : 'canvas2d';
    var destroyed = false, userPaused = false, hidden = false, offscreen = false;
    var listeners = { pick: [], hover: [], point: [] };
    var states = (options.states || []).slice();
    var facts = [], factById = {}, visible = {};
    var cloud = null, knn = null, reg = null, web = null;
    var ready = false, readyAt = 0, t0 = nowFn();
    var readyResolve; var readyP = new Promise(function (r) { readyResolve = r; });

    // camera and model state
    var modeName = MODES[options.mode] ? options.mode : 'hero';
    // the agent without Habitat is drawn only in the race (the run); elsewhere only your agent on Habitat
    function showWithout() { return modeName === 'race'; }
    var cam = { yaw: MODES[modeName].yaw * DEG, pitch: MODES[modeName].pitch * DEG, dist: 5, tx: 0, ty: TARGET_Y, tz: 0, eco: MODES[modeName].eco || 0, ring: MODES[modeName].ring, shell: 2, base: MODES[modeName].base, you: MODES[modeName].you || 0, wring: MODES[modeName].wring != null ? MODES[modeName].wring : (MODES[modeName].eco ? 1 : 0) };
    var camFrom = null, camTo = null, camT0 = 0, camDur = 900, camEnd = -1e9, modeT0 = -1e9;
    // the ecosystem: where the core brain and the other companies sit, with your company brain at the origin
    var eco = null, ecoYaw = 0, ecoVel = 0;
    // highlight(part): each part's weight (1 normal, lower when another part is picked) and boost (1 when picked)
    var hlPart = null, hlW = { agents: 1, company: 1, core: 1, web: 1 }, hlB = { agents: 0, company: 0, core: 0, web: 0 }, hlT0 = -1e9;
    var hlFrom = { w: { agents: 1, company: 1, core: 1, web: 1 }, b: { agents: 0, company: 0, core: 0, web: 0 } };
    // how much each other part keeps when one is highlighted (row: the highlighted part)
    var HL_DIM = {
      agents: { company: 0.42, core: 0.22, web: 0.4 },
      company: { agents: 0.5, core: 0.2, web: 0.2 },
      core: { agents: 0.3, company: 0.38, web: 0.15 },
      web: { agents: 0.6, company: 0.3, core: 0.2 }
    };
    var spin = 0, spinVel = 0, spinTween = null, pitchOff = 0, lastInteract = -1e9, idleAmt = 0, openAmt = 0;
    // 1.3.1: the moments a viewer must be able to read while a run plays: a rule set aside for the wrong state,
    // and the first answer from the brain (one fact, then several). Each is fully on screen for at least 1.6 s
    // (READ_MS also covers the label's own fade in);
    // a set-aside that arrives while another is being read waits its turn, and no event turns the brain away
    // until the moment on screen has had its time (the turn it asked for comes after).
    var READ_MS = 1900, READ_RISE = 250, readUntil = 0, heldSpin = null, firstSeen = {};
    var heroAmt = modeName === 'hero' ? 1 : 0, prevMode = null;
    var focusRegion = -1, focusFactId = null, focusAgentId = null, hoverItem = null, cardItem = null;
    // pointed: a state picked from outside (the keyboard, a list, an open panel); it lights like a hovered one
    var pointed = null;
    // areas of the box the page keeps for itself (a legend, a hint): no label is placed there
    var clearRects = [];
    var sharpCur = new Float32Array(64), sharpTarget = new Float32Array(64);
    var borderMix = 1, borderT0 = -1e9;
    var anims = [];
    var docks = null;   // { with: {p, n, agent}, extras: [...] }
    var factTags = {};  // id -> time until which its label shows
    var refusedUntil = {};
    var tints = [];      // per region [r,g,b]
    var hubId = null;    // the state with the most facts straddles both hemispheres
    var ghost = null;    // { id, index, t0 } a temporary region for a state the run does not list
    var marks = { walls: {}, sites: {} };  // what stays drawn for the rest of the run: refused walls, visited sites
    var siteOf = {}, siteDomains = [], trips = null;
    var regionGlow = {}; // region -> time of its last landed fact (a slow glow on its outline)
    var lastAsked = -1, animPitch = 0;
    var ambientRun = null;
    var basis = { pos: [0, 0, 5], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1], k: 1 };
    var frameFx = null;
    var lastFrame = 0, raf = 0, frameTimes = [], tierStep = 0;
    var pointer = { x: -1, y: -1, inside: false, moved: false, type: 'mouse' };
    // 1.4.0, the opening only: the camera leans toward the viewer's pointer (ex, ey), a soft light follows it across
    // the points (lx, ly, la), your company brain breathes and a quiet pulse rises through the core brain (fx).
    // x, y: the pointer in px from the box's top left (it may be outside the box: the page passes it from the
    // whole opening through attend()). Never with reduced motion, never on touch.
    var att = { on: false, ext: false, x: 0, y: 0, ex: 0, ey: 0, lx: 0, ly: 0, la: 0, fx: 0, seen: false };
    var drag = null;
    var pickCache = [];
    var gl = null;  // three.js handles
    var c2 = null;  // 2D handles

    // ---------------- camera
    var ext = { hy: 0.9, cy: -0.07, hl: 0.95 };   // the brain's half height, vertical center and half length (set at boot)
    var CAM_KEYS = ['yaw', 'pitch', 'dist', 'tx', 'ty', 'tz', 'eco', 'ring', 'base', 'gain', 'you', 'wring'];
    function ecoCenter() { return eco ? [eco.E[0], eco.E[1] + 1.25, eco.E[2]] : [0, 0, 0]; }
    // the distance at which a set of world points fits the box (fill shares of height and width)
    function fitDist(tgt, yaw, pitch, pts, fill, fillW) {
      var cp = Math.cos(pitch), k = (H / 2) / Math.tan(15 * DEG), d = 12;
      for (var it = 0; it < 6; it++) {
        var pos = [tgt[0] + Math.sin(yaw) * cp * d, tgt[1] + Math.sin(pitch) * d, tgt[2] + Math.cos(yaw) * cp * d];
        var f = vnorm(vsub(tgt, pos)), r = vnorm(vcross(f, [0, 1, 0])), u = vcross(r, f), need = 0;
        for (var i = 0; i < pts.length; i++) {
          var v = vsub(pts[i], pos), cz = Math.max(0.1, vdot(v, f));
          need = Math.max(need, Math.abs(vdot(v, r)) / cz * k / (fillW * W / 2), Math.abs(vdot(v, u)) / cz * k / (fill * H / 2));
        }
        d *= Math.pow(need, 0.9);
      }
      return d;
    }
    function ecoBounds() {
      var pts = [], E = eco.E, cs = eco.cs;
      for (var a = 0; a < 8; a++) {
        var c = Math.cos(a / 8 * Math.PI * 2), s = Math.sin(a / 8 * Math.PI * 2);
        pts.push([E[0] + c * 0.85 * cs, E[1] - 0.52 * cs, E[2] + s * 0.95 * cs], [E[0] + c * 0.85 * cs, E[1] + 0.8 * cs, E[2] + s * 0.95 * cs]);
      }
      eco.comps.forEach(function (o, i) {
        var R = i === 0 ? 1.45 : o.s * 1.05;   // yours: room for its agents around it
        [[R, 0, 0], [-R, 0, 0], [0, R * 0.85, 0], [0, -R, 0], [0, 0, R], [0, 0, -R]].forEach(function (d) { pts.push(vadd(o.p, d)); });
      });
      return pts;
    }
    function modeTarget(m) {
      var M = MODES[m], k = (H / 2) / Math.tan(15 * DEG);
      if (M.eco && eco && !M.you) {
        var tg = ecoCenter(), yaw = M.yaw * DEG, pitch = M.pitch * DEG;
        var dEco = fitDist(tg, yaw, pitch, ecoBounds(), M.fill, M.fillW * (W < 560 ? 1.2 : 1));
        return { yaw: yaw, pitch: pitch, dist: dEco, tx: tg[0], ty: tg[1], tz: tg[2], eco: 1, ring: M.ring, base: M.base, gain: M.gain, you: M.you || 0, wring: M.wring != null ? M.wring : 1 };
      }
      // on a narrow box (a phone) the opening's brain may take more of the width
      var fw = M.fillW * (M.you && W < 560 ? 1.35 : 1);
      var s = Math.min(M.fill * H / (2 * ext.hy), fw * W / (2 * ext.hl)) * zoomK, dist = k / s;
      // the target drops a little so the brain sits above the box's center, with the core brain in view below it
      var lift = (M.lift || 0) * H * dist / k;
      return { yaw: M.yaw * DEG, pitch: M.pitch * DEG, dist: dist, tx: 0, ty: ext.cy - lift, tz: 0, eco: M.eco ? 1 : 0, ring: M.ring, base: M.base, gain: M.gain, you: M.you || 0, wring: M.wring != null ? M.wring : (M.eco ? 1 : 0) };
    }
    function setCamTarget(m, instant) {
      var t = modeTarget(m);
      if (instant || reduced) { camFrom = null; camTo = null; CAM_KEYS.forEach(function (k) { cam[k] = t[k]; }); return; }
      camFrom = {}; CAM_KEYS.forEach(function (k) { camFrom[k] = cam[k] == null ? t[k] : cam[k]; });
      // the move between the whole place and your company brain is longer than a move around the brain
      camDur = Math.abs(camFrom.eco - t.eco) > 0.5 ? 1600 : 900;
      camTo = t; camT0 = nowFn();
    }
    // 1 when the camera is still, 0 while it moves between views (labels fade out fast and back in after)
    function settled(now) {
      if (reduced) return camTo ? 0 : 1;
      return camTo ? 1 - clamp((now - camT0) / 180, 0, 1) : clamp((now - camEnd) / 380, 0, 1);
    }
    function updateCamera(now) {
      if (camTo) {
        var e = easeInOut((now - camT0) / camDur);
        CAM_KEYS.forEach(function (k) {
          // distance eases in log space, so the fly-in feels even; the place's weight lags a little on the way in
          if (k === 'dist') cam.dist = Math.exp(lerp(Math.log(camFrom.dist), Math.log(camTo.dist), e));
          else if (k === 'eco') cam.eco = lerp(camFrom.eco, camTo.eco, camTo.eco > camFrom.eco ? easeInOut(clamp(e * 1.25, 0, 1)) : easeInOut(clamp(e * 1.25 - 0.25, 0, 1)));
          else cam[k] = lerp(camFrom[k], camTo[k], e);
        });
        if (e >= 1) { camFrom = null; camTo = null; camEnd = camT0 + camDur; }
      }
      var pitch = clamp(cam.pitch + pitchOff + animPitch + att.ey * 3.5 * DEG, -35 * DEG, 40 * DEG);
      var cp = Math.cos(pitch);
      // in the ecosystem the camera sways a little and the viewer's drag turns it around the place
      var sway = reduced ? 0 : Math.sin(now / 9000) * 0.085;
      var yaw = cam.yaw + cam.eco * (ecoYaw + sway) + att.ex * 6 * DEG;
      var tgt = [cam.tx, cam.ty, cam.tz];
      var pos = [tgt[0] + Math.sin(yaw) * cp * cam.dist, tgt[1] + Math.sin(pitch) * cam.dist, tgt[2] + Math.cos(yaw) * cp * cam.dist];
      var f = vnorm(vsub(tgt, pos)), r = vnorm(vcross(f, [0, 1, 0])), u = vcross(r, f);
      basis.pos = pos; basis.tgt = tgt; basis.f = f; basis.r = r; basis.u = u;
      basis.k = (H / 2) / Math.tan(15 * DEG);
      basis.bd = Math.max(0.5, vdot(vsub([0, ext.cy, 0], pos), f));   // depth of your company brain's center
      // the open web's shell sits just outside the brain: its outline lands on a ring x the brain's half length.
      // In the ecosystem it is the far field around the whole place.
      var rr = (cam.ring || 1.2) * ext.hl * basis.k / basis.bd;
      basis.rr = rr;
      var shellC = rr * basis.bd / Math.sqrt(basis.k * basis.k + rr * rr);
      cam.shell = lerp(shellC, ECO.webR, cam.wring);
      basis.wc = vscale(ecoCenter(), cam.wring);
    }
    var PR = { x: 0, y: 0, z: 0, s: 0 };
    function proj(p, out) {
      out = out || PR;
      var vx = p[0] - basis.pos[0], vy = p[1] - basis.pos[1], vz = p[2] - basis.pos[2];
      var cx = vx * basis.r[0] + vy * basis.r[1] + vz * basis.r[2];
      var cy = vx * basis.u[0] + vy * basis.u[1] + vz * basis.u[2];
      var cz = vx * basis.f[0] + vy * basis.f[1] + vz * basis.f[2];
      if (cz < 0.05) cz = 0.05;
      out.x = W / 2 + cx / cz * basis.k; out.y = H / 2 - cy / cz * basis.k; out.z = cz; out.s = basis.k / cz;
      return out;
    }
    function toWorld(local) { return rotY(local, spin); }
    function facingOf(localP, localN) {
      var wp = toWorld(localP), wn = toWorld(localN);
      return vdot(wn, vnorm(vsub(basis.pos, wp)));
    }
    function depthFade(z) { var t = clamp((z - (basis.bd - 1.2)) / 2.4, 0, 1); return lerp(1, 0.18, Math.pow(t, 1.2)); }
    function webSpin() { return spin * 0.35 + 0.6; }
    // how much a point of the web's shell faces the camera (1 in front of the center, -1 behind it)
    function webFacing(w) { return vdot(vnorm(vsub(w, basis.wc)), vnorm(vsub(basis.pos, basis.wc))); }
    function webShows(w) { var f = webFacing(w); return Math.abs(f) < 0.32 || (cam.wring > 0.5 && f < -0.3); }
    function webWorld(ci) {
      var c = web.centers[ci], w = rotY([c[0] * cam.shell, c[1] * cam.shell, c[2] * cam.shell], webSpin());
      return basis.wc ? vadd(w, basis.wc) : w;
    }
    // the agent without Habitat stands apart at a fixed place in the box, lower right, tied to nothing
    function withoutScreen() {
      var phone = W < 560;
      return { x: W * (phone ? 0.84 : 0.88), y: H * (phone ? 0.84 : 0.78) };
    }
    function withoutWorld() {
      var sc = withoutScreen(), u = cam.dist / basis.k, x = (sc.x - W / 2) * u, y = -(sc.y - H / 2) * u;
      var t = basis.tgt;
      return [t[0] + basis.r[0] * x + basis.u[0] * y, t[1] + basis.r[1] * x + basis.u[1] * y, t[2] + basis.r[2] * x + basis.u[2] * y];
    }
    function agentWorld(id, now) {
      if (id === 'without') return withoutWorld(now);
      return docks ? toWorld(docks.w.agent) : [0, 1, 0];
    }

    // ---------------- geometry setup
    function nearestCortex(dir, filter) {
      var P = cloud.pos, best = -1, bv = -2;
      for (var i = 0; i < cloud.n; i++) {
        if (cloud.part[i] !== 0) continue;
        if (filter && !filter(i)) continue;
        var v = vnorm([P[i * 3] - BRAIN_C[0], P[i * 3 + 1] - BRAIN_C[1], P[i * 3 + 2] - BRAIN_C[2]]);
        var d = vdot(v, dir); if (d > bv) { bv = d; best = i; }
      }
      return best;
    }
    function ptOf(i) { return [cloud.pos[i * 3], cloud.pos[i * 3 + 1], cloud.pos[i * 3 + 2]]; }
    function nOf(i) { return [cloud.nrm[i * 3], cloud.nrm[i * 3 + 1], cloud.nrm[i * 3 + 2]]; }
    function makeDock(dir, out) {
      var i = nearestCortex(vnorm(dir), function (j) { return cloud.crest[j] > 0.2; });
      var p = ptOf(i), n = nOf(i);
      return { i: i, p: vadd(p, vscale(n, 0.01)), n: n, agent: vadd(p, vscale(n, out == null ? 0.32 : out)) };
    }
    // ---------------- the ecosystem's layout
    function setupEco() {
      function off(r) { var a = r[0] * DEG; return [Math.sin(a) * r[1], r[2], Math.cos(a) * r[1]]; }
      var mine = off(ECO.rows[0]), E = vscale(mine, -1);
      var comps = ECO.rows.map(function (r, i) {
        return { p: i === 0 ? [0, 0, 0] : vadd(E, off(r)), s: r[3], spin0: i * 1.9, rate: (i % 2 ? -1 : 1) * (0.045 + 0.01 * i) };
      });
      // where each company's link meets the core: on the core's upper flank, facing the company
      var G = geoMain();
      var cr = ECO.coreRot * DEG;
      comps.forEach(function (o) {
        var d = rotY(vsub(o.p, E), -cr), h = vnorm([d[0], 0, d[2]]);
        var q = [h[0] * 0.7, 0.5, h[2] * 0.8]; G.project(q, 5);
        var n = G.grad(q[0], q[1], q[2]);
        o.coreAt = vadd(E, rotY(vscale(q, ECO.coreScale), cr)); o.coreN = rotY([n[0], n[1], n[2]], cr);
      });
      eco = { E: E, cs: ECO.coreScale, comps: comps };
    }
    function compRot(i, now) { return i === 0 ? spin : (ECO.face[i] + (reduced ? 0 : 10 * Math.sin(now / 9000 + i * 1.7))) * DEG; }
    function compWorld(i, local, now) {
      var o = eco.comps[i];
      if (i === 0) return toWorld(local);
      return vadd(o.p, rotY(vscale(local, o.s), compRot(i, now)));
    }
    function coreWorld(local) { return vadd(eco.E, rotY(vscale(local, eco.cs), ECO.coreRot * DEG)); }
    // where a company brain's stem ends: its link to the core starts there
    function stemTip(i, now) { return compWorld(i, [0, -0.9, -0.37], now); }
    function setupDocks() {
      docks = {
        w: makeDock([-0.70, 0.66, -0.26]),
        extras: [[0.25, 1, 0.35], [-0.30, 1, -0.05], [0.45, 0.9, -0.55], [-0.25, 0.95, 0.75], [0.55, 0.85, 0.55]].map(function (d) { return makeDock(d, 0.22); })
      };
      docks.leaderBrain = makeDock([-0.15, 0.95, 0.35], 0);
    }

    function rebuildRegions() {
      if (!cloud) return;
      ghost = null; states = states.filter(function (s) { return !s.ghost; });
      hubId = pickHub();
      reg = assignRegions(cloud, knn, states, hubId);
      baseReg = reg;
      if (options.debug && states.length > 1) {
        var cn = reg.info.map(function (f) { return f.count; });
        if (Math.max.apply(null, cn) / Math.max(1, Math.min.apply(null, cn)) >= 1.25 && window.console) console.warn('HabitatBrain: regions are unequal', cn);
      }
      borderT0 = nowFn(); borderMix = 0;
      readTints();
      placeFacts();
      uploadRegions();
      updateSharpTargets(true);
      updateAria();
    }
    var baseReg = null;
    function uploadRegions() {
      if (gl) { gl.attr.aR.array.set(reg.region); gl.attr.aR.needsUpdate = true; gl.attr.aB.array.set(reg.dB); gl.attr.aB.needsUpdate = true; }
    }
    function pickHub() {
      var c = {}, best = null, bc = 0;
      facts.forEach(function (f) { c[f.stateId] = (c[f.stateId] || 0) + 1; });
      states.forEach(function (s) { if ((c[s.id] || 0) > bc) { bc = c[s.id]; best = s.id; } });
      return best;
    }
    function readTints() {
      var cs = window.getComputedStyle(container), extra = 0;
      tints = states.map(function (s, i) {
        // the state's own color: given with the state, or the page's token for it, or the default palette
        var code = HUE_KEY[s.id], raw = s.tint || cs.getPropertyValue('--brain-st-' + s.id).trim() ||
          (code ? cs.getPropertyValue('--st-' + code).trim() : '') || cs.getPropertyValue('--brain-state-' + (i + 1)).trim();
        var c = parseColor(raw);
        if (c) return c;
        if (code && STATE_HUES[code]) { var h = STATE_HUES[code]; return oklch(h[0], h[1], h[2]); }
        return oklch(0.79, 0.12, EXTRA_HUES[(extra++) % EXTRA_HUES.length]);
      });
      states.forEach(function (s, i) { var t = tints[i]; root.style.setProperty('--hb-st-' + i, 'rgb(' + Math.round(t[0] * 255) + ',' + Math.round(t[1] * 255) + ',' + Math.round(t[2] * 255) + ')'); });
      if (gl) { var a = gl.uni.uTint.value; for (var i = 0; i < 16; i++) { var t = tints[i] || col.ink.rgb; a[i * 3] = t[0]; a[i * 3 + 1] = t[1]; a[i * 3 + 2] = t[2]; } }
    }
    function tintS(i, al) {
      var t = tints[i] || col.ink.rgb;
      return 'rgba(' + Math.round(t[0] * 255) + ',' + Math.round(t[1] * 255) + ',' + Math.round(t[2] * 255) + ',' + clamp(al, 0, 1).toFixed(3) + ')';
    }
    // Ask can name a state the run never filed anything for: give it a temporary region next to the lookalike
    function addGhost(id, lookalike) {
      if (!cloud || !baseReg || !lookalike || !lookalike.p || lookalike.region < 0) return -1;
      var gi = states.length;
      if (gi >= 16) return -1;
      states.push({ id: id, label: stateName(id), ghost: true });
      reg = carveGhost(cloud, knn, states, baseReg, gi, lookalike.p, lookalike.region, facts.filter(function (f) { return f.p; }).map(function (f) { return f.p; }));
      ghost = { id: id, index: gi, t0: nowFn() };
      readTints(); uploadRegions(); wallCache = {}; nirCache = {};
      return gi;
    }
    function dropGhost() {
      if (!ghost) return;
      var gi = ghost.index;
      ghost = null; states = states.filter(function (s) { return !s.ghost; });
      Object.keys(marks.walls).forEach(function (k) { var m = marks.walls[k]; if (m.r1 === gi || m.r2 === gi) delete marks.walls[k]; });
      reg = baseReg; readTints(); uploadRegions(); wallCache = {}; nirCache = {};
      if (focusRegion >= states.length) focusRegion = -1;
    }
    function stateIndex(id) { for (var i = 0; i < states.length; i++) if (states[i].id === id) return i; return -1; }
    function placeFacts() {
      if (!reg) return;
      var placed = [];
      var order = facts.slice().sort(function (a, b) { return (a.learnedAtStep || 0) - (b.learnedAtStep || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
      order.forEach(function (f) {
        f.region = stateIndex(f.stateId); f.p = null;
        if (f.region < 0 || !reg.info[f.region] || !reg.info[f.region].count) return;
        var info = reg.info[f.region], P = cloud.pos;
        // upper and side faces only, never the underside, and away from the borders
        var cand = info.pts.filter(function (j) { return cloud.crest[j] > 0.5 && reg.dB[j] > 0.25 * info.maxD && cloud.nrm[j * 3 + 1] > -0.2; });
        if (cand.length < 4) cand = info.pts.filter(function (j) { return cloud.nrm[j * 3 + 1] > -0.2 && reg.dB[j] > 0.15 * info.maxD; });
        if (!cand.length) cand = info.pts;
        var start = hashStr(f.id) % cand.length, pick = cand[start];
        for (var s = 0; s < cand.length; s++) {
          var j = cand[(start + s * 7919) % cand.length], ok = true;
          for (var q = 0; q < placed.length; q++) if (Math.hypot(placed[q][0] - P[j * 3], placed[q][1] - P[j * 3 + 1], placed[q][2] - P[j * 3 + 2]) < 0.08) { ok = false; break; }
          if (ok) { pick = j; break; }
        }
        var p = ptOf(pick), n = nOf(pick);
        f.p = vadd(p, vscale(n, 0.012)); f.n = n; placed.push(f.p);
      });
    }
    function countVisible() {
      var c = new Float32Array(64), pend = pendingSet();
      facts.forEach(function (f) { if (f.region >= 0 && visible[f.id] && !pend[f.id] && f.region < 64) c[f.region]++; });
      return c;
    }
    function updateSharpTargets(instant) {
      var c = countVisible();
      for (var i = 0; i < 64; i++) { sharpTarget[i] = Math.min(1, c[i] / 6); if (instant) sharpCur[i] = sharpTarget[i]; }
    }
    function pendingSet() {
      var s = {};
      anims.forEach(function (a) { (a.pending || []).forEach(function (id) { if (!a.landed[id]) s[id] = 1; }); });
      return s;
    }
    function updateAria() {
      var n = 0; facts.forEach(function (f) { if (visible[f.id] && f.p) n++; });
      var facts1 = n + ' fact' + (n === 1 ? '' : 's') + ' on file across ' + states.length + ' state' + (states.length === 1 ? '' : 's');
      var hl = hlPart ? ' Highlighted: ' + { agents: 'your agents', company: 'your company brain', core: 'the core brain', web: 'the open web' }[hlPart] + '.' : '';
      container.setAttribute('aria-label', (modeName === 'ecosystem' || modeName === 'opening'
        ? 'Habitat, a 3D model of the web rebuilt for agents: your company brain (' + facts1 + ') with your agents at work, the core brain under it (the field\'s shared, vetted knowledge), and the open web around the outside.'
        : 'Habitat company brain, a 3D model: ' + facts1 + ', two agents, the open web, and under it the core brain, the field\'s shared, vetted knowledge.') + hl +
        (states.length ? ' Up and down arrows go through the states, Enter lists a state\'s facts, left and right arrows turn it.' : ''));
    }

    // ---------------- renderers
    function initGL() {
      var T = window.THREE;
      var renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: true, powerPreference: 'default', premultipliedAlpha: true });
      renderer.setClearColor(0x000000, 0);
      var scene = new T.Scene();
      var camera = new T.PerspectiveCamera(30, 1, 0.05, 40);
      var brainG = new T.Group(); scene.add(brainG);
      var webG = new T.Group(); scene.add(webG);
      function blend(m) {
        m.transparent = true; m.depthWrite = false; m.depthTest = false;
        m.blending = T.CustomBlending; m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneFactor;
        m.blendSrcAlpha = T.OneFactor; m.blendDstAlpha = T.OneFactor; return m;
      }
      var n = cloud.n, geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(cloud.pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(cloud.nrm, 3));
      var rank = new Float32Array(n); for (var i = 0; i < n; i++) rank[i] = i / n;
      var attr = {
        aG: new T.BufferAttribute(cloud.groove, 1), aC: new T.BufferAttribute(cloud.crest, 1), aP: new T.BufferAttribute(cloud.part, 1),
        aR: new T.BufferAttribute(new Float32Array(n).fill(-1), 1), aB: new T.BufferAttribute(new Float32Array(n).fill(9), 1),
        aK: new T.BufferAttribute(rank, 1), aD: new T.BufferAttribute(cloud.deep, 1)
      };
      Object.keys(attr).forEach(function (k) { geo.setAttribute(k, attr[k]); });
      var uni = {
        uSharp: { value: new Float32Array(64) }, uTint: { value: new Float32Array(48) }, uPR: { value: 1 }, uBase: { value: 2 }, uRef: { value: 5 },
        uGain: { value: 1.5 }, uOpen: { value: 0 }, uFocus: { value: -1 }, uFocusN: { value: 0 }, uHover: { value: -1 }, uBMix: { value: 1 }, uAlpha: { value: 1 },
        uInk: { value: new T.Vector3().fromArray(col.ink.rgb) }, uRefuse: { value: new T.Vector3().fromArray(col.refuse.rgb) },
        uWarn: { value: new T.Vector2(-9, 0) }, uGhost: { value: new T.Vector2(-9, 0) }, uCut: { value: 0 },
        uWall: { value: new T.Vector4(0, 0, 0, 0) }, uWallR: { value: new T.Vector2(-9, -9) },
        uScan: { value: new T.Vector4(0, 0, 0, -1) }, uScanR: { value: -9 }, uTrace: { value: new T.Vector4(0, 0, 0, 0) }, uTraceRA: { value: new T.Vector2(-9, 0) },
        uRound: { value: 1 }, uLight: { value: new T.Vector4(-1e4, -1e4, 100, 0) }, uVP: { value: new T.Vector2(1, 1) }, uHoverK: { value: 0 }
      };
      var mat = blend(new T.ShaderMaterial({ uniforms: uni, vertexShader: VS_CORTEX, fragmentShader: FS_POINT }));
      var pts = new T.Points(geo, mat); pts.frustumCulled = false; brainG.add(pts);

      // the core brain: its own group, placed and scaled at the ecosystem's center
      var coreG = new T.Group(); scene.add(coreG);
      coreG.position.set(eco.E[0], eco.E[1], eco.E[2]); coreG.scale.set(eco.cs, eco.cs, eco.cs); coreG.rotation.y = ECO.coreRot * DEG;
      var cc = cloud.cc, cg = new T.BufferGeometry();
      cg.setAttribute('position', new T.BufferAttribute(cc.pos, 3));
      cg.setAttribute('aLev', new T.BufferAttribute(cc.lev, 1)); cg.setAttribute('aSide', new T.BufferAttribute(cc.side, 1)); cg.setAttribute('aShade', new T.BufferAttribute(cc.shade, 1));
      var cu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.5 }, uSize: { value: 1.6 }, uCol: { value: new T.Vector3().fromArray(col.core.rgb) },
        uCol2: { value: new T.Vector3().fromArray(col.core2.rgb) }, uBC: { value: new T.Vector4(0, 0, 1, 1) }, uView: { value: new T.Vector2(1, 1) }, uMask: { value: 1 }, uDepth: { value: 2.5 }, uRound: { value: 1 }, uMosaic: { value: 0.5 },
        uLight: { value: new T.Vector4(-1e4, -1e4, 100, 0) }, uWave: { value: new T.Vector2(-1, 0) } };
      var cmat = blend(new T.ShaderMaterial({ uniforms: cu, vertexShader: VS_CORE, fragmentShader: FS_POINT }));
      var cpts = new T.Points(cg, cmat); cpts.frustumCulled = false; coreG.add(cpts);

      // other companies: an even sample of the same cloud (any prefix is one), once per company, one draw call
      var K = eco.comps.length - 1, M = Math.min(cloud.n, tier.oc), og = new T.BufferGeometry();
      var opos = new Float32Array(K * M * 3), oi = new Float32Array(K * M), ogr = new Float32Array(K * M), opa = new Float32Array(K * M);
      for (var c = 0; c < K; c++) for (var j = 0; j < M; j++) {
        var at = c * M + j;
        opos[at * 3] = cloud.pos[j * 3]; opos[at * 3 + 1] = cloud.pos[j * 3 + 1]; opos[at * 3 + 2] = cloud.pos[j * 3 + 2];
        oi[at] = c; ogr[at] = cloud.groove[j]; opa[at] = cloud.part[j];
      }
      og.setAttribute('position', new T.BufferAttribute(opos, 3)); og.setAttribute('aI', new T.BufferAttribute(oi, 1));
      og.setAttribute('aG', new T.BufferAttribute(ogr, 1)); og.setAttribute('aP', new T.BufferAttribute(opa, 1));
      var oO = [], oR = [], oT = [], GH = [70, 195, 10, 285, 135, 240, 330, 100];
      for (c = 0; c < 8; c++) { oO.push(new T.Vector4(0, -50, 0, 0.001)); oR.push(0); oT.push(new T.Vector3().fromArray(oklch(0.82, 0.07, GH[c]))); }
      var ou = { uO: { value: oO }, uR: { value: oR }, uTn: { value: oT }, uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.5 }, uSize: { value: 1.6 },
        uCol: { value: new T.Vector3().fromArray(col.ghost.rgb) }, uBC: { value: new T.Vector4(0, 0, 1, 1) }, uView: { value: new T.Vector2(1, 1) }, uRound: { value: 1 } };
      var omat = blend(new T.ShaderMaterial({ uniforms: ou, vertexShader: VS_OTH, fragmentShader: FS_POINT }));
      var opts = new T.Points(og, omat); opts.frustumCulled = false; scene.add(opts);

      var wg = new T.BufferGeometry(); wg.setAttribute('position', new T.BufferAttribute(web.pos, 3));
      wg.setAttribute('aOff', new T.BufferAttribute(web.off, 1)); wg.setAttribute('aL', new T.BufferAttribute(web.clump, 1)); wg.setAttribute('aCtr', new T.BufferAttribute(web.ctr, 3));
      var wu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.35 }, uSize: { value: 1.8 }, uShell: { value: 3.4 }, uCol: { value: new T.Vector3().fromArray(col.web.rgb) }, uLit: { value: new T.Vector4(-9, 0, -9, 0) }, uBC: { value: new T.Vector4(0, 0, 1, 1) }, uView: { value: new T.Vector2(1, 1) }, uRound: { value: 1 },
        uWC: { value: new T.Vector3(0, 0, 0) }, uFace: { value: 0.38 }, uLitCol: { value: new T.Vector3().fromArray(col.trip.rgb) }, uBack: { value: 0 }, uBC2: { value: new T.Vector4(-1e4, -1e4, 1, 1) }, uSpread: { value: 1 } };
      var wmat = blend(new T.ShaderMaterial({ uniforms: wu, vertexShader: VS_WEB, fragmentShader: FS_POINT }));
      var wpts = new T.Points(wg, wmat); wpts.frustumCulled = false; webG.add(wpts);

      gl = { T: T, renderer: renderer, scene: scene, camera: camera, brainG: brainG, webG: webG, coreG: coreG, geo: geo, attr: attr, uni: uni, mat: mat, cg: cg, cu: cu, cmat: cmat, cpts: cpts,
        og: og, ou: ou, omat: omat, opts: opts, oM: M, wg: wg, wu: wu, wmat: wmat, wpts: wpts, pr: Math.min(window.devicePixelRatio || 1, tier.pr) };
      glCanvas.addEventListener('webglcontextlost', onLost, false);
      glCanvas.addEventListener('webglcontextrestored', onRestored, false);
      // compile check
      renderer.compile(scene, camera);
      var ctx = renderer.getContext();
      if (!ctx || (ctx.isContextLost && ctx.isContextLost())) throw new Error('webgl unavailable');
      var progs = renderer.info.programs || [];
      for (var q = 0; q < progs.length; q++) if (progs[q].diagnostics && progs[q].diagnostics.runnable === false) throw new Error('shader failed');
    }
    var lostTimer = 0;
    function onLost(e) { e.preventDefault(); lostTimer = setTimeout(function () { switchTo2D('context lost'); }, 2000); }
    function onRestored() { clearTimeout(lostTimer); }
    function disposeGL() {
      if (!gl) return;
      try {
        glCanvas.removeEventListener('webglcontextlost', onLost); glCanvas.removeEventListener('webglcontextrestored', onRestored);
        gl.geo.dispose(); gl.mat.dispose(); gl.cg.dispose(); gl.cmat.dispose(); gl.og.dispose(); gl.omat.dispose(); gl.wg.dispose(); gl.wmat.dispose(); gl.renderer.dispose();
        if (gl.renderer.forceContextLoss) gl.renderer.forceContextLoss();
      } catch (e) { /* ignore */ }
      gl = null;
    }
    function switchTo2D(why) {
      if (kind === 'canvas2d') return;
      if (why && window.console) console.warn('HabitatBrain: using the 2D version (' + why + ')');
      disposeGL();
      var fresh = document.createElement('canvas'); fresh.className = 'hb-gl'; place(fresh, { width: '100%', height: '100%', display: 'block' });
      root.replaceChild(fresh, glCanvas); glCanvas = fresh;
      kind = 'canvas2d'; tierName = 'c2d'; tier = TIERS.c2d;
      init2D(); resize();
    }
    function init2D() {
      var ctx = glCanvas.getContext('2d');
      var n = Math.min(cloud.n, TIERS.c2d.cortex), nw = Math.min(web.pos.length / 3, TIERS.c2d.web);
      // the core's contour points, thinned evenly to the 2D budget (every k-th keeps the lines readable)
      var lev = cloud.cc.lev, ncAll = lev.length, idx = [], keepSlice = ncAll > TIERS.c2d.core * 1.5 ? 2 : 1, keepPt = ncAll > TIERS.c2d.core * 3 ? 2 : 1;
      var lvN = (cloud.cc.lv || 26) - 1;
      for (var ci = 0; ci < ncAll; ci++) { if (Math.round(lev[ci] * lvN) % keepSlice || ci % keepPt) continue; idx.push(ci); }
      c2 = { ctx: ctx, n: n, nw: nw, coreIdx: idx, kc: Math.max(1, Math.round(ncAll / Math.max(1, idx.length))), no: Math.min(cloud.n, TIERS.c2d.oc), buckets: {} };
    }

    // ---------------- sizing
    function resize() {
      if (destroyed) return;
      var r = container.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      ov.width = Math.round(W * DPR); ov.height = Math.round(H * DPR);
      col = readTokens(container); applyCssVars();
      // the page may size the brain in a place: --brain-zoom on the container (1 is the default framing)
      zoomK = clamp(parseFloat(window.getComputedStyle(container).getPropertyValue("--brain-zoom")) || 1, 0.5, 2);
      if (gl) {
        gl.renderer.setPixelRatio(gl.pr); gl.renderer.setSize(W, H, false);
        gl.camera.aspect = W / H; gl.camera.updateProjectionMatrix();
        gl.uni.uInk.value.fromArray(col.ink.rgb); gl.uni.uRefuse.value.fromArray(col.refuse.rgb); gl.wu.uCol.value.fromArray(col.web.rgb);
        gl.cu.uCol.value.fromArray(col.core.rgb); gl.cu.uCol2.value.fromArray(col.core2.rgb); gl.ou.uCol.value.fromArray(col.ghost.rgb); gl.wu.uLitCol.value.fromArray(col.trip.rgb);
        readTints();
      } else if (c2) {
        glCanvas.width = Math.round(W * DPR); glCanvas.height = Math.round(H * DPR);
      }
      if (!camTo) setCamTarget(modeName, true); else camTo = modeTarget(modeName);
      if (!raf && !isPaused()) loop();
    }

    // ---------------- events (timelines)
    function clampT(ms) { return clamp(ms == null ? 3600 : +ms || 3600, 2400, 6000); }
    // your company brain's outline on screen as an ellipse (the measured silhouette when there is one)
    var silNow = null;
    function brainScreen() {
      if (silNow) return { x: silNow.x, y: silNow.y, rx: Math.max(4, silNow.rx * 1.02), ry: Math.max(4, silNow.ry * 1.02) };
      var c = proj([0, -0.05, -0.05], {}), r = 1.04 * basis.k / c.z;
      return { x: c.x, y: c.y, rx: r, ry: r * 0.8 };
    }
    function pickClump(agentW, n, salt) {
      // nearest clump to the agent's outward direction among clumps that are on screen and not in front of the brain
      var c = proj(agentW, {}), ctr = proj([0, TARGET_Y, 0], {});
      var dir = [c.x - ctr.x, c.y - ctr.y]; var dl = Math.hypot(dir[0], dir[1]) || 1; dir[0] /= dl; dir[1] /= dl;
      var list = [], bc = brainScreen(), want = (basis.rr || Math.min(W, H) * 0.45) * 1.05, cbx = eco ? coreBox() : null;
      for (var i = 0; i < web.centers.length; i++) {
        var w = webWorld(i), s = proj(w, {});
        if (s.x < W * 0.04 || s.x > W * 0.96 || s.y < H * 0.04 || s.y > H * 0.96) continue;
        var facing = webFacing(w); if (Math.abs(facing) > 0.42) continue;
        var eb = Math.hypot((s.x - bc.x) / bc.rx, (s.y - bc.y) / bc.ry);
        var ec = cbx ? Math.hypot((s.x - cbx.x) / Math.max(8, (cbx.right - cbx.left) / 2), (s.y - cbx.y) / Math.max(8, (cbx.bottom - cbx.top) / 2)) : 9;
        var ax = s.x - c.x, ay = s.y - c.y, ad = Math.hypot(ax, ay) || 1;
        var score = 0.35 * (ax * dir[0] + ay * dir[1]) / ad + 1.2 * (1 - Math.min(1, Math.abs(ad - want) / want)) - 0.8 * Math.abs(facing);
        if (eb < 1.06) score -= 4 + (1.06 - eb) * 4;
        if (ec < 1.1) score -= 3;
        list.push({ i: i, score: score });
      }
      if (!list.length) return hashStr('c' + n + salt) % web.centers.length;
      list.sort(function (a, b) { return b.score - a.score; });
      var top = list.filter(function (x) { return x.score > list[0].score - 0.6; }).slice(0, 5);
      return top[hashStr(String(n == null ? 0 : n) + salt) % top.length].i;
    }
    function arcPoints(a, b, off, amt) {
      // cubic bezier from a to b, control points lifted to radius >= 1.6 from the brain's center
      var C = [0, -0.05, -0.05];
      function lift(p) {
        var d = vsub(p, C), l = vlen(d), m = Math.max(1.3, cam.shell * 0.8); if (l < m) return vadd(C, vscale(d, m / (l || 1)));
        return p;
      }
      var c1 = lift(vlerp(a, b, 0.25)), c2p = lift(vlerp(a, b, 0.75));
      if (off) {
        var side = vnorm(vcross(vsub(b, a), basis.f));
        c1 = vadd(c1, vscale(side, off)); c2p = vadd(c2p, vscale(side, off));
      }
      var pts = [], S = 48;
      for (var i = 0; i <= S; i++) {
        var t = i / S * (amt == null ? 1 : amt), u = 1 - t;
        pts.push([
          u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2p[0] + t * t * t * b[0],
          u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2p[1] + t * t * t * b[1],
          u * u * u * a[2] + 3 * u * u * t * c1[2] + 3 * u * t * t * c2p[2] + t * t * t * b[2]]);
      }
      return mkPath(pts);
    }
    function crossingInfo(askedR, otherFact) {
      // the asked region's border point nearest the lookalike fact, and the region across it
      var info = reg.info[askedR]; if (!info) return null;
      var P = cloud.pos, nb0 = knn.nb, K0 = knn.K, list = [];
      info.pts.forEach(function (j) {
        if (reg.dB[j] > 0.001) return;
        // prefer the border shared with the lookalike's own state, on the open side of the brain (not underneath, not in the fissure)
        var touches = false;
        for (var q = 0; q < K0; q++) { var o = nb0[j * K0 + q]; if (o >= 0 && reg.region[o] === otherFact.region) { touches = true; break; } }
        var y = P[j * 3 + 1], ax = Math.abs(P[j * 3]);
        var d = Math.hypot(P[j * 3] - otherFact.p[0], P[j * 3 + 1] - otherFact.p[1], P[j * 3 + 2] - otherFact.p[2]);
        d += (touches ? 0 : 0.6) + Math.max(0, -0.05 - y) * 3 + Math.max(0, 0.12 - ax) * 3 + Math.max(0, 0.3 - Math.abs(cloud.nrm[j * 3])) * 0.5;
        list.push([d, j]);
      });
      if (!list.length) return null;
      list.sort(function (a, b) { return a[0] - b[0]; });
      // after the camera turn the crossing must sit apart from the agent and from the lookalike on screen
      var minPx = Math.min(120, 0.2 * Math.min(W, H)), keep = spin, best = list[0][1], tried = [];
      for (var c = 0; c < list.length && tried.length < 14; c++) {
        var j = list[c][1], X0 = ptOf(j), far = true;
        for (var tq = 0; tq < tried.length; tq++) if (vdist(tried[tq], X0) < 0.06) { far = false; break; }
        if (!far) continue;
        tried.push(X0);
        var mid = faceFor(askedR, vlerp(X0, otherFact.p, 0.5)), az = Math.atan2(mid[0], mid[2]);
        var lat0 = mid[0] >= 0 ? Math.PI / 2 : -Math.PI / 2; az = lat0 + clamp(Math.atan2(Math.sin(az - lat0), Math.cos(az - lat0)), -15 * DEG, 15 * DEG);
        spin = cam.yaw - az;
        var sx = proj(toWorld(X0), {}), sf = proj(toWorld(otherFact.p), {}), sg = proj(toWorld(docks.w.agent), {});
        spin = keep;
        if (Math.hypot(sx.x - sf.x, sx.y - sf.y) >= minPx * 0.6 && Math.hypot(sx.x - sg.x, sx.y - sg.y) >= minPx) { best = j; break; }
      }
      spin = keep;
      var X = ptOf(best), nb = knn.nb, other = otherFact.region;
      for (var q = 0; q < knn.K; q++) { var o = nb[best * knn.K + q]; if (o >= 0 && reg.region[o] >= 0 && reg.region[o] !== askedR) { other = reg.region[o]; break; } }
      // an entry point inside the asked region, between its center and the crossing
      var m2 = vlerp(info.c, X, 0.35), ej = -1, ed = 1e9;
      info.pts.forEach(function (j) {
        if (reg.dB[j] < 0.06) return;
        var d = Math.hypot(P[j * 3] - m2[0], P[j * 3 + 1] - m2[1], P[j * 3 + 2] - m2[2]);
        if (d < ed) { ed = d; ej = j; }
      });
      return { X: X, Xn: nOf(best), other: other, entry: ej >= 0 ? ptOf(ej) : info.c };
    }
    function faceFor(r, p) {
      var inf = reg && reg.info[r]; if (!inf || !inf.mean) return p;
      var q = vlerp(p, inf.mean, 0.5);
      return Math.hypot(q[0], q[2]) < 0.2 ? inf.mean : q;
    }
    function spinToFace(localP, dur, auto) {
      if (auto && nowFn() < readUntil) { heldSpin = { p: localP, dur: dur }; return; }
      var az = Math.atan2(localP[0], localP[2]);
      var lat = localP[0] >= 0 ? Math.PI / 2 : -Math.PI / 2, dd = Math.atan2(Math.sin(az - lat), Math.cos(az - lat));
      az = lat + clamp(dd, -15 * DEG, 15 * DEG);
      // a point near the midline (a region that straddles both hemispheres): the default side view shows it best
      if (Math.abs(localP[0]) < 0.22) az = MODES.hero.yaw * DEG;
      var target = cam.yaw - az;
      var d = target - spin; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (reduced || dur === 0) { spin = spin + d; spinTween = null; return; }
      spinTween = { from: spin, to: spin + d, t0: nowFn(), dur: dur || 600 };
      spinVel = 0;
    }

    function play(ev) {
      return new Promise(function (resolve) {
        ev = ev || {};
        if (!ev._ambient && ambientRun) stopAmbient();
        if (ghost && ev.agent !== 'without') dropGhost();
        var e = {
          type: ev.type || 'web', agent: ev.agent === 'without' ? 'without' : 'with', stateId: ev.stateId,
          factIds: (ev.factIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          setAsideIds: (ev.setAsideIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          learnedIds: (ev.learnedIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          T: clampT(ev.durationMs), n: ev.n, gap: ev.gap === 'model' ? 'model' : 'web', viaWeb: ev.viaWeb !== false
        };
        if (e.agent === 'without' && e.type !== 'fresh') e.type = 'web';
        if (e.agent === 'without') { e.factIds = []; e.learnedIds = []; e.setAsideIds = []; }
        // a state the run has no region for, with a refusal: a temporary region so the refusal has a border
        if (ready && e.stateId && stateIndex(e.stateId) < 0 && e.setAsideIds.length) addGhost(e.stateId, factById[e.setAsideIds[0]]);
        var R = stateIndex(e.stateId);
        if (e.agent === 'with' && R >= 0) lastAsked = R;
        // turn the asked region into view before anything lands in it or is used from it
        if (ready && e.agent === 'with' && R >= 0 && reg && reg.info[R] && e.type !== 'wrong_state' && (modeName === 'race' || modeName === 'ask') && !drag &&
          (e.learnedIds.length || e.factIds.length)) spinToFace(reg.info[R].mean || reg.info[R].c, 600, true);
        var a = buildAnim(e);
        a.ambient = !!ev._ambient;
        a.resolve = resolve;
        if (!ready || destroyed || isPaused() || anims.length >= 8) { finishAnim(a, true); return; }
        a.t0 = nowFn();
        // the brain stays in step with the question on screen: a moment for a new question drops the moments of
        // earlier questions still waiting their turn (their marks land at once; their words are never shown
        // late), ends the words of one still on screen within a moment, and measures the read hold again
        if (a.e.agent === 'with' && a.e.n != null && !a.ambient) dropStale(a);
        var wait = 0;
        if (a.e.agent === 'with' && (modeName === 'race' || modeName === 'ask')) {
          // the first answer from the brain of its kind in a run holds its words on screen for READ_MS
          if (a.firstKind && modeName === 'race' && !firstSeen[a.firstKind]) {
            firstSeen[a.firstKind] = true;
            a.readFrom = reduced ? 160 : 760;
            a.dur = Math.max(a.dur, a.readFrom + READ_MS + 260);
          }
          if (a.readFrom != null) {
            // a set-aside waits until the one being read has had its time; then it gets its own
            if (a.queue) wait = Math.max(0, readUntil - (a.t0 + a.readFrom - READ_RISE));
            a.t0 += wait;
            readUntil = Math.max(readUntil, a.t0 + a.readFrom + READ_MS);
          }
        }
        anims.push(a);
        a.safety = setTimeout(function () { if (a.resolve) { var r = a.resolve; a.resolve = null; if (!options._now) applyEnd(a); r(); } }, wait + a.dur + 500);
        updateSharpTargets(false);
      });
    }
    function dropStale(a) {
      var now = nowFn(), dropped = false;
      anims.slice().forEach(function (b) {
        if (b === a || b.ambient || b.e.agent !== 'with' || b.e.n == null || b.e.n === a.e.n) return;
        if (b.t0 > now) { finishAnim(b, true); dropped = true; } else { b.dur = Math.min(b.dur, now - b.t0 + 200); dropped = true; }
      });
      if (!dropped) return;
      readUntil = now;
      anims.forEach(function (b) { if (b.e.agent === 'with' && b.readFrom != null) readUntil = Math.max(readUntil, Math.min(b.t0 + b.readFrom + READ_MS, now + READ_MS)); });
    }
    function countWrongState(a) {
      var e = a.e;
      if (a.wsCounted || !e || e.agent !== 'with') return;
      // a recorded step says its outcome: only not_reused counts; an event without one counts by its type
      if (e.outcome != null ? e.outcome !== 'not_reused' : e.type !== 'wrong_state') return;
      a.wsCounted = true; marks.ws = (marks.ws || 0) + 1;
    }
    function wallKey(r1, r2) { return Math.min(r1, r2) + ':' + Math.max(r1, r2); }
    function applyEnd(a) {
      var e = a.e;
      e.learnedIds.forEach(function (id) { visible[id] = true; a.landed[id] = true; });
      if (a.flared) e.factIds.forEach(function (id) { if (a.flared[id]) return; a.flared[id] = 1; var f = factById[id]; if (f) f.uses = (f.uses || 0) + 1; });
      if (a.mark && !a.marked) {
        a.marked = true;
        var k = wallKey(a.mark.r1, a.mark.r2), m = marks.walls[k];
        if (!m) m = marks.walls[k] = { r1: a.mark.r1, r2: a.mark.r2, X: a.mark.X, count: 0, ghost: !!(states[a.mark.r1] && states[a.mark.r1].ghost) };
        m.count++; m.X = a.mark.X; m.t = nowFn();
      }
      // the "N set aside" label counts only the moments where the set-aside changed the answer (outcome
      // not_reused), each once, whether or not its crossing could be drawn
      countWrongState(a);
      if (a.siteHit != null && !a.siteMarked) { a.siteMarked = true; var sm = marks.sites[a.siteHit] || (marks.sites[a.siteHit] = { w: 0, o: 0 }); sm[e.agent === 'with' ? 'w' : 'o']++; }
      if (a.refuseHold) e.setAsideIds.forEach(function (id) { refusedUntil[id] = Math.max(refusedUntil[id] || 0, nowFn() + 2500); });
      updateSharpTargets(false); updateAria();
    }
    function finishAnim(a, immediate) {
      clearTimeout(a.safety);
      var i = anims.indexOf(a); if (i >= 0) anims.splice(i, 1);
      applyEnd(a);
      if (a.resolve) { var r = a.resolve; a.resolve = null; r(); }
      if (ambientRun && !anims.length) ambientNext();
    }
    function siteFor(domain, agentW, n, salt) {
      var ci = domain != null ? siteOf[domain] : null;
      if (ci != null) {
        var w = webWorld(ci), s = proj(w, {}), fac = webFacing(w);
        var cbk = coreBox(), bck = brainScreen(), overCore = Math.hypot((s.x - cbk.x) / Math.max(8, (cbk.right - cbk.left) / 2), (s.y - cbk.y) / Math.max(8, (cbk.bottom - cbk.top) / 2)) < 1.12;
        if (Math.hypot((s.x - bck.x) / bck.rx, (s.y - bck.y) / bck.ry) < 1.06) overCore = true;
        if (!overCore && s.x > W * 0.04 && s.x < W * 0.96 && s.y > H * 0.04 && s.y < H * 0.96 && Math.abs(fac) < 0.45) return ci;
      }
      ci = pickClump(agentW, n, salt + (domain || ''));
      if (domain != null) siteOf[domain] = ci;
      return ci;
    }

    // Each anim has update(t, F) that draws its moment t (ms since start) into the frame F.
    function buildAnim(e) {
      var a = { e: e, landed: {}, pending: e.learnedIds.slice(), dur: 1000, refuseHold: e.setAsideIds.length > 0, flared: {} };
      var T = e.T, R = stateIndex(e.stateId);
      var w = e.agent === 'with';
      if (!ready || !docks) { a.update = function () { }; return a; }
      var dock = docks.w.p, agentL = docks.w.agent;
      var lead = mkPath([agentL, dock]);
      var surf = {};
      function sp(id) { var f = factById[id]; return surf[id] || (surf[id] = surfacePath(dock, f.p, 0.016)); }
      var clump = -1;
      var domain = null;
      if (w && e.learnedIds.length) { var lf = factById[e.learnedIds[0]]; domain = lf && lf.source && lf.source.domain ? String(lf.source.domain) : null; }
      function getClump(now) { if (clump < 0) clump = siteFor(domain, agentWorld(e.agent, now), e.n, e.agent); return clump; }
      var askedLabel = R >= 0 && states[R] ? (states[R].label || states[R].id) : stateName(e.stateId || '');

      var sa = null;  // set-aside geometry
      function prepareSetAside() {
        if (sa || R < 0 || !e.setAsideIds.length) return;
        var other = factById[e.setAsideIds[0]];
        var c = crossingInfo(R, other);
        if (!c) return;
        var p0 = surfacePath(dock, c.entry, 0.016), p2 = surfacePath(c.entry, c.X, 0.016);
        var full = joinPaths(p0, p2);
        var otherLabel = (states[other.region] && states[other.region].label) || other.stateId;
        sa = { c: c, path: full, inside: p0.L / full.L, other: other, tag: otherLabel + ' rule set aside' };
        a.mark = { r1: R, r2: c.other, X: c.X };
      }
      // what just happened, in a few words beside the fact it happened at (1.3.0): "Texas · from the brain",
      // "Filed 2 facts"; the set-aside one is the refusal's own tag ("Texas rule set aside" on a Florida question)
      var brainWords = (askedLabel ? askedLabel + ' · ' : '') + 'from the brain' + (w && e.factIds.length >= 2 && e.type === 'assembled' ? ', ' + Math.min(e.factIds.length, 4) + ' facts' : '');
      var filedWords = 'Filed ' + e.learnedIds.length + ' fact' + (e.learnedIds.length === 1 ? '' : 's');
      function cap(F, key, text, factId, t, from, to, tone) {
        if (!w || t < from || t > to || factId == null) return;
        var k = Math.min(sstep(from, from + 160, t), 1 - sstep(to - 260, to, t));
        if (k > 0.01) F.caps.push({ key: e.agent + key, text: text, fact: factId, a: k, tone: tone || '', prio: a.readFrom != null });
      }
      // the asked state's region lights from the fact outward
      function regionPulse(F, t, from, factId) {
        var f = factById[factId], x = (t - from) / 700;
        if (!f || f.region < 0 || x < 0 || x > 1 || (F.trace && F.trace.amt > 0.5)) return;
        F.trace = { p: f.p, r: f.region, front: easeOut(x) * 2.4, amt: 0.85 * (1 - x) };
      }

      if (reduced) {
        a.dur = e.type === 'wrong_state' || e.setAsideIds.length ? 150 + READ_MS + 150 : e.factIds.length || e.learnedIds.length ? 1600 : 600;
        if (w && (e.type === 'wrong_state' || e.setAsideIds.length)) { a.readFrom = 150; a.queue = true; }
        if (w && (e.type === 'memory' || e.type === 'assembled') && e.factIds.length) a.firstKind = e.type === 'assembled' && e.factIds.length > 1 ? 'assembled' : 'memory';
        if (e.setAsideIds.length) prepareSetAside();
        a.update = function (t, F) {
          var k = Math.min(sstep(0, 150, t), 1 - sstep(a.dur - 150, a.dur, t));
          F.ping[e.agent] = Math.max(F.ping[e.agent] || 0, k * 0.5);
          e.factIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].flare = k; });
          e.learnedIds.forEach(function (id) { if (t > 150) { land(id, 150, t, F); } });
          if (e.factIds.length && e.type !== 'partial') cap(F, 'b', brainWords, e.factIds[0], t, 0, a.dur);
          if (e.learnedIds.length) cap(F, 'f', filedWords, e.learnedIds[0], t, 150, a.dur);
          if (sa) {
            // the strongest set-aside on screen keeps the shared slots (see 'wrong_state')
            if (!F.wall || k >= F.wall.amt) F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: 1, amt: k };
            if (!F.refuseLead || k >= F.refuseLead.a) F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: k, text: sa.tag };
            if (!F.warn || k * 0.9 >= F.warn.a) F.warn = { r: sa.c.other, a: k * 0.9 };
            e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; });
          }
        };
        return a;
      }

      function ping(t, F, at) { var x = (t - (at || 0)) / 220; if (x >= 0 && x <= 1) F.ping[e.agent] = Math.max(F.ping[e.agent] || 0, Math.sin(Math.PI * x)); }
      function qtag(t, F) { if (e.n != null && t < 1200) F.tags.push({ key: 'q' + e.agent, text: 'Q' + e.n, at: e.agent, cls: w ? 'q' : 'qo', a: 1 - sstep(900, 1200, t) }); }
      function pulse(path, space, u, F, color, opts) {
        F.paths.push({ path: path, space: space, u: u, tail: (opts && opts.tail) || 0.3, color: color || 'accent', head: (opts && opts.head) || 2.6, w: (opts && opts.w) || 1.75, squash: opts && opts.squash, a: opts && opts.a != null ? opts.a : 1, trail: (opts && opts.trail) || 0 });
      }
      function land(id, at, t, F) {
        if (t < at) return;
        var f = factById[id];
        if (!a.landed[id]) {
          a.landed[id] = true;
          if (f) { f.landedAt = nowFn() - (t - at); f.fromClump = clump >= 0 && e.viaWeb ? clump : null; if (f.region >= 0) regionGlow[f.region] = f.landedAt; }
        }
        visible[id] = true;
        var x = (t - at) / 700;
        if (x <= 1) F.rings.push({ id: id, r: lerp(4, 28, easeOut(x)) / 2, a: 1 - easeOut(x), color: 'accent' });
      }
      function leadLit(t, F, from, to) { if (t >= from && t <= to) F.leadLit = Math.max(F.leadLit || 0, Math.sin(Math.PI * (t - from) / (to - from))); }
      // a fact used again: a 600 ms flare, a ring that opens from 6 to 22 px, and its name with "reused"
      function flare(id, t, F, from) {
        var x = (t - from) / 600; if (x < 0) return;
        F.fx[id] = F.fx[id] || {};
        if (!a.flared[id]) { a.flared[id] = 1; var f = factById[id]; if (f) f.uses = (f.uses || 0) + 1; delete refusedUntil[id]; }
        F.fx[id].flare = Math.max(F.fx[id].flare || 0, x <= 1 ? Math.sin(Math.PI * Math.min(1, x * 1.6)) * (1 - 0.3 * x) : 0);
        if (x <= 1) F.rings.push({ id: id, r: lerp(6, 22, easeOut(x)), a: 0.9 * (1 - easeOut(x)), color: 'accent' });
        if (x > 1) F.fx[id].settle = 1;
      }
      // a trip to the open web and back; returns the time the carried point is back at the agent
      function webTrip(t, F, start, Tout, Tback, opts) {
        opts = opts || {};
        var now = nowFn() - (t - start) + Math.max(0, t - start);
        if (t < start) return;
        var aw = agentWorld(e.agent, nowFn()), ci = getClump(now), cw = webWorld(ci);
        var reach = opts.half ? 0.5 : 1;
        var colr = w ? 'trip' : 'other';
        if (t < start + Tout) {
          var u = (t - start) / Tout;
          var out = arcPoints(aw, cw, 0, reach);
          pulse(out, 'world', easeInOut(u), F, colr, { tail: 0.4 * out.L, head: 2.4, trail: 0.22 });
          if (!opts.half) F.sites.push({ p: cw, color: colr, a: sstep(0.6, 1, u) });
        } else if (t < start + Tout + Tback) {
          var u2 = (t - start - Tout) / Tback;
          if (!opts.half) {
            a.siteHit = ci;
            var lx = (t - start - Tout) / 300; if (lx <= 1) setLit(F, ci, 1 - lx);
            var la = (t - start - Tout) / 1200;
            if (domain && la <= 1) F.siteLabels.push({ ci: ci, text: domain, a: 1 - sstep(0.75, 1, la) });
          }
          var back = arcPoints(cw, aw, 0.04, 1);
          if (opts.half) back = mkPath(arcPoints(aw, cw, 0.04, 0.5).pts.slice().reverse());
          if (!opts.half) {
            var outP = arcPoints(aw, cw, 0, 1);
            F.trails.push({ path: outP, color: colr, a: 0.14 * (1 - u2) });
            F.sites.push({ p: cw, color: colr, a: 1 - sstep(0.3, 0.8, u2) });
          }
          pulse(back, 'world', easeInOut(u2), F, colr, { tail: 0.4 * back.L, head: 3, carry: true, trail: 0.16 });
        }
      }
      function setLit(F, ci, amt) {
        if (F.lit.length < 2) F.lit.push([ci, amt]);
      }
      function dissolve(t, F, at) {
        var x = (t - at) / 700; if (x < 0 || x > 1) return;
        F.dust.push({ agent: e.agent, x: x, color: w ? 'trip' : 'other' });
      }
      // carried point: down the lead, then over the surface to each learned fact, landing
      function carryIn(t, F, at, ids, region) {
        if (t < at) return;
        var tl = t - at;
        if (tl < 250) pulse(lead, 'local', easeInOut(tl / 250), F, 'accent', { tail: 0.25, head: 3 });
        else if (tl < 600) {
          ids.forEach(function (id) { pulse(sp(id), 'local', easeInOut((tl - 250) / 350), F, 'accent', { tail: 0.25, head: 3 }); });
        }
        ids.forEach(function (id) { land(id, at + 600, t, F); });
        if (ids.length) { cap(F, 'f', filedWords, ids[0], t, at + 600, at + 2100, ''); regionPulse(F, t, at + 600, ids[0]); }
      }
      // a short refusal for a step whose lookalike was set aside along the way
      function quickWall(t, F, from) {
        if (!sa || t < from) return;
        // fully shown for READ_MS, like a set-aside of its own (1.3.1; it was about 1 s)
        var k = sstep(from, from + 120, t) * (1 - sstep(from + 120 + READ_MS, from + 420 + READ_MS, t));
        if (k <= 0) return;
        // the strongest set-aside on screen keeps the shared slots (see 'wrong_state')
        if (!F.wall || k >= F.wall.amt) F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: easeOut((t - from) / 220), amt: k };
        if (!F.refuseLead || k >= F.refuseLead.a) F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: k, text: sa.tag };
        if (!F.warn || 0.5 * k >= F.warn.a) F.warn = { r: sa.c.other, a: 0.5 * k };
        e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; });
      }

      switch (e.type) {
        case 'memory':
        case 'assembled': {
          var ids = e.factIds.slice(0, 4), multi = e.type === 'assembled' && ids.length > 1;
          if (e.setAsideIds.length) prepareSetAside();
          a.dur = sa ? 420 + 420 + READ_MS : 1900;
          if (w && sa) { a.readFrom = 540; a.queue = true; }
          if (w) a.firstKind = multi ? 'assembled' : 'memory';
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (t >= 400 && t < 620) ids.forEach(function (id) { pulse(sp(id), 'local', easeInOut((t - 400) / 220), F); });
            ids.forEach(function (id) { flare(id, t, F, 620); });
            if (ids.length) { regionPulse(F, t, 620, ids[0]); cap(F, 'b', brainWords, ids[0], t, 600, a.dur); }
            if (multi && t >= 620) {
              var ch = surf['ch'] || (surf['ch'] = surfacePath(factById[ids[0]].p, factById[ids[1]].p, 0.016));
              var u = clamp((t - 620) / 200, 0, 1);
              F.chords.push({ path: ch, u: u, a: 1 - sstep(900, 1100, t) });
            }
            if (multi && t >= 820 && t < 960) ids.forEach(function (id) { pulse(mkPath(sp(id).pts.slice().reverse()), 'local', (t - 820) / 140, F); });
            leadLit(t, F, multi ? 960 : 760, multi ? 1100 : 900);
            quickWall(t, F, 420);
          };
          break;
        }
        case 'partial': {
          var known = e.factIds.slice(0, 1), model = e.gap === 'model';
          var trip = 0.6 * T;
          a.dur = Math.max(900, 220 + trip + 600 + 1500);
          if (e.setAsideIds.length) prepareSetAside();
          if (w && sa) { a.readFrom = 540; a.queue = true; a.dur = Math.max(a.dur, 420 + 420 + READ_MS); }
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (t >= 400 && t < 620) known.forEach(function (id) { pulse(sp(id), 'local', easeInOut((t - 400) / 220), F); });
            known.forEach(function (id) { flare(id, t, F, 620); });
            if (known.length) { regionPulse(F, t, 620, known[0]); cap(F, 'b', (askedLabel ? askedLabel + ' · ' : '') + 'half from the brain', known[0], t, 600, 220 + trip); }
            leadLit(t, F, 760, 900);
            webTrip(t, F, 220, trip / 2, trip / 2, { half: model });
            carryIn(t, F, 220 + trip, e.learnedIds, R);
            quickWall(t, F, 420);
          };
          break;
        }
        case 'fresh': {
          a.dur = T + 700 + 220;
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (w) F.leadDim = Math.min(F.leadDim == null ? 1 : F.leadDim, lerp(1, 0.3, Math.min(sstep(0, 200, t), 1 - sstep(a.dur - 200, a.dur, t))));
            webTrip(t, F, 220, T / 2, T / 2, {});
            dissolve(t, F, 220 + T);
          };
          break;
        }
        case 'wrong_state': {
          // the trust moment, about 3.3 s before any trip to the web:
          // the match is over there (tinted), the signal runs inside the asked state, hits the shared border,
          // a wall rises along all of it, the signal is turned back, and a leader names what was set aside.
          // The leader is fully shown from 1.2 s to 3.05 s, long enough to read while a run plays.
          prepareSetAside();
          var hasWeb = e.learnedIds.length > 0;
          var tw = 0.45 * T, W0 = 3300;
          a.dur = W0 + (hasWeb ? tw * 2 + 600 + 1500 : 500);
          // the leader is fully shown from 1.2 s; it is read for at least READ_MS (it holds to 3.05 s)
          if (w && sa) { a.readFrom = 1200; a.queue = true; }
          if (sa && (modeName === 'race' || modeName === 'ask') && !drag) spinToFace(faceFor(R, vlerp(sa.c.X, sa.other.p, 0.5)), 600, true);
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (!sa) {
              if (hasWeb) { webTrip(t, F, W0, tw, tw, { half: false }); carryIn(t, F, W0 + 2 * tw, e.learnedIds, R); }
              return;
            }
            // two set-asides close together share these slots: the stronger one shows, so a moment
            // that has faded never blanks the newer one's wall, amber state or label
            F.hideWithout = F.hideWithout || t < W0;
            if (sa.c.X[1] > 0.25) F.pitch = Math.max(F.pitch || 0, 14 * DEG * Math.min(sstep(0, 600, t), 1 - sstep(W0, W0 + 600, t)));
            var hold = 1 - sstep(W0 - 250, W0, t);
            var warnA = (0.75 + 0.25 * Math.sin(Math.PI * clamp((t - 400) / 700, 0, 1))) * sstep(400, 700, t) * hold;
            if (!F.warn || warnA >= F.warn.a) F.warn = { r: sa.c.other, a: warnA };
            e.setAsideIds.forEach(function (id) {
              F.fx[id] = F.fx[id] || {};
              if (t >= 300 && t < 900) F.fx[id].pre = sstep(300, 500, t);
              if (t >= 900) F.fx[id].refused = 1;
            });
            F.focusR = R;
            if (t >= 400 && t < 900) pulse(sa.path, 'local', easeInOut((t - 400) / 500) * 0.999, F, 'accent', { tail: 0.22, head: 3 });
            if (t >= 400) F.chords.push({ path: sa.path, u: Math.min(1, easeInOut((t - 400) / 500)), a: 0.3 * hold });
            if (t >= 900 && t < 1500) {
              var b = (t - 900) / 600, sq = t < 990 ? (t - 900) / 90 : 0;
              var back = 1 - 0.35 * easeOut(clamp((t - 990) / 510, 0, 1));
              pulse(sa.path, 'local', back, F, 'refuse', { tail: 0.16 * sa.path.L, head: 3.2, squash: sq, a: 1 - sstep(0.75, 1, b), w: 2 });
            }
            if (t >= 880) {
              var wallA = sstep(880, 960, t) * hold, leadA = sstep(1000, 1200, t) * hold;
              if (!F.wall || wallA >= F.wall.amt) F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: easeOut((t - 900) / 220), amt: wallA };
              if (!F.refuseLead || leadA >= F.refuseLead.a) F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: leadA, text: sa.tag };
            }
            if (t >= 900 && t < 1500) F.outline = { r: R, a: Math.sin(Math.PI * clamp((t - 900) / 600, 0, 1)) };
            if (t >= 880 && t < 1700) F.impact = { X: sa.c.X, u: (t - 880) / 820 };
            var tk = (t - 900) / 300;
            if (tk >= 0 && tk <= 1.6) F.trace = { p: sa.c.X, r: R, front: easeOut(Math.min(1, tk)) * 2.4, amt: 1 - sstep(1.0, 1.6, tk) };
            if (t >= W0 && !a.marked) applyMark();
            if (hasWeb) { webTrip(t, F, W0, tw, tw, {}); carryIn(t, F, W0 + 2 * tw, e.learnedIds, R); }
          };
          break;
        }
        default: { // web
          if (!w) {
            a.dur = T + 220 + 700;
            a.update = function (t, F) { ping(t, F); qtag(t, F); webTrip(t, F, 220, T / 2, T / 2, {}); dissolve(t, F, 220 + T); };
            break;
          }
          var tw2 = 0.45 * T, via = e.viaWeb;
          var hasLearn = e.learnedIds.length > 0;
          a.dur = 700 + 2 * tw2 + (hasLearn ? 600 + 1500 : 700);
          if (e.setAsideIds.length) prepareSetAside();
          if (w && sa) { a.readFrom = 540; a.queue = true; a.dur = Math.max(a.dur, 420 + 420 + READ_MS); }
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (t >= 400 && t < 700 && R >= 0) {
              F.scan = { r: R, p: nearestInRegion(R, dock), u: (t - 400) / 300 };
            }
            webTrip(t, F, 700, tw2, tw2, { half: !via });
            if (hasLearn) carryIn(t, F, 700 + 2 * tw2, e.learnedIds, R);
            else dissolve(t, F, 700 + 2 * tw2);
            quickWall(t, F, 420);
          };
        }
      }
      function applyMark() {
        if (!a.mark || a.marked) return;
        a.marked = true;
        var k = wallKey(a.mark.r1, a.mark.r2), m = marks.walls[k];
        if (!m) m = marks.walls[k] = { r1: a.mark.r1, r2: a.mark.r2, X: a.mark.X, count: 0, ghost: !!(states[a.mark.r1] && states[a.mark.r1].ghost) };
        m.count++; m.X = a.mark.X; m.t = nowFn();
        countWrongState(a);
      }
      return a;
    }
    var nirCache = {};
    function nearestInRegion(r, p) {
      var key = r + ':' + p.join(',');
      if (nirCache[key]) return nirCache[key];
      var info = reg.info[r], P = cloud.pos, best = info.c, bd = 1e9;
      info.pts.forEach(function (j) { var d = Math.hypot(P[j * 3] - p[0], P[j * 3 + 1] - p[1], P[j * 3 + 2] - p[2]); if (d < bd) { bd = d; best = ptOf(j); } });
      return (nirCache[key] = best);
    }

    // ---------------- frame
    function isPaused() { return userPaused || hidden || offscreen || destroyed; }
    function followPointer(dt) {
      var want = modeName === 'opening' && !reduced && !options._now ? 1 : 0;
      att.fx += (want - att.fx) * (1 - Math.exp(-dt / 500));
      var live = want && att.on && pointer.type !== 'touch' && !drag;
      var nx = live ? clamp((att.x - W / 2) / (W / 2), -1.3, 1.3) : 0, ny = live ? clamp((att.y - H / 2) / (H / 2), -1.3, 1.3) : 0;
      var k = 1 - Math.exp(-dt / 520);
      att.ex += (nx - att.ex) * k; att.ey += (ny - att.ey) * k;
      var near = live && att.x > -30 && att.y > -30 && att.x < W + 30 && att.y < H + 30;
      att.la += ((near ? 1 : 0) - att.la) * (1 - Math.exp(-dt / 240));
      if (!att.seen && att.on) { att.lx = att.x; att.ly = att.y; att.seen = true; }
      var kl = 1 - Math.exp(-dt / 90); att.lx += (att.x - att.lx) * kl; att.ly += (att.y - att.ly) * kl;
    }
    function loop() {
      raf = 0;
      if (isPaused()) return;
      raf = requestAnimationFrame(function () { raf = 0; frame(); loop(); });
    }
    function frame() {
      if (!ready || destroyed) return;
      var pf0 = performance.now();
      frameNo++;
      var now = nowFn();
      var dt = clamp(now - (lastFrame || now), 0, 50); lastFrame = now;
      if (!options._now) trackPerf(dt);
      // a turn an event asked for while a moment was being read: now it may happen
      if (heldSpin && now >= readUntil) { var hs = heldSpin; heldSpin = null; if (!drag) spinToFace(hs.p, hs.dur); }
      // spin: tween, inertia, idle turn
      if (spinTween) {
        var e = easeInOut((now - spinTween.t0) / spinTween.dur);
        spin = lerp(spinTween.from, spinTween.to, e);
        if (e >= 1) spinTween = null;
      } else if (!drag) {
        if (Math.abs(spinVel) > 1e-5) { spin += spinVel * dt; spinVel *= Math.pow(0.92, dt / 16.7); }
        if (Math.abs(ecoVel) > 1e-6) { ecoYaw = clamp(ecoYaw + ecoVel * dt, -0.5, 0.5); ecoVel *= Math.pow(0.92, dt / 16.7); }
        if (modeName === 'ecosystem' && now - lastInteract > 4000) { var back = 1 - Math.exp(-dt / 1400); ecoYaw -= ecoYaw * back; pitchOff -= pitchOff * back; }
        // a slow idle turn; it holds still while the viewer points at a state or has one open
        var idleWanted = !reduced && (modeName === 'hero' || modeName === 'rest') && now - lastInteract > 2500 && !hoverItem && pointed == null;
        idleAmt = idleWanted ? Math.min(1, idleAmt + dt / 1200) : Math.max(0, idleAmt - dt / 300);
        spin += (modeName === 'hero' ? 0.09 : 0.06) / 1000 * dt * easeInOut(idleAmt);
        if (modeName === 'opening') {
          // the opening sways slowly around a three-quarter side view, the way a brain reads best; a drag turns
          // it freely, and it drifts back a few seconds after the viewer lets go
          var calm = now - lastInteract > 2500 && !hoverItem && pointed == null;
          openAmt = calm ? Math.min(1, openAmt + dt / 1600) : 0;
          if (calm) {
            var wantO = cam.yaw + (OPEN_FACE + (reduced ? 0 : 20 * Math.sin(now / 7000))) * DEG, dO = Math.atan2(Math.sin(wantO - spin), Math.cos(wantO - spin));
            spin += dO * (reduced || options._now ? 1 : (1 - Math.exp(-dt / 1400)) * easeInOut(openAmt));
            if (now - lastInteract > 4000) pitchOff -= pitchOff * (1 - Math.exp(-dt / 1400));
          }
        }
        if (modeName === 'ecosystem' && cam.eco > 0.01) {
          var want = (ECO.face[0] + (reduced ? 0 : 10 * Math.sin(now / 8000))) * DEG, dd = want - spin;
          dd = Math.atan2(Math.sin(dd), Math.cos(dd));
          spin += dd * (options._now ? 1 : 1 - Math.exp(-dt / 900)) * cam.eco;
        }
      }
      heroAmt = modeName === 'hero' ? (modeT0 < -1e8 ? 1 : clamp((now - modeT0) / 400, 0, 1)) : (prevMode === 'hero' ? 1 - clamp((now - modeT0) / 400, 0, 1) : 0);
      followPointer(dt);
      updateCamera(now);
      borderMix = clamp((now - borderT0) / 600, 0, 1);
      var ease = 1 - Math.exp(-dt / 260);
      for (var i = 0; i < 64; i++) sharpCur[i] += (sharpTarget[i] - sharpCur[i]) * ease;
      // highlight: every part moves from where it was to its new weight, and the picked part to its boost
      var hk = easeInOut(clamp((now - hlT0) / (reduced ? 200 : 650), 0, 1));
      PARTS.forEach(function (p) {
        var w = hlPart == null || hlPart === p ? 1 : HL_DIM[hlPart][p];
        hlW[p] = lerp(hlFrom.w[p], w, hk); hlB[p] = lerp(hlFrom.b[p], hlPart === p ? 1 : 0, hk);
      });

      // run animations
      var F = { ping: {}, paths: [], rings: [], fx: {}, tags: [], lit: [], dust: [], chords: [], trails: [], sites: [], siteLabels: [], caps: [],
        wall: null, scan: null, trace: null, warn: null, outline: null, refuseLead: null, hideWithout: false, focusR: -1, leadLit: 0, leadDim: null, pitch: 0 };
      for (var q = anims.length - 1; q >= 0; q--) {
        var an = anims[q], t = now - an.t0;
        if (t >= an.dur) { finishAnim(an); continue; }
        if (t < 0) continue;   // a set-aside waiting its turn
        an.update(t, F);
      }
      if (F.focusR < 0 && ghost && anims.length) F.focusR = ghost.index;
      if (animPitch !== F.pitch) { animPitch = F.pitch; updateCamera(now); }
      silNow = null; silNow = silhouette();
      F.eco = ecoAgents(now, F);
      frameFx = F;
      var open = reduced ? 1 : clamp((now - readyAt) / 900, 0, 1.5);
      var p0 = performance.now();
      if (gl) renderGL(now, F, open); else if (c2) render2D(now, F, open);
      var p1 = performance.now();
      drawOverlay(now, F);
      var p2 = performance.now();
      if (pointer.moved) { pointer.moved = false; doHover(); }
      if (cardItem && cardItem.track) { var ia = stateIndex(cardItem.id), an = ia >= 0 ? regionAnchor(ia) : null; if (an) placeCard(an.x, an.y); }
      timing.render += ((p1 - p0) - timing.render) * 0.1; timing.overlay += ((p2 - p1) - timing.overlay) * 0.1;
      timing.logic += ((p0 - pf0) - timing.logic) * 0.1; timing.frames++;
    }
    var timing = { logic: 0, render: 0, overlay: 0, frames: 0 };
    function trackPerf(dt) {
      if (!gl || options.quality === 'high' || options.quality === 'low') return;
      if (nowFn() - readyAt < 1000 || dt <= 0) return;
      frameTimes.push(dt); if (frameTimes.length < 60) return;
      var s = frameTimes.slice().sort(function (a, b) { return a - b; }), med = s[30];
      frameTimes = [];
      if (med <= 19) return;
      tierStep++;
      if (tierStep === 1 && gl.pr > 1) { gl.pr = 1; gl.renderer.setPixelRatio(1); gl.renderer.setSize(W, H, false); }
      else if (tierStep <= 2) gl.geo.setDrawRange(0, Math.round(cloud.n * 0.55));
      else if (tierStep === 3) gl.webG.visible = false;
      else gl.uni.uRound.value = 0;
    }
    function shrinkBase() { return clamp(Math.sqrt(H / 700), 0.9, 1.15); }
    function focusOf(F) { return F.focusR >= 0 ? F.focusR : focusRegion; }
    // the state that lights up under the pointer, or the one pointed at from outside
    function litState() { return hoverItem && hoverItem.kind === 'state' ? stateIndex(hoverItem.id) : pointed != null ? stateIndex(pointed) : -1; }
    function ghostAmt(now) { return ghost ? (reduced ? 1 : sstep(0, 300, now - ghost.t0)) : 0; }
    // fade-ins of the opening, by part (ms after the model is ready)
    function introOf(part, now) {
      if (reduced) return 1;
      var at = { core: [250, 900], others: [700, 900], web: [1300, 900] }[part];
      return clamp((now - readyAt - at[0]) / at[1], 0, 1);
    }
    function othersW() { return lerp(hlW.company, 1, 0.5 * hlB.core) * (1 - 0.4 * hlB.company); }

    function renderGL(now, F, open) {
      var u = gl.uni;
      gl.brainG.rotation.y = spin; gl.webG.rotation.y = webSpin();
      gl.camera.position.set(basis.pos[0], basis.pos[1], basis.pos[2]); gl.camera.up.set(0, 1, 0); gl.camera.lookAt(basis.tgt[0], basis.tgt[1], basis.tgt[2]);
      var pr = gl.pr, ce = cam.eco;
      var bc = brainScreen();
      // your company brain: in the ecosystem it is smaller on screen, so it draws fewer, finer points
      var full = cloud.n * (H < 500 ? Math.min(1, 12000 / cloud.n) : 1) * (tierStep >= 2 ? 0.55 : 1);
      gl.geo.setDrawRange(0, Math.round(full * lerp(1, 0.6, ce * (1 - cam.you))));
      u.uPR.value = pr; u.uBase.value = cam.base * shrinkBase(); u.uRef.value = basis.bd; u.uOpen.value = open; u.uBMix.value = borderMix;
      // the opening breathes: your company brain brightens and settles about every five seconds
      var breathe = att.fx * (0.5 + 0.5 * Math.sin(now / 820));
      u.uGain.value = 1.5 * (cam.gain || 1) * (1 + 0.08 * breathe); u.uBase.value *= 1 + 0.04 * breathe;
      u.uHoverK.value = att.fx; u.uVP.value.set(W, H);
      u.uLight.value.set(att.lx, H - att.ly, Math.max(70, Math.min(W, H) * 0.15), att.la * att.fx);
      u.uAlpha.value = hlW.company * (1 + 0.3 * hlB.company);
      for (var i = 0; i < 64; i++) u.uSharp.value[i] = 0.55 + 0.45 * sharpCur[i];
      u.uFocus.value = focusOf(F); u.uFocusN.value = F.warn && F.warn.a > 0.05 ? 0.7 : 0; u.uHover.value = litState();
      u.uWarn.value.set(F.warn ? F.warn.r : -9, F.warn ? F.warn.a : 0);
      u.uGhost.value.set(ghost ? ghost.index : -9, ghostAmt(now));
      u.uCut.value = 0;
      if (F.wall) { u.uWall.value.set(F.wall.X[0], F.wall.X[1], F.wall.X[2], F.wall.amt * 0.6); u.uWallR.value.set(F.wall.r1, F.wall.r2); } else u.uWall.value.w = 0;
      if (F.scan) { u.uScan.value.set(F.scan.p[0], F.scan.p[1], F.scan.p[2], F.scan.u); u.uScanR.value = F.scan.r; } else u.uScan.value.w = -1;
      if (F.trace) { u.uTrace.value.set(F.trace.p[0], F.trace.p[1], F.trace.p[2], F.trace.front); u.uTraceRA.value.set(F.trace.r, F.trace.amt); } else u.uTraceRA.value.y = 0;
      // the core brain: always there, calm; brighter in the ecosystem, quieter under your brain in the run
      var cd = vdist(basis.pos, coreWorld([0, 0.15, 0]));
      gl.cu.uPR.value = pr; gl.cu.uRef.value = cd; gl.cu.uDepth.value = 0.95 * eco.cs;
      gl.cu.uSize.value = lerp(1.7, 1.55, ce) * shrinkBase() * (1 + 0.25 * hlB.core);
      gl.cu.uAlpha.value = introOf('core', now) * lerp(coreQuiet(), 0.62, ce) * lerp(1, 0.55, cam.you) * hlW.core * (1 + 0.9 * hlB.core);
      gl.cu.uBC.value.set(bc.x, H - bc.y, bc.rx, bc.ry); gl.cu.uView.value.set(W, H); gl.cu.uMask.value = 1; gl.cu.uMosaic.value = 0.45 + 0.4 * hlB.core;
      // a quiet pulse rises through the core brain's contour lines, one every 5.6 s (the opening only)
      var cyc = (now % 5600) / 5600;
      gl.cu.uWave.value.set(lerp(-0.2, 1.25, cyc), att.fx * 0.85 * sstep(0, 0.08, cyc) * (1 - sstep(0.8, 1, cyc)));
      gl.cu.uLight.value.set(att.lx, H - att.ly, Math.max(90, Math.min(W, H) * 0.2), 0.7 * att.la * att.fx);
      // the other companies: only in the ecosystem
      var oa = ce * introOf('others', now) * 0.66 * othersW();
      gl.opts.visible = oa > 0.003;
      if (gl.opts.visible) {
        var ou = gl.ou;
        for (var c = 1; c < eco.comps.length && c <= 8; c++) {
          var o = eco.comps[c]; ou.uO.value[c - 1].set(o.p[0], o.p[1], o.p[2], o.s); ou.uR.value[c - 1] = compRot(c, now);
        }
        ou.uPR.value = pr; ou.uRef.value = cam.dist; ou.uAlpha.value = oa; ou.uSize.value = 1.7 * shrinkBase();
        ou.uBC.value.set(bc.x, H - bc.y, bc.rx * 0.98, bc.ry * 0.98); ou.uView.value.set(W, H);
      }
      // the open web: the far field
      gl.webG.position.set(basis.wc[0], basis.wc[1], basis.wc[2]);
      gl.wu.uPR.value = pr; gl.wu.uRef.value = cam.dist; gl.wu.uShell.value = cam.shell; gl.wu.uWC.value.set(basis.wc[0], basis.wc[1], basis.wc[2]);
      gl.wu.uFace.value = 0.38 + 0.25 * hlB.web; gl.wu.uBack.value = cam.wring; gl.wu.uSpread.value = lerp(1, 2.4, cam.wring);
      gl.wu.uBC.value.set(bc.x, H - bc.y, bc.rx, bc.ry); gl.wu.uView.value.set(W, H);
      var cbx = coreBox(); gl.wu.uBC2.value.set(cbx.x, H - cbx.y, Math.max(8, (cbx.right - cbx.left) / 2), Math.max(8, (cbx.bottom - cbx.top) / 2));
      gl.wu.uSize.value = lerp(1.8, 2.1, ce) * (1 + 0.35 * hlB.web);
      gl.wu.uAlpha.value = 0.9 * introOf('web', now) * lerp(1, 1.8, ce) * hlW.web * (1 + 1.1 * hlB.web);
      var wcol = col.web.rgb, wk = 0.42 * ce, inkc = col.ink.rgb, tc = col.trip.rgb, tk = 0.45 * hlB.web;
      var wc0 = [lerp(wcol[0], inkc[0], wk), lerp(wcol[1], inkc[1], wk), lerp(wcol[2], inkc[2], wk)];
      gl.wu.uCol.value.set(lerp(wc0[0], tc[0], tk), lerp(wc0[1], tc[1], tk), lerp(wc0[2], tc[2], tk));
      var L = F.lit; gl.wu.uLit.value.set(L[0] ? L[0][0] : -9, L[0] ? L[0][1] : 0, L[1] ? L[1][0] : -9, L[1] ? L[1][1] : 0);
      gl.renderer.render(gl.scene, gl.camera);
    }
    // under your brain during a run, the core stays present but quiet (the run asks your company brain)
    function coreQuiet() { return modeName === 'race' || modeName === 'ask' ? 0.26 : 0.34; }

    // canvas2d version of the same shading: one fill color per region tint, bucketed by opacity
    var c2col = {};
    function sat(c, k) { var g = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; return [clamp(g + (c[0] - g) * k, 0, 1), clamp(g + (c[1] - g) * k, 0, 1), clamp(g + (c[2] - g) * k, 0, 1)]; }
    function c2Color(key, F) {
      var kind = key.charAt(0), r = +key.slice(1);
      var ink = col.ink.rgb, t = tints[r] || ink, c;
      if (kind === 'i') c = ink;
      else if (kind === 'l') c = [1, 1, 1];
      else if (kind === 'r') c = sat(t, 1.3);
      else if (kind === 'f') { var fn = F.warn && F.warn.a > 0.05 ? 0.7 : 0; c = [lerp(Math.min(1, t[0] * 1.12), 0.93, fn), lerp(Math.min(1, t[1] * 1.12), 0.93, fn), lerp(Math.min(1, t[2] * 1.12), 0.93, fn)]; }
      else { var m = 0.78 * (F.warn ? F.warn.a : 0), rf = col.refuse.rgb; c = [lerp(t[0], rf[0], m), lerp(t[1], rf[1], m), lerp(t[2], rf[2], m)]; }
      return 'rgb(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ')';
    }
    function render2D(now, F, open) {
      var ctx = c2.ctx, P = cloud.pos, Nn = cloud.nrm, n = c2.n;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      var B = c2.buckets, i;
      Object.keys(B).forEach(function (k) { B[k].length = 0; });
      var cs = Math.cos(spin), sn = Math.sin(spin), s = {}, base = cam.base * shrinkBase(), gain = cam.gain || 1;
      var fr = focusOf(F), hr = litState(), gA = ghostAmt(now);
      var hlC = hlW.company * (1 + 0.3 * hlB.company);
      n = Math.round(n * lerp(1, 0.7, cam.eco * (1 - cam.you)));
      for (i = 0; i < n; i++) {
        var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        var nx = Nn[i * 3], ny = Nn[i * 3 + 1], nz = Nn[i * 3 + 2];
        var part = cloud.part[i], rg = reg ? reg.region[i] : -1, isC = part === 0 && rg >= 0;
        var sr = isC ? 0.55 + 0.45 * sharpCur[rg] : 1, dm = isC ? 0.6 + 0.4 * sharpCur[rg] : 1;
        var bg = isC ? (1 - sstep(0, 0.035, reg.dB[i])) * borderMix : 0;
        var g = Math.max(cloud.groove[i], 0.55 * bg), lit = 0, lift = 0;
        if (F.wall && bg > 0.2 && (rg === F.wall.r1 || rg === F.wall.r2)) {
          var dw = Math.hypot(x - F.wall.X[0], y - F.wall.X[1], z - F.wall.X[2]);
          lift = F.wall.amt * 0.6 * (1 - sstep(0.12, 0.25, dw)) * bg;
        }
        if (F.trace && bg > 0.2 && rg === F.trace.r) {
          var dtc = Math.hypot(x - F.trace.p[0], y - F.trace.p[1], z - F.trace.p[2]);
          lit = Math.max(lit, (1 - sstep(0, 0.35, dtc - F.trace.front)) * F.trace.amt * bg * 0.6);
        }
        var extra = 0;
        if (F.scan && rg === F.scan.r) {
          var ds = Math.hypot(x - F.scan.p[0], y - F.scan.p[1], z - F.scan.p[2]), xx = (ds - F.scan.u * 1.6) / 0.1;
          var band = Math.exp(-xx * xx) * (1 - F.scan.u * 0.5); extra += band * 0.25 * (0.4 + g); lit = Math.max(lit, band * 0.35);
        }
        var disp = -0.045 * cloud.groove[i] * dm * cloud.deep[i] - 0.045 * bg * dm + 0.010 * cloud.crest[i] + 0.05 * lift;
        var o = clamp((open - i / n * 0.5) / 0.5, 0, 1); o = 1 - Math.pow(1 - o, 3);
        var sc = lerp(1.08, 1, o);
        var px = (x + nx * disp) * sc, py = (y + ny * disp) * sc, pz = (z + nz * disp) * sc;
        var wx = px * cs + pz * sn, wz = -px * sn + pz * cs;
        proj([wx, py, wz], s);
        if (s.x < -4 || s.y < -4 || s.x > W + 4 || s.y > H + 4) continue;
        var al = (part === 0 ? lerp(0.10, 0.80, g) * sr : (part === 1 ? 0.55 * lerp(0.10, 0.80, g) : 0.30) * 0.8) * 1.5 * gain;
        al *= depthFade(s.z);
        var wnx = nx * cs + nz * sn, wnz = -nx * sn + nz * cs;
        var tc = vnorm([basis.pos[0] - wx, basis.pos[1] - py, basis.pos[2] - wz]);
        var f = wnx * tc[0] + ny * tc[1] + wnz * tc[2];
        al *= lerp(0.35, 1, sstep(-0.2, 0.3, f)); al *= 1 + 0.5 * Math.pow(1 - Math.abs(f), 3);
        var ck = 'i0';
        if (isC) { al *= rg % 2 ? 1.18 : 0.82; ck = 'r' + rg; }
        if (gA > 0 && rg === ghost.index) al *= lerp(1, 0.55, gA);
        if (fr >= 0) { if (rg === fr) { ck = 'f' + rg; al *= 1.25; } else al *= 0.55; }
        if (hr >= 0 && rg === hr) { al *= 1.45; if (lit < 0.3) lit = 0.12; }
        if (F.warn && F.warn.a > 0.05 && rg === F.warn.r) { ck = 'w' + rg; al *= 1 + 0.7 * F.warn.a; }
        al = (al + extra + lit * 0.7) * o * hlC;
        // canvas points are sparser: lift their alpha so the shape reads the same
        al = Math.min(1, al * 2.1);
        var lv = Math.min(15, Math.round(al * 15)); if (lv <= 0) continue;
        if (lit > 0.3) ck = 'l0';
        var key = ck + ':' + lv, arr = B[key] || (B[key] = []);
        arr.push(s.x, s.y);
      }
      var sz = clamp(0.85 * base, 1.2, 2.4);
      c2col = {};
      Object.keys(B).forEach(function (key) {
        var arr = B[key]; if (!arr.length) return;
        var p = key.split(':'), alpha = +p[1] / 15;
        var cc = c2col[p[0]] || (c2col[p[0]] = c2Color(p[0], F));
        ctx.globalAlpha = alpha; ctx.fillStyle = cc;
        for (var k = 0; k < arr.length; k += 2) ctx.fillRect(arr[k] - sz / 2, arr[k + 1] - sz / 2, sz, sz);
      });
      ctx.globalAlpha = 1;
      // the core brain: its contour points, bucketed by brightness; hidden where your brain covers it
      var bcs = brainScreen(), ce = cam.eco, CC = cloud.cc, E = eco.E, ksz = eco.cs, cr0 = Math.cos(ECO.coreRot * DEG), sr0 = Math.sin(ECO.coreRot * DEG);
      var coreA = introOf('core', now) * lerp(coreQuiet(), 0.62, ce) * lerp(1, 0.55, cam.you) * hlW.core * (1 + 0.9 * hlB.core) * 1.5;
      var cd0 = vdist(basis.pos, coreWorld([0, 0.15, 0])), dep = 0.95 * eco.cs;
      var CB = {};
      if (coreA > 0.005) {
        for (var ii = 0; ii < c2.coreIdx.length; ii++) {
          i = c2.coreIdx[ii];
          var qx = CC.pos[i * 3] * ksz, qz = CC.pos[i * 3 + 2] * ksz;
          proj([E[0] + qx * cr0 + qz * sr0, E[1] + CC.pos[i * 3 + 1] * ksz, E[2] - qx * sr0 + qz * cr0], s);
          if (s.x < -2 || s.y < -2 || s.x > W + 2 || s.y > H + 2) continue;
          var tz = clamp((s.z - (cd0 - dep)) / (2 * dep), 0, 1);
          var ca = coreA * lerp(1, 0.3, tz) * (0.62 + 0.5 * CC.lev[i]) * lerp(1, 0.62 + 0.76 * CC.shade[i], 0.45 + 0.4 * hlB.core) * sstep(0.86, 1.08, Math.hypot((s.x - bcs.x) / bcs.rx, (s.y - bcs.y) / bcs.ry));
          var cl = Math.min(10, Math.round(ca * 10)); if (cl <= 0) continue;
          (CB[cl] || (CB[cl] = [])).push(s.x, s.y);
        }
        var csz = clamp(1.6 * shrinkBase(), 1.2, 2.2);
        Object.keys(CB).forEach(function (k) {
          var arr = CB[k]; ctx.fillStyle = (+k > 6 ? col.core2 : col.core).s(+k / 10);
          for (var q = 0; q < arr.length; q += 2) ctx.fillRect(arr[q] - csz / 2, arr[q + 1] - csz / 2, csz, csz);
        });
      }
      // the other companies: a few hundred points each, ghosted
      var oa = ce * introOf('others', now) * 0.5 * othersW() * 2.2;
      if (oa > 0.005) {
        var OB = {};
        for (var c = 1; c < eco.comps.length; c++) {
          var o = eco.comps[c], rr = compRot(c, now), rc = Math.cos(rr), rs = Math.sin(rr);
          for (i = 0; i < c2.no; i++) {
            var lx = P[i * 3] * o.s, ly = P[i * 3 + 1] * o.s, lz = P[i * 3 + 2] * o.s;
            proj([o.p[0] + lx * rc + lz * rs, o.p[1] + ly, o.p[2] - lx * rs + lz * rc], s);
            if (s.x < -2 || s.y < -2 || s.x > W + 2 || s.y > H + 2) continue;
            var oA = oa * lerp(0.22, 0.8, cloud.groove[i]) * (cloud.part[i] > 0.5 ? 0.55 : 1);
            var ol = Math.min(10, Math.round(oA * 10)); if (ol <= 0) continue;
            (OB[ol] || (OB[ol] = [])).push(s.x, s.y);
          }
        }
        Object.keys(OB).forEach(function (k) {
          var arr = OB[k]; ctx.fillStyle = col.ghost.s(+k / 10);
          for (var q = 0; q < arr.length; q += 2) ctx.fillRect(arr[q] - 0.8, arr[q + 1] - 0.8, 1.6, 1.6);
        });
      }
      // the open web: the far field
      var wa = 0.9 * introOf('web', now) * lerp(1, 0.8, ce) * hlW.web * (1 + 1.1 * hlB.web);
      if (wa > 0) {
        var ws = webSpin(), wcs = Math.cos(ws), wsn = Math.sin(ws), WC = basis.wc, camN = vnorm(vsub(basis.pos, WC));
        var face = 0.38 + 0.25 * hlB.web, litC = col.trip.rgb;
        for (i = 0; i < c2.nw; i++) {
          var r = cam.shell + web.off[i], spr = lerp(1, 2.4, cam.wring), cx0 = web.ctr[i * 3], cy0 = web.ctr[i * 3 + 1], cz0 = web.ctr[i * 3 + 2];
          var dx = cx0 + (web.pos[i * 3] - cx0) * spr, dy = cy0 + (web.pos[i * 3 + 1] - cy0) * spr, dz = cz0 + (web.pos[i * 3 + 2] - cz0) * spr, dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          dx /= dl; dy /= dl; dz /= dl;
          var wxx = dx * wcs + dz * wsn, wzz = -dx * wsn + dz * wcs;
          var facing = wxx * camN[0] + dy * camN[1] + wzz * camN[2];
          var aa = wa * Math.max(1 - sstep(face * 0.3, face, Math.abs(facing)), cam.wring * 0.55 * sstep(-0.15, -0.55, facing));
          var li = 0; F.lit.forEach(function (L) { if (L[0] === web.clump[i]) li = Math.max(li, L[1]); });
          aa = Math.max(aa, li * 0.8); if (aa < 0.01) continue;
          proj([WC[0] + wxx * r, WC[1] + dy * r, WC[2] + wzz * r], s);
          aa *= sstep(1.0, 1.3, Math.hypot((s.x - bcs.x) / bcs.rx, (s.y - bcs.y) / bcs.ry)); aa = Math.max(aa, li * 0.8);
          if (aa < 0.01) continue;
          ctx.fillStyle = li > 0 ? mixCss(col.web.rgb, litC, li * 0.85, aa) : col.web.s(Math.min(1, aa * 1.6));
          ctx.fillRect(s.x - 0.9, s.y - 0.9, 1.8, 1.8);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---------------- overlay: borders, agents, facts, the wall, arcs, pulses, rings, labels
    var labelPool = {}, labelSeen = {}, placed = [], margin = 8;
    // a label is placed only where it does not collide with one already placed this frame (callers go in
    // priority order); it slides along dir to find room, or hides
    function label(key, text, x, y, a, cls, align, opt) {
      opt = opt || {};
      var L = labelPool[key];
      if (!L) { L = { el: document.createElement('div'), text: null, cls: null, tx: '', op: '', sq: null, c: null }; L.el.style.position = 'absolute'; L.el.style.left = '0'; L.el.style.top = '0'; labelsEl.appendChild(L.el); labelPool[key] = L; }
      // a part's label: a color mark, the title, an optional dashed tag and a second line (all escaped)
      var content = opt.part ? '\u0001' + text + '|' + (opt.sub || '') + '|' + (opt.tag || '') + '|' + (opt.hollow ? 1 : 0) : text;
      if (L.text !== content) {
        if (opt.part) {
          L.el.innerHTML = '<i' + (opt.hollow ? ' class="o"' : '') + '></i>' + esc(text) + (opt.tag ? '<em>' + esc(opt.tag) + '</em>' : '') + (opt.sub ? '<span>' + esc(opt.sub) + '</span>' : '');
        } else L.el.textContent = text;
        L.text = content; L.w = 0;
      }
      var c = 'hb-l ' + (cls || ''); if (L.cls !== c) { L.el.className = c; L.cls = c; L.w = 0; }
      if (opt.sq && L.sq !== opt.sq) { L.el.style.setProperty('--sq', opt.sq); L.sq = opt.sq; }
      if (opt.color && L.c !== opt.color) { L.el.style.setProperty('--c', opt.color); L.c = opt.color; }
      var guess = false;
      if (!L.w) { var ow = L.el.offsetWidth; if (ow) { L.w = ow; L.h = L.el.offsetHeight || 16; } else { guess = true; } }
      var LW = guess ? text.length * 7.5 + 16 : L.w, LH = guess ? 18 : L.h;
      if (a < 0.02) return null;
      labelSeen[key] = 1;
      var lx = align === 'right' ? x - LW : align === 'center' ? x - LW / 2 : x, ly = y - LH / 2;
      var dir = opt.dir || [0, 1], ok = false, tries = opt.force ? 1 : (opt.tries || 9);
      for (var k = 0; k < tries && !ok; k++) {
        var step = k === 0 ? 0 : Math.ceil(k / 2) * 9 * (k % 2 ? 1 : -1);
        if (opt.oneWay && step < 0) continue;
        var tx0 = clamp(lx + dir[0] * step, margin, Math.max(margin, W - LW - margin)), ty0 = clamp(ly + dir[1] * step, 2, Math.max(2, H - LH - 2));
        var hit = false;
        if (!opt.force) for (var q = 0; q < placed.length; q++) {
          var r = placed[q];
          if (tx0 - 4 < r.x + r.w && tx0 + LW + 4 > r.x && ty0 - 3 < r.y + r.h && ty0 + LH + 3 > r.y) { hit = true; break; }
        }
        if (!hit) { ok = true; lx = tx0; ly = ty0; }
      }
      if (!ok) { labelSeen[key] = 0; return null; }
      var tx = 'translate(' + Math.round(lx) + 'px,' + Math.round(ly) + 'px)';
      if (L.tx !== tx) { L.el.style.transform = tx; L.tx = tx; }
      var op = clamp(a, 0, 1).toFixed(2); if (L.op !== op) { L.el.style.opacity = op; L.op = op; }
      var rect = { x: lx, y: ly, w: LW, h: LH };
      placed.push(rect);
      return rect;
    }
    // reserve a screen area (a glyph, a box) so no label lands on it
    function reserve(x, y, w, h) { placed.push({ x: x, y: y, w: w, h: h }); }
    function sweepLabels() {
      Object.keys(labelPool).forEach(function (k) {
        if (!labelSeen[k]) { var L = labelPool[k]; if (L.op !== '0.00') { L.el.style.opacity = '0'; L.op = '0.00'; } }
      });
      labelSeen = {};
    }
    // the cortex's outline on screen, as an ellipse, from a fixed sample of points
    function silhouette() {
      var P = cloud.pos, s = {}, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, step = Math.max(1, Math.floor(cloud.n / 400));
      for (var i = 0; i < cloud.n; i += step) {
        if (cloud.part[i] !== 0) continue;
        proj(toWorld([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), s);
        if (s.x < x0) x0 = s.x; if (s.x > x1) x1 = s.x; if (s.y < y0) y0 = s.y; if (s.y > y1) y1 = s.y;
      }
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, top: y0, bottom: y1, left: x0, right: x1 };
    }
    function edgeOf(sil, dx, dy, pad) {
      var l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      var t = 1 / Math.sqrt((dx / sil.rx) * (dx / sil.rx) + (dy / sil.ry) * (dy / sil.ry));
      return { x: sil.x + dx * (t + pad), y: sil.y + dy * (t + pad), dx: dx, dy: dy };
    }

    // each pair of neighboring states: a crisp dashed contour, firmer as the regions learn
    function borderStyle(r, now, F) {
      var g = regionGlow[r] ? Math.exp(-(now - regionGlow[r]) / 4000) : 0;
      return lerp(0.6, 0.95, sharpCur[r] || 0) + 0.3 * g;
    }
    function revealOf(i, now) {
      if (reduced) return 1;
      var t0 = Math.max(readyAt + 900, borderT0 + 300);
      return clamp((now - t0 - i * 120) / 120, 0, 1);
    }
    function projRun(run, off) {
      var out = [];
      for (var k = 0; k < run.pts.length; k++) {
        var lp = off ? vadd(run.pts[k], vscale(run.nrm[k], off)) : run.pts[k];
        var s = proj(toWorld(lp), {});
        s.f = facingOf(run.pts[k], run.nrm[k]);
        out.push(s);
      }
      return out;
    }
    function strokeRun(ctx, sp, from, to, colorFn, alpha, width, dash, dashOff) {
      ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.lineDashOffset = dashOff || 0;
      var cur = -1, started = false;
      function flush() { if (started) { ctx.stroke(); started = false; } }
      for (var k = Math.max(1, from); k <= to && k < sp.length; k++) {
        var p0 = sp[k - 1], p1 = sp[k], fa = Math.min(p0.f, p1.f);
        if (fa < -0.1) { flush(); cur = -1; continue; }
        var lv = Math.round(alpha * sstep(-0.1, 0.3, fa) * (0.45 + 0.55 * depthFade(p1.z)) * 10) / 10;
        if (lv <= 0) { flush(); cur = -1; continue; }
        if (lv !== cur) { flush(); ctx.strokeStyle = colorFn(lv); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); started = true; cur = lv; }
        ctx.lineTo(p1.x, p1.y);
      }
      flush(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    }
    function nearestIdx(run, X) {
      var bi = 0, bd = 1e9;
      for (var k = 0; k < run.pts.length; k++) { var d = vdist(run.pts[k], X); if (d < bd) { bd = d; bi = k; } }
      return { i: bi, d: bd };
    }
    function drawBorders(ctx, now, F) {
      if (!reg || !reg.borders || !reg.borders.length) return;
      var fr = focusOf(F), gA = ghostAmt(now), march = -(now / 1000) * 6;
      var inkS = col.ink.s;
      reg.borders.forEach(function (b) {
        var rv = Math.max(revealOf(b.a, now), revealOf(b.b, now)); if (rv <= 0) return;
        var al = Math.max(borderStyle(b.a, now, F), borderStyle(b.b, now, F)) * borderMix;
        var isGhost = ghost && (b.a === ghost.index || b.b === ghost.index);
        if (isGhost) al *= gA;
        if (fr >= 0 && b.a !== fr && b.b !== fr) al *= 0.6;
        var asked = fr >= 0 ? (b.a === fr || b.b === fr) : (lastAsked >= 0 && (b.a === lastAsked || b.b === lastAsked));
        var colorFn = asked && fr >= 0 ? function (x) { return 'rgba(255,255,255,' + clamp(x, 0, 1).toFixed(3) + ')'; } : inkS;
        if (asked && fr >= 0) al = Math.max(al, 0.4);
        b.runs.forEach(function (run) {
          var sp = projRun(run, 0), to = Math.round(rv * (sp.length - 1));
          strokeRun(ctx, sp, 1, to, colorFn, al, 1.4, [4, 3], asked && !reduced ? march : 0);
        });
      });
    }
    // the wall: the whole shared border lights in the refusal color, drawn out from the crossing point
    function drawWall(ctx, W0, now) {
      var b = borderOf(reg, W0.r1, W0.r2), refS = col.refuse.s, drawn = false;
      if (b) {
        var near = b.runs.map(function (run) { return nearestIdx(run, W0.X); }), closest = Math.min.apply(null, near.map(function (q) { return q.d; }));
        b.runs.forEach(function (run, ri) {
          // the part of the border the signal hit, not stray pieces of it elsewhere
          if (near[ri].d > Math.max(0.3, closest + 0.05) || run.L < 0.08) return;
          var ni = near[ri], c0 = run.cum[ni.i];
          var reach = Math.max(c0, run.L - c0) * clamp(W0.grow, 0, 1) + 0.001;
          var lo = ni.i, hi = ni.i;
          while (lo > 0 && c0 - run.cum[lo - 1] <= reach) lo--;
          while (hi < run.pts.length - 1 && run.cum[hi + 1] - c0 <= reach) hi++;
          if (hi <= lo) return;
          var g = clamp(W0.grow, 0, 1), sp = projRun(run, 0), top = projRun(run, 0.02 + 0.12 * easeOut(g));
          // the fence: filled between the border and its raised edge where it faces the viewer
          var k, segOpen = false;
          ctx.fillStyle = refS(0.2 * W0.amt);
          for (k = lo; k <= hi; k++) {
            var ok = Math.min(sp[k].f, top[k].f) > -0.1;
            if (ok && !segOpen) { ctx.beginPath(); ctx.moveTo(sp[k].x, sp[k].y); segOpen = { from: k }; }
            if (ok) ctx.lineTo(sp[k].x, sp[k].y);
            if ((!ok || k === hi) && segOpen) {
              var end = ok ? k : k - 1;
              for (var b2 = end; b2 >= segOpen.from; b2--) ctx.lineTo(top[b2].x, top[b2].y);
              ctx.closePath(); ctx.fill(); segOpen = false;
            }
          }
          ctx.lineWidth = 1; ctx.strokeStyle = refS(0.45 * W0.amt);
          for (k = lo; k <= hi; k += 2) {
            if (Math.min(sp[k].f, top[k].f) <= -0.1) continue;
            ctx.beginPath(); ctx.moveTo(sp[k].x, sp[k].y); ctx.lineTo(top[k].x, top[k].y); ctx.stroke();
          }
          ctx.lineCap = 'round';
          strokeRun(ctx, top, lo + 1, hi, refS, W0.amt * 0.85, 1.5);
          strokeRun(ctx, sp, lo + 1, hi, refS, W0.amt, 3);
          ctx.lineCap = 'butt';
          drawn = true;
        });
      }
      if (!drawn) {
        var wl = wallLine({ p: W0.X, r1: W0.r1, r2: W0.r2 });
        if (wl.length > 1) {
          var pts = wl.map(function (q) { return proj(toWorld(q.p), {}); });
          ctx.lineCap = 'round';
          for (var wi = 1; wi < pts.length; wi++) {
            var fade = Math.min(wl[wi].w, wl[wi - 1].w);
            ctx.lineWidth = 2.5; ctx.strokeStyle = refS(W0.amt * fade);
            ctx.beginPath(); ctx.moveTo(pts[wi - 1].x, pts[wi - 1].y); ctx.lineTo(pts[wi].x, pts[wi].y); ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
      }
    }
    // after the refusal: a short refuse-colored tick stays on the wall segment that was hit
    function drawWallMark(ctx, m) {
      var b = borderOf(reg, m.r1, m.r2); if (!b) return null;
      var best = null;
      b.runs.forEach(function (run) {
        var ni = nearestIdx(run, m.X); if (ni.d > 0.15) return;
        var c0 = run.cum[ni.i], lo = ni.i, hi = ni.i;
        while (lo > 0 && c0 - run.cum[lo - 1] <= 0.1) lo--;
        while (hi < run.pts.length - 1 && run.cum[hi + 1] - c0 <= 0.1) hi++;
        // the mark shows through the top of the brain a little: a still of the end must show where a rule was refused
        var sp = projRun(run, 0).map(function (q) { q.f = Math.min(1, q.f + 0.4); return q; });
        ctx.lineCap = 'round'; strokeRun(ctx, sp, lo + 1, hi, col.refuse.s, 0.7, 2.5); ctx.lineCap = 'butt';
        if (!best || ni.d < best.d) best = { d: ni.d, s: sp[ni.i] };
      });
      return best && best.s.f > -0.15 ? best.s : null;
    }

    // ---------------- the ecosystem's agents: an illustration of agents at work (no numbers, no facts)
    // Each agent keeps to a post near your company brain. It asks the brain first (a short trip in and back);
    // now and then it goes out to the open web, comes back and files what it found in the brain.
    // most trips end in the brain; one in four or five goes out to the web and comes back to file what it found
    var EA = [
      { a0: 0.2, r: 1.5, y: 0.72, w: 0.15, off: 0, plan: 'aaaw' },
      { a0: 2.35, r: 1.62, y: 0.06, w: -0.12, off: 2300, plan: 'awaaa' },
      { a0: 4.3, r: 1.44, y: 1.02, w: 0.1, off: 4700, plan: 'aaaaw' }
    ];
    var EA_DUR = { a: 2600, w: 6400 }, eaSite = {}, eaFact = {}, surfGrid = null;
    // the fact on file nearest the brain's surface toward an agent, facing the viewer: an answer from the brain
    // lights a real fact (one choice per trip)
    function factToward(P, key) {
      if (eaFact[key] !== undefined) return eaFact[key];
      var S0 = surfToward(P), best = null, bd = 0.55;
      facts.forEach(function (f) {
        if (!f.p || !visible[f.id] || facingOf(f.p, f.n) < 0.2) return;
        var d = vdist(toWorld(f.p), S0); if (d < bd) { bd = d; best = f; }
      });
      if (Object.keys(eaFact).length > 40) eaFact = {};
      return (eaFact[key] = best ? best.id : null);
    }
    // the outermost cortex point in each of 32 x 16 directions from the brain's center
    function buildSurfGrid() {
      var g = new Int32Array(512).fill(-1), best = new Float32Array(512), P = cloud.pos, C = BRAIN_C;
      for (var j = 0; j < cloud.n; j++) {
        if (cloud.part[j] !== 0) continue;
        var dx = P[j * 3] - C[0], dy = P[j * 3 + 1] - C[1], dz = P[j * 3 + 2] - C[2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        var b = gridBin([dx / l, dy / l, dz / l]);
        if (l > best[b]) { best[b] = l; g[b] = j; }
      }
      surfGrid = g;
    }
    function gridBin(d) {
      var ia = Math.floor((Math.atan2(d[0], d[2]) + Math.PI) / (2 * Math.PI) * 32) & 31;
      var ie = clamp(Math.floor((Math.asin(clamp(d[1], -1, 1)) + Math.PI / 2) / Math.PI * 16), 0, 15);
      return ie * 32 + ia;
    }
    // the point on your brain's surface toward a world point (it turns with the brain)
    function surfToward(wp) {
      var d = rotY(vnorm(vsub(wp, BRAIN_C)), -spin), j = surfGrid ? surfGrid[gridBin(d)] : -1;
      if (j < 0) { d[1] = Math.max(d[1], 0.2); j = nearestCortex(vnorm(d)); }
      return toWorld(vadd(ptOf(j), vscale(nOf(j), 0.015)));
    }
    function eaPost(i, now) {
      var A = EA[i], th = A.a0 + (reduced ? 0 : A.w * now / 1000), rr = A.r * lerp(0.82, 1, cam.eco) * lerp(1, 0.8, cam.you);
      return [Math.sin(th) * rr, A.y * lerp(0.8, 1, cam.eco) * lerp(1, 0.55, cam.you) + (reduced ? 0 : 0.05 * Math.sin(now / 1300 + i * 2)), Math.cos(th) * rr - 0.06];
    }
    function eaSiteFor(i, id, from) {
      var key = i + ':' + id; if (eaSite[key] != null) return eaSite[key];
      var a = proj(from, {}), list = [];
      for (var c = 0; c < web.centers.length; c++) {
        var w = webWorld(c), s = proj(w, {});
        if (s.x < W * 0.07 || s.x > W * 0.93 || s.y < H * 0.07 || s.y > H * 0.9) continue;
        if (!webShows(w)) continue;
        var dd = Math.hypot(s.x - a.x, s.y - a.y) / Math.max(W, H);
        list.push({ c: c, v: -Math.abs(dd - 0.34) - (s.y > H * 0.6 ? 0.15 : 0) });
      }
      list.sort(function (p, q) { return q.v - p.v; });
      var ci = list.length ? list[hashStr('ea' + key) % Math.min(4, list.length)].c : hashStr(key) % web.centers.length;
      var keys = Object.keys(eaSite); if (keys.length > 40) eaSite = {};
      return (eaSite[key] = ci);
    }
    function eaArc(a, b) {
      var d = vdist(a, b), up = [0, 0.22 * d, 0];
      var c1 = vadd(vlerp(a, b, 0.3), up), c2 = vadd(vlerp(a, b, 0.72), vscale(up, 0.55)), pts = [];
      for (var k = 0; k <= 32; k++) {
        var t = k / 32, u = 1 - t;
        pts.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0],
          u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1],
          u * u * u * a[2] + 3 * u * u * t * c1[2] + 3 * u * t * t * c2[2] + t * t * t * b[2]]);
      }
      return mkPath(pts);
    }
    // what each agent is doing at this moment: its position, a moving head with its path, rings, a lit site
    function agentsShown() { return Math.max(cam.eco, hlB.agents, hlB.web); }
    function ecoAgents(now, F) {
      if (!eco || agentsShown() < 0.02 || !web) return null;
      var out = [];
      EA.forEach(function (A, i) {
        var P = eaPost(i, now), plan = A.plan, per = 0, k;
        for (k = 0; k < plan.length; k++) per += EA_DUR[plan[k]];
        var t = reduced ? -1 : now - (readyAt + 1600) + A.off;
        var st = { pos: P, i: i };
        if (t >= 0) {
          var cyc = Math.floor(t / per), tt = t - cyc * per, si = 0;
          while (tt >= EA_DUR[plan[si]]) { tt -= EA_DUR[plan[si]]; si++; }
          var id = cyc * plan.length + si, S;
          if (plan[si] === 'a') {
            var fa = factToward(P, i + ':' + id), fo = fa != null ? factById[fa] : null;
            S = fo ? toWorld(vadd(fo.p, vscale(fo.n, 0.01))) : surfToward(P);
            if (tt < 420) { var go = mkPath([P, S]); st.pos = pathAt(go, easeInOut(tt / 420)); st.path = go; st.u = easeInOut(tt / 420); st.color = 'agents'; }
            else if (tt < 640) { st.pos = S; st.ring = { p: S, r: lerp(3, lerp(13, 19, cam.you), easeOut((tt - 420) / 220)), a: 1 - (tt - 420) / 220, color: 'accent' }; st.touch = 1; }
            else if (tt < 1060) { var bk = mkPath([S, P]); st.pos = pathAt(bk, easeInOut((tt - 640) / 420)); }
            // the fact it found flares, and its state's region pulses
            if (fo && tt >= 420 && tt < 1500) {
              var fx = F.fx[fo.id] || (F.fx[fo.id] = {}), xa = (tt - 420) / 1080;
              fx.flare = Math.max(fx.flare || 0, Math.sin(Math.PI * Math.min(1, xa * 1.6)) * (1 - 0.3 * xa) * agentsShown());
              if (!F.trace && fo.region >= 0) F.trace = { p: fo.p, r: fo.region, front: easeOut(xa) * 2.2, amt: 0.75 * (1 - xa) * agentsShown() };
            }
          } else {
            var ci = eaSiteFor(i, id, P), Wp = webWorld(ci);
            if (tt < 1800) { var out1 = eaArc(P, Wp); st.u = easeInOut(tt / 1800); st.pos = pathAt(out1, st.u); st.path = out1; st.color = 'trip'; }
            else if (tt < 2100) { st.pos = Wp; st.site = ci; setLitE(F, ci, 1); }
            else if (tt < 3900) {
              var back = eaArc(Wp, P); st.u = easeInOut((tt - 2100) / 1800); st.pos = pathAt(back, st.u); st.path = back; st.color = 'trip'; st.carry = true;
              if (tt < 2400) setLitE(F, ci, 1 - (tt - 2100) / 300);
            } else if (tt < 4400) {
              S = surfToward(P); var inn = mkPath([P, S]); st.u = easeInOut((tt - 3900) / 500); st.pos = pathAt(inn, st.u); st.path = inn; st.color = 'file'; st.carry = true;
            } else if (tt < 5200) {
              S = surfToward(P); var x = (tt - 4400) / 800;
              st.ring = { p: S, r: lerp(4, 24, easeOut(x)), a: 1 - easeOut(x), color: 'accent' };
              st.pos = pathAt(mkPath([S, P]), easeInOut(Math.min(1, x * 1.4)));
              st.filed = S;
            }
          }
        }
        out.push(st);
      });
      return out;
    }
    function setLitE(F, ci, amt) { if (F.lit.length < 2) F.lit.push([ci, amt * agentsShown()]); }
    function drawEcoAgents(ctx, now, list) {
      if (!list) return;
      var ce = agentsShown(), wA = hlW.agents, boost = hlB.agents, s = {};
      var accS = col.accent.s, tripS = col.trip.s;
      list.forEach(function (st) {
        var a = ce * wA * (reduced ? 1 : clamp((now - readyAt - 1200) / 600, 0, 1));
        if (a <= 0.01) return;
        if (st.path) {
          var colr = st.color === 'trip' ? tripS : st.color === 'agents' ? col.agents.s : accS;
          if (st.color === 'trip') strokePath(ctx, st.path, 'world', 0, 1, colr, 1.2, a * 0.26, false);
          var hp = proj(pathAt(st.path, st.u), {});
          if (att.fx > 0.02) {
            ctx.save(); ctx.globalCompositeOperation = 'lighter';
            strokePath(ctx, st.path, 'world', Math.max(0, st.u - 0.34), st.u, colr, 7, a * 0.2 * att.fx, true);
            var hrgb = st.color === 'trip' ? col.trip.rgb : st.color === 'agents' ? col.agents.rgb : col.accent.rgb;
            var hg = ctx.createRadialGradient(hp.x, hp.y, 0, hp.x, hp.y, 11);
            hg.addColorStop(0, mixCss(hrgb, [1, 1, 1], 0.5, 0.75 * a * att.fx)); hg.addColorStop(1, mixCss(hrgb, hrgb, 0, 0));
            ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hp.x, hp.y, 11, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
          strokePath(ctx, st.path, 'world', Math.max(0, st.u - 0.45), st.u, colr, 2.4 + boost, a, true);
          ctx.fillStyle = mixCss(st.color === 'trip' ? col.trip.rgb : st.color === 'agents' ? col.agents.rgb : col.accent.rgb, [1, 1, 1], 0.45, a); ctx.beginPath(); ctx.arc(hp.x, hp.y, 2.6, 0, Math.PI * 2); ctx.fill();
        }
        if (st.ring) {
          var rp = proj(st.ring.p, {});
          ctx.lineWidth = 1.4; ctx.strokeStyle = accS(st.ring.a * a); ctx.beginPath(); ctx.arc(rp.x, rp.y, st.ring.r, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = accS(st.ring.a * a); ctx.beginPath(); ctx.arc(rp.x, rp.y, 2.4, 0, Math.PI * 2); ctx.fill();
        }
        if (st.site != null) {
          var sp = proj(webWorld(st.site), {});
          ctx.lineWidth = 1.3; ctx.strokeStyle = tripS(0.9 * a); ctx.beginPath(); ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2); ctx.stroke();
        }
        proj(st.pos, s);
        var sc = (0.72 + 0.25 * boost) * clamp(Math.sqrt(s.s / (basis.k / 6)), 0.8, 1.15) * (W < 560 ? 0.78 : 1);
        var gp = { x: s.x, y: s.y };
        var halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 20 * sc);
        var agS = col.agents.s;
        halo.addColorStop(0, agS(0.24 * a)); halo.addColorStop(1, agS(0));
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(s.x, s.y, 20 * sc, 0, Math.PI * 2); ctx.fill();
        glyph(ctx, gp, agS, sc, a, st.touch ? 0.6 : 0, false);
        if (st.carry) { ctx.fillStyle = (st.color === 'file' ? mixCss(col.trip.rgb, col.accent.rgb, st.u, a) : tripS(a)); ctx.beginPath(); ctx.arc(s.x + 9 * sc, s.y - 9 * sc, 3 * sc + 0.5, 0, Math.PI * 2); ctx.fill(); }
        pickCache.push({ kind: 'agent', id: 'with', x: s.x, y: s.y, extra: true });
        // no label lands on an agent at work
        if (a > 0.3) reserve(s.x - 13 * sc, s.y - 13 * sc, 26 * sc, 26 * sc);
        st.sx = s.x; st.sy = s.y;
      });
    }
    // an agent: a rounded square with a solid center (circles mean facts)
    function glyph(ctx, p, color, sc, alpha, pingK, focus) {
      var h = 11 * sc * (1 + 0.35 * (pingK || 0)) * (focus ? 1.15 : 1);
      ctx.lineWidth = 1.5; ctx.strokeStyle = color(alpha);
      ctx.fillStyle = 'rgba(10,12,15,' + (0.7 * alpha).toFixed(3) + ')';
      roundRect(ctx, p.x - h, p.y - h, 2 * h, 2 * h, 4 * sc); ctx.fill(); ctx.stroke();
      ctx.fillStyle = color(alpha); roundRect(ctx, p.x - 3 * sc, p.y - 3 * sc, 6 * sc, 6 * sc, 1.5 * sc); ctx.fill();
      if (pingK > 0.01) { ctx.lineWidth = 1; ctx.strokeStyle = color(alpha * pingK * 0.6); roundRect(ctx, p.x - h - 6 * pingK, p.y - h - 6 * pingK, 2 * h + 12 * pingK, 2 * h + 12 * pingK, 6); ctx.stroke(); }
    }
    // each company brain's link to the core: from the end of its stem down into the core's flank, dashed.
    function drawLinks(ctx, now) {
      if (!eco) return;
      var ce = cam.eco, coreA = introOf('core', now), coreS = col.core.s, s0 = {}, s1 = {};
      eco.comps.forEach(function (o, i) {
        var a = i === 0 ? lerp(modeName === 'race' || modeName === 'ask' ? 0.22 : 0.32, 0.5, ce) : ce * introOf('others', now) * 0.42 * othersW();
        a *= coreA * lerp(1, 1.6, hlB.core) * Math.max(hlW.core, i === 0 ? hlW.company : othersW());
        if (a <= 0.01) return;
        var A = stemTip(i, now), B = o.coreAt, c1 = vadd(A, [0, -0.55 * (i === 0 ? 1 : 0.8), 0]), c2 = vadd(B, vscale(o.coreN, 0.55));
        ctx.lineWidth = 1.2 + 0.6 * hlB.core; ctx.setLineDash([3, 4]); ctx.lineDashOffset = 0;
        ctx.strokeStyle = coreS(a); ctx.beginPath();
        for (var k = 0; k <= 24; k++) {
          var t = k / 24, u = 1 - t, p = [
            u * u * u * A[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * B[0],
            u * u * u * A[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * B[1],
            u * u * u * A[2] + 3 * u * u * t * c1[2] + 3 * u * t * t * c2[2] + t * t * t * B[2]];
          proj(p, s0); if (k === 0) ctx.moveTo(s0.x, s0.y); else ctx.lineTo(s0.x, s0.y);
        }
        ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
        proj(B, s1); ctx.fillStyle = coreS(Math.min(1, a * 1.6)); ctx.beginPath(); ctx.arc(s1.x, s1.y, 2.2, 0, Math.PI * 2); ctx.fill();
      });
    }
    function drawOverlay(now, F) {
      var ctx = octx;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      pickCache = []; placed = clearRects.slice();
      if (!docks) { sweepLabels(); return; }
      var small = H < 340, phone = W < 560;
      margin = phone ? 16 : 10;
      var ce = cam.eco;
      // the run's two agents belong to the company view; in the ecosystem your agents are drawn at work instead
      var evOn = anims.some(function (a) { return !a.ambient; });
      var intro = (reduced ? 1 : clamp((now - readyAt - 1200) / 600, 0, 1)) * Math.max(1 - ce, evOn ? 0.9 : 0) * hlW.agents;
      var s = {};
      var inkS = col.ink.s, accS = col.accent.s, othS = col.other.s, refS = col.refuse.s, tripS = col.trip.s;
      function colOf(c) { return c === 'other' ? othS : c === 'refuse' ? refS : c === 'trip' ? tripS : accS; }
      function rgbOf(c) { return c === 'other' ? col.other.rgb : c === 'refuse' ? col.refuse.rgb : c === 'trip' ? col.trip.rgb : col.accent.rgb; }
      var sil = silNow || silhouette();

      // 0. the links from each company brain down to the core brain
      drawLinks(ctx, now);
      // 1. the states' borders, under everything
      ctx.globalAlpha = clamp(hlW.company * lerp(1, 0.8, ce), 0, 1);
      drawBorders(ctx, now, F);
      ctx.globalAlpha = 1;
      // the asked region's outline, traced in the accent while its question plays
      if (F.outline && F.outline.a > 0.01) {
        reg.borders.forEach(function (b) {
          if (b.a !== F.outline.r && b.b !== F.outline.r) return;
          b.runs.forEach(function (run) { strokeRun(ctx, projRun(run, 0), 1, run.pts.length - 1, accS, F.outline.a * 0.9, 1.5); });
        });
      }

      // 2. agents: a rounded square (circles mean facts)
      function glyph(p, color, sc, alpha, pingK, focus) {
        var h = 11 * sc * (1 + 0.35 * (pingK || 0)) * (focus ? 1.15 : 1);
        ctx.lineWidth = 1.5; ctx.strokeStyle = color(alpha);
        ctx.fillStyle = 'rgba(10,12,15,' + (0.7 * alpha).toFixed(3) + ')';
        roundRect(ctx, p.x - h, p.y - h, 2 * h, 2 * h, 4 * sc); ctx.fill(); ctx.stroke();
        ctx.fillStyle = color(alpha); roundRect(ctx, p.x - 3 * sc, p.y - 3 * sc, 6 * sc, 6 * sc, 1.5 * sc); ctx.fill();
        if (pingK > 0.01) { ctx.lineWidth = 1; ctx.strokeStyle = color(alpha * pingK * 0.6); roundRect(ctx, p.x - h - 6 * pingK, p.y - h - 6 * pingK, 2 * h + 12 * pingK, 2 * h + 12 * pingK, 6); ctx.stroke(); }
      }
      function drawDocked(d, alpha, color, sc, lit, dim) {
        var a = proj(toWorld(d.agent), {}), b = proj(toWorld(d.p), {});
        var f = facingOf(d.p, d.n), df = depthFade(b.z);
        var la = alpha * intro * (dim == null ? 1 : dim);
        var ex = lerp(b.x, a.x, intro), ey = lerp(b.y, a.y, intro);
        ctx.lineWidth = 1.5 * sc; ctx.strokeStyle = color(la * 0.6 * (0.4 + 0.6 * df));
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
        if (lit) { ctx.lineWidth = 2; ctx.strokeStyle = col.accent.s(lit * la); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke(); }
        // the connector bead where the agent plugs into the brain
        ctx.fillStyle = color(la * (f > 0 ? 0.95 : 0.4)); ctx.beginPath(); ctx.arc(b.x, b.y, 2.6 * sc, 0, Math.PI * 2); ctx.fill();
        return { a: a, la: la };
      }
      if (heroAmt > 0 && options.extraAgents) {
        docks.extras.forEach(function (d, i) {
          if (i > 2) return;
          var r = drawDocked(d, 0.45 * heroAmt, inkS, 0.6);
          glyph(r.a, inkS, 0.55, 0.5 * heroAmt * intro, 0);
          pickCache.push({ kind: 'agent', id: 'with', x: r.a.x, y: r.a.y, extra: true });
        });
      }
      var wa, wo = withoutScreen(), bx = wo.x - 19, by = wo.y + 17, bw = 38, bh = 13;
      if (intro > 0.01) {
        var wr = drawDocked(docks.w, 1, accS, 1, F.leadLit, F.leadDim);
        wa = wr.a;
        glyph(wa, col.agents.s, 1, intro, F.ping['with'], focusAgentId === 'with');
        reserve(wa.x - 14, wa.y - 14, 28, 28);
        pickCache.push({ kind: 'agent', id: 'with', x: wa.x, y: wa.y });
        // the agent without Habitat belongs to the race; how it works and ask the brain are about your agent on Habitat
        if (showWithout()) {
          glyph(wo, othS, 1, intro, F.ping['without'], focusAgentId === 'without');
          // under it, an empty dashed box: it keeps nothing
          ctx.setLineDash([2, 2]); ctx.lineWidth = 1; ctx.strokeStyle = othS(0.5 * intro); ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh); ctx.setLineDash([]);
          reserve(wo.x - 14, wo.y - 14, 28, 44);
          pickCache.push({ kind: 'agent', id: 'without', x: wo.x, y: wo.y });
        }
      } else wa = proj(toWorld(docks.w.agent), {});
      var agentScreen = { 'with': wa, without: wo };

      // 3. what stays for the rest of the run: visited sites, refused walls
      var siteScreen = {}, cbs = coreBox();
      Object.keys(marks.sites).forEach(function (k) {
        var ci = +k, wp = webWorld(ci), sp2 = proj(wp, {}), fac = webFacing(wp);
        if (Math.abs(fac) > 0.5 || sp2.x < 0 || sp2.x > W || sp2.y < 0 || sp2.y > H) return;
        if (Math.hypot((sp2.x - cbs.x) / Math.max(8, (cbs.right - cbs.left) / 2), (sp2.y - cbs.y) / Math.max(8, (cbs.bottom - cbs.top) / 2)) < 1.0) return;
        var m = marks.sites[k];
        if (m.w) { ctx.fillStyle = tripS(0.55); ctx.beginPath(); ctx.arc(sp2.x - (m.o ? 3 : 0), sp2.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
        if (m.o) { ctx.fillStyle = othS(0.6); ctx.beginPath(); ctx.arc(sp2.x + (m.w ? 3 : 0), sp2.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
        siteScreen[k] = sp2;
      });
      var wallMarks = [];
      Object.keys(marks.walls).forEach(function (k) {
        var m = marks.walls[k];
        if (F.wall && wallKey(F.wall.r1, F.wall.r2) === k) return;
        var at = drawWallMark(ctx, m); if (at) wallMarks.push({ s: at, m: m, k: k });
      });

      // 4. facts: a disc that grows with reuse, one thin ring per reuse, a short tick toward its source
      var pend = pendingSet();
      var factScreen = {};
      ctx.globalAlpha = clamp(hlW.company, 0, 1);
      facts.forEach(function (f) {
        if (!f.p || !visible[f.id] || pend[f.id]) return;
        var wp = toWorld(f.p); proj(wp, s);
        var fac = facingOf(f.p, f.n), df = depthFade(s.z);
        var vis = clamp(lerp(0.3, 1, sstep(-0.15, 0.3, fac)) * Math.max(df, 0.55), 0.3, 1);
        var fx = F.fx[f.id] || {};
        var uses = f.uses || 0;
        var base = vis * (uses > 0 ? 1 : 0.75);
        var refused = fx.refused || (refusedUntil[f.id] && refusedUntil[f.id] > now);
        var fr = focusOf(F);
        if (fr >= 0 && f.region !== fr && !fx.pre && !refused) base *= 0.5;
        var focused = focusFactId === f.id || (hoverItem && hoverItem.kind === 'fact' && hoverItem.id === f.id);
        var sx = s.x, sy = s.y;
        factScreen[f.id] = { x: sx, y: sy, fac: fac };
        // the source stub: points away from the brain's center
        var src = f.source || {};
        var ox = sx - sil.x, oy = sy - sil.y, ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
        var rr = (3 + 1.2 * Math.min(uses, 3)) * lerp(1, 0.72, ce * (1 - cam.you));
        if (refused) {
          var ra = Math.max(vis, 0.85);
          ctx.lineWidth = 1.5; ctx.strokeStyle = refS(ra);
          ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(sx - 4.5, sy + 4.5); ctx.lineTo(sx + 4.5, sy - 4.5); ctx.stroke();
        } else {
          var fl = fx.flare || 0, pre = fx.pre || 0;
          var r0 = rr + fl * 3 + pre * 0.8, a = Math.min(1, base + fl + pre);
          if (src.kind !== 'model' && fac > -0.1) {
            ctx.lineWidth = 1; ctx.strokeStyle = accS(a * 0.55);
            ctx.beginPath(); ctx.moveTo(sx + ox * (r0 + 2), sy + oy * (r0 + 2)); ctx.lineTo(sx + ox * (r0 + 8), sy + oy * (r0 + 8)); ctx.stroke();
          }
          // a small ground-colored halo keeps the fact apart from the points around it
          ctx.fillStyle = 'rgba(8,10,12,' + (0.75 * vis).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(sx, sy, r0 + 2.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = fl > 0.3 ? mixCss(col.accent.rgb, [1, 1, 1], fl * 0.6, a) : accS(a);
          ctx.beginPath(); ctx.arc(sx, sy, r0, 0, Math.PI * 2); ctx.fill();
          var ringA = [0.5, 0.35, 0.2];
          ctx.lineWidth = 1;
          for (var k = 0; k < Math.min(uses, 3); k++) {
            ctx.strokeStyle = accS(ringA[k] * vis); ctx.beginPath(); ctx.arc(sx, sy, rr + 3 + 3 * k, 0, Math.PI * 2); ctx.stroke();
          }
          if (src.kind === 'model') { ctx.setLineDash([2.2, 1.7]); ctx.strokeStyle = accS(a * 0.8); ctx.beginPath(); ctx.arc(sx, sy, r0 + 2.5, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
          if (focused) { ctx.strokeStyle = accS(1); ctx.lineWidth = 1.25; ctx.beginPath(); ctx.arc(sx, sy, rr + 4 + 3 * Math.min(uses, 3), 0, Math.PI * 2); ctx.stroke(); }
          if (pre > 0) { ctx.strokeStyle = accS(pre * 0.5); ctx.beginPath(); ctx.arc(sx, sy, 10 + 2 * Math.sin(now / 60), 0, Math.PI * 2); ctx.stroke(); }
          // just learned: a fine line back to the site it came from, fading over 3 s
          if (f.landedAt != null && f.fromClump != null && now - f.landedAt < 3000 && now >= f.landedAt) {
            var cw = proj(webWorld(f.fromClump), {}), lx2 = 1 - (now - f.landedAt) / 3000;
            ctx.lineWidth = 1; ctx.strokeStyle = accS(0.45 * lx2 * lx2);
            ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(cw.x, cw.y); ctx.stroke();
          }
        }
        pickCache.push({ kind: 'fact', id: f.id, x: sx, y: sy });
      });
      ctx.globalAlpha = 1;

      // 5. the wall and the refusal
      if (F.wall && F.wall.amt > 0.01) drawWall(ctx, F.wall, now);
      if (F.impact) {
        var ip = proj(toWorld(F.impact.X), {});
        [0, 0.22].forEach(function (d0) {
          var u = (F.impact.u - d0) / (1 - d0); if (u <= 0 || u >= 1) return;
          ctx.lineWidth = 2.2 * (1 - u) + 0.6; ctx.strokeStyle = refS(0.95 * (1 - u));
          ctx.beginPath(); ctx.arc(ip.x, ip.y, 6 + 40 * easeOut(u), 0, Math.PI * 2); ctx.stroke();
        });
      }
      var refuseTag = null;
      if (F.refuseLead && F.refuseLead.a > 0.01) {
        var RL = F.refuseLead, xs = proj(toWorld(RL.X), {}), ff = factById[RL.fact];
        if (ff && ff.p) {
          var fs = proj(toWorld(ff.p), {});
          var dx = fs.x - xs.x, dy = fs.y - xs.y, dl = Math.hypot(dx, dy) || 1;
          ctx.setLineDash([4, 3]); ctx.lineWidth = 1.25; ctx.strokeStyle = refS(0.9 * RL.a);
          ctx.beginPath(); ctx.moveTo(xs.x, xs.y); ctx.lineTo(fs.x - dx / dl * 8, fs.y - dy / dl * 8); ctx.stroke(); ctx.setLineDash([]);
          ctx.lineWidth = 1.5; ctx.strokeStyle = refS(RL.a);
          ctx.beginPath(); ctx.arc(fs.x, fs.y, 7, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(fs.x - 5, fs.y + 5); ctx.lineTo(fs.x + 5, fs.y - 5); ctx.stroke();
          ctx.fillStyle = refS(RL.a); ctx.beginPath(); ctx.arc(xs.x, xs.y, 2.5, 0, Math.PI * 2); ctx.fill();
          refuseTag = { x: (xs.x + fs.x) / 2, y: (xs.y + fs.y) / 2, a: RL.a, text: RL.text, nx: -dy / dl, ny: dx / dl };
        }
      }
      // landing and reuse rings
      F.rings.forEach(function (r) {
        var f = factById[r.id]; if (!f || !f.p) return; proj(toWorld(f.p), s);
        ctx.lineWidth = 1.25; ctx.strokeStyle = accS(r.a); ctx.beginPath(); ctx.arc(s.x, s.y, r.r, 0, Math.PI * 2); ctx.stroke();
      });
      // chords between facts
      F.chords.forEach(function (c) { strokePath(ctx, c.path, 'local', 0, c.u, accS, 1.25, c.a * 0.9, false); });
      // pulses and arcs
      F.trails.forEach(function (tr) { strokePath(ctx, tr.path, 'world', 0, 1, colOf(tr.color), 1, tr.a, false); });
      F.sites.forEach(function (st) {
        if (st.a <= 0.01) return; var sp3 = proj(st.p, {});
        ctx.lineWidth = 1.25; ctx.strokeStyle = colOf(st.color)(st.a * 0.9);
        ctx.beginPath(); ctx.arc(sp3.x, sp3.y, 6, 0, Math.PI * 2); ctx.stroke();
      });
      F.paths.forEach(function (p) {
        var colr = colOf(p.color);
        if (p.trail) strokePath(ctx, p.path, p.space, 0, p.u, colr, 1, p.trail, false);
        var tail = p.tail / p.path.L;
        var u0 = Math.max(0, p.u - tail);
        strokePath(ctx, p.path, p.space, u0, p.u, colr, p.w, p.a, true);
        if (p.color === 'refuse') strokePath(ctx, p.path, p.space, p.u, Math.min(1, p.u + tail), colr, p.w, p.a * 0.7, false);
        var hp = pathAt(p.path, p.u); if (p.space === 'local') hp = toWorld(hp); proj(hp, s);
        var hr = p.head;
        if (p.squash) {
          var hp2 = pathAt(p.path, Math.max(0, p.u - 0.02)); if (p.space === 'local') hp2 = toWorld(hp2);
          var s2 = proj(hp2, {}); var ang = Math.atan2(s.y - s2.y, s.x - s2.x);
          var sq = Math.sin(Math.PI * clamp(p.squash, 0, 1));
          ctx.fillStyle = colr(p.a);
          ctx.beginPath(); ctx.ellipse(s.x, s.y, hr * (1 - 0.55 * sq), hr * (1 + 0.9 * sq), ang, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = mixCss(rgbOf(p.color), [1, 1, 1], 0.35, p.a);
          ctx.beginPath(); ctx.arc(s.x, s.y, hr, 0, Math.PI * 2); ctx.fill();
        }
      });
      // what came back and is not kept: it falls away (for the agent without Habitat, into its empty box)
      F.dust.forEach(function (d) {
        var c = agentScreen[d.agent]; var colr = colOf(d.color);
        for (var i = 0; i < 6; i++) {
          var an = i / 6 * Math.PI * 2 + 0.4, x, y;
          if (d.agent === 'without') { x = c.x + (i - 2.5) * 4.5; y = c.y + 8 + d.x * 18 + (i % 2) * 3; }
          else { var rr2 = 4 + d.x * 16; x = c.x + Math.cos(an) * rr2; y = c.y + Math.sin(an) * rr2; }
          ctx.fillStyle = colr((1 - d.x) * 0.9);
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
      });
      // the ecosystem's agents at work
      drawEcoAgents(ctx, now, F.eco);

      // ---- labels, in priority order: the refusal first
      if (refuseTag) {
        var side = refuseTag.nx >= 0 ? 1 : -1;
        label('sa', refuseTag.text, refuseTag.x + refuseTag.nx * 14 * side, refuseTag.y + refuseTag.ny * 14 * side, refuseTag.a, 'refuse', refuseTag.nx * side >= 0 ? 'left' : 'right', { dir: [refuseTag.nx * side, refuseTag.ny * side], force: true });
      }
      // a moment being read (its caption) is placed last, so it keeps the caption slot it shares with others
      F.caps.sort(function (x, y) { return (x.prio ? 1 : 0) - (y.prio ? 1 : 0); });
      F.caps.forEach(function (c) {
        var p = factScreen[c.fact]; if (!p) return;
        var right = p.x < W * 0.62;
        label('ev:' + c.key, c.text, right ? p.x + 16 : p.x - 16, p.y - 22, c.a, 'ev' + (c.tone ? ' ' + c.tone : ''), right ? 'left' : 'right', { dir: [0, -1] });
      });
      var factLabelCount = 0;
      facts.forEach(function (f) {
        var p = factScreen[f.id]; if (!p) return;
        var focused = focusFactId === f.id || (hoverItem && hoverItem.kind === 'fact' && hoverItem.id === f.id);
        var tg = factTags[f.id], tagOn = tg && tg.until > now;
        if ((focused || tagOn) && (!small || tagOn) && factLabelCount < 3 && p.fac > -0.1) {
          factLabelCount++;
          var right = p.x < W * 0.6, st = states[f.region];
          var text = tagOn && tg.withState && st ? (st.label || st.id) + ' · ' + lowerFirst(shortTopic(f)) : shortTopic(f);
          label('f:' + f.id, text, right ? p.x + 14 : p.x - 14, p.y - 16, tagOn ? Math.min(1, (tg.until - now) / 300) : 1, 'fact', right ? 'left' : 'right', { dir: [0, -1] });
        }
      });
      var qOf = {};
      F.tags.forEach(function (tg) { if (tg.at && tg.a > 0.3) qOf[tg.at] = tg.text; });
      // the parts of the place, while the ecosystem is in view
      var st0 = settled(now);
      if (ce > 0.05 && st0 > 0.01) drawPartLabels(ctx, now, sil, F.eco, phone, st0);
      // agents: labels outside, beside or below the glyph
      var agentLabels = intro > 0.01;
      if (agentLabels) {
        // with the leaders on (how it works), the label goes right of the glyph, away from your company brain's label and its line
        var wl = heroAmt > 0.5 ? wa.x > W * 0.72 : wa.x < W / 2;
        var lia = intro * st0;
        var lw = label('a:with', 'Agent on Habitat' + (qOf['with'] ? ' · ' + qOf['with'] : ''), wl ? wa.x - 18 : wa.x + 18, wa.y, lia, 'ag', wl ? 'right' : 'left', { dir: [0, -1] });
        if (lw && trips) label('a:with:n', plural(trips.with, 'web trip'), wl ? wa.x - 18 : wa.x + 18, wa.y + 16, lia * 0.85, 'cnt', wl ? 'right' : 'left', { dir: [0, 1] });
        if (!F.hideWithout && showWithout()) {
          var lo = label('a:without', 'Agent without Habitat' + (qOf.without ? ' · ' + qOf.without : ''), wo.x, by + bh + 12, lia, 'ago', 'center', { dir: [0, 1], oneWay: true });
          if (lo && trips) label('a:without:n', plural(trips.without, 'web trip'), wo.x, lo.y + lo.h + 8, lia * 0.85, 'cnt', 'center', { dir: [0, 1], oneWay: true });
        }
      }
      if (wallMarks.length) {
        var wmTotal = marks.ws || 0, wmNew = wallMarks[0];
        wallMarks.forEach(function (wm) { if ((wm.m.t || 0) > (wmNew.m.t || 0)) wmNew = wm; });
        if (wmTotal > 0) label('wm', wmTotal + ' set aside', wmNew.s.x + 10, wmNew.s.y - 14, 0.9, 'refuse-s', 'left', { dir: [0, -1] });
      }
      // hero leaders: what the three things are
      var heroLeaders = heroAmt > 0.01 && ce < 0.95;
      if (heroLeaders) drawLeaders(ctx, now, sil, phone);
      if (!heroLeaders && ce < 0.5 && !small) {
        var cq = coreAnchor(sil.x - sil.rx * 0.4, H - 24);
        if (cq) partLabel(ctx, { key: 'L:core2', title: 'Core brain', tag: '', hollow: true, color: col.core.css, ax: cq.x, ay: cq.y,
          lx: cq.x + 18, ly: Math.min(H - 22, cq.y + 10), align: 'left', a: 0.75 * (1 - ce) * settled(now) * (hlPart == null || hlPart === 'core' ? 1 : 0.35), dir: [0, -1] });
      }
      // the states: outside the silhouette, joined by a leader in the state's tint
      // (in the ecosystem only when your company brain is the highlighted part)
      var stA = (reduced ? 1 : clamp((now - readyAt - 1200) / 600, 0, 1)) * lerp(1, hlB.company, ce) * hlW.company * lerp(1, settled(now), ce > 0.02 || camTo ? 1 : 0);
      drawStateLabels(ctx, now, F, sil, stA);
      // the open web: a site's name while a trip lands on it
      F.siteLabels.forEach(function (sl) {
        var sp4 = proj(webWorld(sl.ci), {});
        label('site:' + sl.ci, sl.text, sp4.x + 10, sp4.y - 12, sl.a, 'site', sp4.x > W * 0.7 ? 'right' : 'left', { dir: [0, -1] });
      });
      if (!heroLeaders && modeName !== 'rest' && ce < 0.5) {
        var wlab = webLabelPoint(sil);
        if (wlab) label('L:web2', trips ? 'Open web · ' + plural(trips.with + trips.without, 'trip') : 'Open web', wlab.x, wlab.y, 0.8 * intro, 'ld', 'right', { dir: [0, 1] });
      }
      if (ambientRun) {
        var nv = 0; facts.forEach(function (f) { if (visible[f.id] && !pend[f.id]) nv++; });
        label('cap', 'Replaying the run · company brain: ' + plural(nv, 'fact'), margin, H - 14, 0.85, 'cap', 'left', { force: true });
      }
      sweepLabels();
    }
    function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
    function lowerFirst(t) { return t ? t.charAt(0).toLowerCase() + t.slice(1) : t; }
    function roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
    }
    function webLabelPoint(sil) {
      var x = Math.min(W - margin, sil.right + (W - sil.right) * 0.55), y = Math.max(14, sil.top - 4);
      return x - sil.right > 40 ? { x: x, y: y } : null;
    }
    // a part's label with its leader line: from the anchor (ax, ay) to the label's near edge
    function partLabel(ctx, o) {
      if (o.a <= 0.01) return null;
      var cls = 'part' + (o.align === 'right' ? ' r' : '') + (o.hl ? ' hl' : '') + (o.cls ? ' ' + o.cls : '');
      var r = label(o.key, o.title, o.lx, o.ly, o.a, cls, o.align, { part: true, sub: o.sub, tag: o.tag, hollow: o.hollow, color: o.color, dir: o.dir || [0, 1], tries: W < 560 ? 15 : 9 });
      if (!r && o.sub) r = label(o.key + ':t', o.title, o.lx, o.ly, o.a, cls, o.align, { part: true, sub: '', tag: o.tag, hollow: o.hollow, color: o.color, dir: o.dir || [0, 1] });
      if (!r) return null;
      var endX = o.align === 'right' ? r.x + r.w + 6 : o.align === 'center' ? r.x + r.w / 2 : r.x - 6, endY = o.align === 'center' ? (o.above ? r.y + r.h + 4 : r.y - 4) : r.y + 9;
      if (o.ax != null) {
        var mx = o.align === 'center' ? endX : (o.ax + endX) / 2;
        ctx.lineWidth = 1; ctx.strokeStyle = col.ink.s(0.42 * o.a);
        ctx.beginPath(); ctx.moveTo(o.ax, o.ay);
        if (o.align === 'center') ctx.lineTo(endX, endY); else { ctx.lineTo(mx, endY); ctx.lineTo(endX, endY); }
        ctx.stroke();
        ctx.fillStyle = col.ink.s(0.95 * o.a); ctx.beginPath(); ctx.arc(o.ax, o.ay, 2, 0, Math.PI * 2); ctx.fill();
      }
      return r;
    }
    // the core brain's outline on screen (a sample of its contour points)
    var coreBoxAt = -1, coreBoxV = null, frameNo = 0, coreCands = null;
    function coreBox() {
      if (coreBoxAt === frameNo && coreBoxV) return coreBoxV;
      coreBoxAt = frameNo; coreBoxV = coreBoxCalc(); return coreBoxV;
    }
    function coreBoxCalc() {
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, s = {};
      for (var a = 0; a < 16; a++) {
        var c = Math.cos(a / 16 * Math.PI * 2), sn = Math.sin(a / 16 * Math.PI * 2);
        [[c * 0.82, 0.05, sn * 0.98], [c * 0.6, 0.62, sn * 0.75], [c * 0.7, -0.42, sn * 0.85]].forEach(function (lp) {
          proj(coreWorld(lp), s); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
        });
      }
      return { left: x0, right: x1, top: y0, bottom: y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    }
    // a point of the core brain that shows on screen: outside your brain's outline, inside the box, near (tx, ty)
    function coreAnchor(tx, ty) {
      var best = null, bd = 1e9, s = {}, bc = brainScreen();
      if (!coreCands) {
        coreCands = [];
        for (var a = 0; a < 24; a++) for (var yy = 0; yy < 3; yy++) {
          var c = Math.cos(a / 24 * Math.PI * 2), sn = Math.sin(a / 24 * Math.PI * 2), lv = [0.55, 0.3, 0.0][yy];
          var lp0 = [c * lerp(0.62, 0.84, yy / 2), lv, sn * lerp(0.78, 0.98, yy / 2)]; geoMain().project(lp0, 3);
          coreCands.push(coreWorld(lp0));
        }
      }
      for (var ci = 0; ci < coreCands.length; ci++) {
        proj(coreCands[ci], s);
        if (s.x < 24 || s.x > W - 24 || s.y < 24 || s.y > H - 24) continue;
        if (Math.hypot((s.x - bc.x) / bc.rx, (s.y - bc.y) / bc.ry) < 1.15) continue;
        var d = Math.hypot(s.x - tx, s.y - ty); if (d < bd) { bd = d; best = { x: s.x, y: s.y }; }
      }
      return best;
    }
    // the ecosystem's parts, labeled once each; the highlighted part's label stands out
    function drawPartLabels(ctx, now, sil, eas, phone, st0) {
      var ce = cam.eco, la = ce * st0 * (reduced ? 1 : clamp((now - readyAt - 1400) / 900, 0, 1));
      if (la <= 0.01) return;
      function w(p) { return hlPart == null ? 1 : hlPart === p ? 1 : 0.32; }
      var short = phone || W < 640;
      if (modeName === 'opening') {
        // the opening labels the two brains, and (dimmer) the other companies' brains faint beside yours, so they
        // never read as a rendering glitch; the agents and the open web say what they are when the pointer is on them
        var tp = nearestFrontPoint(sil.x - sil.rx * 0.5, sil.y - sil.ry * 0.55) || { x: sil.x - sil.rx * 0.5, y: sil.top };
        var roomL = sil.left > 190;
        partLabel(ctx, { key: 'P:you', title: 'Your company brain', color: col.company.css, ax: tp.x, ay: tp.y,
          lx: roomL ? sil.left - 18 : sil.left + 6, ly: roomL ? sil.top + sil.ry * 0.3 : sil.top - 30, align: roomL ? 'right' : 'left', a: la, dir: [0, -1] });
        var cq = coreAnchor(sil.x + sil.rx * 0.95, sil.bottom + Math.min(90, (H - sil.bottom) * 0.45));
        if (cq) {
          var rightRoom = W - cq.x > 220;
          partLabel(ctx, { key: 'P:core', title: 'Core brain', tag: '', hollow: true, color: col.core.css, ax: cq.x, ay: cq.y,
            lx: rightRoom ? cq.x + 22 : cq.x - 22, ly: Math.min(H - 26, cq.y + 16), align: rightRoom ? 'left' : 'right', a: la, dir: [0, 1] });
        }
        var oc = null, op = {};
        for (var oi = 1; oi < eco.comps.length; oi++) {
          proj(eco.comps[oi].p, op);
          // a phone's stage is narrow: a faint brain whose centre is just on screen at the edge still gets its label
          if (op.x < (short ? 8 : 40) || op.x > W - (short ? 8 : 40) || op.y < 40 || op.y > H - 40) continue;
          if (op.x > sil.left - 8 && op.x < sil.right + 8 && op.y > sil.top - 8 && op.y < sil.bottom + 8) continue;
          var od = Math.hypot(op.x - sil.x, op.y - sil.y);
          if (!oc || od < oc.d) oc = { d: od, x: op.x, y: op.y, r: eco.comps[oi].s * 0.95 * op.s };
        }
        // a phone loses nothing a laptop has: on a narrow stage the label sits just above the faint brain at the
        // stage's edge, wrapped to 160 px (class nw), and goes through the same collision pass as every label
        if (oc && !short) {
          partLabel(ctx, { key: 'P:others', title: 'Other companies', tag: '', sub: 'Each keeps its own brain.', hollow: true, color: col.ghost.css,
            ax: oc.x, ay: oc.y - 0.45 * oc.r, lx: oc.x, ly: Math.max(14, oc.y - 0.9 * oc.r - 44), align: 'center', above: true,
            a: la * 0.75 * othersW(), dir: [0, -1] });
        } else if (oc) {
          var oL = labelPool['P:others'], oh = (oL && oL.cls && oL.cls.indexOf(' nw') >= 0 && oL.h) || 40;
          partLabel(ctx, { key: 'P:others', title: 'Other companies', tag: '', sub: 'Each keeps its own brain.', hollow: true, color: col.ghost.css, cls: 'nw',
            ax: oc.x, ay: oc.y - 0.45 * oc.r, lx: oc.x, ly: Math.max(oh / 2 + 4, oc.y - oc.r - 4 - oh / 2), align: 'center', above: true,
            a: la * 0.75 * othersW(), dir: [0, -1] });
        }
        return;
      }
      // the core brain
      var cb = coreBox(), ca = coreAnchor(cb.x + (cb.right - cb.x) * 0.35, cb.bottom);
      if (ca) {
        var below = H - cb.bottom > 64;
        partLabel(ctx, { key: 'P:core', title: 'Core brain', tag: '', sub: short ? '' : 'The field\'s shared, vetted knowledge.',
          hollow: true, color: col.core.css, ax: ca.x, ay: ca.y, lx: below ? ca.x + 26 : Math.min(cb.right + 18, W - 150), ly: below ? cb.bottom + 14 : ca.y + 6,
          align: 'left', a: la * w('core'), hl: hlPart === 'core' });
      }
      // your company brain
      var top = nearestFrontPoint(sil.x - sil.rx * 0.35, sil.y - sil.ry * 0.75) || { x: sil.x, y: sil.top };
      var leftRoom = sil.left > 190;
      partLabel(ctx, { key: 'P:you', title: 'Your company brain', sub: short ? '' : 'What your agents worked out. Private.', color: col.company.css,
        ax: top.x, ay: top.y, lx: leftRoom ? sil.left - 16 : sil.left + 4, ly: leftRoom ? sil.top + sil.ry * 0.35 : sil.top - 44,
        align: leftRoom ? 'right' : 'left', a: la * w('company'), hl: hlPart === 'company', dir: [0, -1] });
      // other companies: one label, beside a company it fits next to without covering your brain or the core
      (function () {
        var keep = [{ x: sil.left - 3, y: sil.top - 3, w: sil.right - sil.left + 6, h: sil.bottom - sil.top + 6 }, { x: cb.left, y: cb.top, w: cb.right - cb.left, h: cb.bottom - cb.top }];
        function clear(r) {
          if (r.x < 6 || r.y < 6 || r.x + r.w > W - 6 || r.y + r.h > H - 6) return false;
          for (var q = 0; q < keep.length; q++) { var k = keep[q]; if (r.x < k.x + k.w && r.x + r.w > k.x && r.y < k.y + k.h && r.y + r.h > k.y) return false; }
          return true;
        }
        var best = null, so = {};
        (short ? [1, 0] : [2, 1, 0]).forEach(function (lvl) {
          var full = lvl === 2;
          if (best) return;
          var w0 = full ? 236 : lvl === 1 ? 176 : 122, h0 = full ? 36 : 18;
          for (var i = 1; i < eco.comps.length; i++) {
            var o = eco.comps[i]; proj(o.p, so);
            var rpx = o.s * 0.95 * so.s;
            if (so.x < 0 || so.x > W || so.y < 0 || so.y > H) continue;
            if (!clear({ x: so.x - rpx * 0.8, y: so.y - rpx * 0.7, w: rpx * 1.6, h: rpx * 1.4 })) continue;
            [['r', so.x + rpx + 16, so.y - rpx * 0.6], ['l', so.x - rpx - 16, so.y - rpx * 0.6], ['a', so.x, so.y - rpx - 14 - h0], ['b', so.x, so.y + rpx + 16]].forEach(function (c) {
              var rect = c[0] === 'r' ? { x: c[1], y: c[2] - 9, w: w0, h: h0 } : c[0] === 'l' ? { x: c[1] - w0, y: c[2] - 9, w: w0, h: h0 } : { x: c[1] - w0 / 2, y: c[2], w: w0, h: h0 };
              if (!clear(rect)) return;
              var v = -so.y + rpx * 3 + (c[0] === 'r' ? 20 : c[0] === 'a' ? 10 : 0);
              if (!best || v > best.v) best = { v: v, x: so.x, y: so.y, r: rpx, at: c[0], lx: c[1], ly: c[2], full: full, lvl: lvl };
            });
          }
        });
        if (!best) {
          var w1 = 176, h1 = 18, near = null;
          var spots = [[12, H * 0.16], [W - 12 - w1, H * 0.16], [12, H * 0.6], [W - 12 - w1, H * 0.6], [W / 2 - w1 / 2, 14]];
          for (var j = 1; j < eco.comps.length; j++) {
            var oj = eco.comps[j]; proj(oj.p, so);
            var rj = oj.s * 0.95 * so.s;
            if (so.x < 0 || so.x > W || so.y < 0 || so.y > H) continue;
            if (!clear({ x: so.x - rj * 0.8, y: so.y - rj * 0.7, w: rj * 1.6, h: rj * 1.4 })) continue;
            for (var k = 0; k < spots.length; k++) {
              var sp0 = spots[k], rect = { x: sp0[0], y: sp0[1], w: w1, h: h1 };
              if (!clear(rect)) continue;
              var ex = sp0[0] < so.x ? sp0[0] + w1 : sp0[0], d = Math.hypot(ex - so.x, sp0[1] + 9 - so.y);
              if (!near || d < near.d) near = { d: d, x: so.x, y: so.y, r: rj, sx: sp0[0], sy: sp0[1], right: sp0[0] < so.x };
            }
          }
          if (near) partLabel(ctx, { key: 'P:others', title: 'Other companies', tag: '', hollow: true, color: col.ghost.css,
            ax: near.x + (near.right ? -0.6 : 0.6) * near.r, ay: near.y - 0.3 * near.r, lx: near.right ? near.sx + w1 : near.sx, ly: near.sy + 9,
            align: near.right ? 'right' : 'left', a: la * (hlPart === 'company' ? 0.45 : w('company')) * othersW(), hl: false, dir: [0, 1] });
        }
        if (best) {
          var at = best.at, side = at === 'r' ? 1 : at === 'l' ? -1 : 0;
          partLabel(ctx, { key: 'P:others', title: 'Other companies', tag: '', sub: best.full ? 'Each keeps its own private brain.' : '', hollow: true, color: col.ghost.css,
            ax: side ? best.x + side * 0.7 * best.r : best.x, ay: side ? best.y - 0.2 * best.r : best.y + (at === 'a' ? -0.75 : 0.75) * best.r,
            lx: best.lx, ly: side ? best.ly : best.ly + 9, align: side > 0 ? 'left' : side < 0 ? 'right' : 'center', above: at === 'a',
            a: la * (hlPart === 'company' ? 0.45 : w('company')) * othersW(), hl: false, dir: [0, -1] });
        }
      })();
      // your agents: the label stays put above your brain; its line goes to the nearest agent
      if (eas && eas.length) {
        // a little above the agents' usual path round the top of your brain, so the words stay clear of them
        var lx = sil.right + 22, ly = sil.top + sil.ry * 0.2 - (short ? 0 : 26), near = null;
        eas.forEach(function (st) { if (st.sx == null) return; var d = Math.hypot(st.sx - lx, st.sy - ly); if (!near || d < near.d) near = { d: d, x: st.sx, y: st.sy }; });
        if (near) partLabel(ctx, { key: 'P:agents', title: 'Your agents', sub: short ? '' : 'Ask the brain first. Go out only for what is missing.', color: col.agents.css,
          ax: near.x + 10, ay: near.y, lx: lx, ly: ly, align: 'left', a: la * w('agents'), hl: hlPart === 'agents', dir: [0, -1] });
      }
      // the open web: the far field, upper right
      var wc = null, bv = -1e9, ws = {};
      for (var c = 0; c < web.centers.length; c++) {
        var wp = webWorld(c); if (!webShows(wp)) continue;
        proj(wp, ws); if (ws.x < 30 || ws.x > W * 0.34 || ws.y < H * 0.7 || ws.y > H - 40) continue;
        var vv = -Math.hypot(ws.x - W * 0.08, ws.y - H * 0.8); if (vv > bv) { bv = vv; wc = { x: ws.x, y: ws.y }; }
      }
      if (wc) {
        // beside its sites, on the side away from the core brain when the text would run into it
        var webW = short ? 96 : 236, rx0 = wc.x + 18, ry0 = wc.y - 16;
        var intoCore = rx0 < cb.right && rx0 + webW > cb.left && ry0 < cb.bottom && ry0 + 40 > cb.top;
        var flipWeb = intoCore && wc.x - 18 - webW > 6;
        partLabel(ctx, { key: 'P:web', title: 'Open web', sub: short ? '' : 'Made for people. Every trip costs time and money.', color: col.trip.css,
          ax: wc.x, ay: wc.y, lx: flipWeb ? wc.x - 18 : wc.x + 18, ly: wc.y - 4, align: flipWeb ? 'right' : 'left', a: la * w('web'), hl: hlPart === 'web', dir: [0, 1] });
      }
    }
    // the company view's leaders: your brain, the core brain under it, the open web
    function drawLeaders(ctx, now, sil, phone) {
      var la = heroAmt * (1 - cam.eco) * settled(now) * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
      if (la <= 0.01) return;
      function w(p) { return hlPart == null ? 1 : hlPart === p ? 1 : 0.32; }
      var top = nearestFrontPoint(sil.x - sil.rx * 0.55, sil.y - sil.ry * 0.7);
      if (top) {
        var e = edgeOf(sil, -0.8, -0.6, 22);
        partLabel(ctx, { key: 'L:brain', title: 'Your company brain', tag: '', sub: 'What your agents worked out.', color: col.company.css, ax: top.x, ay: top.y,
          lx: e.x - 14, ly: e.y - 4, align: 'right', a: la * w('company'), dir: [0, -1] });
      }
      var ca = coreAnchor(sil.x - sil.rx * 0.2, H - 40);
      if (ca) partLabel(ctx, { key: 'L:core', title: 'Core brain', tag: '', sub: 'The field\'s shared, vetted knowledge.', hollow: true,
        color: col.core.css, ax: ca.x, ay: ca.y, lx: ca.x - 30, ly: Math.min(H - 40, ca.y + 14), align: 'right', a: la * w('core'), dir: [0, 1] });
      {
        var wc = webLeaderClump();
        if (wc) partLabel(ctx, { key: 'L:web', title: trips ? 'Open web · ' + plural(trips.with + trips.without, 'trip') : 'Open web', color: col.trip.css,
          ax: wc.x, ay: wc.y, lx: wc.x + 18, ly: wc.y - 22, align: 'left', a: la * w('web'), dir: [0, -1] });
      }
    }
    function drawStateLabels(ctx, now, F, sil, intro) {
      if (!reg || !states.length) return;
      var fr = focusOf(F), warnR = F.warn && F.warn.a > 0.05 ? F.warn.r : -1, gA = ghostAmt(now);
      var tooMany = states.length > 8, items = [];
      reg.info.forEach(function (inf, i) {
        if (!inf.count || !states[i]) return;
        var prio = (i === fr ? 3 : 0) + (i === warnR ? 3 : 0) + (hoverItem && hoverItem.kind === 'state' && stateIndex(hoverItem.id) === i ? 2 : 0);
        if (tooMany && prio === 0) return;
        var rv = revealOf(i, now); if (rv < 1 && !reduced) return;
        var fac = facingOf(inf.c, inf.n), cp = proj(toWorld(vadd(inf.c, vscale(inf.n, 0.02))), {});
        // direction from the brain's center to the region, on screen; back-facing regions use their mean
        var m = proj(toWorld(inf.mean || inf.c), {});
        var dx = (fac > 0 ? cp.x : m.x) - sil.x, dy = (fac > 0 ? cp.y : m.y) - sil.y;
        if (Math.hypot(dx, dy) < 4) { dx = 0; dy = -1; }
        var e = edgeOf(sil, dx, dy, 16);
        var op = (fac > 0.05 ? 1 : 0.5) * intro * (states[i].ghost ? gA : 1);
        if (fr >= 0 && i !== fr && i !== warnR) op *= 0.7;
        items.push({ i: i, x: e.x, y: e.y, side: e.dx >= 0 ? 1 : -1, ax: cp.x, ay: cp.y, front: fac > 0.05, op: op, prio: prio });
      });
      // per side: sort by y and keep an 18 px gap
      [-1, 1].forEach(function (sd) {
        var list = items.filter(function (it) { return it.side === sd; }).sort(function (a, b) { return a.y - b.y; });
        for (var k = 1; k < list.length; k++) if (list[k].y - list[k - 1].y < 20) list[k].y = list[k - 1].y + 20;
        var over = list.length ? list[list.length - 1].y - (H - 12) : 0;
        if (over > 0) list.forEach(function (it) { it.y -= over; });
      });
      items.sort(function (a, b) { return b.prio - a.prio; });
      items.forEach(function (it) {
        var st = states[it.i], cls = 'sl' + (it.i === warnR ? ' warn' : it.i === fr ? ' on' : '');
        var r = label('s:' + st.id, st.label || st.id, it.x, it.y, it.op, cls, it.side > 0 ? 'left' : 'right', { dir: [0, 1], sq: 'var(--hb-st-' + it.i + ')' });
        if (!r) return;
        var endX = it.side > 0 ? r.x - 3 : r.x + r.w + 3, endY = r.y + r.h / 2;
        ctx.lineWidth = 1; ctx.strokeStyle = tintS(it.i, 0.38 * it.op);
        ctx.beginPath();
        if (it.front) ctx.moveTo(it.ax, it.ay); else { var e2 = edgeOf(sil, it.x - sil.x, it.y - sil.y, -2); ctx.moveTo(e2.x, e2.y); }
        ctx.lineTo(endX, endY); ctx.stroke();
        if (it.front) { ctx.fillStyle = tintS(it.i, 0.95 * it.op); ctx.beginPath(); ctx.arc(it.ax, it.ay, 3, 0, Math.PI * 2); ctx.fill(); }
      });
    }
    function nearestFrontPoint(sx, sy) {
      var P = cloud.pos, Nn = cloud.nrm, s = {}, best = null, bd = 1e9, step = Math.max(1, Math.floor(cloud.n / 1500));
      for (var i = 0; i < cloud.n; i += step) {
        if (cloud.part[i] !== 0) continue;
        var lp = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        if (facingOf(lp, [Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]]) < 0.35) continue;
        proj(toWorld(lp), s); var d = (s.x - sx) * (s.x - sx) + (s.y - sy) * (s.y - sy);
        if (d < bd) { bd = d; best = { x: s.x, y: s.y }; }
      }
      return best;
    }
    var wallCache = {};
    function wallLine(w) {
      var key = w.p.join(',') + ':' + w.r1 + ':' + w.r2;
      if (wallCache[key]) return wallCache[key];
      var P = cloud.pos, pts = [];
      for (var i = 0; i < cloud.n; i++) {
        if (reg.dB[i] > 0.02 || (reg.region[i] !== w.r1 && reg.region[i] !== w.r2)) continue;
        var d = Math.hypot(P[i * 3] - w.p[0], P[i * 3 + 1] - w.p[1], P[i * 3 + 2] - w.p[2]);
        if (d < 0.3) pts.push(i);
      }
      var out = [];
      if (pts.length > 3) {
        // principal direction of the border points = the wall's direction
        var m = [0, 0, 0]; pts.forEach(function (i) { m[0] += P[i * 3]; m[1] += P[i * 3 + 1]; m[2] += P[i * 3 + 2]; }); m = vscale(m, 1 / pts.length);
        var dir = [1, 0.3, 0.2];
        for (var it = 0; it < 12; it++) {
          var nd = [0, 0, 0];
          pts.forEach(function (i) { var v = [P[i * 3] - m[0], P[i * 3 + 1] - m[1], P[i * 3 + 2] - m[2]], k = vdot(v, dir); nd = vadd(nd, vscale(v, k)); });
          dir = vnorm(nd);
        }
        var bins = 9, acc = [];
        for (var b = 0; b < bins; b++) acc.push([0, 0, 0, 0, 0, 0, 0]);
        pts.forEach(function (i) {
          var v = [P[i * 3] - w.p[0], P[i * 3 + 1] - w.p[1], P[i * 3 + 2] - w.p[2]], t = vdot(v, dir);
          var b = Math.round((t / 0.26 * 0.5 + 0.5) * (bins - 1)); if (b < 0 || b >= bins) return;
          var a = acc[b]; a[0] += P[i * 3]; a[1] += P[i * 3 + 1]; a[2] += P[i * 3 + 2]; a[3] += cloud.nrm[i * 3]; a[4] += cloud.nrm[i * 3 + 1]; a[5] += cloud.nrm[i * 3 + 2]; a[6]++;
        });
        acc.forEach(function (a, b) {
          if (!a[6]) return;
          var p = [a[0] / a[6], a[1] / a[6], a[2] / a[6]], n = vnorm([a[3], a[4], a[5]]);
          var c = Math.abs(b - (bins - 1) / 2) / ((bins - 1) / 2);
          out.push({ p: vadd(p, vscale(n, 0.02)), w: Math.pow(1 - c * c, 0.6) * 0.9 + 0.1 });
        });
      }
      return (wallCache[key] = out);
    }
    function webLeaderClump() {
      var best = null, bv = -1e9, s = {};
      for (var i = 0; i < web.centers.length; i++) {
        var w = webWorld(i); if (webFacing(w) > 0.05) continue;
        proj(w, s); if (s.x < W * 0.55 || s.x > W * 0.9 || s.y < H * 0.08 || s.y > H * 0.45) continue;
        var v = s.x - s.y * 0.8; if (v > bv) { bv = v; best = { x: s.x, y: s.y }; }
      }
      return best;
    }
    function mixCss(a, b, t, al) {
      return 'rgba(' + Math.round(lerp(a[0], b[0], t) * 255) + ',' + Math.round(lerp(a[1], b[1], t) * 255) + ',' + Math.round(lerp(a[2], b[2], t) * 255) + ',' + clamp(al, 0, 1).toFixed(3) + ')';
    }
    function shortTopic(f) {
      var t = String(f.topic || f.claim || f.id);
      return t.length > 32 ? t.slice(0, 31).replace(/\s+\S*$/, '') + '…' : t;
    }
    function strokePath(ctx, path, space, u0, u1, colr, width, alpha, ramp) {
      if (u1 <= u0) return;
      var S = 22, prev = null, s = {};
      for (var i = 0; i <= S; i++) {
        var u = lerp(u0, u1, i / S), p = pathAt(path, u);
        if (space === 'local') p = toWorld(p);
        proj(p, s);
        var cur = { x: s.x, y: s.y, z: s.z };
        if (prev) {
          var k = ramp ? i / S : 1;
          ctx.lineWidth = width; ctx.strokeStyle = colr(alpha * k * k * (0.5 + 0.5 * depthFade(cur.z)));
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(cur.x, cur.y); ctx.stroke();
        }
        prev = cur;
      }
    }

    // ---------------- picking, hover, cards
    function pickAt(x, y, touch) {
      var R = touch ? 22 : 14, best = null, bd = R * R;
      pickCache.forEach(function (p) { var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd && (!best || !(p.extra && best.kind === 'agent'))) { bd = d; best = p; } });
      if (best) return { kind: best.kind, id: best.id, x: best.x, y: best.y };
      var ctr = proj([0, TARGET_Y, 0], {}), bc = brainScreen(), inBrain = Math.hypot((x - bc.x) / bc.rx, (y - bc.y) / bc.ry) < 1;
      // the other companies (ecosystem only)
      if (eco && cam.eco > 0.5 && !inBrain) {
        var so = {};
        for (var oi = 1; oi < eco.comps.length; oi++) {
          var oc = eco.comps[oi]; proj(oc.p, so);
          if (Math.hypot(x - so.x, y - so.y) < Math.max(14, oc.s * 0.95 * so.s)) return { kind: 'company', id: 'other', x: so.x, y: so.y };
        }
      }
      // the core brain: inside its outline on screen, outside your company brain's
      if (eco && !inBrain) {
        var cb = coreBox(), cx = (x - cb.x) / Math.max(8, (cb.right - cb.left) / 2), cy = (y - cb.y) / Math.max(8, (cb.bottom - cb.top) / 2);
        if (cx * cx + cy * cy < 0.85 && x > 0 && y > 0 && x < W && y < H) return { kind: 'core', id: 'core', x: x, y: y };
      }
      // nearest front-facing cortex point within 10 px
      var P = cloud.pos, Nn = cloud.nrm, s = {}, bi = -1, bdd = 100, step = Math.max(1, Math.floor(cloud.n / 6000)), anyNear = false;
      for (var i = 0; i < cloud.n; i += step) {
        var lp = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], wp = toWorld(lp); proj(wp, s);
        var d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < 225) anyNear = true;
        if (d >= bdd) continue;
        if (facingOf(lp, [Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]]) < 0.05) continue;
        bdd = d; bi = i;
      }
      if (bi >= 0 && reg && cloud.part[bi] === 0 && reg.region[bi] >= 0) return { kind: 'state', id: states[reg.region[bi]].id, x: x, y: y };
      if (bi >= 0 || anyNear) return null;
      var dc = Math.hypot(x - ctr.x, y - ctr.y);
      if (cam.eco > 0.5 || dc > basis.rr * 0.82) return { kind: 'web', id: 'web', x: x, y: y };
      return null;
    }
    function sameItem(a, b) { return a && b && a.kind === b.kind && a.id === b.id; }
    function emit(name, v) { listeners[name].slice().forEach(function (fn) { try { fn(v); } catch (e) { if (window.console) console.error(e); } }); }
    function doHover() {
      if (!pointer.inside || drag) return;
      var it = pickAt(pointer.x, pointer.y, false);
      if (!sameItem(it, hoverItem) && !(it == null && hoverItem == null)) {
        hoverItem = it;
        emit('hover', it ? { kind: it.kind, id: it.id } : null);
        if (pointer.type === 'mouse') showCard(it);
        root.style.cursor = it ? 'pointer' : 'grab';
      }
    }
    // facts on file for a state's region right now (what the viewer sees lit)
    function stateCount(i) { var n = 0; facts.forEach(function (f) { if (f.region === i && i >= 0 && visible[f.id]) n++; }); return n; }
    function stateLabelOf(i) { return states[i] ? (states[i].label || stateName(states[i].id)) : ''; }
    // the states the keyboard goes through: those with a region, most facts first
    function keyStates() {
      if (!reg) return [];
      var list = [];
      states.forEach(function (s, i) { if (!s.ghost && reg.info[i] && reg.info[i].count) list.push({ id: s.id, n: stateCount(i), i: i }); });
      list.sort(function (a, b) { return b.n - a.n || a.i - b.i; });
      return list.map(function (x) { return x.id; });
    }
    // a point of a state's region on screen, facing the viewer, near the middle of what shows of it and clear of
    // the facts' discs (so pointing there finds the state, not a fact)
    function regionAnchor(i) {
      var info = reg && reg.info[i]; if (!info || !info.count || !cloud) return null;
      var P = cloud.pos, Nn = cloud.nrm, pts = info.pts, step = Math.max(1, Math.floor(pts.length / 320)), s = {}, front = [], sx = 0, sy = 0;
      var deep = 0.35 * (info.maxD || 0);
      for (var q = 0; q < pts.length; q += step) {
        var j = pts[q], lp = [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]];
        if (facingOf(lp, [Nn[j * 3], Nn[j * 3 + 1], Nn[j * 3 + 2]]) < 0.3) continue;
        proj(toWorld(lp), s); if (s.x < 12 || s.y < 12 || s.x > W - 12 || s.y > H - 12) continue;
        // well inside the region, away from its borders, so the point under it is this state's
        front.push([s.x, s.y, reg.dB[j] > deep]); sx += s.x; sy += s.y;
      }
      if (!front.length) { var c = proj(toWorld(info.mean || info.c), {}); return { x: c.x, y: c.y, front: false, share: 0 }; }
      sx /= front.length; sy /= front.length;
      var discs = []; facts.forEach(function (f) { if (f.p && visible[f.id]) { var fs = proj(toWorld(f.p), {}); discs.push([fs.x, fs.y]); } });
      var best = null, bd = 1e18;
      [true, false].forEach(function (inner) {
        if (best) return;
        front.forEach(function (p) {
          if (inner && !p[2]) return;
          for (var k = 0; k < discs.length; k++) if (Math.hypot(p[0] - discs[k][0], p[1] - discs[k][1]) < 18) return;
          var d = (p[0] - sx) * (p[0] - sx) + (p[1] - sy) * (p[1] - sy); if (d < bd) { bd = d; best = p; }
        });
      });
      if (!best) best = front[0];
      return { x: best[0], y: best[1], front: true, share: front.length / Math.ceil(pts.length / step) };
    }
    // a state pointed at from outside (or with the arrow keys): it lights, the turn holds, and it faces the viewer
    function pointAt(id, opt) {
      opt = opt || {};
      var i = id == null ? -1 : stateIndex(id);
      pointed = i >= 0 ? id : null;
      if (i >= 0 && opt.turn !== false && modeName !== 'ecosystem' && reg && reg.info[i]) spinToFace(reg.info[i].mean || reg.info[i].c, reduced ? 0 : 600);
      if (opt.card) { var a = i >= 0 ? regionAnchor(i) : null; showCard(i >= 0 ? { kind: 'state', id: id, x: a ? a.x : W / 2, y: a ? a.y : H / 2, track: true } : null); }
      else if (cardItem && cardItem.track) showCard(null);
      if (opt.emit) emit('point', i >= 0 ? { id: id, label: stateLabelOf(i), facts: stateCount(i) } : null);
    }
    function cardHtml(it) {
      if (it.kind === 'fact') {
        var f = factById[it.id]; if (!f) return null;
        var src = f.source || {};
        var st = states[f.region] ? states[f.region].label : f.stateId;
        card.style.setProperty('--sq', 'var(--hb-st-' + f.region + ')');
        return '<div class="t"><i class="sq"></i>' + esc(st) + ' · ' + esc(lowerFirst(f.topic || 'fact')) + '</div>' +
          (f.claim ? '<div class="c">' + esc(f.claim) + '</div>' : '') +
          '<div class="m">' + esc(src.domain || (src.kind === 'model' ? 'Written by the model' : 'No source')) + (listeners.pick.length ? ' · click for all ' + esc(st) + ' facts' : '') + '</div>';
      }
      if (it.kind === 'state') {
        var i = stateIndex(it.id), lab = stateLabelOf(i) || it.id, n = stateCount(i);
        card.style.setProperty('--sq', 'var(--hb-st-' + i + ')');
        return '<div class="t"><i class="sq"></i>' + esc(lab) + ' · ' + n + ' fact' + (n === 1 ? '' : 's') + ' on file</div>' +
          (listeners.pick.length && n ? '<div class="m">' + (pointer.type === 'mouse' || it.track ? 'Click to see them' : 'Tap to see them') + '</div>' : '');
      }
      if (it.kind === 'agent') return it.id === 'without' ? '<div class="t">Agent without Habitat</div><div>Researches every question on the web.</div>' : '<div class="t">Agent on Habitat</div><div>Asks your company brain first. Goes to the web only for what is missing.</div>';
      if (it.kind === 'web') return '<div class="t">Open web</div><div>Made for people. Every trip here costs time and money.</div>';
      if (it.kind === 'core') return '<div class="t">Core brain</div><div>The field\'s shared, vetted knowledge, under every company\'s brain. These runs start the company brain empty so you can watch it learn.</div>';
      if (it.kind === 'company') return '<div class="t">Other companies</div><div>Each company keeps its own private brain, on the same core.</div>';
      return null;
    }
    function showCard(it) {
      if (!cardsOn) return;
      cardItem = it;
      var html = it && cardHtml(it);
      if (!html) { card.style.display = 'none'; cardItem = null; return; }
      if (card.innerHTML !== html) card.innerHTML = html;
      card.style.display = 'block';
      placeCard(it.x, it.y);
    }
    function placeCard(px, py) {
      var cw = card.offsetWidth, ch = card.offsetHeight;
      var x = px + 16, y = py - ch / 2;
      if (x + cw > W - 8) x = px - 16 - cw;
      x = clamp(x, 8, Math.max(8, W - cw - 8)); y = clamp(y, 8, Math.max(8, H - ch - 8));
      var tf = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
      if (card.style.transform !== tf) card.style.transform = tf;
    }

    // ---------------- input
    function localXY(e) { var r = ov.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function onDown(e) {
      if (e.button != null && e.button > 0) return;
      var p = localXY(e);
      drag = { id: e.pointerId, x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false, hist: [[nowFn(), p.x, p.y]], type: e.pointerType || 'mouse' };
      spinVel = 0; spinTween = null; lastInteract = nowFn();
      if (e.pointerType !== 'touch') { try { ov.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } }
    }
    function onMove(e) {
      var p = localXY(e);
      pointer.x = p.x; pointer.y = p.y; pointer.inside = true; pointer.moved = true; pointer.type = e.pointerType || 'mouse';
      if (!att.ext) { att.on = true; att.x = p.x; att.y = p.y; }
      if (!drag || drag.id !== e.pointerId) return;
      var dx = p.x - drag.x, dy = p.y - drag.y;
      if (Math.hypot(p.x - drag.sx, p.y - drag.sy) > 4) drag.moved = true;
      if (modeName === 'ecosystem') {
        ecoYaw = clamp(ecoYaw + dx * 0.004, -0.5, 0.5);
        if (drag.type !== 'touch') pitchOff = clamp(pitchOff + dy * 0.003, -8 * DEG, 16 * DEG);
      } else {
        spin += dx * 0.008;
        if (drag.type !== 'touch') pitchOff = clamp(pitchOff + dy * 0.005, -35 * DEG - cam.pitch, 35 * DEG - cam.pitch);
      }
      drag.x = p.x; drag.y = p.y; lastInteract = nowFn();
      var now = nowFn(); drag.hist.push([now, p.x, p.y]);
      while (drag.hist.length > 2 && now - drag.hist[0][0] > 80) drag.hist.shift();
      if (drag.moved && cardItem && pointer.type === 'mouse') showCard(null);
    }
    function onUp(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var d = drag; drag = null; lastInteract = nowFn();
      var h = d.hist; if (h.length > 1) { var a = h[0], b = h[h.length - 1], dt = b[0] - a[0]; if (dt > 0) { if (modeName === 'ecosystem') ecoVel = (b[1] - a[1]) * 0.004 / dt; else spinVel = (b[1] - a[1]) * 0.008 / dt; } }
      if (!d.moved) {
        var p = localXY(e), it = pickAt(p.x, p.y, d.type === 'touch');
        if (it) emit('pick', { kind: it.kind, id: it.id });
        // a state or a fact opens the page's list of that state's facts, when the page listens: no card on top of it
        if (it && (it.kind === 'state' || it.kind === 'fact') && listeners.pick.length) showCard(null);
        else if (d.type === 'touch' || d.type === 'pen') { if (sameItem(it, cardItem)) showCard(null); else showCard(it); }
        else showCard(it);
      }
    }
    function onCancel(e) { if (drag && drag.id === e.pointerId) drag = null; }
    function onLeave() { pointer.inside = false; if (!att.ext) att.on = false; if (hoverItem) { hoverItem = null; emit('hover', null); } if (pointer.type === 'mouse' && !(cardItem && cardItem.track)) showCard(null); }
    function onKey(e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); lastInteract = nowFn();
        var d = (e.key === 'ArrowLeft' ? -15 : 15) * DEG;
        if (modeName === 'ecosystem') { ecoYaw = clamp(ecoYaw + d * 0.6, -0.5, 0.5); ecoVel = 0; }
        else spinTween = { from: spin, to: spin + d, t0: nowFn(), dur: reduced ? 1 : 300 };
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // go through the states, most facts first; each one lights, turns to face the viewer and says its count
        var list = keyStates(); if (!list.length) return;
        e.preventDefault(); lastInteract = nowFn();
        var at = list.indexOf(pointed), dn = e.key === 'ArrowDown';
        pointAt(list[at < 0 ? (dn ? 0 : list.length - 1) : (at + (dn ? 1 : -1) + list.length) % list.length], { card: true, emit: true });
      } else if (e.key === 'Enter' && pointed != null) {
        e.preventDefault();
        emit('pick', { kind: 'state', id: pointed, via: 'key' });
        if (listeners.pick.length) showCard(null);
      } else if (e.key === 'Escape') {
        if (pointed != null || cardItem) { pointAt(null, { emit: true }); showCard(null); }
      }
    }
    ov.addEventListener('pointerdown', onDown);
    ov.addEventListener('pointermove', onMove);
    ov.addEventListener('pointerup', onUp);
    ov.addEventListener('pointercancel', onCancel);
    ov.addEventListener('pointerleave', onLeave);
    container.addEventListener('keydown', onKey);
    root.style.cursor = 'grab';

    var ro = null, io = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(function () { resize(); }); ro.observe(container); }
    else window.addEventListener('resize', resize);
    function onVis() { hidden = document.visibilityState === 'hidden'; pauseChanged(); }
    document.addEventListener('visibilitychange', onVis);
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (entries) { offscreen = !entries[entries.length - 1].isIntersecting; pauseChanged(); });
      io.observe(container);
    }
    function pauseChanged() {
      if (isPaused()) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        anims.slice().forEach(function (a) { finishAnim(a, true); });
      } else { lastFrame = nowFn(); if (!raf) loop(); }
    }

    // ---------------- boot
    var genTimer = 0;
    function measure(cl) {
      var P = cl.pos, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, x1 = 0;
      for (var i = 0; i < cl.n; i++) {
        var x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2];
        if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; if (x > x1) x1 = x;
      }
      ext = { hy: (y1 - y0) / 2, cy: (y1 + y0) / 2, hl: Math.max((z1 - z0) / 2, x1) };
    }
    function startAmbient(events, opt) {
      stopAmbient();
      var list = (events || []).filter(function (e) { return e && typeof e === 'object'; });
      if (!list.length) return;
      ambientRun = { events: list, i: 0, snap: Object.assign({}, visible), uses: facts.map(function (f) { return f.uses || 0; }), timer: 0, gap: (opt && opt.gapMs) || 1500 };
      ambientRun.timer = setTimeout(ambientNext, (opt && opt.delayMs) || 2600);
    }
    function ambientNext() {
      var A = ambientRun; if (!A || anims.length) return;
      clearTimeout(A.timer);
      A.timer = setTimeout(function () {
        if (ambientRun !== A) return;
        if (modeName !== 'hero' || isPaused() || drag) { A.timer = setTimeout(ambientNext, 1000); return; }
        if (A.i >= A.events.length) { A.i = 0; restoreAmbient(A); }
        var first = A.events[A.i], batch = [first]; A.i++;
        while (A.i < A.events.length && first.n != null && A.events[A.i].n === first.n) batch.push(A.events[A.i++]);
        batch.forEach(function (ev) { play(Object.assign({}, ev, { _ambient: true })); });
      }, A.i >= A.events.length ? 3200 : A.gap);
    }
    function restoreAmbient(A) {
      visible = Object.assign({}, A.snap);
      facts.forEach(function (f, i) { f.uses = A.uses[i] || 0; f.landedAt = null; });
      marks = { walls: {}, sites: {} }; factTags = {}; regionGlow = {};
      updateSharpTargets(true); updateAria();
    }
    function stopAmbient() {
      var A = ambientRun; if (!A) return;
      ambientRun = null; clearTimeout(A.timer);
      anims.slice().forEach(function (a) { if (a.ambient) finishAnim(a, true); });
      restoreAmbient(A);
    }
    function boot() {
      var t = TIERS[tierName === 'c2d' ? 'c2d' : 'high'];
      var count = tierName === 'c2d' ? TIERS.c2d.cortex : TIERS[tierName].cortex;
      var coreCount = tierName === 'c2d' ? TIERS.c2d.core : TIERS[tierName].core;
      var webCount = tierName === 'c2d' ? TIERS.c2d.web : TIERS[tierName].web;
      void t;
      var started = nowFn(), took2D = false;
      if (kind === 'webgl' && !options._now) {
        genTimer = setTimeout(function () {
          // generation is slow: start over with the light canvas version
          took2D = true; kind = 'canvas2d'; tierName = 'c2d'; tier = TIERS.c2d;
          buildAsync({ n: TIERS.c2d.cortex, core: TIERS.c2d.core, coreLv: 14 }, true).then(function (cl) { finishBoot(cl, TIERS.c2d.web); });
        }, options._genTimeout || 4000);
      }
      buildAsync({ n: count, core: coreCount, coreLv: tierName === 'c2d' ? 14 : tierName === 'low' ? 20 : 26 }, !!options._syncGen).then(function (cl) {
        clearTimeout(genTimer);
        if (took2D || destroyed) return;
        void started;
        finishBoot(cl, webCount);
      });
    }
    function finishBoot(cl, webCount) {
      if (destroyed || ready) return;
      cloud = cl;
      web = geoMain().web(webCount);
      knn = buildKnn(cloud);
      measure(cloud);
      setupDocks();
      setupEco();
      buildSurfGrid();
      if (kind === 'webgl') {
        try { initGL(); } catch (e) { if (window.console) console.warn('HabitatBrain: WebGL failed, using the 2D version', e && e.message); disposeGL(); kind = 'canvas2d'; tierName = 'c2d'; }
      }
      if (kind === 'canvas2d') {
        if (gl) disposeGL();
        var fresh = document.createElement('canvas'); fresh.className = 'hb-gl'; place(fresh, { width: '100%', height: '100%', display: 'block' }); root.replaceChild(fresh, glCanvas); glCanvas = fresh;
        init2D();
      }
      rebuildRegions();
      ready = true; readyAt = nowFn();
      resize();
      root.style.opacity = '1';
      if (reduced) root.style.transition = 'opacity .4s ease';
      readyResolve(api);
      loop();
    }

    // ---------------- public api
    var api = {
      get kind() { return kind; },
      setStates: function (list) {
        stopAmbient();
        states = (list || []).filter(function (s) { return s && s.id != null; }).map(function (s) { return { id: s.id, label: s.label, tint: s.tint }; });
        marks = { walls: {}, sites: {} };
        if (cloud) { rebuildRegions(); }
      },
      setFacts: function (list) {
        facts = []; factById = {};
        (list || []).forEach(function (f) {
          if (!f || f.id == null) return;
          if (stateIndex(f.stateId) < 0) { if (window.console) console.warn('HabitatBrain: fact ' + f.id + ' has an unknown state ' + f.stateId + ', skipped'); return; }
          var o = { id: f.id, stateId: f.stateId, topic: f.topic, claim: f.claim, source: f.source || {}, learnedAtStep: f.learnedAtStep || 0, region: -1, p: null, n: null, uses: +f.uses || 0 };
          facts.push(o); factById[o.id] = o;
        });
        stopAmbient();
        // the state with the most facts straddles the hemispheres; rebuild only if that changed
        if (cloud && pickHub() !== hubId) rebuildRegions(); else placeFacts();
        updateSharpTargets(true); updateAria();
      },
      setVisibleFacts: function (ids) {
        stopAmbient();
        var next = {}; (ids || []).forEach(function (id) { next[id] = true; });
        // going back (a restart or a jump to an earlier step) clears what the run had left drawn
        var back = Object.keys(visible).some(function (id) { return visible[id] && !next[id]; });
        if (back) { marks = { walls: {}, sites: {} }; facts.forEach(function (f) { f.uses = 0; f.landedAt = null; }); regionGlow = {}; refusedUntil = {}; firstSeen = {}; readUntil = 0; heldSpin = null; }
        visible = next;
        updateSharpTargets(true); updateAria();
      },
      // optional: the run's distinct source sites [{ domain, count }]; a trip lands on its fact's site and names it
      setSites: function (list) {
        siteDomains = (list || []).filter(function (x) { return x && x.domain; }).map(function (x) { return String(x.domain); });
        siteDomains.forEach(function (d) { if (siteOf[d] == null && web) siteOf[d] = hashStr(d) % web.centers.length; });
      },
      // optional: the run's web trip counts so far { with, without }, shown under each agent; null hides them
      setTrips: function (t) { trips = t && typeof t === 'object' ? { with: Math.max(0, +t.with || 0), without: Math.max(0, +t.without || 0) } : null; },
      // optional: in the opening, replay a few recorded events in a loop (null stops). The page passes the run's own events.
      ambient: function (events, opt) { if (!events) stopAmbient(); else if (ready) startAmbient(events, opt); else readyP.then(function () { startAmbient(events, opt); }); },
      play: play,
      focusState: function (id) {
        focusRegion = id == null ? -1 : stateIndex(id);
        if (focusRegion >= 0 && modeName === 'ask' && reg && reg.info[focusRegion]) spinToFace(reg.info[focusRegion].mean || reg.info[focusRegion].c, 900);
      },
      focusFact: function (id) { focusFactId = id == null ? null : id; },
      focusAgent: function (id) { focusAgentId = id === 'with' || id === 'without' ? id : null; },
      // 1.3.0: the states as the viewer sees them: [{ id, label, facts, tint }], facts = what is on file and lit now,
      // tint = the region's color ('rgb(r,g,b)')
      states: function () {
        return states.filter(function (s) { return !s.ghost; }).map(function (s) {
          var i = stateIndex(s.id), t = tints[i];
          return { id: s.id, label: stateLabelOf(i), facts: stateCount(i), tint: t ? 'rgb(' + Math.round(t[0] * 255) + ',' + Math.round(t[1] * 255) + ',' + Math.round(t[2] * 255) + ')' : null };
        });
      },
      // 1.3.0: where a state's region shows in the box right now, { x, y, front } in px from its top left, or null
      stateAnchor: function (id) { var i = stateIndex(id); return i >= 0 ? regionAnchor(i) : null; },
      // 1.3.0: light one state from outside (a list, an open panel) and hold the turn; null lets go.
      // opt: { turn: false } keeps the brain where it is, { card: true } shows "Texas · 7 facts on file" beside it
      pointState: function (id, opt) { pointAt(id == null ? null : id, opt || {}); },
      // 1.3.0: areas the page keeps for its own words over the brain, [{ x, y, w, h }] in px from the box's top left
      keepClear: function (list) { clearRects = (list || []).filter(function (r) { return r && r.w > 0 && r.h > 0; }).map(function (r) { return { x: +r.x, y: +r.y, w: +r.w, h: +r.h }; }); },
      setMode: function (m) {
        if (!MODES[m] || m === modeName) return;
        if (m !== 'hero') stopAmbient();
        ecoYaw = Math.atan2(Math.sin(ecoYaw), Math.cos(ecoYaw)); ecoVel = 0;
        if (m !== 'ecosystem') ecoYaw = 0;
        if (!ready) { modeName = m; heroAmt = m === 'hero' ? 1 : 0; return; }
        prevMode = modeName; modeName = m; modeT0 = nowFn(); pitchOff = 0; setCamTarget(m, false); updateAria();
        if (m === 'ask' && focusRegion >= 0 && reg && reg.info[focusRegion]) spinToFace(reg.info[focusRegion].mean || reg.info[focusRegion].c, 900);
      },
      // make one part of the place stand out: 'agents' | 'company' | 'core' | 'web', or null for none
      highlight: function (part) {
        var p = PARTS.indexOf(part) >= 0 ? part : null;
        if (p === hlPart) return;
        hlFrom = { w: Object.assign({}, hlW), b: Object.assign({}, hlB) };
        hlPart = p; hlT0 = nowFn();
        updateAria();
      },
      on: function (name, fn) {
        if (!listeners[name] || typeof fn !== 'function') return function () { };
        listeners[name].push(fn);
        return function () { var i = listeners[name].indexOf(fn); if (i >= 0) listeners[name].splice(i, 1); };
      },
      resize: resize,
      // 1.4.0: the viewer's pointer, in px from the box's top left (outside the box too), so the opening can lean
      // toward it and light the points under it; null lets go. Only the opening uses it.
      attend: function (x, y) {
        if (x == null || y == null || !isFinite(x) || !isFinite(y)) { att.ext = false; att.on = false; return; }
        att.ext = true; att.on = true; att.x = +x; att.y = +y; pointer.type = 'mouse';
      },
      pause: function () { userPaused = true; pauseChanged(); },
      resume: function () { userPaused = false; pauseChanged(); },
      destroy: function () {
        if (destroyed) return;
        anims.slice().forEach(function (a) { finishAnim(a, true); });
        destroyed = true;
        if (raf) cancelAnimationFrame(raf);
        clearTimeout(genTimer); clearTimeout(lostTimer);
        ov.removeEventListener('pointerdown', onDown); ov.removeEventListener('pointermove', onMove); ov.removeEventListener('pointerup', onUp);
        ov.removeEventListener('pointercancel', onCancel); ov.removeEventListener('pointerleave', onLeave);
        container.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVis);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
        if (io) io.disconnect();
        disposeGL();
        if (root.parentNode) root.parentNode.removeChild(root);
        listeners = { pick: [], hover: [], point: [] };
      },
      _debug: {
        ready: readyP,
        get pointCount() { return cloud ? (gl ? gl.geo.drawRange.count === Infinity ? cloud.n : Math.min(cloud.n, gl.geo.drawRange.count) : c2 ? c2.n : cloud.n) : 0; },
        get tier() { return tierName; },
        get regions() { return reg ? reg.info.map(function (f, i) { return { id: states[i] && states[i].id, points: f.count }; }) : []; },
        get balance() { if (!reg || !reg.info.length) return null; var c = reg.info.map(function (f) { return f.count; }).filter(function (x) { return x > 0; }); return +(Math.max.apply(null, c) / Math.min.apply(null, c)).toFixed(3); },
        get borders() { return reg ? reg.borders.map(function (b) { return (states[b.a] && states[b.a].id) + '|' + (states[b.b] && states[b.b].id) + ':' + b.runs.length; }) : []; },
        get drawCalls() { return gl ? gl.renderer.info.render.calls : null; },
        get glPoints() { return gl ? gl.renderer.info.render.points : null; },
        get marks() { return marks; },
        get ghost() { return ghost; },
        get fps() { return frameTimes.length ? Math.round(1000 / (frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length)) : null; },
        setSpin: function (deg) { spin = deg * DEG; spinTween = null; spinVel = 0; },
        setPitch: function (deg) { pitchOff = deg * DEG - cam.pitch; },
        setOrbit: function (deg) { ecoYaw = deg * DEG; ecoVel = 0; },
        get mode() { return modeName; },
        // the labels on screen now: key, text, opacity and position
        get labels() {
          return Object.keys(labelPool).filter(function (k) { return labelPool[k].op && labelPool[k].op !== '0.00'; }).map(function (k) {
            var L = labelPool[k]; return { key: k, text: L.el.textContent, op: +L.op, at: L.tx, w: L.w, h: L.h };
          });
        },
        get screen() {
          if (!eco) return null; var s0 = {};
          return { sil: silNow, core: coreBox(), comps: eco.comps.map(function (o) { proj(o.p, s0); return { x: Math.round(s0.x), y: Math.round(s0.y), r: Math.round(o.s * 0.95 * s0.s) }; }) };
        },
        get timing() { return { logic: +timing.logic.toFixed(2), render: +timing.render.toFixed(2), overlay: +timing.overlay.toFixed(2), frames: timing.frames }; },
        get eco() { return +cam.eco.toFixed(3); },
        get highlight() { return { part: hlPart, w: Object.assign({}, hlW), b: Object.assign({}, hlB) }; },
        // points drawn per layer right now (your brain, the core, other companies, the open web)
        get layers() {
          var you = gl ? (gl.geo.drawRange.count === Infinity ? cloud.n : Math.min(cloud.n, gl.geo.drawRange.count)) : c2 ? Math.round(c2.n * lerp(1, 0.7, cam.eco * (1 - cam.you))) : 0;
          var core = cloud ? (gl ? cloud.cc.lev.length : (c2 ? c2.coreIdx.length : 0)) : 0;
          var oth = gl ? (gl.opts.visible ? gl.oM * (eco.comps.length - 1) : 0) : (c2 && cam.eco > 0.01 ? c2.no * (eco.comps.length - 1) : 0);
          var webN = web ? (gl ? (gl.webG.visible ? web.pos.length / 3 : 0) : (c2 ? c2.nw : 0)) : 0;
          return { you: you, core: core, others: oth, web: webN, total: you + core + oth + webN };
        },
        frame: function () { frame(); },
        probe: function () {
          var F = frameFx || {}; var out = { paths: [], marks: Object.keys(marks.walls).map(function (k) { var m = marks.walls[k]; return k + "x" + m.count + "@" + m.X.map(function (v) { return v.toFixed(2); }).join(","); }) };
          (F.paths || []).forEach(function (p) {
            var a = pathAt(p.path, 0), b = pathAt(p.path, 1), h = pathAt(p.path, p.u);
            if (p.space === 'local') { a = toWorld(a); b = toWorld(b); h = toWorld(h); }
            var A = proj(a, {}), B = proj(b, {}), Hh = proj(h, {});
            out.paths.push({ sp: p.space, L: +p.path.L.toFixed(2), u: +p.u.toFixed(2), a: [A.x | 0, A.y | 0], b: [B.x | 0, B.y | 0], h: [Hh.x | 0, Hh.y | 0], al: p.a });
          });
          if (F.wall) { var wp = proj(toWorld(F.wall.p), {}); var cnt = 0; for (var i = 0; i < cloud.n; i++) { if (reg.dB[i] < 0.03 && (reg.region[i] === F.wall.r1 || reg.region[i] === F.wall.r2) && Math.hypot(cloud.pos[i * 3] - F.wall.p[0], cloud.pos[i * 3 + 1] - F.wall.p[1], cloud.pos[i * 3 + 2] - F.wall.p[2]) < 0.25) cnt++; }
            out.wall = { amt: F.wall.amt, r1: F.wall.r1, r2: F.wall.r2, xy: [wp.x | 0, wp.y | 0], n: cnt, p: F.wall.p.map(function (v) { return +v.toFixed(2); }) }; } out.anims = anims.length;
          var stub = { set lineCap(v) {}, set lineWidth(v) {}, set strokeStyle(v) {}, set lineDashOffset(v) {}, setLineDash: function () {}, beginPath: function () {}, moveTo: function () {}, lineTo: function () {}, stroke: function () {} };
          out.markAt = Object.keys(marks.walls).map(function (k) { var r = drawWallMark(stub, marks.walls[k]); return r ? [r.x | 0, r.y | 0, +r.f.toFixed(2)] : null; });
          return out;
        }
      }
    };
    boot();
    return api;
  }

  window.HabitatBrain = { create: create, version: '1.4.0', modes: Object.keys(MODES), parts: PARTS.slice(), _geo: Geo, _dev: { assignRegions: assignRegions, buildKnn: buildKnn, carveGhost: carveGhost } };
})();
