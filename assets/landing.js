// Страница скачивания. Движение из приложения: плита ложится на лёд, конёк обводит кнопку, выбранное
// намерзает от точки касания, значки прорисовываются. Палец по льду чертит след. В покое ничего не шевелится,
// при «меньше движения» всё показывается сразу в конце.
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var still = function () { return !!(reduce && reduce.matches); };
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var span = function (t, a, b) { return clamp((t - a) / (b - a)); };
  var ease = {
    out: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    outQuint: function (t) { return 1 - Math.pow(1 - t, 5); },
    inQuad: function (t) { return t * t; },
    inOut: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  };
  var TAU = Math.PI * 2, ACCENT = '128,187,242';

  var page = $('.page'), main = $('#main'), hint = $('#hint');
  var items = Array.prototype.slice.call(document.querySelectorAll('.ways li'));

  /** Та же грань, залитая льдом: открывается кругом от места касания. */
  function glaze(a) {
    var f = $('.face', a).cloneNode(true);
    f.className = 'face lit';
    f.setAttribute('aria-hidden', 'true');
    f.style.visibility = 'hidden';
    a.appendChild(f);
    return { a: a, face: f, k: 0, at: null };
  }
  function ice(g, k) {
    g.k = k;
    var w = g.a.offsetWidth, h = g.a.offsetHeight, o = g.at || [0, h / 2];
    // радиус до самого дальнего угла от точки, откуда намерзает
    var far = Math.hypot(Math.max(o[0], w - o[0]), Math.max(o[1], h - o[1])) + 2;
    var clip = k >= 1 ? 'none' : 'circle(' + (k * far).toFixed(1) + 'px at ' + o[0].toFixed(1) + 'px ' + o[1].toFixed(1) + 'px)';
    g.face.style.clipPath = g.face.style.webkitClipPath = clip;
    g.face.style.visibility = k <= 0 ? 'hidden' : 'visible';
    g.a.classList.toggle('iced', k > .5);
  }

  // цвета прожекторов арены для каждой системы — из палитры разделов приложения
  var LIGHTS = { android: ['#22D3B0', '#38BDF8'], iphone: ['#22C3F3', '#5B6CF6'], windows: ['#38BDF8', '#6366F1'], mac: ['#9B87F5', '#F0699E'], web: ['#22C3F3', '#22D3B0'] };
  var lightOne = $('.light.one'), lightTwo = $('.light.two');
  function place(light, x, y) {
    light.style.transform = 'translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px) scale(' + (Math.max(innerWidth, innerHeight) * 2.2 / 160).toFixed(2) + ')';
  }
  function lights(way) {
    place(lightOne, innerWidth * .14, innerHeight * .14);
    place(lightTwo, innerWidth * .9, innerHeight * .76);
    lightOne.style.backgroundColor = LIGHTS[way][0];
    lightTwo.style.backgroundColor = LIGHTS[way][1];
  }

  // ——— кадры: крутятся, только пока что-то движется ———
  var tweens = [], traces = [], running = false;
  function tween(key, ms, delay, fn, done) {
    if (key) tweens = tweens.filter(function (j) { return j.key !== key; });
    if (still()) { fn(1); if (done) done(); return; }
    tweens.push({ key: key, ms: ms, delay: delay, fn: fn, done: done, start: null });
    wake();
  }
  function trace(key, ms, delay, draw) {
    if (key) traces = traces.filter(function (j) { return j.key !== key; });
    if (still()) return;
    traces.push({ key: key, ms: ms, delay: delay, draw: draw, start: null });
    wake();
  }
  function wake() { if (!running) { running = true; requestAnimationFrame(frame); } }
  function frame(now) {
    var over = [];
    tweens.slice().forEach(function (j) {
      if (tweens.indexOf(j) < 0) return;
      if (j.start === null) j.start = now + j.delay;
      if (now < j.start) return;
      var t = j.ms ? clamp((now - j.start) / j.ms) : 1;
      j.fn(t);
      if (t >= 1) { tweens.splice(tweens.indexOf(j), 1); if (j.done) over.push(j.done); }
    });
    over.forEach(function (f) { f(); });
    var more = draw(now);
    if (tweens.length || traces.length || more) requestAnimationFrame(frame); else running = false;
  }

  // ——— холст под кнопками: следы конька и ледяная крошка ———
  var canvas = $('#ice'), c = canvas.getContext('2d'), dpr = 1, inked = false;
  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    // страница помещается целиком — палец по льду чертит, а не тянет прокрутку
    document.body.style.touchAction = document.documentElement.scrollHeight <= innerHeight + 1 ? 'none' : '';
  }
  function dot(x, y, r, color) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill(); }
  function white(a) { return 'rgba(255,255,255,' + a + ')'; }
  function blue(a) { return 'rgba(' + ACCENT + ',' + a + ')'; }
  /** Крошка из-под лезвия: веер по ходу конька. */
  function spray(x, y, run, k, alpha, scale) {
    if (k <= 0 || k >= 1) return;
    var away = ease.outCubic(k), color = white((alpha * (1 - k)).toFixed(3));
    [[-.75, 17, 1.6], [-.35, 27, 2.2], [.05, 21, 1.4], [.45, 30, 1.8], [.85, 15, 1.2], [-.1, 36, 1], [.25, 12, 1.9]].forEach(function (s) {
      var a = run - s[0];
      dot(x + Math.cos(a) * s[1] * away * scale, y + Math.sin(a) * s[1] * away * scale, s[2], color);
    });
  }
  function tip(x, y, a) {
    dot(x, y, 8, white(.2 * a));
    dot(x, y, 3, white(a));
  }

  // ——— путь конька по точкам ———
  function path(points) {
    var len = [0];
    for (var i = 1; i < points.length; i++) len.push(len[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    return { p: points, l: len, total: len[len.length - 1] };
  }
  function at(w, s) {
    var i = 1;
    while (i < w.l.length - 1 && w.l[i] < s) i++;
    var a = w.p[i - 1], b = w.p[i], k = clamp((s - w.l[i - 1]) / ((w.l[i] - w.l[i - 1]) || 1));
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  }
  function stroke(w, from, to, width, color) {
    if (to - from < .5) return;
    var s = at(w, from), e = at(w, to);
    c.beginPath(); c.moveTo(s[0], s[1]);
    for (var i = 0; i < w.p.length; i++) if (w.l[i] > from && w.l[i] < to) c.lineTo(w.p[i][0], w.p[i][1]);
    c.lineTo(e[0], e[1]);
    c.lineWidth = width; c.strokeStyle = color; c.stroke();
  }
  /** Контур плиты вокруг [box] с отступом [pad]: по часовой, от середины левого края. */
  function outline(box, round, pad) {
    var x = box.left - pad, y = box.top - pad, w = box.width + 2 * pad, h = box.height + 2 * pad;
    var r = Math.max(2, Math.min(round + pad, h / 2, w / 2)), pts = [[x, y + h / 2]];
    function arc(cx, cy, a0) { for (var i = 0; i <= 12; i++) { var a = a0 + i / 12 * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } }
    arc(x + r, y + r, Math.PI);
    arc(x + w - r, y + r, 1.5 * Math.PI);
    arc(x + w - r, y + h - r, 0);
    arc(x + r, y + h - r, .5 * Math.PI);
    pts.push([x, y + h / 2]);
    return path(pts);
  }
  /**
   * Конёк, как в меню приложения: подходит по дуге (если дана [lead]), замыкает круг вокруг кнопки, круг
   * садится на край и гаснет, из-под лезвия крошка. После него на льду не остаётся ничего.
   */
  function skate(el, t, lead) {
    var box = el.getBoundingClientRect(), round = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    if (round > box.height / 2 || String(getComputedStyle(el).borderTopLeftRadius).indexOf('%') > 0) round = box.height / 2;
    var sink = ease.inOut(span(t, .56, .86)), ring = outline(box, round, 8 - 8 * sink);
    var entry = ring.p[0], way = lead ? path(lead(entry)) : null, ahead = way ? way.total : 0;
    var head = (ahead + ring.total) * ease.inOut(span(t, 0, .62));
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (way) {
      var tail = way.total * ease.inQuad(span(t, .3, .58));
      stroke(way, tail, Math.min(head, way.total), 2.2, blue(.9));
      stroke(way, Math.max(tail, Math.min(head, way.total) - 70), Math.min(head, way.total), 3, white(.55 * (1 - span(t, .4, .6))));
    }
    var swept = Math.max(0, head - ahead), left = 1 - span(t, .72, .94);
    if (swept > 0 && left > 0) {
      stroke(ring, 0, Math.min(swept, ring.total), 2.2, blue(.95 * left));
      if (t < .62) stroke(ring, Math.max(0, swept - 90), Math.min(swept, ring.total), 3, white(.85));
    }
    var live = clamp(1 - (t - .58) / .12);
    if (live > 0) {
      var p = swept > 0 || !way ? at(ring, Math.min(swept, ring.total)) : at(way, head);
      tip(p[0], p[1], live);
    }
    spray(box.left - 2, box.top + box.height / 2, -Math.PI / 2, span(t, .58, .9), 1, 1.15);
  }

  // ——— палец по льду чертит след конька ———
  var LIFE = 1100, strokes = [], pen = null, crumbs = [];
  document.addEventListener('pointerdown', function (e) {
    if (still() || e.button || e.target.closest('a')) return;
    pen = { id: e.pointerId, p: [[e.clientX, e.clientY, performance.now()]] };
    strokes.push(pen);
    wake();
  });
  window.addEventListener('pointermove', function (e) {
    if (!pen || e.pointerId !== pen.id) return;
    var p = pen.p, last = p[p.length - 1], dx = e.clientX - last[0], dy = e.clientY - last[1], d = Math.hypot(dx, dy);
    if (d < 4) return;
    var now = performance.now();
    if (p.length > 1) {
      var prev = p[p.length - 2], turn = Math.atan2(dy, dx) - Math.atan2(last[1] - prev[1], last[0] - prev[0]);
      turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      // резкий поворот или быстрый ход — из-под лезвия летит крошка
      if (turn > .5 || d > 34) crumbs.push([last[0], last[1], Math.atan2(last[1] - prev[1], last[0] - prev[0]), now]);
    }
    p.push([e.clientX, e.clientY, now]);
    wake();
  });
  function lift(e) {
    if (!pen || e.pointerId !== pen.id) return;
    var p = pen.p;
    if (p.length > 2) {
      var a = p[p.length - 1], b = p[p.length - 3];
      crumbs.push([a[0], a[1], Math.atan2(a[1] - b[1], a[0] - b[0]), performance.now()]);
    }
    pen = null;
  }
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);

  /** Всё, что на холсте в этом кадре. → есть ли ещё что рисовать. */
  function draw(now) {
    traces = traces.filter(function (j) {
      if (j.start === null) j.start = now + j.delay;
      return now < j.start + j.ms;
    });
    if (!traces.length && !strokes.length && !crumbs.length && !inked) return false;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineCap = 'round';
    inked = false;
    traces.forEach(function (j) { if (now >= j.start) { j.draw(clamp((now - j.start) / j.ms)); inked = true; } });
    strokes = strokes.filter(function (s) {
      var p = s.p;
      for (var i = 1; i < p.length; i++) {
        var a = p[i - 1], b = p[i], k = 1 - (now - b[2]) / LIFE;
        if (k <= 0) continue;
        var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d * 3, ny = dx / d * 3;
        [[1, .8, 1.7], [-1, .45, 1]].forEach(function (edge) {
          c.beginPath(); c.moveTo(a[0] + nx * edge[0], a[1] + ny * edge[0]); c.lineTo(b[0] + nx * edge[0], b[1] + ny * edge[0]);
          c.lineWidth = edge[2]; c.strokeStyle = 'rgba(214,236,255,' + (edge[1] * k).toFixed(3) + ')'; c.stroke();
        });
        inked = true;
      }
      if (s === pen && now - p[p.length - 1][2] < 120) tip(p[p.length - 1][0], p[p.length - 1][1], 1);
      return s === pen || now - p[p.length - 1][2] < LIFE;
    });
    crumbs = crumbs.filter(function (s) {
      var k = (now - s[3]) / 420;
      if (k < 1) { spray(s[0], s[1], s[2], Math.max(.01, k), .9, 1); inked = true; }
      return k < 1;
    });
    return inked || !!pen;
  }

  // ——— кому что ставить ———
  var ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  // планшет Android в «версии для ПК» представляется компьютером на Linux, но указатель у него — палец
  var touchLinux = /Linux/.test(ua) && navigator.maxTouchPoints > 0 && !!window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var device = /iPhone|iPod|iPad/.test(ua) || touchMac ? 'iphone'
    : (/Android/i.test(ua) || touchLinux) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh|Mac OS X/.test(ua) ? 'mac' : 'web';

  // своя система — большой кнопкой, из ряда она уходит, чтобы не повторяться
  var own = $('.ways [data-way="' + device + '"]'), link = $('a', own);
  main.href = link.getAttribute('href');
  if (link.hasAttribute('download')) main.setAttribute('download', '');
  if (link.hasAttribute('data-release')) main.setAttribute('data-release', link.getAttribute('data-release'));
  main.setAttribute('aria-label', link.getAttribute('aria-label'));
  var verb = own.getAttribute('data-do');
  $('.words b', main).textContent = verb.charAt(0).toUpperCase() + verb.slice(1);
  $('.words i', main).textContent = own.getAttribute('data-for');
  // стрелка — там, где есть что скачать; у браузера и iPhone — их собственный знак
  if (device === 'web' || device === 'iphone') {
    var sign = $('svg', link).cloneNode(true);
    sign.setAttribute('class', 'get-glyph');
    main.querySelector('.get-glyph').replaceWith(sign);
  }
  own.parentNode.removeChild(own);
  items.splice(items.indexOf(own), 1);

  var MAC_HINT = 'Если Mac не откроет: «Системные настройки», «Конфиденциальность и безопасность», «Всё равно открыть».';
  function say(way) {
    var mac = way === 'mac';
    if (mac) hint.textContent = MAC_HINT;
    hint.classList.toggle('on', mac);
  }

  var big = glaze(main), discs = items.map(function (li) { return glaze($('a', li)); });
  function drop(el) {
    var arrow = $('.down', el);
    if (arrow && arrow.animate && !still()) arrow.animate([{ transform: 'translateY(-9px)', opacity: 0 }, { transform: 'translateY(3px)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1 }], { duration: 440, easing: 'cubic-bezier(.3,.7,.2,1)' });
  }
  function touched(a, e) {
    if (!e.detail) return null;
    var box = a.getBoundingClientRect();
    return [(e.clientX - box.left) * a.offsetWidth / box.width, (e.clientY - box.top) * a.offsetHeight / box.height];
  }
  function freeze(g, key, delay, from) {
    g.at = from;
    var was = g.k;
    tween(key, 340, delay, function (t) { ice(g, was + (1 - was) * ease.inOut(t)); });
  }
  function thaw(g, key, delay) {
    var was;
    tween(key, 320, delay, function (t) {
      if (was === undefined) was = g.k;
      ice(g, was * (1 - ease.inOut(t)));
    });
  }

  // нажали свою: конёк ещё раз обходит кнопку, стрелка падает
  main.addEventListener('click', function () {
    lights(device);
    say(device);
    drop(main);
    trace('main', 760, 0, function (t) { skate(main, t); });
  });
  // нажали другую: кружок намерзает от пальца, конёк обводит его, прожекторы берут её цвет; потом всё тает
  discs.forEach(function (g, i) {
    var way = items[i].getAttribute('data-way');
    g.a.addEventListener('click', function (e) {
      discs.forEach(function (o, k) { if (o !== g && o.k > 0) thaw(o, 'disc' + k, 0); });
      lights(way);
      say(way);
      trace('disc', 700, 0, function (t) { skate(g.a, t); });
      freeze(g, 'disc' + i, 0, touched(g.a, e));
      if (!still()) {
        setTimeout(function () { thaw(g, 'disc' + i, 0); }, 1800);
        clearTimeout(back);
        back = setTimeout(function () { lights(device); }, 1900);
      }
    });
  });
  var back;

  // ——— начало: плита ложится на лёд, конёк обводит её и она намерзает, остальные выезжают из-под неё ———
  var reach = items.map(function () { return 0; }), landed = 0;
  function paint() {
    var e = landed;
    main.style.opacity = clamp(e * 1.8).toFixed(3);
    main.style.transform = e >= 1 ? '' : 'translateY(' + (-30 * (1 - e)).toFixed(1) + 'px) scale(' + (1 + .09 * (1 - e)).toFixed(3) + ')';
    var row = $('.ways'), home = main.offsetTop + main.offsetHeight / 2, middle = main.offsetLeft + main.offsetWidth / 2;
    items.forEach(function (li, i) {
      var r = reach[i];
      // кружок выходит из-под кнопки по дуге, как разделы из-под диска меню
      var dx = (middle - (row.offsetLeft + li.offsetLeft + li.offsetWidth / 2)) * (1 - r);
      var dy = (home - (row.offsetTop + li.offsetTop + li.offsetHeight / 2)) * (1 - r) + Math.sin(Math.PI * r) * 22;
      li.style.opacity = clamp(r * 2.4).toFixed(3);
      li.style.transform = r >= 1 ? '' : 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (.5 + .5 * r).toFixed(3) + ')';
      if (r > .5 && !li.classList.contains('awake')) li.classList.add('awake');
    });
  }
  function begin() {
    measure();
    lights(device);
    say(device);
    if (still()) {
      page.classList.add('up');
      landed = 1;
      reach = reach.map(function () { return 1; });
      paint();
      ice(big, 1);
      return;
    }
    paint();
    setTimeout(function () { page.classList.add('up'); }, 40);
    tween('land', 440, 90, function (t) { landed = ease.outQuint(t); paint(); });
    // плита коснулась льда — крошка из-под обоих краёв
    trace('landing', 420, 330, function (t) {
      var box = main.getBoundingClientRect(), k = Math.max(.01, t);
      spray(box.left + 10, box.bottom, Math.PI * .92, k, .9, 1.3);
      spray(box.right - 10, box.bottom, Math.PI * .08, k, .9, 1.3);
    });
    // конёк въезжает снизу справа длинной дугой, заворачивает вверх и обводит кнопку
    trace('main', 1250, 560, function (t) {
      skate(main, t, function (entry) {
        var x0 = innerWidth + 40, y0 = entry[1] + Math.min(300, innerHeight * .34), pts = [];
        var x1 = entry[0] + (innerWidth - entry[0]) * .45, y1 = y0 + 70, x2 = entry[0] - 6, y2 = entry[1] + 170;
        for (var i = 0; i <= 36; i++) {
          var u = i / 36, m = 1 - u;
          pts.push([m * m * m * x0 + 3 * m * m * u * x1 + 3 * m * u * u * x2 + u * u * u * entry[0],
            m * m * m * y0 + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * entry[1]]);
        }
        return pts;
      });
    });
    freeze(big, 'main', 560 + 700, null);
    setTimeout(function () { drop(main); }, 1480);
    // из-под кнопки: сначала средние, потом крайние
    var mid = (items.length - 1) / 2;
    items.forEach(function (li, i) {
      tween('out' + i, 560, 760 + Math.abs(i - mid) * 110 + (i > mid ? 40 : 0), function (t) { reach[i] = ease.out(t); paint(); });
    });
  }

  var later;
  function again() {
    clearTimeout(later);
    later = setTimeout(function () {
      measure();
      lights(device);
      paint();
      discs.concat(big).forEach(function (g) { ice(g, g.k); });
    }, 90);
  }
  window.addEventListener('resize', again);

  var started = false;
  function once() { if (!started) { started = true; begin(); } }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(once);
  setTimeout(once, 700);
})();
