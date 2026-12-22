/* Echo: watch the pads light up, then play them back. One more each round.
 *
 * The board is the Boredism mark's square cut corner to corner into four
 * triangles (top, right, bottom, left), with the round's number in a circle
 * in the middle. Arrow keys match the triangles.
 *
 * Timing and tones follow the original 1978 electronic game (measured from
 * the hardware): each light shows for 0.42 s for rounds 1-5, 0.32 s for
 * rounds 6-13 and 0.22 s after that, with 0.05 s between; the next round
 * starts 0.8 s after you finish one; you have 3 s for each press; the tones
 * are 415, 310, 252 and 209 Hz, and a mistake buzzes low for 1.5 s.
 * Score: the longest chain you played back. The best is kept.
 *
 * Game is the rules alone (no DOM), for Node tests.
 */
(function (root) {
  "use strict";

  var TONES = [415, 310, 252, 209]; // top, right, bottom, left
  var GAP = 0.05, NEXT = 0.8, TIMEOUT = 3, BUZZ = 1.5;
  function lightFor(len) { return len <= 5 ? 0.42 : len <= 13 ? 0.32 : 0.22; }

  function Game(random) {
    this.random = random || Math.random;
    this.seq = [];
    this.at = 0; // how far into the chain the player is
    this.score = 0; // longest chain played back
    this.over = false;
  }
  Game.prototype.grow = function () { this.seq.push(Math.floor(this.random() * 4)); this.at = 0; return this.seq; };
  // "ok" (keep going), "done" (whole chain right), "wrong"
  Game.prototype.press = function (i) {
    if (this.over) return "wrong";
    if (this.seq[this.at] !== i) { this.over = true; return "wrong"; }
    this.at++;
    if (this.at === this.seq.length) { this.score = this.seq.length; return "done"; }
    return "ok";
  };

  // ---------------------------------------------------------------- screen
  var K = root.ArcadeKit;
  var NAMES = ["Top", "Right", "Bottom", "Left"];
  var KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };
  var ARROWS = ["M12 7l-5 5h10z", "M17 12l-5-5v10z", "M12 17l5-5H7z", "M7 12l5 5V7z"];

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var el = K.el;
    var active = false, game = null, state = "ready"; // ready, showing, input, over
    var timers = [], timeout = null, stops = [null, null, null, null];

    var wrap = el("div", "echo");
    wrap.classList.add("game");
    var bar = K.bar();
    var scoreEl = bar.stat("Score"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var playBtn = bar.button("Play", true); // New game while playing, Play again after
    wrap.appendChild(bar.el);

    var board = el("div", "echo-board");
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "Echo pads");
    var pads = [];
    for (var i = 0; i < 4; i++) {
      var b = el("button", "echo-pad echo-pad-" + i);
      b.type = "button";
      b.setAttribute("data-i", i);
      b.setAttribute("aria-label", NAMES[i] + " pad");
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ARROWS[i] + '"/></svg>';
      board.appendChild(b);
      pads.push(b);
    }
    var lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    lines.setAttribute("class", "echo-lines");
    lines.setAttribute("viewBox", "0 0 100 100");
    lines.setAttribute("aria-hidden", "true");
    lines.innerHTML = '<path class="echo-cut" d="M0 0 100 100M100 0 0 100"/><rect class="echo-edge" x="0" y="0" width="100" height="100"/><circle class="echo-hub" cx="50" cy="50" r="13"/>';
    board.appendChild(lines);
    var count = el("div", "echo-count", "");
    count.setAttribute("aria-live", "polite");
    board.appendChild(count);
    wrap.appendChild(board);
    var status = el("p", "echo-status");
    status.setAttribute("aria-live", "polite");
    wrap.appendChild(status);
    container.appendChild(wrap);

    function best() { return load("best:echo", null); }
    function showBest() {
      var bb = best();
      bestStat.textContent = bb ? bb.score : "\u2013";
    }
    function size() {
      var r = K.room(board), s = Math.floor(Math.max(220, Math.min(r.w, r.h, 520)));
      board.style.width = board.style.height = s + "px";
    }

    function clearTimers() { timers.forEach(clearTimeout); timers = []; clearTimeout(timeout); showing = [false, false, false, false]; }
    function later(fn, s) { timers.push(setTimeout(fn, s * 1000)); }
    function light(i, on) { pads[i].classList.toggle("lit", on); }
    var showing = [false, false, false, false]; // pads lit by the playback (not by you)
    function flash(i, len) {
      showing[i] = true;
      light(i, true);
      K.tone(TONES[i], len, "triangle", 0.28);
      later(function () { showing[i] = false; light(i, false); }, len);
    }

    function start() {
      clearTimers();
      game = new Game();
      scoreEl.textContent = "0";
      bestLabel.textContent = "Best";
      playBtn.textContent = "New game";
      playBtn.classList.remove("is-again");
      nextRound();
    }
    function nextRound() { game.grow(); replay(); }
    var held = false;
    function replay() {
      state = "showing";
      pads.forEach(function (p, i) { if (!showing[i]) p.classList.remove("lit"); });
      game.at = 0;
      count.textContent = game.seq.length;
      status.textContent = "Watch";
      board.classList.add("watching");
      var len = lightFor(game.seq.length), t = NEXT;
      game.seq.forEach(function (p) { later(function () { flash(p, len); }, t); t += len + GAP; });
      later(function () {
        state = "input";
        board.classList.remove("watching");
        status.textContent = "Your turn";
        wait();
      }, t);
    }
    function wait() {
      clearTimeout(timeout);
      timeout = setTimeout(function () { if (state === "input") lose("Too slow."); }, TIMEOUT * 1000);
    }
    function lose(why) {
      state = "over";
      clearTimers();
      pads.forEach(function (p) { p.classList.remove("lit"); });
      // show the one that was next
      var want = game.seq[game.at];
      K.tone(90, BUZZ, "triangle", 0.3);
      var blinks = 0;
      (function blink() {
        if (blinks >= 6) return;
        light(want, blinks % 2 === 0);
        blinks++;
        later(blink, 0.18);
      })();
      var bb = best(), isBest = game.score > 0 && (!bb || game.score > bb.score);
      if (isBest) save("best:echo", { score: game.score, date: Date.now() });
      showBest();
      status.textContent = why + " Score " + game.score + ".";
      bestLabel.textContent = isBest ? "New best" : "Best";
      playBtn.textContent = "Play again";
      playBtn.classList.add("is-again");
      if (isBest) { K.flourish(board); if (opts.onRecord) opts.onRecord(); }
    }
    function press(i) {
      if (state !== "input") return;
      var r = game.press(i);
      if (r === "wrong") { lose("Wrong one."); return; }
      if (r === "done") {
        state = "showing";
        clearTimeout(timeout);
        scoreEl.textContent = game.score;
        status.textContent = "Good";
        later(nextRound, 0.1);
      } else wait();
    }

    // a pad lights and sounds for as long as it's held
    function down(i) {
      if (state !== "input") return;
      light(i, true);
      if (stops[i]) stops[i]();
      stops[i] = K.hold(TONES[i], "triangle", 0.28);
      var t0 = performance.now();
      press(i);
      return function up() {
        var held = performance.now() - t0;
        setTimeout(function () {
          // let go: the pad goes dark, unless the next round's playback has lit it
          if (!showing[i]) light(i, false);
          if (stops[i]) { stops[i](); stops[i] = null; }
        }, Math.max(0, 160 - held));
      };
    }
    var ups = {};
    board.addEventListener("pointerdown", function (e) {
      var b = e.target.closest(".echo-pad");
      if (!b) return;
      e.preventDefault();
      if (state === "ready") { start(); return; } // the first tap begins
      var i = +b.getAttribute("data-i");
      var up = down(i);
      if (up) ups["p" + e.pointerId] = up;
    });
    function release(e) { var u = ups["p" + e.pointerId]; if (u) { u(); delete ups["p" + e.pointerId]; } }
    root.addEventListener("pointerup", release);
    root.addEventListener("pointercancel", release);
    // keyboard: arrows anywhere on the page while Echo is open; Enter/Space on a focused pad
    var keyUps = {};
    document.addEventListener("keydown", function (e) {
      if (!active || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      var i = KEYS[e.key];
      if (i === undefined && (e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("echo-pad")) i = +e.target.getAttribute("data-i");
      if (i === undefined) return;
      e.preventDefault();
      if (state === "ready") { start(); return; } // any pad key begins
      if (state === "over") return;
      var up = down(i);
      if (up) keyUps[e.key] = up;
    });
    document.addEventListener("keyup", function (e) { var u = keyUps[e.key]; if (u) { u(); delete keyUps[e.key]; } });
    playBtn.addEventListener("click", start);
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        size();
        showBest();
        if (held) { held = false; replay(); } // back again: the same round, from the top
      },
      hide: function () {
        active = false;
        if (state === "showing" || state === "input") {
          clearTimers();
          held = true;
          state = "held";
          pads.forEach(function (p) { p.classList.remove("lit"); });
        }
      },
      readColors: function () {},
      frame: board,
      start: start,
      press: function (i) { var u = down(i); if (u) u(); },
      padCentre: function (i) {
        var r = board.getBoundingClientRect(), c = [[0.5, 0.18], [0.82, 0.5], [0.5, 0.82], [0.18, 0.5]][i];
        return { x: r.left + r.width * c[0], y: r.top + r.height * c[1] };
      },
      get game() { return game; },
      get state() { return state; },
      best: best,
    };
  }

  var api = { Game: Game, mount: mount, lightFor: lightFor, TONES: TONES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Echo = api;
})(typeof window !== "undefined" ? window : this);
