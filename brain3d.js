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
    high: { cortex: 26000, core: 2400, web: 3000, pr: 2 },
    auto: { cortex: 18000, core: 1600, web: 2000, pr: 1.5 },
    low: { cortex: 9000, core: 900, web: 1200, pr: 1 },
    c2d: { cortex: 3500, core: 500, web: 600, pr: 1 }
  };
  var MODES = {
    // ring: the open web's outline as a share of the box's smaller half; h: the brain's half length as a share of the ring
    hero: { yaw: -62, pitch: 16, h: 0.63, ring: 0.94, base: 2.0 },
    race: { yaw: -58, pitch: 12, h: 0.66, ring: 0.95, base: 1.7, tall: 1.3 },
    ask: { yaw: -58, pitch: 12, h: 0.72, ring: 0.95, base: 1.7 },
    rest: { yaw: -62, pitch: 16, h: 0.60, ring: 0.94, base: 2.0 }
  };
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
      var rnd = mulberry32(SEED + 99), C = 220, centers = [], i;
      for (i = 0; i < C; i++) {
        var y = 1 - 2 * (i + 0.5) / C, r = Math.sqrt(1 - y * y), th = i * 2.399963 + (rnd() - 0.5) * 0.5;
        var d = [r * Math.cos(th), y + (rnd() - 0.5) * 0.06, r * Math.sin(th)];
        var l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); centers.push([d[0] / l, d[1] / l, d[2] / l]);
      }
      var sizes = [], tot = 0;
      for (i = 0; i < C; i++) { var s = 4 + Math.floor(rnd() * 11); sizes.push(s); tot += s; }
      var scale = Math.min(1, count / tot);
      var pts = [], off = [], clump = [];
      function gauss() { return (rnd() + rnd() + rnd() - 1.5) * 1.15; }
      for (i = 0; i < C; i++) {
        var c = centers[i], m = Math.max(2, Math.round(sizes[i] * scale));
        for (var j = 0; j < m; j++) {
          var p = [c[0] + gauss() * 0.06 / 3.0, c[1] + gauss() * 0.06 / 3.0, c[2] + gauss() * 0.06 / 3.0];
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

  function stateDir(id) {
    var g = GEO[String(id).toLowerCase()];
    var lon, lat;
    if (g) { lon = clamp(g.lon, -125, -67); lat = clamp(g.lat, 25, 49); }
    else { var h = hashStr(id); lon = -125 + (h % 1000) / 1000 * 58; lat = 38 + ((h >>> 10) % 1000) / 1000 * 11; }
    var th = (-150 + (lon + 125) / 58 * 300) * DEG;
    var y = -0.15 + (lat - 25) / 24 * 0.7;
    return vnorm([-Math.cos(th) * 0.8, y - BRAIN_C[1], Math.sin(th) * 1.0]);
  }

  function assignRegions(cl, knn, states) {
    var n = cl.n, P = cl.pos, part = cl.part, K = states.length;
    var region = new Float32Array(n).fill(-1), dB = new Float32Array(n).fill(9);
    var info = [];
    if (!K) return { region: region, dB: dB, info: info };
    var cortex = []; for (var i = 0; i < n; i++) if (part[i] === 0) cortex.push(i);
    // borders meander like natural sulci: regions are decided on a gently warped copy of the surface
    var sn = geoMain().noise, WP = new Float32Array(n * 3);
    for (var wi = 0; wi < cortex.length; wi++) {
      var q0 = cortex[wi], x0 = P[q0 * 3], y0 = P[q0 * 3 + 1], z0 = P[q0 * 3 + 2];
      WP[q0 * 3] = x0 + 0.075 * sn(2.3 * x0 + 31.1, 2.3 * y0 + 7.7, 2.3 * z0 + 3.3);
      WP[q0 * 3 + 1] = y0 + 0.075 * sn(2.3 * x0 + 13.9, 2.3 * y0 + 51.2, 2.3 * z0 + 17.4);
      WP[q0 * 3 + 2] = z0 + 0.075 * sn(2.3 * x0 + 71.3, 2.3 * y0 + 29.8, 2.3 * z0 + 41.6);
    }
    var anchors = [], used = {};
    states.forEach(function (s) {
      var d = stateDir(s.id), best = -1, bv = -2;
      for (var m = 0; m < cortex.length; m++) {
        var j = cortex[m]; if (used[j]) continue;
        var v = vnorm([P[j * 3] - BRAIN_C[0], P[j * 3 + 1] - BRAIN_C[1], P[j * 3 + 2] - BRAIN_C[2]]);
        var dt = vdot(v, d); if (dt > bv) { bv = dt; best = j; }
      }
      used[best] = 1; anchors.push([WP[best * 3], WP[best * 3 + 1], WP[best * 3 + 2]]);
    });
    function assign() {
      for (var m = 0; m < cortex.length; m++) {
        var j = cortex[m], x = WP[j * 3], y = WP[j * 3 + 1], z = WP[j * 3 + 2], bi = 0, bd = 1e9;
        for (var a = 0; a < K; a++) {
          var dx = anchors[a][0] - x, dy = anchors[a][1] - y, dz = anchors[a][2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; bi = a; }
        }
        region[j] = bi;
      }
    }
    for (var it = 0; it < 4; it++) {
      assign();
      var sum = []; for (var a = 0; a < K; a++) sum.push([0, 0, 0, 0]);
      cortex.forEach(function (j) { var s = sum[region[j]]; s[0] += WP[j * 3]; s[1] += WP[j * 3 + 1]; s[2] += WP[j * 3 + 2]; s[3]++; });
      var bestD = [], bestJ = [];
      for (a = 0; a < K; a++) { bestD.push(1e9); bestJ.push(-1); if (sum[a][3]) { sum[a][0] /= sum[a][3]; sum[a][1] /= sum[a][3]; sum[a][2] /= sum[a][3]; } }
      cortex.forEach(function (j) {
        var r = region[j], s = sum[r], dx = WP[j * 3] - s[0], dy = WP[j * 3 + 1] - s[1], dz = WP[j * 3 + 2] - s[2], d = dx * dx + dy * dy + dz * dz;
        if (d < bestD[r]) { bestD[r] = d; bestJ[r] = j; }
      });
      for (a = 0; a < K; a++) if (bestJ[a] >= 0) anchors[a] = [WP[bestJ[a] * 3], WP[bestJ[a] * 3 + 1], WP[bestJ[a] * 3 + 2]];
    }
    assign();
    // borders and distance to them over the neighbor graph
    var nb = knn.nb, nd = knn.nd, KK = knn.K, queue = [], inq = new Uint8Array(n);
    cortex.forEach(function (j) {
      for (var q = 0; q < KK; q++) {
        var o = nb[j * KK + q]; if (o < 0 || part[o] !== 0) continue;
        if (region[o] !== region[j]) { dB[j] = 0; queue.push(j); inq[j] = 1; break; }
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
    for (a = 0; a < K; a++) info.push({ maxD: 0, count: 0, c: [0, 0, 0], ci: -1, n: [0, 1, 0], pts: [] });
    cortex.forEach(function (j) {
      var r = region[j], f = info[r];
      if (dB[j] > 5) dB[j] = 0.5;
      f.count++; f.pts.push(j); if (dB[j] > f.maxD) f.maxD = dB[j];
      f.c[0] += P[j * 3]; f.c[1] += P[j * 3 + 1]; f.c[2] += P[j * 3 + 2];
    });
    info.forEach(function (f) {
      if (!f.count) return;
      f.c = vscale(f.c, 1 / f.count);
      // the label sits at the deepest interior point (farthest from any border), near the mean
      var best = -1, bv = -1e9;
      f.pts.forEach(function (j) {
        var d = Math.hypot(P[j * 3] - f.c[0], P[j * 3 + 1] - f.c[1], P[j * 3 + 2] - f.c[2]);
        var v = dB[j] * 1.0 - d * 0.35; if (v > bv) { bv = v; best = j; }
      });
      f.ci = best; f.c = [P[best * 3], P[best * 3 + 1], P[best * 3 + 2]];
      f.n = [cl.nrm[best * 3], cl.nrm[best * 3 + 1], cl.nrm[best * 3 + 2]];
    });
    return { region: region, dB: dB, info: info };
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
  var STYLE_ID = 'hb-style-v1';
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
      '.hb-card .m{color:var(--hb-dim)}'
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
    'uniform float uSharp[64]; uniform float uDM[64];',
    'uniform float uPR; uniform float uBase; uniform float uRef; uniform float uOpen; uniform float uFocus; uniform float uHover; uniform float uBMix; uniform float uAlpha; uniform float uGain;',
    'uniform vec3 uInk;',
    'uniform vec4 uWall; uniform vec2 uWallR; uniform vec4 uScan; uniform float uScanR; uniform vec4 uTrace; uniform vec2 uTraceRA;',
    'varying vec4 vC;',
    'void main(){',
    '  float isC = (aP < 0.5 && aR > -0.5) ? 1.0 : 0.0;',
    '  int ri = int(max(aR, 0.0) + 0.5);',
    '  float sh = mix(1.0, uSharp[ri], isC); float dm = mix(1.0, uDM[ri], isC);',
    '  float bg = isC * (1.0 - smoothstep(0.0, 0.035, aB)) * uBMix;',
    '  float g = max(aG, bg);',
    '  float lit = 0.0; float extra = 0.0; float lift = 0.0;',
    '  if (uWall.w > 0.001 && bg > 0.2) {',
    '    float inR = (abs(aR - uWallR.x) < 0.5 || abs(aR - uWallR.y) < 0.5) ? 1.0 : 0.0;',
    '    float k = inR * uWall.w * (1.0 - smoothstep(0.12, 0.25, distance(position, uWall.xyz))) * bg;',
    '    lit = max(lit, k); lift = k;',
    '  }',
    '  if (uTraceRA.y > 0.001 && bg > 0.2 && abs(aR - uTraceRA.x) < 0.5) {',
    '    float d = distance(position, uTrace.xyz);',
    '    lit = max(lit, (1.0 - smoothstep(0.0, 0.35, d - uTrace.w)) * uTraceRA.y * bg * 0.9);',
    '  }',
    '  if (uScan.w > -0.5 && abs(aR - uScanR) < 0.5) {',
    '    float d = distance(position, uScan.xyz); float x = (d - uScan.w * 1.6) / 0.10;',
    '    float band = exp(-x * x) * (1.0 - uScan.w * 0.5);',
    '    extra += band * 0.25 * (0.4 + g); lit = max(lit, band * 0.35);',
    '  }',
    '  float disp = -0.045 * aG * dm * aD - 0.063 * bg * dm + 0.010 * aC + 0.075 * lift;',
    '  float o = clamp((uOpen - aK * 0.5) / 0.5, 0.0, 1.0); o = 1.0 - pow(1.0 - o, 3.0);',
    '  vec3 p = (position + normal * disp) * mix(1.08, 1.0, o);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  float vz = -mv.z;',
    '  float a = (aP < 0.5 ? mix(0.10, 0.80, g) * sh : (aP < 1.5 ? 0.55 * mix(0.10, 0.80, g) : 0.32)) * uGain;',
    '  float t = clamp((vz - (uRef - 1.2)) / 2.4, 0.0, 1.0);',
    '  a *= mix(1.0, 0.18, pow(t, 1.2));',
    '  vec3 nv = normalize(normalMatrix * normal);',
    '  float f = dot(nv, normalize(-mv.xyz));',
    '  a *= mix(0.35, 1.0, smoothstep(-0.2, 0.3, f));',
    '  a *= 1.0 + 0.5 * pow(1.0 - abs(f), 3.0);',
    '  float bl = isC * (1.0 - smoothstep(0.004, 0.018, aB)) * uBMix;',
    '  float moat = isC * smoothstep(0.018, 0.03, aB) * (1.0 - smoothstep(0.035, 0.10, aB)) * uBMix;',
    '  vec3 col = mix(uInk, vec3(1.0), 0.45 * bl); a *= (1.0 + 0.7 * bl) * (1.0 - 0.6 * moat);',
    '  if (uFocus > -0.5) { if (abs(aR - uFocus) < 0.5) { col = mix(col, vec3(1.0), 0.25); } else { a *= 0.4; } }',
    '  if (uHover > -0.5 && abs(aR - uHover) < 0.5) { col = mix(col, vec3(1.0), 0.18); a *= 1.15; }',
    '  col = mix(col, vec3(1.0), lit);',
    '  a = a + extra + lit * 0.7;',
    '  a *= o * uAlpha;',
    '  gl_PointSize = clamp(uBase * mix(0.9, 1.15, g) * (uRef / vz), 1.0, 4.0) * uPR;',
    '  vC = vec4(col * a, a);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var VS_CORE = [
    'uniform float uPR; uniform float uRef; uniform float uAlpha; uniform float uSize; uniform vec3 uCol;',
    'varying vec4 vC;',
    'void main(){',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0); float vz = -mv.z;',
    '  float t = clamp((vz - (uRef - 0.7)) / 1.4, 0.0, 1.0);',
    '  float a = uAlpha * mix(1.0, 0.35, t);',
    '  gl_PointSize = max(1.0, uSize * uPR);',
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
    var basis = { pos: [0, 0, 5], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1], k: 1 };
    var frameFx = null;
    var lastFrame = 0, raf = 0, frameTimes = [], tierStep = 0;
    var pointer = { x: -1, y: -1, inside: false, moved: false, type: 'mouse' };
    var drag = null;
    var pickCache = [];
    var gl = null;  // three.js handles
    var c2 = null;  // 2D handles

    // ---------------- camera
    function modeTarget(m) {
      var M = MODES[m], k = (H / 2) / Math.tan(15 * DEG), rr = M.ring * Math.min(W, H * tallFor(M.tall)) / 2;
      var dist = k * 1.05 / (M.h * rr);
      return { yaw: M.yaw * DEG, pitch: M.pitch * DEG, dist: dist, ty: TARGET_Y, ring: M.ring, base: M.base, tall: tallFor(M.tall) };
    }
    // a wide, short frame (the run dashboard's stage) lets the brain grow past the height, up to tall x
    function tallFor(t) { return t && W >= H * 1.8 ? t : 1; }
    function setCamTarget(m, instant) {
      var t = modeTarget(m);
      if (instant || reduced) { camFrom = null; camTo = null; cam.yaw = t.yaw; cam.pitch = t.pitch; cam.dist = t.dist; cam.ty = t.ty; cam.ring = t.ring; cam.base = t.base; cam.tall = t.tall; return; }
      camFrom = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, ty: cam.ty, ring: cam.ring, base: cam.base, tall: cam.tall || 1 };
      camTo = t; camT0 = nowFn();
    }
    function updateCamera(now) {
      if (camTo) {
        var e = easeInOut((now - camT0) / camDur);
        ['yaw', 'pitch', 'dist', 'ty', 'ring', 'base', 'tall'].forEach(function (k) { cam[k] = lerp(camFrom[k], camTo[k], e); });
        if (e >= 1) { camFrom = null; camTo = null; }
      }
      var pitch = clamp(cam.pitch + pitchOff, -35 * DEG, 35 * DEG);
      var cp = Math.cos(pitch);
      var tgt = [0, cam.ty, 0];
      var pos = [tgt[0] + Math.sin(cam.yaw) * cp * cam.dist, tgt[1] + Math.sin(pitch) * cam.dist, tgt[2] + Math.cos(cam.yaw) * cp * cam.dist];
      var f = vnorm(vsub(tgt, pos)), r = vnorm(vcross(f, [0, 1, 0])), u = vcross(r, f);
      basis.pos = pos; basis.tgt = tgt; basis.f = f; basis.r = r; basis.u = u;
      basis.k = (H / 2) / Math.tan(15 * DEG);
      // the shell's radius is chosen so its outline lands on the ring
      var rr = (cam.ring || 0.94) * Math.min(W, H * (cam.tall || 1)) / 2;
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
    function withoutWorld(now) {
      var u = cam.dist / basis.k, x = 0.80 * basis.rr * u, y = -0.16 * basis.rr * u + Math.sin(now / 1000 * Math.PI * 2 * 0.2) * 0.02;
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
        extras: [[0.25, 1, 0.35], [-0.30, 1, -0.05], [0.45, 0.9, -0.55], [-0.25, 0.95, 0.75], [0.55, 0.85, 0.55]].map(function (d) { return makeDock(d, 0.3); })
      };
      docks.leaderBrain = makeDock([-0.15, 0.95, 0.35], 0);
    }

    function rebuildRegions() {
      if (!cloud) return;
      reg = assignRegions(cloud, knn, states);
      borderT0 = nowFn(); borderMix = 0;
      placeFacts();
      if (gl) { gl.attr.aR.array.set(reg.region); gl.attr.aR.needsUpdate = true; gl.attr.aB.array.set(reg.dB); gl.attr.aB.needsUpdate = true; }
      updateSharpTargets(true);
      updateAria();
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
        var cand = info.pts.filter(function (j) { return cloud.crest[j] > 0.5 && reg.dB[j] > 0.25 * info.maxD; });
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
        uSharp: { value: new Float32Array(64) }, uDM: { value: new Float32Array(64) }, uPR: { value: 1 }, uBase: { value: 2 }, uRef: { value: 5 },
        uGain: { value: 1.5 }, uOpen: { value: 0 }, uFocus: { value: -1 }, uHover: { value: -1 }, uBMix: { value: 1 }, uAlpha: { value: 1 },
        uInk: { value: new T.Vector3().fromArray(col.ink.rgb) }, uWall: { value: new T.Vector4(0, 0, 0, 0) }, uWallR: { value: new T.Vector2(-9, -9) },
        uScan: { value: new T.Vector4(0, 0, 0, -1) }, uScanR: { value: -9 }, uTrace: { value: new T.Vector4(0, 0, 0, 0) }, uTraceRA: { value: new T.Vector2(-9, 0) },
        uRound: { value: 1 }
      };
      var mat = blend(new T.ShaderMaterial({ uniforms: uni, vertexShader: VS_CORTEX, fragmentShader: FS_POINT }));
      var pts = new T.Points(geo, mat); pts.frustumCulled = false; brainG.add(pts);

      var cg = new T.BufferGeometry(); cg.setAttribute('position', new T.BufferAttribute(cloud.core, 3));
      var cu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.08 }, uSize: { value: 1.4 }, uCol: { value: new T.Vector3().fromArray(col.dim.rgb) }, uRound: { value: 1 } };
      var cmat = blend(new T.ShaderMaterial({ uniforms: cu, vertexShader: VS_CORE, fragmentShader: FS_POINT }));
      var cpts = new T.Points(cg, cmat); cpts.frustumCulled = false; brainG.add(cpts);

      var wg = new T.BufferGeometry(); wg.setAttribute('position', new T.BufferAttribute(web.pos, 3));
      wg.setAttribute('aOff', new T.BufferAttribute(web.off, 1)); wg.setAttribute('aL', new T.BufferAttribute(web.clump, 1));
      var wu = { uPR: { value: 1 }, uRef: { value: 5 }, uAlpha: { value: 0.22 }, uSize: { value: 1.6 }, uShell: { value: 3.4 }, uCol: { value: new T.Vector3().fromArray(col.web.rgb) }, uLit: { value: new T.Vector4(-9, 0, -9, 0) }, uBC: { value: new T.Vector4(0, 0, 1, 1) }, uView: { value: new T.Vector2(1, 1) }, uRound: { value: 1 } };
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
      var n = Math.min(cloud.n, TIERS.c2d.cortex), nc = Math.min(cloud.core.length / 3, TIERS.c2d.core), nw = Math.min(web.pos.length / 3, TIERS.c2d.web);
      c2 = { ctx: ctx, n: n, nc: nc, nw: nw, buckets: [] };
      for (var b = 0; b < 32; b++) c2.buckets.push([]);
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
        gl.uni.uInk.value.fromArray(col.ink.rgb); gl.cu.uCol.value.fromArray(col.dim.rgb); gl.wu.uCol.value.fromArray(col.web.rgb);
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
      var P = cloud.pos, best = -1, bd = 1e9, nb0 = knn.nb, K0 = knn.K;
      info.pts.forEach(function (j) {
        if (reg.dB[j] > 0.001) return;
        // prefer the border shared with the lookalike's own state, on the open side of the brain (not underneath, not in the fissure)
        var touches = false;
        for (var q = 0; q < K0; q++) { var o = nb0[j * K0 + q]; if (o >= 0 && reg.region[o] === otherFact.region) { touches = true; break; } }
        var y = P[j * 3 + 1], ax = Math.abs(P[j * 3]);
        var d = Math.hypot(P[j * 3] - otherFact.p[0], P[j * 3 + 1] - otherFact.p[1], P[j * 3 + 2] - otherFact.p[2]);
        d += (touches ? 0 : 0.6) + Math.max(0, -0.05 - y) * 3 + Math.max(0, 0.12 - ax) * 3 + Math.max(0, 0.3 - Math.abs(cloud.nrm[j * 3])) * 0.5;
        if (d < bd) { bd = d; best = j; }
      });
      if (best < 0) return null;
      var X = ptOf(best), nb = knn.nb, other = otherFact.region;
      for (var q = 0; q < knn.K; q++) { var o = nb[best * knn.K + q]; if (o >= 0 && reg.region[o] >= 0 && reg.region[o] !== askedR) { other = reg.region[o]; break; } }
      // an entry point inside the asked region, between its center and the crossing
      var mid = vlerp(info.c, X, 0.55), ej = -1, ed = 1e9;
      info.pts.forEach(function (j) {
        if (reg.dB[j] < 0.06) return;
        var d = Math.hypot(P[j * 3] - mid[0], P[j * 3 + 1] - mid[1], P[j * 3 + 2] - mid[2]);
        if (d < ed) { ed = d; ej = j; }
      });
      return { X: X, Xn: nOf(best), other: other, entry: ej >= 0 ? ptOf(ej) : info.c };
    }
    function spinToFace(localP, dur) {
      var az = Math.atan2(localP[0], localP[2]);
      var target = cam.yaw - az;
      var d = target - spin; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (reduced || dur === 0) { spin = spin + d; spinTween = null; return; }
      spinTween = { from: spin, to: spin + d, t0: nowFn(), dur: dur || 600 };
      spinVel = 0;
    }

    function play(ev) {
      return new Promise(function (resolve) {
        ev = ev || {};
        var e = {
          type: ev.type || 'web', agent: ev.agent === 'without' ? 'without' : 'with', stateId: ev.stateId,
          factIds: (ev.factIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          setAsideIds: (ev.setAsideIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          learnedIds: (ev.learnedIds || []).filter(function (id) { return factById[id] && factById[id].p; }),
          T: clampT(ev.durationMs), n: ev.n, gap: ev.gap === 'model' ? 'model' : 'web', viaWeb: ev.viaWeb !== false
        };
        if (e.agent === 'without' && e.type !== 'fresh') e.type = 'web';
        if (e.agent === 'without') { e.factIds = []; e.learnedIds = []; e.setAsideIds = []; }
        var a = buildAnim(e);
        a.resolve = resolve;
        if (!ready || destroyed || isPaused() || anims.length >= 6) { finishAnim(a, true); return; }
        a.t0 = nowFn();
        anims.push(a);
        a.safety = setTimeout(function () { if (a.resolve) { var r = a.resolve; a.resolve = null; if (!options._now) applyEnd(a); r(); } }, a.dur + 500);
        updateSharpTargets(false);
      });
    }
    function applyEnd(a) {
      var e = a.e;
      e.learnedIds.forEach(function (id) { visible[id] = true; a.landed[id] = true; });
      if (a.refuseHold) e.setAsideIds.forEach(function (id) { refusedUntil[id] = Math.max(refusedUntil[id] || 0, nowFn() + 2500); });
      updateSharpTargets(false); updateAria();
    }
    function finishAnim(a, immediate) {
      clearTimeout(a.safety);
      var i = anims.indexOf(a); if (i >= 0) anims.splice(i, 1);
      applyEnd(a);
      if (a.resolve) { var r = a.resolve; a.resolve = null; r(); }
    }

    // Each anim has update(t, F) that draws its moment t (ms since start) into the frame F.
    function buildAnim(e) {
      var a = { e: e, landed: {}, pending: e.learnedIds.slice(), dur: 1000, refuseHold: e.setAsideIds.length > 0 };
      var T = e.T, R = stateIndex(e.stateId);
      var w = e.agent === 'with';
      if (!ready || !docks) { a.update = function () { }; return a; }
      var dock = docks.w.p, agentL = docks.w.agent;
      var lead = mkPath([agentL, dock]);
      var surf = {};
      function sp(id) { var f = factById[id]; return surf[id] || (surf[id] = surfacePath(dock, f.p, 0.016)); }
      var clump = -1;
      function getClump(now) { if (clump < 0) clump = pickClump(agentWorld(e.agent, now), e.n, e.agent); return clump; }

      if (reduced) {
        a.dur = e.type === 'wrong_state' || e.setAsideIds.length ? 1500 : 600;
        a.update = function (t, F) {
          var k = Math.min(sstep(0, 150, t), 1 - sstep(a.dur - 150, a.dur, t));
          F.ping[e.agent] = Math.max(F.ping[e.agent] || 0, k * 0.5);
          e.factIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].flare = k; });
          e.learnedIds.forEach(function (id) { if (t > 150) { land(id, 150, t, F); } });
          if (e.setAsideIds.length) setAsideStatic(t, F, k);
        };
        if (e.setAsideIds.length) prepareSetAside();
        return a;
      }

      function ping(t, F, at) { var x = (t - (at || 0)) / 220; if (x >= 0 && x <= 1) F.ping[e.agent] = Math.max(F.ping[e.agent] || 0, Math.sin(Math.PI * x)); }
      function qtag(t, F) { if (e.n != null && t < 1200) F.tags.push({ key: 'q' + e.agent, text: 'Q' + e.n, at: e.agent, cls: w ? 'q' : 'qo', a: 1 - sstep(900, 1200, t) }); }
      function pulse(path, space, u, F, color, opts) {
        F.paths.push({ path: path, space: space, u: u, tail: (opts && opts.tail) || 0.3, color: color || 'accent', head: (opts && opts.head) || 2.6, w: (opts && opts.w) || 1.75, squash: opts && opts.squash, a: opts && opts.a != null ? opts.a : 1, trail: (opts && opts.trail) || 0 });
      }
      function land(id, at, t, F) {
        if (t < at) return;
        a.landed[id] = true; visible[id] = true;
        var x = (t - at) / 700;
        if (x <= 1) F.rings.push({ id: id, r: lerp(4, 28, easeOut(x)) / 2, a: 1 - easeOut(x), color: 'accent' });
        if (!factTags[id] || factTags[id].from !== a) factTags[id] = { from: a, until: nowFn() - (t - at) + 2400 };
      }
      function leadLit(t, F, from, to) { if (t >= from && t <= to) F.leadLit = Math.max(F.leadLit || 0, Math.sin(Math.PI * (t - from) / (to - from))); }
      function flare(id, t, F, from) {
        var x = (t - from) / 140; if (x < 0) return;
        F.fx[id] = F.fx[id] || {};
        F.fx[id].flare = Math.max(F.fx[id].flare || 0, x <= 1 ? Math.sin(Math.PI * Math.min(1, x * 1.4)) : 0);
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
            var lx = (t - start - Tout) / 300; if (lx <= 1) setLit(F, ci, 1 - lx);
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
        var x = (t - at) / 400; if (x < 0 || x > 1) return;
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

      var sa = null;  // set-aside geometry
      function prepareSetAside() {
        if (sa || R < 0 || !e.setAsideIds.length) return;
        var other = factById[e.setAsideIds[0]];
        var c = crossingInfo(R, other);
        if (!c) return;
        var p1 = surfacePath(dock, c.entry, 0.016), p2 = surfacePath(c.entry, c.X, 0.016);
        var full = joinPaths(p1, p2);
        var otherLabel = (states[other.region] && states[other.region].label) || other.stateId;
        sa = { c: c, path: full, other: other, label: 'Set aside: ' + otherLabel + ' rule' };
      }
      function setAsideStatic(t, F, k) {
        prepareSetAside(); if (!sa) return;
        F.wall = { p: sa.c.X, r1: R, r2: sa.c.other, amt: k };
        e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; });
        F.tags.push({ key: 'sa', text: sa.label, fact: sa.other.id, cls: 'refuse', a: k });
      }

      switch (e.type) {
        case 'memory':
        case 'assembled': {
          var ids = e.factIds.slice(0, 4), multi = e.type === 'assembled' && ids.length > 1;
          a.dur = multi ? 1100 : 900;
          if (e.setAsideIds.length) prepareSetAside();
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
            if (sa && t >= 400) { var k = Math.min(sstep(400, 450, t), 1 - sstep(600, 650, t)); F.wall = { p: sa.c.X, r1: R, r2: sa.c.other, amt: k * (0.6 + 0.4 * Math.sin(t / 18)) }; e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; }); }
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
            if (sa && t >= 400) { var k = Math.min(sstep(400, 450, t), 1 - sstep(600, 650, t)); F.wall = { p: sa.c.X, r1: R, r2: sa.c.other, amt: k }; e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; }); }
          };
          break;
        }
        case 'fresh': {
          a.dur = T + 400 + 220;
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (w) F.leadDim = Math.min(F.leadDim == null ? 1 : F.leadDim, lerp(1, 0.3, Math.min(sstep(0, 200, t), 1 - sstep(a.dur - 200, a.dur, t))));
            webTrip(t, F, 220, T / 2, T / 2, {});
            dissolve(t, F, 220 + T);
          };
          break;
        }
        case 'wrong_state': {
          prepareSetAside();
          var hasWeb = e.learnedIds.length > 0;
          var tw = 0.45 * T;
          a.dur = 1700 + (hasWeb ? tw * 2 + 600 + 700 : 600);
          if (sa && (modeName === 'race' || modeName === 'ask') && !drag) spinToFace(vlerp(sa.c.X, factById[e.setAsideIds[0]].p, 0.3), 600);
          a.update = function (t, F) {
            ping(t, F); qtag(t, F);
            if (t >= 220 && t < 400) pulse(lead, 'local', (t - 220) / 180, F);
            if (!sa) {
              if (hasWeb) { webTrip(t, F, 1700, tw, tw, { half: false }); carryIn(t, F, 1700 + 2 * tw, e.learnedIds, R); }
              return;
            }
            // lookalike pre-glow 400..900, then refused
            e.setAsideIds.forEach(function (id) {
              F.fx[id] = F.fx[id] || {};
              if (t >= 300 && t < 900) F.fx[id].pre = sstep(300, 500, t);
              if (t >= 900) F.fx[id].refused = 1;
            });
            if (t >= 400 && t < 900) pulse(sa.path, 'local', easeInOut((t - 400) / 500) * 0.999, F, 'accent', { tail: 0.22, head: 3 });
            // a faint trace of the route stays while the wall is up, so the turn-back reads
            if (t >= 400) F.chords.push({ path: sa.path, u: Math.min(1, easeInOut((t - 400) / 500)), a: 0.32 * (1 - sstep(1700, 2300, t)) });
            if (t >= 900 && t < 1300) {
              var b = (t - 900) / 400, back = 1 - 0.12 / sa.path.L * easeOut(b);
              var sq = t < 980 ? (t - 900) / 80 : 1;
              pulse(sa.path, 'local', back, F, 'accent', { tail: 0.10, head: 3, squash: sq, a: 1 - b });
            }
            if (t >= 880) {
              var wk = sstep(880, 1000, t) * (1 - sstep(1700, 2300, t));
              if (wk > 0) F.wall = { p: sa.c.X, r1: R, r2: sa.c.other, amt: wk };
              var tk = (t - 900) / 300;
              if (tk >= 0 && tk <= 1.6) F.trace = { p: sa.c.X, r: R, front: easeOut(Math.min(1, tk)) * 2.4, amt: 1 - sstep(1.0, 1.6, tk) };
              F.tags.push({ key: 'sa', text: sa.label, fact: sa.other.id, cls: 'refuse', a: sstep(900, 1050, t) });
            }
            if (hasWeb) { webTrip(t, F, 1700, tw, tw, {}); carryIn(t, F, 1700 + 2 * tw, e.learnedIds, R); }
          };
          break;
        }
        default: { // web
          if (!w) {
            a.dur = T + 220 + 400;
            a.update = function (t, F) { ping(t, F); qtag(t, F); webTrip(t, F, 220, T / 2, T / 2, {}); dissolve(t, F, 220 + T); };
            break;
          }
          var tw2 = 0.45 * T, via = e.viaWeb;
          var hasLearn = e.learnedIds.length > 0;
          a.dur = 700 + 2 * tw2 + (hasLearn ? 600 + 700 : 400);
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
            if (sa && t >= 400) { var k = Math.min(sstep(400, 450, t), 1 - sstep(600, 650, t)); F.wall = { p: sa.c.X, r1: R, r2: sa.c.other, amt: k }; e.setAsideIds.forEach(function (id) { F.fx[id] = F.fx[id] || {}; F.fx[id].refused = 1; }); }
          };
        }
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
        spin += 0.06 / 1000 * dt * easeInOut(idleAmt);
      }
      heroAmt = modeName === 'hero' ? Math.min(1, heroAmt + dt / 400) : Math.max(0, heroAmt - dt / 400);
      updateCamera(now);
      borderMix = clamp((now - borderT0) / 600, 0, 1);
      var ease = 1 - Math.exp(-dt / 260);
      for (var i = 0; i < 64; i++) sharpCur[i] += (sharpTarget[i] - sharpCur[i]) * ease;

      // run animations
      var F = { ping: {}, paths: [], rings: [], fx: {}, tags: [], lit: [], dust: [], chords: [], trails: [], sites: [], wall: null, scan: null, trace: null, leadLit: 0, leadDim: null };
      for (var q = anims.length - 1; q >= 0; q--) {
        var an = anims[q], t = now - an.t0;
        if (t >= an.dur) { finishAnim(an); continue; }
        an.update(t, F);
      }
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
    function shrinkBase() { return Math.max(0.8, Math.sqrt(H / 900)); }

    function renderGL(now, F, open) {
      var u = gl.uni;
      gl.brainG.rotation.y = spin; gl.webG.rotation.y = webSpin();
      gl.camera.position.set(basis.pos[0], basis.pos[1], basis.pos[2]); gl.camera.up.set(0, 1, 0); gl.camera.lookAt(basis.tgt[0], basis.tgt[1], basis.tgt[2]);
      var pr = gl.pr;
      u.uPR.value = pr; u.uBase.value = cam.base * shrinkBase(); u.uRef.value = cam.dist; u.uOpen.value = open; u.uBMix.value = borderMix;
      for (var i = 0; i < 64; i++) { u.uSharp.value[i] = 0.55 + 0.45 * sharpCur[i]; u.uDM.value[i] = 0.6 + 0.4 * sharpCur[i]; }
      var fr = focusRegion;
      u.uFocus.value = fr; u.uHover.value = hoverItem && hoverItem.kind === 'state' ? stateIndex(hoverItem.id) : -1;
      if (F.wall) { u.uWall.value.set(F.wall.p[0], F.wall.p[1], F.wall.p[2], F.wall.amt); u.uWallR.value.set(F.wall.r1, F.wall.r2); } else u.uWall.value.w = 0;
      if (F.scan) { u.uScan.value.set(F.scan.p[0], F.scan.p[1], F.scan.p[2], F.scan.u); u.uScanR.value = F.scan.r; } else u.uScan.value.w = -1;
      if (F.trace) { u.uTrace.value.set(F.trace.p[0], F.trace.p[1], F.trace.p[2], F.trace.front); u.uTraceRA.value.set(F.trace.r, F.trace.amt); } else u.uTraceRA.value.y = 0;
      var coreA = modeName === 'race' || modeName === 'ask' ? 0.3 : 0.55;
      gl.cu.uPR.value = pr; gl.cu.uRef.value = cam.dist; gl.cu.uAlpha.value = coreA * (reduced ? 1 : clamp((now - readyAt - 600) / 600, 0, 1));
      gl.wu.uPR.value = pr; gl.wu.uRef.value = cam.dist; gl.wu.uShell.value = cam.shell;
      var bc = brainScreen(); gl.wu.uBC.value.set(bc.x, H - bc.y, bc.rx, bc.ry); gl.wu.uView.value.set(W, H);
      gl.wu.uAlpha.value = 1.0 * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
      var L = F.lit; gl.wu.uLit.value.set(L[0] ? L[0][0] : -9, L[0] ? L[0][1] : 0, L[1] ? L[1][0] : -9, L[1] ? L[1][1] : 0);
      gl.renderer.render(gl.scene, gl.camera);
    }

    // canvas2d version of the same shading
    function render2D(now, F, open) {
      var ctx = c2.ctx, P = cloud.pos, Nn = cloud.nrm, n = c2.n;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      var B = c2.buckets, i, b;
      for (b = 0; b < 32; b++) B[b].length = 0;
      var cs = Math.cos(spin), sn = Math.sin(spin), s = {}, base = cam.base * shrinkBase();
      var fr = focusRegion, hr = hoverItem && hoverItem.kind === 'state' ? stateIndex(hoverItem.id) : -1;
      for (i = 0; i < n; i++) {
        var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        var nx = Nn[i * 3], ny = Nn[i * 3 + 1], nz = Nn[i * 3 + 2];
        var part = cloud.part[i], rg = reg ? reg.region[i] : -1, isC = part === 0 && rg >= 0;
        var sh = isC ? 0.55 + 0.45 * sharpCur[rg] : 1, dm = isC ? 0.6 + 0.4 * sharpCur[rg] : 1;
        var bg = isC ? (1 - sstep(0, 0.035, reg.dB[i])) * borderMix : 0;
        var g = Math.max(cloud.groove[i], bg), lit = 0, lift = 0;
        if (F.wall && bg > 0.2 && (rg === F.wall.r1 || rg === F.wall.r2)) {
          var dw = Math.hypot(x - F.wall.p[0], y - F.wall.p[1], z - F.wall.p[2]);
          lit = F.wall.amt * (1 - sstep(0.12, 0.25, dw)) * bg; lift = lit;
        }
        if (F.trace && bg > 0.2 && rg === F.trace.r) {
          var dtc = Math.hypot(x - F.trace.p[0], y - F.trace.p[1], z - F.trace.p[2]);
          lit = Math.max(lit, (1 - sstep(0, 0.35, dtc - F.trace.front)) * F.trace.amt * bg * 0.9);
        }
        var extra = 0;
        if (F.scan && rg === F.scan.r) {
          var ds = Math.hypot(x - F.scan.p[0], y - F.scan.p[1], z - F.scan.p[2]), xx = (ds - F.scan.u * 1.6) / 0.1;
          var band = Math.exp(-xx * xx) * (1 - F.scan.u * 0.5); extra += band * 0.25 * (0.4 + g); lit = Math.max(lit, band * 0.35);
        }
        var disp = -0.045 * cloud.groove[i] * dm * cloud.deep[i] - 0.063 * bg * dm + 0.010 * cloud.crest[i] + 0.075 * lift;
        var o = clamp((open - i / n * 0.5) / 0.5, 0, 1); o = 1 - Math.pow(1 - o, 3);
        var sc = lerp(1.08, 1, o);
        var px = (x + nx * disp) * sc, py = (y + ny * disp) * sc, pz = (z + nz * disp) * sc;
        var wx = px * cs + pz * sn, wz = -px * sn + pz * cs;
        proj([wx, py, wz], s);
        if (s.x < -4 || s.y < -4 || s.x > W + 4 || s.y > H + 4) continue;
        var al = (part === 0 ? lerp(0.10, 0.80, g) * sh : part === 1 ? 0.55 * lerp(0.10, 0.80, g) : 0.32) * 1.5;
        if (isC) { var bl = (1 - sstep(0.004, 0.018, reg.dB[i])) * borderMix, moat = sstep(0.018, 0.03, reg.dB[i]) * (1 - sstep(0.035, 0.10, reg.dB[i])) * borderMix; al *= (1 + 0.7 * bl) * (1 - 0.6 * moat); if (bl > 0.5) lit = Math.max(lit, 0.32); }
        al *= depthFade(s.z);
        var wnx = nx * cs + nz * sn, wnz = -nx * sn + nz * cs;
        var tc = vnorm([basis.pos[0] - wx, basis.pos[1] - py, basis.pos[2] - wz]);
        var f = wnx * tc[0] + ny * tc[1] + wnz * tc[2];
        al *= lerp(0.35, 1, sstep(-0.2, 0.3, f)); al *= 1 + 0.5 * Math.pow(1 - Math.abs(f), 3);
        if (fr >= 0) { if (rg === fr) lit = Math.max(lit, 0.25); else al *= 0.4; }
        if (hr >= 0 && rg === hr) lit = Math.max(lit, 0.18);
        al = (al + extra + lit * 0.7) * o;
        // canvas points are sparser: lift their alpha so the shape reads the same
        al = Math.min(1, al * 1.5);
        var bi = Math.min(15, Math.round(al * 15)) + (lit > 0.3 ? 16 : 0);
        B[bi].push(s.x, s.y);
      }
      var sz = clamp(1.5 * base / 2, 1, 2.2);
      for (b = 0; b < 32; b++) {
        var arr = B[b]; if (!arr.length) continue;
        var alpha = (b % 16) / 15; if (alpha <= 0) continue;
        ctx.fillStyle = b >= 16 ? 'rgba(255,255,255,' + alpha.toFixed(3) + ')' : col.ink.s(alpha);
        for (var k = 0; k < arr.length; k += 2) ctx.fillRect(arr[k] - sz / 2, arr[k + 1] - sz / 2, sz, sz);
      }
      // core
      var coreA = (modeName === 'race' || modeName === 'ask' ? 0.05 : 0.08) * 2.2 * (reduced ? 1 : clamp((now - readyAt - 600) / 600, 0, 1));
      if (coreA > 0) {
        ctx.fillStyle = col.dim.s(coreA);
        for (i = 0; i < c2.nc; i++) {
          var cx = cloud.core[i * 3], cy = cloud.core[i * 3 + 1], cz = cloud.core[i * 3 + 2];
          proj([cx * cs + cz * sn, cy, -cx * sn + cz * cs], s); ctx.fillRect(s.x - 0.6, s.y - 0.6, 1.2, 1.2);
        }
      }
      // web
      var bcs = brainScreen(), wa = 1.0 * (reduced ? 1 : clamp((now - readyAt - 1500) / 900, 0, 1));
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
          ctx.fillStyle = li > 0 ? 'rgba(220,227,242,' + aa.toFixed(3) + ')' : col.web.s(aa);
          ctx.fillRect(s.x - 0.7, s.y - 0.7, 1.4, 1.4);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // ---------------- overlay: agents, leads, facts, arcs, pulses, rings, labels
    var labelPool = {}, labelSeen = {};
    function label(key, text, x, y, a, cls, align) {
      labelSeen[key] = 1;
      var L = labelPool[key];
      if (!L) { L = { el: document.createElement('div'), text: null, cls: null, tx: '', op: '' }; labelsEl.appendChild(L.el); labelPool[key] = L; }
      if (L.text !== text) { L.el.textContent = text; L.text = text; L.w = 0; }
      var c = 'hb-l ' + (cls || ''); if (L.cls !== c) { L.el.className = c; L.cls = c; L.w = 0; }
      if (!L.w) L.w = L.el.offsetWidth || text.length * 6;
      var lx = align === 'right' ? x - L.w : align === 'center' ? x - L.w / 2 : x;
      lx = clamp(lx, 4, Math.max(4, W - L.w - 4)); var ly = clamp(y - 7, 2, H - 16);
      var tx = 'translate(' + Math.round(lx) + 'px,' + Math.round(ly) + 'px)';
      if (L.tx !== tx) { L.el.style.transform = tx; L.tx = tx; }
      var op = clamp(a, 0, 1).toFixed(2); if (L.op !== op) { L.el.style.opacity = op; L.op = op; }
      return { x: lx, y: ly, w: L.w };
    }
    function sweepLabels() {
      Object.keys(labelPool).forEach(function (k) {
        if (!labelSeen[k]) { var L = labelPool[k]; if (L.op !== '0.00') { L.el.style.opacity = '0'; L.op = '0.00'; } }
      });
      labelSeen = {};
    }

    function drawOverlay(now, F) {
      var ctx = octx;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      pickCache = [];
      if (!docks) { sweepLabels(); return; }
      var small = H < 340, phone = W < 560;
      var intro = reduced ? 1 : clamp((now - readyAt - 1200) / 600, 0, 1);
      var s = {};

      // leads and agents on the brain
      function drawDocked(d, alpha, color, scale, lit, dim) {
        var a = proj(toWorld(d.agent), {}), b = proj(toWorld(d.p), {});
        var f = facingOf(d.p, d.n), df = depthFade(b.z);
        var la = alpha * intro * (dim == null ? 1 : dim);
        // the lead draws from the dock out to the agent during the opening
        var ex = lerp(b.x, a.x, intro), ey = lerp(b.y, a.y, intro);
        ctx.lineWidth = 1; ctx.strokeStyle = color(la * 0.55 * (0.4 + 0.6 * df));
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(ex, ey); ctx.stroke();
        if (lit) { ctx.lineWidth = 1.5; ctx.strokeStyle = col.accent.s(lit * la); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke(); }
        ctx.lineWidth = 1; ctx.strokeStyle = color(la * (f > 0 ? 0.9 : 0.35));
        ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.stroke();
        return { a: a, la: la, scale: scale };
      }
      function drawAgent(p, color, scale, alpha, pingK, focus) {
        var r = 7 * scale * (1 + 0.6 * (pingK || 0)) * (focus ? 1.2 : 1);
        ctx.lineWidth = 1.25; ctx.strokeStyle = color(alpha);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = color(alpha); ctx.beginPath(); ctx.arc(p.x, p.y, 2.5 * scale, 0, Math.PI * 2); ctx.fill();
      }
      var inkS = col.ink.s, accS = col.accent.s, othS = col.other.s;
      if (heroAmt > 0) {
        docks.extras.forEach(function (d, i) {
          var r = drawDocked(d, 0.5 * heroAmt, inkS, 0.6);
          drawAgent(r.a, inkS, 0.6, 0.5 * heroAmt * intro, 0);
          pickCache.push({ kind: 'agent', id: 'with', x: r.a.x, y: r.a.y, extra: true });
          if (i === 0) docks.extraScreen = r.a;
        });
      }
      var wr = drawDocked(docks.w, 1, accS, 1, F.leadLit, F.leadDim);
      var wa = wr.a;
      drawAgent(wa, accS, 1, intro, F.ping['with'], focusAgentId === 'with');
      pickCache.push({ kind: 'agent', id: 'with', x: wa.x, y: wa.y });
      var wo = proj(withoutWorld(now), {});
      drawAgent(wo, othS, 1, intro, F.ping['without'], focusAgentId === 'without');
      pickCache.push({ kind: 'agent', id: 'without', x: wo.x, y: wo.y });
      var agentScreen = { 'with': wa, without: wo };

      // facts
      var pend = pendingSet();
      var showFactLabels = !small;
      var factLabelCount = 0;
      facts.forEach(function (f) {
        if (!f.p || !visible[f.id] || pend[f.id]) return;
        var wp = toWorld(f.p); proj(wp, s);
        var fac = facingOf(f.p, f.n), df = depthFade(s.z);
        var base = clamp(lerp(0.25, 0.9, sstep(-0.15, 0.35, fac)) * Math.max(df, 0.4), 0.25, 0.9);
        var fx = F.fx[f.id] || {};
        var refused = fx.refused || (refusedUntil[f.id] && refusedUntil[f.id] > now);
        if (focusRegion >= 0 && f.region !== focusRegion && !fx.pre && !refused) base *= 0.45;
        var focused = focusFactId === f.id || (hoverItem && hoverItem.kind === 'fact' && hoverItem.id === f.id);
        if (refused) {
          var ra = Math.max(base, 0.85);
          ctx.lineWidth = 1.5; ctx.strokeStyle = col.refuse.s(ra);
          ctx.beginPath(); ctx.arc(s.x, s.y, 5.5, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(s.x - 4, s.y + 4); ctx.lineTo(s.x + 4, s.y - 4); ctx.stroke();
        } else {
          var fl = fx.flare || 0, pre = fx.pre || 0;
          var rr = 3 + fl * 3 + pre * 0.8, a = Math.min(1, base + fl + pre);
          ctx.fillStyle = fl > 0.3 ? mixCss(col.accent.rgb, [1, 1, 1], fl * 0.7, a) : accS(a);
          ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, Math.PI * 2); ctx.fill();
          var src = f.source || {};
          ctx.lineWidth = 1; ctx.strokeStyle = accS(a * (focused ? 1 : 0.75));
          if (src.kind === 'model') ctx.setLineDash([2.2, 1.7]);
          ctx.beginPath(); ctx.arc(s.x, s.y, 5 + pre * 2 + (focused ? 1.5 : 0), 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          if (pre > 0) { ctx.strokeStyle = accS(pre * 0.5); ctx.beginPath(); ctx.arc(s.x, s.y, 10 + 2 * Math.sin(now / 60), 0, Math.PI * 2); ctx.stroke(); }
        }
        pickCache.push({ kind: 'fact', id: f.id, x: s.x, y: s.y });
        var tagOn = factTags[f.id] && factTags[f.id].until > now;
        if ((focused || tagOn) && (showFactLabels || tagOn) && factLabelCount < 3 && fac > -0.1) {
          factLabelCount++;
          var right = s.x < W * 0.6;
          label('f:' + f.id, shortTopic(f), right ? s.x + 12 : s.x - 12, s.y - 14, tagOn ? Math.min(1, (factTags[f.id].until - now) / 300) : 1, 'fact', right ? 'left' : 'right');
        }
      });
      // the wall: the border between the two states lights as a line across the signal's path
      if (F.wall && F.wall.amt > 0.01) {
        var wl = wallLine(F.wall);
        if (wl.length > 1) {
          var pts = wl.map(function (q) { return proj(toWorld(q.p), {}); });
          ctx.lineCap = 'round';
          for (var wi = 1; wi < pts.length; wi++) {
            var fade = Math.min(wl[wi].w, wl[wi - 1].w);
            ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,' + (F.wall.amt * fade * 0.95).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(pts[wi - 1].x, pts[wi - 1].y); ctx.lineTo(pts[wi].x, pts[wi].y); ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
      }
      // landing rings
      F.rings.forEach(function (r) {
        var f = factById[r.id]; if (!f || !f.p) return; proj(toWorld(f.p), s);
        ctx.lineWidth = 1.25; ctx.strokeStyle = accS(r.a); ctx.beginPath(); ctx.arc(s.x, s.y, r.r, 0, Math.PI * 2); ctx.stroke();
      });
      // chords between facts
      F.chords.forEach(function (c) { strokePath(ctx, c.path, 'local', 0, c.u, accS, 1.25, c.a * 0.9, false); });
      // pulses and arcs
      F.trails.forEach(function (tr) { strokePath(ctx, tr.path, 'world', 0, 1, tr.color === 'other' ? othS : accS, 1, tr.a, false); });
      F.sites.forEach(function (st) {
        if (st.a <= 0.01) return; var sp = proj(st.p, {});
        ctx.lineWidth = 1.25; ctx.strokeStyle = (st.color === 'other' ? othS : accS)(st.a * 0.9);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2); ctx.stroke();
      });
      F.paths.forEach(function (p) {
        var colr = p.color === 'other' ? othS : accS;
        if (p.trail) strokePath(ctx, p.path, p.space, 0, p.u, colr, 1, p.trail, false);
        var tail = p.tail / p.path.L;
        var u0 = Math.max(0, p.u - tail);
        strokePath(ctx, p.path, p.space, u0, p.u, colr, p.w, p.a, true);
        var hp = pathAt(p.path, p.u); if (p.space === 'local') hp = toWorld(hp); proj(hp, s);
        var hr = p.head;
        if (p.squash) {
          var hp2 = pathAt(p.path, Math.max(0, p.u - 0.02)); if (p.space === 'local') hp2 = toWorld(hp2);
          var s2 = proj(hp2, {}); var ang = Math.atan2(s.y - s2.y, s.x - s2.x);
          ctx.fillStyle = colr(p.a);
          ctx.beginPath(); ctx.ellipse(s.x, s.y, hr * (1 - 0.55 * p.squash), hr * (1 + 0.9 * p.squash), ang, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = mixCss(p.color === 'other' ? col.other.rgb : col.accent.rgb, [1, 1, 1], 0.35, p.a);
          ctx.beginPath(); ctx.arc(s.x, s.y, hr, 0, Math.PI * 2); ctx.fill();
        }
      });
      // returned points that keep nothing
      F.dust.forEach(function (d) {
        var c = agentScreen[d.agent]; var colr = d.color === 'other' ? othS : accS;
        for (var i = 0; i < 6; i++) {
          var an = i / 6 * Math.PI * 2 + 0.4, rr = 4 + d.x * 16;
          ctx.fillStyle = colr((1 - d.x) * 0.9);
          ctx.fillRect(c.x + Math.cos(an) * rr - 1, c.y + Math.sin(an) * rr - 1, 2, 2);
        }
      });

      // ---- labels
      // agents
      var agentLabels = !(modeName === 'hero' && phone);
      if (agentLabels) {
        var wl = wa.x < W / 2;
        label('a:with', 'Agent on Habitat', wl ? wa.x - 14 : wa.x + 14, wa.y, intro, 'ag', wl ? 'right' : 'left');
        label('a:without', 'Agent without Habitat', wo.x, wo.y + 22, intro, 'ago', 'center');
      }
      // Q tags and set-aside tags
      F.tags.forEach(function (tg) {
        if (tg.at) { var p = agentScreen[tg.at]; label(tg.key, tg.text, p.x, p.y - 22, tg.a, tg.cls, 'center'); return; }
        if (tg.fact) {
          var f = factById[tg.fact]; if (!f || !f.p) return; proj(toWorld(f.p), s);
          var right = s.x < W * 0.62;
          label(tg.key, tg.text, right ? s.x + 12 : s.x - 12, s.y + 14, tg.a, tg.cls, right ? 'left' : 'right');
        }
      });
      // state labels
      if (reg && states.length) {
        var cand = [];
        reg.info.forEach(function (inf, i) {
          if (!inf.count) return;
          var fac = facingOf(inf.c, inf.n), op = sstep(0.15, 0.45, fac);
          var prio = (i === focusRegion ? 3 : 0) + (hoverItem && hoverItem.kind === 'state' && stateIndex(hoverItem.id) === i ? 2 : 0) + (F.scan && F.scan.r === i ? 1 : 0) + (F.wall && (F.wall.r1 === i) ? 1 : 0);
          if (states.length > 6 && prio === 0) return;
          if (modeName === 'hero' && prio === 0) op *= 0.75;
          if (focusRegion >= 0 && i !== focusRegion) op *= 0.5;
          if (op < 0.02) return;
          cand.push({ i: i, op: op, prio: prio, fac: fac });
        });
        cand.sort(function (a, b) { return b.prio - a.prio || b.fac - a.fac; });
        cand.slice(0, 6).forEach(function (c) {
          var inf = reg.info[c.i]; proj(toWorld(vadd(inf.c, vscale(inf.n, 0.03))), s);
          label('s:' + states[c.i].id, states[c.i].label || states[c.i].id, s.x, s.y, c.op * intro, 'st' + (c.prio >= 2 ? ' on' : ''), 'center');
        });
      }
      // hero leader labels
      if (heroAmt > 0.01) {
        var ctr = proj([0, TARGET_Y, 0], {});
        var la = heroAmt * clamp((now - readyAt - 1500) / 900, 0, 1) * (reduced ? 1 : 1);
        if (reduced) la = heroAmt;
        var leaders = [], rpx = 1.02 * basis.k / cam.dist;
        // anchors sit on the thing; labels sit just outside the brain's outline, joined by a thin elbow line
        var top = nearestFrontPoint(ctr.x - 0.92 * rpx * 0.82, ctr.y - 0.40 * rpx * 0.62);
        if (top) leaders.push({ key: 'L:brain', text: 'Company brain', ax: top.x, ay: top.y, d: [-0.92, -0.40] });
        var cc = proj(toWorld([0, 0.04 * 0.55, -0.1 * 0.55]), {});
        leaders.push({ key: 'L:core', text: 'Core brain. Not on in this demo.', ax: cc.x, ay: cc.y, d: [-0.42, 0.98], mute: true });
        if (!phone) {
          var wc = webLeaderClump();
          if (wc) leaders.push({ key: 'L:web', text: 'Open web', ax: wc.x, ay: wc.y, free: true });
        }
        leaders.forEach(function (L) {
          var ex, ey, side;
          if (L.free) { ex = L.ax + 16; ey = L.ay - 16; side = 1; }
          else {
            ex = ctr.x + L.d[0] * (rpx + 18); ey = ctr.y + L.d[1] * (rpx * 0.78 + 18); side = L.d[0] > 0 ? 1 : -1;
          }
          var tx = ex + side * 14;
          ctx.lineWidth = 1; ctx.strokeStyle = inkS(0.32 * la);
          ctx.beginPath(); ctx.moveTo(L.ax, L.ay); ctx.lineTo(ex, ey); ctx.lineTo(tx, ey); ctx.stroke();
          ctx.fillStyle = inkS(0.85 * la); ctx.beginPath(); ctx.arc(L.ax, L.ay, 1.6, 0, Math.PI * 2); ctx.fill();
          label(L.key, L.text, side > 0 ? tx + 6 : tx - 6, ey, la, L.mute ? 'ld mute' : 'ld', side > 0 ? 'left' : 'right');
        });
      }
      sweepLabels();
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
      if (it.kind === 'core') return '<div class="t">Core brain</div><div>Shared knowledge of the whole field.</div><div class="m">Not on in this demo.</div>';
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
        states = (list || []).slice();
        if (cloud) { rebuildRegions(); }
      },
      setFacts: function (list) {
        facts = []; factById = {};
        (list || []).forEach(function (f) {
          if (!f || f.id == null) return;
          if (stateIndex(f.stateId) < 0) { if (window.console) console.warn('HabitatBrain: fact ' + f.id + ' has an unknown state ' + f.stateId + ', skipped'); return; }
          var o = { id: f.id, stateId: f.stateId, topic: f.topic, claim: f.claim, source: f.source || {}, learnedAtStep: f.learnedAtStep || 0, region: -1, p: null, n: null };
          facts.push(o); factById[o.id] = o;
        });
        placeFacts(); updateSharpTargets(true); updateAria();
      },
      setVisibleFacts: function (ids) {
        visible = {}; (ids || []).forEach(function (id) { visible[id] = true; });
        updateSharpTargets(true); updateAria();
      },
      play: play,
      focusState: function (id) {
        focusRegion = id == null ? -1 : stateIndex(id);
        if (focusRegion >= 0 && modeName === 'ask' && reg && reg.info[focusRegion]) spinToFace(reg.info[focusRegion].c, 900);
      },
      focusFact: function (id) { focusFactId = id == null ? null : id; },
      focusAgent: function (id) { focusAgentId = id === 'with' || id === 'without' ? id : null; },
      setMode: function (m) {
        if (!MODES[m] || m === modeName) return;
        modeName = m; pitchOff = 0; setCamTarget(m, false);
        if (m === 'ask' && focusRegion >= 0 && reg && reg.info[focusRegion]) spinToFace(reg.info[focusRegion].c, 900);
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
        get fps() { return frameTimes.length ? Math.round(1000 / (frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length)) : null; },
        setSpin: function (deg) { spin = deg * DEG; spinTween = null; spinVel = 0; },
        setPitch: function (deg) { pitchOff = deg * DEG - cam.pitch; },
        get mode() { return modeName; },
        frame: function () { frame(); },
        probe: function () {
          var F = frameFx || {}; var out = { paths: [] };
          (F.paths || []).forEach(function (p) {
            var a = pathAt(p.path, 0), b = pathAt(p.path, 1), h = pathAt(p.path, p.u);
            if (p.space === 'local') { a = toWorld(a); b = toWorld(b); h = toWorld(h); }
            var A = proj(a, {}), B = proj(b, {}), Hh = proj(h, {});
            out.paths.push({ sp: p.space, L: +p.path.L.toFixed(2), u: +p.u.toFixed(2), a: [A.x | 0, A.y | 0], b: [B.x | 0, B.y | 0], h: [Hh.x | 0, Hh.y | 0], al: p.a });
          });
          if (F.wall) { var wp = proj(toWorld(F.wall.p), {}); var cnt = 0; for (var i = 0; i < cloud.n; i++) { if (reg.dB[i] < 0.03 && (reg.region[i] === F.wall.r1 || reg.region[i] === F.wall.r2) && Math.hypot(cloud.pos[i * 3] - F.wall.p[0], cloud.pos[i * 3 + 1] - F.wall.p[1], cloud.pos[i * 3 + 2] - F.wall.p[2]) < 0.25) cnt++; }
            out.wall = { amt: F.wall.amt, r1: F.wall.r1, r2: F.wall.r2, xy: [wp.x | 0, wp.y | 0], n: cnt, p: F.wall.p.map(function (v) { return +v.toFixed(2); }) }; } out.anims = anims.length;
          return out;
        }
      }
    };
    boot();
    return api;
  }

  window.HabitatBrain = { create: create, version: '1.0.0', _geo: Geo };
})();
