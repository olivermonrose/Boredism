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
    var self = this, moved = false, gained = 0, merged = [], slides = [];
    lines(dir).forEach(function (line) {
      var from = line.filter(function (i) { return self.board[i]; }), vals = from.map(function (i) { return self.board[i]; }), out = [];
      for (var k = 0; k < vals.length; k++) {
        slides.push([from[k], line[out.length]]); // where each tile goes
        if (k + 1 < vals.length && vals[k] === vals[k + 1]) {
          out.push(vals[k] * 2);
          gained += vals[k] * 2;
          merged.push(line[out.length - 1]);
          slides.push([from[k + 1], line[out.length - 1]]);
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
    return { moved: true, gained: gained, merged: merged, spawned: spawned, slides: slides };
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
    var K = root.ArcadeKit;
    wrap.classList.add("game");
    var bar = K.bar();
    var scoreEl = bar.stat("Score"), topEl = bar.stat("Top tile"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game");
    wrap.appendChild(bar.el);
    var field = el("div", "merge-field board-edge");
    var grid = el("div", "merge-grid");
    grid.tabIndex = 0;
    grid.setAttribute("aria-label", "Merge board, 4 by 4. Arrow keys slide the tiles.");
    for (var i = 0; i < N * N; i++) grid.appendChild(el("div", "merge-cell"));
    var layer = el("div", "merge-tiles"), tiles = {}; // square -> the tile on it
    grid.appendChild(layer);
    field.appendChild(grid);
    wrap.appendChild(field);
    container.appendChild(wrap);

    function showBest() { var b = load("best:merge", null); bestStat.textContent = b ? b.score.toLocaleString("en-US") : "\u2013"; }
    // the tiers: small numbers outlined, bigger ones heavier, 128 up solid ink
    function face(t, v) {
      t.firstChild.textContent = v;
      t.setAttribute("data-v", v);
      t.className = "merge-tile t" + (v >= 128 ? "big" : v >= 16 ? "mid" : "low") + (v >= 1024 ? " wide" : "");
    }
    function put(t, i) { t.style.transform = "translate(" + (i % N) * 100 + "%," + Math.floor(i / N) * 100 + "%)"; }
    function tile(i, v) {
      var t = el("div", "merge-tile");
      t.appendChild(el("span", "merge-face"));
      face(t, v);
      put(t, i);
      layer.appendChild(t);
      tiles[i] = t;
      return t;
    }
    function numbers() {
      scoreEl.textContent = game.score.toLocaleString("en-US");
      topEl.textContent = game.top();
    }
    // every tile where the board has it, at once
    function paint() {
      settle = null;
      layer.textContent = "";
      tiles = {};
      game.board.forEach(function (v, i) { if (v) tile(i, v); });
      numbers();
    }
    // slide the tiles, then join the pairs and drop in the new one
    var settle = null, settleTimer = 0, SLIDE_MS = 110;
    function animate(res) {
      if (settle) settle(); // the last move lands before the next one starts
      var next = {}, gone = [];
      res.slides.forEach(function (s) {
        var t = tiles[s[0]];
        if (!t) return;
        put(t, s[1]);
        if (next[s[1]]) gone.push(t); else next[s[1]] = t;
      });
      tiles = next;
      numbers();
      clearTimeout(settleTimer);
      settle = function () {
        settle = null;
        clearTimeout(settleTimer);
        gone.forEach(function (t) { t.remove(); });
        res.merged.forEach(function (i) { if (tiles[i]) { face(tiles[i], game.board[i]); tiles[i].classList.add("pop"); } });
        if (res.spawned >= 0 && !tiles[res.spawned]) tile(res.spawned, game.board[res.spawned]).classList.add("new");
      };
      var board = game.board.slice();
      settleTimer = setTimeout(function () { if (settle && board.join() === game.board.join()) settle(); }, SLIDE_MS);
    }
    function size() {
      var r = K.room(field);
      grid.style.setProperty("--merge", Math.floor(Math.max(250, Math.min(r.w, r.h, 540))) + "px");
    }
    function keep() { save("merge:game", { board: game.board, score: game.score, over: game.over }); }
    function newGame() {
      game = new Game();
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      keep();
      paint();
      showBest();
    }
    function finish() {
      var b = load("best:merge", null), isBest = game.score > 0 && (!b || game.score > b.score);
      if (isBest) save("best:merge", { score: game.score, tile: game.top(), date: Date.now() });
      showBest();
      // no box over the board: the stat row and the button say it
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      K.finish(field, isBest);
      if (isBest && opts.onRecord) opts.onRecord();
      newBtn.focus({ preventScroll: true });
    }
    function slide(dir) {
      if (!game || game.over) return;
      var res = game.move(dir);
      if (!res.moved) return;
      animate(res);
      if (res.merged.length) K.sfx.right(Math.min(4, Math.log2(Math.max.apply(null, res.merged.map(function (i) { return game.board[i]; }))) - 6)); else K.sfx.move();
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
      if (!game.over) K.say([0, 1, 2, 3].map(function (r) { return game.board.slice(r * N, r * N + N).map(function (v) { return v || "blank"; }).join(" "); }).join(", ")); // row by row
    });
    grid.addEventListener("pointerdown", function (e) {
      touch = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try { grid.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    });
    // the move happens as soon as the swipe is clear, not when the finger lifts
    grid.addEventListener("pointermove", function (e) {
      if (!touch || e.pointerId !== touch.id) return;
      var dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      touch = null;
      slide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
    });
    grid.addEventListener("pointerup", function () { touch = null; });
    grid.addEventListener("pointercancel", function () { touch = null; });
    K.sure(newBtn, function () { return game && !game.over && game.score > 0; }, newGame);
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
