/* Pegs: aim, shoot a ball into a field of pegs, and clear the black ones.
 *
 * The rules follow the classic peg game: every level has a few dozen pegs;
 * about a quarter of them are targets (solid black) and the rest plain
 * (rings). Each shot, one plain peg becomes a bonus peg (a ring with a dot).
 * Pegs the ball touches light up and are cleared when the ball leaves the
 * field. Clear every target with 10 balls to finish the level. A cup slides
 * along the bottom: land the ball in it for a free ball.
 *   Points: plain 10, target 100, bonus 500, times the multiplier, which
 *   goes x2, x3, x5, x10 as 10, 15, 19 and 22 targets are cleared.
 *   A free ball for 25,000, 75,000 and 125,000 points in one shot.
 *   Hit the last target and the bottom turns into five bins
 *   (10,000 / 50,000 / 100,000 / 50,000 / 10,000) split by posts the
 *   ball bounces off; every ball left is worth 10,000 more.
 *   A ball that gets stuck clears the pegs it's resting on.
 * Levels are random: arcs, rings, waves, spirals, chevrons and staggered
 * blocks, often mirrored, so every level is new.
 *
 * Level and Shot are the rules and physics alone (no DOM), for Node tests.
 */
(function (root) {
  "use strict";

  var W = 400, H = 560, PR = 8, BR = 6, GRAV = 560, SPEED = 520, BOUNCE = 0.8, WALL = 0.8;
  var LAUNCH = { x: W / 2, y: 26 };
  var TOP = 96, BOTTOM = 470, SPACING = 25;
  var CUP = { w: 66, h: 22, y: H - 22 };
  var BUCKETS = [10000, 50000, 100000, 50000, 10000];
  // in fever the bottom becomes five bins split by posts with round peg caps
  var TRAY = { top: H - 44, post: 4.5, floor: H - 12 };
  var BLUE = 0, ORANGE = 1, PURPLE = 2;
  var POINTS = [10, 100, 500];
  var BALLS = 10;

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
  function multiplier(orangeCleared) { return orangeCleared >= 22 ? 10 : orangeCleared >= 19 ? 5 : orangeCleared >= 15 ? 3 : orangeCleared >= 10 ? 2 : 1; }

  // ---------- making a level ----------
  // Each piece returns points; whole levels are a few pieces, often mirrored.
  function arcPts(cx, cy, r, a0, a1) {
    var out = [], n = Math.max(2, Math.round(Math.abs(a1 - a0) * r / SPACING));
    for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return out;
  }
  var PIECES = {
    arc: function (rd) { var r = 50 + rd() * 90, cx = 60 + rd() * 280, cy = TOP + 40 + rd() * 260, a = rd() * Math.PI * 2; return arcPts(cx, cy, r, a, a + 1.2 + rd() * 2.2); },
    ring: function (rd) { var r = 34 + rd() * 46; return arcPts(80 + rd() * 240, TOP + 70 + rd() * 230, r, 0, Math.PI * 2 * (1 - 1 / Math.max(6, Math.round(Math.PI * 2 * r / SPACING)))); },
    wave: function (rd) {
      var y0 = TOP + 30 + rd() * 320, amp = 14 + rd() * 34, k = 0.012 + rd() * 0.02, ph = rd() * 6, out = [];
      for (var x = 30; x <= W - 30; x += SPACING * 0.95) out.push([x, y0 + Math.sin(x * k + ph) * amp]);
      return out;
    },
    spiral: function (rd) {
      var cx = 100 + rd() * 200, cy = TOP + 110 + rd() * 170, out = [], a = rd() * 6, r = 14, dir = rd() < 0.5 ? 1 : -1;
      while (r < 110) { out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); a += dir * SPACING / r; r += 2.6; }
      return out;
    },
    chevron: function (rd) {
      var cx = W / 2, y0 = TOP + 20 + rd() * 300, span = 110 + rd() * 70, drop = (rd() < 0.5 ? 1 : -1) * (30 + rd() * 60), out = [];
      for (var t = -1; t <= 1.001; t += SPACING / span) out.push([cx + t * span, y0 + Math.abs(t) * drop]);
      return out;
    },
    block: function (rd) {
      var x0 = 40 + rd() * 160, y0 = TOP + 20 + rd() * 260, cols = 3 + Math.floor(rd() * 5), rows = 2 + Math.floor(rd() * 3), out = [];
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) out.push([x0 + c * SPACING * 1.25 + (r % 2 ? SPACING * 0.62 : 0), y0 + r * SPACING * 1.05]);
      return out;
    },
    smile: function (rd) { var cy = TOP + 60 + rd() * 260, up = rd() < 0.5; return arcPts(W / 2, up ? cy - 150 : cy + 150, 170, up ? Math.PI * 0.28 : -Math.PI * 0.72, up ? Math.PI * 0.72 : -Math.PI * 0.28); },
  };
  var PIECE_NAMES = Object.keys(PIECES);

  function Level(random) {
    random = random || Math.random;
    var mirror = random() < 0.65, pegs = [], pieces = [];
    function fits(x, y) {
      if (x < 18 || x > W - 18 || y < TOP || y > BOTTOM) return false;
      for (var i = 0; i < pegs.length; i++) { var dx = pegs[i].x - x, dy = pegs[i].y - y; if (dx * dx + dy * dy < (SPACING - 4) * (SPACING - 4)) return false; }
      return true;
    }
    function add(x, y) { if (fits(x, y)) pegs.push({ x: x, y: y, kind: BLUE, hit: false, gone: false }); }
    var guard = 0;
    while (pegs.length < 64 && guard++ < 14) {
      var name = PIECE_NAMES[Math.floor(random() * PIECE_NAMES.length)];
      pieces.push(name);
      PIECES[name](random).forEach(function (p) {
        if (mirror) { if (p[0] <= W / 2 + 2) { add(p[0], p[1]); add(W - p[0], p[1]); } }
        else add(p[0], p[1]);
      });
    }
    // targets: a quarter of the pegs, up to 25
    var n = Math.min(25, Math.round(pegs.length * 0.28)), order = pegs.map(function (_, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
    for (i = 0; i < n; i++) pegs[order[i]].kind = ORANGE;
    this.pegs = pegs;
    this.pieces = pieces;
    this.orange = n;
  }

  // ---------- the game ----------
  function Game(random) {
    this.random = random || Math.random;
    this.score = 0;
    this.levelNo = 1;
    this.newLevel();
  }
  Game.W = W; Game.H = H; Game.PR = PR; Game.BR = BR; Game.LAUNCH = LAUNCH; Game.CUP = CUP; Game.BUCKETS = BUCKETS; Game.BOTTOM = BOTTOM; Game.TRAY = TRAY;
  Game.prototype.newLevel = function () {
    this.level = new Level(this.random);
    this.balls = BALLS;
    this.cleared = 0; // targets cleared
    this.ball = null;
    this.fever = false;
    this.done = false; // level finished
    this.over = false;
    this.t = 0;
    this.pickPurple();
  };
  Game.prototype.orangeLeft = function () { return this.level.pegs.filter(function (p) { return p.kind === ORANGE && !p.gone; }).length; };
  Game.prototype.mult = function () { return multiplier(this.cleared + this.litOrange()); };
  Game.prototype.left = function () { return this.level.pegs.filter(function (p) { return !p.gone; }).length; };
  Game.prototype.lit = function () { return this.level.pegs.filter(function (p) { return p.hit && !p.gone; }).length; };
  Game.prototype.litOrange = function () { return this.level.pegs.filter(function (p) { return p.kind === ORANGE && p.hit && !p.gone; }).length; };
  Game.prototype.pickPurple = function () {
    this.level.pegs.forEach(function (p) { if (p.kind === PURPLE && !p.gone) p.kind = BLUE; });
    var blues = this.level.pegs.filter(function (p) { return p.kind === BLUE && !p.gone; });
    if (blues.length) blues[Math.floor(this.random() * blues.length)].kind = PURPLE;
  };
  Game.prototype.cupX = function () { return W / 2 + Math.sin(this.t * 0.9) * (W / 2 - CUP.w / 2 - 6); };
  // angle: 0 = straight down, positive = to the right (radians)
  Game.prototype.shoot = function (angle) {
    if (this.ball || this.done || this.over || this.balls <= 0) return false;
    this.balls--;
    this.ball = { x: LAUNCH.x + Math.sin(angle) * 22, y: LAUNCH.y + Math.cos(angle) * 22, vx: Math.sin(angle) * SPEED, vy: Math.cos(angle) * SPEED, hits: 0, shot: 0, still: 0, sx: 0, sy: 0, age: 0 };
    return true;
  };
  Game.prototype.hitPeg = function (p, ev) {
    if (p.hit) return;
    p.hit = true;
    var pts = POINTS[p.kind] * this.mult();
    this.score += pts;
    this.ball.shot += pts;
    this.ball.hits++;
    ev.push({ t: "peg", kind: p.kind, n: this.ball.hits, pts: pts, x: p.x, y: p.y });
    if (p.kind === ORANGE && !this.fever && this.orangeLeft() === this.litOrange()) { this.fever = true; ev.push({ t: "fever" }); }
  };
  // Advance dt seconds. Returns events: peg, wall, cup, bucket, end (ball gone).
  Game.prototype.step = function (dt) {
    var ev = [];
    this.t += dt;
    if (!this.ball) return ev;
    var n = Math.ceil(dt / (1 / 480)), h = dt / n;
    for (var s = 0; s < n && this.ball; s++) this.sub(h, ev);
    return ev;
  };
  Game.prototype.sub = function (h, ev) {
    var b = this.ball, pegs = this.level.pegs;
    b.age += h;
    b.vy += GRAV * h;
    b.x += b.vx * h;
    b.y += b.vy * h;
    if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx) * WALL; ev.push({ t: "wall" }); }
    if (b.x > W - BR) { b.x = W - BR; b.vx = -Math.abs(b.vx) * WALL; ev.push({ t: "wall" }); }
    if (b.y < BR) { b.y = BR; b.vy = Math.abs(b.vy) * WALL; }
    for (var i = 0; i < pegs.length; i++) {
      var p = pegs[i];
      if (p.gone) continue;
      var dx = b.x - p.x, dy = b.y - p.y, d2 = dx * dx + dy * dy, rr = PR + BR;
      if (d2 >= rr * rr) continue;
      var d = Math.sqrt(d2) || 0.0001, nx = dx / d, ny = dy / d;
      b.x = p.x + nx * rr; b.y = p.y + ny * rr; // push out
      var vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + BOUNCE) * vn * nx;
        b.vy -= (1 + BOUNCE) * vn * ny;
        // a touch of spin off the peg's side, so balls don't balance
        b.vx += (this.random() - 0.5) * 6;
      }
      this.hitPeg(p, ev);
    }
    // stuck: barely moved for over a second; clear what it's resting on
    b.still += h;
    if (b.still > 0.3) {
      var moved = Math.hypot(b.x - b.sx, b.y - b.sy);
      if (moved > 12) { b.still = 0; b.sx = b.x; b.sy = b.y; }
      else if (b.still > 0.9) {
        for (i = 0; i < pegs.length; i++) {
          var q = pegs[i];
          if (!q.gone && Math.hypot(b.x - q.x, b.y - q.y) < PR + BR + 6) { this.hitPeg(q, ev); q.gone = true; if (q.kind === ORANGE) this.cleared++; ev.push({ t: "unstick", x: q.x, y: q.y }); }
        }
        // nothing to clear (balanced on a post cap): nudge it off
        if (this.fever && b.y > TRAY.top - PR - BR) b.vx += (this.random() < 0.5 ? -1 : 1) * 40;
        b.still = 0; b.sx = b.x; b.sy = b.y;
      }
    }
    // fever: the bins. Posts with round caps the ball bounces off, then the bin it falls into
    if (this.fever) {
      if (b.y > TRAY.top - TRAY.post - BR) this.posts(b, ev);
      if (b.y > TRAY.floor) {
        var k = Math.max(0, Math.min(4, Math.floor(b.x / (W / 5))));
        this.score += BUCKETS[k];
        ev.push({ t: "bucket", k: k, pts: BUCKETS[k], x: b.x });
        this.endShot(ev, false);
      }
      return;
    }
    // the bottom: the free-ball cup
    if (b.y > CUP.y - BR) {
      var cx = this.cupX();
      // touching the cup anywhere, its two outside walls included, catches the ball
      if (Math.abs(b.x - cx) <= CUP.w / 2 + BR && b.y < CUP.y + 8) {
        ev.push({ t: "cup", x: b.x - cx });
        this.endShot(ev, true);
        return;
      }
      if (b.y > H + BR) this.endShot(ev, false);
    }
  };
  Game.prototype.posts = function (b, ev) {
    var rr = TRAY.post + BR;
    for (var k = 0; k <= 5; k++) {
      var px = k * W / 5, dx = b.x - px;
      if (Math.abs(dx) >= rr) continue;
      if (b.y < TRAY.top) {
        // the round cap, like a peg
        var dy = b.y - TRAY.top, d = Math.hypot(dx, dy) || 0.0001;
        if (d >= rr) continue;
        var nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
        b.x = px + nx * rr; b.y = TRAY.top + ny * rr;
        if (vn < 0) { b.vx -= (1 + BOUNCE) * vn * nx; b.vy -= (1 + BOUNCE) * vn * ny; b.vx += (this.random() - 0.5) * 6; ev.push({ t: "post" }); }
      } else {
        // the post's sides (the two outer ones are half posts against the walls)
        var side = k === 0 ? 1 : k === 5 ? -1 : dx < 0 ? -1 : 1;
        b.x = px + side * rr;
        if (b.vx * side < 0) { b.vx = -b.vx * WALL; ev.push({ t: "post" }); }
      }
    }
  };
  Game.prototype.endShot = function (ev, caught) {
    var shot = this.ball.shot, free = 0;
    if (caught) free++;
    [25000, 75000, 125000].forEach(function (t) { if (shot >= t) free++; });
    this.balls += free;
    this.ball = null;
    var self = this, lit = [];
    this.level.pegs.forEach(function (p) { if (p.hit && !p.gone) { p.gone = true; lit.push(p); if (p.kind === ORANGE) self.cleared++; } });
    if (this.fever) {
      this.done = true;
      var left = this.balls;
      this.score += left * 10000;
      ev.push({ t: "end", lit: lit, free: free, shot: shot, done: true, bonus: left * 10000, all: this.level.pegs.every(function (p) { return p.gone; }) });
      return;
    }
    if (this.balls <= 0) this.over = true;
    else this.pickPurple();
    ev.push({ t: "end", lit: lit, free: free, shot: shot, over: this.over });
  };
  Game.prototype.next = function () { if (!this.done) return; this.levelNo++; this.newLevel(); };

  // the path a shot would take until it first touches a peg (for the aiming guide)
  Game.prototype.guide = function (angle, maxT) {
    var x = LAUNCH.x + Math.sin(angle) * 22, y = LAUNCH.y + Math.cos(angle) * 22, vx = Math.sin(angle) * SPEED, vy = Math.cos(angle) * SPEED;
    var pts = [], h = 1 / 120, pegs = this.level.pegs;
    for (var t = 0; t < (maxT || 0.9); t += h) {
      vy += GRAV * h; x += vx * h; y += vy * h;
      if (x < BR) { x = BR; vx = Math.abs(vx) * WALL; }
      if (x > W - BR) { x = W - BR; vx = -Math.abs(vx) * WALL; }
      pts.push([x, y]);
      for (var i = 0; i < pegs.length; i++) { var p = pegs[i]; if (!p.gone && Math.hypot(x - p.x, y - p.y) < PR + BR) return pts; }
      if (y > H) break;
    }
    return pts;
  };

  // ---------------------------------------------------------------- screen
  var K = root.ArcadeKit;

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var el = K.el;
    var active = false, game = new Game(), colors = {}, scale = 1, raf = 0, last = 0, angle = 0, pops = [], popping = false, floaters = [], banner = null, keys = {};
    // bottom animations: the tray rising at fever, the cup's bounce on a catch, a bin lighting up
    var fx = { fever: 0, cup: null, bin: null };

    var wrap = el("div", "pegs");
    wrap.classList.add("game");
    var bar = K.bar();
    var scoreEl = bar.stat("Score"), orangeEl = bar.stat("Solid left"), ballsEl = bar.stat("Balls"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var mainBtn = bar.button("New game"); // Next level when one's cleared, Play again when the balls run out
    wrap.appendChild(bar.el);
    var field = el("div", "pegs-field board-edge");
    var canvas = el("canvas", "pegs-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Pegs. Aim with the mouse, a finger or the left and right arrow keys; click, tap Shoot or press Space to shoot.");
    field.appendChild(canvas);
    wrap.appendChild(field);
    var shootBtn = K.button("Shoot");
    shootBtn.classList.add("pegs-shoot");
    wrap.appendChild(K.tools([shootBtn]));
    container.appendChild(wrap);

    function readColors() { colors = { hues: K.hues(), ink: K.css("--fg"), paper: K.css("--bg"), rule: K.css("--rule"), grey: K.css("--mine-b"), wash: K.css("--wash"), faint: K.css("--faint"), muted: K.css("--muted"), font: K.css("--font") }; }
    function best() { return load("best:pegs", null); }
    function keepBest() {
      var b = best();
      if (game.score > 0 && (!b || game.score > b.score)) { save("best:pegs", { score: game.score, date: Date.now() }); return true; }
      return false;
    }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? b.score.toLocaleString("en-US") : "\u2013";
      bestStat.parentNode.title = b && opts.fmtDate && b.date ? "Best, " + opts.fmtDate(b.date) : "Best";
    }
    function size() {
      var r = K.room(field), cw = Math.floor(Math.max(250, Math.min(r.w, r.h * W / H, 620)));
      scale = cw / W;
      K.fitCanvas(canvas, cw, Math.round(H * scale));
      draw();
    }

    var levelAt = 0, mult = { n: 1, t: 0 };
    function drawPeg(g, p, lit) {
      // a new level's pegs open from the top down
      var k = levelAt ? (performance.now() - levelAt - p.y * 0.9) / 260 : 1;
      if (k <= 0) return;
      g.beginPath();
      g.arc(p.x, p.y, PR * ease(k), 0, Math.PI * 2);
      if (k < 1 && p.kind !== ORANGE) { g.fillStyle = colors.paper; g.fill(); g.lineWidth = 2; g.strokeStyle = colors.ink; g.stroke(); return; }
      if (p.kind === ORANGE) { g.fillStyle = colors.hues[0]; g.fill(); }
      else { g.fillStyle = lit ? colors.grey : colors.paper; g.fill(); g.lineWidth = 2; g.strokeStyle = colors.hues[p.kind === PURPLE ? 4 : 1]; g.stroke(); }
      if (p.kind === PURPLE) { g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2); g.fillStyle = colors.hues[4]; g.fill(); }
      if (lit) { g.beginPath(); g.arc(p.x, p.y, PR + 3.5, 0, Math.PI * 2); g.lineWidth = 1.5; g.strokeStyle = colors.ink; g.stroke(); }
    }
    function ease(k) { return k >= 1 ? 1 : 1 - Math.pow(1 - k, 3); }
    // how far the fever tray has risen (0 hidden, 1 in place)
    function risen(now) { return !game.fever ? 0 : fx.fever ? ease((now - fx.fever) / 560) : 1; }
    function busy(now) {
      if (levelAt && now - levelAt > 820) levelAt = 0;
      return levelAt || now - mult.t < 260 || (fx.fever && now - fx.fever < 600) || (fx.cup && now - fx.cup.t < 520) || (fx.bin && now - fx.bin.t < 900);
    }
    // the free-ball cup: a rimmed bucket riding the floor, a ball on its front
    function drawCup(g, now, sink) {
      var cx = game.cupX(), dip = 0, hw = CUP.w / 2, ink = colors.ink;
      if (fx.cup) {
        var k = (now - fx.cup.t) / 520;
        if (k < 1) {
          dip = 3.4 * Math.sin(k * Math.PI * 2) * (1 - k) * (1 - k);
          // the caught ball drops in behind the front
          var d = Math.min(1, k * 2.4);
          g.beginPath(); g.arc(cx + fx.cup.x * (1 - d), CUP.y - BR + d * 16, BR, 0, Math.PI * 2); g.fillStyle = ink; g.fill();
        }
      }
      var y0 = CUP.y + dip + sink, top = y0 + 3.4;
      g.beginPath();
      g.moveTo(cx - hw + 2, top); g.lineTo(cx + hw - 2, top);
      g.lineTo(cx + hw - 7, H + 2 + sink); g.lineTo(cx - hw + 7, H + 2 + sink);
      g.closePath(); g.fillStyle = ink; g.fill();
      // the rim, wider than the body with a sliver of paper between
      g.beginPath(); g.moveTo(cx - hw - 1, y0); g.lineTo(cx + hw + 1, y0);
      g.lineCap = "round"; g.lineWidth = 4.2; g.strokeStyle = ink; g.stroke(); g.lineCap = "butt";
      var ey = (top + H) / 2 + 0.5 + sink;
      g.beginPath(); g.arc(cx, ey, 4.4, 0, Math.PI * 2); g.fillStyle = colors.paper; g.fill();
      // slats either side of the ball
      g.lineWidth = 1.6; g.strokeStyle = colors.paper;
      [-1, 1].forEach(function (sd) { g.beginPath(); g.moveTo(cx + sd * 10, ey); g.lineTo(cx + sd * (hw - 11), ey); g.stroke(); });
    }
    // fever: five bins split by posts with round peg caps; the middle bin is solid
    function drawTray(g, now, rise) {
      var off = (1 - rise) * 58, ink = colors.ink, paper = colors.paper, P = TRAY.post, sw = W / 5;
      g.save(); g.translate(0, off);
      var floor = H - 4;
      for (var k = 0; k < 5; k++) {
        var x0 = k * sw + P, x1 = (k + 1) * sw - P, mid = (x0 + x1) / 2, hit = 0;
        // the bin the ball lands in fills with ink from the floor up and stays filled
        if (fx.bin && fx.bin.k === k) hit = Math.max(0.0001, Math.min(1, (now - fx.bin.t) / 900));
        var fill = k === 2 ? 1 : hit ? ease(Math.min(1, hit * 3.2)) : 0;
        // a solid block set in the frame with a sliver of paper round it (like the cup's rim), so two filled bins never merge
        if (fill > 0) { var gap = 1.7, fy = floor - gap - (floor - gap - TRAY.top) * fill; g.fillStyle = ink; g.fillRect(x0 + gap, fy, x1 - x0 - 2 * gap, floor - gap - fy); }
        // the ball rests where it landed
        if (hit) {
          var rx = Math.max(x0 + BR + 1, Math.min(x1 - BR - 1, fx.bin.x)), drop = Math.min(1, hit * 4);
          g.beginPath(); g.arc(rx, TRAY.top + (floor - BR - 1.5 - TRAY.top) * drop * drop, BR, 0, Math.PI * 2);
          g.fillStyle = fill > 0.3 ? paper : ink; g.fill();
        }
        var size = k === 2 ? 15 : k === 1 || k === 3 ? 13.5 : 12.5;
        var pulse = hit && hit < 1 ? 1 + 0.32 * Math.sin(Math.min(1, hit * 2.2) * Math.PI) : 1;
        g.save(); g.translate(mid, TRAY.top + 15); g.scale(pulse, pulse);
        g.font = "700 " + size + "px " + colors.font; g.textAlign = "center"; g.textBaseline = "middle";
        // the text sits half on ink, half on paper while a bin fills, so pick by the fill level at its middle
        g.fillStyle = fill > 0.55 ? paper : ink;
        g.fillText((BUCKETS[k] / 1000) + "K", 0, 0);
        g.restore();
      }
      // floor and posts
      g.fillStyle = ink;
      g.fillRect(0, floor, W, H - floor + 1);
      for (k = 0; k <= 5; k++) {
        var px = k * sw;
        g.fillRect(px - P, TRAY.top, P * 2, H - TRAY.top);
        g.beginPath(); g.arc(px, TRAY.top, P, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    function drawBottom(g, now) {
      var rise = risen(now);
      if (rise < 1) drawCup(g, now, rise * 34);
      if (rise > 0) drawTray(g, now, rise);
    }
    function draw() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), dpr = root.devicePixelRatio || 1;
      g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      g.fillStyle = colors.paper;
      g.fillRect(0, 0, W, H);
      // aiming guide: dots along the path to the first peg
      if (!game.ball && !game.done && !game.over && !popping) {
        var pts = game.guide(angle);
        g.fillStyle = colors.muted;
        for (var i = 0; i < pts.length; i += 4) { g.beginPath(); g.arc(pts[i][0], pts[i][1], 1.7, 0, Math.PI * 2); g.fill(); }
      }
      game.level.pegs.forEach(function (p) { if (!p.gone) drawPeg(g, p, p.hit); });
      // the points multiplier, once there is one
      var m = game.mult();
      if (m !== mult.n) mult = { n: m, t: performance.now() };
      if (m > 1) {
        var grow = 1 + 0.35 * (1 - ease((performance.now() - mult.t) / 240));
        g.save();
        g.translate(14, 26); g.scale(grow, grow);
        g.fillStyle = colors.ink; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.font = "700 20px " + colors.font;
        g.fillText("\u00d7" + m, 0, 0);
        g.restore();
      }
      // pegs popping after a shot: a ring that steps outward
      var now = performance.now();
      pops = pops.filter(function (q) { return now - q.t < 200; });
      pops.forEach(function (q) {
        if (now < q.t) { drawPeg(g, q.p, true); return; }
        var k = (now - q.t) / 50;
        g.globalAlpha = Math.max(0, 1 - (now - q.t) / 200);
        g.beginPath(); g.arc(q.p.x, q.p.y, PR + 2 + k * 3, 0, Math.PI * 2); g.lineWidth = 1.4; g.strokeStyle = colors.ink; g.stroke();
        g.globalAlpha = 1;
      });
      // launcher: the mark's triangle, pointing where you aim
      g.save();
      g.translate(LAUNCH.x, LAUNCH.y);
      g.rotate(-angle);
      g.beginPath(); g.moveTo(-11, -8); g.lineTo(11, -8); g.lineTo(0, 16); g.closePath();
      g.fillStyle = colors.paper; g.fill(); g.lineWidth = 2; g.strokeStyle = colors.ink; g.lineJoin = "round"; g.stroke();
      g.restore();
      g.beginPath(); g.arc(LAUNCH.x, LAUNCH.y, 4, 0, Math.PI * 2); g.fillStyle = colors.ink; g.fill();
      drawBottom(g, now);
      if (game.ball) { g.beginPath(); g.arc(game.ball.x, game.ball.y, BR, 0, Math.PI * 2); g.fillStyle = colors.ink; g.fill(); }
      // points floating up from pegs
      floaters = floaters.filter(function (f) { return now - f.t < 700; });
      g.textAlign = "center";
      floaters.forEach(function (f) {
        var k = (now - f.t) / 140;
        g.font = "700 " + (f.big ? 15 : 11) + "px " + colors.font;
        g.fillStyle = f.big ? colors.ink : colors.muted;
        g.fillText(f.text, f.x, f.y - 12 - k * 5);
      });
      if (banner && now - banner.t < 1400) {
        g.font = "700 30px " + colors.font; g.fillStyle = colors.ink; g.textAlign = "center";
        g.fillText(banner.text, W / 2, 78);
      }
      scoreEl.textContent = game.score.toLocaleString("en-US");
      orangeEl.textContent = game.orangeLeft() - (game.ball ? game.litOrange() : 0);
      ballsEl.textContent = game.balls;
      shootBtn.disabled = !!game.ball || popping || game.done || game.over;
    }

    function loop(t) {
      raf = 0;
      if (!active) return;
      var dt = Math.min(0.033, (t - (last || t)) / 1000);
      last = t;
      var turn = (keys.ArrowRight ? -1 : 0) + (keys.ArrowLeft ? 1 : 0);
      if (turn && !game.ball) setAngle(angle + turn * (keys.Shift ? 0.25 : 1.1) * dt);
      var ev = game.step(dt);
      ev.forEach(function (e) {
        if (e.t === "peg") {
          // each peg in a shot sounds a step higher, like a scale running up
          var step = Math.min(e.n - 1, 21), scale5 = [0, 2, 4, 7, 9];
          var semis = Math.floor(step / 5) * 12 + scale5[step % 5];
          K.mallet(392 * Math.pow(2, semis / 12), 0.16, 0, 0.2);
          floaters.push({ x: e.x, y: e.y, text: String(e.pts), t: performance.now(), big: e.kind !== BLUE });
        } else if (e.t === "fever") { fx.fever = performance.now(); banner = { text: "Last one!", t: performance.now() }; K.sfx.win(); }
        else if (e.t === "cup") { fx.cup = { t: performance.now(), x: e.x }; banner = { text: "Free ball", t: performance.now() }; K.sfx.right(2); K.mallet(1046, 0.13, 0.09); }
        else if (e.t === "bucket") { fx.bin = { k: e.k, t: performance.now(), x: e.x }; floaters.push({ x: (e.k + 0.5) * W / 5, y: H - 44, text: "+" + e.pts.toLocaleString("en-US"), t: performance.now(), big: true }); K.mallet(e.k === 2 ? 1046 : e.k === 1 || e.k === 3 ? 784 : 587, 0.18, 0, 0.5); }
        else if (e.t === "post") K.mallet(330, 0.1, 0, 0.06);
        else if (e.t === "end") endShot(e);
      });
      draw();
      var now = performance.now();
      if (game.ball || popping || pops.length || floaters.length || (banner && now - banner.t < 1400) || !game.fever || busy(now)) raf = requestAnimationFrame(loop);
    }
    function run() { if (!raf && active) { last = 0; raf = requestAnimationFrame(loop); } }

    function endShot(e) {
      // lit pegs pop one after another
      popping = true;
      var t0 = performance.now();
      e.lit.forEach(function (p, i) { pops.push({ p: p, t: t0 + i * 45 }); K.mallet(520 + i * 12, 0.06, i * 0.045, 0.06); });
      var wait = e.lit.length * 45 + 220;
      if (e.free) setTimeout(function () { floaters.push({ x: W / 2, y: H - 60, text: e.free > 1 ? e.free + " free balls" : "Free ball", t: performance.now(), big: true }); }, 50);
      setTimeout(function () {
        popping = false;
        if (e.done) {
          var isBest = keepBest();
          K.finish(field, true, "Level cleared");
          setMain("Next level", true);
          bestLabel.textContent = isBest ? "New best" : "Best";
          banner = { text: "Level cleared", t: performance.now() };
          showBest();
          mainBtn.focus({ preventScroll: true });
          run();
        } else if (e.over) {
          var nb = keepBest();
          if (nb) K.flourish(field);
          K.result(field);
          K.sfx.lose();
          setMain("Play again", true);
          bestLabel.textContent = nb ? "New best" : "Best";
          showBest();
          mainBtn.focus({ preventScroll: true });
        }
        draw();
      }, wait);
    }

    function setAngle(a) { angle = Math.max(-1.45, Math.min(1.45, a)); if (!raf) draw(); }
    function aimAt(x, y) { setAngle(Math.atan2(x - LAUNCH.x, Math.max(4, y - LAUNCH.y))); }
    function fire() { if (popping) return; if (game.shoot(angle)) { K.sfx.place(); run(); } }

    // ---------- controls ----------
    function toField(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; }
    var touch = null;
    canvas.addEventListener("pointermove", function (e) {
      if (e.pointerType === "mouse") { var p = toField(e); aimAt(p.x, p.y); return; }
      if (!touch || touch.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 8) touch.moved = true;
      var q = toField(e);
      aimAt(q.x, q.y);
    });
    canvas.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault();
      if (e.pointerType === "mouse") { var p = toField(e); aimAt(p.x, p.y); fire(); return; }
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, t: performance.now() };
      var q = toField(e);
      aimAt(q.x, q.y);
    });
    canvas.addEventListener("pointerup", function (e) {
      if (!touch || touch.id !== e.pointerId) return;
      var t = touch;
      touch = null;
      // a quick tap shoots where you tapped; a drag only aims (then tap Shoot)
      if (!t.moved && performance.now() - t.t < 300) fire();
    });
    canvas.addEventListener("pointercancel", function () { touch = null; });
    shootBtn.addEventListener("click", fire);
    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { keys[e.key] = true; keys.Shift = e.shiftKey; e.preventDefault(); run(); }
      else if ((e.key === " " || e.key === "Enter") && !(e.target && e.target.tagName === "BUTTON")) { e.preventDefault(); fire(); }
    });
    document.addEventListener("keyup", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") keys[e.key] = false; keys.Shift = e.shiftKey; });
    function setMain(text, solid) {
      mainBtn.textContent = text;
      mainBtn.classList.toggle("is-again", solid);
      shootBtn.disabled = solid;
    }
    mainBtn.addEventListener("click", function () {
      if (popping) return;
      if (game.done) game.next(); else game = new Game();
      pops = []; floaters = []; banner = null; angle = 0; fx = { fever: 0, cup: null, bin: null };
      levelAt = performance.now();
      setMain("New game", false);
      bestLabel.textContent = "Best";
      draw(); run();
      canvas.focus({ preventScroll: true });
    });
    var s = opts.saved;
    if (s && s.cleared === true) { game.score = s.score; game.levelNo = s.levelNo; game.done = true; game.next(); }
    else if (s && s.pegs && s.pegs.length) {
      game.level.pegs = s.pegs; game.level.orange = s.orange;
      ["score", "levelNo", "balls", "cleared", "fever"].forEach(function (k) { game[k] = s[k]; });
    }
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      // between shots only: a ball in the air is a shot already spent
      snapshot: function () {
        if (game.over || (!game.score && game.balls === BALLS)) return null;
        var pegs = game.level.pegs.filter(function (p) { return !p.gone && !p.hit; });
        if (game.done) return { cleared: true, score: game.score, levelNo: game.levelNo };
        if (!pegs.some(function (p) { return p.kind === ORANGE; })) return null;
        return { pegs: pegs, orange: game.level.orange, score: game.score, levelNo: game.levelNo, balls: game.balls, cleared: game.cleared, fever: false };
      },
      show: function () { active = true; readColors(); size(); showBest(); run(); },
      hide: function () { active = false; keys = {}; },
      readColors: function () { readColors(); draw(); },
      frame: canvas,
      get game() { return game; },
      set game(g) { game = g; draw(); },
      get angle() { return angle; },
      get popping() { return popping; },
      setAngle: setAngle,
      fire: fire,
      fieldToScreen: function (x, y) { var r = canvas.getBoundingClientRect(); return { x: r.left + x * scale, y: r.top + y * scale }; },
      best: best,
    };
  }

  var api = { Game: Game, Level: Level, multiplier: multiplier, mount: mount, rng: rng, ORANGE: ORANGE, BLUE: BLUE, PURPLE: PURPLE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pegs = api;
})(typeof window !== "undefined" ? window : this);
