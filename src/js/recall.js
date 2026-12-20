/*
 * Recallism.: name everything in a list from memory before the time runs
 * out (Presidents, Elements, Bible Books, FBS Teams, FBS Mascots, Pro Teams). Typing works like Geographism: no Enter, a
 * name counts the moment it's complete, and case, accents and punctuation
 * don't matter. Every item with the same key fills at once (both Adamses).
 * Records: "best:recall:<set>" { n, ms, date } (more named, then faster).
 */
(function (root) {
  "use strict";
  var DELAY_MS = 600; // a name that's the start of another unnamed one waits a moment

  // ---------------------------------------------------------------- rules
  function Game(set, answers) {
    var A = answers || root.GeoAnswers;
    this.set = set;
    this.found = new Set(); // keys
    this.index = new Map(); // typed variant -> key
    this.all = [];
    var self = this, seen = {};
    set.items.forEach(function (it) {
      if (seen[it.key]) return;
      seen[it.key] = true;
      [it.key].concat((set.say && set.say[it.key]) || []).forEach(function (a) {
        A.variants(a).forEach(function (v) {
          if (self.index.has(v) && self.index.get(v) !== it.key) throw new Error("'" + v + "' is used twice");
          if (!self.index.has(v)) { self.index.set(v, it.key); self.all.push([v, it.key]); }
        });
      });
    });
    this.normalize = A.normalize;
  }
  Game.prototype.total = function () { return this.set.items.length; };
  Game.prototype.score = function () {
    var f = this.found;
    return this.set.items.filter(function (it) { return f.has(it.key); }).length;
  };
  // { key, delay } for text that names something not named yet, else null
  Game.prototype.match = function (text) {
    var n = this.normalize(text);
    if (!n) return null;
    var key = this.index.get(n);
    if (!key || this.found.has(key)) return null;
    for (var i = 0; i < this.all.length; i++) {
      var v = this.all[i][0], k = this.all[i][1];
      if (k !== key && !this.found.has(k) && v.length > n.length && v.lastIndexOf(n, 0) === 0) return { key: key, delay: true };
    }
    return { key: key, delay: false };
  };
  Game.prototype.name = function (key) {
    if (this.found.has(key)) return [];
    this.found.add(key);
    var out = [];
    this.set.items.forEach(function (it, i) { if (it.key === key) out.push(i); });
    return out;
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

  // opts: load, save, fmtDate, set (a RECALL_SETS entry)
  function mount(container, opts) {
    opts = opts || {};
    var set = opts.set;
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var BEST = "best:recall:" + set.id, LIMIT = set.minutes * 60000;
    var active = false, game = null, status = "ready", left = LIMIT, t0 = 0, tick = null, pending = null;

    var wrap = el("div", "rc-game rc-" + set.layout);
    var bar = el("div", "mine-bar rc-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var scoreEl = stat("Named"), timeEl = stat("Time"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var giveBtn = el("button", "ghost-btn", "Give up"); // "Play again" once it's over
    giveBtn.type = "button";
    giveBtn.hidden = true;
    tools.appendChild(giveBtn);
    bar.appendChild(tools);
    var head = el("div", "rc-head"); // stays in view while a long list scrolls
    head.appendChild(bar);
    wrap.appendChild(head);

    var answerRow = el("label", "rc-answer");
    answerRow.appendChild(el("span", "rc-answer-label", "Answer:"));
    var input = el("input", "rc-input");
    input.type = "text";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.setAttribute("autocorrect", "off");
    answerRow.appendChild(input);
    head.appendChild(answerRow);

    var field = el("div", "rc-field");
    var board = el("div", "rc-board");
    board.setAttribute("role", "list");
    board.setAttribute("aria-label", set.name);
    var groups = {};
    if (set.layout === "groups") {
      board.removeAttribute("role");
      board.removeAttribute("aria-label");
      if (set.items.some(function (it) { return it.clue; })) wrap.classList.add("rc-clued");
    }
    var cells = set.items.map(function (it) {
      var c = el("div", "rc-cell");
      c.setAttribute("role", "listitem");
      if (set.layout === "groups") {
        // a heading per group (conference, league, testament) with its own list
        var g = groups[it.group];
        if (!g) {
          g = groups[it.group] = el("div", "rc-group");
          g.appendChild(el("div", "rc-group-name", it.group));
          var list = el("div", "rc-group-list");
          list.setAttribute("role", "list");
          list.setAttribute("aria-label", it.group);
          g.appendChild(list);
          board.appendChild(g);
        }
        if (it.clue) c.appendChild(el("span", "rc-clue", it.clue));
        else c.appendChild(el("span", "rc-num", String(it.n)));
        c.appendChild(el("span", "rc-name", ""));
        g.lastChild.appendChild(c);
        return c;
      }
      if (set.layout === "table") {
        c.style.gridRow = it.row;
        c.style.gridColumn = it.col;
        c.appendChild(el("span", "rc-num", String(it.n)));
        c.appendChild(el("span", "rc-sym", ""));
      } else {
        c.appendChild(el("span", "rc-num", String(it.n)));
        c.appendChild(el("span", "rc-name", ""));
      }
      board.appendChild(c);
      return c;
    });
    field.appendChild(board);
    var cover = el("div", "mine-note rc-cover");
    var coverTitle = el("p", "tet-over-title", set.items.length + " " + set.name.toLowerCase());
    var coverText = el("p", "mine-note-text", "");
    var startBtn = el("button", "play-btn small", "Start");
    startBtn.type = "button";
    cover.appendChild(coverTitle);
    cover.appendChild(coverText);
    cover.appendChild(startBtn);
    cover.hidden = true; // no box before the game (Oliver): the clock starts at your first letter
    field.appendChild(cover);
    wrap.appendChild(field);
    container.appendChild(wrap);

    function best() { return load(BEST, null); }
    function showBest() { var b = best(); bestStat.textContent = b ? b.n + "/" + set.items.length : "\u2013"; }
    function stats() {
      scoreEl.textContent = (game ? game.score() : 0) + "/" + set.items.length;
      timeEl.textContent = clock(left);
    }
    function fill(i, missed) {
      var it = set.items[i], c = cells[i];
      c.classList.toggle("found", !missed);
      c.classList.toggle("missed", !!missed);
      if (set.layout === "table") { c.querySelector(".rc-sym").textContent = it.sym; c.title = it.name; }
      else c.querySelector(".rc-name").textContent = it.name;
      if (it.full) c.title = it.full;
    }
    function clearBoard() {
      cells.forEach(function (c, i) {
        c.classList.remove("found", "missed", "flash");
        c.removeAttribute("title");
        c.querySelector(set.layout === "table" ? ".rc-sym" : ".rc-name").textContent = "";
      });
    }

    function run() {
      stop();
      t0 = performance.now();
      var from = left;
      tick = setInterval(function () {
        left = from - (performance.now() - t0);
        if (left <= 0) { left = 0; end("time"); }
        stats();
      }, 200);
    }
    function stop() { if (tick) { clearInterval(tick); tick = null; } }

    function start(keep) {
      game = new Game(set);
      status = "playing";
      left = LIMIT;
      clearBoard();
      cover.hidden = true;
      giveBtn.hidden = false;
      giveBtn.textContent = "Give up"; giveBtn.classList.remove("is-again");
      input.disabled = false;
      if (!keep) input.value = "";
      input.placeholder = "";
      stats();
      run();
      input.focus({ preventScroll: true });
    }
    function accept(key) {
      clearTimeout(pending);
      pending = null;
      var hit = game.name(key);
      hit.forEach(function (i) {
        fill(i, false);
        cells[i].classList.remove("flash");
        void cells[i].offsetWidth;
        cells[i].classList.add("flash");
      });
      input.value = "";
      stats();
      if (game.score() === set.items.length) end("done");
    }
    function check() {
      if (status === "ready" && input.value.trim()) start(true);
      if (status !== "playing") return;
      clearTimeout(pending);
      pending = null;
      var r = game.match(input.value);
      if (!r) return;
      if (!r.delay) return accept(r.key);
      pending = setTimeout(function () {
        var again = status === "playing" && game.match(input.value);
        if (again && again.key === r.key) accept(r.key);
      }, DELAY_MS);
    }
    function end(why) {
      if (status !== "playing") return;
      status = "over";
      stop();
      clearTimeout(pending);
      input.disabled = true;
      input.value = "";
      giveBtn.textContent = "Play again";
      giveBtn.classList.add("is-again");
      var n = game.score(), ms = LIMIT - left;
      set.items.forEach(function (it, i) { if (!game.found.has(it.key)) fill(i, true); });
      var b = best(), isBest = n > 0 && (!b || n > b.n || (n === b.n && ms < b.ms));
      if (isBest) save(BEST, { n: n, ms: Math.round(ms), date: Date.now() });
      bestLabel.textContent = isBest ? "New best" : "Best";
      showBest();
      stats();
      // no box over the board at the end, so every answer stays in view: the
      // result sits in the (now closed) answer box instead
      input.placeholder = (n === set.items.length ? "All " + n + "!" : n + " of " + set.items.length) + " in " + clock(ms) + "." + (isBest ? " New best!" : b ? " Best: " + b.n + "." : "");
      if (opts.onRecord && isBest) opts.onRecord();
    }

    input.addEventListener("input", check);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });
    startBtn.addEventListener("click", function () { start(); });
    // after a game: back to an empty board, the clock waiting for your first letter
    function reset() {
      stop();
      status = "ready";
      game = null;
      left = LIMIT;
      clearBoard();
      giveBtn.hidden = true;
      giveBtn.classList.remove("is-again");
      bestLabel.textContent = "Best";
      input.disabled = false;
      input.value = "";
      input.placeholder = "";
      stats();
      input.focus({ preventScroll: true });
    }
    giveBtn.addEventListener("click", function () { if (status === "playing") end("giveup"); else reset(); });
    stats();

    return {
      show: function () {
        active = true; showBest(); stats();
        if (status === "playing") run();
        if (status !== "over") input.focus({ preventScroll: true });
      },
      hide: function () {
        active = false;
        if (status === "playing") stop();
      },
      readColors: function () {},
      frame: field,
      start: start,
      end: end,
      type: function (s) { input.value = s; check(); },
      get game() { return game; },
      get status() { return status; },
      get left() { return left; },
      set left(v) { left = v; if (status === "playing") run(); },
      best: best,
    };
  }

  var api = { Game: Game, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Recall = api;
})(typeof window !== "undefined" ? window : this);
