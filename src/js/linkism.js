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

  // Fewer pairs make longer lines (Oliver wanted it a bit harder): one fewer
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

    var wrap = el("div", "link");
    var bar = el("div", "link-bar");
    var sizes = el("div", "link-sizes");
    sizes.setAttribute("role", "group");
    sizes.setAttribute("aria-label", "Grid size");
    [5, 6, 7, 8, 9].forEach(function (s) {
      var b = el("button", "link-size", s + "\u00d7" + s);
      b.type = "button";
      b.setAttribute("data-size", s);
      sizes.appendChild(b);
    });
    bar.appendChild(sizes);
    // the same stat row as every game: joined pairs and how much is filled
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var joinedEl = stat("Joined"), filledEl = stat("Filled");
    var tools = el("div", "link-tools");
    var clearBtn = el("button", "ghost-btn", "Clear lines");
    clearBtn.type = "button";
    var newBtn = el("button", "ghost-btn", "New game"); // Next level once solved
    newBtn.type = "button";
    tools.appendChild(clearBtn);
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "link-field");
    var canvas = el("canvas", "link-canvas");
    canvas.setAttribute("aria-label", "Link grid. Drag from a mark to its match.");
    field.appendChild(canvas);
    var note = el("div", "mine-note link-note");
    note.setAttribute("aria-live", "polite");
    note.appendChild(el("p", "mine-note-text", "Solved."));
    var nextBtn = el("button", "play-btn small", "Next level");
    nextBtn.type = "button";
    note.appendChild(nextBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
    var status = el("p", "link-status");
    wrap.appendChild(status);
    wrap.appendChild(el("p", "mine-help", "Drag from a mark to the matching mark. Lines can't cross, and every square must be used. Drag back along a line to shorten it."));
    container.appendChild(wrap);

    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), rule: css("--rule"), faint: css("--faint"), muted: css("--muted"), a: css("--mine-a"), hover: css("--mine-hover") };
    }
    function size() {
      var w = Math.min(container.clientWidth || 600, 560);
      var h = root.innerHeight - (root.innerWidth < 760 ? 300 : 330);
      cell = Math.max(30, Math.floor(Math.min(w, Math.max(h, 300)) / n));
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
    function strokePath(g, p, style) {
      if (!p || p.length < 2) return;
      var w = Math.max(4, cell * 0.26);
      g.lineCap = "round"; g.lineJoin = "round";
      function trace() { g.beginPath(); p.forEach(function (c, i) { var q = centre(c); g[i ? "lineTo" : "moveTo"](q[0], q[1]); }); }
      g.strokeStyle = colors.ink;
      if (style === 0) { g.lineWidth = w; trace(); g.stroke(); }
      else if (style === 1) { // double: a thick line with a paper core
        g.lineWidth = w * 1.25; trace(); g.stroke();
        g.strokeStyle = colors.paper; g.lineWidth = w * 0.45; trace(); g.stroke();
      } else { // dotted
        g.lineWidth = w * 0.9; g.setLineDash([0.1, w * 1.5]); trace(); g.stroke(); g.setLineDash([]);
        g.lineWidth = Math.max(1.5, w * 0.22); trace(); g.stroke();
      }
    }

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
      paths.forEach(function (p, k) { strokePath(g, p, k % 3); });
      level.pairs.forEach(function (pr, k) {
        pr.forEach(function (c) {
          var q = centre(c);
          drawMark(g, MARKS[k % MARKS.length], q[0], q[1], cell * 0.27, colors.ink, colors.paper);
          if (joined(k)) { g.strokeStyle = colors.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(q[0], q[1], cell * 0.42, 0, Math.PI * 2); g.stroke(); }
        });
      });
      var done = 0, filled = o.filter(function (v) { return v >= 0; }).length;
      for (var k = 0; k < level.pairs.length; k++) if (joined(k)) done++;
      joinedEl.textContent = done + "/" + level.pairs.length;
      filledEl.textContent = Math.round(filled / (n * n) * 100) + "%";
    }

    function newLevel() {
      level = new Level(n);
      paths = level.pairs.map(function () { return null; });
      drawing = -1; won = false; note.hidden = true;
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
    }
    function finish() {
      if (drawing >= 0 && paths[drawing] && paths[drawing].length < 2 && !(paths[drawing][0] in level.end)) paths[drawing] = null;
      drawing = -1;
      draw();
      if (level.solved(paths)) {
        won = true;
        // no box over the solved grid (Oliver): the button moves you on
        newBtn.textContent = "Next level"; newBtn.classList.add("is-again");
        newBtn.focus({ preventScroll: true });
      }
    }

    canvas.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      e.preventDefault();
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
      n = +b.getAttribute("data-size");
      if (opts.save) opts.save("linkism:size", n);
      newLevel();
    });
    clearBtn.addEventListener("click", function () { if (won) return; paths = level.pairs.map(function () { return null; }); draw(); });
    newBtn.addEventListener("click", newLevel);
    nextBtn.addEventListener("click", newLevel);
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () { active = true; readColors(); if (!level) newLevel(); else size(); },
      hide: function () { active = false; drawing = -1; },
      readColors: function () { readColors(); draw(); },
      newLevel: newLevel,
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
