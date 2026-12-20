/*
 * Ladder (Wordism.): turn the top word into the bottom word one letter at a
 * time. Every step must be a real 4-letter word. Par is the fewest steps
 * through everyday words; any dictionary word counts as a step, so beating
 * par is possible. Letters already where the bottom word has them are solid.
 * Records: "ladder:stats" { played, par, streak, best, bestDate } and
 * "best:ladder" { streak, date } (ladders in a row finished in par).
 */
(function (root) {
  "use strict";
  var LEN = 4;
  var KEY_ROWS = ["qwertyuiop", "asdfghjkl", "+zxcvbnm-"];

  // ---------------------------------------------------------------- rules
  function fourOf(list) { return list.filter(function (w) { return w.length === LEN; }); }
  function Words(words) {
    var common = fourOf(words.common), all = new Set(common.concat(fourOf(words.extra)));
    var cset = new Set(common), every = new Set(words.common);
    // everyday words only for the ends: no plurals or -ed forms
    this.ends = common.filter(function (w) {
      if (/s$/.test(w) && !/ss$/.test(w) && (every.has(w.slice(0, -1)) || every.has(w.slice(0, -2)))) return false;
      if (/ed$/.test(w) && (every.has(w.slice(0, -2)) || every.has(w.slice(0, -1)))) return false;
      return true;
    });
    this.common = common;
    this.cset = cset;
    this.all = all;
    // pattern buckets ("_old") for neighbours through everyday words
    var b = this.buckets = new Map();
    common.forEach(function (w) {
      for (var i = 0; i < LEN; i++) {
        var k = w.slice(0, i) + "_" + w.slice(i + 1);
        if (!b.has(k)) b.set(k, []);
        b.get(k).push(w);
      }
    });
  }
  Words.prototype.near = function (w) {
    var out = [];
    for (var i = 0; i < LEN; i++) {
      var list = this.buckets.get(w.slice(0, i) + "_" + w.slice(i + 1)) || [];
      for (var j = 0; j < list.length; j++) if (list[j] !== w) out.push(list[j]);
    }
    return out;
  };
  // shortest path from a to b through everyday words, or null
  Words.prototype.path = function (a, b) {
    var prev = new Map([[a, null]]), q = [a];
    for (var h = 0; h < q.length; h++) {
      var w = q[h];
      if (w === b) break;
      var n = this.near(w);
      for (var i = 0; i < n.length; i++) if (!prev.has(n[i])) { prev.set(n[i], w); q.push(n[i]); }
    }
    if (!prev.has(b)) return null;
    var out = [];
    for (var x = b; x !== null; x = prev.get(x)) out.unshift(x);
    return out;
  };
  // a random ladder whose par is 4 or 5 steps
  Words.prototype.make = function (rnd) {
    rnd = rnd || Math.random;
    var ends = this.ends, endSet = new Set(ends);
    for (var tries = 0; tries < 400; tries++) {
      var a = ends[Math.floor(rnd() * ends.length)];
      // breadth-first from a, keeping words 4 and 5 steps away
      var dist = new Map([[a, 0]]), q = [a], far = [];
      for (var h = 0; h < q.length; h++) {
        var w = q[h], d = dist.get(w);
        if (d >= 4 && endSet.has(w)) far.push(w);
        if (d >= 5) continue;
        var n = this.near(w);
        for (var i = 0; i < n.length; i++) if (!dist.has(n[i])) { dist.set(n[i], d + 1); q.push(n[i]); }
      }
      if (!far.length) continue;
      var b = far[Math.floor(rnd() * far.length)];
      return { start: a, target: b, par: dist.get(b), path: this.path(a, b) };
    }
    return { start: "cold", target: "warm", par: 4, path: this.path("cold", "warm") };
  };
  Words.prototype.isWord = function (w) { return this.all.has(w); };
  function diff(a, b) {
    var n = 0;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
    return n;
  }

  function Game(words, puzzle) {
    this.words = words;
    this.start = puzzle.start;
    this.target = puzzle.target;
    this.par = puzzle.par;
    this.path = puzzle.path || words.path(puzzle.start, puzzle.target);
    this.steps = []; // words played after the start (the last is the target once won)
    this.status = "playing";
  }
  Game.prototype.last = function () { return this.steps.length ? this.steps[this.steps.length - 1] : this.start; };
  // "short", "same" (not one letter), "used", "unknown", or "ok"/"won"
  Game.prototype.play = function (w) {
    if (this.status !== "playing") return "over";
    if (w.length !== LEN) return "short";
    if (diff(w, this.last()) !== 1) return "same";
    if (w === this.start || this.steps.indexOf(w) >= 0) return "used";
    if (!this.words.isWord(w) && w !== this.target) return "unknown";
    this.steps.push(w);
    if (w === this.target) { this.status = "won"; return "won"; }
    return "ok";
  };
  Game.prototype.undo = function () { if (this.status === "playing" && this.steps.length) this.steps.pop(); };
  Game.prototype.giveUp = function () { if (this.status === "playing") this.status = "lost"; };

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
    var active = false, words = null, game = null, typed = "";
    var stats = load("ladder:stats", null) || { played: 0, par: 0, streak: 0, best: 0, bestDate: 0 };

    var wrap = el("div", "gs ld");
    var bar = el("div", "mine-bar gs-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var stepsEl = stat("Steps"), parEl = stat("Par"), streakEl = stat("Streak"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var actBtn = el("button", "ghost-btn", "Give up"); // "Next ladder" once it's over
    actBtn.type = "button";
    tools.appendChild(actBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var board = el("div", "gs-board ld-board");
    board.setAttribute("aria-label", "Ladder");
    var field = el("div", "gs-field ld-field");
    field.appendChild(board);
    wrap.appendChild(field);
    var msg = el("p", "gs-msg");
    msg.setAttribute("aria-live", "polite");
    wrap.appendChild(msg);

    var kb = el("div", "gs-keys");
    kb.setAttribute("aria-label", "Keyboard");
    KEY_ROWS.forEach(function (line) {
      var kr = el("div", "gs-key-row");
      line.split("").forEach(function (ch) {
        var b = el("button", "gs-key");
        b.type = "button";
        if (ch === "+") { b.textContent = "Enter"; b.classList.add("wide"); b.setAttribute("data-k", "Enter"); }
        else if (ch === "-") {
          b.classList.add("wide");
          b.setAttribute("data-k", "Backspace");
          b.setAttribute("aria-label", "Delete");
          b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5m0-5l-5 5"/></svg>';
        } else { b.textContent = ch.toUpperCase(); b.setAttribute("data-k", ch); }
        kr.appendChild(b);
      });
      kb.appendChild(kr);
    });
    wrap.appendChild(kb);
    container.appendChild(wrap);

    function rowCount() {
      // start, the words so far, the row you're typing, empty rungs up to par, then the bottom word
      if (!game) return 0;
      var middle = game.status === "won" ? game.steps.length - 1 : game.status === "lost" ? game.path.length - 2 : Math.max(game.par - 1, game.steps.length + 1);
      return middle + 2;
    }
    function size() {
      var phone = root.innerWidth < 760;
      var rows = Math.max(6, rowCount());
      var w = Math.min(container.clientWidth || 400, 360);
      var h = root.innerHeight - (phone ? 440 : 490);
      var t = Math.floor(Math.max(28, Math.min(58, (w - 24) / LEN, (h - 6 * rows) / rows)));
      board.style.setProperty("--gs-tile", t + "px");
    }
    root.addEventListener("resize", function () { if (active) size(); });

    function showStats() {
      stepsEl.textContent = game ? (game.status === "lost" ? "\u2013" : game.steps.length) : 0;
      parEl.textContent = game ? game.par : "\u2013";
      streakEl.textContent = stats.streak;
      bestStat.textContent = stats.best || "\u2013";
    }

    function row(word, cls, cursor) {
      var r = el("div", "gs-row ld-row " + (cls || ""));
      for (var c = 0; c < LEN; c++) {
        var ch = word ? word[c] || "" : "";
        var t = el("div", "gs-tile");
        t.textContent = ch ? ch.toUpperCase() : "";
        if (ch) t.classList.add("filled");
        // a letter already where the bottom word has it is solid
        if (ch && cls !== "ld-now" && cls !== "ld-end" && game && ch === game.target[c]) t.classList.add("right");
        if (cls === "ld-now") { t.classList.add("now"); if (c === cursor) t.classList.add("cur"); }
        if (cls === "ld-shown") t.classList.add("ld-shown-t");
        r.appendChild(t);
      }
      return r;
    }
    function paint() {
      board.textContent = "";
      if (!game) return;
      board.appendChild(row(game.start, "ld-start"));
      if (game.status === "lost") {
        // the way through, in plain letters: nothing covers the ladder
        game.path.slice(1, -1).forEach(function (w) { board.appendChild(row(w, "ld-shown")); });
      } else {
        var mids = game.status === "won" ? game.steps.slice(0, -1) : game.steps;
        mids.forEach(function (w) { board.appendChild(row(w, "ld-step")); });
        if (game.status === "playing") {
          board.appendChild(row(typed, "ld-now", typed.length < LEN ? typed.length : LEN - 1));
          for (var i = game.steps.length + 1; i < game.par - 1; i++) board.appendChild(row("", "ld-empty"));
        }
      }
      board.appendChild(row(game.target, "ld-end" + (game.status === "won" ? " ld-reached" : "")));
      size();
      showStats();
    }
    function say(text) {
      msg.textContent = text;
      clearTimeout(say.t);
      say.t = setTimeout(function () { if (msg.textContent === text) msg.textContent = ""; }, 1800);
    }
    function shake() {
      var r = board.querySelector(".ld-now");
      if (r && r.animate) r.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 280, easing: "ease-in-out" });
    }

    function persist() {
      if (game) save("ladder:game", { start: game.start, target: game.target, par: game.par, steps: game.steps, status: game.status });
    }
    function begin(saved) {
      var p = saved && words.isWord(saved.start) && words.isWord(saved.target) ? saved : words.make();
      game = new Game(words, p);
      if (saved && p === saved) (saved.steps || []).forEach(function (w) { game.play(w); });
      typed = "";
      msg.textContent = "";
      actBtn.textContent = "Give up";
      actBtn.classList.remove("is-again");
      bestLabel.textContent = "Best";
      paint();
      persist();
    }
    function finish() {
      stats.played++;
      var newBest = false;
      if (game.status === "won" && game.steps.length <= game.par) {
        stats.par++;
        stats.streak++;
        if (stats.streak > stats.best) { stats.best = stats.streak; stats.bestDate = Date.now(); newBest = true; }
      } else stats.streak = 0;
      save("ladder:stats", stats);
      if (stats.best) save("best:ladder", { streak: stats.best, date: stats.bestDate });
      bestLabel.textContent = newBest ? "New best" : "Best";
      actBtn.textContent = "Next ladder";
      actBtn.classList.add("is-again");
      persist();
      paint();
      if (game.status === "won") {
        var d = game.steps.length - game.par;
        msg.textContent = d < 0 ? "Under par!" : d === 0 ? "In par." : d + " over par.";
      }
    }
    function enter() {
      if (!game || game.status !== "playing") return;
      var res = game.play(typed);
      if (res === "short") { say("Not enough letters"); shake(); return; }
      if (res === "same") { say("Change one letter"); shake(); return; }
      if (res === "used") { say("Already on the ladder"); shake(); return; }
      if (res === "unknown") { say("Not in the dictionary"); shake(); return; }
      typed = "";
      persist();
      if (res === "won") return finish();
      paint();
    }
    function press(k) {
      if (!game) return;
      if (game.status !== "playing") { if (k === "Enter") begin(); return; }
      if (k === "Enter") enter();
      else if (k === "Backspace") {
        // an empty row steps back up the ladder
        if (typed) typed = typed.slice(0, -1);
        else { game.undo(); persist(); }
        paint();
      } else if (/^[a-z]$/.test(k) && typed.length < LEN) {
        typed += k;
        paint();
      }
    }
    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key;
      if (k === "Enter" && e.target && e.target.tagName === "BUTTON" && !e.target.classList.contains("gs-key") && e.target.offsetParent) return;
      if (k === "Enter" || k === "Backspace") { e.preventDefault(); press(k); }
      else if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); press(k.toLowerCase()); }
    }
    document.addEventListener("keydown", onKey);
    kb.addEventListener("click", function (e) {
      var b = e.target.closest(".gs-key");
      if (!b) return;
      press(b.getAttribute("data-k"));
      if (e.detail > 0) b.blur();
    });
    actBtn.addEventListener("click", function () {
      if (game && game.status === "playing") { game.giveUp(); finish(); }
      else begin();
    });

    function ready() {
      if (words) return Promise.resolve(words);
      return (opts.words || Promise.reject(new Error("no words"))).then(function (w) { words = new Words(w); return words; });
    }
    return {
      show: function () {
        active = true;
        showStats();
        ready().then(function () {
          if (game) { paint(); return; }
          var g = load("ladder:game", null);
          begin(g && g.status === "playing" ? g : null);
        });
      },
      hide: function () { active = false; },
      readColors: function () {},
      get frame() { return board; },
      press: press,
      type: function (w) { w.split("").forEach(press); },
      get game() { return game; },
      get stats() { return stats; },
      get words() { return words; },
      newLadder: function (p) { begin(p); },
    };
  }

  var api = { Words: Words, Game: Game, mount: mount, diff: diff };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Ladder = api;
})(typeof window !== "undefined" ? window : this);
