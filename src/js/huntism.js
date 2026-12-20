/* Huntism: find words in a 4 x 4 grid of letters before the clock runs out.
 *
 * Trace a word through letters that touch (sideways or corner to corner),
 * using each square once per word. Words need 3 letters or more. Q comes
 * with its U, as one square.
 * Points: 3-4 letters 1, 5 letters 2, 6 letters 3, 7 letters 5, 8+ letters 11.
 *
 * Grids are random, from letters weighted like English text (more vowels
 * than a plain mix), and a grid is only used if it hides plenty of common
 * words. At the end you see the common words you missed.
 *
 * Words come from data/words.js: "common" words are accepted and listed as
 * missed; "extra" words (rarer) are accepted but never listed.
 * Board and the solver are the rules alone, for Node tests.
 */
(function (root) {
  "use strict";

  var N = 4, ROUND_MS = 3 * 60 * 1000, MIN_WORDS = 40;
  // letter weights, a little flatter than English text so grids stay playable
  var WEIGHTS = "e12 a9 i8 o8 t8 n7 s7 r7 l5 u4 d4 c4 h4 m3 p3 g3 b2 y2 f2 w2 k2 v1 x1 z1 j1 q1";
  var BAG = [];
  WEIGHTS.split(" ").forEach(function (p) { for (var i = 0; i < +p.slice(1); i++) BAG.push(p[0]); });

  function points(len) { return len < 3 ? 0 : len <= 4 ? 1 : len === 5 ? 2 : len === 6 ? 3 : len === 7 ? 5 : 11; }

  function neighbours(i) {
    var x = i % N, y = (i - x) / N, out = [];
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      var nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < N && ny < N) out.push(ny * N + nx);
    }
    return out;
  }
  var NEAR = [];
  for (var q = 0; q < N * N; q++) NEAR.push(neighbours(q));

  // A trie of every accepted word: node = { k: {letter: node}, w: 0 | 1 (common) | 2 (extra) }
  function Dict(words) {
    this.root = { k: {}, w: 0 };
    var self = this;
    words.common.forEach(function (w) { self.add(w, 1); });
    words.extra.forEach(function (w) { self.add(w, 2); });
  }
  Dict.prototype.add = function (word, kind) {
    var n = this.root;
    for (var i = 0; i < word.length; i++) n = n.k[word[i]] || (n.k[word[i]] = { k: {}, w: 0 });
    if (!n.w) n.w = kind;
  };
  Dict.prototype.kind = function (word) {
    var n = this.root;
    for (var i = 0; i < word.length && n; i++) n = n.k[word[i]];
    return n ? n.w : 0;
  };

  // squares hold "a".."z", or "qu"
  function randomGrid(random) {
    var g = [];
    for (var i = 0; i < N * N; i++) { var c = BAG[Math.floor(random() * BAG.length)]; g.push(c === "q" ? "qu" : c); }
    return g;
  }

  // every accepted word in the grid: { word: kind }
  function solve(grid, dict) {
    var found = {}, used = new Array(N * N).fill(false);
    function go(i, node, word) {
      var s = grid[i];
      for (var j = 0; j < s.length; j++) { node = node.k[s[j]]; if (!node) return; }
      word += s;
      if (node.w && word.length >= 3) found[word] = node.w;
      used[i] = true;
      var nb = NEAR[i];
      for (var k = 0; k < nb.length; k++) if (!used[nb[k]]) go(nb[k], node, word);
      used[i] = false;
    }
    for (var i = 0; i < N * N; i++) go(i, dict.root, "");
    return found;
  }

  // a path of squares that spells word, or null
  function pathFor(grid, word) {
    var used = new Array(N * N).fill(false);
    function go(i, at) {
      var s = grid[i];
      if (word.substr(at, s.length) !== s) return null;
      if (at + s.length === word.length) return [i];
      used[i] = true;
      var nb = NEAR[i];
      for (var k = 0; k < nb.length; k++) if (!used[nb[k]]) { var p = go(nb[k], at + s.length); if (p) { used[i] = false; return [i].concat(p); } }
      used[i] = false;
      return null;
    }
    for (var i = 0; i < N * N; i++) { var p = go(i, 0); if (p) return p; }
    return null;
  }

  function Board(dict, random, grid) {
    random = random || Math.random;
    var tries = 0, all;
    do {
      this.grid = grid || randomGrid(random);
      all = solve(this.grid, dict);
      tries++;
    } while (!grid && Object.keys(all).filter(function (w) { return all[w] === 1; }).length < MIN_WORDS && tries < 200);
    this.all = all;
    this.found = []; // in the order found
    this.score = 0;
  }
  // Returns { ok, word, pts } or { ok: false, why: "short" | "unknown" | "again" | "path" }
  Board.prototype.submit = function (word) {
    word = String(word).toLowerCase();
    if (word.length < 3) return { ok: false, why: "short" };
    if (this.found.indexOf(word) >= 0) return { ok: false, why: "again", word: word };
    if (!this.all[word]) return { ok: false, why: pathFor(this.grid, word) ? "unknown" : "path", word: word };
    this.found.push(word);
    var pts = points(word.length);
    this.score += pts;
    return { ok: true, word: word, pts: pts };
  };
  Board.prototype.missed = function () {
    var self = this;
    return Object.keys(this.all).filter(function (w) { return self.all[w] === 1 && self.found.indexOf(w) < 0; })
      .sort(function (a, b) { return b.length - a.length || (a < b ? -1 : 1); });
  };
  Board.prototype.total = function () {
    var self = this;
    return Object.keys(this.all).filter(function (w) { return self.all[w] === 1; }).length;
  };

  // ---------------------------------------------------------------- screen
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function clock(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60);
    s %= 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  // opts: load(key, fallback), save(key, value), fmtDate(ms), words: a promise of the lists
  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, dict = null, board = null, status = "ready"; // ready, playing, over
    var left = ROUND_MS, t0 = 0, tick = null, trace = [], typed = "", cell = 80;

    var wrap = el("div", "hs");
    var bar = el("div", "mine-bar hs-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var timeEl = stat("Time");
    var scoreEl = stat("Points");
    var countEl = stat("Words");
    var bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var playBtn = el("button", "ghost-btn is-again", "Play again"); // shown once the round is over
    playBtn.type = "button";
    playBtn.hidden = true;
    tools.appendChild(playBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "hs-field");
    var gridEl = el("div", "hs-grid");
    gridEl.setAttribute("aria-label", "Letters. Drag through touching letters to make a word.");
    var sq = [];
    for (var i = 0; i < N * N; i++) { var s = el("div", "hs-sq"); s.setAttribute("data-i", i); gridEl.appendChild(s); sq.push(s); }
    field.appendChild(gridEl);
    var lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    lines.setAttribute("class", "hs-lines");
    lines.setAttribute("aria-hidden", "true");
    var poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    lines.appendChild(poly);
    field.appendChild(lines);
    var cover = el("div", "mine-note hs-cover");
    var coverText = el("p", "mine-note-text", "Find as many words as you can in 3 minutes.");
    var startBtn = el("button", "play-btn small", "Start");
    startBtn.type = "button";
    cover.appendChild(coverText);
    cover.appendChild(startBtn);
    cover.hidden = true; // no box before the round (Oliver): it starts as soon as the game opens
    field.appendChild(cover);
    wrap.appendChild(field);

    var word = el("p", "hs-word");
    word.setAttribute("aria-live", "polite");
    wrap.appendChild(word);
    var list = el("ul", "hs-found");
    list.setAttribute("aria-label", "Words found");
    wrap.appendChild(list);
    var endBox = el("div", "hs-end");
    var endText = el("p", "mine-note-text");
    var againBtn = el("button", "play-btn small", "New grid");
    againBtn.type = "button";
    endBox.appendChild(endText);
    endBox.appendChild(againBtn);
    endBox.hidden = true;
    wrap.appendChild(endBox);
    var missed = el("div", "hs-missed");
    missed.hidden = true;
    wrap.appendChild(missed);
    var help = el("p", "mine-help", "Drag through letters that touch, sideways or corner to corner, then let go. Or type the word and press Enter. Each square once per word, 3 letters or more.");
    wrap.appendChild(help);
    var bestEl = el("p", "mine-best");
    // (no best line under the game: Oliver; bests show on the game lists)
    container.appendChild(wrap);

    function best() { return load("best:huntism", null); }
    function showBest() {
      var b = best();
      bestStat.textContent = b ? b.score : "\u2013";
      bestEl.textContent = b ? "Best " + b.score + " points" + (opts.fmtDate && b.date ? ", " + opts.fmtDate(b.date) : "") : "No best score yet";
    }
    function size() {
      var w = Math.min(container.clientWidth || 400, 420);
      var phone = root.innerWidth < 760;
      var h = root.innerHeight - (phone ? 370 : 440);
      cell = Math.max(62, Math.floor(Math.min(w, Math.max(h, 270)) / N));
      gridEl.style.width = gridEl.style.height = cell * N + "px";
      gridEl.style.fontSize = Math.round(cell * 0.46) + "px";
      lines.setAttribute("width", cell * N);
      lines.setAttribute("height", cell * N);
      lines.setAttribute("viewBox", "0 0 " + cell * N + " " + cell * N);
      drawTrace();
    }

    function letters() {
      sq.forEach(function (s, i) {
        var t = board && status !== "ready" ? board.grid[i] : "";
        s.textContent = t === "qu" ? "Qu" : t.toUpperCase();
        s.classList.toggle("qu", t === "qu");
      });
    }
    function drawTrace() {
      sq.forEach(function (s, i) { s.classList.toggle("on", trace.indexOf(i) >= 0); });
      poly.setAttribute("points", trace.map(function (i) { return ((i % N) + 0.5) * cell + "," + (Math.floor(i / N) + 0.5) * cell; }).join(" "));
      poly.style.strokeWidth = Math.max(6, cell * 0.14) + "px";
    }
    function traceWord() { return trace.map(function (i) { return board.grid[i]; }).join(""); }
    function showWord(text, kind) {
      word.textContent = text;
      word.className = "hs-word" + (kind ? " " + kind : "");
    }
    function stats() {
      scoreEl.textContent = board ? board.score : 0;
      countEl.textContent = board ? board.found.length : 0;
      timeEl.textContent = clock(left);
    }

    var WHY = { short: "Too short", unknown: "Not in the dictionary", again: "Already found", path: "Not on the board" };
    function submit(w) {
      if (status !== "playing" || !w) return;
      var res = board.submit(w);
      if (res.ok) {
        var li = el("li", "hs-item");
        li.appendChild(el("span", "", res.word.toUpperCase()));
        list.insertBefore(li, list.firstChild);
        showWord(res.word.toUpperCase() + "  +" + res.pts, "good");
      } else showWord((res.word ? res.word.toUpperCase() + ": " : "") + WHY[res.why], "bad");
      stats();
    }

    // ---------- the round ----------
    function start() {
      if (!dict) return;
      board = new Board(dict);
      status = "playing";
      left = ROUND_MS;
      t0 = performance.now();
      list.textContent = "";
      missed.hidden = true;
      endBox.hidden = true;
      cover.hidden = true;
      playBtn.hidden = true;
      bestLabel.textContent = "Best";
      trace = []; typed = "";
      showWord("");
      letters(); drawTrace(); stats();
      run();
    }
    function run() {
      clearInterval(tick);
      t0 = performance.now() - (ROUND_MS - left);
      tick = setInterval(function () {
        left = ROUND_MS - (performance.now() - t0);
        if (left <= 0) { left = 0; end(); }
        timeEl.textContent = clock(left);
      }, 200);
    }
    function stop() { clearInterval(tick); tick = null; }
    function end() {
      stop();
      status = "over";
      trace = []; typed = ""; drawTrace();
      var b = best(), isBest = board.score > 0 && (!b || board.score > b.score);
      if (isBest) save("best:huntism", { score: board.score, date: Date.now() });
      // the grid stays up so you can look for the words you missed (tap one to see it)
      endText.textContent = board.score + " points from " + board.found.length + " word" + (board.found.length === 1 ? "" : "s") + "." + (isBest ? " New best!" : b ? " Best: " + b.score + "." : "");
      // the stat row and its button say it (one pattern for every game: Oliver)
      bestLabel.textContent = isBest ? "New best" : "Best";
      playBtn.hidden = false;
      var miss = board.missed();
      missed.textContent = "";
      missed.appendChild(el("p", "hs-missed-head", "Missed " + (board.total() - board.found.filter(function (w) { return board.all[w] === 1; }).length) + " of " + board.total() + " common words"));
      var ml = el("p", "hs-missed-list");
      miss.slice(0, 40).forEach(function (w) {
        var mb = el("button", "hs-miss", w.toUpperCase());
        mb.type = "button";
        mb.addEventListener("click", function () { trace = pathFor(board.grid, w) || []; drawTrace(); showWord(w.toUpperCase()); });
        ml.appendChild(mb);
      });
      missed.appendChild(ml);
      missed.hidden = false;
      showWord("");
      showBest();
      stats();
      playBtn.focus({ preventScroll: true });
    }

    // ---------- tracing ----------
    function squareAt(e) {
      var r = gridEl.getBoundingClientRect();
      var x = (e.clientX - r.left) / cell, y = (e.clientY - r.top) / cell;
      var cx = Math.floor(x), cy = Math.floor(y);
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) return -1;
      // only near a square's middle, so corner-to-corner moves don't catch a side square
      var dx = x - cx - 0.5, dy = y - cy - 0.5;
      return dx * dx + dy * dy <= 0.42 * 0.42 ? cy * N + cx : -1;
    }
    var dragging = false;
    function extend(i) {
      if (i < 0) return;
      var at = trace.indexOf(i);
      if (at >= 0) { if (at === trace.length - 2) { trace.pop(); drawTrace(); showWord(traceWord().toUpperCase()); } return; } // back up one
      if (trace.length && NEAR[trace[trace.length - 1]].indexOf(i) < 0) return;
      trace.push(i);
      drawTrace();
      showWord(traceWord().toUpperCase());
    }
    gridEl.addEventListener("pointerdown", function (e) {
      if (status !== "playing" || e.button > 0) return;
      e.preventDefault();
      if (gridEl.setPointerCapture) gridEl.setPointerCapture(e.pointerId);
      dragging = true; typed = ""; trace = [];
      extend(squareAt(e));
    });
    gridEl.addEventListener("pointermove", function (e) { if (dragging) extend(squareAt(e)); });
    function release() {
      if (!dragging) return;
      dragging = false;
      var w = trace.length ? traceWord() : "";
      trace = [];
      drawTrace();
      if (w.length >= 3) submit(w); else if (w) showWord("");
    }
    gridEl.addEventListener("pointerup", release);
    gridEl.addEventListener("pointercancel", release);

    function onKey(e) {
      if (!active || status !== "playing" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key;
      if (/^[a-zA-Z]$/.test(k)) typed += k.toLowerCase();
      else if (k === "Backspace") typed = typed.slice(0, -1);
      else if (k === "Enter") { e.preventDefault(); var w = typed; typed = ""; trace = []; drawTrace(); submit(w); return; }
      else if (k === "Escape") typed = "";
      else return;
      e.preventDefault();
      trace = board ? pathFor(board.grid, typed) || [] : [];
      drawTrace();
      showWord(typed.toUpperCase(), typed && !trace.length ? "bad" : "");
    }
    document.addEventListener("keydown", onKey);
    startBtn.addEventListener("click", start);
    againBtn.addEventListener("click", start);
    playBtn.addEventListener("click", start);
    root.addEventListener("resize", function () { if (active) size(); });

    function ready() {
      if (dict) return Promise.resolve(dict);
      return (opts.words || Promise.reject(new Error("no words"))).then(function (w) { dict = new Dict(w); return dict; });
    }

    return {
      show: function () {
        active = true; size(); showBest(); stats();
        letters();
        if (status === "playing") run();
        // the round starts right away, with no box to tap first (Oliver)
        ready().then(function () { if (active && status === "ready") start(); });
      },
      hide: function () {
        active = false;
        if (status === "playing") { left = ROUND_MS - (performance.now() - t0); stop(); }
      },
      readColors: function () {},
      frame: gridEl,
      start: function () { return ready().then(start); },
      end: end,
      submit: submit,
      squareCentre: function (i) { var r = gridEl.getBoundingClientRect(); return { x: r.left + ((i % N) + 0.5) * cell, y: r.top + (Math.floor(i / N) + 0.5) * cell }; },
      pathFor: function (w) { return pathFor(board.grid, w); },
      get board() { return board; },
      get status() { return status; },
      get left() { return left; },
      set left(v) { left = v; if (status === "playing") run(); },
      best: best,
    };
  }

  var api = { Board: Board, Dict: Dict, solve: solve, pathFor: pathFor, points: points, mount: mount, N: N };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Huntism = api;
})(typeof window !== "undefined" ? window : this);
