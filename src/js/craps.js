/* Craps, for Luckism.
 *
 * The main bets of a casino table:
 *   Pass line (1:1): the first roll (come-out) wins on 7 or 11 and loses on
 *     2, 3 or 12; any other total becomes the point, and then it wins if the
 *     point comes again before a 7.
 *   Don't pass (1:1): the opposite, except a 12 on the come-out is a tie.
 *   Odds: once there's a point, more behind a line bet, paid at true odds
 *     (pass: 2:1 on 4 and 10, 3:2 on 5 and 9, 6:5 on 6 and 8; don't: the
 *     other way round). Up to 3x, 4x and 5x the line bet for 4/10, 5/9, 6/8
 *     (pass) or 6x (don't).
 *   One roll: Field (3, 4, 9, 10, 11 pay 1:1; 2 and 12 pay 2:1), Any 7 (4:1),
 *     Any craps (2, 3 or 12; 7:1).
 * Line bets can't come down once there's a point. Credits are taken when you
 * roll (js/credits.js).
 *
 * Table is the rules alone (no DOM), for Node tests.
 */
(function (root) {
  "use strict";

  var SPOTS = ["pass", "dont", "passOdds", "dontOdds", "field", "any7", "anyCraps"];
  var ODDS_MAX = { 4: 3, 10: 3, 5: 4, 9: 4, 6: 5, 8: 5 };
  // winnings for a bet of `a` (stake not included)
  // (there are no half credits, so a part credit is rounded up, in your favour)
  function trueOdds(point, a) { return point === 4 || point === 10 ? a * 2 : point === 5 || point === 9 ? Math.ceil(a * 3 / 2) : Math.ceil(a * 6 / 5); }
  function layOdds(point, a) { return point === 4 || point === 10 ? Math.ceil(a / 2) : point === 5 || point === 9 ? Math.ceil(a * 2 / 3) : Math.ceil(a * 5 / 6); }

  function Table() {
    this.point = 0;
    this.bets = {};
    SPOTS.forEach(function (s) { this.bets[s] = 0; }, this);
  }
  // can `amount` more go on `spot` right now? (on top of what's there)
  Table.prototype.canBet = function (spot, amount) {
    var b = this.bets, p = this.point;
    if (spot === "pass" || spot === "dont") return !p;
    if (spot === "passOdds") return !!p && b.pass > 0 && b.passOdds + amount <= b.pass * ODDS_MAX[p];
    if (spot === "dontOdds") return !!p && b.dont > 0 && b.dontOdds + amount <= b.dont * 6;
    return SPOTS.indexOf(spot) >= 0;
  };
  // can the bet on `spot` be taken back? (line bets stay once there's a point)
  Table.prototype.canTake = function (spot) { return !((spot === "pass" || spot === "dont") && this.point); };
  // Roll the dice. Returns { total, results: [{spot, stake, win, paid}], point, was }
  // where paid = credits handed back (stake + win, 0 if lost, stake on a tie).
  Table.prototype.roll = function (d1, d2) {
    var n = d1 + d2, p = this.point, b = this.bets, out = [];
    function settle(spot, win, tie) {
      if (!b[spot]) return;
      var stake = b[spot];
      out.push({ spot: spot, stake: stake, win: win === false ? 0 : win, paid: tie ? stake : win === false ? 0 : stake + win });
      b[spot] = 0;
    }
    // one-roll bets
    if (b.field) settle("field", n === 2 || n === 12 ? b.field * 2 : [3, 4, 9, 10, 11].indexOf(n) >= 0 ? b.field : false);
    if (b.any7) settle("any7", n === 7 ? b.any7 * 4 : false);
    if (b.anyCraps) settle("anyCraps", n === 2 || n === 3 || n === 12 ? b.anyCraps * 7 : false);
    if (!p) {
      if (n === 7 || n === 11) { settle("pass", b.pass); settle("dont", false); }
      else if (n === 2 || n === 3) { settle("pass", false); settle("dont", b.dont); }
      else if (n === 12) { settle("pass", false); settle("dont", 0, true); }
      else this.point = n;
    } else if (n === p) {
      settle("pass", b.pass); settle("passOdds", trueOdds(p, b.passOdds));
      settle("dont", false); settle("dontOdds", false);
      this.point = 0;
    } else if (n === 7) {
      settle("pass", false); settle("passOdds", false);
      settle("dont", b.dont); settle("dontOdds", layOdds(p, b.dontOdds));
      this.point = 0;
    }
    return { total: n, dice: [d1, d2], results: out, point: this.point, was: p };
  };
  Table.prototype.onTable = function () { var b = this.bets; return SPOTS.reduce(function (s, k) { return s + b[k]; }, 0); };

  // ---------------------------------------------------------------- screen
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var LABEL = { pass: "Pass line", dont: "Don\u2019t pass", passOdds: "Pass odds", dontOdds: "Don\u2019t odds", field: "Field", any7: "Any 7", anyCraps: "Any craps" };
  var PAYS = { pass: "1 to 1", dont: "1 to 1, 12 ties", passOdds: "True odds", dontOdds: "True odds", field: "3 4 9 10 11 \u00b7 2 and 12 pay double", any7: "4 to 1", anyCraps: "2 3 12 \u00b7 7 to 1" };
  function dieFace(el, n) {
    el.textContent = "";
    for (var i = 0; i < 9; i++) {
      var p = document.createElement("span");
      p.className = "cr-pip" + (PIPS[n].indexOf(i) >= 0 ? " on" : "");
      el.appendChild(p);
    }
    el.setAttribute("aria-label", String(n));
  }

  function mount(container, opts) {
    opts = opts || {};
    var C = root.Credits, K = root.ArcadeKit, el = C.el;
    var active = false, table = new Table(), staged = {}, order = [], last = null, rolling = false, random = opts.random || Math.random;

    var wrap = el("div", "lk cr");
    var bar = el("div", "mine-bar lk-bar");
    var creditsEl = C.stat(bar, "Credits"), betEl = C.stat(bar, "On the table"), pointEl = C.stat(bar, "Point", "Off");
    bar.appendChild(K.soundButton());
    wrap.appendChild(bar);

    var felt = el("div", "cr-table");
    // the point boxes, with the puck on the point
    var points = el("div", "cr-points");
    var pointBoxes = {};
    [4, 5, 6, 8, 9, 10].forEach(function (n) { var b = el("div", "cr-point", String(n)); points.appendChild(b); pointBoxes[n] = b; });
    felt.appendChild(points);
    // dice
    var diceRow = el("div", "cr-dice-row");
    var dice = [el("div", "cr-die"), el("div", "cr-die")];
    dice.forEach(function (d) { d.setAttribute("role", "img"); diceRow.appendChild(d); });
    dieFace(dice[0], 6); dieFace(dice[1], 1);
    var rollBox = el("div", "cr-roll-box");
    var rollText = el("div", "cr-roll-text", "");
    rollText.setAttribute("aria-live", "polite");
    rollBox.appendChild(rollText);
    diceRow.appendChild(rollBox);
    felt.appendChild(diceRow);
    // bet spots
    var spots = el("div", "cr-spots");
    var spotEls = {};
    SPOTS.forEach(function (s) {
      var b = el("button", "cr-spot cr-" + s);
      b.type = "button";
      b.innerHTML = '<span class="cr-name"></span><span class="cr-pays"></span>';
      b.querySelector(".cr-name").textContent = LABEL[s];
      b.querySelector(".cr-pays").textContent = PAYS[s];
      b.addEventListener("click", function () { place(s); });
      b.addEventListener("contextmenu", function (e) { e.preventDefault(); takeBack(s); });
      spots.appendChild(b);
      spotEls[s] = b;
    });
    felt.appendChild(spots);
    wrap.appendChild(felt);

    var status = el("p", "cr-status");
    status.setAttribute("aria-live", "polite");
    rollBox.appendChild(status);
    var controls = el("div", "lk-controls");
    var picker = C.chipPicker();
    controls.appendChild(picker.el);
    var undoBtn = el("button", "ghost-btn", "Undo"); undoBtn.type = "button";
    var sameBtn = el("button", "ghost-btn", "Same bets"); sameBtn.type = "button";
    var rollBtn = el("button", "play-btn small", "Roll"); rollBtn.type = "button";
    controls.appendChild(undoBtn);
    controls.appendChild(sameBtn);
    controls.appendChild(rollBtn);
    wrap.appendChild(controls);
    wrap.appendChild(el("p", "mine-help", "Pick a chip, then tap a bet to put it down (right-click or Undo takes it back). Space or Enter rolls."));
    container.appendChild(wrap);

    function stagedTotal() { var t = 0; for (var k in staged) t += staged[k]; return t; }
    function free() { return C.get() - stagedTotal(); }
    function place(s) {
      if (rolling) return;
      var v = picker.value;
      if (v > free()) { status.textContent = "Not enough credits for that chip."; return; }
      if (!table.canBet(s, (staged[s] || 0) + v)) {
        status.textContent = s === "pass" || s === "dont" ? "Line bets go down before the point is set." :
          s === "passOdds" || s === "dontOdds" ? (!table.point ? "Odds go behind a line bet once there's a point." : !table.bets[s === "passOdds" ? "pass" : "dont"] ? "Odds need a " + (s === "passOdds" ? "pass line" : "don\u2019t pass") + " bet." : "That's the most odds allowed here.") : "";
        return;
      }
      staged[s] = (staged[s] || 0) + v;
      order.push([s, v]);
      status.textContent = "";
      K.tone(880, 0.04, "square", 0.06);
      refresh();
    }
    function takeBack(s) {
      if (rolling || !staged[s]) return;
      for (var i = order.length - 1; i >= 0; i--) if (order[i][0] === s) { staged[s] -= order[i][1]; order.splice(i, 1); break; }
      if (!staged[s]) delete staged[s];
      refresh();
    }
    undoBtn.addEventListener("click", function () {
      if (rolling || !order.length) return;
      var o = order.pop();
      staged[o[0]] -= o[1];
      if (!staged[o[0]]) delete staged[o[0]];
      refresh();
    });
    sameBtn.addEventListener("click", function () {
      if (rolling || !last) return;
      staged = {}; order = [];
      var ok = true;
      for (var k in last) {
        if (table.canBet(k, last[k]) && last[k] <= free()) { staged[k] = last[k]; order.push([k, last[k]]); } else ok = false;
      }
      status.textContent = ok ? "" : "Some of those bets can't go down right now.";
      refresh();
    });

    function refresh() {
      creditsEl.textContent = C.fmt(free());
      betEl.textContent = C.fmt(table.onTable() + stagedTotal());
      pointEl.textContent = table.point ? String(table.point) : "Off";
      [4, 5, 6, 8, 9, 10].forEach(function (n) { pointBoxes[n].classList.toggle("on", table.point === n); });
      SPOTS.forEach(function (s) {
        var b = spotEls[s], amount = table.bets[s] + (staged[s] || 0);
        var m = b.querySelector(".lk-marker");
        if (m) m.remove();
        if (amount) b.appendChild(C.marker(amount));
        var odds = s === "passOdds" || s === "dontOdds";
        b.disabled = rolling || (odds ? !table.point || !table.bets[s === "passOdds" ? "pass" : "dont"] : (s === "pass" || s === "dont") && !!table.point && !amount);
        b.setAttribute("aria-label", LABEL[s] + ", pays " + PAYS[s] + (amount ? ", " + amount + " bet" : ""));
      });
      undoBtn.disabled = rolling || !order.length;
      sameBtn.disabled = rolling || !last || stagedTotal() > 0;
      rollBtn.disabled = rolling || (table.onTable() + stagedTotal() === 0);
    }

    function roll(forced) {
      if (rolling) return;
      var st = stagedTotal();
      if (table.onTable() + st === 0) { status.textContent = "Put a bet down first."; return; }
      if (!C.take(st)) { status.textContent = "Not enough credits."; return; }
      for (var k in staged) table.bets[k] += staged[k];
      if (st) last = staged;
      staged = {}; order = [];
      rolling = true;
      status.textContent = "";
      rollText.textContent = "";
      refresh();
      var d1 = forced ? forced[0] : 1 + Math.floor(random() * 6), d2 = forced ? forced[1] : 1 + Math.floor(random() * 6);
      // the dice tumble through a few faces, in steps
      var n = 0, steps = 7;
      (function tumble() {
        if (n < steps) {
          dieFace(dice[0], 1 + Math.floor(Math.random() * 6));
          dieFace(dice[1], 1 + Math.floor(Math.random() * 6));
          dice.forEach(function (d, i) { d.style.transform = "rotate(" + ((n % 2 ? 1 : -1) * (8 + i * 5)) + "deg)"; });
          K.tone(180 + Math.random() * 80, 0.03, "square", 0.05);
          n++;
          setTimeout(tumble, 70 + n * 12);
          return;
        }
        dice.forEach(function (d) { d.style.transform = ""; });
        dieFace(dice[0], d1); dieFace(dice[1], d2);
        land(table.roll(d1, d2));
      })();
    }
    function land(r) {
      rolling = false;
      var paid = 0, lost = 0;
      r.results.forEach(function (x) { paid += x.paid; if (!x.paid) lost += x.stake; else lost += 0; });
      var won = r.results.reduce(function (s, x) { return s + (x.paid > x.stake ? x.paid - x.stake : 0); }, 0);
      if (paid) C.add(paid);
      var what = r.total + (r.total === 7 && r.was ? ", seven out" : !r.was && r.point ? ", the point is " + r.point : r.was && r.total === r.was ? ", point made" : !r.was && (r.total === 7 || r.total === 11) ? ", a natural" : !r.was && (r.total === 2 || r.total === 3 || r.total === 12) ? ", craps" : "");
      rollText.textContent = what.charAt(0).toUpperCase() + what.slice(1);
      var parts = [];
      if (won) parts.push("You win " + C.fmt(won) + ".");
      if (lost) parts.push("You lose " + C.fmt(lost) + ".");
      status.textContent = parts.join(" ");
      if (won) { K.tone(660, 0.1, "triangle", 0.2); K.tone(990, 0.18, "triangle", 0.2, 0.1); }
      else if (lost) K.tone(150, 0.3, "triangle", 0.2);
      // flash the spots that paid
      r.results.forEach(function (x) { if (x.paid > x.stake) { spotEls[x.spot].classList.add("won"); setTimeout(function () { spotEls[x.spot].classList.remove("won"); }, 1200); } });
      refresh();
      if (C.get() < C.MIN && !table.onTable()) status.textContent += " You're out of credits. Play a Gameism. or Wordism. game to earn more.";
    }
    rollBtn.addEventListener("click", function () { roll(); });
    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); roll(); }
    });
    C.on(function () { if (active) refresh(); });

    status.textContent = "Pick a chip and put a bet down, then roll.";
    return {
      show: function () { active = true; refresh(); },
      hide: function () { active = false; },
      readColors: function () {},
      frame: felt,
      table: table,
      place: place,
      roll: roll,
      get staged() { return staged; },
      get rolling() { return rolling; },
      picker: picker,
    };
  }

  var api = { Table: Table, trueOdds: trueOdds, layOdds: layOdds, SPOTS: SPOTS, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Craps = api;
})(typeof window !== "undefined" ? window : this);
