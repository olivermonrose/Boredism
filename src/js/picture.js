/*
 * Picture (Logicism.): picture logic. The numbers beside each row and above
 * each column are the runs of filled squares in that line, in order. Fill
 * the squares to reveal a black and white picture. Every puzzle is random
 * (blobs smoothed out of noise) and has one answer you can reach by logic
 * alone, line by line: the generator only keeps grids its line solver can
 * finish, so no guessing is ever needed.
 * Records: "best:picture:<size>" { ms, date }.
 */
(function (root) {
  "use strict";
  var SIZES = [5, 10, 15];

  // ---------------------------------------------------------------- rules
  function runs(line) {
    var out = [], n = 0;
    for (var i = 0; i < line.length; i++) {
      if (line[i] === 1) n++;
      else if (n) { out.push(n); n = 0; }
    }
    if (n) out.push(n);
    return out;
  }
  function cluesOf(grid) {
    var N = grid.length, rows = [], cols = [];
    for (var r = 0; r < N; r++) rows.push(runs(grid[r]));
    for (var c = 0; c < N; c++) cols.push(runs(grid.map(function (row) { return row[c]; })));
    return { rows: rows, cols: cols };
  }

  // One line: given clues and what's known (1 filled, 0 empty, -1 unknown),
  // the squares every possible placement agrees on. null if none fits.
  function solveLine(clue, known) {
    var L = known.length, K = clue.length;
    var canFill = new Array(L).fill(false), canEmpty = new Array(L).fill(false);
    // memo[i][k]: can clues k.. be placed in squares i.. ?
    var memo = {};
    function fits(i, k) {
      var key = i * 64 + k;
      if (key in memo) return memo[key];
      var ok = false;
      if (k === K) {
        ok = true;
        for (var j = i; j < L; j++) if (known[j] === 1) { ok = false; break; }
      } else {
        // leave square i empty
        if (i < L && known[i] !== 1 && fits(i + 1, k)) ok = true;
        // or start run k at i
        var len = clue[k];
        if (!ok && i + len <= L) {
          var good = true;
          for (var a = i; a < i + len; a++) if (known[a] === 0) { good = false; break; }
          if (good && i + len < L && known[i + len] === 1) good = false;
          if (good && fits(Math.min(L, i + len + 1), k + 1)) ok = true;
          if (good && i + len === L && k + 1 === K) ok = true;
        }
      }
      memo[key] = ok;
      return ok;
    }
    // walk every placement once, marking what each square can be
    var seen = {};
    function mark(i, k) {
      var key = i * 64 + k;
      if (seen[key]) return;
      seen[key] = true;
      if (k === K) { for (var j = i; j < L; j++) canEmpty[j] = true; return; }
      if (i < L && known[i] !== 1 && fits(i + 1, k)) { canEmpty[i] = true; mark(i + 1, k); }
      var len = clue[k];
      if (i + len <= L) {
        var good = true;
        for (var a = i; a < i + len; a++) if (known[a] === 0) { good = false; break; }
        if (good && i + len < L && known[i + len] === 1) good = false;
        var rest = i + len === L ? k + 1 === K : fits(i + len + 1, k + 1);
        if (good && rest) {
          for (a = i; a < i + len; a++) canFill[a] = true;
          if (i + len < L) { canEmpty[i + len] = true; mark(i + len + 1, k + 1); }
        }
      }
    }
    if (!fits(0, 0)) return null;
    mark(0, 0);
    var out = [];
    for (var j = 0; j < L; j++) out.push(canFill[j] && !canEmpty[j] ? 1 : canEmpty[j] && !canFill[j] ? 0 : -1);
    return out;
  }
  // Line by line until nothing changes. Returns the grid (with -1 where
  // logic alone couldn't decide), or null on a contradiction.
  function solve(clues) {
    var N = clues.rows.length, g = [];
    for (var r = 0; r < N; r++) g.push(new Array(N).fill(-1));
    var changed = true;
    while (changed) {
      changed = false;
      for (r = 0; r < N; r++) {
        var res = solveLine(clues.rows[r], g[r]);
        if (!res) return null;
        for (var c = 0; c < N; c++) if (res[c] !== -1 && g[r][c] === -1) { g[r][c] = res[c]; changed = true; }
      }
      for (c = 0; c < N; c++) {
        var col = g.map(function (row) { return row[c]; });
        res = solveLine(clues.cols[c], col);
        if (!res) return null;
        for (r = 0; r < N; r++) if (res[r] !== -1 && g[r][c] === -1) { g[r][c] = res[r]; changed = true; }
      }
    }
    return g;
  }
  function solved(g) { return g.every(function (row) { return row.indexOf(-1) < 0; }); }

  // A random picture: noise, smoothed into blobs, kept only if logic alone solves it.
  function generate(N, rand) {
    rand = rand || Math.random;
    for (var tries = 0; tries < 400; tries++) {
      var g = [], r, c;
      for (r = 0; r < N; r++) { g.push([]); for (c = 0; c < N; c++) g[r].push(rand() < 0.58 ? 1 : 0); }
      // one pass of majority smoothing: blobs, not static
      var s = g.map(function (row, r) {
        return row.map(function (v, c) {
          var n = 0, t = 0;
          for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
            var rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < N && cc >= 0 && cc < N) { t++; n += g[rr][cc]; }
          }
          return n * 2 > t ? 1 : n * 2 === t ? v : 0;
        });
      });
      var filled = s.reduce(function (a, row) { return a + row.reduce(function (x, y) { return x + y; }, 0); }, 0);
      if (filled < N * N * 0.35 || filled > N * N * 0.75) continue;
      var clues = cluesOf(s), out = solve(clues);
      if (out && solved(out)) return { grid: s, clues: clues };
    }
    // a fallback that is always solvable: a filled frame and a cross
    var f = [];
    for (r = 0; r < N; r++) { f.push([]); for (c = 0; c < N; c++) f[r].push(r === 0 || c === 0 || r === N - 1 || c === N - 1 || r === c ? 1 : 0); }
    return { grid: f, clues: cluesOf(f) };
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
    var N = load("picture:size", 10);
    if (SIZES.indexOf(N) < 0) N = 10;
    var puzzle = null, marks = null, status = "playing", elapsed = 0, t0 = 0, tick = null, active = false;
    var markMode = false, cur = { r: 0, c: 0 }, stroke = null;

    var wrap = el("div", "pic");
    var K = root.ArcadeKit;
    wrap.classList.add("game");
    var bar = K.bar();
    var sizes = bar.choices("Size", "data-n", SIZES.map(function (n) { return [n, n + "\u00d7" + n]; }));
    var timeEl = bar.stat("Time", "0:00"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again once solved
    wrap.appendChild(bar.el);
    var field = el("div", "pic-field");
    var board = el("div", "pic-board");
    board.tabIndex = 0;
    board.setAttribute("data-keys", "");
    field.appendChild(board);
    wrap.appendChild(field);
    var markBtn = K.button("Mark \u2715", "When on, a tap marks a square as empty (X)");
    markBtn.setAttribute("aria-pressed", "false");
    var clearBtn = K.button("Clear");
    wrap.appendChild(K.tools([markBtn, clearBtn]));
    container.appendChild(wrap);

    var cells = [], rowClues = [], colClues = [], frameEl = null;
    function build() {
      board.textContent = "";
      board.style.setProperty("--n", N);
      board.setAttribute("aria-label", "Picture, " + N + " by " + N);
      cells = [];
      rowClues = [];
      colClues = [];
      board.appendChild(el("div", "pic-corner"));
      // the squares' own area (not the numbers), for the screen change to grow from
      frameEl = el("div", "pic-frame");
      board.appendChild(frameEl);
      for (var c = 0; c < N; c++) {
        var cc = el("div", "pic-clue pic-col");
        puzzle.clues.cols[c].forEach(function (n) { cc.appendChild(el("span", "", String(n))); });
        if (!puzzle.clues.cols[c].length) cc.appendChild(el("span", "", "0"));
        if (c % 5 === 4 && c < N - 1) cc.classList.add("pic-five");
        board.appendChild(cc);
        colClues.push(cc);
      }
      for (var r = 0; r < N; r++) {
        var rc = el("div", "pic-clue pic-row");
        puzzle.clues.rows[r].forEach(function (n) { rc.appendChild(el("span", "", String(n))); });
        if (!puzzle.clues.rows[r].length) rc.appendChild(el("span", "", "0"));
        board.appendChild(rc);
        rowClues.push(rc);
        var row = [];
        for (c = 0; c < N; c++) {
          var cell = el("div", "pic-cell");
          cell.setAttribute("data-r", r);
          cell.setAttribute("data-c", c);
          if (c % 5 === 4 && c < N - 1) cell.classList.add("pic-five");
          if (r % 5 === 4 && r < N - 1) cell.classList.add("pic-five-r");
          if (c === N - 1) cell.classList.add("pic-end");
          if (r === N - 1) cell.classList.add("pic-end-r");
          board.appendChild(cell);
          row.push(cell);
        }
        cells.push(row);
      }
    }
    function paint(r, c) {
      var v = marks[r][c], cell = cells[r][c];
      cell.classList.toggle("on", v === 1);
      cell.classList.toggle("x", v === 2);
      cell.classList.toggle("cur", status === "playing" && r === cur.r && c === cur.c);
    }
    function paintAll() { for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) paint(r, c); clueState(); }
    function lineOf(r, c, horiz) {
      var out = [];
      for (var i = 0; i < N; i++) out.push((horiz ? marks[r][i] : marks[i][c]) === 1 ? 1 : 0);
      return out;
    }
    // a line whose filled squares already match its numbers is crossed off
    function clueState() {
      for (var i = 0; i < N; i++) {
        rowClues[i].classList.toggle("done", runs(lineOf(i, 0, true)).join() === puzzle.clues.rows[i].join());
        colClues[i].classList.toggle("done", runs(lineOf(0, i, false)).join() === puzzle.clues.cols[i].join());
      }
    }
    function showBest() { var b = load("best:picture:" + N, null); bestStat.textContent = b ? clock(b.ms) : "\u2013"; }
    function markSizes() {
      sizes.querySelectorAll(".link-size").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-n") === N)); });
    }
    function size() {
      var room = K.room(field), w = room.w, h = room.h;
      // the number areas are as big as the longest row and column need, in squares
      var most = function (lines) { return Math.max(1, Math.max.apply(null, lines.map(function (l) { return l.length; }))); };
      var digits = puzzle.clues.rows.some(function (l) { return l.some(function (n) { return n > 9; }); }) ? .35 : 0;
      var clueW = most(puzzle.clues.rows) * .78 + .55 + digits, clueH = most(puzzle.clues.cols) * .62 + .5;
      var cell = K.snap(Math.min(w / (N + clueW), Math.max(h, 220) / (N + clueH), 52));
      cell = Math.max(15, cell);
      board.style.setProperty("--cell", cell + "px");
      board.style.setProperty("--clue", Math.round(cell * clueW) + "px");
      board.style.setProperty("--clue-h", Math.round(cell * clueH) + "px");
    }

    function run() { stop(); t0 = performance.now() - elapsed; tick = setInterval(function () { elapsed = performance.now() - t0; timeEl.textContent = clock(elapsed); }, 250); }
    function stop() { if (tick) { clearInterval(tick); tick = null; } }

    // each size keeps its own puzzle, so changing size never loses one
    var kept = {};
    function going() { return !!puzzle && status === "playing" && marks.some(function (r) { return r.some(Boolean); }); }
    function keepGame() {
      if (tick) elapsed = performance.now() - t0;
      if (going()) kept[N] = { grid: puzzle.grid, clues: puzzle.clues, marks: marks, elapsed: Math.round(elapsed) };
      else if (puzzle) delete kept[N];
    }
    function newPuzzle(n, saved) {
      stop();
      if (n) { N = n; save("picture:size", N); }
      puzzle = saved ? { grid: saved.grid, clues: saved.clues } : generate(N);
      marks = saved ? saved.marks : puzzle.grid.map(function (row) { return row.map(function () { return 0; }); });
      status = "playing";
      elapsed = saved ? saved.elapsed : 0;
      cur = { r: 0, c: 0 };
      bestLabel.textContent = "Best";
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again");
      build();
      size();
      paintAll();
      markSizes();
      showBest();
      timeEl.textContent = clock(elapsed); // the clock waits for the first square
      if (active && elapsed) run();
    }
    function isSolved() {
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if ((marks[r][c] === 1) !== (puzzle.grid[r][c] === 1)) return false;
      return true;
    }
    function set(r, c, v) {
      if (status !== "playing" || marks[r][c] === v) return;
      if (!tick) run();
      marks[r][c] = v;
      paint(r, c);
      if (v) K.sfx.move(); else K.sfx.undo();
    }
    function after() {
      clueState();
      if (status === "playing" && isSolved()) win();
    }
    function win() {
      status = "won";
      stop();
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (marks[r][c] === 2) marks[r][c] = 0;
      paintAll();
      var b = load("best:picture:" + N, null), isBest = !b || elapsed < b.ms;
      if (isBest) save("best:picture:" + N, { ms: Math.round(elapsed), date: Date.now() });
      showBest();
      // no box over the finished picture: the stat row says it instead
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      K.finish(frameEl, true, "Solved");
      if (isBest && opts.onRecord) opts.onRecord();
      // the lines between the squares go, and the picture hops into place from its corner out
      board.classList.add("pic-won");
      for (r = 0; r < N; r++) for (c = 0; c < N; c++) if (marks[r][c] === 1 && cells[r][c].animate) cells[r][c].animate([{ transform: "scale(1)" }, { transform: "scale(.72)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 360, delay: (r + c) * (240 / N), easing: "ease-in-out" });
      newBtn.focus({ preventScroll: true });
    }

    // a stroke: the first square decides (fill, mark or clear), dragging repeats it
    function cellAt(x, y) {
      var e = document.elementFromPoint(x, y);
      return e && e.classList && e.classList.contains("pic-cell") && board.contains(e) ? e : null;
    }
    board.addEventListener("pointerdown", function (e) {
      var cell = e.target.closest && e.target.closest(".pic-cell");
      if (!cell || status !== "playing") return;
      e.preventDefault();
      var r = +cell.getAttribute("data-r"), c = +cell.getAttribute("data-c");
      var want = e.button === 2 || markMode ? 2 : 1;
      var v = marks[r][c] === want ? 0 : want;
      stroke = { v: v, from: marks[r][c], id: e.pointerId }; // a drag only changes squares like the first one
      var old = cur;
      cur = { r: r, c: c };
      paint(old.r, old.c);
      set(r, c, v);
      paint(r, c);
      try { board.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    });
    board.addEventListener("pointermove", function (e) {
      if (!stroke || e.pointerId !== stroke.id) return;
      var cell = cellAt(e.clientX, e.clientY);
      if (cell && marks[+cell.getAttribute("data-r")][+cell.getAttribute("data-c")] === stroke.from) set(+cell.getAttribute("data-r"), +cell.getAttribute("data-c"), stroke.v);
    });
    function endStroke() { if (stroke) { stroke = null; after(); } }
    board.addEventListener("pointerup", endStroke);
    board.addEventListener("pointercancel", endStroke);
    board.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    board.addEventListener("keydown", function (e) {
      if (status !== "playing") return;
      var d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      var old = cur;
      if (d) {
        e.preventDefault();
        cur = { r: (cur.r + d[0] + N) % N, c: (cur.c + d[1] + N) % N };
        paint(old.r, old.c);
        paint(cur.r, cur.c);
      } else if (e.key === " " || e.key === "Enter" || e.key === "x" || e.key === "X") {
        e.preventDefault();
        var want = e.key === "x" || e.key === "X" ? 2 : 1;
        set(cur.r, cur.c, marks[cur.r][cur.c] === want ? 0 : want);
        after();
      }
    });
    markBtn.addEventListener("click", function () {
      markMode = !markMode;
      markBtn.setAttribute("aria-pressed", String(markMode));
    });
    clearBtn.addEventListener("click", function () {
      if (!going()) return;
      marks = marks.map(function (r) { return r.map(function () { return 0; }); });
      K.sfx.undo();
      paintAll();
    });
    K.sure(newBtn, going, function () { newPuzzle(); board.focus({ preventScroll: true }); });
    sizes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size"), n = b && +b.getAttribute("data-n");
      if (!b || n === N) return;
      keepGame();
      newPuzzle(n, kept[n]);
    });
    if (opts.saved) SIZES.forEach(function (n) { var s = opts.saved[n]; if (s && s.grid && s.grid.length === n && s.marks && s.clues) kept[n] = s; });
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        if (!puzzle) newPuzzle(0, kept[N]);
        size();
        showBest();
        if (status === "playing" && elapsed) run();
      },
      snapshot: function () { keepGame(); return Object.keys(kept).length ? kept : null; },
      hide: function () { active = false; stop(); },
      readColors: function () {},
      get frame() { return frameEl || board; },
      newPuzzle: newPuzzle,
      set: function (r, c, v) { set(r, c, v); after(); },
      get puzzle() { return puzzle; },
      get marks() { return marks; },
      get status() { return status; },
      get size() { return N; },
    };
  }

  var api = { runs: runs, cluesOf: cluesOf, solveLine: solveLine, solve: solve, generate: generate, mount: mount, SIZES: SIZES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Picture = api;
})(typeof window !== "undefined" ? window : this);
