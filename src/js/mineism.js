/* Mineism: find the mines, printed on e-paper.
 *
 * The board is the medium size people know from the search-page game:
 * 18 x 14 with 40 mines. The first dig is always safe and always opens an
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
  var MEDIUM = { cols: 18, rows: 14, mines: 40 };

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
    var dotPattern = null;
    // Covered squares are printed grey the e-paper way: a fine dot screen.
    function dots(g) {
      if (dotPattern) return dotPattern;
      var dpr = root.devicePixelRatio || 1, n = Math.round(4 * dpr);
      var c = document.createElement("canvas");
      c.width = c.height = n;
      var x = c.getContext("2d");
      x.fillStyle = colors.dots;
      x.beginPath(); x.arc(n / 4, n / 4, 0.85 * dpr, 0, Math.PI * 2); x.arc(n * 3 / 4, n * 3 / 4, 0.85 * dpr, 0, Math.PI * 2); x.fill();
      dotPattern = g.createPattern(c, "repeat");
      if (dotPattern.setTransform && root.DOMMatrix) dotPattern.setTransform(new DOMMatrix().scale(1 / dpr));
      return dotPattern;
    }

    var wrap = el("div", "mine");
    var bar = el("div", "mine-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var minesEl = stat("Mines left");
    var timeEl = stat("Time");
    var tools = el("div", "mine-tools");
    var flagBtn = el("button", "ghost-btn mine-flag", "Flag");
    flagBtn.type = "button";
    flagBtn.setAttribute("aria-pressed", "false");
    flagBtn.title = "When on, a click flags instead of digging (F)";
    var newBtn = el("button", "ghost-btn", "New game");
    newBtn.type = "button";
    tools.appendChild(flagBtn);
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "mine-field");
    var canvas = el("canvas", "mine-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Mineism board, 18 by 14, 40 mines. Arrow keys move, Space digs, F flags.");
    field.appendChild(canvas);
    var note = el("div", "mine-note");
    note.setAttribute("aria-live", "polite");
    var noteText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "Play again");
    againBtn.type = "button";
    note.appendChild(noteText);
    note.appendChild(againBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
    var help = el("p", "mine-help", "Click to dig. Right-click, long-press or switch on Flag to mark a mine. Click a number to open the squares around it once its mines are flagged.");
    wrap.appendChild(help);
    var bestEl = el("p", "mine-best");
    wrap.appendChild(bestEl);
    container.appendChild(wrap);

    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), wash: css("--wash"), hi: css("--hi"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), land: css("--globe-land"), flash: css("--flash-bg"), dots: css("--globe-dots") };
      dotPattern = null;
    }

    function size() {
      var w = Math.min(container.clientWidth || 900, 980);
      var h = root.innerHeight - 340;
      // on a narrow screen the board stands on its side (14 wide, 18 tall), like phone versions do
      tall = w < 560 && h > w;
      var sc = tall ? board.rows : board.cols, sr = tall ? board.cols : board.rows;
      cell = Math.max(18, Math.floor(Math.min(w / sc, h / sr, 44)));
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
        if (st === OPEN) {
          // dug squares: paper, in a faint checker
          g.fillStyle = odd ? colors.land : colors.paper;
          g.fillRect(px, py, cell, cell);
          if (board.adj[i]) {
            g.fillStyle = colors.ink;
            g.fillText(String(board.adj[i]), px + cell / 2, py + cell / 2 + 1);
          }
        } else {
          // covered squares: a dot screen over grey, in a checker; lighter under the pointer
          g.fillStyle = odd ? colors.hi : colors.wash;
          g.fillRect(px, py, cell, cell);
          if (!(i === hover && !over)) { g.fillStyle = dots(g); g.fillRect(px, py, cell, cell); }
          if (board.status === "lost" && board.mine[i] && st !== FLAG) {
            if (i === board.exploded) { g.fillStyle = colors.ink; g.fillRect(px, py, cell, cell); drawMine(g, px, py, cell, colors.paper, colors.ink); }
            else drawMine(g, px, py, cell, colors.ink, colors.paper);
          }
          if (st === FLAG) {
            drawFlag(g, px, py, cell, colors.ink);
            if (board.status === "lost" && !board.mine[i]) { // a wrong flag, crossed out
              g.strokeStyle = colors.ink;
              g.lineWidth = Math.max(1.5, cell * 0.07);
              g.beginPath(); g.moveTo(px + cell * 0.2, py + cell * 0.2); g.lineTo(px + cell * 0.8, py + cell * 0.8);
              g.moveTo(px + cell * 0.8, py + cell * 0.2); g.lineTo(px + cell * 0.2, py + cell * 0.8); g.stroke();
            }
          }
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

    function best() { return opts.load ? opts.load(BEST, null) : null; }
    function showBest() {
      var b = best();
      bestEl.textContent = b ? "Best time " + clock(b.ms) + (opts.fmtDate && b.date ? ", " + opts.fmtDate(b.date) : "") : "No best time yet";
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
      note.hidden = true;
      draw();
    }

    function finish() {
      stopClock();
      elapsed = performance.now() - t0;
      if (board.status === "won") {
        var b = best(), isBest = !b || elapsed < b.ms;
        if (isBest && opts.save) opts.save(BEST, { ms: Math.round(elapsed), date: Date.now() });
        noteText.textContent = "Cleared in " + clock(elapsed) + "." + (isBest ? " New best time!" : " Best: " + clock(b.ms) + ".");
        if (isBest && opts.onRecord) opts.onRecord();
        showBest();
      } else {
        var right = 0;
        for (var i = 0; i < board.mine.length; i++) if (board.mine[i] && board.state[i] === FLAG) right++;
        noteText.textContent = "You hit a mine. " + right + " of " + board.mines + " mines flagged.";
      }
      againBtn.textContent = board.status === "won" ? "Play again" : "Try again";
      note.hidden = false;
      draw();
    }

    function dig(i) {
      var was = board.status;
      if (was === "won" || was === "lost") return;
      board.dig(i);
      if (was === "ready" && board.status !== "ready") startClock();
      if (board.status === "won" || board.status === "lost") finish();
      else draw();
    }
    function flag(i) {
      if (board.status === "ready") return; // nothing to flag before the first dig
      if (board.flag(i)) draw();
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
      if (used) { keyed = true; e.preventDefault(); cursor = board.index(x, y); draw(); }
    });
    flagBtn.addEventListener("click", function () {
      flagMode = !flagMode;
      flagBtn.setAttribute("aria-pressed", String(flagMode));
    });
    newBtn.addEventListener("click", newGame);
    againBtn.addEventListener("click", function () { newGame(); canvas.focus({ preventScroll: true }); });
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () { active = true; readColors(); size(); showBest(); if (board.status === "playing" && !tick) startClock(); },
      hide: function () { active = false; if (board.status === "playing") { elapsed = performance.now() - t0; stopClock(); } },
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
