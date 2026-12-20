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
    var bar = el("div", "mine-bar pic-bar");
    var sizes = el("div", "link-sizes");
    sizes.setAttribute("role", "group");
    sizes.setAttribute("aria-label", "Size");
    SIZES.forEach(function (n) {
      var b = el("button", "link-size", n + "\u00d7" + n);
      b.type = "button";
      b.setAttribute("data-n", n);
      sizes.appendChild(b);
    });
    bar.appendChild(sizes);
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var timeEl = stat("Time"), bestStat = stat("Best");
    var timeLabel = timeEl.nextSibling, bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var markBtn = el("button", "ghost-btn", "Mark \u2715");
    markBtn.type = "button";
    markBtn.setAttribute("aria-pressed", "false");
    markBtn.title = "When on, a tap marks a square as empty (X)";
    var newBtn = el("button", "ghost-btn", "New game"); // Play again once solved
    newBtn.type = "button";
    tools.appendChild(markBtn);
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "pic-field");
    var board = el("div", "pic-board");
    board.tabIndex = 0;
    field.appendChild(board);
    var note = el("div", "mine-note");
    note.setAttribute("aria-live", "polite");
    var noteText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "New puzzle");
    againBtn.type = "button";
    note.appendChild(noteText);
    note.appendChild(againBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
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
      var w = Math.min(container.clientWidth || 600, 640);
      var phone = root.innerWidth < 760;
      var h = root.innerHeight - (phone ? 250 : 330);
      // the number areas are as big as the longest row and column need, in squares
      var most = function (lines) { return Math.max(1, Math.max.apply(null, lines.map(function (l) { return l.length; }))); };
      var digits = puzzle.clues.rows.some(function (l) { return l.some(function (n) { return n > 9; }); }) ? .35 : 0;
      var clueW = most(puzzle.clues.rows) * .78 + .55 + digits, clueH = most(puzzle.clues.cols) * .62 + .5;
      var cell = Math.floor(Math.min(w / (N + clueW), Math.max(h, 220) / (N + clueH)));
      cell = Math.max(16, Math.min(46, cell));
      board.style.setProperty("--cell", cell + "px");
      board.style.setProperty("--clue", Math.round(cell * clueW) + "px");
      board.style.setProperty("--clue-h", Math.round(cell * clueH) + "px");
    }

    function run() { stop(); t0 = performance.now() - elapsed; tick = setInterval(function () { elapsed = performance.now() - t0; timeEl.textContent = clock(elapsed); }, 250); }
    function stop() { if (tick) { clearInterval(tick); tick = null; } }

    function newPuzzle(n) {
      if (n) { N = n; save("picture:size", N); }
      puzzle = generate(N);
      marks = puzzle.grid.map(function (row) { return row.map(function () { return 0; }); });
      status = "playing";
      elapsed = 0;
      cur = { r: 0, c: 0 };
      note.hidden = true;
      timeLabel.textContent = "Time";
      bestLabel.textContent = "Best";
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again");
      build();
      size();
      paintAll();
      markSizes();
      showBest();
      timeEl.textContent = "0:00";
      if (active) run();
    }
    function isSolved() {
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if ((marks[r][c] === 1) !== (puzzle.grid[r][c] === 1)) return false;
      return true;
    }
    function set(r, c, v) {
      if (status !== "playing" || marks[r][c] === v) return;
      marks[r][c] = v;
      paint(r, c);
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
      noteText.textContent = "Solved in " + clock(elapsed) + "." + (isBest ? " New best time!" : " Best: " + clock(b.ms) + ".");
      timeLabel.textContent = "Solved";
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      board.classList.add("pic-won");
      setTimeout(function () { board.classList.remove("pic-won"); }, 600);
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
      stroke = { v: v, id: e.pointerId };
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
      if (cell) set(+cell.getAttribute("data-r"), +cell.getAttribute("data-c"), stroke.v);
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
    newBtn.addEventListener("click", function () { newPuzzle(); });
    againBtn.addEventListener("click", function () { newPuzzle(); });
    sizes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (b) newPuzzle(+b.getAttribute("data-n"));
    });
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        if (!puzzle) newPuzzle();
        size();
        showBest();
        if (status === "playing") run();
      },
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
