/* Mineism: find the mines, printed on e-paper.
 *
 * The board is the medium size people know from the search-page game:
 * 18 x 14 with 52 mines (the expert density, about one square in five). The first dig is always safe and always opens an
 * area (no mines in the 3 x 3 around it). Dig a square; a number says how
 * many of the eight squares around it hide a mine. Flag the mines you've
 * worked out (right-click, long-press, or the Flag switch). Click a number
 * whose flags are all placed to open everything else around it.
 *
 * Board is the rules alone (no DOM), so it can be tested under Node.
 * mount() builds the screen in a container and runs a game in it.
 */
(function (root) {
  "use strict";

  var HIDDEN = 0, OPEN = 1, FLAG = 2;
  var MEDIUM = { cols: 18, rows: 14, mines: 52 };

  function Board(cols, rows, mines, random) {
    this.cols = cols;
    this.rows = rows;
    this.mines = mines;
    this.random = random || Math.random;
    this.reset();
  }
  Board.MEDIUM = MEDIUM;
  Board.HIDDEN = HIDDEN;
  Board.OPEN = OPEN;
  Board.FLAG = FLAG;

  Board.prototype.reset = function () {
    var n = this.cols * this.rows;
    this.mine = new Array(n).fill(false);
    this.adj = new Array(n).fill(0);
    this.state = new Array(n).fill(HIDDEN);
    this.placed = false;
    this.opened = 0;
    this.flags = 0;
    this.status = "ready"; // ready | playing | won | lost
    this.exploded = -1;
  };

  Board.prototype.index = function (x, y) { return y * this.cols + x; };
  Board.prototype.inside = function (x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; };
  Board.prototype.around = function (i) {
    var x = i % this.cols, y = (i - x) / this.cols, out = [];
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && this.inside(x + dx, y + dy)) out.push(this.index(x + dx, y + dy));
    }
    return out;
  };

  // Mines go down on the first dig, away from it and its eight neighbours.
  Board.prototype.place = function (first) {
    var keep = this.around(first).concat(first);
    var pool = [];
    for (var i = 0; i < this.mine.length; i++) if (keep.indexOf(i) < 0) pool.push(i);
    if (pool.length < this.mines) { // a tiny board: settle for the first square alone
      pool = [];
      for (i = 0; i < this.mine.length; i++) if (i !== first) pool.push(i);
    }
    for (var k = 0; k < this.mines; k++) {
      var j = k + Math.floor(this.random() * (pool.length - k));
      var t = pool[k]; pool[k] = pool[j]; pool[j] = t;
      this.mine[pool[k]] = true;
    }
    for (i = 0; i < this.mine.length; i++) {
      var self = this;
      this.adj[i] = this.around(i).filter(function (j2) { return self.mine[j2]; }).length;
    }
    this.placed = true;
    this.status = "playing";
  };

  // Dig a square. Returns the squares it opened.
  Board.prototype.dig = function (i) {
    if (this.status === "won" || this.status === "lost") return [];
    if (!this.placed) this.place(i);
    if (this.state[i] === FLAG) return [];
    if (this.state[i] === OPEN) return this.chord(i);
    if (this.mine[i]) { this.lose(i); return [i]; }
    var opened = [], stack = [i];
    while (stack.length) {
      var j = stack.pop();
      if (this.state[j] !== HIDDEN) continue;
      this.state[j] = OPEN;
      this.opened++;
      opened.push(j);
      if (this.adj[j] === 0) {
        var nb = this.around(j);
        for (var k = 0; k < nb.length; k++) if (this.state[nb[k]] === HIDDEN && !this.mine[nb[k]]) stack.push(nb[k]);
      }
    }
    this.checkWin();
    return opened;
  };

  // A number with all its flags placed opens the rest around it.
  Board.prototype.chord = function (i) {
    if (this.state[i] !== OPEN || !this.adj[i] || this.status !== "playing") return [];
    var nb = this.around(i), self = this;
    var flags = nb.filter(function (j) { return self.state[j] === FLAG; }).length;
    if (flags !== this.adj[i]) return [];
    var opened = [];
    for (var k = 0; k < nb.length && this.status === "playing"; k++) {
      if (this.state[nb[k]] === HIDDEN) opened = opened.concat(this.dig(nb[k]));
    }
    return opened;
  };

  Board.prototype.flag = function (i) {
    if (this.status === "won" || this.status === "lost" || this.state[i] === OPEN) return false;
    if (this.state[i] === FLAG) { this.state[i] = HIDDEN; this.flags--; }
    else { this.state[i] = FLAG; this.flags++; }
    return true;
  };

  Board.prototype.lose = function (i) {
    this.status = "lost";
    this.exploded = i;
  };

  Board.prototype.checkWin = function () {
    if (this.opened === this.cols * this.rows - this.mines) {
      this.status = "won";
      // the mines left are flagged for you
      for (var i = 0; i < this.mine.length; i++) if (this.mine[i] && this.state[i] !== FLAG) { this.state[i] = FLAG; this.flags++; }
    }
  };

  // ---------------------------------------------------------------- screen
  var LONG_PRESS_MS = 380;

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function clock(ms) {
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60);
    s %= 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  // opts: load(key, fallback), save(key, value), fmtDate(ms), onRecord()
  function mount(container, opts) {
    opts = opts || {};
    var BEST = "best:mineism";
    var board = new Board(MEDIUM.cols, MEDIUM.rows, MEDIUM.mines);
    var active = false;
    var cell = 34, tall = false;
    var colors = {};
    var t0 = 0, elapsed = 0, tick = null;
    var hover = -1, cursor = -1, keyed = false; // keyed: the square outline shows only once keys are used
    var flagMode = false;
    var press = null;

    var K = root.ArcadeKit;
    var wrap = el("div", "game mine"), bar = K.bar();
    var minesEl = bar.stat("Mines left"), timeEl = bar.stat("Time"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again once it's over
    wrap.appendChild(bar.el);

    var field = el("div", "mine-field board-edge");
    var canvas = el("canvas", "mine-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("data-keys", "");
    canvas.setAttribute("aria-label", "Mines board, 18 by 14, 52 mines. Arrow keys move, Space digs, F flags.");
    field.appendChild(canvas);
    wrap.appendChild(field);
    var flagBtn = K.button("Flag", "When on, a tap flags instead of digging (F)");
    flagBtn.classList.add("mine-flag");
    flagBtn.setAttribute("aria-pressed", "false");
    wrap.appendChild(K.tools([flagBtn]));
    container.appendChild(wrap);
    // squares that just changed ease in, spreading out from the one you dug
    var fresh = {}, freshEnd = 0, raf = 0;

    function readColors() {
      colors = { hues: root.ArcadeKit.hues(), ink: css("--fg"), paper: css("--bg"), wash: css("--wash"), hi: css("--hi"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), land: css("--globe-land"), flash: css("--flash-bg"), a: css("--mine-a"), b: css("--mine-b"), hover: css("--mine-hover") };
    }

    function size() {
      var r = K.room(field), w = r.w, h = r.h;
      // on a narrow screen the board stands on its side (14 wide, 18 tall), like phone versions do
      tall = w < 560 && h > w;
      var sc = tall ? board.rows : board.cols, sr = tall ? board.cols : board.rows;
      cell = Math.max(18, K.snap(Math.min(w / sc, h / sr, 40)));
      var dpr = root.devicePixelRatio || 1;
      canvas.style.width = cell * sc + "px";
      canvas.style.height = cell * sr + "px";
      canvas.width = Math.round(cell * sc * dpr);
      canvas.height = Math.round(cell * sr * dpr);
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function drawFlag(g, x, y, s, ink) {
      var px = x + s * 0.42, top = y + s * 0.22, bottom = y + s * 0.78;
      g.fillStyle = ink;
      g.fillRect(px, top, Math.max(1.5, s * 0.06), bottom - top);
      g.beginPath();
      g.moveTo(px + s * 0.05, top);
      g.lineTo(px + s * 0.36, top + s * 0.14);
      g.lineTo(px + s * 0.05, top + s * 0.28);
      g.closePath();
      g.fill();
      g.fillRect(x + s * 0.28, bottom - s * 0.02, s * 0.36, Math.max(1.5, s * 0.07));
    }
    function drawMine(g, x, y, s, ink, paper) {
      var cx = x + s / 2, cy = y + s / 2, r = s * 0.2;
      g.strokeStyle = ink;
      g.lineWidth = Math.max(1.5, s * 0.07);
      for (var a = 0; a < 4; a++) {
        var ang = a * Math.PI / 4;
        g.beginPath();
        g.moveTo(cx - Math.cos(ang) * r * 1.6, cy - Math.sin(ang) * r * 1.6);
        g.lineTo(cx + Math.cos(ang) * r * 1.6, cy + Math.sin(ang) * r * 1.6);
        g.stroke();
      }
      g.fillStyle = ink;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = paper;
      g.beginPath(); g.arc(cx - r * 0.35, cy - r * 0.35, r * 0.28, 0, Math.PI * 2); g.fill();
    }

    function draw() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d");
      var cols = board.cols, rows = board.rows, over = board.status === "won" || board.status === "lost";
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "700 " + Math.round(cell * 0.56) + "px " + css("--font");
      for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
        var i = board.index(x, y), px = (tall ? y : x) * cell, py = (tall ? x : y) * cell, odd = (x + y) % 2;
        var st = board.state[i];
        var ease = grown(i);
        if (st === OPEN) {
          // dug squares: plain paper, flat, with a fine line between them
          g.fillStyle = colors.paper;
          g.fillRect(px, py, cell, cell);
          g.fillStyle = colors.rule;
          g.fillRect(px + cell - 1, py, 1, cell);
          g.fillRect(px, py + cell - 1, cell, 1);
          if (board.adj[i]) {
            g.fillStyle = colors.hues[(board.adj[i] - 1) % 7];
            g.fillText(String(board.adj[i]), px + cell / 2, py + cell / 2 + 1);
          }
          if (ease < 1) { // the cover lifts off
            g.globalAlpha = 1 - ease;
            g.fillStyle = odd ? colors.b : colors.a;
            g.fillRect(px, py, cell, cell);
            g.globalAlpha = 1;
          }
        } else {
          // covered squares: a solid two-tone checker (no texture); lighter under the pointer
          g.fillStyle = i === hover && !over ? colors.hover : odd ? colors.b : colors.a;
          g.fillRect(px, py, cell, cell);
          g.globalAlpha = ease;
          if (board.status === "lost" && board.mine[i] && st !== FLAG) {
            if (i === board.exploded) { g.fillStyle = colors.ink; g.fillRect(px, py, cell, cell); drawMine(g, px, py, cell, colors.paper, colors.ink); }
            else drawMine(g, px, py, cell, colors.ink, colors.paper);
          }
          if (st === FLAG) {
            drawFlag(g, px, py, cell, colors.hues[2]);
            if (board.status === "lost" && !board.mine[i]) { // a wrong flag, crossed out
              g.strokeStyle = colors.ink;
              g.lineWidth = Math.max(1.5, cell * 0.07);
              g.beginPath(); g.moveTo(px + cell * 0.2, py + cell * 0.2); g.lineTo(px + cell * 0.8, py + cell * 0.8);
              g.moveTo(px + cell * 0.8, py + cell * 0.2); g.lineTo(px + cell * 0.2, py + cell * 0.8); g.stroke();
            }
          }
          g.globalAlpha = 1;
        }
      }
      if (keyed && cursor >= 0 && document.activeElement === canvas && !over) {
        var cx = cursor % cols, cy = (cursor - cx) / cols;
        g.strokeStyle = colors.ink;
        g.lineWidth = 2;
        if (tall) { var t = cx; cx = cy; cy = t; }
        g.strokeRect(cx * cell + 2, cy * cell + 2, cell - 4, cell - 4);
      }
      minesEl.textContent = board.mines - board.flags;
      timeEl.textContent = clock(elapsed);
    }

    // how far square i has eased in (0 to 1)
    function grown(i) {
      if (fresh[i] === undefined) return 1;
      var t = Math.max(0, Math.min(1, (performance.now() - fresh[i]) / 160));
      return t * t * (3 - 2 * t);
    }
    function spread(list, from, gap) {
      var fx = from % board.cols, fy = (from - fx) / board.cols, now = performance.now();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      list.forEach(function (i) {
        var x = i % board.cols, y = (i - x) / board.cols, d = Math.sqrt((x - fx) * (x - fx) + (y - fy) * (y - fy));
        fresh[i] = now + d * gap;
        freshEnd = Math.max(freshEnd, fresh[i] + 170);
      });
      if (!raf) raf = requestAnimationFrame(ease);
    }
    function ease() {
      raf = 0;
      draw();
      if (performance.now() < freshEnd) raf = requestAnimationFrame(ease);
      else fresh = {};
    }

    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? clock(b.ms) : "–";
    }

    function startClock() {
      t0 = performance.now() - elapsed;
      clearInterval(tick);
      tick = setInterval(function () { elapsed = performance.now() - t0; timeEl.textContent = clock(elapsed); }, 250);
    }
    function stopClock() { clearInterval(tick); tick = null; }

    function newGame() {
      stopClock();
      board.reset();
      elapsed = 0;
      fresh = {};
      flagMode = false;
      flagBtn.setAttribute("aria-pressed", "false");
      newBtn.textContent = "New game";
      newBtn.classList.remove("is-again");
      bestLabel.textContent = "Best";
      draw();
    }

    function finish() {
      stopClock();
      elapsed = performance.now() - t0;
      if (board.status === "won") {
        var b = best(), isBest = !b || elapsed < b.ms;
        if (isBest && opts.save) opts.save(BEST, { ms: Math.round(elapsed), date: Date.now() });
        if (isBest && opts.onRecord) opts.onRecord();
        bestLabel.textContent = isBest ? "New best" : "Best";
        showBest();
      }
      K.finish(field, board.status === "won", board.status === "won" ? "Cleared" : "You hit a mine");
      // no box over the board: the mines stay in view and the button says Play again
      newBtn.textContent = "Play again";
      newBtn.classList.add("is-again");
      draw();
    }

    function dig(i) {
      var was = board.status;
      if (was === "won" || was === "lost") return;
      var before = board.state.slice();
      board.dig(i);
      var opened = [];
      for (var k = 0; k < board.state.length; k++) if (board.state[k] === OPEN && before[k] !== OPEN) opened.push(k);
      if (opened.length) {
        spread(opened, i, 16);
        if (opened.length > 1) K.sfx.clear(Math.ceil(opened.length / 12)); else K.sfx.place();
      }
      if (board.status === "lost") {
        var mines = [];
        for (k = 0; k < board.mine.length; k++) if (board.mine[k] && k !== board.exploded) mines.push(k);
        spread(mines, i, 34);
      }
      if (was === "ready" && board.status !== "ready") startClock();
      if (board.status === "won" || board.status === "lost") finish();
      else draw();
    }
    function flag(i) {
      if (board.status === "ready") return; // nothing to flag before the first dig
      if (!board.flag(i)) return;
      K.sfx.move();
      spread([i], i, 0);
      draw();
    }

    function cellAt(e) {
      var r = canvas.getBoundingClientRect();
      var x = Math.floor((e.clientX - r.left) / cell), y = Math.floor((e.clientY - r.top) / cell);
      if (tall) { var t = x; x = y; y = t; }
      return board.inside(x, y) ? board.index(x, y) : -1;
    }

    canvas.addEventListener("pointerdown", function (e) {
      keyed = false;
      var i = cellAt(e);
      if (i < 0) return;
      if (e.button === 2) { e.preventDefault(); flag(i); return; }
      if (e.button !== 0) return;
      press = { i: i, long: false, timer: null };
      if (e.pointerType !== "mouse") {
        press.timer = setTimeout(function () {
          press.long = true;
          flag(press.i);
          if (navigator.vibrate) navigator.vibrate(15);
        }, LONG_PRESS_MS);
      }
    });
    canvas.addEventListener("pointerup", function (e) {
      if (!press) return;
      clearTimeout(press.timer);
      var i = cellAt(e), p = press;
      press = null;
      if (p.long || i !== p.i || e.button !== 0) return;
      cursor = i;
      if (flagMode && board.state[i] !== OPEN) flag(i);
      else dig(i);
    });
    canvas.addEventListener("pointercancel", function () { if (press) clearTimeout(press.timer); press = null; });
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    canvas.addEventListener("pointermove", function (e) {
      var i = e.pointerType === "mouse" ? cellAt(e) : -1;
      if (press && i !== press.i) clearTimeout(press.timer);
      if (i !== hover) { hover = i; draw(); }
    });
    canvas.addEventListener("pointerleave", function () { if (hover !== -1) { hover = -1; draw(); } });
    canvas.addEventListener("focus", function () { try { if (canvas.matches(":focus-visible")) keyed = true; } catch (err) {} if (cursor < 0) cursor = board.index(Math.floor(board.cols / 2), Math.floor(board.rows / 2)); draw(); });
    canvas.addEventListener("blur", draw);
    // what a square looks like, for screen readers
    function spoken(i) {
      var x = i % board.cols, y = (i - x) / board.cols, s = board.state[i];
      return "Row " + ((tall ? x : y) + 1) + ", column " + ((tall ? y : x) + 1) + ", " + (s === Board.FLAG ? "flagged" : s !== Board.OPEN ? "covered" : board.adj[i] || "clear");
    }
    canvas.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var x = cursor % board.cols, y = (cursor - x) / board.cols, used = true;
      var key = e.key;
      if (tall) key = { ArrowLeft: "ArrowUp", ArrowRight: "ArrowDown", ArrowUp: "ArrowLeft", ArrowDown: "ArrowRight" }[key] || key;
      switch (key) {
        case "ArrowLeft": x = Math.max(0, x - 1); break;
        case "ArrowRight": x = Math.min(board.cols - 1, x + 1); break;
        case "ArrowUp": y = Math.max(0, y - 1); break;
        case "ArrowDown": y = Math.min(board.rows - 1, y + 1); break;
        case " ": case "Enter": dig(cursor); break;
        case "f": case "F": flag(cursor); break;
        default: used = false;
      }
      if (used) {
        keyed = true; e.preventDefault(); cursor = board.index(x, y); draw();
        if (board.status !== "won" && board.status !== "lost") K.say(spoken(cursor));
      }
    });
    flagBtn.addEventListener("click", function () {
      flagMode = !flagMode;
      flagBtn.setAttribute("aria-pressed", String(flagMode));
    });
    newBtn.addEventListener("click", newGame);
    root.addEventListener("resize", function () { if (active) size(); });
    var s = opts.saved;
    if (s && s.state && s.state.length === board.state.length && s.mine.length === board.mine.length) {
      s.mine.forEach(function (v, i) { board.mine[i] = v; });
      s.adj.forEach(function (v, i) { board.adj[i] = v; });
      s.state.forEach(function (v, i) { board.state[i] = v; });
      board.flags = s.flags; board.opened = s.opened; board.placed = true; board.status = "playing"; elapsed = s.elapsed;
    }

    return {
      show: function () { active = true; readColors(); size(); showBest(); if (board.status === "playing" && !tick) startClock(); },
      hide: function () { active = false; if (board.status === "playing") { elapsed = performance.now() - t0; stopClock(); } },
      // a game in progress, to pick up later
      snapshot: function () {
        if (board.status !== "playing") return null;
        return { mine: Array.from(board.mine), adj: Array.from(board.adj), state: Array.from(board.state), flags: board.flags, opened: board.opened, elapsed: Math.round(tick ? performance.now() - t0 : elapsed) };
      },
      readColors: function () { readColors(); draw(); },
      newGame: newGame,
      dig: dig,
      flag: flag,
      frame: canvas,
      get board() { return board; },
      get elapsed() { return elapsed; },
      cellCentre: function (i) {
        var r = canvas.getBoundingClientRect(), x = i % board.cols, y = (i - x) / board.cols;
        if (tall) { var t = x; x = y; y = t; }
        return { x: r.left + (x + 0.5) * cell, y: r.top + (y + 0.5) * cell };
      },
      best: best,
    };
  }

  var api = { Board: Board, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Mineism = api;
})(typeof window !== "undefined" ? window : this);
