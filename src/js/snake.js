/*
 * Snake (Gameism.): steer a growing line around an 18 by 18 board, eat the
 * rings, and don't hit a wall or yourself. It speeds up as it grows. The
 * line glides between squares (drawn between ticks), never jumping.
 * Arrows/WASD, a swipe on the board or the arrow pad; the first turn starts.
 * Record: "best:snake" { score, date }.
 */
(function (root) {
  "use strict";
  var N = 18, START_MS = 150, MIN_MS = 72, STEP_MS = 3;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // ---------------------------------------------------------------- rules
  function Game(rnd) {
    this.rnd = rnd || Math.random;
    var y = Math.floor(N / 2);
    this.cells = [[6, y], [5, y], [4, y]]; // head first
    this.dir = "right";
    this.queue = []; // turns waiting for the next ticks (two quick turns both count)
    this.score = 0;
    this.status = "ready";
    this.lastTail = null;
    this.grew = false;
    this.place();
  }
  Game.prototype.place = function () {
    var free = [];
    var taken = new Set(this.cells.map(function (c) { return c[0] + "," + c[1]; }));
    for (var x = 0; x < N; x++) for (var y = 0; y < N; y++) if (!taken.has(x + "," + y)) free.push([x, y]);
    this.food = free.length ? free[Math.floor(this.rnd() * free.length)] : null;
  };
  Game.prototype.turn = function (d) {
    var last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    var a = DIRS[d], b = DIRS[last];
    if (!a || (a[0] === -b[0] && a[1] === -b[1]) || d === last) return false;
    if (this.queue.length < 2) this.queue.push(d);
    return true;
  };
  Game.prototype.speed = function () { return Math.max(MIN_MS, START_MS - this.score * STEP_MS); };
  // one step: "move", "eat", "dead"
  Game.prototype.tick = function () {
    if (this.queue.length) this.dir = this.queue.shift();
    var d = DIRS[this.dir], h = this.cells[0], nx = h[0] + d[0], ny = h[1] + d[1];
    var eat = this.food && nx === this.food[0] && ny === this.food[1];
    // moving into the square the tail is leaving is fine
    var body = eat ? this.cells : this.cells.slice(0, -1);
    if (nx < 0 || ny < 0 || nx >= N || ny >= N || body.some(function (c) { return c[0] === nx && c[1] === ny; })) {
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
    var active = false, game = new Game(), cell = 24, g = null, colors = {}, raf = 0, last = 0, acc = 0, paused = false, flash = 0;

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
      var h = root.innerHeight - (phone ? 400 : 420);
      cell = Math.max(14, Math.floor(Math.min(w / N, Math.max(h, 250) / N)));
      g = fit(canvas, cell * N, cell * N);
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
    function draw(t) {
      if (!g) return;
      if (!colors.ink) readColors();
      var W = cell * N;
      g.clearRect(0, 0, W, W);
      // the board: a fine grid of dots at the corners, framed
      g.fillStyle = colors.rule;
      for (var x = 1; x < N; x++) for (var y = 1; y < N; y++) g.fillRect(x * cell - 1, y * cell - 1, 2, 2);
      g.strokeStyle = colors.ink;
      g.lineWidth = 2;
      g.strokeRect(1, 1, W - 2, W - 2);
      // food: an ink ring
      if (game.food) {
        g.lineWidth = Math.max(2, cell * 0.14);
        g.beginPath();
        g.arc((game.food[0] + 0.5) * cell, (game.food[1] + 0.5) * cell, cell * 0.3, 0, Math.PI * 2);
        g.stroke();
      }
      // the snake: one thick line through the squares, gliding between ticks
      var c = game.cells, moving = game.status === "playing" && !paused, p = moving ? t : 1;
      var pts = [];
      pts.push(c.length > 1 ? lerp(c[1], c[0], p) : c[0]);
      for (var i = 1; i < c.length; i++) pts.push(c[i]);
      if (game.lastTail && moving) pts.push(lerp(game.lastTail, c[c.length - 1], p));
      g.strokeStyle = colors.ink;
      g.lineWidth = cell * 0.72;
      g.lineCap = "square";
      g.lineJoin = "miter";
      g.beginPath();
      pts.forEach(function (q, k) {
        var X = (q[0] + 0.5) * cell, Y = (q[1] + 0.5) * cell;
        if (k) g.lineTo(X, Y); else g.moveTo(X, Y);
      });
      if (pts.length === 1) g.lineTo((pts[0][0] + 0.5) * cell + 0.01, (pts[0][1] + 0.5) * cell);
      g.stroke();
      // an eye on the head, facing the way it's going
      var hd = pts[0], d = DIRS[game.dir];
      g.fillStyle = colors.paper;
      g.beginPath();
      g.arc((hd[0] + 0.5 + d[0] * 0.12) * cell, (hd[1] + 0.5 + d[1] * 0.12) * cell, cell * 0.1, 0, Math.PI * 2);
      g.fill();
      // a crash fades out over the board
      if (flash > 0) {
        g.globalAlpha = flash * 0.5;
        g.fillStyle = colors.ink;
        g.fillRect(0, 0, W, W);
        g.globalAlpha = 1;
      }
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
          var r = game.tick();
          if (r === "eat") K && K.tone(660 + game.score * 6, 0.05, "triangle", 0.15);
          if (r === "dead") { over(); break; }
          showStats();
        }
        draw(game.status === "playing" ? Math.min(1, acc / game.speed()) : 1);
      } else {
        if (flash > 0) flash = Math.max(0, flash - dt / 500);
        draw(1);
      }
      if (game.status === "playing" || flash > 0) raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && active) { last = 0; raf = requestAnimationFrame(loop); } }
    function start() {
      if (game.status === "over") { game = new Game(); bestLabel.textContent = "Best"; }
      game.status = "playing";
      paused = false;
      acc = 0;
      setAct();
      showStats();
      kick();
    }
    function over() {
      flash = 1;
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
        if (!paused) { acc = 0; kick(); } else draw(1);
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
      readColors: function () { readColors(); draw(1); },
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

  var api = { Game: Game, mount: mount, N: N };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Snake = api;
})(typeof window !== "undefined" ? window : this);
