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
    var K = root.ArcadeKit;
    wrap.classList.add("game");
    var bar = K.bar();
    var missEl = bar.stat("Misses"), streakEl = bar.stat("Streak"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var mainBtn = bar.button("Give up"); // Play again once it's over
    wrap.appendChild(bar.el);
    // the drawing: the gallows in bold ink, the figure waiting as a thin
    // outline, and each miss inking in one part of it
    var art = document.createElementNS(SVG, "svg");
    art.setAttribute("viewBox", "0 0 200 176");
    art.setAttribute("class", "hm-art");
    art.setAttribute("aria-hidden", "true");
    function group(cls) { var g = document.createElementNS(SVG, "g"); g.setAttribute("class", cls); art.appendChild(g); return g; }
    var frame = group("hm-frame");
    ["M14 172H112", "M44 172V8", "M34 8H140", "M46 42L78 10"].forEach(function (d) { frame.appendChild(line(d)); });
    var hung = group("hm-hung"); // rope and figure swing together
    var FIGURE = [
      "M136 36a15 15 0 1 1 0 30a15 15 0 1 1 0-30", // head
      "M136 66V112", "M136 78L112 98", "M136 78L160 98", "M136 112L116 144", "M136 112L156 144",
    ];
    var rope = line("M136 8V36");
    rope.setAttribute("class", "hm-rope");
    hung.appendChild(rope);
    FIGURE.forEach(function (d) { var p = line(d); p.setAttribute("class", "hm-ghost"); hung.appendChild(p); });
    var parts = FIGURE.map(function (d) {
      var p = line(d);
      p.setAttribute("class", "hm-part");
      p.setAttribute("pathLength", "1");
      hung.appendChild(p);
      return p;
    });
    var field = el("div", "gs-field hm-field");
    field.appendChild(art);
    var slots = el("div", "hm-word");
    slots.setAttribute("aria-live", "polite");
    field.appendChild(slots);
    wrap.appendChild(field);

    var pad = K.keyboard(false), kb = pad.el, keyEls = pad.keys;
    wrap.appendChild(kb);
    container.appendChild(wrap);

    function showStats() {
      missEl.textContent = (game ? game.misses() : 0) + "/" + MISSES;
      streakEl.textContent = stats.streak;
      bestStat.textContent = stats.best || "\u2013";
    }
    function size() {
      var n = game ? game.word.length : 8, r = K.room(field);
      var t = Math.floor(Math.max(26, Math.min(56, (r.w - 8 * (n - 1)) / n)));
      slots.style.setProperty("--gs-tile", t + "px");
      art.style.height = Math.max(110, Math.min(300, r.h - t - 24)) + "px";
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
      mainBtn.textContent = "Give up";
      mainBtn.classList.remove("is-again");
      hung.classList.remove("hm-swing");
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
      mainBtn.textContent = "Play again";
      mainBtn.classList.add("is-again");
      mainBtn.focus({ preventScroll: true });
      persist();
      showStats();
      if (game.status === "won") [].forEach.call(slots.children, function (t, i) { if (t.animate) t.animate([{ transform: "none" }, { transform: "translateY(-10px)", offset: 0.4 }, { transform: "none" }], { duration: 380, delay: 60 + i * 60, easing: "cubic-bezier(.3,.6,.4,1)" }); });
      else hung.classList.add("hm-swing");
      if (game.status === "won") K.sfx.win(); else K.sfx.lose();
      K.say((game.status === "won" ? "Solved: " : "The word was ") + game.word);
      if (newBest && opts.onRecord) opts.onRecord();
    }
    function press(c) {
      if (!game) return;
      if (game.status !== "playing") { if (c === "Enter") begin(); return; }
      if (!/^[a-z]$/.test(c)) return;
      var before = game.misses(), res = game.guess(c);
      if (res === "used" || res === "over") return;
      var hit = game.misses() === before, was = [].map.call(slots.children, function (t) { return t.textContent; });
      paint(hit ? undefined : before);
      if (hit) [].forEach.call(slots.children, function (t, i) { if (t.textContent && !was[i] && t.animate) t.animate([{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 200, delay: i * 25, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" }); });
      if (res !== "won" && res !== "lost") { if (hit) K.sfx.right(game.tried.length - before - 3); else K.sfx.wrong(); }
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
    K.sure(mainBtn, function () { return game && game.status === "playing"; }, function () {
      if (!game) return;
      if (game.status === "playing") { game.status = "lost"; paint(); finish(); } else begin();
    });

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
