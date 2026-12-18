/* Tetrism: falling blocks, drawn in ink on e-paper.
 *
 * Rules follow the modern standard for the genre, so it handles the way
 * players expect:
 *   - 10 x 20 well (plus 2 hidden rows above it where pieces appear)
 *   - the seven four-block pieces, dealt from shuffled bags of seven
 *   - rotation with wall kicks (the standard kick tables)
 *   - ghost piece, hold (once per piece), three pieces of preview
 *   - half a second to slide a piece once it lands (up to 15 moves)
 *   - level up every 10 lines; each level falls faster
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

  // Seconds per row at a level (the standard curve), in ms.
  function gravityMs(level) {
    var l = Math.min(level, 20) - 1;
    return Math.pow(0.8 - l * 0.007, l) * 1000;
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

  Engine.prototype.reset = function () {
    this.board = [];
    for (var y = 0; y < ROWS; y++) this.board.push(new Array(COLS).fill(""));
    this.bag = [];
    this.queue = [];
    this.hold = null;
    this.canHold = true;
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
    var y = t === "I" ? 0 : 0; // the hidden rows
    this.cur = { t: t, r: 0, x: x, y: y };
    this.lockMs = 0;
    this.lockMoves = 0;
    this.lowest = y;
    if (!this.fits(t, 0, x, y)) { this.over = true; return false; }
    // straight into view if there's room, as the standard has it
    if (this.fits(t, 0, x, y + 1)) { this.cur.y++; this.lowest = this.cur.y; }
    return true;
  };

  Engine.prototype.next = function () {
    var t = this.queue.shift();
    this.fill();
    this.canHold = true;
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

  Engine.prototype.doHold = function () {
    if (!this.playable() || !this.canHold) return false;
    var t = this.cur.t;
    if (this.hold) {
      var h = this.hold;
      this.hold = t;
      this.spawn(h);
    } else {
      this.hold = t;
      this.next();
    }
    this.canHold = false;
    return true;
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
      this.level = 1 + Math.floor(this.lines / 10);
    } else {
      this.combo = -1;
    }
    this.score += pts;
    this.last = { lines: n, points: pts, combo: Math.max(0, this.combo), b2b: b2b, levelUp: this.level > lvl };
  };

  // ---------------------------------------------------------------- screen
  var DAS_MS = 170, ARR_MS = 50, CLEAR_MS = 300;

  // The seven pieces, told apart in black and white by their texture.
  function drawBlock(g, t, x, y, s, ink, paper) {
    var gap = Math.max(1, Math.round(s / 14));
    var a = x + gap, b = y + gap, w = s - 2 * gap;
    g.fillStyle = ink;
    var k;
    switch (t) {
      case "I": // solid
        g.fillRect(a, b, w, w);
        break;
      case "O": // ink with a paper window
        g.fillRect(a, b, w, w);
        g.fillStyle = paper;
        k = Math.round(w * 0.3);
        g.fillRect(a + k, b + k, w - 2 * k, w - 2 * k);
        break;
      case "T": // frame around a dot screen
        g.fillRect(a, b, w, w);
        k = Math.max(2, Math.round(w * 0.16));
        g.fillStyle = paper;
        g.fillRect(a + k, b + k, w - 2 * k, w - 2 * k);
        g.fillStyle = ink;
        var step = Math.max(3, Math.round(w / 6));
        for (var yy0 = b + k + step / 2; yy0 < b + w - k; yy0 += step)
          for (var xx0 = a + k + step / 2; xx0 < a + w - k; xx0 += step) g.fillRect(xx0 - 0.75, yy0 - 0.75, 1.5, 1.5);
        break;
      case "S": // diagonal hatching
        g.save();
        g.beginPath(); g.rect(a, b, w, w); g.clip();
        g.fillRect(a, b, w, w);
        g.strokeStyle = paper;
        g.lineWidth = Math.max(1, w / 9);
        for (var d = -w; d < w * 2; d += w / 3.2) { g.beginPath(); g.moveTo(a + d, b + w); g.lineTo(a + d + w, b); g.stroke(); }
        g.restore();
        break;
      case "Z": // ink with a paper dot
        g.fillRect(a, b, w, w);
        g.fillStyle = paper;
        g.beginPath(); g.arc(a + w / 2, b + w / 2, w * 0.18, 0, Math.PI * 2); g.fill();
        break;
      case "J": // a square in a square
        g.fillRect(a, b, w, w);
        k = Math.max(2, Math.round(w * 0.14));
        g.fillStyle = paper;
        g.fillRect(a + k, b + k, w - 2 * k, w - 2 * k);
        g.fillStyle = ink;
        var k2 = Math.round(w * 0.32);
        g.fillRect(a + k2, b + k2, w - 2 * k2, w - 2 * k2);
        break;
      case "L": // stripes across
        g.fillRect(a, b, w, w);
        g.fillStyle = paper;
        var sh = Math.max(1, Math.round(w / 9));
        for (var yy = b + Math.round(w / 4); yy < b + w - sh; yy += Math.round(w / 4)) g.fillRect(a, yy - sh / 2, w, sh);
        break;
    }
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
    var wrap = el("div", "tet");
    var left = el("div", "tet-side tet-left");
    var holdBox = el("div", "tet-box");
    holdBox.appendChild(el("div", "tet-label", "Hold"));
    var holdC = el("canvas", "tet-mini");
    holdBox.appendChild(holdC);
    left.appendChild(holdBox);
    var stats = el("div", "tet-stats");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      stats.appendChild(s);
      return v;
    }
    var scoreEl = stat("Score"), levelEl = stat("Level"), linesEl = stat("Lines");
    left.appendChild(stats);
    var bestEl = el("div", "tet-best");
    left.appendChild(bestEl);

    var well = el("div", "tet-well");
    var wellC = el("canvas", "tet-canvas");
    wellC.setAttribute("aria-label", "Tetrism well");
    well.appendChild(wellC);
    var callout = el("div", "tet-callout");
    callout.setAttribute("aria-live", "polite");
    well.appendChild(callout);
    var over = el("div", "tet-overlay");
    var overTitle = el("p", "tet-over-title");
    var overText = el("p", "tet-over-text");
    var playBtn = el("button", "play-btn small", "Play");
    playBtn.type = "button";
    over.appendChild(overTitle);
    over.appendChild(overText);
    over.appendChild(playBtn);
    well.appendChild(over);

    var right = el("div", "tet-side tet-right");
    var nextBox = el("div", "tet-box");
    nextBox.appendChild(el("div", "tet-label", "Next"));
    var nextC = el("canvas", "tet-mini tet-next");
    nextBox.appendChild(nextC);
    right.appendChild(nextBox);
    var keys = el("dl", "tet-keys");
    [["\u2190 \u2192", "Move"], ["\u2191 or X", "Turn right"], ["Z", "Turn left"], ["\u2193", "Drop faster"], ["Space", "Drop"], ["C or Shift", "Hold"], ["P or Esc", "Pause"]].forEach(function (k) {
      keys.appendChild(el("dt", null, k[0]));
      keys.appendChild(el("dd", null, k[1]));
    });
    right.appendChild(keys);
    var pauseBtn = el("button", "ghost-btn tet-pause", "Pause");
    pauseBtn.type = "button";
    right.appendChild(pauseBtn);

    wrap.appendChild(left);
    wrap.appendChild(well);
    wrap.appendChild(right);
    container.appendChild(wrap);

    // touch: a row of buttons under the well
    var pad = el("div", "tet-pad");
    [["left", "\u2190", "Move left"], ["rotate", "\u21bb", "Turn"], ["right", "\u2192", "Move right"], ["down", "\u2193", "Drop faster"], ["drop", "\u2913", "Drop"], ["hold", "Hold", "Hold"]].forEach(function (b) {
      var btn = el("button", "tet-pad-btn", b[1]);
      btn.type = "button";
      btn.setAttribute("data-act", b[0]);
      btn.setAttribute("aria-label", b[2]);
      pad.appendChild(btn);
    });
    container.appendChild(pad);

    // ----- drawing -----
    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), wash: css("--wash") };
    }
    function size() {
      var avail = Math.min(root.innerHeight - 250, 700);
      var byWidth = (Math.min(container.clientWidth || 800, 1100) - 40) / 10;
      var mini = 0;
      if (root.innerWidth < 760) {
        // phone: the well, with a narrow column of stats beside it and the touch buttons below
        byWidth = (container.clientWidth - 104) / 10;
        avail = root.innerHeight - 330;
      }
      cell = Math.max(14, Math.floor(Math.min(avail / 20, byWidth, 34)));
      fitCanvas(wellC, cell * COLS, cell * (ROWS - HIDDEN));
      mini = root.innerWidth < 760 ? Math.max(8, Math.floor(cell * 0.4)) : Math.max(10, Math.round(cell * 0.62));
      fitCanvas(holdC, mini * 4.6, mini * 3);
      fitCanvas(nextC, mini * 4.6, mini * 3 * 3);
      draw();
    }

    function drawPiece(g, t, r, ox, oy, s, ink) {
      ROT[t][r].forEach(function (b) { drawBlock(g, t, ox + b[0] * s, oy + b[1] * s, s, ink || colors.ink, colors.paper); });
    }
    // a piece centred in a box (hold and next)
    function drawMini(g, t, w, top, h, s, dim) {
      if (!t) return;
      var cells = ROT[t][0];
      var xs = cells.map(function (c) { return c[0]; }), ys = cells.map(function (c) { return c[1]; });
      var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
      var ox = (w - (maxX - minX + 1) * s) / 2 - minX * s;
      var oy = top + (h - (maxY - minY + 1) * s) / 2 - minY * s;
      drawPiece(g, t, 0, ox, oy, s, dim ? colors.faint : colors.ink);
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
      var flashOn = eng.clearing && Math.floor((performance.now() - clearT) / (CLEAR_MS / 4)) % 2 === 0;
      for (var r = HIDDEN; r < ROWS; r++) {
        var clearingRow = eng.clearing && eng.clearing.indexOf(r) >= 0;
        if (clearingRow) {
          // full rows flash, e-paper style: ink, then paper
          if (flashOn) { g.fillStyle = colors.ink; g.fillRect(0, (r - HIDDEN) * cell, W, cell); }
          continue;
        }
        for (var c = 0; c < COLS; c++) {
          var t = eng.board[r][c];
          if (t) drawBlock(g, t, c * cell, (r - HIDDEN) * cell, cell, status === "over" ? colors.muted : colors.ink, colors.paper);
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
        drawPiece(g, cur.t, cur.r, cur.x * cell, (cur.y - HIDDEN) * cell, cell);
        g.restore();
      }
      // hold and next
      var mini = parseFloat(holdC.style.width) / 4.6;
      var hg = holdC.getContext("2d");
      hg.clearRect(0, 0, holdC.width, holdC.height);
      drawMini(hg, eng.hold, mini * 4.6, 0, mini * 3, mini, !eng.canHold);
      var ng = nextC.getContext("2d");
      ng.clearRect(0, 0, nextC.width, nextC.height);
      for (var i = 0; i < 3; i++) drawMini(ng, eng.queue[i], mini * 4.6, i * mini * 3, mini * 3, mini, false);
      scoreEl.textContent = num(eng.score);
      levelEl.textContent = eng.level;
      linesEl.textContent = eng.lines;
    }

    // ----- records -----
    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestEl.textContent = b ? "Best " + num(b.score) + (opts.fmtDate && b.date ? ", " + opts.fmtDate(b.date) : "") : "No best score yet";
    }

    // ----- flow -----
    function setStatus(s) {
      status = s;
      wrap.setAttribute("data-status", s);
      over.hidden = s === "playing";
      pauseBtn.textContent = s === "paused" ? "Resume" : "Pause";
      pauseBtn.disabled = s === "ready" || s === "over";
      if (s === "ready") { overTitle.textContent = "Tetrism"; overText.textContent = "Fill rows to clear them. Don't let the blocks reach the top."; playBtn.textContent = "Play"; }
      if (s === "paused") { overTitle.textContent = "Paused"; overText.textContent = ""; playBtn.textContent = "Resume"; }
    }
    function start() {
      eng.reset();
      fallMs = 0;
      held.left = held.right = 0; held.down = false; das.dir = 0;
      callout.textContent = "";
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
      overTitle.textContent = "Game over";
      overText.textContent = num(eng.score) + " points, " + eng.lines + (eng.lines === 1 ? " line" : " lines") + ", level " + eng.level + "." +
        (isBest ? " New best score!" : b ? " Best: " + num(b.score) + "." : "");
      playBtn.textContent = "Play again";
      showBest();
      if (isBest && opts.onRecord) opts.onRecord();
      draw();
    }

    function say(text) {
      callout.textContent = text;
      clearTimeout(toast);
      toast = setTimeout(function () { callout.textContent = ""; }, 1100);
    }
    function afterLock() {
      if (eng.over) { gameOver(); return; }
      if (eng.clearing) { clearT = performance.now(); return; }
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
            eng.collapse();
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
        if (status === "playing") { draw(); raf = requestAnimationFrame(step); }
      });
    }

    // ----- input -----
    function act(a) {
      if (status !== "playing") return;
      if (a === "left" || a === "right") eng.move(a === "left" ? -1 : 1);
      else if (a === "rotate") eng.rotate(1);
      else if (a === "rotateL") eng.rotate(-1);
      else if (a === "down") { eng.fall(true); fallMs = 0; }
      else if (a === "drop") { eng.hardDrop(); afterLock(); }
      else if (a === "hold") eng.doHold();
      draw();
    }
    function startDas(dir) {
      das.dir = dir; das.t = performance.now(); das.rep = das.t + DAS_MS;
    }
    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      var k = e.key;
      if (status !== "playing") {
        if ((k === "Enter" || k === " ") && (status === "ready" || status === "over") && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || "")) { e.preventDefault(); start(); }
        else if ((k === "p" || k === "P" || k === "Escape") && status === "paused") { e.preventDefault(); resume(); }
        return;
      }
      var used = true;
      switch (k) {
        case "ArrowLeft": if (!e.repeat) { act("left"); startDas(-1); held.left = 1; } break;
        case "ArrowRight": if (!e.repeat) { act("right"); startDas(1); held.right = 1; } break;
        case "ArrowDown": if (!e.repeat) { held.down = true; act("down"); } break;
        case "ArrowUp": case "x": case "X": if (!e.repeat) act("rotate"); break;
        case "z": case "Z": if (!e.repeat) act("rotateL"); break;
        case " ": if (!e.repeat) act("drop"); break;
        case "c": case "C": case "Shift": if (!e.repeat) act("hold"); break;
        case "p": case "P": case "Escape": pause(); break;
        default: used = false;
      }
      if (used) e.preventDefault();
    }
    function onKeyUp(e) {
      if (!active) return;
      if (e.key === "ArrowLeft") { held.left = 0; if (das.dir === -1) { if (held.right) startDas(1); else das.dir = 0; } }
      if (e.key === "ArrowRight") { held.right = 0; if (das.dir === 1) { if (held.left) startDas(-1); else das.dir = 0; } }
      if (e.key === "ArrowDown") held.down = false;
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    playBtn.addEventListener("click", function () { if (status === "paused") resume(); else start(); });
    pauseBtn.addEventListener("click", function () { if (status === "paused") resume(); else pause(); });
    wellC.tabIndex = 0;
    // touch buttons: tap, and hold to repeat moves and soft drop
    var padTimer = null;
    pad.addEventListener("pointerdown", function (e) {
      var b = e.target.closest(".tet-pad-btn");
      if (!b) return;
      e.preventDefault();
      var a = b.getAttribute("data-act");
      act(a);
      if (a === "left" || a === "right" || a === "down") {
        clearInterval(padTimer);
        var t0 = performance.now();
        padTimer = setInterval(function () { if (performance.now() - t0 > DAS_MS) act(a); }, ARR_MS);
      }
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { pad.addEventListener(ev, function () { clearInterval(padTimer); }); });
    root.addEventListener("resize", function () { if (active) size(); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); });

    setStatus("ready");

    return {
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
