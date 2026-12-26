/* Linkism: join each pair of matching marks with a line, and fill the grid.
 *
 * Levels are random. Each one is made by laying a single path through every
 * square of the grid (a zigzag, shuffled by many "backbite" moves), then
 * cutting that path into pieces of at least three squares. The two ends of
 * each piece become a pair of marks, so every level has at least one
 * solution. Any way of joining every pair that fills the grid wins.
 *
 * Black and white: each pair has its own mark (dot, ring, square, diamond,
 * triangle, plus...) and its line has one of three styles (solid, double,
 * dotted).
 *
 * Level is the rules alone (no DOM), so it can be tested under Node.
 */
(function (root) {
  "use strict";

  // ---------- making a level ----------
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

  function neighbours(n, i) {
    var x = i % n, y = (i - x) / n, out = [];
    if (x > 0) out.push(i - 1);
    if (x < n - 1) out.push(i + 1);
    if (y > 0) out.push(i - n);
    if (y < n - 1) out.push(i + n);
    return out;
  }

  // A random path through every square: start from a zigzag and apply
  // backbite moves (join an end to one of its grid neighbours and reverse the
  // bit of path in between).
  function hamiltonian(n, random) {
    var path = [];
    for (var y = 0; y < n; y++) for (var k = 0; k < n; k++) path.push(y * n + (y % 2 ? n - 1 - k : k));
    var pos = new Array(n * n);
    function index() { for (var i = 0; i < path.length; i++) pos[path[i]] = i; }
    index();
    var moves = n * n * 30;
    for (var m = 0; m < moves; m++) {
      if (random() < 0.5) path.reverse(), index();
      var head = path[0], nb = neighbours(n, head).filter(function (c) { return c !== path[1]; });
      var to = nb[Math.floor(random() * nb.length)];
      var j = pos[to];
      // the new path: path[j-1] ... path[0], path[j], ...
      var front = path.slice(0, j).reverse();
      path = front.concat(path.slice(j));
      for (var q = 0; q < j; q++) pos[path[q]] = q;
    }
    return path;
  }

  // Cut the path into `pairs` pieces of at least 3 squares.
  function cut(path, pairs, random) {
    var total = path.length, min = 3;
    var lens = [];
    for (var p = 0; p < pairs; p++) lens.push(min);
    var left = total - pairs * min;
    while (left > 0) { lens[Math.floor(random() * pairs)]++; left--; }
    var pieces = [], at = 0;
    lens.forEach(function (l) { pieces.push(path.slice(at, at + l)); at += l; });
    return pieces;
  }

  // A piece that touches itself sideways (two squares next to each other but
  // not one after the other) could be drawn shorter, which leaves gaps that
  // another line must fill: fine, but too many make loose levels. Count them.
  function slack(n, piece) {
    var at = {}, bad = 0;
    piece.forEach(function (c, i) { at[c] = i; });
    piece.forEach(function (c, i) {
      neighbours(n, c).forEach(function (d) { if (d in at && Math.abs(at[d] - i) > 1) bad++; });
    });
    return bad / 2;
  }

  // Fewer pairs make longer lines (a bit harder): one fewer
  // than the grid's width, sometimes the width itself.
  function pairsFor(n) { return n - 1; }

  // How much the lines wander: each line's length beyond the straight
  // (Manhattan) distance between its two marks. Marks close together joined
  // by a long line are what make a level hard to read.
  function detour(n, pieces) {
    return pieces.reduce(function (s, p) {
      var a = p[0], b = p[p.length - 1];
      return s + p.length - 1 - (Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n)));
    }, 0);
  }

  // A level: size n, pairs [[a, b], ...] (square indexes), and the solution
  // it was made from.
  function Level(n, seed) {
    var random = rng(seed);
    // Of 24 tries, keep the one with the least slack, and of those the most
    // winding lines.
    var best = null, bestScore = Infinity;
    for (var tries = 0; tries < 24; tries++) {
      var pieces = cut(hamiltonian(n, random), pairsFor(n) + Math.floor(random() * 2), random);
      var score = pieces.reduce(function (s, p) { return s + slack(n, p); }, 0) * 1000 - detour(n, pieces);
      if (score < bestScore) { best = pieces; bestScore = score; }
    }
    // shuffle which mark each pair gets
    for (var i = best.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1)), t = best[i];
      best[i] = best[j]; best[j] = t;
    }
    this.n = n;
    this.solution = best;
    this.pairs = best.map(function (p) { return [p[0], p[p.length - 1]]; });
    this.end = {}; // square -> pair
    var self = this;
    this.pairs.forEach(function (p, k) { self.end[p[0]] = k; self.end[p[1]] = k; });
  }
  Level.neighbours = neighbours;
  Level.detour = detour;

  // Is this set of drawn paths a win? Every pair joined end to end, every
  // square used once.
  Level.prototype.solved = function (paths) {
    var n = this.n, used = new Array(n * n).fill(false), count = 0, self = this;
    for (var k = 0; k < this.pairs.length; k++) {
      var p = paths[k], ends = this.pairs[k];
      if (!p || p.length < 2) return false;
      var a = p[0], b = p[p.length - 1];
      if (!((a === ends[0] && b === ends[1]) || (a === ends[1] && b === ends[0]))) return false;
      for (var i = 0; i < p.length; i++) {
        if (used[p[i]]) return false;
        if (i && neighbours(n, p[i - 1]).indexOf(p[i]) < 0) return false;
        if (i && i < p.length - 1 && p[i] in self.end) return false;
        used[p[i]] = true; count++;
      }
    }
    return count === n * n;
  };

  // ---------- drawing ----------
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  var MARKS = ["dot", "ring", "square", "box", "diamond", "rhomb", "tri", "trio", "plus", "cross", "bar", "hex"];
  function drawMark(g, kind, cx, cy, r, ink, paper) {
    g.fillStyle = ink; g.strokeStyle = ink;
    g.lineWidth = Math.max(2, r * 0.32);
    g.beginPath();
    switch (kind) {
      case "dot": g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); break;
      case "ring": g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.fillStyle = paper; g.fill(); g.stroke(); break;
      case "square": g.rect(cx - r * 0.88, cy - r * 0.88, r * 1.76, r * 1.76); g.fill(); break;
      case "box": g.rect(cx - r * 0.75, cy - r * 0.75, r * 1.5, r * 1.5); g.fillStyle = paper; g.fill(); g.stroke(); break;
      case "diamond": g.moveTo(cx, cy - r * 1.15); g.lineTo(cx + r * 1.15, cy); g.lineTo(cx, cy + r * 1.15); g.lineTo(cx - r * 1.15, cy); g.closePath(); g.fill(); break;
      case "rhomb": g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); g.fillStyle = paper; g.fill(); g.stroke(); break;
      case "tri": g.moveTo(cx, cy - r * 1.1); g.lineTo(cx + r * 1.05, cy + r * 0.8); g.lineTo(cx - r * 1.05, cy + r * 0.8); g.closePath(); g.fill(); break;
      case "trio": g.moveTo(cx, cy - r * 0.95); g.lineTo(cx + r * 0.9, cy + r * 0.7); g.lineTo(cx - r * 0.9, cy + r * 0.7); g.closePath(); g.fillStyle = paper; g.fill(); g.stroke(); break;
      case "plus":
        g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = paper; g.fillRect(cx - r * 0.6, cy - r * 0.14, r * 1.2, r * 0.28); g.fillRect(cx - r * 0.14, cy - r * 0.6, r * 0.28, r * 1.2); break;
      case "cross":
        g.rect(cx - r * 0.88, cy - r * 0.88, r * 1.76, r * 1.76); g.fill();
        g.strokeStyle = paper; g.lineWidth = Math.max(1.5, r * 0.24); g.beginPath();
        g.moveTo(cx - r * 0.5, cy - r * 0.5); g.lineTo(cx + r * 0.5, cy + r * 0.5); g.moveTo(cx + r * 0.5, cy - r * 0.5); g.lineTo(cx - r * 0.5, cy + r * 0.5); g.stroke(); break;
      case "bar":
        g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.fillStyle = paper; g.fill(); g.stroke();
        g.fillStyle = ink; g.fillRect(cx - r * 0.82, cy - r * 0.14, r * 1.64, r * 0.28); break;
      case "hex":
        for (var a = 0; a < 6; a++) { var t = Math.PI / 6 + a * Math.PI / 3; g[a ? "lineTo" : "moveTo"](cx + Math.cos(t) * r * 1.05, cy + Math.sin(t) * r * 1.05); }
        g.closePath(); g.fill(); break;
    }
  }

  // opts: load(key, fallback), save(key, value)
  function mount(container, opts) {
    opts = opts || {};
    var active = false, colors = {}, cell = 40;
    var n = opts.load ? opts.load("linkism:size", 7) : 7;
    if (!(n >= 5 && n <= 9)) n = 7;
    var level = null, paths = [], drawing = -1, won = false;

    var K = root.ArcadeKit;
    var wrap = el("div", "game link"), bar = K.bar();
    var sizes = bar.choices("Grid size", "data-size", [5, 6, 7, 8, 9].map(function (s) { return [s, s + "\u00d7" + s]; }));
    var joinedEl = bar.stat("Joined"), filledEl = bar.stat("Filled");
    var newBtn = bar.button("New game"); // Play again once solved
    wrap.appendChild(bar.el);

    var field = el("div", "link-field board-edge");
    var canvas = el("canvas", "link-canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("data-keys", "");
    canvas.setAttribute("aria-label", "Link grid. Drag from a mark to its match, or use the arrow keys and Space.");
    field.appendChild(canvas);
    wrap.appendChild(field);
    var clearBtn = K.button("Clear lines");
    wrap.appendChild(K.tools([clearBtn]));
    container.appendChild(wrap);
    var cursor = -1, keyed = false; // where the keyboard is
    var tip = null, ring = {}, raf = 0; // the newest bit of line slides out; a joined pair's rings open

    function readColors() {
      colors = { hues: root.ArcadeKit.hues(), ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), a: css("--mine-a"), hover: css("--mine-hover") };
    }
    function size() {
      var r = K.room(field);
      cell = K.snap(Math.min(r.w, 600, Math.max(r.h, 260)) / n);
      var px = cell * n, dpr = root.devicePixelRatio || 1;
      canvas.style.width = px + "px";
      canvas.style.height = px + "px";
      canvas.width = Math.round(px * dpr);
      canvas.height = Math.round(px * dpr);
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function owner() {
      var o = new Array(n * n).fill(-1);
      paths.forEach(function (p, k) { if (p) p.forEach(function (c) { o[c] = k; }); });
      return o;
    }
    function joined(k) {
      var p = paths[k], e = level.pairs[k];
      return p && p.length > 1 && ((p[0] === e[0] && p[p.length - 1] === e[1]) || (p[0] === e[1] && p[p.length - 1] === e[0]));
    }

    function centre(c) { var x = c % n, y = (c - x) / n; return [x * cell + cell / 2, y * cell + cell / 2]; }
    function strokePath(g, p, style, k) {
      if (!p || p.length < 2) return;
      var out = tip && tip.k === k && tip.len === p.length ? ease(tip.t, 90) : 1;
      var w = Math.max(4, cell * 0.26);
      g.lineCap = "round"; g.lineJoin = "round";
      function trace() { g.beginPath(); p.forEach(function (c, i) {
        var q = centre(c);
        if (i && i === p.length - 1 && out < 1) { var b = centre(p[i - 1]); q = [b[0] + (q[0] - b[0]) * out, b[1] + (q[1] - b[1]) * out]; }
        g[i ? "lineTo" : "moveTo"](q[0], q[1]);
      }); }
      g.strokeStyle = colors.hues[k % 7];
      if (style === 0) { g.lineWidth = w; trace(); g.stroke(); }
      else if (style === 1) { // double: a thick line with a paper core
        g.lineWidth = w * 1.25; trace(); g.stroke();
        g.strokeStyle = colors.paper; g.lineWidth = w * 0.45; trace(); g.stroke();
      } else { // dotted
        g.lineWidth = w * 0.9; g.setLineDash([0.1, w * 1.5]); trace(); g.stroke(); g.setLineDash([]);
        g.lineWidth = Math.max(1.5, w * 0.22); trace(); g.stroke();
      }
    }

    function ease(t0, ms) { var t = Math.max(0, Math.min(1, (performance.now() - t0) / ms)); return 1 - (1 - t) * (1 - t); }
    function animate() {
      raf = 0;
      draw();
      var now = performance.now();
      if ((tip && now - tip.t < 100) || Object.keys(ring).some(function (k) { return now - ring[k] < 230; })) raf = requestAnimationFrame(animate);
    }
    function moving() { if (!raf) raf = requestAnimationFrame(animate); }

    function draw() {
      if (!level) return;
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), px = cell * n;
      g.clearRect(0, 0, px, px);
      var o = owner();
      // squares: paper; squares a line runs through get a faint wash
      for (var c = 0; c < n * n; c++) {
        var x = c % n, y = (c - x) / n;
        if (o[c] >= 0) { g.fillStyle = colors.a; g.globalAlpha = 0.45; g.fillRect(x * cell, y * cell, cell, cell); g.globalAlpha = 1; }
      }
      g.fillStyle = colors.rule;
      for (var i = 1; i < n; i++) { g.fillRect(i * cell - 0.5, 0, 1, px); g.fillRect(0, i * cell - 0.5, px, 1); }
      paths.forEach(function (p, k) { strokePath(g, p, k % 3, k); });
      level.pairs.forEach(function (pr, k) {
        pr.forEach(function (c) {
          var q = centre(c);
          drawMark(g, MARKS[k % MARKS.length], q[0], q[1], cell * 0.27, colors.hues[k % 7], colors.paper);
          if (joined(k)) {
            var e = ring[k] === undefined ? 1 : ease(ring[k], 220);
            g.strokeStyle = colors.hues[k % 7]; g.lineWidth = Math.max(1.5, cell * 0.035); g.globalAlpha = e;
            g.beginPath(); g.arc(q[0], q[1], cell * (0.27 + 0.15 * e), 0, Math.PI * 2); g.stroke();
            g.globalAlpha = 1;
          }
        });
      });
      if (keyed && cursor >= 0 && !won) {
        g.strokeStyle = colors.ink; g.lineWidth = 2;
        g.strokeRect(cursor % n * cell + 3, Math.floor(cursor / n) * cell + 3, cell - 6, cell - 6);
      }
      var done = 0, filled = o.filter(function (v) { return v >= 0; }).length;
      for (var k = 0; k < level.pairs.length; k++) if (joined(k)) done++;
      joinedEl.textContent = done + "/" + level.pairs.length;
      filledEl.textContent = Math.round(filled / (n * n) * 100) + "%";
    }

    // each size keeps its own game, so changing size never loses one
    var kept = {};
    function going() { return !!level && !won && paths.some(Boolean); }
    function keepGame() { if (going()) kept[level.n] = { level: level, paths: paths }; else if (level) delete kept[level.n]; }
    function newLevel(saved) {
      level = saved && saved.level ? saved.level : new Level(n);
      paths = saved && saved.level ? saved.paths : level.pairs.map(function () { return null; });
      drawing = -1; won = false; tip = null; ring = {}; cursor = -1;
      newBtn.textContent = "New game"; newBtn.classList.remove("is-again");
      [].forEach.call(sizes.children, function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-size") === n)); });
      size();
    }

    // ---------- drawing lines ----------
    function cellAt(e) {
      var r = canvas.getBoundingClientRect();
      var x = Math.floor((e.clientX - r.left) / cell), y = Math.floor((e.clientY - r.top) / cell);
      if (x < 0 || y < 0 || x >= n || y >= n) return -1;
      return y * n + x;
    }
    function start(c) {
      if (won || c < 0) return;
      if (c in level.end) { drawing = level.end[c]; paths[drawing] = [c]; return; }
      var o = owner();
      if (o[c] >= 0) { // pick up a line where it was left, or cut it back to here
        var k = o[c], p = paths[k];
        paths[k] = p.slice(0, p.indexOf(c) + 1);
        drawing = k;
      }
    }
    function grew(was) {
      var k = drawing, p = paths[k];
      if (!p || p.length <= was) return;
      tip = { k: k, len: p.length, t: performance.now() };
      if (joined(k)) { ring[k] = performance.now(); K.sfx.right(level.pairs.filter(function (e, i) { return joined(i); }).length - 4); }
      moving();
    }
    function step(c) {
      var p = paths[drawing], head = p[p.length - 1];
      if (c === head) return;
      if (neighbours(n, head).indexOf(c) < 0) return;
      var at = p.indexOf(c);
      if (at >= 0) { paths[drawing] = p.slice(0, at + 1); return; } // backtrack
      if (joined(drawing)) return; // finished: only backing up from here
      if (c in level.end && level.end[c] !== drawing) return; // another pair's mark
      if (c in level.end && c === p[0]) return;
      var o = owner();
      if (o[c] >= 0 && o[c] !== drawing) { // cut through another line
        var q = paths[o[c]];
        paths[o[c]] = q.slice(0, q.indexOf(c));
        if (paths[o[c]].length < 1) paths[o[c]] = null;
      }
      p.push(c);
    }
    function moveTo(c) {
      // a fast drag can skip squares: walk there one square at a time
      var guard = 0;
      var was = drawing >= 0 && paths[drawing] ? paths[drawing].length : 0;
      while (drawing >= 0 && c >= 0 && guard++ < 2 * n) {
        var p = paths[drawing], head = p[p.length - 1];
        if (head === c) break;
        var hx = head % n, hy = (head - hx) / n, cx = c % n, cy = (c - cx) / n;
        var nx = hx, ny = hy;
        if (Math.abs(cx - hx) >= Math.abs(cy - hy)) nx += Math.sign(cx - hx); else ny += Math.sign(cy - hy);
        var before = p.length, beforeHead = head;
        step(ny * n + nx);
        p = paths[drawing];
        if (p.length === before && p[p.length - 1] === beforeHead) break; // blocked
      }
      if (drawing >= 0) grew(was);
    }
    function finish() {
      if (drawing >= 0 && paths[drawing] && paths[drawing].length < 2 && !(paths[drawing][0] in level.end)) paths[drawing] = null;
      drawing = -1;
      draw();
      if (level.solved(paths)) {
        won = true;
        // no box over the solved grid: the button moves you on
        newBtn.textContent = "Play again"; newBtn.classList.add("is-again");
        K.finish(field, true, "Solved");
        newBtn.focus({ preventScroll: true });
      }
    }

    canvas.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault();
      keyed = false;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      start(cellAt(e));
      draw();
    });
    canvas.addEventListener("pointermove", function (e) {
      if (drawing < 0) return;
      moveTo(cellAt(e));
      draw();
    });
    ["pointerup", "pointercancel"].forEach(function (t) { canvas.addEventListener(t, finish); });

    sizes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (!b) return;
      if (+b.getAttribute("data-size") === n) return;
      keepGame();
      n = +b.getAttribute("data-size");
      if (opts.save) opts.save("linkism:size", n);
      newLevel(kept[n]);
    });
    // what a square holds, for screen readers
    function spoken(c) {
      var what = "empty";
      paths.forEach(function (p, i) { if (p && p.indexOf(c) >= 0) what = "line " + (i + 1); });
      level.pairs.forEach(function (p, i) { if (p.indexOf(c) >= 0) what = "mark " + (i + 1) + (paths[i] && joined(i) ? ", joined" : ""); });
      return "Row " + (Math.floor(c / n) + 1) + ", column " + (c % n + 1) + ", " + what;
    }
    canvas.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || won) return;
      var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
      if (cursor < 0) cursor = level.pairs[0][0];
      if (d) {
        var x = cursor % n, y = (cursor - x) / n;
        if (!((d === -1 && !x) || (d === 1 && x === n - 1) || (d === -n && !y) || (d === n && y === n - 1))) {
          if (drawing >= 0) { moveTo(cursor + d); cursor = paths[drawing][paths[drawing].length - 1]; } else cursor += d;
        }
      } else if (e.key === " " || e.key === "Enter") { if (drawing >= 0) finish(); else start(cursor); }
      else return;
      e.preventDefault();
      keyed = true;
      if (!won && drawing >= 0 && joined(drawing)) finish();
      draw();
      if (!won) K.say(spoken(cursor));
    });
    canvas.addEventListener("blur", function () { keyed = false; draw(); });
    clearBtn.addEventListener("click", function () { if (won) return; K.sfx.undo(); paths = level.pairs.map(function () { return null; }); draw(); });
    K.sure(newBtn, going, function () { newLevel(); });
    root.addEventListener("resize", function () { if (active) size(); });

    ((opts.saved || {}).games || []).forEach(function (s) {
      if (!(s.n >= 5 && s.n <= 9) || !s.pairs || !s.solution || !s.paths) return;
      var l = Object.create(Level.prototype);
      l.n = s.n; l.pairs = s.pairs; l.solution = s.solution; l.end = s.end;
      kept[s.n] = { level: l, paths: s.paths };
    });

    return {
      snapshot: function () {
        keepGame();
        var games = Object.keys(kept).map(function (k) { var l = kept[k].level; return { n: l.n, pairs: l.pairs, solution: l.solution, end: l.end, paths: kept[k].paths }; });
        return games.length ? { games: games } : null;
      },
      show: function () { active = true; readColors(); if (!level) newLevel(kept[n]); else size(); },
      hide: function () { active = false; drawing = -1; },
      readColors: function () { readColors(); draw(); },
      newLevel: function () { newLevel(); },
      frame: canvas,
      get level() { return level; },
      get paths() { return paths; },
      get won() { return won; },
      // for tests: lay down the level's own solution
      solve: function () { paths = level.solution.map(function (p) { return p.slice(); }); finish(); },
      cellCentre: function (c) { var r = canvas.getBoundingClientRect(), q = centre(c); return { x: r.left + q[0], y: r.top + q[1] }; },
    };
  }

  var api = { Level: Level, mount: mount, hamiltonian: hamiltonian };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Linkism = api;
})(typeof window !== "undefined" ? window : globalThis);
