/*
 * Merge (Logicism.): slide every tile on a 4 by 4 board one way; two equal
 * tiles that meet join into one worth both, and a new 2 (sometimes a 4)
 * comes up in an empty square. Score: the sum of every joined tile. The
 * game ends when nothing can move. Arrow keys or a swipe.
 * Records: "best:merge" { score, tile, date }; a game in progress is kept
 * under "merge:game".
 */
(function (root) {
  "use strict";
  var N = 4;

  // ---------------------------------------------------------------- rules
  function Game(rand, saved) {
    this.rand = rand || Math.random;
    if (saved) {
      this.board = saved.board.slice();
      this.score = saved.score;
      this.over = !!saved.over;
    } else {
      this.board = new Array(N * N).fill(0);
      this.score = 0;
      this.over = false;
      this.spawn();
      this.spawn();
    }
  }
  Game.prototype.spawn = function () {
    var empty = [];
    for (var i = 0; i < N * N; i++) if (!this.board[i]) empty.push(i);
    if (!empty.length) return -1;
    var at = empty[Math.floor(this.rand() * empty.length)];
    this.board[at] = this.rand() < 0.9 ? 2 : 4;
    return at;
  };
  // the squares of each line, in the order tiles slide toward
  function lines(dir) {
    var out = [];
    for (var a = 0; a < N; a++) {
      var line = [];
      for (var b = 0; b < N; b++) {
        if (dir === "left") line.push(a * N + b);
        else if (dir === "right") line.push(a * N + (N - 1 - b));
        else if (dir === "up") line.push(b * N + a);
        else line.push((N - 1 - b) * N + a);
      }
      out.push(line);
    }
    return out;
  }
  // Returns { moved, gained, merged: [squares that joined], spawned }
  Game.prototype.move = function (dir) {
    if (this.over) return { moved: false };
    var self = this, moved = false, gained = 0, merged = [];
    lines(dir).forEach(function (line) {
      var vals = line.map(function (i) { return self.board[i]; }).filter(Boolean), out = [];
      for (var k = 0; k < vals.length; k++) {
        if (k + 1 < vals.length && vals[k] === vals[k + 1]) {
          out.push(vals[k] * 2);
          gained += vals[k] * 2;
          merged.push(line[out.length - 1]);
          k++;
        } else out.push(vals[k]);
      }
      while (out.length < N) out.push(0);
      line.forEach(function (i, j) {
        if (self.board[i] !== out[j]) moved = true;
        self.board[i] = out[j];
      });
    });
    if (!moved) return { moved: false };
    this.score += gained;
    var spawned = this.spawn();
    if (!this.canMove()) this.over = true;
    return { moved: true, gained: gained, merged: merged, spawned: spawned };
  };
  Game.prototype.canMove = function () {
    for (var i = 0; i < N * N; i++) {
      if (!this.board[i]) return true;
      if (i % N < N - 1 && this.board[i] === this.board[i + 1]) return true;
      if (i + N < N * N && this.board[i] === this.board[i + N]) return true;
    }
    return false;
  };
  Game.prototype.top = function () { return Math.max.apply(null, this.board); };

  // ---------------------------------------------------------------- screen
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, game = null, touch = null;

    var wrap = el("div", "merge");
    var bar = el("div", "mine-bar merge-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var scoreEl = stat("Score"), topEl = stat("Top tile"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var newBtn = el("button", "ghost-btn", "New game");
    newBtn.type = "button";
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);
    var field = el("div", "merge-field");
    var grid = el("div", "merge-grid");
    grid.tabIndex = 0;
    grid.setAttribute("aria-label", "Merge board, 4 by 4. Arrow keys slide the tiles.");
    var cells = [];
    for (var i = 0; i < N * N; i++) {
      var c = el("div", "merge-cell");
      grid.appendChild(c);
      cells.push(c);
    }
    field.appendChild(grid);
    var note = el("div", "mine-note");
    note.setAttribute("aria-live", "polite");
    var noteTitle = el("p", "tet-over-title", "No moves left");
    var noteText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "Play again");
    againBtn.type = "button";
    note.appendChild(noteTitle);
    note.appendChild(noteText);
    note.appendChild(againBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
    container.appendChild(wrap);

    function showBest() { var b = load("best:merge", null); bestStat.textContent = b ? b.score.toLocaleString("en-US") : "\u2013"; }
    function paint(res) {
      cells.forEach(function (c, i) {
        var v = game.board[i];
        c.textContent = v ? String(v) : "";
        // the tiers: small numbers outlined, bigger ones heavier, 128 up solid ink
        c.className = "merge-cell" + (v ? " t" + (v >= 128 ? "big" : v >= 16 ? "mid" : "low") + (v >= 1024 ? " wide" : "") : "");
      });
      if (res && res.moved) {
        res.merged.forEach(function (i) { cells[i].classList.add("pop"); });
        if (res.spawned >= 0) cells[res.spawned].classList.add("new");
      }
      scoreEl.textContent = game.score.toLocaleString("en-US");
      topEl.textContent = game.top();
    }
    function size() {
      var phone = root.innerWidth < 760;
      var w = Math.min(container.clientWidth || 400, 460);
      var h = root.innerHeight - (phone ? 250 : 330);
      grid.style.setProperty("--merge", Math.max(250, Math.min(w, h)) + "px");
    }
    function keep() { save("merge:game", { board: game.board, score: game.score, over: game.over }); }
    function newGame() {
      game = new Game();
      note.hidden = true;
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      keep();
      paint();
      showBest();
    }
    function finish() {
      var b = load("best:merge", null), isBest = game.score > 0 && (!b || game.score > b.score);
      if (isBest) save("best:merge", { score: game.score, tile: game.top(), date: Date.now() });
      showBest();
      noteText.textContent = game.score.toLocaleString("en-US") + " points, top tile " + game.top() + "." + (isBest ? " New best!" : b ? " Best: " + b.score.toLocaleString("en-US") + "." : "");
      // no box over the board (Oliver): the stat row and the button say it
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      newBtn.focus({ preventScroll: true });
    }
    function slide(dir) {
      if (!game || game.over) return;
      var res = game.move(dir);
      if (!res.moved) return;
      paint(res);
      keep();
      if (game.over) finish();
    }
    var KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down" };
    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      var dir = KEYS[e.key];
      if (!dir) return;
      e.preventDefault();
      slide(dir);
    });
    grid.addEventListener("pointerdown", function (e) {
      touch = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try { grid.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    });
    grid.addEventListener("pointerup", function (e) {
      if (!touch || e.pointerId !== touch.id) return;
      var dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      touch = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      slide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
    });
    grid.addEventListener("pointercancel", function () { touch = null; });
    newBtn.addEventListener("click", newGame);
    // the end box can be tapped away to see the board behind it
    note.addEventListener("click", function (e) { if (e.target !== againBtn) note.hidden = true; });
    againBtn.addEventListener("click", newGame);
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        if (!game) {
          var saved = load("merge:game", null);
          if (saved && saved.board && saved.board.length === N * N && !saved.over) { game = new Game(null, saved); paint(); showBest(); }
          else newGame();
        }
        size();
        showBest();
      },
      hide: function () { active = false; },
      readColors: function () {},
      frame: grid,
      slide: slide,
      newGame: newGame,
      load: function (board, score) { game = new Game(null, { board: board, score: score || 0 }); paint(); },
      get game() { return game; },
    };
  }

  var api = { Game: Game, mount: mount, N: N };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Merge = api;
})(typeof window !== "undefined" ? window : this);
