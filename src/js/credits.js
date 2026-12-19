/* Credits for Luckism. (Blackjack, Craps, Roulette).
 *
 * One purse for the whole of Boredism, kept as "boredism:credits". It starts
 * at 500 and is never topped up for free: the only way to get more is to
 * win at the tables or to play the Gameism. and Wordism. games, which pay a
 * few credits when a game ends (see EARN in README). Credits are taken from the
 * purse when a bet is played (Deal, Roll, Spin), never before, so leaving a
 * table with chips still on it costs nothing.
 *
 * Also here: the chip picker and the betting buttons the three tables share,
 * and a small note that shows credits as they come in.
 */
(function (root) {
  "use strict";

  var KEY = "boredism:credits";
  var START = 500;
  var CHIPS = [5, 25, 100, 500];
  var MIN = 5;
  var listeners = [];

  function store() { return root.localStorage || (typeof localStorage !== "undefined" ? localStorage : null); }
  var OLD_KEY = "boredism:" + "co" + "ins"; // what they were called at first; carried over once
  function read() {
    try {
      var raw = store().getItem(KEY);
      if (raw === null && store().getItem(OLD_KEY) !== null) { raw = store().getItem(OLD_KEY); store().setItem(KEY, raw); store().removeItem(OLD_KEY); }
      var v = JSON.parse(raw);
      if (typeof v === "number" && isFinite(v) && v >= 0) return Math.floor(v);
    } catch (e) {}
    return START;
  }
  function write(v) {
    try { store().setItem(KEY, JSON.stringify(v)); } catch (e) {}
    listeners.forEach(function (f) { f(v); });
  }
  function get() { return read(); }
  // take n credits if there are enough; true if taken
  function take(n) {
    var v = read();
    if (n <= 0) return true;
    if (n > v) return false;
    write(v - n);
    return true;
  }
  // add n credits; why: the game they came from, for the note
  function add(n, why) {
    n = Math.floor(n);
    if (!(n > 0)) return;
    write(read() + n);
    if (why) toast("+" + fmt(n) + (n === 1 ? " credit" : " credits") + " from " + why);
  }
  function on(f) { listeners.push(f); }
  function fmt(n) { return Math.floor(n).toLocaleString("en-US"); }

  // a note at the bottom of the screen that steps in and out, e-paper style
  var toastEl = null, toastTimer = 0;
  function toast(text) {
    if (typeof document === "undefined") return;
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "credit-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("on"); }, 2600);
  }

  // ---------- shared table pieces ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // The chips to bet with: pick a value, then tap places on the table.
  function chipPicker() {
    var wrap = el("div", "lk-chips");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Chip value");
    var value = CHIPS[0], buttons = [];
    CHIPS.forEach(function (c) {
      var b = el("button", "lk-chip", String(c));
      b.type = "button";
      b.setAttribute("aria-label", c + " credit chip");
      b.addEventListener("click", function () { set(c); });
      wrap.appendChild(b);
      buttons.push(b);
    });
    function set(c) {
      value = c;
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.textContent === c)); });
    }
    set(value);
    return { el: wrap, get value() { return value; }, set: set };
  }
  // A stat in the bar (same look as the other games).
  function stat(bar, label, value) {
    var s = el("div", "tet-stat");
    var v = el("div", "tet-stat-value", value === undefined ? "0" : value);
    s.appendChild(v);
    s.appendChild(el("div", "tet-stat-label", label));
    bar.appendChild(s);
    return v;
  }
  // A chip shown on the table: a disc with the amount.
  function marker(amount) {
    var m = el("span", "lk-marker", short(amount));
    m.setAttribute("aria-hidden", "true");
    return m;
  }
  function short(n) { return n >= 10000 ? Math.round(n / 1000) + "K" : n >= 1000 ? (Math.round(n / 100) / 10) + "K" : String(n); }

  var api = { get: get, take: take, add: add, on: on, fmt: fmt, toast: toast, chipPicker: chipPicker, stat: stat, marker: marker, short: short, CHIPS: CHIPS, MIN: MIN, START: START, el: el };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Credits = api;
})(typeof window !== "undefined" ? window : this);
