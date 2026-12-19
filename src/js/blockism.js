/* Blockism: place pieces on an 8 x 8 board; full rows and columns clear.
 *
 * Three random pieces are dealt at a time. Drag one onto the board; when all
 * three are down, three more come. A full row or column clears. The game
 * ends when none of the pieces left fit anywhere.
 *
 * Scoring: 1 point per block placed; clearing n lines at once scores
 * 10 x (1 + 2 + ... + n), times the streak (clears on placements close
 * together: the streak stays alive while one of the last three placements
 * cleared something).
 *
 * Game is the rules alone (no DOM), so it can be tested under Node.
 */
(function (root) {
  "use strict";

  var N = 8;

  // Pieces as lists of [x, y] blocks. Every rotation counts as its own piece.
  function shape(rows) {
    var out = [];
    rows.forEach(function (r, y) { for (var x = 0; x < r.length; x++) if (r[x] === "#") out.push([x, y]); });
    return out;
  }
  function rotate(b) {
    var h = Math.max.apply(null, b.map(function (c) { return c[1]; }));
    return b.map(function (c) { return [h - c[1], c[0]]; });
  }
  function key(b) { return b.map(function (c) { return c[0] + "," + c[1]; }).sort().join(" "); }
  function allTurns(b) {
    var seen = {}, out = [];
    for (var i = 0; i < 4; i++) { if (!seen[key(b)]) { seen[key(b)] = 1; out.push(b); } b = rotate(b); }
    return out;
  }
  // [rows, weight]
  var BASE = [
    [["#"], 2],
    [["##"], 3], [["###"], 3], [["####"], 2], [["#####"], 1.5],
    [["##", "##"], 3], [["###", "###", "###"], 1], [["##", "##", "##"], 1.5],
    [["#.", "##"], 2.5], [["#..", "###"], 2.5], [["..#", "###"], 2.5], [["#..", "#..", "###"], 1.5],
    [["###", ".#."], 2], [["##.", ".##"], 2], [[".##", "##."], 2],
    [["#.", ".#"], 1], [["#..", ".#.", "..#"], 0.6],
  ];
  var PIECES = [];
  BASE.forEach(function (b) {
    var turns = allTurns(shape(b[0]));
    turns.forEach(function (t) { PIECES.push({ blocks: t, weight: b[1] / turns.length }); });
  });

  function Game(random) {
    this.random = random || Math.random;
    this.reset();
  }
  Game.N = N;
  Game.PIECES = PIECES;
  Game.prototype.reset = function () {
    this.board = new Array(N * N).fill(0);
    this.score = 0;
    this.streak = 0;
    this.sinceClear = 3;
    this.over = false;
    this.placed = 0;
    this.deal();
  };
  Game.prototype.pick = function () {
    var total = PIECES.reduce(function (s, p) { return s + p.weight; }, 0), r = this.random() * total;
    for (var i = 0; i < PIECES.length; i++) { r -= PIECES[i].weight; if (r <= 0) return PIECES[i].blocks; }
    return PIECES[0].blocks;
  };
  Game.prototype.deal = function () {
    this.hand = [this.pick(), this.pick(), this.pick()];
    this.checkOver();
  };
  Game.prototype.fits = function (blocks, x, y) {
    for (var i = 0; i < blocks.length; i++) {
      var bx = x + blocks[i][0], by = y + blocks[i][1];
      if (bx < 0 || by < 0 || bx >= N || by >= N || this.board[by * N + bx]) return false;
    }
    return true;
  };
  Game.prototype.fitsAnywhere = function (blocks) {
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) if (this.fits(blocks, x, y)) return true;
    return false;
  };
  Game.prototype.checkOver = function () {
    var self = this;
    this.over = !this.hand.some(function (b) { return b && self.fitsAnywhere(b); });
    return this.over;
  };
  // Which rows and columns would be full with these extra blocks on.
  Game.prototype.fullLines = function (extra) {
    var b = this.board.slice();
    (extra || []).forEach(function (i) { b[i] = 1; });
    var rows = [], cols = [];
    for (var y = 0; y < N; y++) { var full = true; for (var x = 0; x < N; x++) if (!b[y * N + x]) { full = false; break; } if (full) rows.push(y); }
    for (var x2 = 0; x2 < N; x2++) { var f2 = true; for (var y2 = 0; y2 < N; y2++) if (!b[y2 * N + x2]) { f2 = false; break; } if (f2) cols.push(x2); }
    return { rows: rows, cols: cols };
  };
  Game.prototype.cellsOf = function (blocks, x, y) {
    return blocks.map(function (c) { return (y + c[1]) * N + x + c[0]; });
  };
  // Place hand[slot] with its top-left at (x, y). Returns what cleared, or null.
  Game.prototype.place = function (slot, x, y) {
    var blocks = this.hand[slot];
    if (!blocks || this.over || !this.fits(blocks, x, y)) return null;
    var cells = this.cellsOf(blocks, x, y), self = this;
    cells.forEach(function (i) { self.board[i] = 1; });
    this.score += cells.length;
    this.placed++;
    var full = this.fullLines(), lines = full.rows.length + full.cols.length, cleared = [];
    if (lines) {
      full.rows.forEach(function (r) { for (var x = 0; x < N; x++) cleared.push(r * N + x); });
      full.cols.forEach(function (c) { for (var y = 0; y < N; y++) cleared.push(y * N + c); });
      cleared.forEach(function (i) { self.board[i] = 0; });
      this.streak = this.sinceClear < 3 ? this.streak + 1 : 1;
      this.sinceClear = 0;
      this.score += 10 * (lines * (lines + 1) / 2) * this.streak;
    } else {
      this.sinceClear++;
      if (this.sinceClear >= 3) this.streak = 0;
    }
    this.hand[slot] = null;
    if (!this.hand.some(Boolean)) this.deal();
    else this.checkOver();
    return { cells: cells, lines: lines, rows: full.rows, cols: full.cols, cleared: cleared, streak: this.streak };
  };

  // ---------- the screen ----------
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function num(n) { return n.toLocaleString("en-US"); }
  function fit(c, w, h) {
    var dpr = root.devicePixelRatio || 1;
    c.style.width = w + "px"; c.style.height = h + "px";
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    var g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }
  function block(g, x, y, s, ink) {
    var gap = Math.max(1, Math.round(s / 14));
    g.fillStyle = ink;
    g.fillRect(x + gap, y + gap, s - 2 * gap, s - 2 * gap);
  }
  // A whole piece. Blocks that meet only at a corner (the diagonal pieces)
  // get a small diamond over that corner, so the piece reads as one shape
  // instead of a jagged staircase.
  function piece(g, b, ox, oy, s, ink) {
    b.forEach(function (q) { block(g, ox + q[0] * s, oy + q[1] * s, s, ink); });
    var has = {};
    b.forEach(function (q) { has[q[0] + "," + q[1]] = 1; });
    g.fillStyle = ink;
    b.forEach(function (q) {
      [[1, 1], [-1, 1]].forEach(function (d) {
        var x2 = q[0] + d[0], y2 = q[1] + d[1];
        if (!has[x2 + "," + y2] || has[x2 + "," + q[1]] || has[q[0] + "," + y2]) return;
        var cx = ox + Math.max(q[0], x2) * s, cy = oy + y2 * s, r = s * 0.3;
        g.beginPath();
        g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy);
        g.closePath(); g.fill();
      });
    });
  }
  function extent(b) {
    return { w: 1 + Math.max.apply(null, b.map(function (c) { return c[0]; })), h: 1 + Math.max.apply(null, b.map(function (c) { return c[1]; })) };
  }

  var FLASH_MS = 320;

  // opts: load(key, fallback), save(key, value), fmtDate(ms)
  function mount(container, opts) {
    opts = opts || {};
    var BEST = "best:blockism";
    var game = new Game(), active = false, colors = {}, cell = 44, mini = 22;
    var drag = null, flash = null, bestSaved = false;

    var wrap = el("div", "blk");
    var bar = el("div", "mine-bar blk-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var scoreEl = stat("Score");
    var streakEl = stat("Streak");
    var newBtn = el("button", "ghost-btn", "New game");
    newBtn.type = "button";
    var tools = el("div", "mine-tools");
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "blk-field");
    var canvas = el("canvas", "blk-canvas");
    canvas.setAttribute("aria-label", "Blockism board, 8 by 8");
    field.appendChild(canvas);
    var note = el("div", "mine-note");
    note.setAttribute("aria-live", "polite");
    var noteText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "Play again");
    againBtn.type = "button";
    note.appendChild(el("p", "tet-over-title", "No room left"));
    note.appendChild(noteText);
    note.appendChild(againBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);

    var tray = el("div", "blk-tray");
    var slots = [0, 1, 2].map(function (i) {
      var c = el("canvas", "blk-slot");
      c.setAttribute("data-slot", i);
      tray.appendChild(c);
      return c;
    });
    wrap.appendChild(tray);
    var bestEl = el("p", "mine-best");
    wrap.appendChild(bestEl);
    wrap.appendChild(el("p", "mine-help", "Drag a piece onto the board. Fill a row or column to clear it. The game ends when none of your pieces fit."));
    container.appendChild(wrap);

    var floatC = el("canvas", "blk-float");
    floatC.hidden = true;
    document.body.appendChild(floatC);

    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), a: css("--mine-a"), b: css("--mine-b") };
    }
    function size() {
      // the board and the tray of pieces (2.5 squares tall) both fit on screen
      var phone = root.innerWidth < 760;
      var w = Math.min(container.clientWidth || 600, 520);
      var h = root.innerHeight - (phone ? 250 : 350);
      cell = Math.max(30, Math.floor(Math.min(w / N, Math.max(h, 300) / (N + 2.6))));
      fit(canvas, cell * N, cell * N);
      mini = Math.max(12, Math.floor(Math.min(cell * 0.5, (w - 40) / 15)));
      slots.forEach(function (c) { fit(c, mini * 5, mini * 5); });
      draw();
    }

    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestEl.textContent = b ? "Best " + num(b.score) + (opts.fmtDate && b.date ? ", " + opts.fmtDate(b.date) : "") : "No best score yet";
    }

    // where a dragged piece would land, if it fits
    function landing() {
      if (!drag || drag.x == null) return null;
      var b = game.hand[drag.slot];
      if (!b || !game.fits(b, drag.x, drag.y)) return null;
      return game.cellsOf(b, drag.x, drag.y);
    }

    function draw() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), px = cell * N;
      g.clearRect(0, 0, px, px);
      var land = landing(), lines = land ? game.fullLines(land) : null;
      var mark = {};
      if (lines) {
        lines.rows.forEach(function (r) { for (var x = 0; x < N; x++) mark[r * N + x] = 1; });
        lines.cols.forEach(function (c) { for (var y = 0; y < N; y++) mark[y * N + c] = 1; });
      }
      var flashOn = flash && Math.floor((performance.now() - flash.t) / (FLASH_MS / 4)) % 2 === 0;
      for (var i = 0; i < N * N; i++) {
        var x = i % N, y = (i - x) / N;
        // empty squares: a quiet checker of wells
        g.fillStyle = (x + y) % 2 ? colors.a : colors.b;
        g.globalAlpha = 0.45;
        g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        g.globalAlpha = 1;
        if (game.board[i]) block(g, x * cell, y * cell, cell, mark[i] ? colors.muted : colors.ink);
        if (flash && flash.cells[i] && flashOn) { g.fillStyle = colors.ink; g.fillRect(x * cell, y * cell, cell, cell); }
      }
      if (land) { g.save(); g.globalAlpha = 0.35; piece(g, game.hand[drag.slot], drag.x * cell, drag.y * cell, cell, colors.ink); g.restore(); }
      // lines this piece would clear: a bold outline around each
      if (lines) {
        g.strokeStyle = colors.ink; g.lineWidth = 2.5;
        lines.rows.forEach(function (r) { g.strokeRect(1.5, r * cell + 1.5, px - 3, cell - 3); });
        lines.cols.forEach(function (c) { g.strokeRect(c * cell + 1.5, 1.5, cell - 3, px - 3); });
      }
      // the hand
      slots.forEach(function (c, s) {
        var sg = c.getContext("2d"), b = game.hand[s];
        sg.clearRect(0, 0, mini * 5, mini * 5);
        if (!b || (drag && drag.slot === s)) return;
        var e = extent(b), ok = game.fitsAnywhere(b);
        var ox = (mini * 5 - e.w * mini) / 2, oy = (mini * 5 - e.h * mini) / 2;
        piece(sg, b, ox, oy, mini, ok ? colors.ink : colors.faint);
      });
      scoreEl.textContent = num(game.score);
      streakEl.textContent = game.streak ? "\u00d7" + game.streak : "\u2013";
    }

    function finishIfOver() {
      if (!game.over) return;
      var b = best(), isBest = !b || game.score > b.score;
      if (isBest && game.score > 0 && opts.save) { opts.save(BEST, { score: game.score, date: new Date().toISOString() }); bestSaved = true; }
      noteText.textContent = num(game.score) + " points." + (isBest && game.score > 0 ? " New best score!" : b ? " Best: " + num(b.score) + "." : "");
      note.hidden = false;
      showBest();
      againBtn.focus({ preventScroll: true });
    }

    function newGame() {
      game.reset();
      note.hidden = true;
      flash = null;
      bestSaved = false;
      draw();
    }

    // ---------- dragging ----------
    // On touch screens the piece floats above the finger so you can see it.
    function lift(e) { return e.pointerType === "touch" ? cell * 2.2 : 0; }
    function updateDrag(e) {
      var b = game.hand[drag.slot], ext = extent(b);
      var left = e.clientX - ext.w * cell / 2, top = e.clientY - ext.h * cell / 2 - lift(e);
      floatC.style.left = left + "px";
      floatC.style.top = top + "px";
      var r = canvas.getBoundingClientRect();
      var x = Math.round((left - r.left) / cell), y = Math.round((top - r.top) / cell);
      drag.x = x; drag.y = y;
      draw();
    }
    tray.addEventListener("pointerdown", function (e) {
      var c = e.target.closest(".blk-slot");
      if (!c || game.over || flash) return;
      var s = +c.getAttribute("data-slot"), b = game.hand[s];
      if (!b) return;
      e.preventDefault();
      drag = { slot: s, x: null, y: null, id: e.pointerId };
      var ext = extent(b), fg = fit(floatC, ext.w * cell, ext.h * cell);
      piece(fg, b, 0, 0, cell, colors.ink);
      floatC.hidden = false;
      updateDrag(e);
    });
    document.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      updateDrag(e);
    }, { passive: false });
    function drop(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag;
      drag = null;
      floatC.hidden = true;
      if (d.x != null) placeAt(d.slot, d.x, d.y);
      draw();
    }
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", function (e) { if (drag && e.pointerId === drag.id) { drag = null; floatC.hidden = true; draw(); } });

    function placeAt(slot, x, y) {
      var res = game.place(slot, x, y);
      if (!res) return false;
      if (res.lines) {
        // the cleared squares flash, e-paper style, as they go
        var cells = {};
        res.cleared.forEach(function (i) { cells[i] = 1; });
        flash = { cells: cells, t: performance.now() };
        (function tick() {
          if (!flash) return;
          if (performance.now() - flash.t >= FLASH_MS) { flash = null; draw(); finishIfOver(); return; }
          draw();
          requestAnimationFrame(tick);
        })();
      } else finishIfOver();
      return true;
    }

    newBtn.addEventListener("click", newGame);
    againBtn.addEventListener("click", newGame);
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () { active = true; readColors(); size(); showBest(); },
      hide: function () { active = false; drag = null; floatC.hidden = true; },
      readColors: function () { readColors(); draw(); },
      newGame: newGame,
      place: placeAt,
      frame: canvas,
      get game() { return game; },
      best: best,
      slotCentre: function (s) { var r = slots[s].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
      cellRect: function (i) { var r = canvas.getBoundingClientRect(), x = i % N, y = (i - x) / N; return { x: r.left + x * cell, y: r.top + y * cell, size: cell }; },
    };
  }

  var api = { Game: Game, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Blockism = api;
})(typeof window !== "undefined" ? window : globalThis);
