/* Small shared pieces for the newer arcade games (Echo, Bricks, Pegs):
 * DOM helpers, a crisp canvas, the shared sound switch and simple tones.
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
  // A "Sound" switch button that stays in step across games.
  function soundButton() {
    var b = el("button", "ghost-btn kit-sound");
    b.type = "button";
    function show(v) { b.textContent = v ? "Sound on" : "Sound off"; b.setAttribute("aria-pressed", String(v)); }
    show(on);
    listeners.push(show);
    b.addEventListener("click", function () { setSound(!on); if (on) tone(660, 0.08, "triangle", 0.15); });
    return b;
  }
  // wake the audio on the first tap or key press, as browsers require
  function unlock() { if (on) audio(); }
  if (typeof document !== "undefined") {
    document.addEventListener("pointerdown", unlock, { once: true, capture: true });
    document.addEventListener("keydown", unlock, { once: true, capture: true });
  }

  var api = { el: el, css: css, fitCanvas: fitCanvas, tone: tone, hold: hold, soundButton: soundButton, get soundOn() { return on; }, setSound: setSound };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArcadeKit = api;
})(typeof window !== "undefined" ? window : this);
