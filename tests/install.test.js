// The install steps each phone and computer is shown (js/install.js).
const test = require("node:test");
const assert = require("node:assert");
const I = require("../src/js/install.js");

const ios = (tail) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail} Mobile/15E148 Safari/604.1`;
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15";
const CHROME = (os, tail = "") => `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 ${tail}Safari/537.36`;
const told = (ua, touches) => { const d = I.device(ua, touches); return [d.tab, ...I.steps(d.tab, d).map((s) => s[0].replace(/\*/g, ""))]; };

test("each iPhone gets its own Safari's steps", () => {
  assert.deepEqual(told(ios("Version/27.1"), 5), ["iphone", "Tap the three lines, left of the address.", "Tap Share.", "Tap View More.", "Tap Add to Home Screen.", "Tap Add."]);
  assert.deepEqual(told(ios("Version/26.2"), 5), ["iphone", "Tap the three dots, right of the address.", "Tap Share.", "Tap View More.", "Tap Add to Home Screen.", "Tap Add."]);
  assert.deepEqual(told(ios("Version/18.6"), 5), ["iphone", "Tap Share, at the bottom of the screen.", "Scroll down and tap Add to Home Screen.", "Tap Add."]);
  assert.match(told(ios("CriOS/143.0"), 5)[1], /^Tap Share, beside the address/);
});
test("an iPad isn't taken for a Mac", () => {
  assert.deepEqual(told(MAC, 5).slice(0, 2), ["iphone", "Tap Share, at the top beside the address."]);
  assert.deepEqual(told(MAC, 0), ["computer", "Click File, at the top of the screen.", "Click Add to Dock.", "Click Add."]);
});
test("Android and computers", () => {
  assert.match(told(CHROME("Linux; Android 10; K", "Mobile "), 5).join(" "), /^android Tap the three dots, beside the address\. Tap Install and create shortcut/);
  assert.match(told("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/143.0.0.0 Mobile Safari/537.36", 5).join(" "), /^android Tap the menu, at the bottom right/);
  assert.match(told(CHROME("Windows NT 10.0; Win64; x64"), 0).join(" "), /^computer Click the install button/);
  assert.match(told("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0", 0)[1], /Chrome or Edge/);
});
test("inside another app, the first step is to open a real browser", () => {
  assert.match(told(ios("") + " Instagram 400.0", 5)[1], /^Open this page in Safari/);
  assert.match(told(CHROME("Linux; Android 14; Pixel 9; wv", "Mobile ") + " [FB_IAB/FB4A;FBAV/500.0]", 5)[1], /^Open this page in Chrome/);
});
test("the steps for someone else's device can be looked up from any other", () => {
  const pc = I.device(CHROME("Windows NT 10.0; Win64; x64"), 0);
  assert.equal(I.steps("iphone", pc).length, 5);
  assert.equal(I.steps("android", pc).length, 3);
  assert.match(I.notes("iphone", pc).join(" "), /older iPhone/);
});
