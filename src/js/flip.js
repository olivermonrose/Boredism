/*
 * Flip (Logicism.): tapping a square flips it and the squares beside it
 * (up, down, left, right). Clear the board. Every board is made by
 * pressing random squares on a clear one, so it can always be cleared;
 * Par is the fewest presses that clear it (worked out by elimination
 * over the two-state squares, trying every free choice).
 * Records: "best:flip" { ms, date } (fastest clear).
 */
(function (root) {
  "use strict";
  var N = 5;

  // ---------------------------------------------------------------- rules
  function press(board, i, n) {
    n = n || N;
    var r = Math.floor(i / n), c = i % n;
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      var rr = r + d[0], cc = c + d[1];
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) board[rr * n + cc] ^= 1;
    });
    return board;
  }
  // The fewest presses that clear the board (each square pressed at most
  // once; order doesn't matter). Gaussian elimination over GF(2), then
  // every combination of the free variables.
  function par(board, n) {
    n = n || N;
    var M = n * n, rows = [];
    for (var i = 0; i < M; i++) {
      var row = new Array(M + 1).fill(0);
      var r = Math.floor(i / n), c = i % n;
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var rr = r + d[0], cc = c + d[1];
        if (rr >= 0 && rr < n && cc >= 0 && cc < n) row[rr * n + cc] = 1;
      });
      row[M] = board[i];
      rows.push(row);
    }
    var where = new Array(M).fill(-1), at = 0;
    for (var col = 0; col < M && at < M; col++) {
      var p = -1;
      for (var k = at; k < M; k++) if (rows[k][col]) { p = k; break; }
      if (p < 0) continue;
      var t = rows[p]; rows[p] = rows[at]; rows[at] = t;
      for (k = 0; k < M; k++) if (k !== at && rows[k][col]) for (var j = col; j <= M; j++) rows[k][j] ^= rows[at][j];
      where[col] = at++;
    }
    for (k = at; k < M; k++) if (rows[k][M]) return -1; // can't be cleared
    var free = [];
    for (col = 0; col < M; col++) if (where[col] < 0) free.push(col);
    var bestCount = Infinity;
    for (var mask = 0; mask < (1 << free.length); mask++) {
      var x = new Array(M).fill(0);
      free.forEach(function (f, b) { x[f] = (mask >> b) & 1; });
      for (col = M - 1; col >= 0; col--) {
        if (where[col] < 0) continue;
        var row2 = rows[where[col]], v = row2[M];
        for (j = col + 1; j < M; j++) if (row2[j]) v ^= x[j];
        x[col] = v;
      }
      var count = x.reduce(function (a, b) { return a + b; }, 0);
      if (count < bestCount) bestCount = count;
    }
    return bestCount;
  }
  function generate(rand) {
    rand = rand || Math.random;
    for (;;) {
      var b = new Array(N * N).fill(0);
      var presses = 8 + Math.floor(rand() * 6);
      for (var k = 0; k < presses; k++) press(b, Math.floor(rand() * N * N));
      var p = par(b);
      if (p >= 6) return { board: b, par: p };
    }
  }

  // ---------------------------------------------------------------- screen
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function clock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60);
    s %= 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var game = null, moves = 0, status = "playing", elapsed = 0, t0 = 0, tick = null, active = false, started = false;

    var wrap = el("div", "flip");
    var bar = el("div", "mine-bar flip-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var movesEl = stat("Moves"), parEl = stat("Par"), timeEl = stat("Time"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var newBtn = el("button", "ghost-btn", "New game"); // Play again once cleared
    newBtn.type = "button";
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);
    var field = el("div", "flip-field");
    var grid = el("div", "flip-grid");
    grid.setAttribute("role", "grid");
    grid.setAttribute("aria-label", "Flip, 5 by 5");
    var cells = [];
    for (var i = 0; i < N * N; i++) {
      var b = el("button", "flip-cell");
      b.type = "button";
      b.setAttribute("data-i", i);
      b.setAttribute("aria-label", "Row " + (Math.floor(i / N) + 1) + ", column " + (i % N + 1));
      grid.appendChild(b);
      cells.push(b);
    }
    field.appendChild(grid);
    var note = el("div", "mine-note");
    note.setAttribute("aria-live", "polite");
    var noteText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "New board");
    againBtn.type = "button";
    note.appendChild(noteText);
    note.appendChild(againBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
    container.appendChild(wrap);

    function paint() {
      cells.forEach(function (c, i) {
        c.classList.toggle("on", game.board[i] === 1);
        c.setAttribute("aria-pressed", String(game.board[i] === 1));
      });
      movesEl.textContent = moves;
      parEl.textContent = game.par;
    }
    function showBest() { var b = load("best:flip", null); bestStat.textContent = b ? clock(b.ms) : "\u2013"; }
    function size() {
      var phone = root.innerWidth < 760;
      var w = Math.min(container.clientWidth || 400, 440);
      var h = root.innerHeight - (phone ? 260 : 340);
      grid.style.setProperty("--flip", Math.max(240, Math.min(w, h)) + "px");
    }
    function run() { stop(); t0 = performance.now() - elapsed; tick = setInterval(function () { elapsed = performance.now() - t0; timeEl.textContent = clock(elapsed); }, 250); }
    function stop() { if (tick) { clearInterval(tick); tick = null; } }
    function newBoard() {
      game = generate();
      moves = 0;
      status = "playing";
      elapsed = 0;
      started = false;
      stop();
      timeEl.textContent = "0:00";
      note.hidden = true;
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      paint();
      showBest();
    }
    function tap(i) {
      if (status !== "playing") return;
      if (!started) { started = true; run(); }
      press(game.board, i);
      moves++;
      paint();
      cells[i].classList.remove("hit");
      void cells[i].offsetWidth;
      cells[i].classList.add("hit");
      if (game.board.every(function (v) { return !v; })) win();
    }
    function win() {
      status = "won";
      stop();
      var b = load("best:flip", null), isBest = !b || elapsed < b.ms;
      if (isBest) save("best:flip", { ms: Math.round(elapsed), date: Date.now() });
      showBest();
      noteText.textContent = "Cleared in " + moves + " move" + (moves === 1 ? "" : "s") + (moves === game.par ? ", par!" : " (par " + game.par + ").") + (isBest ? " New best time!" : "");
      // no box over the board (Oliver): the stat row says it
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
    }
    grid.addEventListener("click", function (e) {
      var c = e.target.closest(".flip-cell");
      if (c) tap(+c.getAttribute("data-i"));
    });
    grid.addEventListener("keydown", function (e) {
      var c = e.target.closest && e.target.closest(".flip-cell");
      if (!c) return;
      var i = +c.getAttribute("data-i"), d = { ArrowUp: -N, ArrowDown: N, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d !== undefined) {
        e.preventDefault();
        var j = i + d;
        if (j >= 0 && j < N * N && !(Math.abs(d) === 1 && Math.floor(j / N) !== Math.floor(i / N))) cells[j].focus();
      }
    });
    newBtn.addEventListener("click", newBoard);
    // the end box can be tapped away to see the board behind it
    note.addEventListener("click", function (e) { if (e.target !== againBtn) note.hidden = true; });
    againBtn.addEventListener("click", newBoard);
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        if (!game) newBoard();
        size();
        showBest();
        if (status === "playing" && started) run();
      },
      hide: function () { active = false; stop(); },
      readColors: function () {},
      frame: grid,
      tap: tap,
      newBoard: newBoard,
      get game() { return game; },
      get moves() { return moves; },
      get status() { return status; },
    };
  }

  var api = { press: press, par: par, generate: generate, mount: mount, N: N };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Flip = api;
})(typeof window !== "undefined" ? window : this);
