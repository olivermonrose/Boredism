/*
 * Hangman (Wordism.): guess the hidden word a letter at a time. Six wrong
 * letters and the drawing is finished and the round is lost. Words are
 * everyday words of 6 to 9 letters (no plurals or -ed forms), a new one
 * every round. Records: "hangman:stats" { played, won, streak, best,
 * bestDate } and "best:hangman" { streak, date }.
 */
(function (root) {
  "use strict";
  var MISSES = 6;
  var KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

  // ---------------------------------------------------------------- rules
  function pool(words) {
    var every = new Set(words.common);
    return words.common.filter(function (w) {
      if (w.length < 6 || w.length > 9) return false;
      if (/s$/.test(w) && !/ss$/.test(w) && (every.has(w.slice(0, -1)) || every.has(w.slice(0, -2)))) return false;
      if (/ed$/.test(w) && (every.has(w.slice(0, -2)) || every.has(w.slice(0, -1)))) return false;
      if (/ing$/.test(w) && (every.has(w.slice(0, -3)) || every.has(w.slice(0, -3) + "e"))) return false;
      return true;
    });
  }
  function Game(word) {
    this.word = word;
    this.tried = []; // letters in the order guessed
    this.status = "playing";
  }
  Game.prototype.misses = function () {
    var w = this.word;
    return this.tried.filter(function (c) { return w.indexOf(c) < 0; }).length;
  };
  Game.prototype.shown = function () {
    var t = this.tried;
    return this.word.split("").map(function (c) { return t.indexOf(c) >= 0 ? c : ""; });
  };
  // "used", "hit", "miss", "won", "lost"
  Game.prototype.guess = function (c) {
    if (this.status !== "playing") return "over";
    if (this.tried.indexOf(c) >= 0) return "used";
    this.tried.push(c);
    if (this.word.indexOf(c) < 0) {
      if (this.misses() >= MISSES) { this.status = "lost"; return "lost"; }
      return "miss";
    }
    if (this.shown().indexOf("") < 0) { this.status = "won"; return "won"; }
    return "hit";
  };

  // ---------------------------------------------------------------- screen
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  var SVG = "http://www.w3.org/2000/svg";
  function line(d) {
    var p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    return p;
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, words = null, game = null;
    var stats = load("hangman:stats", null) || { played: 0, won: 0, streak: 0, best: 0, bestDate: 0 };

    var wrap = el("div", "gs hm");
    var bar = el("div", "mine-bar gs-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var missEl = stat("Misses"), streakEl = stat("Streak"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var againBtn = el("button", "ghost-btn is-again", "Play again");
    againBtn.type = "button";
    againBtn.hidden = true;
    tools.appendChild(againBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    // the drawing: a frame that's always there, and six strokes that draw in
    var art = document.createElementNS(SVG, "svg");
    art.setAttribute("viewBox", "0 0 160 150");
    art.setAttribute("class", "hm-art");
    art.setAttribute("aria-hidden", "true");
    var frame = document.createElementNS(SVG, "g");
    frame.setAttribute("class", "hm-frame");
    ["M20 142H100", "M44 142V10", "M44 10H112", "M112 10V30", "M44 36L70 10"].forEach(function (d) { frame.appendChild(line(d)); });
    art.appendChild(frame);
    var parts = [
      "M112 30a13 13 0 1 1 0 26a13 13 0 1 1 0-26", // head
      "M112 56V98", "M112 66L92 84", "M112 66L132 84", "M112 98L96 124", "M112 98L128 124",
    ].map(function (d) {
      var p = line(d);
      p.setAttribute("class", "hm-part");
      p.setAttribute("pathLength", "1");
      art.appendChild(p);
      return p;
    });
    var field = el("div", "gs-field hm-field");
    field.appendChild(art);
    var slots = el("div", "hm-word");
    slots.setAttribute("aria-live", "polite");
    field.appendChild(slots);
    wrap.appendChild(field);

    var kb = el("div", "gs-keys");
    kb.setAttribute("aria-label", "Keyboard");
    var keyEls = {};
    KEY_ROWS.forEach(function (lineKeys) {
      var kr = el("div", "gs-key-row");
      lineKeys.split("").forEach(function (ch) {
        var b = el("button", "gs-key", ch.toUpperCase());
        b.type = "button";
        b.setAttribute("data-k", ch);
        keyEls[ch] = b;
        kr.appendChild(b);
      });
      kb.appendChild(kr);
    });
    wrap.appendChild(kb);
    container.appendChild(wrap);

    function showStats() {
      missEl.textContent = (game ? game.misses() : 0) + "/" + MISSES;
      streakEl.textContent = stats.streak;
      bestStat.textContent = stats.best || "\u2013";
    }
    function size() {
      var phone = root.innerWidth < 760;
      var n = game ? game.word.length : 8;
      var w = Math.min(container.clientWidth || 400, 520);
      var t = Math.floor(Math.max(28, Math.min(54, (w - 8 * (n - 1)) / n)));
      slots.style.setProperty("--gs-tile", t + "px");
      art.style.height = (phone ? Math.max(110, Math.min(170, root.innerHeight - 560)) : 170) + "px";
    }
    root.addEventListener("resize", function () { if (active) size(); });

    function paint(drawn) {
      if (!game) return;
      var shown = game.shown(), over = game.status !== "playing";
      slots.textContent = "";
      game.word.split("").forEach(function (c, i) {
        var t = el("div", "gs-tile hm-slot");
        if (shown[i]) { t.textContent = c.toUpperCase(); t.classList.add("filled"); }
        else if (over) { t.textContent = c.toUpperCase(); t.classList.add("hm-missed"); } // the letters you didn't get, plain
        slots.appendChild(t);
      });
      slots.setAttribute("aria-label", shown.map(function (c) { return c ? c.toUpperCase() : "blank"; }).join(" "));
      var m = game.misses();
      parts.forEach(function (p, i) {
        var on = i < m;
        if (on && drawn === i) {
          p.classList.remove("on");
          void p.getBoundingClientRect();
        }
        p.classList.toggle("on", on);
      });
      for (var ch in keyEls) {
        var k = keyEls[ch], used = game.tried.indexOf(ch) >= 0;
        k.className = "gs-key" + (used ? (game.word.indexOf(ch) >= 0 ? " right" : " out") : "");
        k.disabled = over || used;
      }
      showStats();
    }
    function persist() { if (game) save("hangman:game", { word: game.word, tried: game.tried, status: game.status }); }
    function begin(saved) {
      game = new Game(saved ? saved.word : words[Math.floor(Math.random() * words.length)]);
      if (saved) saved.tried.forEach(function (c) { game.guess(c); });
      againBtn.hidden = true;
      bestLabel.textContent = "Best";
      size();
      paint();
      persist();
    }
    function finish() {
      stats.played++;
      var newBest = false;
      if (game.status === "won") {
        stats.won++;
        stats.streak++;
        if (stats.streak > stats.best) { stats.best = stats.streak; stats.bestDate = Date.now(); newBest = true; }
      } else stats.streak = 0;
      save("hangman:stats", stats);
      if (stats.best) save("best:hangman", { streak: stats.best, date: stats.bestDate });
      bestLabel.textContent = newBest ? "New best" : "Best";
      againBtn.hidden = false;
      againBtn.focus({ preventScroll: true });
      persist();
      showStats();
    }
    function press(c) {
      if (!game) return;
      if (game.status !== "playing") { if (c === "Enter") begin(); return; }
      if (!/^[a-z]$/.test(c)) return;
      var before = game.misses(), res = game.guess(c);
      if (res === "used" || res === "over") return;
      paint(game.misses() > before ? before : undefined);
      persist();
      if (res === "won" || res === "lost") { paint(); finish(); }
    }
    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "Enter" && e.target && e.target.tagName === "BUTTON" && e.target.offsetParent) return;
      if (e.key === "Enter") { e.preventDefault(); press("Enter"); }
      else if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); press(e.key.toLowerCase()); }
    }
    document.addEventListener("keydown", onKey);
    kb.addEventListener("click", function (e) {
      var b = e.target.closest(".gs-key");
      if (!b) return;
      press(b.getAttribute("data-k"));
      if (e.detail > 0) b.blur();
    });
    againBtn.addEventListener("click", function () { begin(); });

    function ready() {
      if (words) return Promise.resolve(words);
      return (opts.words || Promise.reject(new Error("no words"))).then(function (w) { words = pool(w); return words; });
    }
    return {
      show: function () {
        active = true;
        showStats();
        ready().then(function () {
          if (game) { size(); paint(); return; }
          var g = load("hangman:game", null);
          begin(g && g.status === "playing" && g.word ? g : null);
        });
      },
      hide: function () { active = false; },
      readColors: function () {},
      get frame() { return field; },
      press: press,
      get game() { return game; },
      get stats() { return stats; },
      newWord: function (w) { begin({ word: w, tried: [] }); },
    };
  }

  var api = { Game: Game, pool: pool, mount: mount, MISSES: MISSES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Hangman = api;
})(typeof window !== "undefined" ? window : this);
