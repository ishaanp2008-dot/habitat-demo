/* Habitat centerpiece: the company brain and its ecosystem.
 * Defines window.HabitatBrain.create(container, options). See SPEC-B (section 6) for the interface.
 * WebGL through three.js r128 (global THREE) when present; otherwise a canvas2d version of the same model.
 * Every mark is data: regions are the run's states, nodes are the run's facts, pulses are recorded steps. */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  var DEFAULT_NOTICE = 'Agent research from public sources. Not legal advice. Not reviewed by a lawyer.';
  var TOKENS = {
    bg: ['--brain-bg', '#07080A'], ink: ['--brain-ink', '#C9D2E3'], accent: ['--brain-accent', '#F5A524'],
    refuse: ['--brain-refuse', '#FF6B5A'], other: ['--brain-other', '#8A93A6'], web: ['--brain-web', '#3A4458'],
    dim: ['--brain-dim', '#5B6478']
  };
  var TIERS = {
    high: { cortex: 26000, core: 4000, web: 3000, pr: 2 },
    auto: { cortex: 18000, core: 3200, web: 2000, pr: 1.5 },
    low: { cortex: 9000, core: 1800, web: 1200, pr: 1 },
    c2d: { cortex: 3500, core: 1000, web: 600, pr: 1 }
  };
  var MODES = {
    // fill: the brain's height as a share of the box height; fillW: its length as a share of the box width
    // (the smaller wins); ring: the open web's radius as a multiple of the brain's half length
    hero: { yaw: -62, pitch: 18, fill: 0.70, fillW: 0.64, ring: 1.22, base: 2.3, gain: 1.7 },
    race: { yaw: -58, pitch: 22, fill: 0.72, fillW: 0.66, ring: 1.10, base: 2.1, gain: 1.65 },
    ask: { yaw: -58, pitch: 22, fill: 0.70, fillW: 0.66, ring: 1.12, base: 2.1, gain: 1.6 },
    rest: { yaw: -62, pitch: 16, fill: 0.64, fillW: 0.62, ring: 1.22, base: 2.3, gain: 1.7 }
  };
  // State hues: the page's own state tokens when it has them (--st-ca ...), so a CA row and the CA region match.
  var HUE_KEY = { california: 'ca', florida: 'fl', georgia: 'ga', new_york: 'ny', ohio: 'oh', texas: 'tx' };
  var HUE_ORDER = ['ca', 'fl', 'ga', 'ny', 'oh', 'tx'];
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
      var cf = 0.85, ck = thin(NC, false, cf);
      if (ck.length < NC * 0.95) { cf *= Math.sqrt(ck.length / (NC * 1.04)); ck = thin(NC, false, cf); }
      if (ck.length > NC) ck.length = NC;
      var core = new Float32Array(ck.length * 3);
      for (i = 0; i < ck.length; i++) { k = ck[i]; core[i * 3] = cand[k * 3] * 0.55; core[i * 3 + 1] = cand[k * 3 + 1] * 0.55; core[i * 3 + 2] = cand[k * 3 + 2] * 0.55; }
      return { n: n, pos: pos, nrm: nrm, groove: groove, crest: crest, deep: deep, part: part, core: core, area: area };
    }

    function web(count) {
      // 48 sites: tight clumps of 12 to 20 points, so a trip out has a destination
      var rnd = mulberry32(SEED + 99), C = 48, centers = [], i;
      for (i = 0; i < C; i++) {
        var y = 0.86 * (1 - 2 * (i + 0.5) / C), r = Math.sqrt(1 - y * y), th = i * 2.399963 + (rnd() - 0.5) * 0.4;
        var d = [r * Math.cos(th), y + (rnd() - 0.5) * 0.06, r * Math.sin(th)];
        var l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); centers.push([d[0] / l, d[1] / l, d[2] / l]);
      }
      var sizes = [], tot = 0;
      for (i = 0; i < C; i++) { var s = 12 + Math.floor(rnd() * 9); sizes.push(s); tot += s; }
      var scale = Math.min(1, count / tot);
      var pts = [], off = [], clump = [];
      function gauss() { return (rnd() + rnd() + rnd() - 1.5) * 1.15; }
      for (i = 0; i < C; i++) {
        var c = centers[i], m = Math.max(4, Math.round(sizes[i] * scale));
        for (var j = 0; j < m; j++) {
          var p = [c[0] + gauss() * 0.045 / 3.0, c[1] + gauss() * 0.045 / 3.0, c[2] + gauss() * 0.045 / 3.0];
          var L = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
          pts.push(p[0] / L, p[1] / L, p[2] / L); off.push((rnd() * 2 - 1) * 0.08); clump.push(i);
        }
      }
      return { centers: centers, pos: new Float32Array(pts), off: new Float32Array(off), clump: new Float32Array(clump) };
    }
    return { build: build, web: web, sdf: sdf, grad: grad, project: project, noise: sn };
  }

  var GEO_MAIN = null;
  function geoMain() { return GEO_MAIN || (GEO_MAIN = Geo()); }

  function buildAsync(opt, sync) {
    return new Promise(function (resolve) {
      function local() { resolve(geoMain().build(opt)); }
      if (sync || typeof Worker === 'undefined' || typeof Blob === 'undefined' || !window.URL) { setTimeout(local, 0); return; }
      var w, url, done = false;
      try {
        var src = 'var G=(' + Geo.toString() + ')();onmessage=function(e){var r=G.build(e.data);' +
          'postMessage(r,[r.pos.buffer,r.nrm.buffer,r.groove.buffer,r.crest.buffer,r.deep.buffer,r.part.buffer,r.core.buffer]);};';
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
  var STYLE_ID = 'hb-style-v2';
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style'); s.id = STYLE_ID;
    s.textContent = [
      '.hb-root{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;touch-action:pan-y;-webkit-user-select:none;user-select:none;opacity:0;transition:opacity .6s ease;-webkit-tap-highlight-color:transparent}',
      '.hb-root canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:pan-y}',
      '.hb-labels{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none}',
      '.hb-l{position:absolute;left:0;top:0;white-space:nowrap;font-size:11px;line-height:14px;letter-spacing:.01em;color:var(--hb-ink);will-change:transform,opacity;font-feature-settings:"tnum" 1}',
      '.hb-l.st{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--hb-ink)}',
      '.hb-l.st.on{color:#fff}',
      '.hb-l.ld{color:var(--hb-ink)}',
      '.hb-l.ld b{font-weight:500;color:#fff}',
      '.hb-l.mute{color:var(--hb-dim)}',
      '.hb-l.ag{color:var(--hb-accent)}',
      '.hb-l.ago{color:var(--hb-other)}',
      '.hb-l.q{font-size:11px;letter-spacing:.06em;color:var(--hb-accent)}',
      '.hb-l.qo{font-size:11px;letter-spacing:.06em;color:var(--hb-other)}',
      '.hb-l.fact{color:#fff;padding:2px 6px;border-radius:3px;background:rgba(8,9,12,.72);border:1px solid rgba(245,165,36,.35)}',
      '.hb-l.refuse{color:var(--hb-refuse);padding:2px 6px;border-radius:3px;background:rgba(8,9,12,.78);border:1px solid rgba(255,107,90,.4)}',
      '.hb-card{position:absolute;left:0;top:0;max-width:280px;min-width:180px;box-sizing:border-box;padding:10px 12px;border-radius:8px;background:rgba(11,13,17,.94);border:1px solid rgba(201,210,227,.14);box-shadow:0 8px 24px rgba(0,0,0,.4);color:var(--hb-ink);font-size:12px;line-height:1.45;pointer-events:auto;display:none;z-index:2}',
      '.hb-card .k{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--hb-dim);margin-bottom:4px}',
      '.hb-card .t{color:#fff;font-weight:500;margin-bottom:4px}',
      '.hb-card .c{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:6px}',
      '.hb-card a{color:var(--hb-accent);text-decoration:none}',
      '.hb-card .n{margin-top:6px;font-size:10.5px;color:var(--hb-dim)}',
      '.hb-card .m{color:var(--hb-dim)}',
      '.hb-root .hb-labels .hb-l{text-shadow:0 0 2px #0A0C0F,0 0 2px #0A0C0F,0 0 5px #0A0C0F}',
      '.hb-root .hb-labels .hb-l.sl{font:600 12px/16px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);font-stretch:normal;letter-spacing:0;text-transform:none;color:var(--text-2,#ACB2B9);padding:2px 7px 2px 6px;border-radius:4px;background:rgba(7,8,10,.72);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.sl::before{content:"";display:inline-block;width:6px;height:6px;border-radius:1px;background:var(--sq,#9AA1A8);margin-right:6px;vertical-align:1px}',
      '.hb-root .hb-labels .hb-l.sl.on{color:var(--text-1,#EEF0F3)}',
      '.hb-root .hb-labels .hb-l.sl.warn{color:var(--hb-refuse)}',
      '.hb-root .hb-labels .hb-l.refuse{font:600 12px/16px var(--sans,"Archivo Local",Archivo,system-ui,sans-serif);font-stretch:normal;letter-spacing:0;color:var(--hb-refuse);padding:3px 8px;border-radius:4px;background:rgba(10,12,15,.9);border:1px solid var(--hb-refuse);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.refuse-s{font-size:10.5px;color:var(--hb-refuse);opacity:.85}',
      '.hb-root .hb-labels .hb-l.fact{padding:2px 6px;border-radius:4px;background:rgba(10,12,15,.85);text-shadow:none}',
      '.hb-root .hb-labels .hb-l.cnt{font-size:10.5px;color:var(--text-3,#818890)}',
      '.hb-root .hb-labels .hb-l.site{font-size:10.5px;color:var(--hb-ink)}',
      '.hb-root .hb-labels .hb-l.cap{font-size:10.5px;color:var(--text-3,#818890)}',
      '.hb-root .hb-labels .hb-l.ld.lead{color:var(--text-1,#EEF0F3)}',
      '.hb-root .hb-labels .hb-l.ld.off{color:var(--text-3,#818890);padding:1px 7px;border-radius:999px;border:1px dashed rgba(201,210,227,.28);background:rgba(10,12,15,.7);text-shadow:none}'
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
  function readTokens(el) {
    var cs = window.getComputedStyle(el), o = {};
    Object.keys(TOKENS).forEach(function (k) {
      var raw = cs.getPropertyValue(TOKENS[k][0]).trim(), rgb = parseColor(raw);
      if (!rgb) { raw = TOKENS[k][1]; rgb = parseColor(raw); }
      o[k] = { css: raw, rgb: rgb, s: function (a) { return 'rgba(' + Math.round(rgb[0] * 255) + ',' + Math.round(rgb[1] * 255) + ',' + Math.round(rgb[2] * 255) + ',' + clamp(a, 0, 1).toFixed(3) + ')'; } };
    });
    return o;
  }

  // ---------------------------------------------------------------------------------------------
  // GL shaders
  var VS_CORTEX = [
    'attribute float aG; attribute float aC; attribute float aP; attribute float aR; attribute float aB; attribute float aK; attribute float aD;',
    'uniform float uSharp[64]; uniform vec3 uTint[16];',
    'uniform float uPR; uniform float uBase; uniform float uRef; uniform float uOpen; uniform float uFocus; uniform float uHover; uniform float uBMix; uniform float uAlpha; uniform float uGain;',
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
    // each state is a region with a quiet tint, alternately a little brighter and dimmer so they part even in gray
    '  vec3 tint = uTint[ti];',
    '  vec3 col = mix(uInk, tint, 0.88 * isC);',
    '  a *= mix(1.0, mix(0.82, 1.18, mod(float(ri), 2.0)), isC);',
    '  if (uGhost.y > 0.001 && abs(aR - uGhost.x) < 0.5) a *= mix(1.0, 0.55, uGhost.y);',
    '  if (uFocus > -0.5) { if (abs(aR - uFocus) < 0.5) { col = min(tint * 1.12, vec3(1.0)); a *= 1.25; } else { a *= 0.55; } }',
    '  if (uHover > -0.5 && abs(aR - uHover) < 0.5) { col = mix(col, vec3(1.0), 0.15); a *= 1.15; }',
    '  if (uWarn.y > 0.001 && abs(aR - uWarn.x) < 0.5) { col = mix(col, uRefuse, 0.5 * uWarn.y); a *= 1.0 + 0.35 * uWarn.y; }',
    '  if (uCut > 0.001) {',
    '    vec4 cv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec3 rel = mv.xyz - cv.xyz;',
    '    a *= 1.0 - uCut * smoothstep(0.08, 0.22, rel.x) * smoothstep(-0.05, 0.12, rel.z) * isC;',
    '  }',
    '  col = mix(col, vec3(1.0), lit);',
    '  a = a + extra + lit * 0.7;',
    '  a *= o * uAlpha;',
    '  gl_PointSize = clamp(uBase * mix(0.9, 1.15, g) * (uRef / vz), 1.0, 4.5) * uPR;',
    '  vC = vec4(col * a, a);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  // The core brain: present, plainly switched off. Every other latitude row only, like a powered-down screen.
  var VS_CORE = [
    'attribute float aBand;',
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform vec3 uCol; uniform float uRot;',
    'varying vec4 vC;',
    'void main(){',
    '  vec3 q = position;',
    '  if (aBand > 0.5) { float c = cos(uRot), s = sin(uRot); q = vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c); }',
    '  vec4 mv = modelViewMatrix * vec4(q, 1.0); float vz = -mv.z;',
    '  float t = clamp((vz - (uRef - 0.7)) / 1.4, 0.0, 1.0);',
    '  float a = uAlpha * mix(1.0, 0.45, t) * (aBand > 0.5 ? 1.9 : 1.0);',
    '  gl_PointSize = max(1.0, uSize * uPR * (aBand > 0.5 ? 1.15 : 1.0));',
    '  vC = vec4(uCol * a, a); gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var VS_WEB = [
    'attribute float aOff; attribute float aL;',
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform float uShell; uniform vec3 uCol; uniform vec4 uLit; uniform vec4 uBC; uniform vec2 uView;',
    'varying vec4 vC;',
    'void main(){',
    '  vec3 p = position * (uShell + aOff);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0); float vz = -mv.z;',
    '  vec3 wp = (modelMatrix * vec4(position, 0.0)).xyz;',
    '  float facing = dot(normalize(wp), normalize(cameraPosition));',
    '  float a = uAlpha * (1.0 - smoothstep(0.10, 0.38, abs(facing)));',
    '  float t = clamp((vz - (uRef - uShell)) / (2.0 * uShell), 0.0, 1.0); a *= mix(1.0, 0.35, t);',
    '  float lit = 0.0;',
    '  if (abs(aL - uLit.x) < 0.5) lit = max(lit, uLit.y);',
    '  if (abs(aL - uLit.z) < 0.5) lit = max(lit, uLit.w);',
    '  a = max(a, lit * 0.8);',
    '  vec3 col = mix(uCol, vec3(0.86, 0.89, 0.95), lit * 0.8);',
    '  gl_PointSize = max(1.0, (uSize + lit * 0.8) * uPR);',
    '  vec4 cp = projectionMatrix * mv;',
    '  vec2 px = (cp.xy / cp.w * 0.5 + 0.5) * uView;',
    '  vec2 dd = (px - uBC.xy) / vec2(uBC.z, uBC.w);',
    '  a *= smoothstep(1.0, 1.3, length(dd));',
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
    container.appendChild(root);
    var octx = ov.getContext('2d');

    var col = readTokens(container);
    function applyCssVars() {
      ['ink', 'accent', 'refuse', 'other', 'web', 'dim'].forEach(function (k) { root.style.setProperty('--hb-' + k, col[k].css); });
    }
    applyCssVars();

    var W = 1, H = 1, DPR = 1;
    var kind = hasThree ? 'webgl' : 'canvas2d';
    var destroyed = false, userPaused = false, hidden = false, offscreen = false;
    var listeners = { pick: [], hover: [] };
    var states = (options.states || []).slice();
    var facts = [], factById = {}, visible = {};
    var cloud = null, knn = null, reg = null, web = null;
    var ready = false, readyAt = 0, t0 = nowFn();
    var readyResolve; var readyP = new Promise(function (r) { readyResolve = r; });

    // camera and model state
    var modeName = MODES[options.mode] ? options.mode : 'hero';
    var cam = { yaw: MODES[modeName].yaw * DEG, pitch: MODES[modeName].pitch * DEG, dist: 5, ty: TARGET_Y, ring: MODES[modeName].ring, shell: 2, base: MODES[modeName].base };
    var camFrom = null, camTo = null, camT0 = 0, camDur = 900;
    var spin = 0, spinVel = 0, spinTween = null, pitchOff = 0, lastInteract = -1e9, idleAmt = 0;
    var heroAmt = modeName === 'hero' ? 1 : 0;
    var focusRegion = -1, focusFactId = null, focusAgentId = null, hoverItem = null, cardItem = null;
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
    var ambientRun = null, hintShown = false, hintUntil = 0;
    var basis = { pos: [0, 0, 5], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1], k: 1 };
    var frameFx = null;
    var lastFrame = 0, raf = 0, frameTimes = [], tierStep = 0;
    var pointer = { x: -1, y: -1, inside: false, moved: false, type: 'mouse' };
    var drag = null;
    var pickCache = [];
    var gl = null;  // three.js handles
    var c2 = null;  // 2D handles

    // ---------------- camera
    var ext = { hy: 0.9, cy: -0.07, hl: 0.95 };   // the brain's half height, vertical center and half length (set at boot)
    function modeTarget(m) {
      var M = MODES[m], k = (H / 2) / Math.tan(15 * DEG);
      var s = Math.min(M.fill * H / (2 * ext.hy), M.fillW * W / (2 * ext.hl));
      return { yaw: M.yaw * DEG, pitch: M.pitch * DEG, dist: k / s, ty: ext.cy, ring: M.ring, base: M.base, gain: M.gain };
    }
    function setCamTarget(m, instant) {
      var t = modeTarget(m);
      if (instant || reduced) { camFrom = null; camTo = null; cam.yaw = t.yaw; cam.pitch = t.pitch; cam.dist = t.dist; cam.ty = t.ty; cam.ring = t.ring; cam.base = t.base; cam.gain = t.gain; return; }
      camFrom = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, ty: cam.ty, ring: cam.ring, base: cam.base, gain: cam.gain == null ? t.gain : cam.gain };
      camTo = t; camT0 = nowFn();
    }
    function updateCamera(now) {
      if (camTo) {
        var e = easeInOut((now - camT0) / camDur);
        ['yaw', 'pitch', 'dist', 'ty', 'ring', 'base', 'gain'].forEach(function (k) { cam[k] = lerp(camFrom[k], camTo[k], e); });
        if (e >= 1) { camFrom = null; camTo = null; }
      }
      var pitch = clamp(cam.pitch + pitchOff + animPitch, -35 * DEG, 40 * DEG);
      var cp = Math.cos(pitch);
      var tgt = [0, cam.ty, 0];
      var pos = [tgt[0] + Math.sin(cam.yaw) * cp * cam.dist, tgt[1] + Math.sin(pitch) * cam.dist, tgt[2] + Math.cos(cam.yaw) * cp * cam.dist];
      var f = vnorm(vsub(tgt, pos)), r = vnorm(vcross(f, [0, 1, 0])), u = vcross(r, f);
      basis.pos = pos; basis.tgt = tgt; basis.f = f; basis.r = r; basis.u = u;
      basis.k = (H / 2) / Math.tan(15 * DEG);
      // the open web's shell sits just outside the brain: its outline lands on a ring ring x the brain's half length
      var rr = (cam.ring || 1.2) * ext.hl * basis.k / cam.dist;
      basis.rr = rr; cam.shell = rr * cam.dist / Math.sqrt(basis.k * basis.k + rr * rr);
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
    function depthFade(z) { var t = clamp((z - (cam.dist - 1.2)) / 2.4, 0, 1); return lerp(1, 0.18, Math.pow(t, 1.2)); }
    function webSpin() { return spin * 0.35 + 0.6; }
    function webWorld(ci) {
      var c = web.centers[ci]; return rotY([c[0] * cam.shell, c[1] * cam.shell, c[2] * cam.shell], webSpin());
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
      var cs = window.getComputedStyle(container), K = Math.max(1, states.length);
      tints = states.map(function (s, i) {
        var raw = s.tint || cs.getPropertyValue('--brain-state-' + (i + 1)).trim() || cs.getPropertyValue('--st-' + (HUE_KEY[s.id] || HUE_ORDER[i % HUE_ORDER.length])).trim();
        return parseColor(raw) || oklch(0.80, 0.045, 215 + 360 / K * i);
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
      container.setAttribute('aria-label', 'Habitat company brain, a 3D model: ' + n + ' fact' + (n === 1 ? '' : 's') + ' on file across ' +
        states.length + ' state' + (states.length === 1 ? '' : 's') + ', two agents, the open web, and the core brain, which is not on in this demo.');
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
        uGain: { value: 1.5 }, uOpen: { value: 0 }, uFocus: { value: -1 }, uHover: { value: -1 }, uBMix: { value: 1 }, uAlpha: { value: 1 },
        uInk: { value: new T.Vector3().fromArray(col.ink.rgb) }, uRefuse: { value: new T.Vector3().fromArray(col.refuse.rgb) },
        uWarn: { value: new T.Vector2(-9, 0) }, uGhost: { value: new T.Vector2(-9, 0) }, uCut: { value: 0 },
        uWall: { value: new T.Vector4(0, 0, 0, 0) }, uWallR: { value: new T.Vector2(-9, -9) },
        uScan: { value: new T.Vector4(0, 0, 0, -1) }, uScanR: { value: -9 }, uTrace: { value: new T.Vector4(0, 0, 0, 0) }, uTraceRA: { value: new T.Vector2(-9, 0) },
        uRound: { value: 1 }
      };
      var mat = blend(new T.ShaderMaterial({ uniforms: uni, vertexShader: VS_CORTEX, fragmentShader: FS_POINT }));
      var pts = new T.Points(geo, mat); pts.frustumCulled = false; brainG.add(pts);

      var cg = new T.BufferGeometry(); cg.setAttribute('position', new T.BufferAttribute(core.pos, 3));
      cg.setAttribute('aBand', new T.BufferAttribute(core.band, 1));
      var cu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.22 }, uSize: { value: 1.8 }, uRot: { value: 0 }, uCol: { value: new T.Vector3().fromArray(col.dim.rgb) }, uRound: { value: 1 } };
      var cmat = blend(new T.ShaderMaterial({ uniforms: cu, vertexShader: VS_CORE, fragmentShader: FS_POINT }));
      var cpts = new T.Points(cg, cmat); cpts.frustumCulled = false; brainG.add(cpts);

      var wg = new T.BufferGeometry(); wg.setAttribute('position', new T.BufferAttribute(web.pos, 3));
      wg.setAttribute('aOff', new T.BufferAttribute(web.off, 1)); wg.setAttribute('aL', new T.BufferAttribute(web.clump, 1));
      var wu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.35 }, uSize: { value: 1.8 }, uShell: { value: 3.4 }, uCol: { value: new T.Vector3().fromArray(col.web.rgb) }, uLit: { value: new T.Vector4(-9, 0, -9, 0) }, uBC: { value: new T.Vector4(0, 0, 1, 1) }, uView: { value: new T.Vector2(1, 1) }, uRound: { value: 1 } };
      var wmat = blend(new T.ShaderMaterial({ uniforms: wu, vertexShader: VS_WEB, fragmentShader: FS_POINT }));
      var wpts = new T.Points(wg, wmat); wpts.frustumCulled = false; webG.add(wpts);

      gl = { T: T, renderer: renderer, scene: scene, camera: camera, brainG: brainG, webG: webG, geo: geo, attr: attr, uni: uni, mat: mat, cg: cg, cu: cu, cmat: cmat, wg: wg, wu: wu, wmat: wmat, pr: Math.min(window.devicePixelRatio || 1, tier.pr) };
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
        gl.geo.dispose(); gl.mat.dispose(); gl.cg.dispose(); gl.cmat.dispose(); gl.wg.dispose(); gl.wmat.dispose(); gl.renderer.dispose();
        if (gl.renderer.forceContextLoss) gl.renderer.forceContextLoss();
      } catch (e) { /* ignore */ }
      gl = null;
    }
    function switchTo2D(why) {
      if (kind === 'canvas2d') return;
      if (why && window.console) console.warn('HabitatBrain: using the 2D version (' + why + ')');
      disposeGL();
      var fresh = document.createElement('canvas'); fresh.className = 'hb-gl';
      root.replaceChild(fresh, glCanvas); glCanvas = fresh;
      kind = 'canvas2d'; tierName = 'c2d'; tier = TIERS.c2d;
      init2D(); resize();
    }
    function init2D() {
      var ctx = glCanvas.getContext('2d');
      var n = Math.min(cloud.n, TIERS.c2d.cortex), nc = core.band.length, nw = Math.min(web.pos.length / 3, TIERS.c2d.web);
      c2 = { ctx: ctx, n: n, nc: nc, nw: nw, buckets: {} };
    }

    // ---------------- sizing
    function resize() {
      if (destroyed) return;
      var r = container.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      ov.width = Math.round(W * DPR); ov.height = Math.round(H * DPR);
      col = readTokens(container); applyCssVars();
      if (gl) {
        gl.renderer.setPixelRatio(gl.pr); gl.renderer.setSize(W, H, false);
        gl.camera.aspect = W / H; gl.camera.updateProjectionMatrix();
        gl.uni.uInk.value.fromArray(col.ink.rgb); gl.uni.uRefuse.value.fromArray(col.refuse.rgb); gl.cu.uCol.value.fromArray(col.dim.rgb); gl.wu.uCol.value.fromArray(col.web.rgb);
        // small boxes: fewer, individually legible points instead of grain
        gl.geo.setDrawRange(0, H < 500 ? Math.min(cloud.n, 12000) : Infinity);
        readTints();
      } else if (c2) {
        glCanvas.width = Math.round(W * DPR); glCanvas.height = Math.round(H * DPR);
      }
      if (!camTo) setCamTarget(modeName, true); else camTo = modeTarget(modeName);
      if (!raf && !isPaused()) loop();
    }

    // ---------------- events (timelines)
    function clampT(ms) { return clamp(ms == null ? 3600 : +ms || 3600, 2400, 6000); }
    function brainScreen() {
      var c = proj([0, -0.05, -0.05], {}), r = 1.04 * basis.k / cam.dist;
      return { x: c.x, y: c.y, rx: r, ry: r * 0.8 };
    }
    function pickClump(agentW, n, salt) {
      // nearest clump to the agent's outward direction among clumps that are on screen and not in front of the brain
      var c = proj(agentW, {}), ctr = proj([0, TARGET_Y, 0], {});
      var dir = [c.x - ctr.x, c.y - ctr.y]; var dl = Math.hypot(dir[0], dir[1]) || 1; dir[0] /= dl; dir[1] /= dl;
      var list = [], bc = brainScreen(), want = (basis.rr || Math.min(W, H) * 0.45) * 1.05;
      for (var i = 0; i < web.centers.length; i++) {
        var w = webWorld(i), s = proj(w, {});
        if (s.x < W * 0.05 || s.x > W * 0.95 || s.y < H * 0.05 || s.y > H * 0.95) continue;
        var facing = vdot(vnorm(w), vnorm(basis.pos)); if (Math.abs(facing) > 0.3) continue;
        if (Math.hypot((s.x - bc.x) / bc.rx, (s.y - bc.y) / bc.ry) < 1.3) continue;
        var ax = s.x - c.x, ay = s.y - c.y, ad = Math.hypot(ax, ay) || 1;
        list.push({ i: i, score: 0.35 * (ax * dir[0] + ay * dir[1]) / ad + 1.2 * (1 - Math.min(1, Math.abs(ad - want) / want)) });
      }
      if (!list.length) return hashStr('c' + n + salt) % web.centers.length;
      list.sort(function (a, b) { return b.score - a.score; });
      return list[hashStr(String(n == null ? 0 : n) + salt) % Math.min(5, list.length)].i;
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
    function spinToFace(localP, dur) {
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
          (e.learnedIds.length || e.factIds.length)) spinToFace(reg.info[R].mean || reg.info[R].c, 600);
        var a = buildAnim(e);
        a.ambient = !!ev._ambient;
        a.resolve = resolve;
        if (!ready || destroyed || isPaused() || anims.length >= 6) { finishAnim(a, true); return; }
        a.t0 = nowFn();
        anims.push(a);
        a.safety = setTimeout(function () { if (a.resolve) { var r = a.resolve; a.resolve = null; if (!options._now) applyEnd(a); r(); } }, a.dur + 500);
        updateSharpTargets(false);
      });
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
        m.count++; m.X = a.mark.X;
      }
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
        var w = webWorld(ci), s = proj(w, {}), fac = vdot(vnorm(w), vnorm(basis.pos));
        if (s.x > W * 0.04 && s.x < W * 0.96 && s.y > H * 0.04 && s.y < H * 0.96 && Math.abs(fac) < 0.45) return ci;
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
        sa = { c: c, path: full, inside: p0.L / full.L, other: other, tag: otherLabel + ' rule. Not used for ' + askedLabel + '.' };
        a.mark = { r1: R, r2: c.other, X: c.X };
      }

      if (reduced) {
        a.dur = e.type === 'wrong_state' || e.setAsideIds.length ? 1800 : 600;
        if (e.setAsideIds.length) prepareSetAside();
        a.update = function (t, F) {
          var k = Math.min(sstep(0, 150, t), 1 - sstep(a.dur - 150, a.dur, t));
          F.ping[e.agent] = Math.max(F.ping[e.agent] || 0, k * 0.5);
          e.factIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].flare = k; });
          e.learnedIds.forEach(function (id) { if (t > 150) { land(id, 150, t, F); } });
          if (sa) {
            F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: 1, amt: k };
            F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: k, text: sa.tag };
            F.warn = { r: sa.c.other, a: k * 0.7 };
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
        if (!factTags[id] || factTags[id].from !== a) factTags[id] = { from: a, until: nowFn() - (t - at) + 3000, withState: true };
      }
      function leadLit(t, F, from, to) { if (t >= from && t <= to) F.leadLit = Math.max(F.leadLit || 0, Math.sin(Math.PI * (t - from) / (to - from))); }
      // a fact used again: a 600 ms flare, a ring that opens from 6 to 22 px, and its name with "reused"
      function flare(id, t, F, from) {
        var x = (t - from) / 600; if (x < 0) return;
        F.fx[id] = F.fx[id] || {};
        if (!a.flared[id]) { a.flared[id] = 1; var f = factById[id]; if (f) f.uses = (f.uses || 0) + 1; delete refusedUntil[id]; }
        F.fx[id].flare = Math.max(F.fx[id].flare || 0, x <= 1 ? Math.sin(Math.PI * Math.min(1, x * 1.6)) * (1 - 0.3 * x) : 0);
        if (x <= 1) F.rings.push({ id: id, r: lerp(6, 22, easeOut(x)), a: 0.9 * (1 - easeOut(x)), color: 'accent' });
        if (x <= 1.5) F.reuse.push({ id: id, a: 1 - sstep(1.2, 1.5, x) });
        if (x > 1) F.fx[id].settle = 1;
      }
      // a trip to the open web and back; returns the time the carried point is back at the agent
      function webTrip(t, F, start, Tout, Tback, opts) {
        opts = opts || {};
        var now = nowFn() - (t - start) + Math.max(0, t - start);
        if (t < start) return;
        var aw = agentWorld(e.agent, nowFn()), ci = getClump(now), cw = webWorld(ci);
        var reach = opts.half ? 0.5 : 1;
        var colr = w ? 'accent' : 'other';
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
        F.dust.push({ agent: e.agent, x: x, color: w ? 'accent' : 'other' });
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
      }
      // a short refusal for a step whose lookalike was set aside along the way
      function quickWall(t, F, from) {
        if (!sa || t < from) return;
        var k = sstep(from, from + 120, t) * (1 - sstep(from + 1100, from + 1400, t));
        if (k <= 0) return;
        F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: easeOut((t - from) / 220), amt: k };
        F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: k, text: sa.tag };
        F.warn = { r: sa.c.other, a: 0.5 * k };
        e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; });
      }

      switch (e.type) {
        case 'memory':
        case 'assembled': {
          var ids = e.factIds.slice(0, 4), multi = e.type === 'assembled' && ids.length > 1;
          if (e.setAsideIds.length) prepareSetAside();
          a.dur = sa ? 1900 : multi ? 1300 : 1200;
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (t >= 400 && t < 620) ids.forEach(function (id) { pulse(sp(id), 'local', easeInOut((t - 400) / 220), F); });
            ids.forEach(function (id) { flare(id, t, F, 620); });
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
          a.dur = Math.max(900, 220 + trip + 600 + 700);
          if (e.setAsideIds.length) prepareSetAside();
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (t >= 400 && t < 620) known.forEach(function (id) { pulse(sp(id), 'local', easeInOut((t - 400) / 220), F); });
            known.forEach(function (id) { flare(id, t, F, 620); });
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
          // the trust moment, about 2.3 s before any trip to the web:
          // the match is over there (tinted), the signal runs inside the asked state, hits the shared border,
          // a wall rises along all of it, the signal is turned back, and a leader names what was set aside
          prepareSetAside();
          var hasWeb = e.learnedIds.length > 0;
          var tw = 0.45 * T, W0 = 2300;
          a.dur = W0 + (hasWeb ? tw * 2 + 600 + 700 : 500);
          if (sa && (modeName === 'race' || modeName === 'ask') && !drag) spinToFace(faceFor(R, vlerp(sa.c.X, sa.other.p, 0.5)), 600);
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (!sa) {
              if (hasWeb) { webTrip(t, F, W0, tw, tw, { half: false }); carryIn(t, F, W0 + 2 * tw, e.learnedIds, R); }
              return;
            }
            F.hideWithout = t < W0;
            if (sa.c.X[1] > 0.25) F.pitch = Math.max(F.pitch || 0, 14 * DEG * Math.min(sstep(0, 600, t), 1 - sstep(W0, W0 + 600, t)));
            var hold = 1 - sstep(W0 - 250, W0, t);
            F.warn = { r: sa.c.other, a: 0.75 * sstep(400, 700, t) * hold };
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
              F.wall = { r1: R, r2: sa.c.other, X: sa.c.X, grow: easeOut((t - 900) / 220), amt: sstep(880, 960, t) * hold };
              F.refuseLead = { X: sa.c.X, fact: sa.other.id, a: sstep(1000, 1200, t) * hold, text: sa.tag };
            }
            if (t >= 900 && t < 1500) F.outline = { r: R, a: Math.sin(Math.PI * clamp((t - 900) / 600, 0, 1)) };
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
          a.dur = 700 + 2 * tw2 + (hasLearn ? 600 + 700 : 700);
          if (e.setAsideIds.length) prepareSetAside();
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
        m.count++; m.X = a.mark.X;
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
    function loop() {
      raf = 0;
      if (isPaused()) return;
      raf = requestAnimationFrame(function () { raf = 0; frame(); loop(); });
    }
    function frame() {
      if (!ready || destroyed) return;
      var now = nowFn();
      var dt = clamp(now - (lastFrame || now), 0, 50); lastFrame = now;
      if (!options._now) trackPerf(dt);
      // spin: tween, inertia, idle turn
      if (spinTween) {
        var e = easeInOut((now - spinTween.t0) / spinTween.dur);
        spin = lerp(spinTween.from, spinTween.to, e);
        if (e >= 1) spinTween = null;
      } else if (!drag) {
        if (Math.abs(spinVel) > 1e-5) { spin += spinVel * dt; spinVel *= Math.pow(0.92, dt / 16.7); }
        var idleWanted = !reduced && (modeName === 'hero' || modeName === 'rest') && now - lastInteract > 2500;
        idleAmt = idleWanted ? Math.min(1, idleAmt + dt / 1200) : 0;
        spin += (modeName === 'hero' ? 0.09 : 0.06) / 1000 * dt * easeInOut(idleAmt);
      }
      heroAmt = modeName === 'hero' ? Math.min(1, heroAmt + dt / 400) : Math.max(0, heroAmt - dt / 400);
      updateCamera(now);
      borderMix = clamp((now - borderT0) / 600, 0, 1);
      var ease = 1 - Math.exp(-dt / 260);
      for (var i = 0; i < 64; i++) sharpCur[i] += (sharpTarget[i] - sharpCur[i]) * ease;

      // run animations
      var F = { ping: {}, paths: [], rings: [], fx: {}, tags: [], lit: [], dust: [], chords: [], trails: [], sites: [], reuse: [], siteLabels: [],
        wall: null, scan: null, trace: null, warn: null, outline: null, refuseLead: null, hideWithout: false, focusR: -1, leadLit: 0, leadDim: null, pitch: 0 };
      for (var q = anims.length - 1; q >= 0; q--) {
        var an = anims[q], t = now - an.t0;
        if (t >= an.dur) { finishAnim(an); continue; }
        an.update(t, F);
      }
      if (F.focusR < 0 && ghost && anims.length) F.focusR = ghost.index;
      if (animPitch !== F.pitch) { animPitch = F.pitch; updateCamera(now); }
      frameFx = F;
      var open = reduced ? 1 : clamp((now - readyAt) / 900, 0, 1.5);
      if (gl) renderGL(now, F, open); else if (c2) render2D(now, F, open);
      drawOverlay(now, F);
      if (pointer.moved) { pointer.moved = false; doHover(); }
    }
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
    function ghostAmt(now) { return ghost ? (reduced ? 1 : sstep(0, 300, now - ghost.t0)) : 0; }
    function cutAmt(now) { return reduced ? 0 : heroAmt * sstep(readyAt + 150, readyAt + 600, now) * (1 - sstep(readyAt + 2000, readyAt + 2700, now)); }

    function renderGL(now, F, open) {
      var u = gl.uni;
      gl.brainG.rotation.y = spin; gl.webG.rotation.y = webSpin();
      gl.camera.position.set(basis.pos[0], basis.pos[1], basis.pos[2]); gl.camera.up.set(0, 1, 0); gl.camera.lookAt(basis.tgt[0], basis.tgt[1], basis.tgt[2]);
      var pr = gl.pr;
      u.uPR.value = pr; u.uBase.value = cam.base * shrinkBase(); u.uRef.value = cam.dist; u.uOpen.value = open; u.uBMix.value = borderMix;
      u.uGain.value = 1.5 * (cam.gain || 1);
      for (var i = 0; i < 64; i++) u.uSharp.value[i] = 0.55 + 0.45 * sharpCur[i];
      u.uFocus.value = focusOf(F); u.uHover.value = hoverItem && hoverItem.kind === 'state' ? stateIndex(hoverItem.id) : -1;
      u.uWarn.value.set(F.warn ? F.warn.r : -9, F.warn ? F.warn.a : 0);
      u.uGhost.value.set(ghost ? ghost.index : -9, ghostAmt(now));
      u.uCut.value = cutAmt(now);
      if (F.wall) { u.uWall.value.set(F.wall.X[0], F.wall.X[1], F.wall.X[2], F.wall.amt * 0.6); u.uWallR.value.set(F.wall.r1, F.wall.r2); } else u.uWall.value.w = 0;
      if (F.scan) { u.uScan.value.set(F.scan.p[0], F.scan.p[1], F.scan.p[2], F.scan.u); u.uScanR.value = F.scan.r; } else u.uScan.value.w = -1;
      if (F.trace) { u.uTrace.value.set(F.trace.p[0], F.trace.p[1], F.trace.p[2], F.trace.front); u.uTraceRA.value.set(F.trace.r, F.trace.amt); } else u.uTraceRA.value.y = 0;
      gl.cu.uPR.value = pr; gl.cu.uRef.value = cam.dist; gl.cu.uSize.value = 2.1 * shrinkBase();
      gl.cu.uAlpha.value = 0.8 * (reduced ? 1 : clamp((now - readyAt - 300) / 600, 0, 1));
      gl.cu.uRot.value = -spin - now / 1000 * 0.02;
      gl.wu.uPR.value = pr; gl.wu.uRef.value = cam.dist; gl.wu.uShell.value = cam.shell;
      var bc = brainScreen(); gl.wu.uBC.value.set(bc.x, H - bc.y, bc.rx, bc.ry); gl.wu.uView.value.set(W, H);
      gl.wu.uAlpha.value = 0.9 * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
      var L = F.lit; gl.wu.uLit.value.set(L[0] ? L[0][0] : -9, L[0] ? L[0][1] : 0, L[1] ? L[1][0] : -9, L[1] ? L[1][1] : 0);
      gl.renderer.render(gl.scene, gl.camera);
    }

    // canvas2d version of the same shading: one fill color per region tint, bucketed by opacity
    var c2col = {};
    function c2Color(key, F) {
      var kind = key.charAt(0), r = +key.slice(1);
      var ink = col.ink.rgb, t = tints[r] || ink, c;
      if (kind === 'i') c = ink;
      else if (kind === 'l') c = [1, 1, 1];
      else if (kind === 'r') c = [lerp(ink[0], t[0], 0.88), lerp(ink[1], t[1], 0.88), lerp(ink[2], t[2], 0.88)];
      else if (kind === 'f') c = [Math.min(1, t[0] * 1.12), Math.min(1, t[1] * 1.12), Math.min(1, t[2] * 1.12)];
      else { var m = 0.5 * (F.warn ? F.warn.a : 0), b0 = [lerp(ink[0], t[0], 0.88), lerp(ink[1], t[1], 0.88), lerp(ink[2], t[2], 0.88)], rf = col.refuse.rgb; c = [lerp(b0[0], rf[0], m), lerp(b0[1], rf[1], m), lerp(b0[2], rf[2], m)]; }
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
      var fr = focusOf(F), hr = hoverItem && hoverItem.kind === 'state' ? stateIndex(hoverItem.id) : -1, gA = ghostAmt(now);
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
        if (hr >= 0 && rg === hr) al *= 1.15;
        if (F.warn && F.warn.a > 0.05 && rg === F.warn.r) { ck = 'w' + rg; al *= 1 + 0.35 * F.warn.a; }
        al = (al + extra + lit * 0.7) * o;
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
      // core: switched off, scanline rows
      var coreA = 0.5 * (reduced ? 1 : clamp((now - readyAt - 300) / 600, 0, 1));
      if (coreA > 0) {
        var rot = -spin - now / 1000 * 0.02, rc = Math.cos(rot), rs = Math.sin(rot);
        for (i = 0; i < c2.nc; i++) {
          var cx = core.pos[i * 3], cy = core.pos[i * 3 + 1], cz = core.pos[i * 3 + 2], bd = core.band[i] > 0.5;
          if (bd) { var bx = cx * rc + cz * rs; cz = -cx * rs + cz * rc; cx = bx; }
          proj([cx * cs + cz * sn, cy, -cx * sn + cz * cs], s);
          ctx.fillStyle = col.dim.s(Math.min(1, coreA * (bd ? 1.9 : 1)));
          ctx.fillRect(s.x - 0.9, s.y - 0.9, 1.8, 1.8);
        }
      }
      // web
      var bcs = brainScreen(), wa = 0.9 * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
      if (wa > 0) {
        var ws = webSpin(), wc = Math.cos(ws), wsn = Math.sin(ws), camN = vnorm(basis.pos);
        for (i = 0; i < c2.nw; i++) {
          var r = cam.shell + web.off[i], dx = web.pos[i * 3], dy = web.pos[i * 3 + 1], dz = web.pos[i * 3 + 2];
          var wxx = dx * wc + dz * wsn, wzz = -dx * wsn + dz * wc;
          var facing = wxx * camN[0] + dy * camN[1] + wzz * camN[2];
          var aa = wa * (1 - sstep(0.10, 0.38, Math.abs(facing)));
          var li = 0; F.lit.forEach(function (L) { if (L[0] === web.clump[i]) li = Math.max(li, L[1]); });
          aa = Math.max(aa, li * 0.8); if (aa < 0.01) continue;
          proj([wxx * r, dy * r, wzz * r], s);
          aa *= sstep(1.0, 1.3, Math.hypot((s.x - bcs.x) / bcs.rx, (s.y - bcs.y) / bcs.ry)); aa = Math.max(aa, li * 0.8);
          if (aa < 0.01) continue;
          ctx.fillStyle = li > 0 ? 'rgba(220,227,242,' + aa.toFixed(3) + ')' : col.web.s(Math.min(1, aa * 1.6));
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
      if (!L) { L = { el: document.createElement('div'), text: null, cls: null, tx: '', op: '', sq: null }; labelsEl.appendChild(L.el); labelPool[key] = L; }
      if (L.text !== text) { L.el.textContent = text; L.text = text; L.w = 0; }
      var c = 'hb-l ' + (cls || ''); if (L.cls !== c) { L.el.className = c; L.cls = c; L.w = 0; }
      if (opt.sq && L.sq !== opt.sq) { L.el.style.setProperty('--sq', opt.sq); L.sq = opt.sq; }
      if (!L.w) { L.w = L.el.offsetWidth || text.length * 6; L.h = L.el.offsetHeight || 16; }
      if (a < 0.02) return null;
      labelSeen[key] = 1;
      var lx = align === 'right' ? x - L.w : align === 'center' ? x - L.w / 2 : x, ly = y - L.h / 2;
      var dir = opt.dir || [0, 1], ok = false, tries = opt.force ? 1 : 9;
      for (var k = 0; k < tries && !ok; k++) {
        var step = k === 0 ? 0 : Math.ceil(k / 2) * 9 * (k % 2 ? 1 : -1);
        if (opt.oneWay && step < 0) continue;
        var tx0 = clamp(lx + dir[0] * step, margin, Math.max(margin, W - L.w - margin)), ty0 = clamp(ly + dir[1] * step, 2, Math.max(2, H - L.h - 2));
        var hit = false;
        if (!opt.force) for (var q = 0; q < placed.length; q++) {
          var r = placed[q];
          if (tx0 - 4 < r.x + r.w && tx0 + L.w + 4 > r.x && ty0 - 3 < r.y + r.h && ty0 + L.h + 3 > r.y) { hit = true; break; }
        }
        if (!hit) { ok = true; lx = tx0; ly = ty0; }
      }
      if (!ok) { labelSeen[key] = 0; return null; }
      var tx = 'translate(' + Math.round(lx) + 'px,' + Math.round(ly) + 'px)';
      if (L.tx !== tx) { L.el.style.transform = tx; L.tx = tx; }
      var op = clamp(a, 0, 1).toFixed(2); if (L.op !== op) { L.el.style.opacity = op; L.op = op; }
      var rect = { x: lx, y: ly, w: L.w, h: L.h };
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
          var sp = projRun(run, 0), sp2 = projRun(run, 0.03);
          ctx.lineCap = 'round';
          strokeRun(ctx, sp2, lo + 1, hi, refS, W0.amt * 0.55, 1.25);
          strokeRun(ctx, sp, lo + 1, hi, refS, W0.amt, 2.5);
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

    function drawOverlay(now, F) {
      var ctx = octx;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      pickCache = []; placed = [];
      if (!docks) { sweepLabels(); return; }
      var small = H < 340, phone = W < 560;
      margin = phone ? 16 : 10;
      var intro = reduced ? 1 : clamp((now - readyAt - 1200) / 600, 0, 1);
      var s = {};
      var inkS = col.ink.s, accS = col.accent.s, othS = col.other.s, refS = col.refuse.s;
      function colOf(c) { return c === 'other' ? othS : c === 'refuse' ? refS : accS; }
      function rgbOf(c) { return c === 'other' ? col.other.rgb : c === 'refuse' ? col.refuse.rgb : col.accent.rgb; }
      var sil = silhouette();

      // 1. the states' borders, under everything
      drawBorders(ctx, now, F);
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
      var wr = drawDocked(docks.w, 1, accS, 1, F.leadLit, F.leadDim);
      var wa = wr.a;
      glyph(wa, accS, 1, intro, F.ping['with'], focusAgentId === 'with');
      reserve(wa.x - 14, wa.y - 14, 28, 28);
      pickCache.push({ kind: 'agent', id: 'with', x: wa.x, y: wa.y });
      var wo = withoutScreen();
      glyph(wo, othS, 1, intro, F.ping['without'], focusAgentId === 'without');
      // under it, an empty dashed box: it keeps nothing
      var bx = wo.x - 19, by = wo.y + 17, bw = 38, bh = 13;
      ctx.setLineDash([2, 2]); ctx.lineWidth = 1; ctx.strokeStyle = othS(0.5 * intro); ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh); ctx.setLineDash([]);
      reserve(wo.x - 14, wo.y - 14, 28, 44);
      pickCache.push({ kind: 'agent', id: 'without', x: wo.x, y: wo.y });
      var agentScreen = { 'with': wa, without: wo };

      // 3. what stays for the rest of the run: visited sites, refused walls
      var siteScreen = {};
      Object.keys(marks.sites).forEach(function (k) {
        var ci = +k, wp = webWorld(ci), sp2 = proj(wp, {}), fac = vdot(vnorm(wp), vnorm(basis.pos));
        if (Math.abs(fac) > 0.5 || sp2.x < 0 || sp2.x > W || sp2.y < 0 || sp2.y > H) return;
        var m = marks.sites[k];
        if (m.w) { ctx.fillStyle = accS(0.55); ctx.beginPath(); ctx.arc(sp2.x - (m.o ? 3 : 0), sp2.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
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
        var rr = 3 + 1.2 * Math.min(uses, 3);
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

      // 5. the wall and the refusal
      if (F.wall && F.wall.amt > 0.01) drawWall(ctx, F.wall, now);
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

      // ---- labels, in priority order: the refusal first
      if (refuseTag) {
        var side = refuseTag.nx >= 0 ? 1 : -1;
        label('sa', refuseTag.text, refuseTag.x + refuseTag.nx * 14 * side, refuseTag.y + refuseTag.ny * 14 * side, refuseTag.a, 'refuse', refuseTag.nx * side >= 0 ? 'left' : 'right', { dir: [refuseTag.nx * side, refuseTag.ny * side], force: true });
      }
      F.reuse.forEach(function (r) {
        var p = factScreen[r.id], f = factById[r.id]; if (!p || !f) return;
        var right = p.x < W * 0.6;
        label('r:' + r.id, shortTopic(f) + ' · reused', right ? p.x + 14 : p.x - 14, p.y - 16, r.a, 'fact', right ? 'left' : 'right', { dir: [0, -1] });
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
      // agents: labels outside, beside or below the glyph
      var agentLabels = !(modeName === 'hero' && phone);
      if (agentLabels) {
        var wl = wa.x < W / 2;
        var lw = label('a:with', 'Agent on Habitat' + (qOf['with'] ? ' · ' + qOf['with'] : ''), wl ? wa.x - 18 : wa.x + 18, wa.y, intro, 'ag', wl ? 'right' : 'left', { dir: [0, -1] });
        if (lw && trips) label('a:with:n', plural(trips.with, 'web trip'), wl ? wa.x - 18 : wa.x + 18, wa.y + 16, intro * 0.85, 'cnt', wl ? 'right' : 'left', { dir: [0, 1] });
        if (!F.hideWithout) {
          var lo = label('a:without', 'Agent without Habitat' + (qOf.without ? ' · ' + qOf.without : ''), wo.x, by + bh + 12, intro, 'ago', 'center', { dir: [0, 1], oneWay: true });
          if (lo && trips) label('a:without:n', plural(trips.without, 'web trip'), wo.x, lo.y + lo.h + 8, intro * 0.85, 'cnt', 'center', { dir: [0, 1], oneWay: true });
        }
      }
      wallMarks.forEach(function (wm) {
        label('wm:' + wm.k, wm.m.count + ' set aside', wm.s.x + 10, wm.s.y - 14, 0.9, 'refuse-s', 'left', { dir: [0, -1] });
      });
      // hero leaders: what the three things are
      var heroLeaders = heroAmt > 0.01;
      if (heroLeaders) drawLeaders(ctx, now, sil, phone);
      // the states: outside the silhouette, joined by a leader in the state's tint
      drawStateLabels(ctx, now, F, sil, intro);
      // the open web: a site's name while a trip lands on it
      F.siteLabels.forEach(function (sl) {
        var sp4 = proj(webWorld(sl.ci), {});
        label('site:' + sl.ci, sl.text, sp4.x + 10, sp4.y - 12, sl.a, 'site', sp4.x > W * 0.7 ? 'right' : 'left', { dir: [0, -1] });
      });
      if (!heroLeaders && modeName !== 'rest' && W > 420) {
        var wlab = webLabelPoint(sil);
        if (wlab) label('L:web2', trips ? 'Open web · ' + plural(trips.with + trips.without, 'trip') : 'Open web', wlab.x, wlab.y, 0.8 * intro, 'ld', 'right', { dir: [0, 1] });
      }
      if (ambientRun) {
        var nv = 0; facts.forEach(function (f) { if (visible[f.id] && !pend[f.id]) nv++; });
        label('cap', 'Replaying the test run · company brain: ' + plural(nv, 'fact'), margin, H - 14, 0.85, 'cap', 'left', { force: true });
      }
      if (hintUntil > now) label('hint', 'Drag to turn · hover a state', W / 2, H - 14, Math.min(1, (hintUntil - now) / 400), 'cap', 'center', { force: true });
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
    function drawLeaders(ctx, now, sil, phone) {
      var la = heroAmt * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
      if (la <= 0.01) return;
      var inkS = col.ink.s, leaders = [];
      var top = nearestFrontPoint(sil.x - sil.rx * 0.55, sil.y - sil.ry * 0.7);
      if (top) leaders.push({ key: 'L:brain', text: 'Company brain', ax: top.x, ay: top.y, d: [-0.8, -0.6], cls: 'ld lead' });
      var cc = proj(toWorld([0, 0.02, -0.06]), {});
      leaders.push({ key: 'L:core', text: 'Core brain · off in this demo', ax: cc.x, ay: cc.y, d: [-0.35, 1], cls: 'ld off' });
      if (!phone) {
        var wc = webLeaderClump();
        if (wc) leaders.push({ key: 'L:web', text: trips ? 'Open web · ' + plural(trips.with + trips.without, 'trip') : 'Open web', ax: wc.x, ay: wc.y, free: true, cls: 'ld' });
      }
      leaders.forEach(function (L) {
        var ex, ey, side;
        if (L.free) { ex = L.ax + 16; ey = L.ay - 16; side = 1; }
        else { var e = edgeOf(sil, L.d[0], L.d[1], 22); ex = e.x; ey = e.y; side = L.d[0] > 0 ? 1 : -1; }
        var tx = ex + side * 14;
        var r = label(L.key, L.text, side > 0 ? tx + 6 : tx - 6, ey, la, L.cls, side > 0 ? 'left' : 'right', { dir: [0, L.d ? Math.sign(L.d[1]) || 1 : -1] });
        if (!r) return;
        // the line ends at the label's near edge, never through its text
        var endX = side > 0 ? r.x - 5 : r.x + r.w + 5, endY = r.y + r.h / 2;
        ctx.lineWidth = 1; ctx.strokeStyle = inkS(0.38 * la);
        ctx.beginPath(); ctx.moveTo(L.ax, L.ay); ctx.lineTo(ex, endY); ctx.lineTo(endX, endY); ctx.stroke();
        ctx.fillStyle = inkS(0.9 * la); ctx.beginPath(); ctx.arc(L.ax, L.ay, 1.8, 0, Math.PI * 2); ctx.fill();
      });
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
        var w = webWorld(i); if (vdot(vnorm(w), vnorm(basis.pos)) > 0.05) continue;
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
      var ctr = proj([0, TARGET_Y, 0], {});
      var coreR = 0.55 * 0.9 * basis.k / cam.dist;
      if ((modeName === 'hero' || modeName === 'rest') && Math.hypot(x - ctr.x, y - ctr.y) < coreR * 0.5) return { kind: 'core', id: 'core', x: ctr.x, y: ctr.y };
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
      if (dc > basis.rr * 0.82) return { kind: 'web', id: 'web', x: x, y: y };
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
    function cardHtml(it) {
      if (it.kind === 'fact') {
        var f = factById[it.id]; if (!f) return null;
        var src = f.source || {}, url = /^https?:\/\//i.test(src.url || '') ? src.url : null;
        var st = states[f.region] ? states[f.region].label : f.stateId;
        return '<div class="k">' + esc(st) + ' fact</div><div class="t">' + esc(f.topic || 'Fact') + '</div>' +
          (f.claim ? '<div class="c">' + esc(f.claim) + '</div>' : '') +
          '<div>' + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(src.domain || src.title || url) + '</a>' : '<span class="m">' + esc(src.domain || (src.kind === 'model' ? 'Written by the model' : 'No source')) + '</span>') + '</div>' +
          '<div class="m">' + (f.learnedAtStep ? 'Learned on question ' + esc(f.learnedAtStep) : 'On file from the start') + '</div>' +
          '<div class="n">' + esc(notice) + '</div>';
      }
      if (it.kind === 'state') {
        var i = stateIndex(it.id), lab = states[i] ? (states[i].label || states[i].id) : it.id, n = 0;
        facts.forEach(function (f) { if (f.region === i && visible[f.id]) n++; });
        return '<div class="k">State</div><div class="t">' + esc(lab) + '</div><div>' + n + ' fact' + (n === 1 ? '' : 's') + ' on file</div>' +
          '<div class="m">Questions about ' + esc(lab) + ' only use ' + esc(lab) + ' facts.</div>';
      }
      if (it.kind === 'agent') return it.id === 'without' ? '<div class="t">Agent without Habitat</div><div>Researches every question on the web.</div>' : '<div class="t">Agent on Habitat</div><div>Asks the brain first.</div>';
      if (it.kind === 'web') return '<div class="t">Open web</div><div>Every trip here costs time and money.</div>';
      if (it.kind === 'core') return '<div class="t">Core brain</div><div>Shared knowledge of the whole field.</div><div class="m">Off in this demo.</div>';
      return null;
    }
    function showCard(it) {
      if (!cardsOn) return;
      cardItem = it;
      var html = it && cardHtml(it);
      if (!html) { card.style.display = 'none'; return; }
      card.innerHTML = html; card.style.display = 'block';
      var cw = card.offsetWidth, ch = card.offsetHeight;
      var x = it.x + 16, y = it.y - ch / 2;
      if (x + cw > W - 8) x = it.x - 16 - cw;
      x = clamp(x, 8, Math.max(8, W - cw - 8)); y = clamp(y, 8, Math.max(8, H - ch - 8));
      card.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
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
      if (!hintShown && pointer.type === 'mouse' && ready) { hintShown = true; hintUntil = nowFn() + 2800; }
      if (!drag || drag.id !== e.pointerId) return;
      var dx = p.x - drag.x, dy = p.y - drag.y;
      if (Math.hypot(p.x - drag.sx, p.y - drag.sy) > 4) drag.moved = true;
      spin += dx * 0.008;
      if (drag.type !== 'touch') pitchOff = clamp(pitchOff + dy * 0.005, -35 * DEG - cam.pitch, 35 * DEG - cam.pitch);
      drag.x = p.x; drag.y = p.y; lastInteract = nowFn();
      var now = nowFn(); drag.hist.push([now, p.x, p.y]);
      while (drag.hist.length > 2 && now - drag.hist[0][0] > 80) drag.hist.shift();
      if (drag.moved && cardItem && pointer.type === 'mouse') showCard(null);
    }
    function onUp(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var d = drag; drag = null; lastInteract = nowFn();
      var h = d.hist; if (h.length > 1) { var a = h[0], b = h[h.length - 1], dt = b[0] - a[0]; if (dt > 0) spinVel = (b[1] - a[1]) * 0.008 / dt; }
      if (!d.moved) {
        var p = localXY(e), it = pickAt(p.x, p.y, d.type === 'touch');
        if (it) emit('pick', { kind: it.kind, id: it.id });
        if (d.type === 'touch' || d.type === 'pen') { if (sameItem(it, cardItem)) showCard(null); else showCard(it); }
        else showCard(it);
      }
    }
    function onCancel(e) { if (drag && drag.id === e.pointerId) drag = null; }
    function onLeave() { pointer.inside = false; if (hoverItem) { hoverItem = null; emit('hover', null); } if (pointer.type === 'mouse') showCard(null); }
    function onKey(e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); lastInteract = nowFn();
        var d = (e.key === 'ArrowLeft' ? -15 : 15) * DEG;
        spinTween = { from: spin, to: spin + d, t0: nowFn(), dur: reduced ? 1 : 300 };
      } else if (e.key === 'Escape') { showCard(null); container.blur(); }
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
    var core = null;
    // the core brain: a separate inner body, drawn as every other latitude ring only (a powered-down look),
    // with a brighter equator band of 120 points that turns slowly against the brain
    function makeCore() {
      var pos = [], band = [], cy = 0.02, rx = 0.34, ry = 0.29, rz = 0.42, rows = 20, k;
      for (var j = 2; j < rows - 1; j += 2) {
        if (j === rows / 2) continue;
        var th = j / rows * Math.PI, y = Math.cos(th), r = Math.sin(th), n = Math.max(10, Math.round(r * 96));
        for (k = 0; k < n; k++) { var a = k / n * Math.PI * 2 + j * 0.37; pos.push(Math.cos(a) * r * rx, cy + y * ry, Math.sin(a) * r * rz); band.push(0); }
      }
      for (k = 0; k < 120; k++) { var b = k / 120 * Math.PI * 2; pos.push(Math.cos(b) * rx * 1.04, cy, Math.sin(b) * rz * 1.04); band.push(1); }
      return { pos: new Float32Array(pos), band: new Float32Array(band) };
    }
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
          buildAsync({ n: TIERS.c2d.cortex, core: TIERS.c2d.core }, true).then(function (cl) { finishBoot(cl, TIERS.c2d.web); });
        }, options._genTimeout || 4000);
      }
      buildAsync({ n: count, core: coreCount }, !!options._syncGen).then(function (cl) {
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
      core = makeCore();
      measure(cloud);
      setupDocks();
      if (kind === 'webgl') {
        try { initGL(); } catch (e) { if (window.console) console.warn('HabitatBrain: WebGL failed, using the 2D version', e && e.message); disposeGL(); kind = 'canvas2d'; tierName = 'c2d'; }
      }
      if (kind === 'canvas2d') {
        if (gl) disposeGL();
        var fresh = document.createElement('canvas'); fresh.className = 'hb-gl'; root.replaceChild(fresh, glCanvas); glCanvas = fresh;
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
        if (back) { marks = { walls: {}, sites: {} }; facts.forEach(function (f) { f.uses = 0; f.landedAt = null; }); regionGlow = {}; }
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
      setMode: function (m) {
        if (!MODES[m] || m === modeName) return;
        if (m !== 'hero') stopAmbient();
        modeName = m; pitchOff = 0; setCamTarget(m, false);
        if (m === 'ask' && focusRegion >= 0 && reg && reg.info[focusRegion]) spinToFace(reg.info[focusRegion].mean || reg.info[focusRegion].c, 900);
      },
      on: function (name, fn) {
        if (!listeners[name] || typeof fn !== 'function') return function () { };
        listeners[name].push(fn);
        return function () { var i = listeners[name].indexOf(fn); if (i >= 0) listeners[name].splice(i, 1); };
      },
      resize: resize,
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
        listeners = { pick: [], hover: [] };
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
        get mode() { return modeName; },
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

  window.HabitatBrain = { create: create, version: '1.1.0', _geo: Geo, _dev: { assignRegions: assignRegions, buildKnn: buildKnn, carveGhost: carveGhost } };
})();
