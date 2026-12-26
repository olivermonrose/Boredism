/* The pieces every game shares: the bar of numbers and buttons above the
 * board, the row of tools under it, the on-screen keyboard, how big a board
 * may be, the finishing flourish, a crisp canvas, and every sound.
 *
 * Sound is made on the spot with the Web Audio API (no files, so it works
 * offline). One switch for every game, remembered as "sound" (on unless
 * turned off). Browsers only allow sound after a tap or key press, so the
 * audio starts on the first one.
 */
(function (root) {
  "use strict";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  // A colour scheme's seven hues (css/palettes.css), or ink seven times over.
  function hues() {
    var ink = css("--fg"), list = [];
    for (var i = 1; i <= 7; i++) list.push(css("--c" + i) || ink);
    return list;
  }
  // size a canvas in CSS pixels, drawn at the screen's pixel density
  function fitCanvas(c, w, h) {
    var dpr = root.devicePixelRatio || 1;
    c.style.width = w + "px";
    c.style.height = h + "px";
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    var g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  // ---------- sound ----------
  var ctx = null, on = true, listeners = [];
  try { on = JSON.parse(root.localStorage.getItem("boredism:sound") || "true") !== false; } catch (e) {}
  function audio() {
    if (!on) return null;
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  // a tone: frequency (Hz), length (s), shape, loudness 0..1, when (s from now)
  function tone(freq, len, type, vol, when) {
    var a = audio();
    if (!a) return;
    var t = a.currentTime + (when || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || "triangle";
    o.frequency.setValueAtTime(freq, t);
    var v = (vol === undefined ? 0.25 : vol);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.012);
    g.gain.setValueAtTime(v, t + Math.max(0.02, len - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + len + 0.02);
  }
  // a held tone, stopped by calling the function it returns
  function hold(freq, type, vol) {
    var a = audio();
    if (!a) return function () {};
    var t = a.currentTime, o = a.createOscillator(), g = a.createGain();
    o.type = type || "triangle";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.25, t + 0.012);
    o.connect(g); g.connect(a.destination);
    o.start(t);
    return function () {
      var e = a.currentTime;
      g.gain.cancelScheduledValues(e);
      g.gain.setValueAtTime(g.gain.value, e);
      g.gain.exponentialRampToValueAtTime(0.0001, e + 0.04);
      o.stop(e + 0.06);
    };
  }
  function setSound(v) {
    on = !!v;
    try { root.localStorage.setItem("boredism:sound", JSON.stringify(on)); } catch (e) {}
    listeners.forEach(function (f) { f(on); });
  }
  // One family of quiet sounds for every game: a soft wooden mallet (a sine
  // with a short, higher knock on top) played high for good news, low for bad.
  function mallet(freq, vol, when, ring) {
    var a = audio();
    if (!a) return;
    var t = a.currentTime + (when || 0), len = ring || 0.22;
    [[1, vol, len], [3.9, vol * 0.28, 0.045]].forEach(function (p) {
      var o = a.createOscillator(), g = a.createGain();
      o.type = "sine";
      o.frequency.value = freq * p[0];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p[1]), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + p[2] + 0.02);
    });
  }
  // a scale the good notes climb (C major pentatonic), so any run of them sounds right
  var SCALE = [392, 440, 523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5];
  function step(n) { return SCALE[Math.max(0, Math.min(SCALE.length - 1, n))]; }
  var sfx = {
    move: function () { mallet(294, 0.07, 0, 0.07); },              // a step, a slide, a letter
    place: function () { mallet(220, 0.13, 0, 0.12); },             // something set down
    undo: function () { mallet(196, 0.08, 0, 0.08); },              // something taken back
    right: function (n) { mallet(step(4 + (n || 0)), 0.13); },      // a right answer; n climbs with a run
    clear: function (n) {                                           // lines, words, groups: more is longer
      for (var i = 0; i < Math.min(5, Math.max(1, n || 1)) + 1; i++) mallet(step(3 + i), 0.12, i * 0.055);
    },
    wrong: function () { mallet(165, 0.16, 0, 0.12); mallet(147, 0.14, 0.09, 0.16); },
    win: function () { [2, 4, 5, 7].forEach(function (k, i) { mallet(step(k), 0.15, i * 0.09, i === 3 ? 0.6 : 0.25); }); },
    lose: function () { [294, 247, 196].forEach(function (f, i) { mallet(f, 0.14, i * 0.13, i === 2 ? 0.5 : 0.25); }); },
  };

  // wake the audio on the first tap or key press, as browsers require
  function unlock() { if (on) audio(); }
  if (typeof document !== "undefined") {
    document.addEventListener("pointerdown", unlock, { once: true, capture: true });
    document.addEventListener("keydown", unlock, { once: true, capture: true });
  }

  // ---------- layout ----------
  // Long scores: the numbers step down in size together until the row fits
  // beside its buttons.
  function fitBar(box) {
    var row = box.querySelector(".bar-row"), stats = row.querySelector(".bar-stats"), main = row.querySelector(".mine-tools"), seen = "";
    function fit() {
      var now = stats.textContent.length + "/" + main.offsetWidth + "/" + box.clientWidth;
      if (now === seen || !box.clientWidth) return;
      seen = now;
      for (var k = 0; k < 6; k++) {
        stats.style.setProperty("--shrink", 1 - k * 0.09);
        if (stats.scrollWidth <= stats.clientWidth + 1) break;
      }
    }
    if (root.MutationObserver) new MutationObserver(fit).observe(row, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    if (root.ResizeObserver) { var ro = new ResizeObserver(fit); ro.observe(box); ro.observe(main); }
  }
  // The bar above every board: choices (size, level, side) first, then the
  // numbers, then the one main button at the right end.
  function bar(cls) {
    var box = el("div", "mine-bar" + (cls ? " " + cls : ""));
    var row = el("div", "bar-row"), stats = el("div", "bar-stats"), main = el("div", "mine-tools");
    var opts = null;
    row.appendChild(stats);
    row.appendChild(main);
    box.appendChild(row);
    fitBar(box);
    return {
      el: box,
      // a number with its name under it; returns the number (its name is .nextSibling)
      stat: function (label, start) {
        var s = el("div", "tet-stat"), v = el("div", "tet-stat-value", start === undefined ? "0" : start);
        s.appendChild(v);
        s.appendChild(el("div", "tet-stat-label", label));
        stats.appendChild(s);
        return v;
      },
      // a row of choices, one of them pressed: list = [value, text, spoken name]
      choices: function (name, attr, list) {
        if (!opts) { opts = el("div", "bar-choices"); box.insertBefore(opts, row); }
        var g = el("div", "link-sizes");
        g.setAttribute("role", "group");
        g.setAttribute("aria-label", name);
        g.style.setProperty("--n", list.length);
        list.forEach(function (c) {
          var b = el("button", "link-size", c[1]);
          b.type = "button";
          b.setAttribute(attr, c[0]);
          if (c[2]) b.setAttribute("aria-label", c[2]);
          g.appendChild(b);
        });
        opts.appendChild(g);
        return g;
      },
      button: function (text, again) {
        var b = el("button", "ghost-btn" + (again ? " is-again" : ""), text);
        b.type = "button";
        main.appendChild(b);
        return b;
      },
    };
  }
  // the row under the board, for what you use while playing (Undo, Flag, Mark)
  function tools(list) {
    var t = el("div", "game-tools");
    (list || []).forEach(function (b) { t.appendChild(b); });
    return t;
  }
  function button(text, title) {
    var b = el("button", "ghost-btn", text);
    b.type = "button";
    if (title) b.title = title;
    return b;
  }
  // A button that would throw a game away asks once: it reads "Sure?" for a
  // moment, and only a second press does it. needed() says if there's a game to lose.
  function sure(btn, needed, fn) {
    var timer = 0, was = "";
    function off() { if (!timer) return; clearTimeout(timer); timer = 0; if (btn.textContent === "Sure?") btn.textContent = was; btn.classList.remove("is-sure"); }
    btn.addEventListener("click", function () {
      if (timer || !needed()) { off(); fn(); return; }
      was = btn.textContent;
      btn.textContent = "Sure?";
      btn.classList.add("is-sure");
      timer = setTimeout(off, 2600);
    });
    // anything else pressed means no
    ["pointerdown", "keydown"].forEach(function (ev) {
      document.addEventListener(ev, function (e) { if (timer && !btn.contains(e.target)) off(); }, true);
    });
  }
  // spoken to screen readers only
  function say(text) {
    var live = document.getElementById("live");
    if (live) live.textContent = text;
  }
  // The room a board has: the page's width, and the height left under what's
  // above it and over what's below it. extra = height to keep free besides.
  function phone() { return root.matchMedia("(max-width: 760px)").matches; }
  function room(field, extra) {
    var game = field.closest(".game"), box = game.getBoundingClientRect(), f = field.getBoundingClientRect();
    var top = 0;
    for (var e = field; e; e = e.offsetParent) top += e.offsetTop;
    var pad = parseFloat(getComputedStyle(document.querySelector("main")).paddingBottom) || 0;
    // on a computer the name sits beside the board: keep clear of it, on both sides
    var side = root.matchMedia("(min-width: 1180px)").matches ? 380 : 0;
    return { w: game.clientWidth - side, h: document.documentElement.clientHeight - top - Math.max(0, box.bottom - f.bottom) - pad - (extra || 0) };
  }
  // whole device pixels, so lines stay crisp and boards fill the width
  function snap(x) { var d = root.devicePixelRatio || 1; return Math.floor(x * d + 0.001) / d; }

  // The on-screen keyboard: letters, and Enter and Delete when asked for.
  function keyboard(words) {
    var rows = words ? ["qwertyuiop", "asdfghjkl", "+zxcvbnm-"] : ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
    var kb = el("div", "gs-keys"), keys = {};
    kb.setAttribute("role", "group");
    kb.setAttribute("aria-label", "Keyboard");
    rows.forEach(function (line) {
      var r = el("div", "gs-key-row");
      line.split("").forEach(function (ch) {
        var b = el("button", "gs-key" + (ch === "+" || ch === "-" ? " wide" : ""), ch === "+" ? "Enter" : ch === "-" ? "" : ch.toUpperCase());
        b.type = "button";
        b.setAttribute("data-k", ch === "+" ? "Enter" : ch === "-" ? "Backspace" : ch);
        if (ch === "-") {
          b.setAttribute("aria-label", "Delete");
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5m0-5l-5 5"/></svg>';
        }
        if (/[a-z]/.test(ch)) keys[ch] = b;
        r.appendChild(b);
      });
      kb.appendChild(r);
    });
    return { el: kb, keys: keys };
  }

  // The same finish for every win: the board's outline lifts off twice and fades.
  var still = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };
  function flourish(field) {
    if (still.matches || !field.animate) return;
    [0, 150].forEach(function (delay) {
      var r = el("div", "flourish");
      field.appendChild(r);
      r.animate(
        [{ inset: "0px", opacity: 0 }, { inset: "-2px", opacity: 1, offset: 0.12 }, { inset: "-22px", opacity: 0 }],
        { duration: 720, delay: delay, easing: "cubic-bezier(.2,.7,.2,1)", fill: "both" }
      ).onfinish = function () { r.remove(); };
    });
  }
  // Reads a finished game's numbers out: "Game over. Score 120. New best 120."
  function result(field, lead) {
    var game = field.closest(".game");
    if (!game) return;
    setTimeout(function () { // once the numbers are up to date
      var list = [].slice.call(game.querySelectorAll(".tet-stat")).filter(function (s) { return s.getClientRects().length; }).map(function (s) {
        return s.lastChild.textContent + " " + s.firstChild.textContent.replace("\u2013", "none");
      });
      say([lead || "Game over"].concat(list).join(". ") + ".");
    }, 60);
  }
  // the end of a game: win or lose sound, the flourish for a win, and the result read out
  function finish(field, won, lead) {
    if (won) { sfx.win(); flourish(field); } else sfx.lose();
    result(field, lead);
  }

  var api = {
    el: el, css: css, hues: hues, fitCanvas: fitCanvas, tone: tone, hold: hold, setSound: setSound, get soundOn() { return on; },
    sfx: sfx, mallet: mallet, bar: bar, fitBar: fitBar, tools: tools, button: button, room: room, phone: phone, snap: snap, sure: sure, say: say, keyboard: keyboard, flourish: flourish, finish: finish, result: result,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArcadeKit = api;
})(typeof window !== "undefined" ? window : this);
