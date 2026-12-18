// A traditional blinking caret for a text box: a solid ink bar after the
// character the cursor is on. It stays solid while you type and blinks once
// you stop, like the caret in a terminal or a word processor. It stands in
// for the browser's own hairline caret, which is easy to lose at a glance.
//
// The box must sit in a positioned wrapper; the bar is added to it. The
// wrapper only gets "has-caret" (which hides the browser's caret) once this
// has set itself up, so if anything here fails the browser's caret stays.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GeoCaret = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CARET_W = 2; // px, the same weight as the box's underline

  function Caret(input) {
    this.input = input;
    this.wrap = input.parentNode;
    this.el = document.createElement("span");
    this.el.className = "caret";
    this.el.setAttribute("aria-hidden", "true");
    this.wrap.appendChild(this.el);
    this.ctx = document.createElement("canvas").getContext("2d");
    this.focused = document.activeElement === input && document.hasFocus();

    var self = this;
    var update = function () { self.update(); };
    input.addEventListener("focus", function () { self.focused = true; self.update(); });
    // blur also fires when the whole window or app loses focus
    input.addEventListener("blur", function () { self.focused = false; self.update(); });
    ["input", "keydown", "keyup", "mousedown", "mouseup", "select", "scroll"].forEach(function (ev) {
      input.addEventListener(ev, update);
    });
    document.addEventListener("selectionchange", update);
    window.addEventListener("resize", update);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);

    this.wrap.classList.add("has-caret");
    this.update();
  }

  // True when typing would land in the box right now.
  Caret.prototype.live = function () {
    var inp = this.input;
    return this.focused && document.activeElement === inp && !inp.disabled && !inp.readOnly &&
      inp.offsetParent !== null && inp.selectionStart === inp.selectionEnd;
  };

  Caret.prototype.update = function () {
    var inp = this.input;
    var el = this.el;
    if (!this.live()) {
      el.classList.remove("on", "blink");
      return;
    }
    var cs = window.getComputedStyle(inp);
    var size = parseFloat(cs.fontSize) || 16;
    this.ctx.font = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily].join(" ");
    var before = inp.value.slice(0, inp.selectionStart);
    var spacing = parseFloat(cs.letterSpacing) || 0; // "normal" -> 0
    var width = this.ctx.measureText(before).width + spacing * Array.from(before).length;

    var padL = parseFloat(cs.paddingLeft) || 0;
    var padR = parseFloat(cs.paddingRight) || 0;
    var padT = parseFloat(cs.paddingTop) || 0;
    var padB = parseFloat(cs.paddingBottom) || 0;
    var bordL = parseFloat(cs.borderLeftWidth) || 0;
    var bordT = parseFloat(cs.borderTopWidth) || 0;
    var left = inp.offsetLeft + bordL + padL;
    var right = inp.offsetLeft + bordL + inp.clientWidth - padR - CARET_W;
    var x = Math.max(left, Math.min(right, left + width - inp.scrollLeft + 1));

    var boxH = inp.clientHeight - padT - padB;
    var h = Math.round(size * 1.08);
    var y = inp.offsetTop + bordT + padT + (boxH - h) / 2;

    el.style.width = CARET_W + "px";
    el.style.height = h + "px";
    el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
    el.classList.add("on");
    // Restart the blink so the bar stays solid while keys are being pressed.
    el.classList.remove("blink");
    void el.offsetWidth;
    el.classList.add("blink");
  };

  return { Caret: Caret };
});
