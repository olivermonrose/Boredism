/* Guessism: find the five-letter word in six tries. A new word every time,
 * as many as you like (no word of the day).
 *
 * After each guess every letter is marked:
 *   right   in the word, in that spot      solid ink square, paper letter
 *   moved   in the word, somewhere else    thick ink ring, ink letter
 *   out     not in the word (any more)     washed-out square, faint letter
 * Three different shapes, not just shades, so they read in the dark look too
 * (Oliver couldn't tell grey from ink there); a key under the keyboard.
 * Typing: tap any square of the row you're on to type there, so you can
 * leave gaps (M _ _ E R) while you think. Arrows move, Backspace clears.
 * Repeated letters count properly: a letter is only marked right or moved as
 * many times as it's in the word.
 *
 * Words come from data/words.js (answers to pick from, and every word that
 * may be guessed). score() and Game are the rules alone, for Node tests.
 */
(function (root) {
  "use strict";

  var RIGHT = 2, MOVED = 1, OUT = 0;
  var LEN = 5, TRIES = 6;

  // marks for each letter of guess against answer
  function score(guess, answer) {
    var marks = [0, 0, 0, 0, 0], left = {};
    for (var i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) marks[i] = RIGHT;
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (i = 0; i < LEN; i++) {
      if (marks[i] === RIGHT) continue;
      if (left[guess[i]]) { marks[i] = MOVED; left[guess[i]]--; }
    }
    return marks;
  }

  // words: { answers: [...], guesses: [...] }
  function Game(words, answer, random) {
    this.words = words;
    this.random = random || Math.random;
    if (!words.allowed) {
      words.allowed = new Set(words.answers.concat(words.guesses));
    }
    this.answer = answer || words.answers[Math.floor(this.random() * words.answers.length)];
    this.rows = []; // { word, marks }
    this.status = "playing"; // won, lost
  }
  // Returns "short", "unknown", "done" or the row added.
  Game.prototype.guess = function (word) {
    word = String(word).toLowerCase();
    if (this.status !== "playing") return "done";
    if (word.length !== LEN) return "short";
    if (!this.words.allowed.has(word)) return "unknown";
    var row = { word: word, marks: score(word, this.answer) };
    this.rows.push(row);
    if (word === this.answer) this.status = "won";
    else if (this.rows.length >= TRIES) this.status = "lost";
    return row;
  };
  // the best mark each letter has had so far (for the keyboard)
  Game.prototype.keys = function () {
    var k = {};
    this.rows.forEach(function (r) {
      for (var i = 0; i < LEN; i++) { var c = r.word[i]; if (!(c in k) || r.marks[i] > k[c]) k[c] = r.marks[i]; }
    });
    return k;
  };

  // ---------------------------------------------------------------- screen
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  var KEY_ROWS = ["qwertyuiop", "asdfghjkl", "+zxcvbnm-"]; // + Enter, - Backspace
  var MARK_CLASS = ["out", "moved", "right"];
  var REVEAL_MS = 110; // per letter

  // opts: load(key, fallback), save(key, value), fmtDate(ms), words: a promise of the lists
  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, words = null, game = null, busy = false;
    // the row being typed: a letter or "" per square, and the square that's next
    // (tap any square in the row to type there, and leave gaps while you think)
    var typed = ["", "", "", "", ""], cur = 0;
    function blank() { typed = ["", "", "", "", ""]; cur = 0; }
    var stats = load("guessism:stats", null) || { played: 0, won: 0, streak: 0, best: 0, bestDate: 0 };

    var wrap = el("div", "gs");
    // the same stat row as every game (Oliver): streak, solved, best, and Play again at the end
    var bar = el("div", "mine-bar gs-bar");
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var streakEl = stat("Streak"), solvedEl = stat("Solved"), bestStat = stat("Best");
    var bestLabel = bestStat.nextSibling;
    var barTools = el("div", "mine-tools");
    var againBtn = el("button", "ghost-btn is-again", "Play again");
    againBtn.type = "button";
    againBtn.hidden = true;
    barTools.appendChild(againBtn);
    bar.appendChild(barTools);
    wrap.appendChild(bar);
    var board = el("div", "gs-board");
    board.setAttribute("role", "grid");
    board.setAttribute("aria-label", "Guesses");
    var tiles = [];
    for (var r = 0; r < TRIES; r++) {
      var row = el("div", "gs-row");
      row.setAttribute("role", "row");
      var rt = [];
      for (var c = 0; c < LEN; c++) { var t = el("div", "gs-tile"); t.setAttribute("role", "gridcell"); row.appendChild(t); rt.push(t); }
      board.appendChild(row);
      tiles.push(rt);
    }
    var field = el("div", "gs-field");
    field.appendChild(board);
    var note = el("div", "mine-note gs-note");
    note.setAttribute("aria-live", "polite");
    var noteText = el("p", "mine-note-text");
    var nextBtn = el("button", "play-btn small", "Next word");
    nextBtn.type = "button";
    note.appendChild(noteText);
    note.appendChild(nextBtn);
    note.hidden = true;
    field.appendChild(note);
    wrap.appendChild(field);
    var msg = el("p", "gs-msg");
    msg.setAttribute("aria-live", "polite");
    wrap.appendChild(msg);

    var kb = el("div", "gs-keys");
    kb.setAttribute("aria-label", "Keyboard");
    var keyEls = {};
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
        } else { b.textContent = ch.toUpperCase(); b.setAttribute("data-k", ch); keyEls[ch] = b; }
        kr.appendChild(b);
      });
      kb.appendChild(kr);
    });
    wrap.appendChild(kb);
    var key = el("div", "gs-legend");
    key.setAttribute("aria-label", "What the marks mean");
    [["right", "Right spot"], ["moved", "Wrong spot"], ["out", "Not in the word"]].forEach(function (k) {
      var item = el("span", "gs-legend-item");
      item.appendChild(el("span", "gs-tile gs-mini " + k[0], "A"));
      item.appendChild(document.createTextNode(k[1]));
      key.appendChild(item);
    });
    // (the key to the marks lives behind "?" now, like every game's rules)
    container.appendChild(wrap);

    function size() {
      var phone = root.innerWidth < 760;
      var w = Math.min(container.clientWidth || 400, 420);
      var h = root.innerHeight - (phone ? 440 : 490); // room for the heading, stat row and keyboard
      var t = Math.floor(Math.max(36, Math.min(62, (w - 24) / 5, (h - 30) / 6)));
      board.style.setProperty("--gs-tile", t + "px");
    }
    root.addEventListener("resize", function () { if (active) size(); });
    function showStats() {
      var pct = stats.played ? Math.round(stats.won / stats.played * 100) : 0;
      streakEl.textContent = stats.streak;
      solvedEl.textContent = stats.played ? pct + "%" : "\u2013";
      bestStat.textContent = stats.best || "\u2013";
    }

    function paint(revealRow) {
      if (!game) return;
      for (var r = 0; r < TRIES; r++) for (var c = 0; c < LEN; c++) {
        var t = tiles[r][c], rowData = game.rows[r];
        var now = r === game.rows.length && game.status === "playing";
        var ch = rowData ? rowData.word[c] : now ? typed[c] : "";
        t.textContent = ch ? ch.toUpperCase() : "";
        t.className = "gs-tile" + (ch ? " filled" : "") + (now ? " now" : "") + (now && c === cur && revealRow === undefined ? " cur" : "");
        if (rowData && r !== revealRow) t.classList.add(MARK_CLASS[rowData.marks[c]]);
      }
    }
    function keysNow() {
      var k = game.keys();
      for (var ch in keyEls) keyEls[ch].className = "gs-key" + (ch in k ? " " + MARK_CLASS[k[ch]] : "");
    }

    function persist() {
      if (!game) return;
      save("guessism:game", { answer: game.answer, rows: game.rows.map(function (r) { return r.word; }), status: game.status });
    }

    function begin(answer, rows) {
      game = new Game(words, answer);
      (rows || []).forEach(function (w) { game.guess(w); });
      blank(); busy = false;
      note.hidden = true;
      msg.textContent = "";
      msg.classList.remove("gs-answer");
      againBtn.hidden = game.status === "playing";
      if (game.status !== "playing" && game.status !== "won") { msg.textContent = game.answer.toUpperCase(); msg.classList.add("gs-answer"); }
      bestLabel.textContent = "Best";
      paint();
      keysNow();
      showStats();
      persist();
    }

    function say(text) {
      msg.textContent = text;
      clearTimeout(say.t);
      say.t = setTimeout(function () { if (msg.textContent === text) msg.textContent = ""; }, 1800);
    }
    function shake() {
      var row = board.children[game.rows.length];
      if (row.animate) row.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }],
        { duration: 280, easing: "ease-in-out" });
    }

    function enter() {
      if (busy || !game || game.status !== "playing") return;
      if (typed.indexOf("") >= 0) { say("Not enough letters"); shake(); return; }
      var res = game.guess(typed.join(""));
      if (res === "unknown") { say("Not in the word list"); shake(); return; }
      var r = game.rows.length - 1;
      blank();
      persist();
      // letters turn one at a time, in e-paper steps
      busy = true;
      paint(r);
      for (var c = 0; c < LEN; c++) (function (c) {
        setTimeout(function () {
          var t = tiles[r][c];
          t.classList.add(MARK_CLASS[res.marks[c]]);
          if (t.animate) t.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: REVEAL_MS * 1.4, easing: "ease-out" });
        }, c * REVEAL_MS);
      })(c);
      setTimeout(function () {
        busy = false;
        keysNow();
        if (game.status !== "playing") finish();
      }, LEN * REVEAL_MS + 60);
    }

    function finish() {
      stats.played++;
      var newBest = false;
      if (game.status === "won") {
        stats.won++;
        stats.streak++;
        if (stats.streak > stats.best) { stats.best = stats.streak; stats.bestDate = Date.now(); newBest = true; }
        var n = game.rows.length;
        noteText.textContent = ["Got it in one!", "Got it in 2.", "Got it in 3.", "Got it in 4.", "Got it in 5.", "Got it in 6. Close one."][n - 1];
      } else {
        stats.streak = 0;
        noteText.textContent = "The word was " + game.answer.toUpperCase() + ".";
      }
      save("guessism:stats", stats);
      if (stats.best) save("best:guessism", { streak: stats.best, date: stats.bestDate });
      persist();
      showStats();
      // no box over the board (Oliver): a miss shows the word under it, and the button says Play again
      if (game.status !== "won") { clearTimeout(say.t); msg.textContent = game.answer.toUpperCase(); msg.classList.add("gs-answer"); }
      bestLabel.textContent = newBest ? "New best" : "Best";
      againBtn.hidden = false;
      againBtn.focus({ preventScroll: true });
    }

    function press(k) {
      if (!game || busy) return;
      if (game.status !== "playing") { if (k === "Enter") begin(); return; }
      if (k === "Enter") enter();
      else if (k === "Backspace") {
        // clear this square, or if it's empty, step back and clear that one
        if (!typed[cur] && cur > 0) cur--;
        typed[cur] = "";
        paint();
      } else if (k === "Delete") { typed[cur] = ""; paint(); }
      else if (k === "ArrowLeft") { cur = Math.max(0, cur - 1); paint(); }
      else if (k === "ArrowRight") { cur = Math.min(LEN - 1, cur + 1); paint(); }
      else if (/^[a-z]$/.test(k)) {
        var at = cur;
        typed[at] = k;
        // on to the next empty square to the right (or just the next square)
        var next = -1;
        for (var i = at + 1; i < LEN; i++) if (!typed[i]) { next = i; break; }
        cur = next >= 0 ? next : Math.min(LEN - 1, at + 1);
        paint();
        var t = tiles[game.rows.length][at];
        if (t.animate) t.animate([{ transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 110, easing: "ease-out" });
      }
    }

    function onKey(e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key;
      // Enter on a button you've tabbed to presses it (a button left focused but now hidden doesn't count)
      if (k === "Enter" && e.target && e.target.tagName === "BUTTON" && !e.target.classList.contains("gs-key") && e.target.offsetParent && e.target !== document.body) return;
      if (k === "Enter" || k === "Backspace" || k === "Delete" || k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); press(k); }
      else if (/^[a-zA-Z]$/.test(k)) { e.preventDefault(); press(k.toLowerCase()); }
    }
    document.addEventListener("keydown", onKey);
    kb.addEventListener("click", function (e) {
      var b = e.target.closest(".gs-key");
      if (!b) return;
      press(b.getAttribute("data-k"));
      if (e.detail > 0) b.blur(); // so Enter on a real keyboard sends the guess, not the last key again
    });
    nextBtn.addEventListener("click", function () { begin(); });
    againBtn.addEventListener("click", function () { begin(); });
    // tap a square in the row you're on to type there
    board.addEventListener("pointerdown", function (e) {
      var t = e.target.closest(".gs-tile");
      if (!t || !game || busy || game.status !== "playing") return;
      var r = game.rows.length, c = tiles[r] ? tiles[r].indexOf(t) : -1;
      if (c < 0) return;
      e.preventDefault();
      cur = c;
      paint();
    });

    function ready() {
      if (words) return Promise.resolve(words);
      return (opts.words || Promise.reject(new Error("no words"))).then(function (w) { words = w; return w; });
    }

    return {
      show: function () {
        active = true;
        size();
        showStats();
        ready().then(function () {
          if (game) return;
          var g = load("guessism:game", null);
          if (g && g.answer && g.status === "playing" && words.answers.indexOf(g.answer) >= 0) begin(g.answer, g.rows);
          else begin();
        });
      },
      hide: function () { active = false; },
      readColors: function () {},
      frame: board,
      press: press,
      type: function (w) { w.split("").forEach(press); },
      tapSquare: function (c) { var t = tiles[game.rows.length][c], r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
      get typed() { return typed.slice(); },
      get cur() { return cur; },
      get game() { return game; },
      get busy() { return busy; },
      get stats() { return stats; },
      newWord: function (answer) { begin(answer); },
    };
  }

  var api = { score: score, Game: Game, mount: mount, RIGHT: RIGHT, MOVED: MOVED, OUT: OUT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Guessism = api;
})(typeof window !== "undefined" ? window : this);
