(function () {
  var wall = document.querySelector('[data-sw-wall]');
  if (!wall) return;

  var projects = [];
  try { projects = JSON.parse(wall.querySelector('[data-projects]').textContent); } catch (e) { return; }
  var n = projects.length;
  if (!n) return;

  var cfg = {
    amp: +wall.dataset.parallax || 0,
    auto: +wall.dataset.auto || 0,
    edge: +wall.dataset.edge || 0,
    wheel: +wall.dataset.wheel || 1,
    blur: +wall.dataset.blur || 0,
    intro: +wall.dataset.intro || 0
  };
  wall.style.setProperty('--sw-blur', cfg.blur + 'px');
  var style = document.createElement('style');
  style.textContent = '.sw-tile.is-on .sw-media{filter:blur(var(--sw-blur)) brightness(.55)}';
  document.head.appendChild(style);

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var par = wall.querySelector('[data-par]');
  var block = wall.querySelector('[data-block]');
  var info = wall.querySelector('[data-info]');
  var infoC = wall.querySelector('[data-info-client]');
  var infoT = wall.querySelector('[data-info-title]');
  var infoD = wall.querySelector('[data-info-discipline]');

  // Preload logos so the hover state never flashes empty.
  projects.forEach(function (p) { if (p.logo) { var i = new Image(); i.src = p.logo; } });

  var state = { live: false, vw: 1440, vh: 810, mx: 0, my: 0, inside: false, hovered: null };
  var tx = 0, ty = 0, px = 0, py = 0;
  var drag = null, moved = false;

  var mod = function (a, m) { return ((a % m) + m) % m; };
  var layout = null;
  var gridCache = null;

  function measure() {
    var r = wall.getBoundingClientRect();
    state.vw = r.width || window.innerWidth || 1440;
    state.vh = Math.min(r.height || window.innerHeight, window.innerHeight || r.height) || 810;
    // Pick the grid shape that holds every photo with no empty cells, then size the cells so
    // one full repeat is always wider and taller than the screen: the same photo never shows twice.
    var shape = null;
    for (var c = 2; c <= n; c++) {
      var rr = Math.ceil(n / c);
      if (rr < 2) continue;
      var empty = c * rr - n;
      var p = Math.max(state.vw / (c - 0.72), state.vh / (rr - 0.72)) + 2;
      var score = empty * 100000 + p;
      if (!shape || score < shape.score) shape = { score: score, c: c, r: rr, p: p };
    }
    if (!shape) shape = { c: 2, r: 2, p: Math.max(state.vw, state.vh) };
    var cols = shape.c, rows = shape.r, pitch = Math.round(shape.p), cell = Math.round(pitch / (state.vw < 720 ? 1.12 : 1.375)), N = cols * rows;
    var key = cols + 'x' + rows + 'x' + n;
    if (!gridCache || gridCache.key !== key) {
      // Spread the photos so the same client never sits next to itself.
      var gcd = function (a, b) { return b ? gcd(b, a % b) : a; };
      var best = null;
      for (var step = 1; step < N; step++) {
        if (gcd(step, N) !== 1) continue;
        var map = new Array(N).fill(-1);
        for (var k = 0; k < n; k++) map[(k * step) % N] = k;
        var pen = 0;
        for (var s = 0; s < N; s++) {
          if (map[s] < 0) continue;
          var c0 = s % cols, r0 = Math.floor(s / cols);
          for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            var t = map[mod(c0 + dx, cols) + mod(r0 + dy, rows) * cols];
            if (t >= 0 && projects[t].client === projects[map[s]].client) pen++;
          }
        }
        var sc = pen * 1000 + Math.abs(step - N * 0.382);
        if (!best || sc < best.score) best = { score: sc, map: map };
      }
      gridCache = { key: key, map: best ? best.map : projects.map(function (_, i) { return i; }) };
    }
    layout = { cols: cols, rows: rows, pitch: pitch, cell: cell, map: gridCache.map, firstI: null, firstJ: null };
    block.innerHTML = '';
  }

  function makeTile(p, id, x, y, cell) {
    var a = document.createElement('a');
    a.className = 'sw-tile';
    a.href = p.href;
    a.draggable = false;
    a.dataset.id = id;
    a.dataset.k = '';
    a.setAttribute('aria-label', p.client + ', ' + p.title);
    a.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + cell + 'px;height:' + cell + 'px';
    var media = document.createElement('span');
    media.className = 'sw-media';
    var img = document.createElement('img');
    img.src = p.image; img.alt = ''; img.draggable = false; img.decoding = 'async';
    media.appendChild(img);
    var cred = document.createElement('span');
    cred.className = 'sw-cred';
    cred.setAttribute('aria-hidden', 'true');
    if (p.logo) {
      var li = document.createElement('img');
      li.src = p.logo; li.alt = ''; li.draggable = false;
      cred.appendChild(li);
    } else {
      var sp = document.createElement('span');
      sp.textContent = p.client;
      sp.style.fontSize = Math.round(cell * 0.12) + 'px';
      cred.appendChild(sp);
    }
    a.appendChild(media);
    a.appendChild(cred);
    a._p = p;
    if (state.hovered === id) a.classList.add('is-on');
    return a;
  }

  function setHover(id, p) {
    state.hovered = id;
    block.querySelectorAll('.sw-tile.is-on').forEach(function (t) { if (t.dataset.id !== id) t.classList.remove('is-on'); });
    if (id) {
      var el = block.querySelector('[data-id="' + id + '"]');
      if (el) el.classList.add('is-on');
      infoC.textContent = p.client; infoT.textContent = p.title; infoD.textContent = p.discipline;
      info.classList.add('is-on');
    } else {
      info.classList.remove('is-on');
    }
  }

  block.addEventListener('mouseover', function (e) {
    var t = e.target.closest('.sw-tile');
    if (!t || drag) return;
    if (state.hovered !== t.dataset.id) setHover(t.dataset.id, t._p);
  });
  block.addEventListener('mouseout', function (e) {
    var t = e.target.closest('.sw-tile');
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    if (state.hovered === t.dataset.id) setHover(null);
  });
  block.addEventListener('focusin', function (e) {
    var t = e.target.closest('.sw-tile');
    if (t) setHover(t.dataset.id, t._p);
  });
  block.addEventListener('focusout', function () { setHover(null); });
  // Touch: first tap shows the credit, a second tap on the same photo opens it.
  var lastPointer = 'mouse';
  wall.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || 'mouse'; }, true);
  block.addEventListener('click', function (e) {
    if (moved) { e.preventDefault(); return; }
    var t = e.target.closest('.sw-tile');
    if (!t || lastPointer === 'mouse') return;
    if (t.dataset.armed !== '1') {
      e.preventDefault();
      block.querySelectorAll('.sw-tile[data-armed]').forEach(function (x) { x.removeAttribute('data-armed'); });
      t.dataset.armed = '1';
      setHover(t.dataset.id, t._p);
    }
  });

  function render() {
    var L = layout;
    var ox = px + (state.vw - L.cols * L.pitch) / 2 + (L.pitch - L.cell) / 2, oy = py + 70;
    var firstI = Math.floor(-ox / L.pitch) - 1, firstJ = Math.floor(-oy / L.pitch) - 1;
    if (firstI !== L.firstI || firstJ !== L.firstJ) {
      L.firstI = firstI; L.firstJ = firstJ;
      var nI = Math.ceil(state.vw / L.pitch) + 3, nJ = Math.ceil(state.vh / L.pitch) + 3;
      var frag = document.createDocumentFragment();
      var keep = {};
      block.querySelectorAll('.sw-tile').forEach(function (t) { keep[t.dataset.id] = t; });
      var used = {};
      for (var b = 0; b < nJ; b++) {
        for (var a = 0; a < nI; a++) {
          var gi = firstI + a, gj = firstJ + b;
          var k = L.map[mod(gi, L.cols) + mod(gj, L.rows) * L.cols];
          if (k === undefined || k < 0) continue;
          var id = 'c' + gi + '_' + gj;
          var x = a * L.pitch, y = b * L.pitch;
          var el = keep[id];
          if (el) { el.style.left = x + 'px'; el.style.top = y + 'px'; }
          else el = makeTile(projects[k], id, x, y, L.cell);
          used[id] = true;
          frag.appendChild(el);
        }
      }
      Object.keys(keep).forEach(function (id) { if (!used[id]) keep[id].remove(); });
      block.appendChild(frag);
    }
    var baseX = ox + firstI * L.pitch, baseY = oy + firstJ * L.pitch;
    block.style.transform = 'translate3d(' + baseX.toFixed(1) + 'px,' + baseY.toFixed(1) + 'px,0)';
  }

  function setParallax() {
    par.style.transform = 'translate3d(' + (-state.mx * cfg.amp * 0.35).toFixed(1) + 'px,' + (-state.my * cfg.amp * 0.25).toFixed(1) + 'px,0)';
  }

  var last = performance.now();
  function tick(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var speed = reduce ? 0 : cfg.auto;
    if (state.live && !drag && state.hovered === null) {
      tx -= speed * dt;
      ty -= speed * 0.45 * dt;
    }
    if (state.live && !drag && state.inside && cfg.edge) {
      var zone = 0.12;
      var push = function (m) {
        var a = Math.abs(m) - (0.5 - zone);
        if (a <= 0) return 0;
        var k = Math.min(1, a / zone);
        return Math.sign(m) * k * k;
      };
      tx -= push(state.mx) * cfg.edge * dt;
      ty -= push(state.my) * cfg.edge * dt;
    }
    var k = drag ? 0.5 : 0.1;
    var nx = px + (tx - px) * k, ny = py + (ty - py) * k;
    if (Math.abs(nx - px) > 0.01 || Math.abs(ny - py) > 0.01) { px = nx; py = ny; render(); }
    requestAnimationFrame(tick);
  }

  wall.addEventListener('mousemove', function (e) {
    var r = wall.getBoundingClientRect();
    state.inside = true;
    state.mx = (e.clientX - r.left) / r.width - 0.5;
    state.my = (e.clientY - r.top) / r.height - 0.5;
    setParallax();
  });
  wall.addEventListener('mouseleave', function () { state.inside = false; state.mx = 0; state.my = 0; setParallax(); });
  wall.addEventListener('wheel', function (e) {
    e.preventDefault();
    var unit = e.deltaMode === 1 ? 16 : 1;
    tx -= e.deltaX * unit * cfg.wheel;
    ty -= e.deltaY * unit * cfg.wheel;
  }, { passive: false });
  wall.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('.sw-chrome,.sw-ticker')) return;
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    moved = false;
    wall.classList.add('is-dragging');
    setHover(null);
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 6) moved = true;
    drag.x = e.clientX; drag.y = e.clientY;
    tx += dx; ty += dy;
  });
  var up = function () {
    if (!drag) return;
    drag = null;
    wall.classList.remove('is-dragging');
    setTimeout(function () { moved = false; }, 0);
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  var remeasure = function () {
    var r = wall.getBoundingClientRect();
    var w = r.width || window.innerWidth, h = Math.min(r.height || window.innerHeight, window.innerHeight || r.height);
    if (Math.abs(w - state.vw) > 1 || Math.abs(h - state.vh) > 1) { measure(); render(); }
  };
  window.addEventListener('resize', function () { measure(); render(); });
  window.addEventListener('load', remeasure);
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(wall);

  function goLive() { state.live = true; wall.classList.add('is-live'); }

  // Intro: the logo in white over key images flickering on black, then into the wall.
  var frames = wall.querySelectorAll('[data-frame]');
  var nF = frames.length;
  var gcdI = function (x, y) { return y ? gcdI(y, x % y) : x; };
  var step = Math.max(1, Math.round(nF * 0.38));
  while (nF && gcdI(step, nF) !== 1) step++;
  // every wall photo exactly once, with a black beat after every four
  var total = cfg.intro ? nF + Math.floor((nF - 1) / 4) : 0;
  if (reduce || !frames.length || total === 0) {
    setTimeout(goLive, reduce ? 0 : 600);
  } else {
    var f = 0;
    var show = function () {
      var blank = f % 5 === 4;
      var shown = f - Math.floor((f + 1) / 5);
      var cur = blank || shown >= nF ? -1 : (shown * step) % nF;
      frames.forEach(function (im, i) { im.classList.toggle('is-on', i === cur); });
    };
    show();
    var flick = setInterval(function () {
      f++;
      if (f >= total) {
        clearInterval(flick);
        frames.forEach(function (im) { im.classList.remove('is-on'); });
        setTimeout(goLive, 450);
      } else show();
    }, 90);
  }

  measure();
  render();
  setParallax();
  requestAnimationFrame(tick);
})();
