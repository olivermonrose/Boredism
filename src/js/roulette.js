/* Roulette, for Luckism.
 *
 * A single-zero (European) wheel: 37 pockets, the better odds of the two
 * common wheels. Bets: a single number (35 to 1); red or black, odd or
 * even, 1-18 or 19-36 (1 to 1); a dozen or a column (2 to 1). Zero loses
 * every outside bet. Credits are taken when you spin (js/credits.js).
 *
 * In black and white: black pockets are solid ink, red pockets are paper
 * with an ink edge, and zero is the washed-out grey of the page.
 *
 * Spin is the rules alone (no DOM), for Node tests.
 */
(function (root) {
  "use strict";

  var WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  var RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  function isRed(n) { return RED.indexOf(n) >= 0; }
  function colour(n) { return n === 0 ? "zero" : isRed(n) ? "red" : "black"; }

  // what a bet pays (winnings per credit, stake not included), or -1 if it loses
  function pays(key, n) {
    if (key.indexOf("n") === 0) return +key.slice(1) === n ? 35 : -1;
    if (n === 0) return -1;
    switch (key) {
      case "red": return isRed(n) ? 1 : -1;
      case "black": return !isRed(n) ? 1 : -1;
      case "odd": return n % 2 ? 1 : -1;
      case "even": return n % 2 ? -1 : 1;
      case "low": return n <= 18 ? 1 : -1;
      case "high": return n >= 19 ? 1 : -1;
      case "d1": case "d2": case "d3": return Math.ceil(n / 12) === +key[1] ? 2 : -1;
      case "c1": case "c2": case "c3": return ((n - 1) % 3) + 1 === +key[1] ? 2 : -1;
    }
    return -1;
  }
  // settle a set of bets {key: credits} on number n: { paid (stake + winnings back), won, lost }
  function settle(bets, n) {
    var paid = 0, won = 0, lost = 0;
    for (var k in bets) {
      var m = pays(k, n), a = bets[k];
      if (m >= 0) { paid += a * (m + 1); won += a * m; } else lost += a;
    }
    return { paid: paid, won: won, lost: lost };
  }
  var NAMES = { red: "Red", black: "Black", odd: "Odd", even: "Even", low: "1 to 18", high: "19 to 36", d1: "1st 12", d2: "2nd 12", d3: "3rd 12", c1: "2 to 1", c2: "2 to 1", c3: "2 to 1" };

  // ---------------------------------------------------------------- screen
  function mount(container, opts) {
    opts = opts || {};
    var C = root.Credits, K = root.ArcadeKit, el = C.el;
    var active = false, bets = {}, order = [], last = null, spinning = false, history = [], random = opts.random || Math.random;
    var colors = {}, wheelAngle = 0, ballAngle = -Math.PI / 2, ballR = 1, result = null, raf = 0, size = 220;

    var wrap = el("div", "lk ru");
    var bar = el("div", "mine-bar lk-bar");
    var creditsEl = C.stat(bar, "Credits"), betEl = C.stat(bar, "Bet");
    bar.appendChild(K.soundButton());
    wrap.appendChild(bar);

    var top = el("div", "ru-top");
    var wheelBox = el("div", "ru-wheel-box");
    var canvas = el("canvas", "ru-wheel");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Roulette wheel");
    wheelBox.appendChild(canvas);
    top.appendChild(wheelBox);
    var side = el("div", "ru-side");
    var resultEl = el("div", "ru-result", "");
    resultEl.setAttribute("aria-live", "polite");
    var histEl = el("div", "ru-history");
    histEl.setAttribute("aria-label", "Last numbers");
    side.appendChild(resultEl);
    side.appendChild(histEl);
    top.appendChild(side);
    wrap.appendChild(top);

    // the table: zero, 1 to 36 in three rows (or columns, on a phone), then the outside bets
    var grid = el("div", "ru-table");
    var cells = {};
    function cell(key, text, cls) {
      var b = el("button", "ru-cell " + (cls || ""));
      b.type = "button";
      b.setAttribute("data-key", key);
      var t = el("span", "ru-t", text);
      b.appendChild(t);
      b.addEventListener("click", function () { place(key); });
      b.addEventListener("contextmenu", function (e) { e.preventDefault(); takeBack(key); });
      grid.appendChild(b);
      cells[key] = b;
      return b;
    }
    cell("n0", "0", "zero");
    for (var n = 1; n <= 36; n++) cell("n" + n, String(n), colour(n));
    ["c3", "c2", "c1"].forEach(function (k) { cell(k, "2 to 1", "out col"); });
    ["d1", "d2", "d3"].forEach(function (k) { cell(k, NAMES[k], "out"); });
    ["low", "even", "red", "black", "odd", "high"].forEach(function (k) {
      var b = cell(k, NAMES[k], "out");
      if (k === "red" || k === "black") b.insertBefore(el("span", "ru-swatch " + k), b.firstChild);
    });
    wrap.appendChild(grid);

    // the result, the chips and the buttons sit beside the wheel, so it all fits on one screen
    var status = el("p", "bj-status ru-status");
    status.setAttribute("aria-live", "polite");
    side.appendChild(status);
    var controls = el("div", "lk-controls ru-controls");
    var picker = C.chipPicker();
    controls.appendChild(picker.el);
    var undoBtn = el("button", "ghost-btn", "Undo"); undoBtn.type = "button";
    var rebetBtn = el("button", "ghost-btn", "Same bets"); rebetBtn.type = "button";
    var spinBtn = el("button", "play-btn small", "Spin"); spinBtn.type = "button";
    controls.appendChild(undoBtn);
    controls.appendChild(rebetBtn);
    controls.appendChild(spinBtn);
    side.appendChild(controls);
    wrap.appendChild(el("p", "mine-help", "Pick a chip, then tap the table (right-click or Undo takes it back). Black numbers are solid, red ones are outlined. Space or Enter spins."));
    container.appendChild(wrap);

    // lay the table out across (wide screens) or down (phones)
    var tall = false;
    function layout() {
      tall = root.innerWidth < 760;
      grid.classList.toggle("tall", tall);
      function at(key, r, c, rs, cs) { var b = cells[key]; b.style.gridRow = r + " / span " + (rs || 1); b.style.gridColumn = c + " / span " + (cs || 1); }
      if (!tall) {
        at("n0", 1, 1, 3, 1);
        for (var n = 1; n <= 36; n++) at("n" + n, 3 - ((n - 1) % 3), 2 + Math.floor((n - 1) / 3));
        at("c3", 1, 14); at("c2", 2, 14); at("c1", 3, 14);
        at("d1", 4, 2, 1, 4); at("d2", 4, 6, 1, 4); at("d3", 4, 10, 1, 4);
        ["low", "even", "red", "black", "odd", "high"].forEach(function (k, i) { at(k, 5, 2 + i * 2, 1, 2); });
      } else {
        at("n0", 1, 1, 1, 3);
        for (n = 1; n <= 36; n++) at("n" + n, 2 + Math.floor((n - 1) / 3), 1 + ((n - 1) % 3));
        at("c1", 14, 1); at("c2", 14, 2); at("c3", 14, 3);
        at("d1", 2, 4, 4, 1); at("d2", 6, 4, 4, 1); at("d3", 10, 4, 4, 1);
        ["low", "even", "red", "black", "odd", "high"].forEach(function (k, i) { at(k, 2 + i * 2, 5, 2, 1); });
      }
      size = tall ? Math.min(150, root.innerWidth * 0.38) : 190;
      K.fitCanvas(canvas, size, size);
      drawWheel();
    }

    function total() { var t = 0; for (var k in bets) t += bets[k]; return t; }
    function name(key) { return key[0] === "n" ? key.slice(1) : NAMES[key] === "2 to 1" ? "Column " + key[1] : NAMES[key]; }
    function place(key) {
      if (spinning) return;
      var v = picker.value;
      if (total() + v > C.get()) { status.textContent = "Not enough credits for that chip."; return; }
      bets[key] = (bets[key] || 0) + v;
      order.push([key, v]);
      status.textContent = "";
      K.tone(880, 0.04, "square", 0.06);
      refresh();
    }
    function takeBack(key) {
      if (spinning || !bets[key]) return;
      for (var i = order.length - 1; i >= 0; i--) if (order[i][0] === key) { bets[key] -= order[i][1]; order.splice(i, 1); break; }
      if (!bets[key]) delete bets[key];
      refresh();
    }
    undoBtn.addEventListener("click", function () {
      if (spinning || !order.length) return;
      var o = order.pop();
      bets[o[0]] -= o[1];
      if (!bets[o[0]]) delete bets[o[0]];
      refresh();
    });
    rebetBtn.addEventListener("click", function () {
      if (spinning || !last) return;
      var t = 0; for (var k in last) t += last[k];
      if (t > C.get()) { status.textContent = "Not enough credits for the same bets."; return; }
      bets = {}; order = [];
      for (k in last) { bets[k] = last[k]; order.push([k, last[k]]); }
      refresh();
    });

    function refresh() {
      creditsEl.textContent = C.fmt(C.get() - total());
      betEl.textContent = C.fmt(total());
      for (var k in cells) {
        var b = cells[k], m = b.querySelector(".lk-marker");
        if (m) m.remove();
        if (bets[k]) b.appendChild(C.marker(bets[k]));
        b.disabled = spinning;
        b.setAttribute("aria-label", name(k) + (bets[k] ? ", " + bets[k] + " bet" : ""));
      }
      undoBtn.disabled = spinning || !order.length;
      rebetBtn.disabled = spinning || !last || total() > 0;
      spinBtn.disabled = spinning || total() === 0;
    }

    // ---------- the wheel ----------
    function readColors() { colors = { ink: K.css("--fg"), paper: K.css("--bg"), wash: K.css("--wash"), muted: K.css("--muted"), font: K.css("--font") }; }
    var SEG = Math.PI * 2 / 37;
    function drawWheel() {
      if (!colors.ink) readColors();
      var g = canvas.getContext("2d"), dpr = root.devicePixelRatio || 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, size, size);
      var c = size / 2, R = c - 2, r1 = R * 0.78, r2 = R * 0.5;
      g.save();
      g.translate(c, c);
      // outer rim
      g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = colors.paper; g.fill();
      g.lineWidth = 2; g.strokeStyle = colors.ink; g.stroke();
      g.rotate(wheelAngle);
      for (var i = 0; i < 37; i++) {
        var a0 = -Math.PI / 2 + (i - 0.5) * SEG, a1 = a0 + SEG, num = WHEEL[i], col = colour(num);
        g.beginPath(); g.arc(0, 0, r1, a0, a1); g.arc(0, 0, r2, a1, a0, true); g.closePath();
        g.fillStyle = col === "black" ? colors.ink : col === "zero" ? colors.wash : colors.paper;
        g.fill();
        g.lineWidth = 1; g.strokeStyle = colors.ink; g.stroke();
        // number
        var am = a0 + SEG / 2, tr = (r1 + R) / 2;
        g.save();
        g.rotate(am + Math.PI / 2);
        g.fillStyle = colors.ink;
        g.font = "700 " + Math.max(7, Math.round(size / 26)) + "px " + colors.font;
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(String(num), 0, -tr);
        g.restore();
      }
      g.beginPath(); g.arc(0, 0, r1, 0, Math.PI * 2); g.lineWidth = 1.5; g.strokeStyle = colors.ink; g.stroke();
      // the hub: the Boredism circle
      g.beginPath(); g.arc(0, 0, r2, 0, Math.PI * 2); g.fillStyle = colors.paper; g.fill(); g.lineWidth = 1.5; g.stroke();
      g.restore();
      // the ball (paper with an ink ring, so it shows on black pockets too)
      var br = (r2 + (r1 - r2) * 0.5) + (R - r1) * ballR * 0.9;
      var bx = c + Math.cos(ballAngle) * br, by = c + Math.sin(ballAngle) * br;
      g.beginPath(); g.arc(bx, by, Math.max(3, size / 45), 0, Math.PI * 2);
      g.fillStyle = colors.paper; g.fill(); g.lineWidth = 1.6; g.strokeStyle = colors.ink; g.stroke();
      // the number in the middle once it lands
      if (result !== null && !spinning) {
        g.fillStyle = colors.ink; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = "700 " + Math.round(size / 6.5) + "px " + colors.font;
        g.fillText(String(result), c, c + 1);
      }
    }

    function spin(forced) {
      if (spinning) return;
      var t = total();
      if (!t) { status.textContent = "Put a bet down first."; return; }
      if (!C.take(t)) { status.textContent = "Not enough credits."; return; }
      last = bets;
      var placed = bets;
      spinning = true;
      result = null;
      status.textContent = "";
      resultEl.textContent = "";
      refresh();
      var n = forced !== undefined ? forced : WHEEL[Math.floor(random() * 37)];
      var idx = WHEEL.indexOf(n);
      var reduce = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var dur = reduce ? 300 : 4200;
      var w0 = wheelAngle % (Math.PI * 2), w1 = w0 + Math.PI * 2 * 2.5 + random() * Math.PI;
      // where the pocket ends up, and the ball with it
      var pocket = -Math.PI / 2 + idx * SEG;
      var b0 = ballAngle, b1 = w1 + pocket;
      while (b1 > b0 - Math.PI * 2 * 4) b1 -= Math.PI * 2; // the ball runs the other way, about four laps
      var start = performance.now(), lastTick = -1;
      cancelAnimationFrame(raf);
      (function frame(now) {
        var k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 3), eb = 1 - Math.pow(1 - k, 2.2);
        wheelAngle = w0 + (w1 - w0) * e;
        ballAngle = b0 + (b1 - b0) * eb;
        ballR = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.3);
        // clicks as the ball passes the frets, slowing down
        var tick = Math.floor(ballAngle / SEG);
        if (k > 0.55 && tick !== lastTick && Math.random() < 0.5) K.tone(2400, 0.012, "square", 0.03);
        lastTick = tick;
        drawWheel();
        if (k < 1) { raf = requestAnimationFrame(frame); return; }
        raf = 0;
        land(n, placed);
      })(start);
    }
    function land(n, placed) {
      spinning = false;
      result = n;
      ballR = 0;
      var s = settle(placed, n);
      if (s.paid) C.add(s.paid);
      bets = {}; order = [];
      history.unshift(n);
      history = history.slice(0, 10);
      resultEl.textContent = n + (n === 0 ? "" : isRed(n) ? " red" : " black") + (n === 0 ? "" : ", " + (n % 2 ? "odd" : "even"));
      histEl.textContent = "";
      history.forEach(function (h) { histEl.appendChild(el("span", "ru-h " + colour(h), String(h))); });
      status.textContent = s.won ? "You win " + C.fmt(s.won) + "." + (s.lost ? " You lose " + C.fmt(s.lost) + " on the rest." : "") : "You lose " + C.fmt(s.lost) + ".";
      if (s.won) { K.tone(660, 0.1, "triangle", 0.2); K.tone(990, 0.18, "triangle", 0.2, 0.1); }
      else K.tone(150, 0.3, "triangle", 0.2);
      cells["n" + n].classList.add("hit");
      setTimeout(function () { cells["n" + n].classList.remove("hit"); }, 2400);
      drawWheel();
      refresh();
      if (C.get() < C.MIN) status.textContent += " You're out of credits. Play a Gameism. or Wordism. game to earn more.";
    }
    spinBtn.addEventListener("click", function () { spin(); });
    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); spin(); }
    });
    root.addEventListener("resize", function () { if (active) layout(); });
    C.on(function () { if (active) refresh(); });

    status.textContent = "Pick a chip and bet on the table, then spin.";
    return {
      show: function () { active = true; readColors(); layout(); refresh(); },
      hide: function () { active = false; },
      readColors: function () { readColors(); drawWheel(); },
      frame: top,
      place: place,
      spin: spin,
      get bets() { return bets; },
      get spinning() { return spinning; },
      get result() { return result; },
      picker: picker,
    };
  }

  var api = { WHEEL: WHEEL, isRed: isRed, colour: colour, pays: pays, settle: settle, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Roulette = api;
})(typeof window !== "undefined" ? window : this);
