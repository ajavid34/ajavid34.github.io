/* DUO project page: figures. No dependencies.
 *
 *   teaser   real per-image scores (static/data/duo_data.js, built by tools/build_assets.py)
 *   toy      exact closed form of the two-sheet model (Theorem 1 / App. "Two sheets")
 *   dotplot  numbers read from the hidden table next to the chart
 *   dumbbell benchmark overview and tap vs. output, read from tables written by tools/build_results.py
 *   cost     numbers read from the cost table on the page (one source for table + charts)
 */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SVGNS = 'http://www.w3.org/2000/svg';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function guard(name, fn) {
    try { fn(); } catch (err) { if (window.console) console.error('[duo] ' + name + ' failed:', err); }
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function svgEl(name, attrs, parent, text) {
    var n = document.createElementNS(SVGNS, name);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function signed(v, d) {
    if (Math.abs(v) < 0.5 * Math.pow(10, -d)) return (0).toFixed(d);   // no sign on a value that rounds to zero
    return (v < 0 ? '\u2212' : '+') + Math.abs(v).toFixed(d);
  }

  var COL = {
    id: cssVar('--viz-id', '#2166ac'),
    ood: cssVar('--viz-ood', '#b2182b'),
    ours: cssVar('--viz-ours', '#6a4ce2'),
    muted: cssVar('--viz-muted', '#8a9099'),
    grid: cssVar('--viz-grid', '#e7e7e7'),
    axis: cssVar('--viz-axis', '#c2c2c2'),
    warn: cssVar('--viz-warn', '#fbb315'),
    ink: cssVar('--ink', '#1d1f23'),
    ink2: cssVar('--ink-2', '#555a62'),
    ink3: cssVar('--ink-3', '#7b8089')
  };
  var FONT = '"Noto Sans", -apple-system, "Segoe UI", sans-serif';

  /* ---------------------------------------------------------------- shared */

  // Runs frame(dt) every animation frame while `el` is on screen and the tab is visible.
  function makeLoop(el, frame, maxDt) {
    var running = false, visible = !('IntersectionObserver' in window), raf = 0, last = 0;
    function tick(now) {
      raf = 0;
      if (!running) return;
      var dt = Math.min(maxDt || 0.05, Math.max(0, (now - last) / 1000));
      last = now;
      frame(dt);
      if (running) raf = requestAnimationFrame(tick);
    }
    function update() {
      var should = visible && !document.hidden;
      if (should && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(tick); }
      else if (!should && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        visible = es[es.length - 1].isIntersecting;
        update();
      }, { rootMargin: '120px 0px' }).observe(el);
    }
    document.addEventListener('visibilitychange', update);
    update();
  }

  function onceVisible(el, cb, threshold) {
    if (!('IntersectionObserver' in window)) { cb(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); cb(); }
    }, { threshold: threshold == null ? 0.35 : threshold });
    io.observe(el);
  }

  // Keeps a canvas backing store matched to its CSS box; calls cb() after every change.
  function watchSize(canvas, cb) {
    var size = { w: 0, h: 0, dpr: 1 };
    function measure() {
      var r = canvas.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 3);
      var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      if (w === size.w && h === size.h && dpr === size.dpr) return;
      size.w = w; size.h = h; size.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      cb();
    }
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(canvas);
    window.addEventListener('resize', measure);
    measure();
    return size;
  }

  var redraws = [];
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { redraws.forEach(function (f) { f(); }); });
  }

  var tipEl = null;
  function tipShow(rows, cx, cy) {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'viz-tip';
      tipEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(tipEl);
    }
    while (tipEl.firstChild) tipEl.removeChild(tipEl.firstChild);
    rows.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'row';
      if (r.color) {
        var sw = document.createElement('span');
        sw.className = 'stroke';
        sw.style.background = r.color;
        row.appendChild(sw);
      }
      if (r.label) row.appendChild(document.createTextNode(r.label + (r.value != null ? '\u00a0' : '')));
      if (r.value != null) {
        var b = document.createElement('b');
        b.textContent = r.value;
        row.appendChild(b);
      }
      tipEl.appendChild(row);
    });
    var w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    var x = cx + 14, y = cy + 16;
    if (x + w > window.innerWidth - 8) x = cx - w - 14;
    if (y + h > window.innerHeight - 8) y = cy - h - 12;
    tipEl.style.left = Math.max(8, x) + 'px';
    tipEl.style.top = Math.max(8, y) + 'px';
    tipEl.classList.add('is-on');
  }
  function tipHide() { if (tipEl) tipEl.classList.remove('is-on'); }
  function tipAtElement(rows, el) {
    var r = el.getBoundingClientRect();
    tipShow(rows, r.left + r.width / 2, r.top + r.height / 2);
  }

  function niceTicks(lo, hi, n) {
    var span = hi - lo;
    if (!(span > 0)) return { ticks: [], step: 1 };
    var raw = span / n, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / mag;
    var step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    var out = [];
    for (var v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
      out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return { ticks: out, step: step };
  }
  function fmtTick(v, step) {
    var d = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log(step) / Math.LN10 - 1e-9));
    return v.toFixed(d).replace('-', '\u2212');
  }

  function setPlayButton(btn, playing, playText, pauseText) {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    var icon = $('i', btn), label = $('span', btn);
    if (icon) icon.className = playing ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    if (label) label.textContent = playing ? pauseText : playText;
  }

  var DEBUG = (window.DUO_FIGS = {});

  /* ================================================================ teaser */

  guard('teaser', function () {
    var root = $('#teaser');
    var D = window.DUO_DATA;
    if (!root || !D || !D.pairs) return;
    var tags = Object.keys(D.pairs);
    if (!tags.length) return;

    var canvas = $('[data-role="hist"]', root);
    var ctx = canvas.getContext('2d');
    var stripEl = $('[data-role="strip"]', root);
    var aurocEl = $('[data-role="auroc"]', root);
    var xl0 = $('[data-role="xl0"]', root), xl1 = $('[data-role="xl1"]', root);
    var legId = $('[data-role="leg-id"]', root), legOod = $('[data-role="leg-ood"]', root);
    var playBtn = $('[data-role="play"]', root);
    var segBtns = $$('.seg button', root);
    var pairBtns = $$('[data-pair]', root);

    var NB = 40;                                  // histogram bins
    var HOLD0 = 2.4, FWD = 1.9, HOLD1 = 4.2, BACK = 1.3, GLIDE = 0.9;   // seconds
    var PAD = { l: 32, r: 8, t: 20, b: 24 };

    function quantile(sorted, q) {
      var p = q * (sorted.length - 1), i = Math.floor(p), f = p - i;
      return i + 1 < sorted.length ? sorted[i] * (1 - f) + sorted[i + 1] * f : sorted[i];
    }
    function fuse(o, g) {
      var h = 1 - g, i;
      for (i = 0; i < o.nId; i++) o.sId[i] = g * o.zrId[i] + h * o.zjId[i];
      for (i = 0; i < o.nOod; i++) o.sOod[i] = g * o.zrOod[i] + h * o.zjOod[i];
    }
    // Axis range of the fused score at weight g: [min, upper quantile], as in the paper's panels
    // (reconstruction panel: full range; DUO panel: clipped at the pooled 99.5th percentile).
    function range(o, g, qHi) {
      fuse(o, g);
      var all = new Float64Array(o.nId + o.nOod);
      all.set(o.sId);
      all.set(o.sOod, o.nId);
      all.sort();
      var lo = all[0], hi = quantile(all, qHi), pad = (hi - lo) * 0.015;
      return [lo - pad, hi + pad];
    }
    function prepare(d) {
      var o = {
        d: d, gamma: d.gamma_fig,
        zrId: Float64Array.from(d.zr_id), zjId: Float64Array.from(d.zj_id),
        zrOod: Float64Array.from(d.zr_ood), zjOod: Float64Array.from(d.zj_ood)
      };
      o.nId = o.zrId.length;
      o.nOod = o.zrOod.length;
      o.sId = new Float64Array(o.nId);
      o.sOod = new Float64Array(o.nOod);
      o.all = new Float64Array(o.nId + o.nOod);
      o.idx = new Uint32Array(o.nId + o.nOod);
      o.r0 = range(o, 1, 1);
      o.r1 = range(o, o.gamma, 0.995);
      return o;
    }
    // AUROC of the current fused scores (OOD positive), ties get average ranks.
    function auroc(o) {
      var n1 = o.nId, n2 = o.nOod, n = n1 + n2, all = o.all, idx = o.idx, i;
      all.set(o.sId);
      all.set(o.sOod, n1);
      for (i = 0; i < n; i++) idx[i] = i;
      idx.sort(function (a, b) { return all[a] - all[b]; });
      var rsum = 0;
      i = 0;
      while (i < n) {
        var j = i;
        while (j + 1 < n && all[idx[j + 1]] === all[idx[i]]) j++;
        var r = (i + j) / 2 + 1;
        for (var k = i; k <= j; k++) if (idx[k] >= n1) rsum += r;
        i = j + 1;
      }
      return (rsum - n2 * (n2 + 1) / 2) / (n1 * n2);
    }

    var P = {};
    tags.forEach(function (t) { P[t] = prepare(D.pairs[t]); });
    DEBUG.teaserAuroc = function (tag, g) { var o = P[tag]; fuse(o, g); var a = auroc(o); st.dirty = true; return a; };

    var st = {
      tag: tags[0], p: 0, target: 0,
      playing: !reduceMotion, autoPair: true, phase: 'hold0', t: 0,
      hot: -1, hotT: 0, ymax: 0, hover: -1, dirty: true, anim: false, seg: -1, lay: null, txt: ''
    };
    var cnt = { id: new Float64Array(NB), ood: new Float64Array(NB) };
    var disp = { id: new Float64Array(NB), ood: new Float64Array(NB) };
    var snap = true;

    /* ---- image strip ---- */
    var heads = [], tiles = [[], []], nameEls = [];
    (function buildStrip() {
      var d = P[st.tag].d;
      function cell(cls, text) {
        var c = document.createElement('div');
        if (cls) c.className = cls;
        if (text != null) c.textContent = text;
        stripEl.appendChild(c);
        return c;
      }
      stripEl.textContent = '';
      cell('head'); cell('head');
      cell('head span', 'denoised estimate at timestep \u03c4');
      cell('head');
      heads.push(cell('head', 'input'));
      d.taus.forEach(function (t, i) { heads.push(cell('head', (i === 0 ? '\u03c4 = ' : '') + t)); });
      ['id', 'ood'].forEach(function (kind, r) {
        var lab = cell('rowlab');
        lab.appendChild(document.createTextNode(kind === 'id' ? 'ID' : 'OOD'));
        var small = document.createElement('small');
        var key = document.createElement('i');
        key.className = 'key dot ' + kind;
        var nm = document.createElement('span');
        small.appendChild(key);
        small.appendChild(nm);
        lab.appendChild(small);
        nameEls.push(nm);
        for (var c = 0; c < 6; c++) {
          var tile = cell('tile');
          tile.style.backgroundPosition = (c * 20) + '% ' + (r * 100) + '%';
          tiles[r].push(tile);
        }
      });
    })();

    function setHot(c) {
      if (c === st.hot) return;
      [st.hot, c].forEach(function (col, which) {
        if (col < 0) return;
        var on = which === 1;
        tiles[0][col].classList.toggle('is-hot', on);
        tiles[1][col].classList.toggle('is-hot', on);
        heads[col].classList.toggle('is-hot', on);
      });
      st.hot = c;
    }

    function setPair(tag) {
      st.tag = tag;
      var d = P[tag].d;
      tiles.forEach(function (row) {
        row.forEach(function (t) { t.style.backgroundImage = 'url("' + d.strip + '")'; });
      });
      nameEls[0].textContent = d.id_name;
      nameEls[1].textContent = d.ood_name;
      legId.textContent = d.id_name + ' (ID)';
      legOod.textContent = d.ood_name + ' (OOD)';
      pairBtns.forEach(function (b) {
        var on = b.getAttribute('data-pair') === tag;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      canvas.setAttribute('aria-label',
        'Histograms of the score on ' + d.id_name + ' (ID) and ' +
        d.ood_name + ' (OOD) test images. Reconstruction only: AUROC ' + d.auroc_recon +
        '. DUO: AUROC ' + d.auroc_duo + '.');
      st.dirty = true;
    }

    function setPlaying(on) {
      st.playing = on;
      setPlayButton(playBtn, on, 'Play', 'Pause');
      if (on) {
        if (st.p >= 1) { st.phase = 'hold1'; st.t = 0; }
        else if (st.p <= 0) { st.phase = 'hold0'; st.t = HOLD0 * 0.6; }
        else { st.phase = 'fwd'; st.t = st.p * FWD; }
      } else {
        st.target = st.p >= 0.5 ? 1 : 0;
        setHot(-1);
      }
    }

    function draw(dt) {
      var o = P[st.tag], d = o.d;
      var e = ease(st.p);
      var g = 1 - (1 - o.gamma) * e;
      fuse(o, g);
      var lo = lerp(o.r0[0], o.r1[0], e), hi = lerp(o.r0[1], o.r1[1], e), bw = (hi - lo) / NB;
      var beyond = 0, i, b;
      cnt.id.fill(0);
      cnt.ood.fill(0);
      for (i = 0; i < o.nId; i++) {
        b = Math.floor((o.sId[i] - lo) / bw);
        if (b >= NB) beyond++; else cnt.id[b < 0 ? 0 : b]++;
      }
      for (i = 0; i < o.nOod; i++) {
        b = Math.floor((o.sOod[i] - lo) / bw);
        if (b >= NB) beyond++; else cnt.ood[b < 0 ? 0 : b]++;
      }

      // displayed heights chase the exact counts (exact whenever the figure is at rest)
      var k = (snap || dt == null) ? 1 : 1 - Math.exp(-dt * 18);
      var moving = false, m = 0;
      ['id', 'ood'].forEach(function (key) {
        var c = cnt[key], s = disp[key];
        for (var j = 0; j < NB; j++) {
          var diff = c[j] - s[j];
          if (Math.abs(diff) < 0.05) s[j] = c[j]; else { s[j] += diff * k; moving = true; }
          if (s[j] > m) m = s[j];
        }
      });
      var want = (m * 1.12) || 1;
      if (snap || !st.ymax) st.ymax = want;
      else {
        var dy = want - st.ymax;
        if (Math.abs(dy) < want * 0.004) st.ymax = want;
        else { st.ymax += dy * (dt == null ? 1 : 1 - Math.exp(-dt * 9)); moving = true; }
      }
      if (st.ymax < m * 1.02) st.ymax = m * 1.02;
      snap = false;
      st.anim = moving;

      var w = size.w, h = size.h;
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      var L = PAD.l, T = PAD.t, pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b, base = T + ph;
      st.lay = { L: L, pw: pw, lo: lo, bw: bw };
      var settle = clamp(1 - Math.min(e, 1 - e) * 6, 0, 1);   // axis annotations fade while the range moves
      function Y(c) { return base - c / st.ymax * ph; }

      ctx.font = '400 10.5px ' + FONT;
      ctx.textBaseline = 'middle';

      // y grid and labels
      var yt = niceTicks(0, st.ymax / 1.05, 3);
      ctx.globalAlpha = settle;
      ctx.textAlign = 'right';
      ctx.lineWidth = 1;
      yt.ticks.forEach(function (v) {
        if (v <= 0) return;
        var y = Math.round(Y(v)) + 0.5;
        ctx.strokeStyle = COL.grid;
        ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke();
        ctx.fillStyle = COL.ink3;
        ctx.fillText(fmtTick(v, yt.step), L - 6, y);
      });
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
      ctx.fillStyle = COL.ink3;
      ctx.fillText('images per bin', 0, 8);

      // hovered bin
      if (st.hover >= 0) {
        ctx.fillStyle = rgba(COL.ink, 0.06);
        ctx.fillRect(L + st.hover * pw / NB, T, pw / NB, ph);
      }

      // step-filled histograms
      ctx.save();
      ctx.beginPath();
      ctx.rect(L - 2, 0, pw + 4, base - 0.5);
      ctx.clip();
      [['id', COL.id], ['ood', COL.ood]].forEach(function (s) {
        var c = disp[s[0]];
        ctx.beginPath();
        ctx.moveTo(L, base + 2);
        for (var j = 0; j < NB; j++) {
          var y = Y(c[j]);
          ctx.lineTo(L + j * pw / NB, y);
          ctx.lineTo(L + (j + 1) * pw / NB, y);
        }
        ctx.lineTo(L + pw, base + 2);
        ctx.fillStyle = rgba(s[1], 0.3);
        ctx.fill();
        ctx.strokeStyle = s[1];
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.stroke();
      });
      ctx.restore();

      // baseline, x ticks
      ctx.strokeStyle = COL.axis;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L, base + 0.5); ctx.lineTo(L + pw, base + 0.5); ctx.stroke();
      var xt = niceTicks(lo, hi, 6);
      ctx.globalAlpha = settle;
      ctx.textAlign = 'center';
      ctx.fillStyle = COL.ink2;
      xt.ticks.forEach(function (v) {
        var x = L + (v - lo) / (hi - lo) * pw;
        if (x < L + 4 || x > L + pw - 4) return;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, base + 1); ctx.lineTo(Math.round(x) + 0.5, base + 5); ctx.stroke();
        ctx.fillText(fmtTick(v, xt.step), x, base + 14);
      });
      if (beyond > 0 && e > 0.5) {
        ctx.textAlign = 'right';
        ctx.fillStyle = COL.ink3;
        ctx.fillText(beyond + ' beyond the axis \u2192', L + pw, 8);
      }
      ctx.globalAlpha = 1;

      // readouts
      var txt = st.p <= 0 ? d.auroc_recon : st.p >= 1 ? d.auroc_duo : auroc(o).toFixed(3);
      if (txt !== st.txt) { aurocEl.textContent = txt; st.txt = txt; }
      xl0.style.opacity = String(1 - e);
      xl1.style.opacity = String(e);
      var seg = e < 0.5 ? 0 : 1;
      if (seg !== st.seg) {
        st.seg = seg;
        segBtns.forEach(function (bt) {
          var on = Number(bt.getAttribute('data-mode')) === seg;
          bt.classList.toggle('is-active', on);
          bt.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
    }

    function frame(dt) {
      if (st.playing) {
        st.t += dt;
        var p = st.p;
        if (st.phase === 'hold0') { p = 0; if (st.t >= HOLD0) { st.phase = 'fwd'; st.t = 0; } }
        else if (st.phase === 'fwd') { p = Math.min(1, st.t / FWD); if (st.t >= FWD) { st.phase = 'hold1'; st.t = 0; } }
        else if (st.phase === 'hold1') { p = 1; if (st.t >= HOLD1) { st.phase = 'back'; st.t = 0; } }
        else {
          p = Math.max(0, 1 - st.t / BACK);
          if (st.t >= BACK) {
            st.phase = 'hold0'; st.t = 0;
            if (st.autoPair && tags.length > 1) setPair(tags[(tags.indexOf(st.tag) + 1) % tags.length]);
          }
        }
        if (p !== st.p) { st.p = p; st.dirty = true; }
        st.hotT += dt;
        if (st.hotT >= 0.9) { st.hotT = 0; setHot((st.hot + 1) % 6); }
      } else if (st.p !== st.target) {
        var dlt = st.target - st.p, stp = reduceMotion ? 1 : dt / GLIDE;
        st.p = Math.abs(dlt) <= stp ? st.target : st.p + (dlt > 0 ? stp : -stp);
        st.dirty = true;
      }
      if (st.dirty || st.anim) { st.dirty = false; draw(dt); }
    }

    var size = watchSize(canvas, function () { st.dirty = true; snap = true; if (size) draw(null); });
    redraws.push(function () { st.dirty = true; });
    setPair(st.tag);
    setPlaying(st.playing);
    draw(null);
    makeLoop(root, frame);

    playBtn.addEventListener('click', function () { setPlaying(!st.playing); });
    segBtns.forEach(function (bt) {
      bt.addEventListener('click', function () {
        if (st.playing) setPlaying(false);
        st.target = Number(bt.getAttribute('data-mode'));
        st.dirty = true;
      });
    });
    pairBtns.forEach(function (bt) {
      bt.addEventListener('click', function () {
        var tag = bt.getAttribute('data-pair');
        st.autoPair = false;
        if (!P[tag] || tag === st.tag) return;
        setPair(tag);
        if (st.playing) { st.phase = 'hold0'; st.t = 0; st.p = 0; }
      });
    });

    canvas.addEventListener('pointermove', function (ev) {
      var lay = st.lay;
      if (!lay) return;
      var r = canvas.getBoundingClientRect();
      var b = Math.floor((ev.clientX - r.left - lay.L) / lay.pw * NB);
      if (b < 0 || b >= NB) { if (st.hover >= 0) { st.hover = -1; st.dirty = true; } tipHide(); return; }
      if (b !== st.hover) { st.hover = b; st.dirty = true; }
      var d = P[st.tag].d;
      var a = lay.lo + b * lay.bw, c = a + lay.bw;
      tipShow([
        { label: 'Score', value: a.toFixed(2).replace('-', '\u2212') + ' to ' + c.toFixed(2).replace('-', '\u2212') },
        { color: COL.id, label: d.id_name + ' (ID)', value: String(Math.round(cnt.id[b])) },
        { color: COL.ood, label: d.ood_name + ' (OOD)', value: String(Math.round(cnt.ood[b])) }
      ], ev.clientX, ev.clientY);
    });
    canvas.addEventListener('pointerleave', function () {
      if (st.hover >= 0) { st.hover = -1; st.dirty = true; }
      tipHide();
    });
  });

  /* =================================================================== toy */

  guard('toy', function () {
    var root = $('#toy');
    if (!root) return;
    var canvas = $('[data-role="scene"]', root);
    var ctx = canvas.getContext('2d');
    var chart = $('[data-role="charts"]', root);
    var slider = $('#toy-zeta');
    var out = $('[data-role="zeta"]', root);
    var playBtn = $('[data-role="play"]', root);
    var verdict = $('[data-role="verdict"]', root);
    var presets = $$('[data-zeta]', root);

    var ZMIN = 0.5, ZMAX = 12, LOGR = Math.log(ZMAX / ZMIN);
    function zOf(v) { return ZMIN * Math.exp(LOGR * clamp(v, 0, 1)); }
    function vOf(z) { return clamp(Math.log(z / ZMIN) / LOGR, 0, 1); }

    /* Closed form (paper, App. "Two sheets"): with U the noisy branch coordinate in noise
     * standard deviations, U = xi under OOD and U = +-zeta/2 + xi under ID, xi ~ N(0,1);
     * f(u) = m tanh(zeta u / 2), v(u) = m^2 sech^2(zeta u / 2);
     *   Delta_MSE  = m^2 - E v(xi) - E v(xi + zeta/2)
     *   Delta_spec =       E v(xi) - E v(xi + zeta/2)        (covariance trace)
     * Returned in units of m^2 = omega^2 / 4. Expectations: trapezoid rule on [-8, 8]. */
    var NQ = 1601, QX = new Float64Array(NQ), QW = new Float64Array(NQ);
    (function () {
      var h = 16 / (NQ - 1), s = 0, i;
      for (i = 0; i < NQ; i++) {
        var x = -8 + i * h;
        QX[i] = x;
        QW[i] = Math.exp(-0.5 * x * x) * (i === 0 || i === NQ - 1 ? 0.5 : 1);
        s += QW[i];
      }
      for (i = 0; i < NQ; i++) QW[i] /= s;
    })();
    function sech2(x) { var c = Math.cosh(x); return 1 / (c * c); }
    function gaps(z) {
      var a = z / 2, vq = 0, vp = 0;
      for (var i = 0; i < NQ; i++) {
        vq += QW[i] * sech2(a * QX[i]);
        vp += QW[i] * sech2(a * (a + QX[i]));
      }
      return { mse: 1 - vq - vp, spec: vq - vp };
    }
    var zStar = (function () {      // zero of the reconstruction gap
      var lo = 1, hi = 4;
      for (var i = 0; i < 50; i++) { var mid = (lo + hi) / 2; if (gaps(mid).mse < 0) lo = mid; else hi = mid; }
      return (lo + hi) / 2;
    })();
    DEBUG.toyGaps = gaps;
    DEBUG.toyCrossover = zStar;

    /* Fifteen lanes: 4 samples on each ID sheet and 7 on the OOD midplane, each with one fixed
     * noise draw. The draws are the stratified normal quantiles of each group, so the lanes are a
     * representative sample and nothing is random. */
    var Q4 = [0.3186, -1.1503, 1.1503, -0.3186];
    var Q7 = [0.3661, -1.4652, 0.7916, 0, -0.7916, 1.4652, -0.3661];
    var lanes = [];
    (function () {
      var ip = 0, im = 0, io = 0;
      for (var i = 0; i < 15; i++) {
        if (i % 2 === 1) lanes.push({ s: 0, eps: Q7[io++] });
        else if ((i / 2) % 2 === 0) lanes.push({ s: 1, eps: Q4[ip++] });
        else lanes.push({ s: -1, eps: -Q4[im++] });
      }
    })();

    var st = { z: zOf(Number(slider.value) / 1000), playing: !reduceMotion, ph: 0, glide: null, dirty: true, regime: '' };
    var PERIOD = 20;

    /* ---- charts (SVG) ---- */
    var X0 = 38, X1 = 350, A0 = 26, A1 = 138, B0 = 184, B1 = 286, VBW = 360;
    function cx(z) { return X0 + vOf(z) * (X1 - X0); }
    function ya(v) { return A1 - (v + 1) / 2 * (A1 - A0); }
    function yb(v) { return B1 - v / 0.4 * (B1 - B0); }
    function label(x, y, cls, text, anchor, sub) {
      var t = svgEl('text', { x: x, y: y, 'class': cls }, chart, text);
      if (anchor) t.setAttribute('text-anchor', anchor);
      if (sub) svgEl('tspan', { dy: 3, 'font-size': '0.74em' }, t, sub);
      return t;
    }
    var cursor, ptA, ptB, valA, valB, hoverLine;
    (function buildCharts() {
      // panel A: reconstruction gap
      svgEl('rect', { x: X0, y: A0, width: cx(zStar) - X0, height: A1 - A0, fill: rgba(COL.warn, 0.17) }, chart);
      [-1, 0, 1].forEach(function (v) {
        svgEl('line', { x1: X0, x2: X1, y1: ya(v), y2: ya(v), 'class': v === 0 ? 'axis' : 'grid' }, chart);
        label(X0 - 6, ya(v) + 4, 't-tick', v === 0 ? '0' : signed(v, 0), 'end');
      });
      label(X0 + 6, A0 + 13, 't-small', 'reconstruction inverted');
      label(X0, 15, 't-title', 'Reconstruction gap \u0394', null, 'MSE');
      valA = label(X1, 15, 't-value', '', 'end');
      // panel B: spectral gap
      [0, 0.2, 0.4].forEach(function (v) {
        svgEl('line', { x1: X0, x2: X1, y1: yb(v), y2: yb(v), 'class': v === 0 ? 'axis' : 'grid' }, chart);
        label(X0 - 6, yb(v) + 4, 't-tick', v === 0 ? '0' : v.toFixed(1), 'end');
      });
      label(X0, 173, 't-title', 'Spectral gap \u0394', null, 'spec');
      valB = label(X1, 173, 't-value', '', 'end');
      // shared x axis
      [0.5, 1, 2, 4, 8, 12].forEach(function (z) {
        svgEl('line', { x1: cx(z), x2: cx(z), y1: B1, y2: B1 + 4, 'class': 'axis' }, chart);
        label(cx(z), B1 + 16, 't-tick', String(z), 'middle');
      });
      label(X0, B1 + 36, 't-small', '\u2190 more noise');
      label((X0 + X1) / 2, B1 + 36, 't-tick t-strong', '\u03b6', 'middle', 't');
      label(X1, B1 + 36, 't-small', 'less noise \u2192', 'end');
      // curves
      var NC = 200, dA = '', dB = '';
      for (var k = 0; k <= NC; k++) {
        var z = zOf(k / NC), g = gaps(z), x = cx(z).toFixed(2);
        dA += (k ? 'L' : 'M') + x + ' ' + ya(g.mse).toFixed(2);
        dB += (k ? 'L' : 'M') + x + ' ' + yb(g.spec).toFixed(2);
      }
      hoverLine = svgEl('line', { y1: A0, y2: B1, 'class': 'cursor', 'stroke-dasharray': '3 3', visibility: 'hidden' }, chart);
      cursor = svgEl('line', { y1: A0, y2: B1, 'class': 'cursor' }, chart);
      svgEl('path', { d: dA, 'class': 'curve' }, chart);
      svgEl('path', { d: dB, 'class': 'curve' }, chart);
      ptA = svgEl('circle', { r: 5, 'class': 'pt' }, chart);
      ptB = svgEl('circle', { r: 5, 'class': 'pt' }, chart);
    })();

    /* ---- verdict sentence ---- */
    var numA, numB;
    function chip(kind, text) {
      var s = document.createElement('span');
      s.className = 'chip ' + kind;
      var i = document.createElement('i');
      i.className = kind === 'bad' ? 'fa-solid fa-triangle-exclamation' : kind === 'flat' ? 'fa-solid fa-minus' : 'fa-solid fa-check';
      i.setAttribute('aria-hidden', 'true');
      s.appendChild(i);
      s.appendChild(document.createTextNode(text));
      return s;
    }
    function gapName(sub) {
      var f = document.createDocumentFragment();
      f.appendChild(document.createTextNode('\u0394'));
      var s = document.createElement('sub');
      s.textContent = sub;
      f.appendChild(s);
      f.appendChild(document.createTextNode('\u00a0=\u00a0'));
      return f;
    }
    function buildVerdict(regime) {
      verdict.textContent = '';
      if (regime === 'inv') {
        verdict.appendChild(chip('bad', 'inverted'));
        verdict.appendChild(document.createTextNode(' Reconstruction: OOD inputs are reconstructed better than ID inputs, '));
      } else if (regime === 'zero') {
        verdict.appendChild(chip('flat', 'no separation'));
        verdict.appendChild(document.createTextNode(' Reconstruction: ID and OOD inputs are reconstructed equally well, '));
      } else {
        verdict.appendChild(chip('good', 'correct order'));
        verdict.appendChild(document.createTextNode(' Reconstruction: ID inputs are reconstructed better than OOD inputs, '));
      }
      verdict.appendChild(gapName('MSE'));
      numA = document.createElement('b');
      verdict.appendChild(numA);
      verdict.appendChild(document.createTextNode('. '));
      verdict.appendChild(chip('good', 'informative'));
      verdict.appendChild(document.createTextNode(' Posterior uncertainty: larger at OOD inputs than at ID inputs, '));
      verdict.appendChild(gapName('spec'));
      numB = document.createElement('b');
      verdict.appendChild(numB);
      verdict.appendChild(document.createTextNode('.'));
    }

    function setZ(z, fromSlider) {
      z = clamp(z, ZMIN, ZMAX);
      st.z = z;
      st.dirty = true;
      var g = gaps(z), x = cx(z);
      if (!fromSlider) slider.value = String(Math.round(vOf(z) * 1000));
      slider.setAttribute('aria-valuetext', 'zeta ' + z.toFixed(2));
      out.textContent = '\u03b6 = ' + z.toFixed(2);
      cursor.setAttribute('x1', x); cursor.setAttribute('x2', x);
      ptA.setAttribute('cx', x); ptA.setAttribute('cy', ya(g.mse));
      ptB.setAttribute('cx', x); ptB.setAttribute('cy', yb(g.spec));
      valA.textContent = signed(g.mse, 3);
      valB.textContent = signed(g.spec, 3);
      var regime = Math.abs(g.mse) < 0.0005 ? 'zero' : g.mse < 0 ? 'inv' : 'ok';
      if (regime !== st.regime) { st.regime = regime; buildVerdict(regime); }
      numA.textContent = signed(g.mse, 3);
      numB.textContent = signed(g.spec, 3);
    }

    function setPlaying(on) {
      st.playing = on;
      setPlayButton(playBtn, on, 'Play sweep', 'Pause sweep');
      if (on) { st.glide = null; st.ph = Math.acos(1 - 2 * vOf(st.z)) / (2 * Math.PI); }
    }
    function userSet(z, fromSlider) {
      if (st.playing) setPlaying(false);
      st.glide = null;
      setZ(z, fromSlider);
    }

    /* ---- scene (canvas) ----
     * Vertical axis: the branch coordinate in units of m = omega / 2, so the sheets stay put at
     * +-1 and the noise grows as zeta falls. A noisy input that lands outside the picture is
     * marked by a chevron at the edge. */
    function drawScene() {
      var w = size.w, h = size.h;
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      var narrow = w < 470;
      var Lm = narrow ? 44 : 100, Rm = narrow ? 12 : 74, Tm = 16, Bm = 16;
      var a = st.z / 2;
      var ph = h - Tm - Bm, cy = Tm + ph / 2, mpx = 0.36 * ph / 2;      // px per m
      var x0 = Lm, x1 = w - Rm, laneW = (x1 - x0) / lanes.length;
      var rDot = narrow ? 3.6 : 4.6, rRing = narrow ? 5.6 : 7, rNoisy = narrow ? 2.6 : 3.2, off = narrow ? 6 : 8;
      var yMin = 7, yMax = h - 7;
      function Y(v) { return cy - v * mpx; }

      // sheets
      ctx.lineCap = 'butt';
      ctx.strokeStyle = rgba(COL.id, 0.6);
      ctx.lineWidth = 2;
      [1, -1].forEach(function (v) {
        ctx.beginPath(); ctx.moveTo(x0 - 6, Y(v)); ctx.lineTo(x1 + 6, Y(v)); ctx.stroke();
      });
      ctx.strokeStyle = rgba(COL.ood, 0.65);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(x0 - 6, cy); ctx.lineTo(x1 + 6, cy); ctx.stroke();
      ctx.setLineDash([]);

      // direct labels
      ctx.font = '500 11.5px ' + FONT;
      ctx.fillStyle = COL.ink2;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(narrow ? 'ID' : 'ID sheet', x0 - 14, Y(1));
      ctx.fillText(narrow ? 'OOD' : 'OOD midplane', x0 - 14, cy);
      ctx.fillText(narrow ? 'ID' : 'ID sheet', x0 - 14, Y(-1));

      // noise scale: one noise standard deviation, in the same units
      if (!narrow) {
        var bx = x1 + 26, half = mpx / a / 2;
        ctx.strokeStyle = COL.ink3;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(bx - 4, cy - half); ctx.lineTo(bx + 4, cy - half);
        ctx.moveTo(bx, cy - half); ctx.lineTo(bx, cy + half);
        ctx.moveTo(bx - 4, cy + half); ctx.lineTo(bx + 4, cy + half);
        ctx.stroke();
        ctx.font = '400 10.5px ' + FONT;
        ctx.fillStyle = COL.ink3;
        ctx.textAlign = 'left';
        ctx.fillText('noise', bx + 9, cy - 7);
        ctx.fillText('std', bx + 9, cy + 7);
      }

      lanes.forEach(function (ln, i) {
        var x = x0 + (i + 0.5) * laneW;
        var u = ln.s * a + ln.eps;          // noisy branch coordinate, in noise stds
        var f = Math.tanh(a * u);           // posterior mean of the branch coordinate / m
        var sd = 1 / Math.cosh(a * u);      // posterior standard deviation / m
        var col = ln.s === 0 ? COL.ood : COL.id;
        var yc = Y(ln.s), yn = Y(ln.s + ln.eps / a), yf = Y(f), hh = sd * mpx;
        var outside = yn < yMin ? -1 : yn > yMax ? 1 : 0;
        if (outside) yn = outside < 0 ? yMin : yMax;

        // posterior std (capsule centred on the estimate)
        if (hh > 1.5) {
          var rw = narrow ? 4.5 : 6, rr = Math.min(rw, hh);
          ctx.beginPath();
          ctx.moveTo(x - rw, yf - hh + rr);
          ctx.arcTo(x - rw, yf - hh, x, yf - hh, rr);
          ctx.arcTo(x + rw, yf - hh, x + rw, yf - hh + rr, rr);
          ctx.lineTo(x + rw, yf + hh - rr);
          ctx.arcTo(x + rw, yf + hh, x, yf + hh, rr);
          ctx.arcTo(x - rw, yf + hh, x - rw, yf + hh - rr, rr);
          ctx.closePath();
          ctx.fillStyle = rgba(col, 0.13);
          ctx.fill();
          ctx.strokeStyle = rgba(col, 0.45);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        // noisy input -> estimate
        ctx.strokeStyle = rgba(COL.ink3, 0.8);
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(x + off, yn); ctx.lineTo(x, yf); ctx.stroke();
        ctx.setLineDash([]);
        // residual: clean sample -> estimate
        if (Math.abs(yf - yc) > 0.5) {
          ctx.strokeStyle = col;
          ctx.lineWidth = narrow ? 3 : 4;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x, yc); ctx.lineTo(x, yf); ctx.stroke();
          ctx.lineCap = 'butt';
        }
        // noisy input (chevron at the edge when it falls outside the picture)
        if (outside) {
          var d = outside < 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(x + off, yn + d * 3.5);
          ctx.lineTo(x + off - 4, yn - d * 3);
          ctx.lineTo(x + off + 4, yn - d * 3);
          ctx.closePath();
          ctx.fillStyle = '#a5aab2';
          ctx.fill();
        } else {
          ctx.beginPath(); ctx.arc(x + off, yn, rNoisy + 1.5, 0, 2 * Math.PI);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.beginPath(); ctx.arc(x + off, yn, rNoisy, 0, 2 * Math.PI);
          ctx.fillStyle = '#a5aab2'; ctx.fill();
        }
        // clean sample
        ctx.beginPath(); ctx.arc(x, yc, rDot + 2, 0, 2 * Math.PI);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, yc, rDot, 0, 2 * Math.PI);
        ctx.fillStyle = col; ctx.fill();
        // estimate
        ctx.beginPath(); ctx.arc(x, yf, rRing, 0, 2 * Math.PI);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke();
        ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.75; ctx.stroke();
      });
    }

    function frame(dt) {
      if (st.playing) {
        st.ph = (st.ph + dt / PERIOD) % 1;
        setZ(zOf(0.5 - 0.5 * Math.cos(2 * Math.PI * st.ph)));
      } else if (st.glide) {
        var gl = st.glide;
        gl.t += dt / 0.6;
        setZ(zOf(lerp(gl.from, gl.to, ease(gl.t))));
        if (gl.t >= 1) st.glide = null;
      }
      if (st.dirty) { st.dirty = false; drawScene(); }
    }

    var size = watchSize(canvas, function () { st.dirty = true; if (size) drawScene(); });
    redraws.push(function () { st.dirty = true; });
    setZ(st.z);
    setPlaying(st.playing);
    drawScene();
    makeLoop(root, frame);

    slider.addEventListener('input', function () { userSet(zOf(Number(slider.value) / 1000), true); });
    playBtn.addEventListener('click', function () { setPlaying(!st.playing); });
    presets.forEach(function (bt) {
      bt.addEventListener('click', function () {
        var target = bt.getAttribute('data-zeta') === 'crossover' ? zStar : Number(bt.getAttribute('data-zeta'));
        if (st.playing) setPlaying(false);
        if (reduceMotion) { st.glide = null; setZ(target); }
        else st.glide = { from: vOf(st.z), to: vOf(target), t: 0 };
      });
    });

    function zFromEvent(ev) {
      var r = chart.getBoundingClientRect();
      var vx = (ev.clientX - r.left) / r.width * VBW;
      return zOf((vx - X0) / (X1 - X0));
    }
    var dragging = false;
    function hover(ev) {
      var z = zFromEvent(ev), g = gaps(z), x = cx(z);
      hoverLine.setAttribute('x1', x); hoverLine.setAttribute('x2', x);
      hoverLine.setAttribute('visibility', dragging ? 'hidden' : 'visible');
      tipShow([
        { label: '\u03b6 =', value: z.toFixed(2) },
        { label: 'Reconstruction gap', value: signed(g.mse, 3) },
        { label: 'Spectral gap', value: signed(g.spec, 3) }
      ], ev.clientX, ev.clientY);
    }
    chart.addEventListener('pointerdown', function (ev) {
      dragging = true;
      if (chart.setPointerCapture) { try { chart.setPointerCapture(ev.pointerId); } catch (e) { /* not capturable */ } }
      userSet(zFromEvent(ev));
      hover(ev);
    });
    chart.addEventListener('pointermove', function (ev) {
      if (dragging) userSet(zFromEvent(ev));
      hover(ev);
    });
    function endDrag() { dragging = false; }
    chart.addEventListener('pointerup', endDrag);
    chart.addEventListener('pointercancel', function () { endDrag(); hoverLine.setAttribute('visibility', 'hidden'); tipHide(); });
    chart.addEventListener('pointerleave', function () {
      if (dragging) return;
      hoverLine.setAttribute('visibility', 'hidden');
      tipHide();
    });
  });

  /* ============================================================== dot plot */

  guard('dotplot', function () {
    var el = $('[data-role="dotplot"]');
    var table = $('[data-role="dotplot-data"]');
    if (!el || !table) return;
    var rows = [], ref = null;
    $$('tbody tr', table).forEach(function (tr) {
      var item = { name: $('th', tr).textContent.trim(), text: $('td', tr).textContent.trim() };
      item.v = parseFloat(item.text);
      if (tr.hasAttribute('data-ref')) ref = item;
      else { item.ours = tr.hasAttribute('data-ours'); rows.push(item); }
    });
    if (!rows.length) return;

    var LO = 0.5, HI = 1.0, G = null, marks = [], mode = null, shown = reduceMotion ? 1 : 0;

    function place(t) {
      shown = t;
      marks.forEach(function (m, i) {
        var e = ease(clamp(t * 1.5 - i * 0.22, 0, 1));
        var x = lerp(G.X0, G.X(m.r.v), e);
        m.stem.setAttribute('x2', x);
        m.dot.setAttribute('cx', x);
        m.halo.setAttribute('cx', x);
        m.val.setAttribute('opacity', clamp((e - 0.8) * 5, 0, 1));
      });
    }

    // Wide: row labels sit left of the axis. Narrow: each label sits above its own row, so text keeps its size.
    function build() {
      var w = el.getBoundingClientRect().width;
      var next = w > 0 && w < 440 ? 'narrow' : 'wide';
      if (next === mode) return;
      mode = next;
      var narrow = mode === 'narrow';
      G = narrow ? { W: 360, X0: 8, X1: 306, TOP: 30, ROW: 48, dy: 9 } : { W: 600, X0: 176, X1: 560, TOP: 30, ROW: 38, dy: 0 };
      G.X = function (v) { return G.X0 + (v - LO) / (HI - LO) * (G.X1 - G.X0); };
      var X = G.X, X0 = G.X0, X1 = G.X1, TOP = G.TOP, ROW = G.ROW, BOT = TOP + rows.length * ROW;
      while (el.firstChild) el.removeChild(el.firstChild);
      el.setAttribute('viewBox', '0 0 ' + G.W + ' ' + (BOT + (narrow ? 44 : 28)));

      [0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach(function (v) {
        svgEl('line', { x1: X(v), x2: X(v), y1: TOP - 4, y2: BOT, 'class': 'grid' }, el);
        svgEl('text', { x: X(v), y: BOT + 16, 'class': 't-tick', 'text-anchor': 'middle' }, el, v.toFixed(1));
      });
      svgEl('line', { x1: X0, x2: X1, y1: BOT, y2: BOT, 'class': 'axis' }, el);
      if (narrow) svgEl('text', { x: (X0 + X1) / 2, y: BOT + 36, 'class': 't-small', 'text-anchor': 'middle' }, el, 'average AUROC');
      else svgEl('text', { x: X0 - 16, y: BOT + 16, 'class': 't-small', 'text-anchor': 'end' }, el, 'average AUROC');
      if (ref) {
        svgEl('line', { x1: X(ref.v), x2: X(ref.v), y1: TOP - 8, y2: BOT, 'class': 'ref' }, el);
        svgEl('text', { x: X(ref.v), y: TOP - 14, 'class': 't-small', 'text-anchor': 'middle' }, el, ref.name + ' ' + ref.text);
      }

      marks = rows.map(function (r, i) {
        var y = TOP + (i + 0.5) * ROW + G.dy;
        var g = svgEl('g', { 'class': 'mark', tabindex: 0, role: 'img', 'aria-label': r.name + ': average AUROC ' + r.text }, el);
        if (narrow) svgEl('text', { x: X0, y: y - 14, 'class': r.ours ? 't-title' : 't-label' }, g, r.name);
        else svgEl('text', { x: X0 - 16, y: y + 4, 'class': r.ours ? 't-title' : 't-label', 'text-anchor': 'end' }, g, r.name);
        var stem = svgEl('line', { x1: X0, x2: X0, y1: y, y2: y, stroke: r.ours ? COL.ours : COL.muted, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
        var halo = svgEl('circle', { cx: X0, cy: y, r: r.ours ? 12 : 11, 'class': 'halo' }, g);
        var dot = svgEl('circle', { cx: X0, cy: y, r: r.ours ? 7 : 6, fill: r.ours ? COL.ours : COL.muted, stroke: '#fff', 'stroke-width': 2 }, g);
        var val = svgEl('text', { x: X(r.v) + 14, y: y + 4.5, 'class': 't-value', opacity: 0 }, g, r.text);
        svgEl('rect', { x: 0, y: TOP + i * ROW, width: G.W, height: ROW, 'class': 'hit' }, g);
        var tipRows = [{ label: r.name }, { label: 'Average AUROC, 12 pairs', value: r.text }];
        g.addEventListener('pointermove', function (ev) { tipShow(tipRows, ev.clientX, ev.clientY); });
        g.addEventListener('pointerleave', tipHide);
        g.addEventListener('focus', function () { tipAtElement(tipRows, dot); });
        g.addEventListener('blur', tipHide);
        return { r: r, stem: stem, halo: halo, dot: dot, val: val };
      });
      place(shown);
    }

    build();
    window.addEventListener('resize', build);
    if ('ResizeObserver' in window) new ResizeObserver(function () { build(); }).observe(el.parentNode);
    if (reduceMotion) return;
    onceVisible(el, function () {
      var t0 = null;
      function step(now) {
        if (t0 === null) t0 = now;
        var t = Math.min(1, (now - t0) / 1300);
        place(t);
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }, 0.5);
  });

  /* ============================================================== dumbbell */

  // Rows of two values on one scale: a filled dot (r.a) and a ring (r.b), joined by a segment.
  // The dot starts on the ring and travels to its own value when the chart scrolls into view.
  function dumbbell(el, rows, opt) {
    var G = null, marks = [], mode = null, shown = reduceMotion ? 1 : 0;
    var LO = opt.lo, HI = opt.hi;

    function place(t) {
      shown = t;
      if (!G) return;
      marks.forEach(function (m, i) {
        var e = ease(clamp(t * 1.7 - i * 0.085, 0, 1));
        var xb = G.X(m.r.b), x = lerp(xb, G.X(m.r.a), e);
        m.dot.setAttribute('cx', x);
        m.halo.setAttribute('cx', x);
        m.link.setAttribute('x1', xb);
        m.link.setAttribute('x2', x);
        m.val.setAttribute('opacity', clamp((e - 0.7) * 3.4, 0, 1));
      });
    }

    // Wide: labels left of the track, numbers right of it. Narrow: label and number above each track.
    function build() {
      var w = el.getBoundingClientRect().width;
      if (!(w > 0)) return;                               // inside a hidden panel: built when it is shown
      var next = w < 560 ? 'narrow' : 'wide';
      if (next === mode) return;
      mode = next;
      var narrow = mode === 'narrow';
      G = narrow ? { W: 360, X0: 8, X1: 352, TOP: opt.ref != null ? 26 : 8, ROW: 72 }
                 : { W: 860, X0: 268, X1: 598, TOP: opt.ref != null ? 26 : 10, ROW: 44 };
      G.X = function (v) { return G.X0 + (v - LO) / (HI - LO) * (G.X1 - G.X0); };
      var X = G.X, X0 = G.X0, X1 = G.X1, TOP = G.TOP, ROW = G.ROW, BOT = TOP + rows.length * ROW + 4;
      while (el.firstChild) el.removeChild(el.firstChild);
      el.setAttribute('viewBox', '0 0 ' + G.W + ' ' + (BOT + (narrow ? 44 : 30)));

      opt.ticks.forEach(function (v) {
        svgEl('line', { x1: X(v), x2: X(v), y1: TOP, y2: BOT, 'class': 'grid' }, el);
        svgEl('text', { x: X(v), y: BOT + 16, 'class': 't-tick', 'text-anchor': 'middle' }, el, opt.tickText ? opt.tickText(v) : v.toFixed(1));
      });
      svgEl('line', { x1: X0, x2: X1, y1: BOT, y2: BOT, 'class': 'axis' }, el);
      if (narrow) svgEl('text', { x: (X0 + X1) / 2, y: BOT + 36, 'class': 't-small', 'text-anchor': 'middle' }, el, opt.axis);
      else svgEl('text', { x: X0 - 18, y: BOT + 16, 'class': 't-small', 'text-anchor': 'end' }, el, opt.axis);
      if (opt.ref != null) {
        svgEl('line', { x1: X(opt.ref), x2: X(opt.ref), y1: TOP - 6, y2: BOT, 'class': 'ref' }, el);
        svgEl('text', { x: X(opt.ref), y: TOP - 12, 'class': 't-small', 'text-anchor': 'middle' }, el, opt.refText);
      }

      marks = rows.map(function (r, i) {
        var y0 = TOP + i * ROW, y = y0 + (narrow ? 33 : ROW / 2 + 2);
        var g = svgEl('g', { 'class': 'mark' + (opt.onSelect ? ' row-link' : ''), tabindex: 0,
                             role: opt.onSelect ? 'link' : 'img', 'aria-label': opt.aria(r) }, el);
        svgEl('rect', { x: 0, y: y0 + 2, width: G.W, height: ROW - (narrow ? 12 : 2), rx: 8, 'class': 'row-bg' }, g);
        if (narrow) {
          svgEl('text', { x: X0, y: y - 14, 'class': 't-title' }, g, r.name);
          svgEl('text', { x: X0, y: y + 19, 'class': 't-small' }, g, opt.note(r));
        } else {
          svgEl('text', { x: X0 - 18, y: r.sub ? y - 2 : y + 4, 'class': 't-title', 'text-anchor': 'end' }, g, r.name);
          if (r.sub) svgEl('text', { x: X0 - 18, y: y + 13, 'class': 't-small', 'text-anchor': 'end' }, g, r.sub);
          svgEl('text', { x: X1 + 76, y: y + 4, 'class': 't-label' }, g, opt.note(r));
        }
        var link = svgEl('line', { x1: X(r.b), x2: X(r.b), y1: y, y2: y, stroke: COL.ours, 'stroke-opacity': 0.4, 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
        svgEl('circle', { cx: X(r.b), cy: y, r: 5.5, fill: '#fff', stroke: COL.muted, 'stroke-width': 2 }, g);
        var halo = svgEl('circle', { cx: X(r.b), cy: y, r: 12, 'class': 'halo' }, g);
        var dot = svgEl('circle', { cx: X(r.b), cy: y, r: 6.5, fill: COL.ours, stroke: '#fff', 'stroke-width': 2 }, g);
        var val = narrow
          ? svgEl('text', { x: X1, y: y - 14, 'class': 't-value', 'text-anchor': 'end', opacity: 0 }, g, r.aText)
          : svgEl('text', { x: X1 + 22, y: y + 4.5, 'class': 't-value', opacity: 0 }, g, r.aText);
        var tipRows = opt.tip(r);
        g.addEventListener('pointermove', function (ev) { tipShow(tipRows, ev.clientX, ev.clientY); });
        g.addEventListener('pointerleave', tipHide);
        g.addEventListener('focus', function () { tipAtElement(tipRows, dot); });
        g.addEventListener('blur', tipHide);
        if (opt.onSelect) {
          g.addEventListener('click', function () { tipHide(); opt.onSelect(r); });
          g.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tipHide(); opt.onSelect(r); }
          });
        }
        return { r: r, link: link, halo: halo, dot: dot, val: val };
      });
      place(shown);
    }

    build();
    window.addEventListener('resize', build);
    document.addEventListener('duo:shown', build);         // a panel was opened (index.js)
    if ('ResizeObserver' in window) new ResizeObserver(function () { build(); }).observe(el.parentNode);
    if (reduceMotion) return;
    onceVisible(el, function () {
      var t0 = null;
      function step(now) {
        if (t0 === null) t0 = now;
        var t = Math.min(1, (now - t0) / 1500);
        place(t);
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }, 0.3);
  }

  // Every benchmark at a glance; rows come from the generated table next to the chart.
  guard('glance', function () {
    var el = $('[data-role="glance"]');
    var table = $('[data-role="glance-data"]');
    if (!el || !table) return;
    var rows = $$('tbody tr', table).map(function (tr) {
      var td = $$('td', tr);
      var r = {
        name: $('th', tr).textContent.trim(), sub: tr.getAttribute('data-sub') || '', panel: tr.getAttribute('data-panel'),
        aText: td[0].textContent.trim(), bName: td[1].textContent.trim(), bText: td[2].textContent.trim()
      };
      r.a = parseFloat(r.aText);
      r.b = parseFloat(r.bText);
      return r;
    });
    if (!rows.length) return;
    dumbbell(el, rows, {
      lo: 0.5, hi: 1, ticks: [0.5, 0.6, 0.7, 0.8, 0.9, 1.0], axis: 'average AUROC',
      note: function (r) { return r.bName + ' ' + r.bText; },
      aria: function (r) { return r.name + ': DUO ' + r.aText + ', strongest baseline ' + r.bName + ' ' + r.bText + '. Opens the table.'; },
      tip: function (r) {
        return [{ label: r.name + (r.sub ? ', ' + r.sub : '') },
                { color: COL.ours, label: 'DUO (ours)', value: r.aText },
                { color: COL.muted, label: r.bName, value: r.bText }];
      },
      onSelect: function (r) { if (window.DUO_UI && r.panel) window.DUO_UI.open(r.panel, true); }
    });
  });

  // Sensitivity channel at the selected tap against the denoiser output; rows come from the table below the chart.
  guard('tap vs output', function () {
    var el = $('[data-role="tapout"]');
    var table = $('table[data-table="tap-output"]');
    if (!el || !table) return;
    var rows = $$('tbody tr', table).map(function (tr) {
      var td = $$('td', tr);
      var r = { name: $('th', tr).textContent.trim(), sub: '', aText: td[0].textContent.trim(), bText: td[1].textContent.trim() };
      r.a = parseFloat(r.aText);
      r.b = parseFloat(r.bText);
      return r;
    });
    if (!rows.length) return;
    dumbbell(el, rows, {
      lo: 0, hi: 1, ticks: [0, 0.25, 0.5, 0.75, 1], axis: 'AUROC, sensitivity channel', ref: 0.5, refText: 'chance',
      tickText: function (v) { return v === 0 || v === 1 ? v.toFixed(0) : String(v); },
      note: function (r) { return 'output ' + r.bText; },
      aria: function (r) { return r.name + ': selected tap ' + r.aText + ', denoiser output ' + r.bText; },
      tip: function (r) {
        return [{ label: r.name },
                { color: COL.ours, label: 'Selected tap', value: r.aText },
                { color: COL.muted, label: 'Denoiser output', value: r.bText }];
      }
    });
  });

  /* ================================================================== cost */

  function readCostTable() {
    var table = $('#cost table.results');
    if (!table) return [];
    var names = $$('thead th', table).slice(1).map(function (th) { return th.textContent.trim(); });
    function cells(key) {
      var tr = $('tbody tr[data-key="' + key + '"]', table);
      return tr ? $$('td', tr).map(function (td) { return td.textContent.trim(); }) : [];
    }
    var nfe = cells('nfe'), lat = cells('latency'), auc = cells('auroc');
    return names.map(function (name, i) {
      return {
        name: name, ours: /DUO/.test(name),
        nfe: nfe[i], latText: lat[i], lat: parseFloat(lat[i]),
        aucText: auc[i], auc: parseFloat(auc[i])
      };
    }).filter(function (m) { return isFinite(m.lat) && isFinite(m.auc); });
  }

  guard('cost scatter', function () {
    var el = $('[data-role="scatter"]');
    var methods = readCostTable();
    if (!el || !methods.length) return;

    var LX0 = Math.log(0.07) / Math.LN10, LX1 = Math.log(400) / Math.LN10, A0 = 0.74, A1 = 0.92, mode = null;
    var ours = methods.filter(function (m) { return m.ours; })[0];
    var eig = methods.filter(function (m) { return /EigenScore/.test(m.name); })[0];

    // Two fixed layouts, so the labels keep a readable size on a phone-width column.
    function build() {
      var w = el.getBoundingClientRect().width;
      var next = w > 0 && w < 400 ? 'narrow' : 'wide';
      if (next === mode) return;
      mode = next;
      var narrow = mode === 'narrow';
      var W = narrow ? 360 : 520, H = narrow ? 318 : 336;
      var X0 = narrow ? 44 : 52, X1 = narrow ? 346 : 500, Y0 = narrow ? 262 : 280, Y1 = narrow ? 30 : 18;
      function X(s) { return X0 + (Math.log(s) / Math.LN10 - LX0) / (LX1 - LX0) * (X1 - X0); }
      function Y(a) { return Y0 - (a - A0) / (A1 - A0) * (Y0 - Y1); }
      while (el.firstChild) el.removeChild(el.firstChild);
      el.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

      [0.75, 0.80, 0.85, 0.90].forEach(function (a) {
        svgEl('line', { x1: X0, x2: X1, y1: Y(a), y2: Y(a), 'class': 'grid' }, el);
        svgEl('text', { x: X0 - 8, y: Y(a) + 4, 'class': 't-tick', 'text-anchor': 'end' }, el, a.toFixed(2));
      });
      [0.1, 1, 10, 100].forEach(function (s) {
        svgEl('line', { x1: X(s), x2: X(s), y1: Y1, y2: Y0, 'class': 'grid' }, el);
        svgEl('text', { x: X(s), y: Y0 + 17, 'class': 't-tick', 'text-anchor': 'middle' }, el, s + ' s');
      });
      svgEl('line', { x1: X0, x2: X1, y1: Y0, y2: Y0, 'class': 'axis' }, el);
      svgEl('text', { x: (X0 + X1) / 2, y: Y0 + 40, 'class': 't-small', 'text-anchor': 'middle' }, el, 'latency per image, log scale');
      svgEl('text', { x: narrow ? 6 : X0 - 44, y: Y1 - (narrow ? 12 : 6), 'class': 't-small' }, el, 'average AUROC');

      if (ours && eig) {
        // one annotation: the headline comparison
        var ax = X(eig.lat) - 7, ay = Y(eig.auc) - 9, bx = X(ours.lat) + 13, by = Y(ours.auc) + 3;
        var qx = ax - 4, qy = by + 2;
        var defs = svgEl('defs', null, el);
        var mk = svgEl('marker', { id: 'cost-arrow', viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, defs);
        svgEl('path', { d: 'M0 0 L10 5 L0 10 z', fill: COL.ink3 }, mk);
        svgEl('path', { d: 'M' + ax + ' ' + ay + ' Q ' + qx + ' ' + qy + ' ' + bx + ' ' + by, fill: 'none', stroke: COL.ink3, 'stroke-width': 1.25, 'stroke-dasharray': '4 4', 'marker-end': 'url(#cost-arrow)' }, el);
        if (narrow) svgEl('text', { x: bx + 62, y: by - 9, 'class': 't-small' }, el, '>30\u00d7 faster');
        else svgEl('text', { x: ax + 6, y: by - 9, 'class': 't-small', 'text-anchor': 'end' }, el, '>30\u00d7 faster');
      }

      // label placement: right of the point, except where a neighbour or the frame sits there
      var where = { GEPC: 'below' };
      if (narrow) where.LMD = 'left';
      methods.forEach(function (m, i) {
        var x = X(m.lat), y = Y(m.auc);
        var g = svgEl('g', {
          'class': 'mark', tabindex: 0, role: 'img', style: '--i:' + i,
          'aria-label': m.name + ': ' + m.latText + ' seconds per image, ' + m.nfe + ' NFE, average AUROC ' + m.aucText
        }, el);
        svgEl('circle', { cx: x, cy: y, r: m.ours ? 13 : 11.5, 'class': 'halo' }, g);
        svgEl('circle', { cx: x, cy: y, r: m.ours ? 7.5 : 6, fill: m.ours ? COL.ours : COL.muted, stroke: '#fff', 'stroke-width': 2 }, g);
        if (m.ours) svgEl('text', { x: x - 9, y: y - 14, 'class': 't-title' }, g, m.name);
        else if (where[m.name] === 'below') svgEl('text', { x: x, y: y + 21, 'class': 't-label', 'text-anchor': 'middle' }, g, m.name);
        else if (where[m.name] === 'left') svgEl('text', { x: x - 11, y: y + 4, 'class': 't-label', 'text-anchor': 'end' }, g, m.name);
        else svgEl('text', { x: x + 11, y: y + 4, 'class': 't-label' }, g, m.name);
        var hit = svgEl('circle', { cx: x, cy: y, r: 16, 'class': 'hit' }, g);
        var tipRows = [
          { label: m.name },
          { label: 'Latency', value: m.latText + ' s per image' },
          { label: 'NFE', value: m.nfe },
          { label: 'Average AUROC', value: m.aucText }
        ];
        g.addEventListener('pointermove', function (ev) { tipShow(tipRows, ev.clientX, ev.clientY); });
        g.addEventListener('pointerleave', tipHide);
        g.addEventListener('focus', function () { tipAtElement(tipRows, hit); });
        g.addEventListener('blur', tipHide);
      });
    }

    build();
    window.addEventListener('resize', build);
    if ('ResizeObserver' in window) new ResizeObserver(function () { build(); }).observe(el.parentNode);
    if (reduceMotion) { el.classList.add('is-in'); return; }
    el.classList.add('will-enter');
    onceVisible(el, function () { el.classList.add('is-in'); }, 0.4);
  });

  guard('cost race', function () {
    var root = $('[data-role="race"]');
    var methods = readCostTable();
    if (!root || !methods.length) return;
    var clock = $('[data-role="clock"]'), msg = $('[data-role="race-msg"]'), replay = $('[data-role="replay"]');

    var eig = methods.filter(function (m) { return /EigenScore/.test(m.name); })[0];
    var ours = methods.filter(function (m) { return m.ours; })[0];
    var T_END = eig ? eig.lat : 10;                // the race ends when EigenScore has scored one image
    var rows = methods.slice().sort(function (a, b) { return b.auc - a.auc; });
    var maxN = 1;
    rows.forEach(function (m) { maxN = Math.max(maxN, Math.floor(T_END / m.lat + 1e-9) + 1); });
    var COLS = Math.ceil(maxN / 2);

    rows.forEach(function (m) {
      var name = document.createElement('div');
      name.className = 'name' + (m.ours ? ' ours' : '');
      name.textContent = m.name;
      var small = document.createElement('small');
      small.textContent = m.latText + ' s per image';
      name.appendChild(small);
      var cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      var count = document.createElement('div');
      count.className = 'count' + (m.ours ? ' ours' : '');
      count.textContent = '0';
      var row = document.createElement('div');
      row.className = 'race-row';
      row.appendChild(name);
      row.appendChild(cv);
      row.appendChild(count);
      root.appendChild(row);
      m.cv = cv;
      m.count = count;
      m.shown = -1;
    });

    var st = { t: 0, running: false, done: false, dirty: true };

    function drawRow(m) {
      var cv = m.cv, r = cv.getBoundingClientRect();
      var w = Math.max(1, Math.round(r.width));
      var pitch = clamp(Math.floor(w / COLS), 4, 10), sq = pitch - 2, h = 2 * pitch;
      var dpr = Math.min(window.devicePixelRatio || 1, 3);
      if (cv.style.height !== h + 'px') cv.style.height = h + 'px';
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      var c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      var q = st.t / m.lat + 1e-9, n = Math.floor(q), frac = q - n;
      var col = m.ours ? COL.ours : COL.muted;
      function cell(i) { return { x: Math.floor(i / 2) * pitch, y: (i % 2) * pitch + 1 }; }
      c.fillStyle = col;
      for (var i = 0; i < n; i++) { var p = cell(i); c.fillRect(p.x, p.y, sq, sq); }
      if (!st.done || frac > 0.001) {            // the image being scored right now
        var p2 = cell(n);
        c.fillStyle = rgba(col, 0.2);
        c.fillRect(p2.x, p2.y, sq, sq);
        c.fillStyle = rgba(col, 0.55);
        c.fillRect(p2.x, p2.y, sq * frac, sq);
      }
      if (n !== m.shown) { m.shown = n; m.count.textContent = String(n); }
    }
    function draw() {
      rows.forEach(drawRow);
      clock.textContent = st.t.toFixed(2) + ' s';
    }
    function finish() {
      st.t = T_END;
      st.running = false;
      st.done = true;
      if (eig && ours) {
        msg.textContent = '\u00b7 ' + eig.name + ' finishes its first image; DUO has scored ' +
          Math.floor(T_END / ours.lat + 1e-9) + '.';
      }
      draw();
    }
    function start() {
      st.t = 0;
      st.running = true;
      st.done = false;
      msg.textContent = '';
      draw();
    }
    function frame(dt) {
      if (st.running) {
        st.t += dt;
        if (st.t >= T_END) finish(); else draw();
      } else if (st.dirty) {
        st.dirty = false;
        draw();
      }
    }
    window.addEventListener('resize', function () { st.dirty = true; });
    redraws.push(function () { st.dirty = true; });

    if (reduceMotion) finish(); else draw();
    makeLoop(root, frame, 0.25);
    if (!reduceMotion) onceVisible(root, start, 0.6);
    replay.addEventListener('click', start);
  });
})();
