/* Bricks: knock out a wall of bricks with a ball and a paddle.
 *
 * Every level is a new random shape (a heart, a diamond, a ring, an arch, a
 * wide block, a mirrored blob...) packed with bricks. Grey bricks break in
 * one hit; black ones take two (they turn grey after the first). The ball
 * leaves the paddle at an angle set by where it lands on it, and gets a
 * little faster as you go. Three balls; clear the wall for a new shape.
 *
 * Points: 10 per hit, times the level; 200 x level for clearing a wall.
 * Game is the rules and physics alone (no DOM), for Node tests.
 */
(function (root) {
  "use strict";

  var W = 360, H = 480, COLS = 12, ROWS = 10, TOP = 46, BH = 15, BW = W / COLS;
  var R = 5, PY = H - 30, PH = 9, LIVES = 3;

  function rng(seed) {
    if (seed === undefined) return Math.random;
    var s = seed >>> 0 || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- shapes: does a brick sit at column x, row y? ----------
  // u, v run from -1 to 1 across the wall (v down); aspect makes circles round.
  var SHAPES = {
    block: function (u, v) { return Math.abs(u) < 0.92 && Math.abs(v) < 0.86; },
    diamond: function (u, v) { return Math.abs(u) * 0.9 + Math.abs(v) < 1.02; },
    circle: function (u, v) { return u * u + v * v < 0.98; },
    ring: function (u, v) { var d = u * u + v * v; return d < 1 && d > 0.3; },
    heart: function (u, v) { var x = u * 1.25, y = -v * 1.25 + 0.25, a = x * x + y * y - 1; return a * a * a - x * x * y * y * y < 0; },
    pyramid: function (u, v) { return Math.abs(u) < (v + 1) / 2 + 0.06; },
    funnel: function (u, v) { return Math.abs(u) < (1 - v) / 2 + 0.06; },
    plus: function (u, v) { return (Math.abs(u) < 0.32 || Math.abs(v) < 0.3) && Math.abs(u) < 0.95 && Math.abs(v) < 0.95; },
    hourglass: function (u, v) { return Math.abs(u) <= Math.abs(v) + 0.1 && Math.abs(v) < 0.95; },
    arch: function (u, v) { return Math.abs(u) < 0.95 && v < 0.95 && !(Math.abs(u) < 0.45 && v > -0.15); },
    stripes: function (u, v, x, y) { return y % 2 === 0 && Math.abs(u) < 0.98; },
    wave: function (u, v) { var c = Math.sin(u * 3.2) * 0.45; return Math.abs(v - c) < 0.42; },
    checker: function (u, v, x, y) { return (x + y) % 2 === 0 && Math.abs(u) < 0.98 && Math.abs(v) < 0.9; },
  };
  var SHAPE_NAMES = Object.keys(SHAPES);

  // a mirrored random blob, smoothed a few times
  function blob(random) {
    var half = COLS / 2, g = [];
    for (var y = 0; y < ROWS; y++) for (var x = 0; x < half; x++) g[y * half + x] = random() < 0.58;
    for (var pass = 0; pass < 3; pass++) {
      var n = g.slice();
      for (y = 0; y < ROWS; y++) for (x = 0; x < half; x++) {
        var c = 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var xx = x + dx, yy = y + dy;
          if (xx >= half) xx = half - 1 - (xx - half); // the mirror edge
          if (yy < 0 || yy >= ROWS || xx < 0) continue;
          if (g[yy * half + xx]) c++;
        }
        n[y * half + x] = c >= 5;
      }
      g = n;
    }
    return function (u, v, x, y) { return g[y * half + (x < half ? x : COLS - 1 - x)]; };
  }

  // the wall for a level: hits left per brick (0 = none)
  function wall(level, random) {
    var shape = null, name = "", cells = null;
    for (var tries = 0; tries < 30; tries++) {
      name = random() < 0.2 ? "blob" : SHAPE_NAMES[Math.floor(random() * SHAPE_NAMES.length)];
      shape = name === "blob" ? blob(random) : SHAPES[name];
      cells = [];
      var count = 0;
      for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
        var u = (x + 0.5) / COLS * 2 - 1, v = (y + 0.5) / ROWS * 2 - 1;
        var on = shape(u, v, x, y) ? 1 : 0;
        cells.push(on);
        count += on;
      }
      if (count >= 34) break;
    }
    // some bricks take two hits: more of them as levels go on
    var tough = Math.min(0.5, 0.12 + level * 0.06);
    for (var i = 0; i < cells.length; i++) if (cells[i] && random() < tough) cells[i] = 2;
    return { cells: cells, shape: name };
  }

  function Game(random) {
    this.random = random || Math.random;
    this.level = 1;
    this.score = 0;
    this.lives = LIVES;
    this.over = false;
    this.px = W / 2;
    this.newWall();
  }
  Game.W = W; Game.H = H; Game.COLS = COLS; Game.ROWS = ROWS; Game.TOP = TOP; Game.BW = BW; Game.BH = BH; Game.R = R; Game.PY = PY; Game.PH = PH;
  Game.prototype.newWall = function () {
    var w = wall(this.level, this.random);
    this.cells = w.cells;
    this.shape = w.shape;
    this.left = this.cells.filter(Boolean).length;
    this.pw = Math.max(48, 70 - (this.level - 1) * 3);
    this.speed = Math.min(520, 300 * Math.pow(1.07, this.level - 1));
    this.boost = 1; // rises a little with each paddle hit, back to 1 on a new ball
    this.serve();
  };
  Game.prototype.serve = function () {
    this.stuck = true; // the ball sits on the paddle until launched
    this.bx = this.px; this.by = PY - R - 1; this.vx = 0; this.vy = 0;
    this.boost = 1;
  };
  Game.prototype.launch = function () {
    if (!this.stuck || this.over) return;
    this.stuck = false;
    var a = (this.random() * 2 - 1) * 0.45;
    var sp = this.speed;
    this.vx = Math.sin(a) * sp; this.vy = -Math.cos(a) * sp;
  };
  Game.prototype.movePaddle = function (x) {
    var h = this.pw / 2;
    this.px = Math.max(h, Math.min(W - h, x));
    if (this.stuck) this.bx = this.px;
  };
  // advance dt seconds; returns a list of events for sound and effects
  Game.prototype.step = function (dt) {
    var ev = [];
    if (this.over || this.stuck) return ev;
    var n = Math.ceil(dt / (1 / 480));
    var h = dt / n;
    for (var s = 0; s < n && !this.stuck && !this.over; s++) this.sub(h, ev);
    return ev;
  };
  Game.prototype.sub = function (h, ev) {
    this.bx += this.vx * h;
    this.by += this.vy * h;
    // walls
    if (this.bx < R) { this.bx = R; this.vx = Math.abs(this.vx); ev.push({ t: "wall" }); }
    if (this.bx > W - R) { this.bx = W - R; this.vx = -Math.abs(this.vx); ev.push({ t: "wall" }); }
    if (this.by < R) { this.by = R; this.vy = Math.abs(this.vy); ev.push({ t: "wall" }); }
    // paddle: where it lands sets the angle, up to 62 degrees from straight up
    var half = this.pw / 2;
    if (this.vy > 0 && this.by + R >= PY && this.by - R <= PY + PH && this.bx >= this.px - half - R && this.bx <= this.px + half + R) {
      var rel = Math.max(-1, Math.min(1, (this.bx - this.px) / (half + R)));
      var a = rel * 1.08;
      // never straight up, or the ball can bounce up and down an empty column forever
      if (Math.abs(a) < 0.16) a = (a < 0 || (a === 0 && this.random() < 0.5) ? -1 : 1) * 0.16;
      this.boost = Math.min(1.3, this.boost + 0.012);
      var sp = this.speed * this.boost;
      this.vx = Math.sin(a) * sp; this.vy = -Math.cos(a) * sp;
      this.by = PY - R;
      ev.push({ t: "paddle" });
    }
    // bricks
    var c0 = Math.max(0, Math.floor((this.bx - R) / BW)), c1 = Math.min(COLS - 1, Math.floor((this.bx + R) / BW));
    var r0 = Math.max(0, Math.floor((this.by - R - TOP) / BH)), r1 = Math.min(ROWS - 1, Math.floor((this.by + R - TOP) / BH));
    for (var row = r0; row <= r1; row++) for (var col = c0; col <= c1; col++) {
      var i = row * COLS + col;
      if (!this.cells[i]) continue;
      var x0 = col * BW, y0 = TOP + row * BH, x1 = x0 + BW, y1 = y0 + BH;
      var cx = Math.max(x0, Math.min(this.bx, x1)), cy = Math.max(y0, Math.min(this.by, y1));
      var dx = this.bx - cx, dy = this.by - cy;
      if (dx * dx + dy * dy > R * R) continue;
      // bounce off the side it came in through
      var penX = Math.min(this.bx + R - x0, x1 - (this.bx - R)), penY = Math.min(this.by + R - y0, y1 - (this.by - R));
      if (penX < penY) { this.vx = this.bx < (x0 + x1) / 2 ? -Math.abs(this.vx) : Math.abs(this.vx); }
      else { this.vy = this.by < (y0 + y1) / 2 ? -Math.abs(this.vy) : Math.abs(this.vy); }
      this.cells[i]--;
      this.score += 10 * this.level;
      ev.push({ t: "brick", i: i, broke: !this.cells[i] });
      if (!this.cells[i]) this.left--;
      if (!this.left) {
        this.score += 200 * this.level;
        this.level++;
        ev.push({ t: "clear" });
        this.newWall();
      }
      return; // one brick per step keeps bounces clean
    }
    // missed
    if (this.by - R > H) {
      this.lives--;
      ev.push({ t: "miss" });
      if (this.lives <= 0) { this.over = true; ev.push({ t: "over" }); }
      else this.serve();
    }
  };

  // ---------------------------------------------------------------- screen
  var K = root.ArcadeKit;

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var el = K.el;
    var active = false, game = new Game(), colors = {}, scale = 1, raf = 0, last = 0, paused = false, keys = {}, fades = [], combo = 0;

    var wrap = el("div", "brk");
    wrap.classList.add("game");
    var bar = K.bar();
    var scoreEl = bar.stat("Score"), levelEl = bar.stat("Level"), livesEl = bar.stat("Balls"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var actBtn = bar.button("Pause"); // Resume while paused, Play again at the end
    wrap.appendChild(bar.el);
    var field = el("div", "brk-field board-edge");
    var canvas = el("canvas", "brk-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Bricks. Move the paddle with the mouse, a finger or the arrow keys; tap, click or press Space to launch.");
    field.appendChild(canvas);
    wrap.appendChild(field);
    container.appendChild(wrap);

    function readColors() { colors = { hues: K.hues(), ink: K.css("--fg"), paper: K.css("--bg"), rule: K.css("--rule"), grey: K.css("--mine-b"), faint: K.css("--faint"), muted: K.css("--muted"), font: K.css("--font") }; }
    function best() { return load("best:bricks", null); }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? b.score.toLocaleString("en-US") : "\u2013";
    }
    function size() {
      var r = K.room(field), cw = Math.floor(Math.max(240, Math.min(r.w, r.h * W / H, 560)));
      scale = cw / W;
      K.fitCanvas(canvas, cw, Math.round(H * scale));
      draw();
    }

    function draw() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), dpr = root.devicePixelRatio || 1;
      g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      g.fillStyle = colors.paper;
      g.fillRect(0, 0, W, H);
      var gap = 1.6;
      for (var i = 0; i < game.cells.length; i++) {
        var c = game.cells[i];
        if (!c) continue;
        var x = (i % COLS) * BW, y = TOP + Math.floor(i / COLS) * BH;
        // a new wall comes in row by row, each brick opening from its middle
        var k = wallAt ? Math.max(0, Math.min(1, (performance.now() - wallAt - Math.floor(i / COLS) * 45 - (i % COLS) * 12) / 240)) : 1;
        if (k <= 0) continue;
        k = 1 - (1 - k) * (1 - k);
        var bw = (BW - gap) * k, bh = (BH - gap) * k;
        // ink and grey; in a colour scheme, a hue for each row, paler when one hit is left
        var row = colors.hues[Math.floor(i / COLS) % 7], plain = row === colors.ink;
        g.fillStyle = plain && c < 2 ? colors.grey : row;
        if (!plain && c < 2) g.globalAlpha = 0.6;
        g.fillRect(x + (BW - bw) / 2, y + (BH - bh) / 2, bw, bh);
        g.globalAlpha = 1;
      }
      if (wallAt && performance.now() - wallAt > 1000) wallAt = 0;
      // broken bricks step away
      var now = performance.now();
      fades = fades.filter(function (f) { return now - f.t < 180; });
      fades.forEach(function (f) {
        var k = (now - f.t) / 60; // grows smoothly as it fades
        g.globalAlpha = 1 - (now - f.t) / 180;
        var x = (f.i % COLS) * BW, y = TOP + Math.floor(f.i / COLS) * BH;
        g.strokeStyle = colors.ink;
        g.lineWidth = 1.4;
        var inset = 1 + k * 2.5;
        g.strokeRect(x + inset, y + inset * 0.5, BW - inset * 2, BH - inset);
        g.globalAlpha = 1;
      });
      // paddle and ball
      g.fillStyle = colors.ink;
      var half = game.pw / 2;
      var dip = hitAt ? Math.sin(Math.min(1, (performance.now() - hitAt) / 140) * Math.PI) * 2.5 : 0; // it gives a little under the ball
      roundRect(g, game.px - half, PY + dip, game.pw, PH, PH / 2);
      g.fill();
      g.beginPath();
      var grow = ballAt ? Math.min(1, (performance.now() - ballAt) / 220) : 1; // a new ball grows in
      g.arc(game.bx, game.by, R * (1 - (1 - grow) * (1 - grow)), 0, Math.PI * 2);
      g.fill();
      scoreEl.textContent = game.score.toLocaleString("en-US");
      levelEl.textContent = game.level;
      livesEl.textContent = game.lives;
    }
    function roundRect(g, x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
      g.lineTo(x + r, y + h); g.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); g.closePath();
    }

    var wallAt = 0, hitAt = 0, ballAt = 0;
    function loop(t) {
      raf = 0;
      if (!active || paused) return;
      var dt = Math.min(0.033, (t - (last || t)) / 1000);
      last = t;
      var dir = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
      if (dir) game.movePaddle(game.px + dir * 430 * dt);
      var ev = game.step(dt);
      ev.forEach(function (e) {
        if (e.t === "brick") {
          combo++;
          K.mallet(Math.min(1500, 392 * Math.pow(1.0595, combo)), 0.11, 0, 0.12);
          if (e.broke) fades.push({ i: e.i, t: performance.now() });
        } else if (e.t === "paddle") { combo = 0; hitAt = performance.now(); K.sfx.place(); }
        else if (e.t === "wall") K.mallet(180, 0.07, 0, 0.06);
        else if (e.t === "clear") { K.finish(field, true, "Wall cleared"); fades = []; wallAt = ballAt = performance.now(); }
        else if (e.t === "miss") { combo = 0; ballAt = performance.now(); if (game.over) K.sfx.lose(); else K.sfx.wrong(); }
      });
      draw();
      if (game.over) { finish(); return; }
      raf = requestAnimationFrame(loop);
    }
    function run() { if (!raf && active && !paused && !game.over) { last = 0; raf = requestAnimationFrame(loop); } }

    function finish() {
      var b = best(), isBest = game.score > 0 && (!b || game.score > b.score);
      if (isBest) save("best:bricks", { score: game.score, date: Date.now() });
      // no box over the bricks: the stat row and the button say it
      bestLabel.textContent = isBest ? "New best" : "Best";
      setAct();
      showBest();
      if (isBest) K.flourish(field);
      K.result(field);
      if (isBest && opts.onRecord) opts.onRecord();
      actBtn.focus({ preventScroll: true });
    }
    function setAct() {
      actBtn.textContent = game.over ? "Play again" : paused ? "Resume" : "Pause";
      actBtn.classList.toggle("is-again", game.over);
      wrap.classList.toggle("brk-paused", paused && !game.over);
    }
    function newGame() { game = new Game(); paused = false; fades = []; combo = 0; wallAt = ballAt = performance.now(); bestLabel.textContent = "Best"; setAct(); draw(); run(); canvas.focus({ preventScroll: true }); }
    function pause(on) {
      if (game.over) return;
      paused = on;
      if (!on) run();
      setAct();
      draw();
    }
    actBtn.addEventListener("click", function () { if (game.over) newGame(); else pause(!paused); });

    // ---------- controls ----------
    function toField(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; }
    var drag = null;
    canvas.addEventListener("pointerdown", function (e) {
      if (paused && !game.over) { e.preventDefault(); pause(false); return; } // a tap on the dimmed board resumes
      if (paused || game.over) return;
      e.preventDefault();
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, px0: game.px, moved: false, mouse: e.pointerType === "mouse" };
      if (drag.mouse) game.movePaddle(toField(e).x);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (e.pointerType === "mouse" && !paused) { game.movePaddle(toField(e).x); if (!raf) draw(); return; }
      if (!drag || drag.id !== e.pointerId) return;
      // a finger moves the paddle by as much as it moves, so it never hides under the finger
      var dx = (e.clientX - drag.x0) / scale;
      if (Math.abs(e.clientX - drag.x0) > 6) drag.moved = true;
      game.movePaddle(drag.px0 + dx * 1.15);
      if (!raf) draw();
    });
    function release(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var d = drag;
      drag = null;
      if (!d.moved || d.mouse) { if (game.stuck) { game.launch(); run(); } }
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", function () { drag = null; });
    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { keys[e.key] = true; e.preventDefault(); run(); }
      else if (e.key === " " && !(e.target && e.target.tagName === "BUTTON")) { e.preventDefault(); if (paused) pause(false); else if (game.stuck) { game.launch(); run(); } }
      else if (e.key === "p" || e.key === "P" || e.key === "Escape") { if (!game.over) pause(!paused); }
    });
    document.addEventListener("keyup", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") keys[e.key] = false; });
    root.addEventListener("resize", function () { if (active) size(); });

    var s = opts.saved;
    if (s && s.cells && s.cells.length === COLS * ROWS) {
      ["cells", "shape", "left", "level", "score", "lives", "pw", "speed"].forEach(function (k) { game[k] = s[k]; });
      game.serve();
    }

    return {
      // the wall as it stands (the ball starts again from the paddle)
      snapshot: function () {
        if (game.over || (!game.score && game.stuck)) return null;
        return { cells: Array.from(game.cells), shape: game.shape, left: game.left, level: game.level, score: game.score, lives: game.lives, pw: game.pw, speed: game.speed };
      },
      show: function () { active = true; readColors(); size(); showBest(); run(); },
      hide: function () { active = false; keys = {}; if (!game.over && !game.stuck && !paused) pause(true); },
      readColors: function () { readColors(); draw(); },
      frame: canvas,
      get game() { return game; },
      set game(g) { game = g; draw(); },
      get paused() { return paused; },
      newGame: newGame,
      fieldToScreen: function (x, y) { var r = canvas.getBoundingClientRect(); return { x: r.left + x * scale, y: r.top + y * scale }; },
      best: best,
    };
  }

  var api = { Game: Game, wall: wall, SHAPES: SHAPE_NAMES, mount: mount, rng: rng };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Bricks = api;
})(typeof window !== "undefined" ? window : this);
