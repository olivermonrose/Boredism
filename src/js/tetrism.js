/* Tetrism: falling blocks, drawn in ink on e-paper.
 *
 * Rules follow the modern standard for the genre, so it handles the way
 * players expect:
 *   - 10 x 20 well; a new piece appears whole in its top rows (2 hidden
 *     rows above it make room when the stack is in the way)
 *   - the seven four-block pieces, dealt from shuffled bags of seven
 *   - rotation with wall kicks (the standard kick tables)
 *   - ghost piece and one piece of preview (no hold)
 *   - half a second to slide a piece once it lands (up to 15 moves)
 *   - level up every 7 lines; each level moves 1.5 levels along the standard
 *     speed curve up to level 5, then 0.75
 *   - 100 / 300 / 500 / 800 points x level for 1 to 4 lines, a bonus
 *     for clearing lines on back-to-back drops (combos), 1.5x for back-to-back
 *     4-line clears, 1 point a row for soft drops and 2 for hard drops
 *
 * Engine is the rules alone (no DOM), so it can be tested under Node.
 * mount() builds the screen in a container and runs a game in it.
 */
(function (root) {
  "use strict";

  var COLS = 10, ROWS = 22, HIDDEN = 2; // rows 0-1 are above the visible well
  var TYPES = ["I", "J", "L", "O", "S", "T", "Z"];
  var SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  };
  // Wall kicks, [dx, dy] with y pointing up as the standard tables write them.
  // Keyed by "from>to" rotation (0, 1 = right, 2, 3 = left).
  var KICKS = {
    "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  var KICKS_I = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };
  var LINE_POINTS = [0, 100, 300, 500, 800];
  var LOCK_MS = 500, LOCK_MOVES = 15;

  function rotateCW(m) {
    var n = m.length, out = [];
    for (var y = 0; y < n; y++) {
      out.push([]);
      for (var x = 0; x < n; x++) out[y].push(m[n - 1 - x][y]);
    }
    return out;
  }
  // Each piece's four rotations, as lists of [x, y] blocks.
  var ROT = {};
  TYPES.forEach(function (t) {
    var m = SHAPES[t];
    ROT[t] = [];
    for (var r = 0; r < 4; r++) {
      var cells = [];
      for (var y = 0; y < m.length; y++) for (var x = 0; x < m.length; x++) if (m[y][x]) cells.push([x, y]);
      ROT[t].push(cells);
      m = rotateCW(m);
    }
  });

  // Seconds per row, in ms. The standard curve, but each Tetrism level up
  // to 5 moves a level and a half along it, so the game speeds up quickly;
  // from 6 on each level moves three quarters of a level, so it keeps
  // getting faster without jumping out of reach.
  var LINES_PER_LEVEL = 7;
  function gravityMs(level) {
    var g = level <= 5 ? 1 + (level - 1) * 1.5 : 7 + (level - 5) * 0.75;
    var l = Math.min(g, 20) - 1;
    return Math.max(16, Math.pow(0.8 - l * 0.007, l) * 1000);
  }

  function Engine(opts) {
    opts = opts || {};
    this.random = opts.random || Math.random;
    this.reset();
  }
  Engine.COLS = COLS;
  Engine.ROWS = ROWS;
  Engine.HIDDEN = HIDDEN;
  Engine.ROT = ROT;
  Engine.gravityMs = gravityMs;
  Engine.LINES_PER_LEVEL = LINES_PER_LEVEL;

  Engine.prototype.reset = function () {
    this.board = [];
    for (var y = 0; y < ROWS; y++) this.board.push(new Array(COLS).fill(""));
    this.bag = [];
    this.queue = [];
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = -1;
    this.b2b = false;
    this.over = false;
    this.clearing = null; // full rows waiting to be cleared (shown flashing)
    this.last = null; // what the last lock did, for the screen to show
    this.lockMs = 0;
    this.lockMoves = 0;
    this.lowest = 0;
    this.fill();
    this.spawn(this.queue.shift());
  };

  // Keep at least 7 pieces queued, from shuffled bags of all seven.
  Engine.prototype.fill = function () {
    while (this.queue.length < 7) {
      if (!this.bag.length) {
        this.bag = TYPES.slice();
        for (var i = this.bag.length - 1; i > 0; i--) {
          var j = Math.floor(this.random() * (i + 1));
          var t = this.bag[i]; this.bag[i] = this.bag[j]; this.bag[j] = t;
        }
      }
      this.queue.push(this.bag.pop());
    }
  };

  Engine.prototype.fits = function (t, r, x, y) {
    var cells = ROT[t][r];
    for (var i = 0; i < 4; i++) {
      var cx = x + cells[i][0], cy = y + cells[i][1];
      if (cx < 0 || cx >= COLS || cy >= ROWS) return false;
      if (cy >= 0 && this.board[cy][cx]) return false;
    }
    return true;
  };

  Engine.prototype.spawn = function (t) {
    var x = t === "O" ? 4 : 3;
    // all of it in view at the top of the well (an I's blocks are in its
    // second row); if the stack is in the way, as much of it as there's room for
    var y = t === "I" ? HIDDEN - 1 : HIDDEN;
    while (y > 0 && !this.fits(t, 0, x, y)) y--;
    this.pieces = (this.pieces || 0) + 1;
    this.cur = { t: t, r: 0, x: x, y: y };
    this.lockMs = 0;
    this.lockMoves = 0;
    this.lowest = y;
    if (!this.fits(t, 0, x, y)) { this.over = true; return false; }
    return true;
  };

  Engine.prototype.next = function () {
    var t = this.queue.shift();
    this.fill();
    return this.spawn(t);
  };

  Engine.prototype.canFall = function () {
    var c = this.cur;
    return !!c && this.fits(c.t, c.r, c.x, c.y + 1);
  };

  // A move or turn on the ground gives back the time to slide (15 times).
  Engine.prototype.moved = function () {
    if (!this.canFall() && this.lockMoves < LOCK_MOVES) { this.lockMs = 0; this.lockMoves++; }
  };

  Engine.prototype.move = function (dx) {
    if (!this.playable()) return false;
    var c = this.cur;
    if (!this.fits(c.t, c.r, c.x + dx, c.y)) return false;
    c.x += dx;
    this.moved();
    return true;
  };

  Engine.prototype.rotate = function (dir) {
    if (!this.playable()) return false;
    var c = this.cur;
    if (c.t === "O") return false;
    var to = (c.r + (dir > 0 ? 1 : 3)) % 4;
    var kicks = (c.t === "I" ? KICKS_I : KICKS)[c.r + ">" + to];
    for (var i = 0; i < kicks.length; i++) {
      var x = c.x + kicks[i][0], y = c.y - kicks[i][1];
      if (this.fits(c.t, to, x, y)) {
        c.r = to; c.x = x; c.y = y;
        this.moved();
        return true;
      }
    }
    return false;
  };

  // One row down. soft: the player pushed it (a point a row).
  Engine.prototype.fall = function (soft) {
    if (!this.playable() || !this.canFall()) return false;
    this.cur.y++;
    if (this.cur.y > this.lowest) { this.lowest = this.cur.y; this.lockMoves = 0; }
    this.lockMs = 0;
    if (soft) this.score += 1;
    return true;
  };

  Engine.prototype.ghostY = function () {
    var c = this.cur, y = c.y;
    while (this.fits(c.t, c.r, c.x, y + 1)) y++;
    return y;
  };

  Engine.prototype.hardDrop = function () {
    if (!this.playable()) return 0;
    var g = this.ghostY(), n = g - this.cur.y;
    this.cur.y = g;
    this.score += 2 * n;
    this.lock();
    return n;
  };

  Engine.prototype.playable = function () { return !this.over && !this.clearing && !!this.cur; };

  // Time on the ground; locks once the half second is up.
  Engine.prototype.groundTick = function (ms) {
    if (!this.playable() || this.canFall()) return false;
    this.lockMs += ms;
    if (this.lockMs >= LOCK_MS) { this.lock(); return true; }
    return false;
  };

  // Put the piece down. Full rows wait in `clearing` until collapse().
  Engine.prototype.lock = function () {
    var c = this.cur, cells = ROT[c.t][c.r], above = true;
    for (var i = 0; i < 4; i++) {
      var y = c.y + cells[i][1];
      if (y >= 0) this.board[y][c.x + cells[i][0]] = c.t;
      if (y >= HIDDEN) above = false;
    }
    this.cur = null;
    if (above) { this.over = true; return; } // locked entirely out of sight
    var full = [];
    for (var r = 0; r < ROWS; r++) if (this.board[r].every(Boolean)) full.push(r);
    if (full.length) this.clearing = full;
    else { this.score_(0); this.next(); }
  };

  Engine.prototype.collapse = function () {
    var full = this.clearing || [];
    this.clearing = null;
    for (var i = 0; i < full.length; i++) {
      this.board.splice(full[i], 1);
      this.board.unshift(new Array(COLS).fill(""));
    }
    this.score_(full.length);
    this.next();
  };

  Engine.prototype.score_ = function (n) {
    var lvl = this.level, pts = 0, b2b = false;
    if (n) {
      pts = LINE_POINTS[n] * lvl;
      if (n === 4 && this.b2b) { pts = Math.round(pts * 1.5); b2b = true; }
      this.b2b = n === 4;
      this.combo++;
      if (this.combo > 0) pts += 50 * this.combo * lvl;
      this.lines += n;
      this.level = 1 + Math.floor(this.lines / LINES_PER_LEVEL);
    } else {
      this.combo = -1;
    }
    this.score += pts;
    this.last = { lines: n, points: pts, combo: Math.max(0, this.combo), b2b: b2b, levelUp: this.level > lvl };
  };

  // ---------------------------------------------------------------- screen
  var DAS_MS = 170, ARR_MS = 50, CLEAR_MS = 300;

  // The seven pieces, told apart in black and white by their texture.
  // Every block is the same solid square of ink, inset a little so the
  // pieces read as blocks.
  function drawBlock(g, t, x, y, s, ink) {
    var gap = Math.max(1, Math.round(s / 14));
    g.fillStyle = ink;
    g.fillRect(x + gap, y + gap, s - 2 * gap, s - 2 * gap);
  }

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function fitCanvas(c, w, h) {
    var dpr = root.devicePixelRatio || 1;
    c.style.width = w + "px";
    c.style.height = h + "px";
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    var g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  function num(n) { return n.toLocaleString("en-US"); }

  // opts: load(key, fallback), save(key, value), fmtDate(ms), onRecord()
  function mount(container, opts) {
    opts = opts || {};
    var BEST = "best:tetrism";
    var eng = new Engine();
    var status = "ready"; // ready | playing | paused | over
    var active = false;
    var cell = 28;
    var colors = {};
    var raf = 0, lastT = 0, fallMs = 0, clearT = 0;
    var held = { left: 0, right: 0, down: false }, das = { dir: 0, t: 0, rep: 0 };
    var toast = null;

    // ----- layout -----
    var K = root.ArcadeKit;
    var wrap = el("div", "game tet");
    var left = el("div", "tet-side tet-left");
    var stats = el("div", "tet-stats");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      stats.appendChild(s);
      return v;
    }
    var scoreEl = stat("Score"), levelEl = stat("Level"), linesEl = stat("Lines"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    left.appendChild(stats);
    // what a clear was worth pops up under Lines, not over the well
    var callout = el("div", "tet-callout");
    callout.setAttribute("aria-live", "polite");
    left.appendChild(callout);

    var well = el("div", "tet-well board-edge");
    var wellC = el("canvas", "tet-canvas");
    wellC.setAttribute("aria-label", "Stack well");
    well.appendChild(wellC);

    var right = el("div", "tet-side tet-right");
    var nextBox = el("div", "tet-box");
    nextBox.appendChild(el("div", "tet-label", "Next"));
    var nextC = el("canvas", "tet-mini tet-next");
    nextC.setAttribute("aria-hidden", "true");
    nextBox.appendChild(nextC);
    right.appendChild(nextBox);
    var pauseBtn = K.button("Pause"); // Play, Pause, Resume, Play again
    pauseBtn.classList.add("tet-pause");
    right.appendChild(pauseBtn);

    // the well, with the arrow keys under it
    var center = el("div", "tet-center");
    center.appendChild(well);
    wrap.appendChild(left);
    wrap.appendChild(center);
    wrap.appendChild(right);
    container.appendChild(wrap);

    // The controls, the same on a keyboard and on a touch screen: arrow keys
    // laid out like a keyboard's (an upside-down T), with turn on the up key.
    // Down drops faster; down twice quickly drops the piece. Keyboard presses
    // light up the matching key here.
    var ICONS = {
      left: '<path d="M15 6 9 12l6 6"/>',
      right: '<path d="M9 6l6 6-6 6"/>',
      down: '<path d="M6 9l6 6 6-6"/>',
      rotate: '<path d="M18.5 12a6.5 6.5 0 1 1-2.2-4.9"/><path d="M17.5 3.5v4h-4"/>',
    };
    var pad = el("div", "tet-pad");
    [["rotate", "", "Turn"], ["left", "", "Move left"], ["down", "", "Drop faster (tap twice to drop)"], ["right", "", "Move right"]].forEach(function (b) {
      var btn = el("button", "tet-pad-btn tet-pad-" + b[0], b[1]);
      btn.type = "button";
      btn.setAttribute("data-act", b[0]);
      btn.setAttribute("aria-label", b[2]);
      if (ICONS[b[0]]) btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[b[0]] + "</svg>";
      pad.appendChild(btn);
    });
    center.appendChild(pad);

    // ----- drawing -----
    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), wash: css("--wash") };
      root.ArcadeKit.hues().forEach(function (h, i) { colors[TYPES[i]] = h; });
    }
    function size() {
      well.style.height = "640px"; // so the numbers beside it don't count as room it needs
      var phone = K.phone(), r = K.room(well);
      well.style.height = "";
      // on a phone a narrow column of numbers sits beside the well
      cell = Math.max(13, K.snap(Math.min(r.h / 20, (r.w - (phone ? 104 : 420)) / 10, 38)));
      fitCanvas(wellC, cell * COLS, cell * (ROWS - HIDDEN));
      var nextW = phone ? 84 : 104; // as wide as the button under it
      fitCanvas(nextC, nextW, Math.round(nextW * 0.65));
      draw();
    }

    function drawPiece(g, t, r, ox, oy, s, ink) {
      ROT[t][r].forEach(function (b) { drawBlock(g, t, ox + b[0] * s, oy + b[1] * s, s, ink || colors[t], colors.paper); });
    }
    // a piece centred in a box (next)
    function drawMini(g, t, w, top, h, s) {
      if (!t) return;
      var cells = ROT[t][0];
      var xs = cells.map(function (c) { return c[0]; }), ys = cells.map(function (c) { return c[1]; });
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      var ox = (w - (maxX - minX + 1) * s) / 2 - minX * s;
      var oy = top + (h - (maxY - minY + 1) * s) / 2 - minY * s;
      drawPiece(g, t, 0, ox, oy, s);
    }

    // the piece glides between squares, and the rows above a cleared line drop into place
    var glide = { p: null, x: 0, y: 0 }, fallen = null, FALL_MS = 120;
    function follow(dt) {
      var c = eng.cur;
      if (!c) { glide.p = null; return; }
      if (glide.p !== c.t + "/" + eng.pieces || Math.abs(c.y - glide.y) > 3) { glide.p = c.t + "/" + eng.pieces; glide.x = c.x; glide.y = c.y; return; }
      var k = 1 - Math.exp(-dt / 20);
      glide.x += (c.x - glide.x) * k;
      glide.y += (c.y - glide.y) * k;
    }
    function draw() {
      if (!colors.ink) readColors();
      var g = wellC.getContext("2d");
      var W = cell * COLS, H = cell * (ROWS - HIDDEN);
      g.clearRect(0, 0, W, H);
      g.fillStyle = colors.paper;
      g.fillRect(0, 0, W, H);
      // a fine dot at each cell corner, like graph paper
      g.fillStyle = colors.rule;
      for (var y = 1; y < ROWS - HIDDEN; y++) for (var x = 1; x < COLS; x++) g.fillRect(x * cell - 1, y * cell - 1, 2, 2);
      var flashA = eng.clearing ? Math.max(0, 1 - (performance.now() - clearT) / CLEAR_MS) : 0; // full rows fade out smoothly
      for (var r = HIDDEN; r < ROWS; r++) {
        var clearingRow = eng.clearing && eng.clearing.indexOf(r) >= 0;
        if (clearingRow) {
          // full rows flash, e-paper style: ink, then paper
          if (flashA > 0) { g.globalAlpha = flashA; g.fillStyle = colors.ink; g.fillRect(0, (r - HIDDEN) * cell, W, cell); g.globalAlpha = 1; }
          continue;
        }
        for (var c = 0; c < COLS; c++) {
          var t = eng.board[r][c];
          if (t) drawBlock(g, t, c * cell, (r - HIDDEN - (fallen ? fallen.by[r] * (1 - fallen.k) : 0)) * cell, cell, status === "over" ? colors.muted : colors[t], colors.paper);
        }
      }
      if (eng.cur && (status === "playing" || status === "paused")) {
        var cur = eng.cur, gy = eng.ghostY();
        // ghost: a dashed outline where the piece will land
        if (gy !== cur.y) {
          g.save();
          g.strokeStyle = colors.faint;
          g.lineWidth = 1.5;
          g.setLineDash([3, 3]);
          ROT[cur.t][cur.r].forEach(function (b) {
            var yy = gy + b[1] - HIDDEN;
            if (yy >= 0) g.strokeRect((cur.x + b[0]) * cell + 3, yy * cell + 3, cell - 6, cell - 6);
          });
          g.restore();
        }
        g.save();
        g.beginPath(); g.rect(0, 0, W, H); g.clip();
        drawPiece(g, cur.t, cur.r, glide.x * cell, (glide.y - HIDDEN) * cell, cell);
        g.restore();
      }
      // next
      var nw = parseFloat(nextC.style.width), nh = parseFloat(nextC.style.height), mini = Math.floor(nw / 5);
      var ng = nextC.getContext("2d");
      ng.clearRect(0, 0, nextC.width, nextC.height);
      drawMini(ng, eng.queue[0], nw, 0, nh, mini);
      scoreEl.textContent = num(eng.score);
      levelEl.textContent = eng.level;
      linesEl.textContent = eng.lines;
    }

    // ----- records -----
    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? num(b.score) : "\u2013";
    }

    // ----- flow -----
    function setStatus(s) {
      status = s;
      wrap.setAttribute("data-status", s);
      // no box over the well: one button says what to do next, and
      // the well dims while paused
      pauseBtn.textContent = { ready: "Play", playing: "Pause", paused: "Resume", over: "Play again" }[s];
      pauseBtn.classList.toggle("is-again", s === "ready" || s === "over");
      if (s === "playing" || s === "ready") bestLabel.textContent = "Best";
    }
    function start() {
      eng.reset();
      fallMs = 0;
      held.left = held.right = 0; held.down = false; das.dir = 0;
      callout.textContent = "";
      fallen = null; glide.p = null;
      setStatus("playing");
      lastT = performance.now();
      loop();
      wellC.focus({ preventScroll: true });
    }
    function pause() {
      if (status !== "playing") return;
      setStatus("paused");
      cancelAnimationFrame(raf);
      draw();
    }
    function resume() {
      if (status !== "paused") return;
      setStatus("playing");
      lastT = performance.now();
      loop();
    }
    function gameOver() {
      setStatus("over");
      cancelAnimationFrame(raf);
      var b = best(), isBest = eng.score > 0 && (!b || eng.score > b.score);
      if (isBest && opts.save) opts.save(BEST, { score: eng.score, lines: eng.lines, level: eng.level, date: Date.now() });
      bestLabel.textContent = isBest ? "New best" : "Best";
      showBest();
      if (isBest && opts.onRecord) opts.onRecord();
      K.finish(well, isBest);
      draw();
      pauseBtn.focus({ preventScroll: true });
    }

    function say(text) {
      callout.textContent = text;
      clearTimeout(toast);
      toast = setTimeout(function () { callout.textContent = ""; }, 1100);
    }
    function afterLock() {
      if (eng.over) { gameOver(); return; }
      if (eng.clearing) { clearT = performance.now(); K.sfx.clear(eng.clearing.length); return; }
      K.sfx.place();
    }
    function announce() {
      var l = eng.last;
      if (!l || !l.lines) return;
      var words = ["", "Single", "Double", "Triple", "Four lines"][l.lines];
      if (l.b2b) words = "Back to back four";
      if (l.combo > 0) words += ", combo " + l.combo;
      if (l.levelUp) words += ". Level " + eng.level;
      say(words);
    }

    function loop() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function step(now) {
        if (status !== "playing") return;
        var dt = Math.min(100, now - lastT);
        lastT = now;
        if (eng.clearing) {
          if (now - clearT >= CLEAR_MS) {
            var full = eng.clearing.slice(), by = [], to = ROWS - 1;
            for (var q = 0; q < ROWS; q++) by.push(0);
            for (q = ROWS - 1; q >= 0; q--) if (full.indexOf(q) < 0) { by[to] = to - q; to--; }
            eng.collapse();
            fallen = { by: by, t: now, k: 0 };
            announce();
            if (eng.over) { gameOver(); return; }
          }
        } else {
          // held left/right: a pause, then repeat
          if (das.dir) {
            if (now - das.t >= DAS_MS) {
              while (now - das.rep >= ARR_MS) { eng.move(das.dir); das.rep += ARR_MS; }
            }
          }
          var g = gravityMs(eng.level);
          if (held.down) g = Math.min(g, Math.max(gravityMs(eng.level) / 20, 25));
          fallMs += dt;
          while (fallMs >= g && eng.canFall()) { fallMs -= g; eng.fall(held.down); }
          if (!eng.canFall()) {
            fallMs = 0;
            if (eng.groundTick(dt)) afterLock();
          }
        }
        if (fallen) { var fk = (now - fallen.t) / FALL_MS; fallen.k = 1 - Math.pow(1 - Math.min(1, fk), 2); if (fk >= 1) fallen = null; }
        follow(dt);
        if (status === "playing") { draw(); raf = requestAnimationFrame(step); }
      });
    }

    // ----- input -----
    function act(a) {
      if (status !== "playing") return;
      if (a === "left" || a === "right") eng.move(a === "left" ? -1 : 1);
      else if (a === "rotate") { eng.rotate(1); K.sfx.move(); }
      else if (a === "rotateL") { eng.rotate(-1); K.sfx.move(); }
      else if (a === "down") { eng.fall(true); fallMs = 0; }
      else if (a === "drop") { eng.hardDrop(); fallMs = 0; afterLock(); } // the next one gets its full moment at the top
      draw();
    }
    var lastDownTap = 0, DOUBLE_TAP_MS = 280;
    function startDas(dir) {
      das.dir = dir; das.t = performance.now(); das.rep = das.t + DAS_MS;
    }
    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      var k = e.key;
      if (status !== "playing") {
        // from the start, any game key begins (no Play box)
        if (status === "ready" && /^Arrow/.test(k) && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || "")) { e.preventDefault(); start(); return; }
        if ((k === "Enter" || k === " ") && (status === "ready" || status === "over") && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || "")) { e.preventDefault(); start(); }
        else if ((k === "p" || k === "P" || k === "Escape") && status === "paused") { e.preventDefault(); resume(); }
        return;
      }
      var used = true;
      switch (k) {
        case "ArrowLeft": if (!e.repeat) { act("left"); startDas(-1); held.left = 1; } break;
        case "ArrowRight": if (!e.repeat) { act("right"); startDas(1); held.right = 1; } break;
        case "ArrowDown":
          if (!e.repeat) {
            // down twice quickly drops the piece, as on the touch keys
            var now = performance.now();
            if (now - lastDownTap < DOUBLE_TAP_MS) { lastDownTap = 0; held.down = false; act("drop"); break; }
            lastDownTap = now;
            held.down = true; act("down");
          }
          break;
        case "ArrowUp": if (!e.repeat) act("rotate"); break;
        case " ": if (!e.repeat) act("drop"); break;
        case "p": case "P": case "Escape": pause(); break;
        default: used = false;
      }
      if (used) e.preventDefault();
      light(k, true);
    }
    var KEY_ACT = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "rotate" };
    function light(k, on) {
      var b = KEY_ACT[k] && pad.querySelector('[data-act="' + KEY_ACT[k] + '"]');
      if (b) b.classList.toggle("on", on);
    }
    function onKeyUp(e) {
      if (!active) return;
      if (e.key === "ArrowLeft") { held.left = 0; if (das.dir === -1) { if (held.right) startDas(1); else das.dir = 0; } }
      if (e.key === "ArrowRight") { held.right = 0; if (das.dir === 1) { if (held.left) startDas(-1); else das.dir = 0; } }
      if (e.key === "ArrowDown") held.down = false;
      light(e.key, false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    pauseBtn.addEventListener("click", function () { if (status === "paused") resume(); else if (status === "playing") pause(); else start(); });
    wellC.tabIndex = 0;
    // touch buttons: tap, and hold to repeat moves and soft drop
    var padTimer = null;
    pad.addEventListener("pointerdown", function (e) {
      var b = e.target.closest(".tet-pad-btn");
      if (!b) return;
      e.preventDefault();
      if (status === "ready") { start(); return; } // the first tap begins
      var a = b.getAttribute("data-act");
      if (a === "down") {
        // a second tap on down soon after the first drops the piece
        var now = performance.now();
        if (now - lastDownTap < DOUBLE_TAP_MS) { lastDownTap = 0; act("drop"); return; }
        lastDownTap = now;
      }
      act(a);
      if (a === "left" || a === "right" || a === "down") {
        clearInterval(padTimer);
        var t0 = performance.now();
        padTimer = setInterval(function () { if (performance.now() - t0 > DAS_MS) act(a); }, ARR_MS);
      }
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { pad.addEventListener(ev, function () { clearInterval(padTimer); }); });
    root.addEventListener("resize", function () { if (active) size(); });

    var KEEP = ["board", "bag", "queue", "score", "lines", "level", "combo", "b2b", "cur", "hold", "held"];
    setStatus("ready");
    var s = opts.saved;
    if (s && s.board && s.board.length === ROWS && s.cur && s.queue) {
      KEEP.forEach(function (k) { if (s[k] !== undefined) eng[k] = s[k]; });
      setStatus("paused"); // it waits for you
    }

    return {
      snapshot: function () {
        if ((status !== "playing" && status !== "paused") || !eng.cur) return null;
        var out = {};
        KEEP.forEach(function (k) { out[k] = eng[k]; });
        return out;
      },
      show: function () { active = true; readColors(); size(); showBest(); if (status === "over") draw(); },
      hide: function () { pause(); active = false; held.down = false; das.dir = 0; },
      readColors: function () { readColors(); draw(); },
      start: start,
      pause: pause,
      resume: resume,
      frame: wellC,
      get status() { return status; },
      get engine() { return eng; },
      best: best,
    };
  }

  var api = { Engine: Engine, mount: mount, drawBlock: drawBlock };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Tetrism = api;
})(typeof window !== "undefined" ? window : this);
