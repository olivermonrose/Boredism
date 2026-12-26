/* Sudokism: a random 9x9 sudoku with one solution, in two difficulties.
 *
 * Making a puzzle: fill a random solved grid, then take clues away in pairs
 * (each clue and its mirror through the centre) for as long as the puzzle
 * keeps a single solution and stays inside the difficulty asked for.
 *
 * Difficulty is graded the way a person solves, by the hardest technique the
 * puzzle needs when you always use the easiest one that makes progress:
 *   1  singles (naked and hidden)
 *   2  locked candidates (pointing, claiming), naked and hidden pairs and
 *      triples
 *   3  X-wing, swordfish, jellyfish, XY-wing, XYZ-wing, quads
 * Anything that needs more than that (chains, guessing) is thrown away.
 *   Standard: needs level 2, no level 3 (like sudoku.com's Hard).
 *   Hard: needs level 3 (like sudoku.com's Master).
 *
 * The rules part (no DOM) can be tested under Node.
 */
(function (root) {
  "use strict";

  // ---------- the grid ----------
  var UNITS = [], UNITS_OF = [], PEERS = [];
  (function () {
    var r, c, i;
    for (r = 0; r < 9; r++) { var row = []; for (c = 0; c < 9; c++) row.push(r * 9 + c); UNITS.push(row); }
    for (c = 0; c < 9; c++) { var col = []; for (r = 0; r < 9; r++) col.push(r * 9 + c); UNITS.push(col); }
    for (var b = 0; b < 9; b++) {
      var box = [], br = Math.floor(b / 3) * 3, bc = (b % 3) * 3;
      for (i = 0; i < 9; i++) box.push((br + Math.floor(i / 3)) * 9 + bc + (i % 3));
      UNITS.push(box);
    }
    for (i = 0; i < 81; i++) UNITS_OF.push([]);
    UNITS.forEach(function (u, ui) { u.forEach(function (x) { UNITS_OF[x].push(ui); }); });
    for (i = 0; i < 81; i++) {
      var seen = {};
      UNITS_OF[i].forEach(function (ui) { UNITS[ui].forEach(function (x) { if (x !== i) seen[x] = 1; }); });
      PEERS.push(Object.keys(seen).map(Number));
    }
  })();
  var ALL = 511; // digits 1..9 as bits 0..8

  function bits(m) { var n = 0; while (m) { m &= m - 1; n++; } return n; }
  function lowBit(m) { return 31 - Math.clz32(m & -m); }
  function digitsOf(m) { var out = []; for (var d = 0; d < 9; d++) if (m & (1 << d)) out.push(d); return out; }
  function box(i) { return Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3); }

  function rng(seed) {
    if (seed === undefined) return Math.random;
    var s = seed >>> 0 || 1;
    return function () { // mulberry32
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, random) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ---------- brute force: count solutions (stops at `limit`) ----------
  // grid: 81 numbers, 0 = empty, 1..9 = digit. Returns the count; `out`, if
  // given, receives the first solution.
  function countSolutions(grid, limit, out, random) {
    var g = grid.slice(), rows = [0, 0, 0, 0, 0, 0, 0, 0, 0], cols = rows.slice(), boxes = rows.slice();
    for (var i = 0; i < 81; i++) if (g[i]) {
      var m = 1 << (g[i] - 1), r = i / 9 | 0, c = i % 9, b = box(i);
      if ((rows[r] | cols[c] | boxes[b]) & m) return 0;
      rows[r] |= m; cols[c] |= m; boxes[b] |= m;
    }
    var found = 0;
    function go() {
      var best = -1, bestMask = 0, bestN = 10;
      for (var i = 0; i < 81; i++) if (!g[i]) {
        var m = ALL & ~(rows[i / 9 | 0] | cols[i % 9] | boxes[box(i)]), n = bits(m);
        if (n < bestN) { best = i; bestMask = m; bestN = n; if (n <= 1) break; }
      }
      if (best < 0) { if (!found && out) for (var k = 0; k < 81; k++) out[k] = g[k]; found++; return found >= limit; }
      if (!bestN) return false;
      var ds = digitsOf(bestMask);
      if (random) shuffle(ds, random);
      var r = best / 9 | 0, c = best % 9, b = box(best);
      for (var j = 0; j < ds.length; j++) {
        var bit = 1 << ds[j];
        g[best] = ds[j] + 1; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
        if (go()) return true;
        rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
      }
      g[best] = 0;
      return false;
    }
    go();
    return found;
  }

  function randomSolution(random) {
    var out = new Array(81);
    countSolutions(new Array(81).fill(0), 1, out, random);
    return out;
  }

  // ---------- the human-style solver ----------
  // State: values (0 = empty) and candidate masks. Each technique either
  // makes progress (returns true) or not.
  function State(grid) {
    this.v = grid.slice();
    this.c = new Array(81);
    for (var i = 0; i < 81; i++) this.c[i] = this.v[i] ? 0 : ALL;
    for (i = 0; i < 81; i++) if (this.v[i]) this.clearPeers(i, this.v[i] - 1);
  }
  State.prototype.clearPeers = function (i, d) {
    var m = ~(1 << d), p = PEERS[i];
    for (var k = 0; k < p.length; k++) this.c[p[k]] &= m;
  };
  State.prototype.place = function (i, d) { this.v[i] = d + 1; this.c[i] = 0; this.clearPeers(i, d); };
  State.prototype.done = function () { for (var i = 0; i < 81; i++) if (!this.v[i]) return false; return true; };
  State.prototype.broken = function () { for (var i = 0; i < 81; i++) if (!this.v[i] && !this.c[i]) return true; return false; };
  // remove digit mask `m` from the cells in `cells` (skipping `keep`); true if anything changed
  State.prototype.strip = function (cells, m, keep) {
    var changed = false;
    for (var k = 0; k < cells.length; k++) {
      var x = cells[k];
      if (keep && keep.indexOf(x) >= 0) continue;
      if (this.c[x] & m) { this.c[x] &= ~m; changed = true; }
    }
    return changed;
  };

  function nakedSingle(s) {
    for (var i = 0; i < 81; i++) if (!s.v[i] && bits(s.c[i]) === 1) { s.place(i, lowBit(s.c[i])); return true; }
    return false;
  }
  function hiddenSingle(s) {
    for (var u = 0; u < 27; u++) {
      var cells = UNITS[u];
      for (var d = 0; d < 9; d++) {
        var bit = 1 << d, at = -1, n = 0;
        for (var k = 0; k < 9; k++) if (s.c[cells[k]] & bit) { at = cells[k]; n++; }
        if (n === 1) { s.place(at, d); return true; }
      }
    }
    return false;
  }
  // pointing (a box's candidates for d all in one line) and claiming (a line's all in one box)
  function locked(s) {
    for (var u = 0; u < 27; u++) {
      for (var d = 0; d < 9; d++) {
        var bit = 1 << d, where = UNITS[u].filter(function (x) { return s.c[x] & bit; });
        if (where.length < 2) continue;
        for (var v = 0; v < 27; v++) {
          if (v === u || (u < 18) === (v < 18)) continue; // a box with a line, a line with a box
          var inside = where.every(function (x) { return UNITS_OF[x].indexOf(v) >= 0; });
          if (inside && s.strip(UNITS[v], bit, where)) return true;
        }
      }
    }
    return false;
  }
  function combos(arr, k) {
    var out = [];
    (function rec(start, pick) {
      if (pick.length === k) { out.push(pick.slice()); return; }
      for (var i = start; i < arr.length; i++) { pick.push(arr[i]); rec(i + 1, pick); pick.pop(); }
    })(0, []);
    return out;
  }
  function nakedSubset(k) {
    return function (s) {
      for (var u = 0; u < 27; u++) {
        var open = UNITS[u].filter(function (x) { return !s.v[x] && bits(s.c[x]) <= k; });
        if (open.length < k) continue;
        var cs = combos(open, k);
        for (var j = 0; j < cs.length; j++) {
          var m = 0; cs[j].forEach(function (x) { m |= s.c[x]; });
          if (bits(m) === k && s.strip(UNITS[u], m, cs[j])) return true;
        }
      }
      return false;
    };
  }
  function hiddenSubset(k) {
    return function (s) {
      for (var u = 0; u < 27; u++) {
        var cells = UNITS[u], spots = [];
        for (var d = 0; d < 9; d++) {
          var w = cells.filter(function (x) { return s.c[x] & (1 << d); });
          if (w.length >= 2 && w.length <= k) spots.push({ d: d, w: w });
        }
        if (spots.length < k) continue;
        var cs = combos(spots, k);
        for (var j = 0; j < cs.length; j++) {
          var where = {}, m = 0;
          cs[j].forEach(function (p) { m |= 1 << p.d; p.w.forEach(function (x) { where[x] = 1; }); });
          var ws = Object.keys(where).map(Number);
          if (ws.length !== k) continue;
          var changed = false;
          ws.forEach(function (x) { if (s.c[x] & ~m) { s.c[x] &= m; changed = true; } });
          if (changed) return true;
        }
      }
      return false;
    };
  }
  // fish: k rows whose candidates for d sit in the same k columns (or the other way round)
  function fish(k) {
    return function (s) {
      for (var d = 0; d < 9; d++) {
        var bit = 1 << d;
        for (var dir = 0; dir < 2; dir++) {
          var base = dir ? 9 : 0, cover = dir ? 0 : 9, lines = [];
          for (var l = 0; l < 9; l++) {
            var pos = [];
            UNITS[base + l].forEach(function (x, idx) { if (s.c[x] & bit) pos.push(idx); });
            if (pos.length >= 2 && pos.length <= k) lines.push({ l: l, pos: pos });
          }
          if (lines.length < k) continue;
          var cs = combos(lines, k);
          for (var j = 0; j < cs.length; j++) {
            var set = {}, used = [];
            cs[j].forEach(function (ln) { used.push(base + ln.l); ln.pos.forEach(function (p) { set[p] = 1; }); });
            var cov = Object.keys(set).map(Number);
            if (cov.length !== k) continue;
            var keep = [];
            used.forEach(function (u) { keep = keep.concat(UNITS[u]); });
            var changed = false;
            cov.forEach(function (p) { if (s.strip(UNITS[cover + p], bit, keep)) changed = true; });
            if (changed) return true;
          }
        }
      }
      return false;
    };
  }
  function peersOfBoth(a, b) { return PEERS[a].filter(function (x) { return PEERS[b].indexOf(x) >= 0; }); }
  // XY-wing: pivot {a,b}, pincers {a,c} and {b,c} that both see the pivot: c goes from cells seeing both pincers
  function xyWing(s) {
    var two = [];
    for (var i = 0; i < 81; i++) if (!s.v[i] && bits(s.c[i]) === 2) two.push(i);
    for (var p = 0; p < two.length; p++) {
      var pv = two[p], pm = s.c[pv];
      var wings = two.filter(function (x) { return x !== pv && PEERS[pv].indexOf(x) >= 0 && bits(s.c[x] & pm) === 1; });
      for (var a = 0; a < wings.length; a++) for (var b = a + 1; b < wings.length; b++) {
        var x = wings[a], y = wings[b];
        var zx = s.c[x] & ~pm, zy = s.c[y] & ~pm;
        if (zx !== zy || (s.c[x] & pm) === (s.c[y] & pm)) continue;
        if (s.strip(peersOfBoth(x, y).filter(function (q) { return q !== pv; }), zx)) return true;
      }
    }
    return false;
  }
  // XYZ-wing: pivot {a,b,c}, pincers {a,c} and {b,c}: c goes from cells seeing all three
  function xyzWing(s) {
    for (var pv = 0; pv < 81; pv++) {
      if (s.v[pv] || bits(s.c[pv]) !== 3) continue;
      var pm = s.c[pv];
      var wings = PEERS[pv].filter(function (x) { return !s.v[x] && bits(s.c[x]) === 2 && (s.c[x] & pm) === s.c[x]; });
      for (var a = 0; a < wings.length; a++) for (var b = a + 1; b < wings.length; b++) {
        var x = wings[a], y = wings[b];
        if (s.c[x] === s.c[y]) continue;
        var z = s.c[x] & s.c[y];
        if (bits(z) !== 1) continue;
        var targets = peersOfBoth(x, y).filter(function (q) { return q !== pv && PEERS[pv].indexOf(q) >= 0; });
        if (s.strip(targets, z)) return true;
      }
    }
    return false;
  }

  var TECHNIQUES = [
    { name: "naked single", level: 1, run: nakedSingle },
    { name: "hidden single", level: 1, run: hiddenSingle },
    { name: "locked candidates", level: 2, run: locked },
    { name: "naked pair", level: 2, run: nakedSubset(2) },
    { name: "hidden pair", level: 2, run: hiddenSubset(2) },
    { name: "naked triple", level: 2, run: nakedSubset(3) },
    { name: "hidden triple", level: 2, run: hiddenSubset(3) },
    { name: "X-wing", level: 3, run: fish(2) },
    { name: "XY-wing", level: 3, run: xyWing },
    { name: "XYZ-wing", level: 3, run: xyzWing },
    { name: "swordfish", level: 3, run: fish(3) },
    { name: "naked quad", level: 3, run: nakedSubset(4) },
    { name: "hidden quad", level: 3, run: hiddenSubset(4) },
    { name: "jellyfish", level: 3, run: fish(4) },
  ];

  // Grade a puzzle: { level, solved, used: {name: count} }. level is the
  // hardest technique needed (0 if it could not be finished with these).
  function grade(grid, maxLevel) {
    var s = new State(grid), used = {}, level = 1, tricky = 0;
    maxLevel = maxLevel || 3;
    while (!s.done()) {
      if (s.broken()) return { level: 0, solved: false, used: used };
      var moved = false;
      for (var t = 0; t < TECHNIQUES.length; t++) {
        var tq = TECHNIQUES[t];
        if (tq.level > maxLevel) break;
        if (tq.run(s)) {
          used[tq.name] = (used[tq.name] || 0) + 1;
          if (tq.level > level) level = tq.level;
          if (tq.level > 1) tricky++;
          moved = true;
          break;
        }
      }
      if (!moved) return { level: 0, solved: false, used: used, stuckAt: level };
    }
    return { level: level, solved: true, used: used, tricky: tricky };
  }

  // ---------- making a puzzle ----------
  var MODES = {
    // tricky: how many steps must use level 2 or above
    standard: { level: 2, minClues: 24, maxClues: 30, tricky: 3 },
    hard: { level: 3, minClues: 22, maxClues: 28, tricky: 5 },
  };

  // Returns { puzzle, solution, mode, clues, grade }.
  function make(mode, seed) {
    var spec = MODES[mode] || MODES.standard, random = rng(seed);
    for (var attempt = 0; attempt < 400; attempt++) {
      var solution = randomSolution(random), puzzle = solution.slice();
      var order = [];
      for (var i = 0; i <= 40; i++) order.push(i);
      shuffle(order, random);
      for (var k = 0; k < order.length; k++) {
        var a = order[k], b = 80 - a, keepA = puzzle[a], keepB = puzzle[b];
        puzzle[a] = 0; puzzle[b] = 0;
        var ok = countSolutions(puzzle, 2) === 1;
        if (ok) { var g = grade(puzzle, spec.level); ok = g.solved; }
        if (!ok) { puzzle[a] = keepA; puzzle[b] = keepB; }
      }
      var clues = puzzle.filter(Boolean).length, gr = grade(puzzle, spec.level);
      if (gr.solved && gr.level === spec.level && gr.tricky >= spec.tricky && clues >= spec.minClues && clues <= spec.maxClues) {
        return { puzzle: puzzle, solution: solution, mode: mode, clues: clues, grade: gr, attempts: attempt + 1 };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- screen
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function clock(ms) {
    var s = Math.floor(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
    s %= 60;
    if (h) { m %= 60; return h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  var MODE_NAMES = { standard: "Standard", hard: "Hard" };

  // opts: load(key, fallback), save(key, value), fmtDate(ms)
  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, colors = {}, cell = 40;
    var mode = load("sudokism:mode", "standard");
    if (!MODES[mode]) mode = "standard";
    // game: puzzle, solution, entries (0..9), notes (masks), elapsed, won
    var game = null, sel = -1, keyed = false, notesOn = false, undo = [];
    var t0 = 0, elapsed = 0, tick = null, making = false;

    var K = root.ArcadeKit;
    var wrap = el("div", "game sud"), bar = K.bar();
    var modes = bar.choices("Difficulty", "data-mode", ["standard", "hard"].map(function (m) { return [m, MODE_NAMES[m]]; }));
    var timeEl = bar.stat("Time", "0:00"), bestStat = bar.stat("Best", "\u2013");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again once solved
    wrap.appendChild(bar.el);
    var field = el("div", "sud-field board-edge");
    var canvas = el("canvas", "sud-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("data-keys", "");
    canvas.setAttribute("aria-label", "Sudoku grid. Arrow keys move, number keys fill a square, N switches notes.");
    field.appendChild(canvas);
    wrap.appendChild(field);
    var pad = el("div", "sud-pad");
    pad.setAttribute("role", "group");
    pad.setAttribute("aria-label", "Numbers");
    for (var d = 1; d <= 9; d++) {
      var nb = el("button", "sud-num");
      nb.type = "button";
      nb.setAttribute("data-d", d);
      nb.appendChild(el("span", "sud-num-d", String(d)));
      nb.appendChild(el("span", "sud-num-left"));
      pad.appendChild(nb);
    }
    wrap.appendChild(pad);
    var undoBtn = K.button("Undo"), eraseBtn = K.button("Erase"), notesBtn = K.button("Notes", "When on, numbers go in as small notes (N)");
    notesBtn.classList.add("sud-notes");
    notesBtn.setAttribute("aria-pressed", "false");
    var tools = K.tools([undoBtn, eraseBtn, notesBtn]);
    tools.classList.add("sud-tools");
    wrap.appendChild(tools);
    container.appendChild(wrap);

    function readColors() {
      colors = { yours: css("--accent") || css("--fg"), ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), muted: css("--muted"), wash: css("--wash"), hi: css("--hi"), a: css("--mine-a"), font: css("--font") };
    }
    function size() {
      var r = K.room(field);
      cell = Math.max(26, K.snap(Math.min(r.w, r.h, 594) / 9));
      var px = cell * 9, dpr = root.devicePixelRatio || 1;
      canvas.style.width = px + "px";
      canvas.style.height = px + "px";
      canvas.width = Math.round(px * dpr);
      canvas.height = Math.round(px * dpr);
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      pad.style.width = px + "px";
      draw();
    }

    function valueAt(i) { return game.puzzle[i] || game.entries[i]; }
    function clashes(i) {
      var v = valueAt(i);
      if (!v) return false;
      var p = PEERS[i];
      for (var k = 0; k < p.length; k++) if (valueAt(p[k]) === v) return true;
      return false;
    }

    // numbers pop as they go in; a finished row, column or box sweeps once;
    // a solved grid sweeps corner to corner in solid ink
    var pops = {}, sweep = {}, sweepEnd = 0, solidSweep = false, raf = 0;
    function part(t0, ms) { return Math.max(0, Math.min(1, (performance.now() - t0) / ms)); }
    function moving() { if (!raf) raf = requestAnimationFrame(animate); }
    function animate() {
      raf = 0;
      draw();
      var now = performance.now();
      Object.keys(pops).forEach(function (i) { if (now - pops[i] > 160) delete pops[i]; });
      if (now > sweepEnd) sweep = {};
      if (Object.keys(pops).length || now < sweepEnd) raf = requestAnimationFrame(animate);
      else draw();
    }
    function sweepOver(list, from, gap, solid) {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      var fx = from % 9, fy = Math.floor(from / 9), now = performance.now();
      solidSweep = !!solid;
      list.forEach(function (i) {
        sweep[i] = now + Math.hypot(i % 9 - fx, Math.floor(i / 9) - fy) * gap;
        sweepEnd = Math.max(sweepEnd, sweep[i] + 420);
      });
      moving();
    }

    function draw() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), px = cell * 9;
      g.clearRect(0, 0, px, px);
      g.fillStyle = colors.paper;
      g.fillRect(0, 0, px, px);
      if (!game) return;
      var over = game.won, sv = sel >= 0 ? valueAt(sel) : 0;
      for (var i = 0; i < 81; i++) {
        var x = (i % 9) * cell, y = Math.floor(i / 9) * cell, v = valueAt(i);
        // the chosen square, its row, column and box, and the same number elsewhere
        if (!over && sel >= 0) {
          var fill = null;
          if (i === sel) fill = colors.a;
          else if (sv && v === sv) fill = colors.hi;
          else if (i % 9 === sel % 9 || Math.floor(i / 9) === Math.floor(sel / 9) || box(i) === box(sel)) fill = colors.wash;
          if (fill) { g.fillStyle = fill; g.fillRect(x, y, cell, cell); }
        }
      }
      var lit = {};
      Object.keys(sweep).forEach(function (i) {
        var k = part(sweep[i], 400), a = Math.sin(k * Math.PI);
        if (a <= 0) return;
        g.globalAlpha = solidSweep ? a : a * 0.75;
        g.fillStyle = solidSweep ? colors.ink : colors.a;
        g.fillRect((i % 9) * cell, Math.floor(i / 9) * cell, cell, cell);
        g.globalAlpha = 1;
        lit[i] = solidSweep && a > 0.5;
      });
      // lines: thin between squares, thick between boxes
      g.fillStyle = colors.rule;
      for (var l = 1; l < 9; l++) if (l % 3) { g.fillRect(l * cell - 0.5, 0, 1, px); g.fillRect(0, l * cell - 0.5, px, 1); }
      g.fillStyle = colors.ink;
      for (var t = 1; t < 3; t++) { g.fillRect(t * 3 * cell - 1, 0, 2, px); g.fillRect(0, t * 3 * cell - 1, px, 2); }
      g.textAlign = "center";
      g.textBaseline = "middle";
      var big = Math.round(cell * 0.6), small = Math.max(10, Math.round(cell * 0.28));
      for (i = 0; i < 81; i++) {
        x = (i % 9) * cell; y = Math.floor(i / 9) * cell;
        if (game.puzzle[i]) {
          g.fillStyle = lit[i] ? colors.paper : colors.ink;
          g.font = "700 " + big + "px " + colors.font;
          g.fillText(String(game.puzzle[i]), x + cell / 2, y + cell / 2 + 1);
        } else if (game.entries[i]) {
          g.fillStyle = lit[i] ? colors.paper : colors.yours;
          var grow = pops[i] ? 1 + 0.25 * Math.pow(1 - part(pops[i], 160), 2) : 1;
          g.font = "400 " + Math.round(big * grow) + "px " + colors.font;
          g.fillText(String(game.entries[i]), x + cell / 2, y + cell / 2 + 1);
          if (clashes(i)) g.fillRect(x + cell * 0.3, y + cell * 0.8, cell * 0.4, Math.max(2, cell * 0.06));
        } else if (game.notes[i]) {
          g.fillStyle = colors.muted;
          g.font = "700 " + small + "px " + colors.font;
          for (var dd = 0; dd < 9; dd++) if (game.notes[i] & (1 << dd)) {
            g.fillText(String(dd + 1), x + cell * (0.2 + (dd % 3) * 0.3), y + cell * (0.2 + Math.floor(dd / 3) * 0.3) + 1);
          }
        }
      }
      if (keyed && sel >= 0 && document.activeElement === canvas && !over) {
        g.strokeStyle = colors.ink;
        g.lineWidth = 2;
        g.strokeRect((sel % 9) * cell + 3, Math.floor(sel / 9) * cell + 3, cell - 6, cell - 6);
      }
      // the pad: how many of each number are left to place
      var count = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (i = 0; i < 81; i++) { var vv = valueAt(i); if (vv) count[vv]++; }
      [].forEach.call(pad.children, function (b) {
        var dg = +b.getAttribute("data-d"), left = Math.max(0, 9 - count[dg]);
        b.lastChild.textContent = left ? String(left) : "";
        b.setAttribute("aria-label", dg + ", " + left + " left");
        b.classList.toggle("done", !left);
      });
      timeEl.textContent = clock(elapsed);
    }

    // ---------- the clock and saving ----------
    function startClock() {
      if (tick || !game || game.won) return;
      t0 = performance.now() - elapsed;
      tick = setInterval(function () { elapsed = performance.now() - t0; timeEl.textContent = clock(elapsed); }, 250);
    }
    function stopClock() {
      if (tick) { elapsed = performance.now() - t0; clearInterval(tick); tick = null; }
    }
    function persist() {
      if (!game) return;
      if (tick) elapsed = performance.now() - t0;
      save("sudokism:game:" + game.mode, { mode: game.mode, puzzle: game.puzzle, solution: game.solution, entries: game.entries, notes: game.notes, elapsed: Math.round(elapsed), won: game.won });
    }
    function bestKey(m) { return "best:sudokism:" + m; }
    function best(m) { return load(bestKey(m || mode), null); }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? clock(b.ms) : "–";
    }
    function markModes() {
      [].forEach.call(modes.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === mode)); });
    }

    function begin(p) {
      game = { mode: p.mode, puzzle: p.puzzle, solution: p.solution, entries: new Array(81).fill(0), notes: new Array(81).fill(0), won: false };
      elapsed = 0; undo = []; sel = -1; making = false; sweep = {};
      newBtn.textContent = "New game"; newBtn.disabled = false; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      field.classList.remove("sud-making");
      persist();
      draw(); // the clock waits for the first number
    }
    function newPuzzle() {
      stopClock();
      making = true;
      game = null;
      elapsed = 0;
      // no box while it works: the button says so and the grid waits
      newBtn.textContent = "Making\u2026"; newBtn.disabled = true; newBtn.classList.remove("is-again");
      field.classList.add("sud-making");
      markModes();
      showBest();
      draw();
      // let the message show before the work starts
      setTimeout(function () {
        var p = null;
        while (!p) p = make(mode);
        begin(p);
      }, 40);
    }

    // ---------- playing ----------
    function setCell(i, v, n, rec) {
      rec.push({ i: i, v: game.entries[i], n: game.notes[i] });
      game.entries[i] = v;
      game.notes[i] = n;
    }
    function put(d) {
      if (!game || game.won || sel < 0 || game.puzzle[sel]) return;
      var rec = [];
      if (notesOn && !game.entries[sel]) {
        setCell(sel, 0, game.notes[sel] ^ (1 << (d - 1)), rec);
      } else if (game.entries[sel] === d) {
        setCell(sel, 0, 0, rec);
      } else {
        setCell(sel, d, 0, rec);
        // the number can't go anywhere else nearby now: drop it from those notes
        PEERS[sel].forEach(function (p) { if (game.notes[p] & (1 << (d - 1))) setCell(p, game.entries[p], game.notes[p] & ~(1 << (d - 1)), rec); });
      }
      undo.push(rec);
      if (game.entries[sel]) {
        pops[sel] = performance.now();
        var done = false, here = sel;
        UNITS.forEach(function (u) {
          if (u.indexOf(here) < 0 || !u.every(function (i) { return valueAt(i) === game.solution[i]; })) return;
          sweepOver(u, here, 26);
          done = true;
        });
        if (done) K.sfx.clear(2); else K.sfx.place();
        moving();
      } else K.sfx.move();
      after();
    }
    function erase() {
      if (!game || game.won || sel < 0 || game.puzzle[sel] || (!game.entries[sel] && !game.notes[sel])) return;
      var rec = [];
      setCell(sel, 0, 0, rec);
      undo.push(rec);
      K.sfx.undo();
      after();
    }
    function back() {
      if (!game || game.won || !undo.length) return;
      var rec = undo.pop();
      for (var k = rec.length - 1; k >= 0; k--) { game.entries[rec[k].i] = rec[k].v; game.notes[rec[k].i] = rec[k].n; }
      sel = rec[0].i;
      K.sfx.undo();
      after();
    }
    function after() {
      startClock();
      var full = true;
      for (var i = 0; i < 81; i++) if (valueAt(i) !== game.solution[i]) { full = false; break; }
      if (full) win();
      persist();
      draw();
    }
    function win() {
      stopClock();
      game.won = true;
      var b = best(), isBest = !b || elapsed < b.ms;
      if (isBest) save(bestKey(mode), { ms: Math.round(elapsed), date: Date.now() });
      // no box over the solved grid
      bestLabel.textContent = isBest ? "New best" : "Best";
      newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
      showBest();
      var all = [];
      for (var i = 0; i < 81; i++) all.push(i);
      sweepOver(all, sel >= 0 ? sel : 0, 42, true);
      K.finish(field, true, "Solved");
      if (isBest && opts.onRecord) opts.onRecord();
      newBtn.focus({ preventScroll: true });
    }
    function setNotes(on) {
      notesOn = on;
      notesBtn.setAttribute("aria-pressed", String(on));
      pad.classList.toggle("noting", on);
    }

    function cellAt(e) {
      var r = canvas.getBoundingClientRect();
      var x = Math.floor((e.clientX - r.left) / cell), y = Math.floor((e.clientY - r.top) / cell);
      return x < 0 || y < 0 || x > 8 || y > 8 ? -1 : y * 9 + x;
    }
    canvas.addEventListener("pointerdown", function (e) {
      if (!game || game.won) return;
      keyed = false;
      var i = cellAt(e);
      if (i < 0) return;
      sel = i;
      draw();
    });
    canvas.addEventListener("focus", function () { try { if (canvas.matches(":focus-visible")) keyed = true; } catch (err) {} if (sel < 0) sel = 40; draw(); });
    canvas.addEventListener("blur", draw);
    // what a square holds, for screen readers
    function spoken(i) {
      var v = valueAt(i), notes = [];
      for (var d = 1; d <= 9; d++) if (game.notes[i] & (1 << (d - 1))) notes.push(d);
      return "Row " + (Math.floor(i / 9) + 1) + ", column " + (i % 9 + 1) + ", " + (v ? v + (game.puzzle[i] ? ", given" : "") : notes.length ? "notes " + notes.join(" ") : "empty");
    }
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && (e.key === "z" || e.key === "Z")) { e.preventDefault(); back(); }
        return;
      }
      if (!game || game.won) return;
      var used = true, k = e.key;
      if (sel < 0) sel = 40;
      var x = sel % 9, y = Math.floor(sel / 9);
      // Shift+number reaches the shifted symbol on most keyboards: read the key's code instead
      var digit = /^[1-9]$/.test(k) ? +k : /^(Digit|Numpad)[1-9]$/.test(e.code || "") ? +e.code.slice(-1) : 0;
      if (digit) {
        if (e.shiftKey && !notesOn) { setNotes(true); put(digit); setNotes(false); } else put(digit);
      } else switch (k) {
        case "ArrowLeft": x = (x + 8) % 9; break;
        case "ArrowRight": x = (x + 1) % 9; break;
        case "ArrowUp": y = (y + 8) % 9; break;
        case "ArrowDown": y = (y + 1) % 9; break;
        case "Backspace": case "Delete": case "0": erase(); break;
        case "n": case "N": setNotes(!notesOn); break;
        case "z": case "Z": case "u": case "U": back(); break;
        default: used = false;
      }
      if (used) {
        e.preventDefault();
        if (/^Arrow/.test(k)) { keyed = true; sel = y * 9 + x; }
        draw();
        if (!game.won) K.say(spoken(sel));
      }
    }
    canvas.addEventListener("keydown", onKey);
    pad.addEventListener("click", function (e) {
      var b = e.target.closest(".sud-num");
      if (b) put(+b.getAttribute("data-d"));
    });
    undoBtn.addEventListener("click", back);
    eraseBtn.addEventListener("click", erase);
    notesBtn.addEventListener("click", function () { setNotes(!notesOn); });
    // keep keys going to the board after a button press on a computer
    [pad, tools].forEach(function (p) {
      p.addEventListener("pointerup", function (e) { if (e.pointerType === "mouse") canvas.focus({ preventScroll: true }); });
    });
    modes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (!b || making) return;
      var m = b.getAttribute("data-mode");
      if (m === mode) return;
      stopClock();
      persist();
      mode = m;
      save("sudokism:mode", mode);
      if (!pickUp()) newPuzzle();
      else { markModes(); showBest(); draw(); if (elapsed) startClock(); }
    });
    K.sure(newBtn, function () { return !!game && !game.won && game.entries.some(Boolean); }, function () { if (!making) newPuzzle(); });
    root.addEventListener("resize", function () { if (active) size(); });

    // Each level keeps its own puzzle. Picks up this level's, if one was left half-way.
    function pickUp() {
      var g = load("sudokism:game:" + mode, null);
      if (!g || !g.puzzle || g.puzzle.length !== 81 || g.won || g.mode !== mode) return false;
      game = { mode: g.mode, puzzle: g.puzzle, solution: g.solution, entries: g.entries, notes: g.notes, won: false };
      elapsed = g.elapsed || 0;
      undo = []; sel = -1; sweep = {};
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again"); bestLabel.textContent = "Best";
      return true;
    }
    var old = load("sudokism:game", null); // before each level kept its own
    if (old && old.mode && MODES[old.mode]) { save("sudokism:game:" + old.mode, old); save("sudokism:game", null); mode = old.mode; }
    pickUp();

    return {
      show: function () {
        active = true; readColors(); markModes(); showBest(); size();
        if (!game && !making) newPuzzle(); else if (game && !game.won && (undo.length || elapsed)) startClock();
      },
      hide: function () { active = false; stopClock(); persist(); },
      readColors: function () { readColors(); draw(); },
      newPuzzle: newPuzzle,
      frame: canvas,
      get game() { return game; },
      get mode() { return mode; },
      get elapsed() { return elapsed; },
      get making() { return making; },
      select: function (i) { sel = i; draw(); },
      put: put,
      // for tests: fill in everything but one square
      fillAllBut: function (keep) {
        for (var i = 0; i < 81; i++) if (!game.puzzle[i] && i !== keep) game.entries[i] = game.solution[i];
        persist(); draw();
      },
      cellCentre: function (i) { var r = canvas.getBoundingClientRect(); return { x: r.left + (i % 9 + 0.5) * cell, y: r.top + (Math.floor(i / 9) + 0.5) * cell }; },
      best: best,
    };
  }

  var api = { make: make, grade: grade, countSolutions: countSolutions, mount: mount, MODES: MODES, UNITS: UNITS, PEERS: PEERS, box: box };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Sudokism = api;
})(typeof window !== "undefined" ? window : this);
