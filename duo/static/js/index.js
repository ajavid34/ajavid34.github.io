/* DUO project page: page chrome (reveal, experiment explorer, lightbox, copy, count-up). */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function guard(name, fn) {
    try { fn(); } catch (err) { if (window.console) console.error('[duo] ' + name + ' failed:', err); }
  }

  /* ---- reveal on scroll (first, so a later failure can never leave the page hidden) ---- */
  guard('reveal', function () {
    var items = $$('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-visible'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });
    items.forEach(function (el) { io.observe(el); });
    // Safety net: anything still hidden after load + 4 s is shown.
    window.addEventListener('load', function () {
      setTimeout(function () {
        items.forEach(function (el) {
          var r = el.getBoundingClientRect();
          if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('is-visible');
        });
      }, 4000);
    });
  });

  /* ---- explorer: a grouped tab strip built from the panels themselves ---- */
  // Each .xp-panel names its tab (data-label) and its group (data-group). Without JS the panels simply stack.
  guard('explorer', function () {
    var open = {};
    // keep the address in step with the open panel, so a copied link opens the same table
    function remember(id) {
      try { history.replaceState(null, '', '#' + id); } catch (e) { /* file:// in some browsers */ }
    }
    function shown(el) {
      try { el.dispatchEvent(new CustomEvent('duo:shown', { bubbles: true })); } catch (e) { /* old browser: charts rely on ResizeObserver */ }
    }
    $$('[data-xp]').forEach(function (root) {
      var panels = $$('.xp-panel', root);
      if (!panels.length) return;
      var nav = document.createElement('div');
      nav.className = 'xp-nav';
      nav.setAttribute('role', 'tablist');
      nav.setAttribute('aria-label', root.getAttribute('aria-label') || 'Experiments');
      var tabs = [], groupName = null, groupEl = null, hasShade = !!$('table.can-heat:not(.heat-always)', root);

      function select(i, focus) {
        tabs.forEach(function (t, j) {
          var on = j === i;
          t.setAttribute('aria-selected', on ? 'true' : 'false');
          t.tabIndex = on ? 0 : -1;
          panels[j].hidden = !on;
        });
        if (focus) tabs[i].focus();
        shown(panels[i]);
      }

      panels.forEach(function (panel, i) {
        var g = panel.getAttribute('data-group') || '';
        if (g !== groupName) {
          groupName = g;
          var lab = document.createElement('div');
          lab.className = 'xp-group-label';
          lab.setAttribute('role', 'presentation');
          lab.textContent = g;
          nav.appendChild(lab);
          groupEl = document.createElement('div');
          groupEl.className = 'xp-group';
          groupEl.setAttribute('role', 'presentation');
          nav.appendChild(groupEl);
        }
        var tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'tab';
        tab.id = 'tab-' + panel.id;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', panel.id);
        tab.textContent = panel.getAttribute('data-label') || panel.id;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
        groupEl.appendChild(tab);
        tabs.push(tab);
        tab.addEventListener('click', function () { select(i, false); remember(panel.id); });
        tab.addEventListener('keydown', function (ev) {
          var j = -1, n = tabs.length;
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') j = (i + 1) % n;
          else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') j = (i - 1 + n) % n;
          else if (ev.key === 'Home') j = 0;
          else if (ev.key === 'End') j = n - 1;
          if (j >= 0) { ev.preventDefault(); select(j, true); remember(panels[j].id); }
        });
        open[panel.id] = function (scroll) {
          select(i, false);
          if (scroll) root.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        };
      });

      if (hasShade) {
        var foot = document.createElement('div');
        foot.className = 'xp-foot';
        foot.innerHTML = '<span class="swatches"><span><i class="ramp" aria-hidden="true"></i>darker is better</span>' +
          '<span><i class="ramp lo" aria-hidden="true"></i>AUROC below chance (0.5)</span></span>' +
          '<button class="icon-btn" type="button" data-shade-toggle aria-pressed="true">' +
          '<i class="fa-solid fa-droplet" aria-hidden="true"></i><span>Shading on</span></button>';
        nav.appendChild(foot);
      }
      root.insertBefore(nav, root.firstChild);
      select(0, false);
    });

    function fromHash() {
      var id = (location.hash || '').slice(1);
      if (id && open[id]) open[id](true);
    }
    window.addEventListener('hashchange', fromHash);
    fromHash();
    window.DUO_UI = {
      open: function (id, scroll) { if (!open[id]) return false; open[id](scroll); if (scroll) remember(id); return true; }
    };
  });

  /* ---- segmented switch between views of one panel (metric, dataset, hyperparameter) ---- */
  guard('seg', function () {
    $$('[data-seg]').forEach(function (root) {
      var btns = $$('[data-seg-for]', root), panes = $$('[data-seg-panel]', root);
      function select(key) {
        btns.forEach(function (b) {
          var on = b.getAttribute('data-seg-for') === key;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        panes.forEach(function (p) {
          var on = p.getAttribute('data-seg-panel') === key;
          p.hidden = !on;
          if (on) { try { p.dispatchEvent(new CustomEvent('duo:shown', { bubbles: true })); } catch (e) { /* see above */ } }
        });
      }
      btns.forEach(function (b) {
        b.addEventListener('click', function () { select(b.getAttribute('data-seg-for')); });
      });
      if (btns.length) select(btns[0].getAttribute('data-seg-for'));
    });
  });

  /* ---- table shading: one switch for every table on the page ---- */
  guard('shading', function () {
    var btns = $$('[data-shade-toggle]');
    function set(on) {
      document.body.classList.toggle('heat-off', !on);
      btns.forEach(function (b) {
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var label = $('span', b);
        if (label) label.textContent = on ? 'Shading on' : 'Shading off';
      });
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () { set(document.body.classList.contains('heat-off')); });
    });
  });

  /* ---- lightbox ---- */
  guard('lightbox', function () {
    var box = $('#lightbox');
    if (!box) return;
    var img = $('img', box);
    var opener = null;
    function open(src, alt, from) {
      opener = from || null;
      img.src = src;
      img.alt = alt || '';
      box.classList.add('is-open');
      box.tabIndex = -1;
      box.focus({ preventScroll: true });
    }
    function close() {
      if (!box.classList.contains('is-open')) return;
      box.classList.remove('is-open');
      img.removeAttribute('src');
      if (opener && opener.focus) opener.focus({ preventScroll: true });
      opener = null;
    }
    $$('[data-zoom]').forEach(function (el) {
      function go() {
        open(el.getAttribute('data-zoom') || el.currentSrc || el.src,
             el.getAttribute('data-alt') || el.getAttribute('alt') || '', el);
      }
      el.addEventListener('click', go);
      if (el.tagName === 'IMG') {
        el.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); }
        });
      }
    });
    box.addEventListener('click', close);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
  });

  /* ---- copy BibTeX ---- */
  guard('copy', function () {
    var btn = $('#copy-bibtex');
    var src = $('#bibtex-text');
    if (!btn || !src) return;
    var label = $('span', btn);
    function done(ok) {
      label.textContent = ok ? 'Copied' : 'Press Ctrl/Cmd+C';
      setTimeout(function () { label.textContent = 'Copy'; }, 1800);
    }
    function fallback(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
    btn.addEventListener('click', function () {
      var text = src.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(text); });
      } else {
        fallback(text);
      }
    });
  });

  /* ---- count-up stats ---- */
  guard('count-up', function () {
    var els = $$('[data-count]');
    if (!els.length || reduceMotion || !('IntersectionObserver' in window)) return;
    function fmt(el, v) {
      var d = parseInt(el.getAttribute('data-decimals') || '0', 10);
      return (el.getAttribute('data-prefix') || '') + v.toFixed(d) + (el.getAttribute('data-suffix') || '');
    }
    function run(el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var t0 = null;
      var dur = 1300;
      function step(now) {
        if (t0 === null) t0 = now;
        var p = Math.min(1, (now - t0) / dur);
        var e = 1 - Math.pow(1 - p, 3);
        el.textContent = fmt(el, target * e);
        if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(el, target);
      }
      el.textContent = fmt(el, 0);
      requestAnimationFrame(step);
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { io.unobserve(en.target); run(en.target); }
      });
    }, { threshold: 0.6 });
    els.forEach(function (el) { io.observe(el); });
  });
})();
