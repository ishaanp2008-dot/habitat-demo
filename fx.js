// Color transitions on scroll and view (fx.css). This script only marks what is on screen:
// - html.fx turns the transitions on. It is set last, and only when motion is allowed and
//   IntersectionObserver exists, so without JavaScript, with reduced motion, or if anything here
//   throws, no element is ever held back and the page shows in its final state.
// - .fx-in goes on a section (or a block of the results) the first time it comes into view, and stays.
// - .fx-here goes on the one section most in view, for its tint; it moves as the page scrolls.
// - The bar's current-section mark (aria-current, set by app.js) gets one line that slides between
//   the links in that section's color.
// It reads the page and adds classes; it never changes a figure, a word or the 3D brain.
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (!('IntersectionObserver' in window) || (reduce && reduce.matches)) return;

  // The opening screen, before the visitor scrolls: whatever appears there, however late it loads (the
  // opening's figures wait for the run files), is held (.fx-static, no entrance), so nothing on the first
  // screen shows, blinks out and plays again, on a fast laptop or a slow phone.
  var opening = function () { return (window.scrollY || root.scrollTop || 0) < 40; };

  try {
    var sections = [].slice.call(document.querySelectorAll('main > .sec'));

    // first sight: a section, once its top is a little way into the screen
    var entry = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (opening()) e.target.classList.add('fx-static');
        e.target.classList.add('fx-in');
        entry.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -16% 0px', threshold: 0 });
    sections.forEach(function (s) { entry.observe(s); });

    // first sight of a block inside a section (the opening's figures, the steps, the results' blocks);
    // a hidden block (display: none) is not intersecting, so it is marked when it is shown and seen.
    // It is marked as soon as its top is a little way into the screen (not a share of its height), so on
    // a phone a tall block never shows its figures at rest first and then plays them again.
    var blocks = ['hero-proof', 'steps', 'res-cards', 'res-under', 'res-hp', 'res-days'];
    var block = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var t = e.target;
        if (t.id === 'res-days') {
          // the bars grow left to right: each one's place in its row
          [].forEach.call(t.querySelectorAll('.mini'), function (row) {
            [].forEach.call(row.children, function (li, i) { li.style.setProperty('--fx-i', String(i)); });
          });
        }
        if (opening()) t.classList.add('fx-static');
        t.classList.add('fx-in');
        block.unobserve(t);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    blocks.forEach(function (id) { var el = document.getElementById(id); if (el) block.observe(el); });

    // the tint: the one section that fills the most of the screen (at least a quarter of it)
    var share = new Map();
    var here = new IntersectionObserver(function (es) {
      es.forEach(function (e) { share.set(e.target, e.isIntersecting ? e.intersectionRect.height / Math.max(1, window.innerHeight) : 0); });
      var best = null;
      var bestV = 0.25;
      sections.forEach(function (s) { var v = share.get(s) || 0; if (v > bestV) { bestV = v; best = s; } });
      sections.forEach(function (s) { s.classList.toggle('fx-here', s === best); });
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
    sections.forEach(function (s) { here.observe(s); });

    // the bar's sliding mark
    var nav = document.getElementById('nav');
    if (nav) {
      var line = document.createElement('i');
      line.className = 'fx-navline';
      line.setAttribute('aria-hidden', 'true');
      nav.appendChild(line);
      var place = function () {
        var a = nav.querySelector('a[aria-current]');
        if (!a || !a.offsetWidth) { line.classList.remove('is-on'); return; }
        // from off to on, the line appears under its link instead of sliding in from the left
        var jump = !line.classList.contains('is-on');
        line.classList.toggle('is-jump', jump);
        line.style.transform = 'translateX(' + (a.offsetLeft + 12) + 'px) scaleX(' + Math.max(0, a.offsetWidth - 24) / 100 + ')';
        line.setAttribute('data-sec', a.getAttribute('data-sec') || '');
        if (jump) void line.offsetWidth;
        line.classList.add('is-on');
        line.classList.remove('is-jump');
      };
      new MutationObserver(place).observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
      window.addEventListener('resize', place, { passive: true });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
      place();
    }

    // What is already on screen when this runs stays exactly as the page painted it: it is marked seen
    // and held (.fx-static: no entrance animation) before html.fx goes on, so the first screen never
    // blinks out and replays. Only what the visitor scrolls to plays its entrance.
    var vh = window.innerHeight || root.clientHeight || 0;
    var atRest = function (el) {
      if (!el || typeof el.getBoundingClientRect !== 'function' || !opening()) return false;
      var r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < vh;
    };
    var hold = function (el) { el.classList.add('fx-static'); el.classList.add('fx-in'); };
    sections.forEach(function (s) { if (atRest(s)) { hold(s); entry.unobserve(s); } });
    blocks.forEach(function (id) {
      var el = document.getElementById(id);
      if (atRest(el)) { hold(el); block.unobserve(el); }
    });
    root.classList.add('fx');
    // reduced motion switched on while the page is open: fx.css stops applying (its media query), and
    // nothing is left waiting for a class
    if (reduce && reduce.addEventListener) reduce.addEventListener('change', function () { if (reduce.matches) root.classList.remove('fx'); });
  } catch (err) {
    root.classList.remove('fx');
  }
})();
