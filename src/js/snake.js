/*
 * Snake (Gameism.): steer a growing snake around a 17 by 15 board, eat the
 * rings, and don't hit a wall or yourself. Timed like the well-known
 * search-page snake: one square every 135 ms at a steady speed (it never
 * speeds up), three squares long at the start, one square longer per ring,
 * the first ring straight ahead, and up to two quick turns queued so a fast
 * U-turn always counts. The snake glides between squares (drawn between
 * ticks), never jumping. Arrows/WASD, a swipe on the board or the arrow pad;
 * the first turn starts. Record: "best:snake" { score, date }.
 */
(function (root) {
  "use strict";
  var NX = 17, NY = 15, STEP_MS = 135;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // ---------------------------------------------------------------- rules
  function Game(rnd) {
    this.rnd = rnd || Math.random;
    var y = Math.floor(NY / 2);
    this.cells = [[4, y], [3, y], [2, y]]; // head first
    this.dir = "right";
    this.queue = []; // turns waiting for the next ticks (two quick turns both count)
    this.score = 0;
    this.status = "ready";
    this.lastTail = null;
    this.grew = false;
    this.food = [NX - 5, y]; // the first ring straight ahead
  }
  Game.prototype.place = function () {
    var free = [];
    var taken = new Set(this.cells.map(function (c) { return c[0] + "," + c[1]; }));
    for (var x = 0; x < NX; x++) for (var y = 0; y < NY; y++) if (!taken.has(x + "," + y)) free.push([x, y]);
    this.food = free.length ? free[Math.floor(this.rnd() * free.length)] : null;
  };
  Game.prototype.turn = function (d) {
    var last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    var a = DIRS[d], b = DIRS[last];
    if (!a || (a[0] === -b[0] && a[1] === -b[1]) || d === last) return false;
    if (this.queue.length < 2) this.queue.push(d);
    return true;
  };
  Game.prototype.speed = function () { return STEP_MS; }; // steady: it never speeds up
  // one step: "move", "eat", "dead"
  Game.prototype.tick = function () {
    if (this.queue.length) this.dir = this.queue.shift();
    var d = DIRS[this.dir], h = this.cells[0], nx = h[0] + d[0], ny = h[1] + d[1];
    var eat = this.food && nx === this.food[0] && ny === this.food[1];
    // moving into the square the tail is leaving is fine
    var body = eat ? this.cells : this.cells.slice(0, -1);
    if (nx < 0 || ny < 0 || nx >= NX || ny >= NY || body.some(function (c) { return c[0] === nx && c[1] === ny; })) {
      this.status = "over";
      return "dead";
    }
    this.cells.unshift([nx, ny]);
    this.grew = eat;
    this.lastTail = eat ? null : this.cells.pop();
    if (eat) { this.score++; this.place(); if (!this.food) { this.status = "over"; } return "eat"; }
    return "move";
  };

  // ---------------------------------------------------------------- screen
  var K = root.ArcadeKit;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function fit(c, w, h) {
    var dpr = root.devicePixelRatio || 1;
    c.style.width = w + "px"; c.style.height = h + "px";
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    var g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var BEST = "best:snake";
    var active = false, game = new Game(), cell = 24, g = null, colors = {}, raf = 0, last = 0, acc = 0, paused = false;
    // animations: a ring eaten (it bursts once the head is over it), the new ring popping in, the crash
    var fx = { eat: null, food: 0, dead: 0 };

    var wrap = el("div", "snk");
    var bar = el("div", "mine-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var scoreEl = stat("Score"), lenEl = stat("Length"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var actBtn = el("button", "ghost-btn is-again", "Play"); // Play / Pause / Resume / Play again
    actBtn.type = "button";
    tools.appendChild(actBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);
    var canvas = el("canvas", "snk-canvas");
    canvas.setAttribute("aria-label", "Snake board");
    canvas.setAttribute("role", "img");
    wrap.appendChild(canvas);
    var ICONS = { up: '<path d="M6 15l6-6 6 6"/>', left: '<path d="M15 6 9 12l6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', right: '<path d="M9 6l6 6-6 6"/>' };
    var pad = el("div", "tet-pad snk-pad");
    [["up", "Up"], ["left", "Left"], ["down", "Down"], ["right", "Right"]].forEach(function (b) {
      var btn = el("button", "tet-pad-btn snk-pad-" + b[0]);
      btn.type = "button";
      btn.setAttribute("data-dir", b[0]);
      btn.setAttribute("aria-label", b[1]);
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[b[0]] + "</svg>";
      pad.appendChild(btn);
    });
    wrap.appendChild(pad);
    container.appendChild(wrap);

    function readColors() { colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint") }; }
    function size() {
      var phone = root.innerWidth < 760;
      var w = Math.min(container.clientWidth || 500, 560);
      var h = root.innerHeight - (phone ? 400 : 456);
      cell = Math.max(14, Math.floor(Math.min(w / NX, Math.max(h, 220) / NY)));
      g = fit(canvas, cell * NX, cell * NY);
      draw(0);
    }
    root.addEventListener("resize", function () { if (active) size(); });
    function best() { return load(BEST, null); }
    function showStats() {
      scoreEl.textContent = game.score;
      lenEl.textContent = game.cells.length;
      var b = best();
      bestStat.textContent = b ? b.score : "\u2013";
    }
    function setAct() {
      var s = paused ? "paused" : game.status;
      actBtn.textContent = { ready: "Play", playing: "Pause", paused: "Resume", over: "Play again" }[s];
      actBtn.classList.toggle("is-again", s === "ready" || s === "over");
      canvas.classList.toggle("snk-dim", s === "paused");
    }

    function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    function easeOut(k) { return 1 - Math.pow(1 - k, 3); }
    function backOut(k) { var c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }
    // the eaten ring bursts once the head is halfway into its square
    function eatDelay() { return game.speed() * 0.5; }
    function busy(now) {
      return (fx.eat && now - fx.eat.t < eatDelay() + 300) || (fx.food && now - fx.food < 300) || (fx.dead && now - fx.dead < 1000);
    }
    function ring(x, y, r, w) {
      g.lineWidth = w;
      g.beginPath();
      g.arc((x + 0.5) * cell, (y + 0.5) * cell, Math.max(0.1, r), 0, Math.PI * 2);
      g.stroke();
    }
    function draw(t) {
      if (!g) return;
      if (!colors.ink) readColors();
      var BW = cell * NX, BH = cell * NY, now = performance.now(), ink = colors.ink, rw = Math.max(2, cell * 0.14);
      g.clearRect(0, 0, BW, BH);
      // the board: a fine grid of dots at the corners, framed
      g.fillStyle = colors.rule;
      for (var x = 1; x < NX; x++) for (var y = 1; y < NY; y++) g.fillRect(x * cell - 1, y * cell - 1, 2, 2);
      g.strokeStyle = ink;
      g.lineWidth = 2;
      g.strokeRect(1, 1, BW - 2, BH - 2);
      // the ring just eaten: whole until the head reaches it, then it bursts outward and fades
      var popAt = 0;
      if (fx.eat) {
        var since = now - fx.eat.t - eatDelay();
        popAt = fx.eat.t + eatDelay();
        if (since < 0) ring(fx.eat.x, fx.eat.y, cell * 0.3, rw);
        else if (since < 300) {
          var k = since / 300;
          g.globalAlpha = 1 - k;
          ring(fx.eat.x, fx.eat.y, cell * (0.3 + 0.38 * easeOut(k)), rw * (1 - 0.6 * k));
          g.globalAlpha = 1;
        }
      }
      // the next ring pops in as the last one goes
      if (game.food && now >= popAt) {
        var kf = fx.food ? Math.min(1, (now - Math.max(fx.food, popAt)) / 260) : 1;
        if (kf > 0) ring(game.food[0], game.food[1], cell * 0.3 * backOut(kf), rw);
      }
      // the snake: one thick rounded line through the squares, gliding between ticks
      var c = game.cells, moving = game.status === "playing", p = moving ? t : 1;
      var pts = [];
      pts.push(c.length > 1 ? lerp(c[1], c[0], p) : c[0]);
      for (var i = 1; i < c.length; i++) pts.push(c[i]);
      if (game.lastTail && moving) pts.push(lerp(game.lastTail, c[c.length - 1], p));
      var d = DIRS[game.dir], alpha = 1;
      if (fx.dead) {
        // the crash: the head bumps forward and back, then the snake blinks twice
        var kd = (now - fx.dead) / 1000;
        if (kd < 1) {
          var bump = kd < 0.22 ? Math.sin(kd / 0.22 * Math.PI) * 0.22 : 0;
          pts[0] = [pts[0][0] + d[0] * bump, pts[0][1] + d[1] * bump];
          if (kd > 0.22) alpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.cos((kd - 0.22) / 0.78 * Math.PI * 4));
        }
      }
      g.globalAlpha = alpha;
      g.strokeStyle = ink;
      g.lineWidth = cell * 0.74;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      pts.forEach(function (q, k) {
        var X = (q[0] + 0.5) * cell, Y = (q[1] + 0.5) * cell;
        if (k) g.lineTo(X, Y); else g.moveTo(X, Y);
      });
      if (pts.length === 1) g.lineTo((pts[0][0] + 0.5) * cell + 0.01, (pts[0][1] + 0.5) * cell);
      g.stroke();
      // two eyes on the head, looking the way it's going
      var hx = (pts[0][0] + 0.5) * cell, hy = (pts[0][1] + 0.5) * cell, sx = -d[1], sy = d[0];
      [-1, 1].forEach(function (side) {
        var ex = hx + d[0] * cell * 0.1 + sx * side * cell * 0.19, ey = hy + d[1] * cell * 0.1 + sy * side * cell * 0.19;
        g.fillStyle = colors.paper;
        g.beginPath(); g.arc(ex, ey, cell * 0.12, 0, Math.PI * 2); g.fill();
        g.fillStyle = ink;
        g.beginPath(); g.arc(ex + d[0] * cell * 0.045, ey + d[1] * cell * 0.045, cell * 0.055, 0, Math.PI * 2); g.fill();
      });
      g.globalAlpha = 1;
    }

    function loop(now) {
      raf = 0;
      if (!active) return;
      var dt = Math.min(100, now - (last || now));
      last = now;
      if (game.status === "playing" && !paused) {
        acc += dt;
        var ms = game.speed();
        while (acc >= ms && game.status === "playing") {
          acc -= ms;
          var eaten = game.food, r = game.tick();
          if (r === "eat") {
            fx.eat = { x: eaten[0], y: eaten[1], t: now };
            fx.food = now;
            if (K) K.tone(660 + Math.min(game.score, 60) * 6, 0.06, "triangle", 0.15, eatDelay() / 1000);
          }
          if (r === "dead") { over(); break; }
          showStats();
        }
        draw(game.status === "playing" ? Math.min(1, acc / game.speed()) : 1);
      } else {
        // paused: hold the glide where it stopped
        draw(game.status === "playing" ? Math.min(1, acc / game.speed()) : 1);
      }
      if ((game.status === "playing" && !paused) || busy(now)) raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && active) { last = 0; raf = requestAnimationFrame(loop); } }
    function start() {
      if (game.status === "over") { game = new Game(); bestLabel.textContent = "Best"; fx = { eat: null, food: 0, dead: 0 }; }
      game.status = "playing";
      paused = false;
      // the first step happens at once, so the snake moves the moment you press (and never jumps back)
      acc = game.speed();
      setAct();
      showStats();
      kick();
    }
    function over() {
      fx.dead = performance.now();
      K && K.tone(150, 0.25, "triangle", 0.2);
      var b = best(), isBest = game.score > 0 && (!b || game.score > b.score);
      if (isBest) { save(BEST, { score: game.score, date: Date.now() }); if (opts.onRecord) opts.onRecord(); }
      bestLabel.textContent = isBest ? "New best" : "Best";
      setAct();
      showStats();
      kick();
    }
    function steer(d) {
      if (game.status === "over") return;
      if (paused) { paused = false; setAct(); kick(); }
      if (game.status === "ready") {
        // the first arrow starts it (it can't turn back on itself)
        game.turn(d);
        start();
        return;
      }
      game.turn(d);
    }
    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key, d = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" }[k];
      if (d) { e.preventDefault(); steer(d); var b = pad.querySelector(".snk-pad-" + d); if (b) { b.classList.add("on"); setTimeout(function () { b.classList.remove("on"); }, 120); } }
      else if (k === " " || k === "p" || k === "P") {
        if (e.target && e.target.tagName === "BUTTON" && k === " ") return;
        e.preventDefault();
        act();
      }
    }
    function act() {
      if (game.status === "playing") {
        paused = !paused;
        setAct();
        if (!paused) kick(); else draw(Math.min(1, acc / game.speed()));
      } else start();
    }
    document.addEventListener("keydown", onKey);
    actBtn.addEventListener("click", function () { act(); actBtn.blur(); });
    pad.addEventListener("pointerdown", function (e) {
      var b = e.target.closest(".tet-pad-btn");
      if (!b) return;
      e.preventDefault();
      steer(b.getAttribute("data-dir"));
    });
    // swipe on the board
    var sx = 0, sy = 0, swiping = false;
    canvas.addEventListener("pointerdown", function (e) { sx = e.clientX; sy = e.clientY; swiping = true; if (paused) act(); });
    canvas.addEventListener("pointermove", function (e) {
      if (!swiping) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
      sx = e.clientX; sy = e.clientY;
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { canvas.addEventListener(t, function () { swiping = false; }); });
    canvas.style.touchAction = "none";

    return {
      show: function () { active = true; readColors(); size(); showStats(); setAct(); kick(); },
      hide: function () {
        active = false;
        if (game.status === "playing" && !paused) { paused = true; setAct(); }
      },
      readColors: function () { readColors(); draw(game.status === "playing" ? Math.min(1, acc / game.speed()) : 1); },
      frame: canvas,
      steer: steer,
      act: act,
      tick: function () { var r = game.tick(); if (r === "dead") over(); showStats(); draw(1); return r; },
      get game() { return game; },
      set game(v) { game = v; showStats(); setAct(); draw(1); },
      get paused() { return paused; },
      best: best,
    };
  }

  var api = { Game: Game, mount: mount, NX: NX, NY: NY, STEP_MS: STEP_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Snake = api;
})(typeof window !== "undefined" ? window : this);
