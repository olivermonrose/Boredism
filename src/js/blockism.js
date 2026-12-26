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
    this.lines = 0; // rows and columns cleared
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
    var h = hue(blocks);
    cells.forEach(function (i) { self.board[i] = h; });
    this.score += cells.length;
    this.placed++;
    var full = this.fullLines(), lines = full.rows.length + full.cols.length, cleared = [];
    if (lines) {
      this.lines += lines;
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
  // which of the seven hues a shape has: 1 to 7, the same for every copy of it
  function hue(b) {
    var e = extent(b);
    return (b.length * 3 + e.w * 2 + e.h) % 7 + 1;
  }
  function block(g, x, y, s, ink) {
    var gap = Math.max(1, Math.round(s / 14));
    g.fillStyle = ink;
    g.fillRect(x + gap, y + gap, s - 2 * gap, s - 2 * gap);
  }
  function piece(g, b, ox, oy, s, ink) {
    b.forEach(function (q) { block(g, ox + q[0] * s, oy + q[1] * s, s, ink); });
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

    var K = root.ArcadeKit;
    var wrap = el("div", "game blk"), bar = K.bar();
    var scoreEl = bar.stat("Score"), streakEl = bar.stat("Streak"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again at the end
    wrap.appendChild(bar.el);

    var field = el("div", "blk-field board-edge");
    var canvas = el("canvas", "blk-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("data-keys", "");
    canvas.setAttribute("aria-label", "Blocks board, 8 by 8. Press 1, 2 or 3 to pick up a piece, the arrow keys to move it and Enter to place it.");
    field.appendChild(canvas);
    wrap.appendChild(field);

    var tray = el("div", "blk-tray");
    var slots = [0, 1, 2].map(function (i) {
      var c = el("canvas", "blk-slot");
      c.setAttribute("data-slot", i);
      c.setAttribute("aria-hidden", "true"); // the board's keys 1, 2 and 3 read them out
      tray.appendChild(c);
      return c;
    });
    wrap.appendChild(tray);
    container.appendChild(wrap);

    var floatC = el("canvas", "blk-float");
    floatC.hidden = true;
    floatC.setAttribute("aria-hidden", "true");
    document.body.appendChild(floatC);

    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), a: css("--mine-a"), b: css("--mine-b"), hues: root.ArcadeKit.hues() };
    }
    function size() {
      // the board and the tray of pieces (2.5 squares tall) both fit on screen
      var r = K.room(field), h = r.h + tray.offsetHeight;
      cell = Math.max(28, K.snap(Math.min(r.w / N, 560 / N, Math.max(h, 300) / (N + 2.6))));
      fit(canvas, cell * N, cell * N);
      mini = Math.max(11, K.snap(Math.min(cell * 0.5, (cell * N - 24) / 15)));
      slots.forEach(function (c) { fit(c, mini * 5, mini * 5); });
      draw();
    }

    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? num(b.score) : "\u2013";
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
      var flashA = flash ? Math.max(0, 1 - (performance.now() - flash.t) / FLASH_MS) : 0; // cleared squares fade out smoothly
      for (var i = 0; i < N * N; i++) {
        var x = i % N, y = (i - x) / N;
        // empty squares: a quiet checker of wells
        g.fillStyle = (x + y) % 2 ? colors.a : colors.b;
        g.globalAlpha = 0.45;
        g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        g.globalAlpha = 1;
        if (game.board[i]) block(g, x * cell, y * cell, cell, mark[i] ? colors.muted : colors.hues[game.board[i] - 1]);
        if (flash && flash.cells[i] && flashA > 0) { g.globalAlpha = flashA; g.fillStyle = colors.ink; g.fillRect(x * cell, y * cell, cell, cell); g.globalAlpha = 1; }
      }
      if (!land && drag && drag.id === "keys") { // held over squares it can't go on: an outline
        g.strokeStyle = colors.ink; g.lineWidth = 2;
        game.hand[drag.slot].forEach(function (c) { g.strokeRect((drag.x + c[0]) * cell + 5, (drag.y + c[1]) * cell + 5, cell - 10, cell - 10); });
      }
      if (land) { g.save(); g.globalAlpha = 0.35; piece(g, game.hand[drag.slot], drag.x * cell, drag.y * cell, cell, colors.hues[hue(game.hand[drag.slot]) - 1]); g.restore(); }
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
        piece(sg, b, ox, oy, mini, ok ? colors.hues[hue(b) - 1] : colors.faint);
      });
      scoreEl.textContent = num(game.score);
      streakEl.textContent = game.streak ? "\u00d7" + game.streak : "\u2013";
    }

    var ended = false; // once per game, however many lines are still fading
    function finishIfOver() {
      if (!game.over || ended) return;
      ended = true;
      var b = best(), isBest = !b || game.score > b.score;
      if (isBest && game.score > 0 && opts.save) { opts.save(BEST, { score: game.score, date: new Date().toISOString() }); bestSaved = true; }
      // no box over the board: the stat row and the button say it
      bestLabel.textContent = isBest && game.score > 0 ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      showBest();
      K.finish(field, isBest && game.score > 0);
      if (isBest && game.score > 0 && opts.onRecord) opts.onRecord();
      newBtn.focus({ preventScroll: true });
    }

    function newGame() {
      game.reset();
      ended = false;
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      flash = null;
      bestSaved = false;
      dealt();
      draw();
    }

    // a fresh hand pops in, one piece after the other
    function dealt() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      slots.forEach(function (c, i) { if (c.animate) c.animate([{ transform: "scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, delay: i * 50, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" }); });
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
      if (!c || game.over || flash || drag) return;
      var s = +c.getAttribute("data-slot"), b = game.hand[s];
      if (!b) return;
      e.preventDefault();
      drag = { slot: s, x: null, y: null, id: e.pointerId };
      var ext = extent(b), fg = fit(floatC, ext.w * cell, ext.h * cell);
      piece(fg, b, 0, 0, cell, colors.hues[hue(b) - 1]);
      floatC.hidden = false;
      floatC.getAnimations().forEach(function (a) { a.cancel(); });
      floatC.animate([{ transform: "scale(" + mini / cell + ")" }, { transform: "none" }], { duration: 130, easing: "cubic-bezier(.2,.7,.3,1)" });
      K.sfx.move();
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
      if (d.x != null && game.fits(game.hand[d.slot], d.x, d.y)) {
        drag = null;
        floatC.hidden = true;
        placeAt(d.slot, d.x, d.y);
        draw();
        return;
      }
      // no room there: the piece glides back to its place in the hand
      var a = floatC.getBoundingClientRect(), b = slots[d.slot].getBoundingClientRect();
      d.id = -1;
      floatC.animate([{ transform: "none" }, { transform: "translate(" + (b.left + b.width / 2 - a.left - a.width / 2) + "px," + (b.top + b.height / 2 - a.top - a.height / 2) + "px) scale(" + mini / cell + ")" }],
        { duration: 170, easing: "cubic-bezier(.25,.1,.25,1)" }).onfinish = function () { if (drag === d) { drag = null; floatC.hidden = true; draw(); } };
      d.x = null;
      draw();
    }
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", function (e) { if (drag && e.pointerId === drag.id) { drag = null; floatC.hidden = true; draw(); } });

    function placeAt(slot, x, y) {
      var res = game.place(slot, x, y);
      if (!res) return false;
      if (res.lines) K.sfx.clear(res.lines + 1); else K.sfx.place();
      if (game.hand.every(Boolean)) dealt();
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
    // with the keyboard: 1, 2, 3 pick up a piece, arrows move it, Enter sets it down, Esc puts it back
    canvas.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || game.over || flash) return;
      var held = drag && drag.id === "keys", used = true, ext = held ? extent(game.hand[drag.slot]) : null;
      if (/^[123]$/.test(e.key) && game.hand[e.key - 1] && (!drag || held)) {
        var ext2 = extent(game.hand[e.key - 1]);
        drag = { slot: e.key - 1, id: "keys", x: held ? Math.min(drag.x, N - ext2.w) : Math.floor((N - ext2.w) / 2), y: held ? Math.min(drag.y, N - ext2.h) : Math.floor((N - ext2.h) / 2) };
      } else if (held && e.key === "ArrowLeft") drag.x = Math.max(0, drag.x - 1);
      else if (held && e.key === "ArrowRight") drag.x = Math.min(N - ext.w, drag.x + 1);
      else if (held && e.key === "ArrowUp") drag.y = Math.max(0, drag.y - 1);
      else if (held && e.key === "ArrowDown") drag.y = Math.min(N - ext.h, drag.y + 1);
      else if (held && e.key === "Escape") drag = null;
      else if (held && (e.key === "Enter" || e.key === " ")) {
        var d = drag;
        if (game.fits(game.hand[d.slot], d.x, d.y)) { drag = null; placeAt(d.slot, d.x, d.y); } else K.sfx.wrong();
      } else used = false;
      if (used) {
        e.preventDefault(); draw();
        if (!drag) K.say("Score " + game.score);
        else K.say("Piece of " + game.hand[drag.slot].length + ", row " + (drag.y + 1) + ", column " + (drag.x + 1) + (game.fits(game.hand[drag.slot], drag.x, drag.y) ? ", fits" : ""));
      }
    });
    canvas.addEventListener("blur", function () { if (drag && drag.id === "keys") { drag = null; draw(); } });
    root.addEventListener("resize", function () { if (active) size(); });

    var s = opts.saved;
    if (s && s.board && s.board.length === N * N && s.hand && s.hand.some(Boolean)) {
      s.board.forEach(function (v, i) { game.board[i] = v; });
      game.hand = s.hand; game.score = s.score; game.streak = s.streak; game.sinceClear = s.sinceClear; game.lines = s.lines; game.placed = s.placed;
    }

    return {
      snapshot: function () {
        if (game.over || !game.placed) return null;
        return { board: Array.from(game.board), hand: game.hand, score: game.score, streak: game.streak, sinceClear: game.sinceClear, lines: game.lines, placed: game.placed };
      },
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
