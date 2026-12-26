// End-to-end checks of the built game (dist/boredism.html) in headless
// Chrome, following the requirements checklist.
//
//   npm run build && npm run test:e2e
//
// The checks come in seven parts, each in its own browser and run side by side;
// "node tests/e2e.mjs 3" runs one of them on its own.
//
// Screenshots go to scratch/shots/ for a visual check.
import puppeteer from "puppeteer";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";

const PARTS = 7;
const part = +process.argv[2] || 0;
if (!part) {
  const queue = Array.from({ length: PARTS }, (_, i) => i + 1);
  const out = [], sum = [0, 0];
  let bad = false;
  const run = (n) => new Promise((done) => {
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), String(n)]);
    out[n] = "";
    p.stdout.on("data", (d) => { out[n] += d; });
    p.stderr.on("data", (d) => { out[n] += d; });
    p.on("close", (code) => {
      const m = /(\d+) passed, (\d+) failed/.exec(out[n]);
      if (code || !m) bad = true;
      if (m) { sum[0] += +m[1]; sum[1] += +m[2]; }
      console.log(`---- part ${n}\n${out[n]}`);
      done();
    });
  });
  const worker = async () => { while (queue.length) await run(queue.shift()); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, worker));
  console.log(`\nAll parts: ${sum[0]} passed, ${sum[1]} failed${bad && !sum[1] ? " (a part stopped early)" : ""}`);
  process.exit(bad ? 1 : 0);
}

const FILE = fileURLToPath(new URL("../dist/boredism.html", import.meta.url));
const SHOTS = fileURLToPath(new URL("../scratch/shots/", import.meta.url));
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
let passes = 0;
function check(cond, msg) {
  if (cond) { passes++; console.log("  ok   " + msg); }
  else { failures++; console.log("  FAIL " + msg); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 900 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

async function fresh() {
  await page.goto("file://" + FILE);
  await page.evaluate(() => localStorage.clear());
  await page.goto("file://" + FILE);
}
const val = (sel) => page.$eval(sel, (e) => e.value);
const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const visible = (sel) => page.$eval(sel, (e) => !e.closest("[hidden]") && e.offsetParent !== null);
const found = () => page.evaluate(() => Array.from(window.Boredism.game.found));
async function typeSlow(s, delay = 35) {
  await page.type("#answer", s, { delay });
}
async function clearBox() {
  await page.$eval("#answer", (e) => { e.value = ""; e.dispatchEvent(new Event("input")); });
}
// Give up asks "Sure?" once there's something to lose.
async function giveUp() {
  await page.click("#giveUp");
  if (await page.evaluate(() => window.Boredism.game.status !== "ended")) await page.click("#giveUp");
}
// The same for any game's main button.
async function press(sel) {
  await page.click(sel);
  if (await page.$eval(sel, (e) => e.classList.contains("is-sure"))) await page.click(sel);
}
// ---- globe helpers
const frames = (n = 2) => page.evaluate((n) => new Promise((r) => {
  const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step));
  step();
}), n);
// Turn the globe (no animation) so a country's label point is in the middle.
async function look(id, k) {
  await page.evaluate((id, k) => {
    const v = window.Boredism.mapView;
    const l = window.GEO_GLOBE.meta[id].l;
    v.flyTo(l[0], l[1], k || v.k, 0);
    v.lastMove = 0;
  }, id, k);
  await frames(3);
}
// Page coordinates of a country's label point on the globe.
const pointOf = (id) => page.evaluate((id) => {
  const v = window.Boredism.mapView;
  v.applyView();
  const r = v.stage.getBoundingClientRect();
  const p = v.proj(window.GEO_GLOBE.meta[id].l);
  return { x: r.left + p[0], y: r.top + p[1] };
}, id);
// Colour of the globe drawing at a country's label point (markers and labels
// are a separate layer, so they don't get in the way).
const colorOf = (id) => page.evaluate((id) => {
  const v = window.Boredism.mapView;
  v.applyView();
  const p = v.proj(window.GEO_GLOBE.meta[id].l);
  const d = v.ctx.getImageData(Math.round(p[0] * v.dpr), Math.round(p[1] * v.dpr), 1, 1).data;
  return [d[0], d[1], d[2]];
}, id);
// Compare a sampled colour with one of the globe's theme colours (the rim
// shading darkens things slightly, hence the tolerance).
const themeColor = (key) => page.evaluate((key) => {
  const h = window.Boredism.mapView.colors[key];
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}, key);
const nearColor = (a, b, tol = 30) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
async function looksLike(id, key) {
  const [got, want] = [await colorOf(id), await themeColor(key)];
  return { ok: nearColor(got, want), got, want };
}

// Let the menu finish moving in (a row's name may still be sliding back into
// place over the other rows).
const stillMenu = (sel) => page.waitForFunction((sel) => document.querySelector(sel).getAnimations({ subtree: true }).every((a) => a.playState !== "running"), {}, sel);
async function play(mode, opts = {}) {
  const quiz = opts.quiz || "globeism";
  if (await page.evaluate((q) => document.getElementById("menu").hidden || window.Boredism.quiz.id !== q, quiz)) await page.evaluate((q) => window.Boredism.go(q), quiz);
  await stillMenu("#menu");
  await page.click(`.card[data-mode="${mode}"]`);
  await page.waitForSelector("#playBtn", { visible: true });
  if (opts.stopwatch) await page.click('#timerType [data-type="stopwatch"]');
  if (opts.min !== undefined) {
    await page.$eval("#limitMin", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, String(opts.min));
    await page.$eval("#limitSec", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, String(opts.sec || 0));
  }
  await page.click("#playBtn");
  await page.waitForSelector("#answer", { visible: true });
}

let hs, f, c;
// What the launcher is showing.
const hubState = () => page.evaluate(() => ({
  place: window.Boredism.place,
  title: document.title,
  hub: !document.getElementById("hub").hidden,
  menu: !document.getElementById("menu").hidden,
  h1: document.getElementById("hubTitle").textContent,
  back: document.getElementById("hubBack").hidden ? null : document.getElementById("hubBack").textContent,
  rows: [...document.querySelectorAll("#hubList .card")].map((c) => c.querySelector("h2").textContent + "|" + c.querySelector(".card-meta").textContent),
}));
async function clickCountry(id, exact) {
  const pt = await pointOf(id);
  await page.mouse.click(pt.x + (exact ? 0 : 12), pt.y + (exact ? 0 : 6));
}

// ---------------------------------------------------------------- menu
if (part === 1) {
console.log("Menu");
await fresh();
check((await page.$$(".card[data-mode]")).length === 6, "menu shows three modes, then Flags, Capitals and Shapes");
check(!(await page.content()).toLowerCase().includes("coming soon"), "no 'coming soon'");
check((await page.title()) === "Boredism" && (await text(".wordmark")) === "Boredism", "the game is called Boredism");
const mark = await page.evaluate(() => {
  const svg = document.querySelector(".logo"), r = svg.querySelector("rect"), t = svg.querySelector("path"), c = svg.querySelector("circle");
  const x = +r.getAttribute("x"), y = +r.getAttribute("y"), w = +r.getAttribute("width"), h = +r.getAttribute("height");
  const n = t.getAttribute("d").match(/-?[\d.]+/g).map(Number); // apex x y, right x y, left x
  const pts = [[n[0], n[1]], [n[2], n[3]], [n[4], n[3]]];
  const onEdge = pts.every(([px, py]) => Math.abs(py - y) < 1e-6 || Math.abs(py - (y + h)) < 1e-6) && Math.abs(pts[0][1] - y) < 1e-6 &&
    Math.abs(pts[1][0] - (x + w)) < 1e-6 && Math.abs(pts[2][0] - x) < 1e-6;
  // the globe touches all three sides of the triangle (its incircle)
  const cx = +c.getAttribute("cx"), cy = +c.getAttribute("cy"), cr = +c.getAttribute("r");
  const dist = ([ax, ay], [bx, by]) => Math.abs((by - ay) * cx - (bx - ax) * cy + bx * ay - by * ax) / Math.hypot(by - ay, bx - ax);
  const inscribed = [dist(pts[0], pts[1]), dist(pts[1], pts[2]), dist(pts[2], pts[0])].every((d) => Math.abs(d - cr) < 0.01);
  return { onEdge, inscribed, size: svg.getBoundingClientRect().width };
});
check(mark.onEdge && mark.inscribed && mark.size === 30, "the logo's triangle tips touch the square and the globe sits inside the triangle touching each side " + JSON.stringify(mark));
check((await page.content()).indexOf("Sporcle") === -1, "no Sporcle branding in the page");
check(!(await page.evaluate(() => document.body.innerText)).includes("193 UN"), "no note under the menu cards");
const menuText = await page.evaluate(() => ({
  h1: document.querySelector("#menu .hero h1").textContent,
  sub: document.querySelectorAll("#menu .hero p").length,
  subText: document.querySelector("#menu .hero p").textContent,
  titles: [...document.querySelectorAll("#menu .card h2")].map((h) => h.textContent),
  desc: document.querySelectorAll("#menu .card p").length,
  record: document.querySelector('[data-best="map"]').textContent,
}));
check(menuText.h1 === "Globe" && menuText.sub === 1 && menuText.subText === "Name Every Country On Earth.", "Globe's heading has Name Every Country On Earth. under it: " + JSON.stringify(menuText));
check(menuText.titles.join("|") === "Classic|Blind|Location|Flags|Capitals|Shapes" && menuText.desc === 0, "modes are Classic, Blind and Location, then Flags, Capitals and Shapes, with no descriptions: " + JSON.stringify(menuText));
check(menuText.record === "", "a mode with no record leaves its row blank: " + JSON.stringify(menuText.record));
// bests saved while the game was called Geographism carry over
await page.evaluate(() => localStorage.setItem("geographism:best:list", JSON.stringify({ found: 150, timeMs: 700000, date: "2026-12-01T18:00:00.000Z" })));
await page.goto("file://" + FILE);
const carried = await page.evaluate(() => [document.querySelector('[data-best="list"] .record-score')?.textContent, localStorage.getItem("boredism:best:list") !== null]);
check(carried[0] === "150/197 in 11:40" && carried[1], "a personal best saved under the old name Geographism still shows " + JSON.stringify(carried));

// ---------------------------------------------------------------- launcher
console.log("Launcher: home, Geographism., Globe");
await fresh();
hs = await hubState();
check(hs.place === "home" && hs.hub && !hs.menu && hs.title === "Boredism", "the game opens on the home screen " + JSON.stringify(hs));
check(hs.h1 === "Pick Something To Play." && hs.back === null && hs.rows.join() === "Geographism.|,Gameism.|,Wordism.|,Logicism.|,Recallism.|" && !(await page.$("#homeCredits")) && !(await page.evaluate(() => "Credits" in window)), "home lists Geographism., Gameism., Wordism., Logicism. and Recallism., with no Luckism. or credits " + JSON.stringify(hs));
check(await page.evaluate(() => { const r = document.getElementById("hubMark").getBoundingClientRect(); return r.width > 300 && getComputedStyle(document.querySelector("#hubMark rect")).stroke !== "none"; }), "home shows the Boredism mark large");
await page.screenshot({ path: SHOTS + "00-home.png" });
const artState = () => page.evaluate(() => {
  const map = document.querySelector("#hubMap canvas");
  let lum = null;
  if (!document.getElementById("hubMap").hidden && map.width) {
    const d = map.getContext("2d").getImageData(0, 0, map.width, map.height).data;
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 200) { sum += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; }
    lum = { mean: Math.round(sum / n), coverage: +(n / (d.length / 4 / 97)).toFixed(2) };
  }
  return {
    mark: !document.getElementById("hubMark").hasAttribute("hidden"),
    map: !document.getElementById("hubMap").hidden && getComputedStyle(document.getElementById("hubMap")).visibility === "visible",
    layer: !document.getElementById("morphLayer").hidden,
    globe: getComputedStyle(document.getElementById("menuGlobe")).visibility,
    lum,
  };
});
await page.click('#hubList .card[data-to="geographism"]');
const morphed = await page.evaluate(() => document.getElementById("hubTitle").getAnimations().length);
const eases = await page.evaluate(() => document.getAnimations().map((a) => a.effect.getTiming().easing));
let art = await artState();
check(eases.length > 0 && !eases.some((e) => /steps/.test(e)), "the new screen fades in smoothly, with no stepped easing " + JSON.stringify(eases));
check(art.layer && art.mark && !art.map, "the circle in the mark grows into the map while the rest of the mark steps away " + JSON.stringify(art));
hs = await hubState();
check(hs.place === "geographism" && hs.h1 === "Geographism." && hs.back === "\u2190 Boredism" && hs.rows.join() === "Globe|,America|" && hs.title === "Geographism. | Boredism", "Geographism. lists Globe and America " + JSON.stringify(hs));
check(morphed === 1, "the name you picked grows into the heading");
await sleep(1000);
art = await artState();
check(!art.layer && !art.mark && art.map && art.lum && art.lum.coverage > 0.7, "then Geographism. shows the round world map on its own " + JSON.stringify(art));
const flat = await page.evaluate(() => {
  // the last drawing was the map, so its projection is the flat one
  const pr = window.Boredism.worldMap.proj, c = document.querySelector("#hubMap canvas"), w = c.getBoundingClientRect().width;
  const pole = pr([0, 90]), equator = pr([12, 0]), rim = pr([12, -60]);
  return { pole: pole.map((v) => +(v / w).toFixed(3)), equator: +((equator[1] - pole[1]) / w).toFixed(3), rim: +((rim[1] - pole[1]) / w).toFixed(3) };
});
check(flat.pole[0] === 0.5 && flat.pole[1] === 0.5 && Math.abs(flat.equator - 0.3) < 0.005 && Math.abs(flat.rim - 0.5) < 0.005,
  "the map is the UN-style one: North Pole in the middle, distances true from it, out to 60°S at the rim " + JSON.stringify(flat));
const paperLum = art.lum.mean;
await page.evaluate(() => window.Boredism.setLook("slate"));
art = await artState();
check(art.lum.mean < paperLum - 80, "the map turns charcoal in the dark look " + JSON.stringify([paperLum, art.lum.mean]));
await page.screenshot({ path: SHOTS + "00-geographism-dark.png" });
await page.evaluate(() => window.Boredism.setLook("paper"));
await page.screenshot({ path: SHOTS + "00-geographism.png" });
// record how the morph layer turns the map, frame by frame
await page.evaluate(() => {
  const wm = window.Boredism.worldMap, orig = wm.render.bind(wm);
  window.__curl = [];
  wm.render = function (ctx, v, dpr) {
    if (ctx.canvas.id === "morphLayer") window.__curl.push(v.lon);
    return orig(ctx, v, dpr);
  };
});
await page.click('#hubList .card[data-to="globeism"]');
await sleep(150);
const popped = await page.evaluate(() => ({ spin: window.Boredism.menuGlobe.autoSpin, place: window.Boredism.place, title: document.title, back: document.getElementById("menuBack").textContent,
  hub: !document.getElementById("hub").hidden, menu: !document.getElementById("menu").hidden, h1: document.getElementById("menuTitle").textContent,
  sub: document.querySelector("#menu .hero-sub").textContent, titleMorph: document.getElementById("menuTitle").getAnimations().length }));
art = await artState();
check(popped.place === "globeism" && popped.menu && !popped.hub && popped.title === "Globe | Boredism" && popped.back === "\u2190 Geographism.", "Globe opens the globe page with its three modes " + JSON.stringify(popped));
check(popped.h1 === "Globe" && popped.sub === "Name Every Country On Earth." && popped.titleMorph === 1, "its heading is Globe with Name Every Country On Earth. underneath, grown from the row " + JSON.stringify(popped));
check(art.layer && art.globe === "hidden", "the flat map curls up into the globe " + JSON.stringify(art));
check(popped.spin > 100, "which spins fast as it comes up " + popped.spin);
await sleep(2200);
const settled = await page.evaluate(() => ({ spin: window.Boredism.menuGlobe.autoSpin, layer: !document.getElementById("morphLayer").hidden, globe: getComputedStyle(document.getElementById("menuGlobe")).visibility }));
check(settled.spin === 7 && !settled.layer && settled.globe === "visible", "then the real globe takes over and settles into its slow turn " + JSON.stringify(settled));
const curl = await page.evaluate(() => {
  const l = window.__curl, back = [];
  for (let i = 1; i < l.length; i++) if (l[i] < l[i - 1] - 0.01) back.push([i, l[i - 1], l[i]]);
  delete window.Boredism.worldMap.render; // back to the prototype's
  return { frames: l.length, first: l[0], last: l[l.length - 1], back };
});
check(curl.frames > 10 && curl.first === 12 && curl.back.length === 0, "the map turns one way only as it curls into the globe, never jumping back " + JSON.stringify(curl));
await page.screenshot({ path: SHOTS + "01-menu.png" });
await page.click("#menuBack");
hs = await hubState();
art = await artState();
check(hs.place === "geographism" && hs.hub && !hs.menu && art.layer && !art.map, "back from Globe flattens the globe back into the map " + JSON.stringify([hs.place, art]));
check(await page.evaluate(() => window.Boredism.menuGlobe.autoSpin === 0), "the menu globe stops turning when it's out of sight");
await sleep(1500);
art = await artState();
check(art.map && !art.layer && !art.mark, "and the map is left on its own " + JSON.stringify(art));
await page.click("#hubBack");
hs = await hubState();
art = await artState();
const settledRow = await page.evaluate(() => document.querySelector('#hubList .card[data-to="geographism"] h2').getAnimations().length);
check(hs.place === "home" && settledRow === 1 && art.layer && art.mark, "back home, the heading settles into its row and the map shrinks into the mark's circle " + JSON.stringify(art));
await sleep(1000);
art = await artState();
const markOpacity = await page.evaluate(() => [...document.querySelectorAll("#hubMark > .mk-only, #hubSquare")].map((e) => getComputedStyle(e).opacity).join());
check(art.mark && !art.map && !art.layer && !/0\./.test(markOpacity) && !markOpacity.split(",").includes("0"), "and the whole mark is back " + markOpacity);
// cutting a transition short leaves nothing half done
await page.click('#hubList .card[data-to="geographism"]');
await sleep(80);
await page.click("#hubBack");
await sleep(60);
await page.click('#hubList .card[data-to="geographism"]');
await sleep(300);
await page.click('#hubList .card[data-to="globeism"]');
await sleep(100);
await page.click("#menuBack");
await sleep(1600);
art = await artState();
hs = await hubState();
check(hs.place === "geographism" && art.map && !art.mark && !art.layer && art.globe === "visible", "quick clicks mid-transition still end on a clean screen " + JSON.stringify(art));
await page.click("#hubBack");
await sleep(900);
// a mode's name carries into the game screen and back
await page.evaluate(() => window.Boredism.go("globeism"));
await sleep(300);
await page.click('.card[data-mode="list"]');
check(await page.evaluate(() => document.getElementById("gameTitle").getAnimations().length === 1), "a mode's name grows into the game's title");
check((await text("#backToMenu")) === "\u2190 Globe", "the game's back link says where it goes");
await page.click("#backToMenu");
check(await page.evaluate(() => window.Boredism.place === "globeism" && document.querySelector('.card[data-mode="list"] h2').getAnimations().length === 1), "and settles back into its row on the way out");
// Default and Location: the menu's globe glides into the game's globe
for (const mode of ["map", "click"]) {
  await page.evaluate(() => window.Boredism.go("globeism"));
  await sleep(2600);
  const lon0 = await page.evaluate(() => window.Boredism.menuGlobe.lon);
  await page.click(`.card[data-mode="${mode}"]`);
  const mid = await page.evaluate(() => ({ layer: !document.getElementById("morphLayer").hidden, board: getComputedStyle(document.getElementById("mapBoard")).visibility }));
  check(mid.layer && mid.board === "hidden", `the menu globe glides down into the ${mode} game's globe ` + JSON.stringify(mid));
  await sleep(1200);
  const end = await page.evaluate(() => ({ layer: !document.getElementById("morphLayer").hidden, board: getComputedStyle(document.getElementById("mapBoard")).visibility,
    lon: window.Boredism.mapView.lon, lat: window.Boredism.mapView.lat, k: window.Boredism.mapView.k }));
  const dLon = Math.abs(((end.lon - lon0) % 360 + 540) % 360 - 180);
  check(!end.layer && end.board === "visible" && dLon < 3 && end.k === 1, "and the game's globe takes over facing the same way " + JSON.stringify({ lon0, ...end }));
  await page.click("#backToMenu");
}
await page.click('.card[data-mode="list"]');
check(await page.evaluate(() => document.getElementById("morphLayer").hidden), "Blind has no globe, so nothing glides");
await page.click("#backToMenu");
// the logo goes home from anywhere, and stops a game in progress
await play("map");
check(await page.evaluate(() => window.Boredism.mapView.hideBorders === false), "Classic keeps every border");
await page.click("#brandHome");
const gone = await page.evaluate(() => ({ place: window.Boredism.place, status: window.Boredism.game.status, ticking: !!window.Boredism.game.interval, game: !document.getElementById("game").hidden }));
check(gone.place === "home" && gone.status === "menu" && !gone.ticking && !gone.game, "the logo goes home from mid-game and stops the clock " + JSON.stringify(gone));
// keyboard
await page.focus('#hubList .card[data-to="geographism"]');
await page.keyboard.press("Enter");
check(await page.evaluate(() => window.Boredism.place === "geographism" && document.activeElement.getAttribute("data-to") === "globeism"), "Enter opens a row, and the focus moves to the next screen's first row");
await page.keyboard.press("Enter");
check(await page.evaluate(() => window.Boredism.place === "globeism" && document.activeElement.getAttribute("data-mode") === "map"), "Enter on Globe lands on Classic");
// reduced motion: screens just switch
const rm = await browser.newPage();
await rm.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
await rm.goto("file://" + FILE);
await rm.click('#hubList .card[data-to="geographism"]');
await rm.click('#hubList .card[data-to="globeism"]');
const still = await rm.evaluate(() => document.getAnimations().length);
check(still === 0 && (await rm.evaluate(() => window.Boredism.place)) === "globeism", "with reduced motion the screens switch without moving " + still);
await rm.close();
await fresh();

// ---------------------------------------------------------------- map mode
console.log("World Map: start screen and typing");
await page.evaluate(() => window.Boredism.go("globeism"));
await page.click('.card[data-mode="map"]');
check(await visible("#playBtn"), "Play button shown before starting");
check((await val("#limitMin")) === "15" && (await val("#limitSec")) === "00", "time limit defaults to 15:00");
check((await text("#timer")) === "15:00", "timer shows 15:00 before start");
check(await visible("#mapBoard svg"), "map is visible before starting");
check((await page.$$("#mapBoard .marker")).length === 197, "197 country markers");
await page.screenshot({ path: SHOTS + "02-map-ready.png" });
await page.click("#playBtn");
check(await page.evaluate(() => document.activeElement.id === "answer"), "answer box is focused on start");
check((await text('label[for="answer"]')) === "Answer:", "box is labelled 'Answer:'");
// The page must stay readable when the host app is in dark mode.
const inputColors = await page.evaluate(() => {
  const root = document.documentElement;
  root.style.colorScheme = "dark";
  const out = {
    text: ["answer", "limitMin"].map((id) => getComputedStyle(document.getElementById(id)).color),
    page: getComputedStyle(document.body).backgroundColor,
  };
  root.style.colorScheme = "";
  return out;
});
check(inputColors.text.every((c) => c === "rgb(59, 59, 56)") && inputColors.page === "rgb(222, 220, 214)", "typed text stays dark on the light paper when the host is in dark mode: " + JSON.stringify(inputColors));
const lookState = () => page.evaluate(async () => {
  await document.fonts.ready;
  const v = window.Boredism.mapView;
  return {
    look: document.documentElement.getAttribute("data-look"),
    saved: localStorage.getItem("boredism:look"),
    page: getComputedStyle(document.body).backgroundColor,
    text: getComputedStyle(document.getElementById("answer")).color,
    ocean: v.colors.ocean,
    sea: !!v.colors.dots,
    grain: getComputedStyle(document.body, "::after").backgroundImage.slice(0, 4),
    pressed: [...document.querySelectorAll("#lookSwitch button")].map((b) => b.getAttribute("aria-pressed")).join(","),
    font: getComputedStyle(document.body).fontFamily.startsWith('"Boredism Sans"') && [...document.fonts].some((f) => f.family.includes("Boredism Sans") && f.weight === "700" && f.status === "loaded"),
  };
});
const light0 = await lookState();
check(light0.look === "paper" && light0.saved === null && light0.pressed === "true,false", "starts in the light paper look, following the system, with nothing saved: " + JSON.stringify(light0));
check(light0.grain === "none" && !light0.sea && light0.font, "the paper is plain, the sea too, with the bundled Helvetica-style font: " + JSON.stringify(light0));
await page.click('#lookSwitch button[data-look="slate"]');
const dark1 = await lookState();
check(dark1.look === "slate" && dark1.saved === '"slate"' && dark1.page === "rgb(42, 42, 40)" && dark1.text === "rgb(210, 208, 201)" && dark1.ocean === "#2a2a28" && dark1.pressed === "false,true", "the Dark toggle turns the page and globe charcoal and is remembered: " + JSON.stringify(dark1));
await page.click('#lookSwitch button[data-look="paper"]');
const light2 = await lookState();
check(light2.look === "paper" && light2.saved === '"paper"' && light2.ocean === "#dedcd6", "the Light toggle brings the paper back: " + JSON.stringify(light2));
check((await text("#score")) === "0/197", "score starts at 0/197");

await typeSlow("france");
check((await val("#answer")) === "", "box clears on a correct answer");
check((await text("#score")) === "1/197", "score goes to 1/197");
check(await page.evaluate(() => window.Boredism.mapView.state.FRA === "found"), "France is marked found");
await frames(1);
const franceNow = await looksLike("FRA", "flash");
check(franceNow.ok, "France flashes grey first " + JSON.stringify(franceNow));
await sleep(1700);
await frames(2);
const franceLater = await looksLike("FRA", "found");
check(franceLater.ok, "then settles to solid black " + JSON.stringify(franceLater));
check((await looksLike("DZA", "land")).ok, "unfound Algeria stays plain land colour");
await page.keyboard.press("Enter");
check((await text("#score")) === "1/197", "Enter does nothing");

await typeSlow("fra");
check((await val("#answer")) === "fra", "partial text stays in the box");
await clearBox();
await typeSlow("france");
check((await val("#answer")) === "france" && (await text("#score")) === "1/197", "a found country can't score again");
await clearBox();

await typeSlow("  DPRK ");
check((await found()).includes("PRK"), "shortcut 'DPRK' + case + spaces works");
await clearBox();
await typeSlow("burma");
check((await found()).includes("MMR"), "shortcut 'burma' works");
await typeSlow("côte d'ivoire");
check((await found()).includes("CIV"), "accented name works");
await typeSlow("u.s.a.");
check((await found()).includes("USA"), "'u.s.a.' works");

console.log("World Map: prefix delay");
await typeSlow("ukraine", 40);
let f = await found();
check(f.includes("UKR") && !f.includes("GBR"), "typing 'ukraine' gets Ukraine, not the UK");
check((await val("#answer")) === "", "box is clear after Ukraine");
await typeSlow("uk");
await sleep(450);
check((await found()).includes("GBR"), "'uk' alone is accepted after a short pause");
await typeSlow("nigeria", 40);
f = await found();
check(f.includes("NGA") && !f.includes("NER"), "typing 'nigeria' gets Nigeria, not Niger");
await typeSlow("niger");
check((await found()).includes("NER"), "'niger' is instant once Nigeria is found");
await typeSlow("guinea-bissau", 40);
f = await found();
check(f.includes("GNB") && !f.includes("GIN"), "typing 'guinea-bissau' gets Guinea-Bissau");
await typeSlow("dominican republic", 40);
f = await found();
check(f.includes("DOM") && !f.includes("DMA"), "typing 'dominican republic' gets the Dominican Republic");

console.log("World Map: score, pause, timer");
await page.click("#scoreToggle");
check(/^\d+%$/.test(await text("#score")), "score switches to a percentage");
await page.click("#scoreToggle");
await page.click("#pauseBtn");
check(await visible("#pauseOverlay"), "pause hides the board");
check(await page.$eval("#answer", (e) => e.disabled), "typing is off while paused");
const t1 = await text("#timer");
await sleep(1500);
check((await text("#timer")) === t1, "clock stops while paused");
await page.click("#pauseBtn");
check(!(await visible("#pauseOverlay")), "resume shows the board again");
const before = await page.evaluate(() => window.Boredism.game.addedMin);
await page.click("#addMinute");
check((await page.evaluate(() => window.Boredism.game.addedMin)) === before + 1, "+1:00 adds a minute");
const tsec = (s) => { const [m, x] = s.split(":").map(Number); return m * 60 + x; };
check(tsec(await text("#timer")) > 15 * 60, "timer shows more than 15:00 after +1:00");

console.log("World Map: labels and zoom");
await typeSlow("car");
await page.waitForFunction(() => {
  const g = Array.from(document.querySelectorAll(".label")).find((l) => l.textContent.includes("Afr"));
  return g && g.style.display !== "none";
});
check((await page.evaluate(() => Array.from(document.querySelectorAll(".label text")).map((t) => t.textContent))).includes("Cen. Afr. Rep."), "zoomed out: short label 'Cen. Afr. Rep.'");
await page.screenshot({ path: SHOTS + "03-map-playing.png" });
// zoom far in on the Central African Republic
await page.evaluate(() => {
  const v = window.Boredism.mapView;
  v.applyView();
  const p = v.proj(window.GEO_GLOBE.meta.CAF.l);
  v.zoomAt(p[0], p[1], 6);
});
await sleep(200);
const labelsZoomed = await page.evaluate(() => Array.from(document.querySelectorAll(".label")).filter((g) => g.style.display !== "none").map((g) => g.textContent));
check(labelsZoomed.includes("Central African Republic"), "zoomed in: full label 'Central African Republic'");
await page.screenshot({ path: SHOTS + "04-map-zoomed.png" });
// wheel zoom keeps the spot under the pointer in place
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(500);
const box = await page.$eval("#mapBoard", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
// whole pixels, as mouse events report them
const mx = Math.round(box.x + box.w * 0.56), my = Math.round(box.y + box.h * 0.4);
const under = () => page.evaluate((x, y) => {
  const v = window.Boredism.mapView;
  v.applyView();
  const r = v.stage.getBoundingClientRect();
  return v.proj.invert([x - r.left, y - r.top]);
}, mx, my);
const spot0 = await under();
await page.mouse.move(mx, my);
for (let i = 0; i < 8; i++) await page.mouse.wheel({ deltaY: -200 });
await sleep(150);
check((await page.evaluate(() => window.Boredism.mapView.k)) > 3, "mouse wheel zooms in");
const spot1 = await under();
const drift = Math.hypot(spot1[0] - spot0[0], spot1[1] - spot0[1]);
check(drift < 0.01, `the spot under the pointer stays put while zooming (moved ${drift.toFixed(4)} degrees)`);
const lon0 = await page.evaluate(() => window.Boredism.mapView.lon);
await page.mouse.down();
await page.mouse.move(mx + 120, my + 40, { steps: 6 });
await page.mouse.up();
check((await page.evaluate(() => window.Boredism.mapView.lon)) < lon0, "dragging right spins the globe to the west");
check(await page.evaluate(() => document.activeElement.id === "answer"), "answer box keeps focus after dragging");
await sleep(600);
check(await page.evaluate(() => window.Boredism.mapView.detailed === true), "full-detail outlines come back once the globe stops");

// round globe, far side hidden
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(500);
await look("FRA", 1);
const globeShape = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  const px = (x, y) => Array.from(v.ctx.getImageData(Math.round(x * v.dpr), Math.round(y * v.dpr), 1, 1).data);
  return { corner: px(4, 4), centre: px(v.cw / 2, v.ch / 2), nzl: v.markers.NZL.style.display, fra: v.markers.FRA.style.display, k: v.k };
});
check(globeShape.corner[3] === 0, "outside the globe is open space");
check(globeShape.centre[3] === 255, "the globe itself is drawn");
check(globeShape.nzl === "none", "New Zealand's marker is hidden on the far side of the globe");

// speed
const perf = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  const time = (fn, n) => { const t = performance.now(); for (let i = 0; i < n; i++) fn(i); return (performance.now() - t) / n; };
  const spin = time((i) => { v.rotateBy(6, i % 2 ? 2 : -2); v.frame(performance.now()); }, 30);
  const zoom = time((i) => { v.zoomAt(v.cw / 2, v.ch / 2, i < 15 ? 1.2 : 1 / 1.2); v.frame(performance.now()); }, 30);
  v.lastMove = 0;
  const still = time(() => { v.baseKey = null; v.frame(performance.now() + 1000); }, 3);
  return { spin, zoom, still };
});
console.log(`  info frame times: spinning ${perf.spin.toFixed(1)} ms, zooming ${perf.zoom.toFixed(1)} ms, full detail when still ${perf.still.toFixed(1)} ms`);
check(perf.spin < 40 && perf.zoom < 40, "spinning and zooming stay quick");

// projection used for drawing matches d3's
const projErr = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  v.lon = -47; v.lat = -12; v.k = 2.3; v.applyView();
  let err = 0;
  for (const p of v.hi.byId.BRA) {
    const rec = [];
    v.trace({ moveTo: (x, y) => rec.push([x, y]), lineTo: (x, y) => rec.push([x, y]), closePath() {} }, p, v.visibility(p));
    const first = p.geo.coordinates[0][0];
    const d = v.proj(first);
    err = Math.max(err, Math.hypot(rec[0][0] - d[0], rec[0][1] - d[1]));
  }
  return err;
});
check(projErr < 1e-6, "the fast globe drawing lines up exactly with the d3 projection");

// Microstates at full zoom: San Marino is big enough to see and click,
// Vatican City has a ring when zoomed out and a real outline at full zoom.
await look("VAT", 1);
const vatRingOut = await page.evaluate(() => { const r = window.Boredism.mapView.rings.VAT; return { shown: r.style.display !== "none", fill: getComputedStyle(r).fill, stroke: getComputedStyle(r).stroke }; });
check(vatRingOut.shown && vatRingOut.fill === "rgba(0, 0, 0, 0)" && vatRingOut.stroke === "none", "Vatican City has an invisible click target when zoomed out, not a drawn circle " + JSON.stringify(vatRingOut));
const micro = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  v.zoomAt(v.cw / 2, v.ch / 2, 100000);
  v.applyView();
  const size = (id) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ring of v.hi.byId[id][0].geo.coordinates) for (const pt of ring) {
      const p = v.proj(pt);
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
    return Math.max(x1 - x0, y1 - y0);
  };
  return { k: v.k, smr: size("SMR"), vat: size("VAT") };
});
check(micro.k === 400, "zoom stops at 400x");
check(micro.smr > 100, `San Marino is ${micro.smr.toFixed(0)}px across at full zoom`);
check(micro.vat > 14, `Vatican City is ${micro.vat.toFixed(0)}px across at full zoom`);
await frames(3);
await page.screenshot({ path: SHOTS + "05-vatican.png" });
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(500);

await page.click("#toggleLabels + .track");
await sleep(100);
check((await page.evaluate(() => Array.from(document.querySelectorAll("#mapBoard .label")).every((g) => g.style.display === "none"))), "Answer labels switch hides labels");
await page.click("#toggleLabels + .track");
await page.click("#toggleLocations + .track");
await sleep(100);
check((await page.evaluate(() => Array.from(document.querySelectorAll("#mapBoard .marker")).every((g) => g.style.display === "none"))), "Answer locations switch hides markers");
await page.click("#toggleLocations + .track");

console.log("World Map: give up");
const nFound = (await found()).length;
await giveUp();
check(await visible("#endPanel"), "end screen appears");
check(!(await visible("#answer")), "answer box disappears at the end");
check((await text("#endPct")) === `${Math.floor((nFound / 197) * 100)}%`, "end screen shows the percentage");
check((await page.evaluate(() => Object.values(window.Boredism.mapView.state).filter((x) => x === "missed").length)) === 197 - nFound, "every missed country is marked missed");
await look("DZA", 1);
const missedNow = await looksLike("DZA", "missed");
check(missedNow.ok, "missed Algeria turns a flat grey " + JSON.stringify(missedNow));
check((await text("#endBest")).includes("doesn't count as a best"), "run with +1:00 doesn't count as a best");
await page.screenshot({ path: SHOTS + "06-map-end.png" });

console.log("Timer options");
await page.click("#replayBtn");
check((await text("#score")) === "0/197" && (await page.evaluate(() => Object.keys(window.Boredism.mapView.state).length)) === 0, "Play again resets the board");
await page.click("#backToMenu");
await play("map", { min: 0, sec: 3 });
check((await text("#timer")) === "0:03", "custom time limit 0:03");
await sleep(3600);
check(await visible("#endPanel"), "game ends at 0:00");
check(!(await page.$("#endMsg")) && !(await page.$("#hint")), "no message line on the end screen and no hint line under the answer box");
await page.click("#backToMenu");
await play("map", { stopwatch: true });
check(!(await visible("#addMinute")), "+1:00 hidden in stopwatch mode");
await sleep(2200);
check(tsec(await text("#timer")) >= 2, "stopwatch counts up");
check(await page.$eval('#timerType [data-type="stopwatch"]', (e) => e.getAttribute("aria-pressed") === "true"), "the picker says Stopwatch");
await giveUp();
await page.click("#backToMenu");
await page.click('.card[data-mode="map"]');
check(await page.$eval('#timerType [data-type="stopwatch"]', (e) => e.getAttribute("aria-pressed") === "true"), "timer choice is remembered");
await page.click('#timerType [data-type="countdown"]');
await page.click("#backToMenu");

// ---------------------------------------------------------------- turning
console.log("World Map: the globe turns to each answer");
await play("map");
await page.evaluate(() => { const v = window.Boredism.mapView; v.flyTo(v.lon, v.lat, 2, 0); });
await frames(2);
const answer = (n) => page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, n);
const offCentre = (id) => page.evaluate((id) => {
  const v = window.Boredism.mapView;
  const l = window.GEO_GLOBE.meta[id].l;
  return { d: Math.hypot(((v.lon - l[0] + 540) % 360) - 180, v.lat - l[1]), k: v.k };
}, id);
await answer("china");
await sleep(1700);
let oc = await offCentre("CHN");
check(oc.d < 0.01 && oc.k === 2, "after 'china' the globe centres on China at the same zoom " + JSON.stringify(oc));
await answer("japan");
await sleep(1200);
oc = await offCentre("JPN");
check(oc.d < 0.01 && oc.k === 2, "after 'japan' it moves over to Japan " + JSON.stringify(oc));
// record every frame of a long turn to check it is smooth
await page.evaluate(() => {
  const v = window.Boredism.mapView;
  window.__turn = [];
  const rec = () => { window.__turn.push([v.lon, v.lat, v.k]); if (window.__turn.length < 180) requestAnimationFrame(rec); };
  requestAnimationFrame(rec);
});
await answer("united states");
await sleep(2100);
oc = await offCentre("USA");
check(oc.d < 0.01 && oc.k === 2, "after 'united states' it turns half way round the world to the USA " + JSON.stringify(oc));
const turn = await page.evaluate(() => window.__turn);
const steps2 = [];
for (let i = 1; i < turn.length; i++) steps2.push(((turn[i][0] - turn[i - 1][0] + 540) % 360) - 180);
const moving = steps2.filter((d) => Math.abs(d) > 1e-6);
const oneWay = moving.every((d) => Math.sign(d) === Math.sign(moving[0]));
const biggest = Math.max(...moving.map(Math.abs));
const latRange = [Math.min(...turn.map((t) => t[1])), Math.max(...turn.map((t) => t[1]))];
console.log(`    turn to the USA: ${moving.length} moving frames, largest step ${biggest.toFixed(1)} degrees, latitude ${latRange[0].toFixed(0)} to ${latRange[1].toFixed(0)}`);
check(oneWay && moving.length > 20 && biggest < 15, "the turn is smooth: one direction, many small steps");
check(turn.every((t) => t[2] === 2), "the zoom never changes during the turn");
check(latRange[1] < 45, "it spins around rather than swinging over the North Pole");
// answers in quick succession don't stop and start
await answer("mexico");
await sleep(120);
await answer("canada");
await sleep(1800);
oc = await offCentre("CAN");
check(oc.d < 0.01, "a quick second answer carries on to the newer country");
await giveUp();
await page.click("#backToMenu");

// ---------------------------------------------------------------- list mode
console.log("No Map mode");
await play("list");
const cols = await page.$$eval(".list-col", (cs) => cs.map((c) => c.children.length));
check(JSON.stringify(cols) === "[33,33,33,33,33,32]", "six columns of 33/33/33/33/33/32");
const firstLast = await page.evaluate(() => {
  const c = document.querySelectorAll(".list-col");
  return [c[0].firstChild.dataset.id, c[0].lastChild.dataset.id, c[5].firstChild.dataset.id, c[5].lastChild.dataset.id];
});
check(JSON.stringify(firstLast) === '["AFG","CAF","LKA","ZWE"]', "columns run Afghanistan..Central African Republic and Sri Lanka..Zimbabwe");
check(await page.$eval(".slot", (e) => e.textContent === ""), "slots start blank");
await typeSlow("gambia");
check(await page.$eval('.slot[data-id="GMB"]', (e) => e.textContent === "The Gambia" && e.classList.contains("flash")), "found name appears in its slot and flashes");
await typeSlow("dprk");
check(await page.$eval('.slot[data-id="PRK"]', (e) => e.textContent === "North Korea"), "list mode uses the full shortcut list (dprk)");
check(!(await page.$eval('.slot[data-id="GMB"]', (e) => e.classList.contains("flash"))), "only the newest answer flashes");
check(await page.$eval(".continent-filter", (e) => e.hidden), "no continent buttons while playing");
await page.screenshot({ path: SHOTS + "07-list-playing.png" });
await giveUp();
check((await page.$$(".slot.missed")).length === 195, "missed names are revealed in the list");
const filterInfo = () => page.evaluate(() => ({
  shown: !document.querySelector(".continent-filter").hidden,
  buttons: [...document.querySelectorAll(".continent-filter button")].map((b) => b.textContent),
  pressed: [...document.querySelectorAll('.continent-filter button[aria-pressed="true"]')].map((b) => b.dataset.cont),
  hi: [...document.querySelectorAll(".slot.cont-hi")].map((e) => e.dataset.id),
  conts: [...new Set([...document.querySelectorAll(".slot.cont-hi")].map((e) => window.GEO_COUNTRIES.find((c) => c.id === e.dataset.id).cont))],
  hiFound: [...document.querySelectorAll(".slot.cont-hi.found")].map((e) => e.dataset.id),
  hiMissed: document.querySelectorAll(".slot.cont-hi.missed").length,
}));
let fi = await filterInfo();
check(fi.shown && fi.buttons.join("|") === "Africa1/53|Asia1/48|Europe0/47|North America0/23|Oceania0/14|South America0/12", "after the game, six continent buttons show how many of each you named: " + JSON.stringify(fi.buttons));
await page.click('.continent-filter button[data-cont="Africa"]');
fi = await filterInfo();
check(fi.hi.length === 53 && fi.conts.join() === "Africa" && fi.pressed.join() === "Africa", "Africa greys out exactly its 53 countries: " + JSON.stringify({ n: fi.hi.length, conts: fi.conts }));
const boxes = await page.evaluate(() => ({
  gmb: getComputedStyle(document.querySelector('.slot[data-id="GMB"]')).boxShadow,
  prk: getComputedStyle(document.querySelector('.slot[data-id="PRK"]')).boxShadow,
  prkLine: getComputedStyle(document.querySelector('.slot[data-id="PRK"]')).borderBottomColor,
}));
check(fi.hiFound.join() === "GMB" && fi.hiMissed === 52, "found and missed answers stay distinct inside the grey");
check(boxes.gmb.includes("inset") && boxes.prk === "none" && boxes.prkLine === "rgb(59, 59, 56)", "an answer you got is boxed in ink when its continent is picked, and only underlined otherwise " + JSON.stringify(boxes));
await page.click('.continent-filter button[data-cont="Europe"]');
fi = await filterInfo();
check(fi.hi.length === 47 && fi.conts.join() === "Europe" && fi.pressed.join() === "Europe", "picking Europe moves the grey to its 47 countries");
await page.screenshot({ path: SHOTS + "08-list-end.png" });
await page.click('.continent-filter button[data-cont="Europe"]');
fi = await filterInfo();
check(fi.hi.length === 0 && fi.pressed.length === 0, "clicking Europe again clears it");
await page.click('.continent-filter button[data-cont="Asia"]');
await page.click("#replayBtn");
fi = await filterInfo();
check(!fi.shown && fi.hi.length === 0, "playing again hides the buttons and clears the grey");
await page.click("#backToMenu");

}

// ---------------------------------------------------------------- click mode
if (part === 2) {
await fresh();
await page.evaluate(() => window.Boredism.go("globeism"));
await sleep(1500);
console.log("Click & Name mode");
await page.click('.card[data-mode="click"]');
await page.waitForSelector("#playBtn", { visible: true });
check((await val("#limitMin")) === "30" && (await text("#timer")) === "30:00", "Location defaults to 30:00");
await page.click("#playBtn");
await page.waitForSelector("#answer", { visible: true });
const sel = () => page.evaluate(() => window.Boredism.mapView.selected);
const first = await sel();
check(!!first, "a random country is selected at the start");
check(await page.evaluate(() => window.Boredism.mapView.hideBorders === true), "Location draws no borders between countries you haven't found");
await sleep(1000);
check(await page.evaluate(() => { const v = window.Boredism.mapView; v.applyView(); return !!v.countryPath(v.selected); }), "the globe turns to show the selected country");
check(await page.$eval("#mapBoard .pulse", (e) => e.style.display !== "none"), "a pulsing ring marks the selected country");
check(await page.evaluate(() => document.activeElement.id === "answer"), "answer box focused at start");
const nameOf = (id) => page.evaluate((id) => window.GEO_COUNTRIES.find((c) => c.id === id).name, id);
const wrongName = first === "FRA" ? "germany" : "france";
await typeSlow(wrongName);
check(!(await found()).length && (await val("#answer")) === wrongName, "another country's name doesn't count");
await clearBox();
await page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, await nameOf(first));
await sleep(50);
check((await found()).includes(first), "the highlighted country's name counts");
const second = await sel();
check(!!second && second !== first && !(await found()).includes(second), "a new random country is highlighted after a correct answer");
const near = (anchor, exclude) => page.evaluate((a, x) => window.Boredism.unfoundNear(a, x), anchor, exclude);
check((await near(first)).includes(second), "the next country borders the last one (or is one of the nearest if no neighbour is left)");
const fraNext = await near("FRA");
check(fraNext.length > 0 && !fraNext.includes("BRA") && !fraNext.includes("SUR"), "France only leads to European neighbours, never Brazil or Suriname " + JSON.stringify(fraNext));
check(await page.evaluate(() => { const C = (id) => window.GEO_COUNTRIES.find((c) => c.id === id).cont; return window.Boredism.unfoundNear("FRA").every((id) => C(id) === "Europe") && window.Boredism.unfoundNear("RUS").every((id) => C(id) === "Europe"); }), "next picks stay on the same continent (France, Russia)");
await page.keyboard.press("Escape");
const third = await sel();
check(!!third && third !== second, "Esc skips to a different random country");
check((await near(second, second)).includes(third), "Esc also skips to a nearby country");
// A run of answers should move around the globe in small steps.
const steps = await page.evaluate(async () => {
  const G = window.Boredism;
  const M = window.GEO_GLOBE.meta;
  const N = (id) => window.GEO_COUNTRIES.find((c) => c.id === id).name;
  const box = document.getElementById("answer");
  const out = [];
  for (let i = 0; i < 25; i++) {
    const from = G.mapView.selected;
    const pool = G.unfoundNear(from);
    const cont = (id) => window.GEO_COUNTRIES.find((c) => c.id === id).cont;
    const leftNb = M[from].n.filter((n) => !G.game.found.has(n) && cont(n) === cont(from));
    box.value = N(from);
    box.dispatchEvent(new Event("input"));
    const to = G.mapView.selected;
    const r = Math.PI / 180, a = M[from].l, b = M[to].l;
    const km = 6371 * Math.acos(Math.min(1, Math.sin(a[1] * r) * Math.sin(b[1] * r) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r)));
    out.push({ from, to, same: pool.length === 0 || cont(to) === cont(from), ok: pool.length === 0 || pool.includes(to), border: M[from].n.includes(to), mustBorder: leftNb.length > 0, km: Math.round(km) });
  }
  return out;
});
console.log("    " + steps.map((s) => s.from + ">" + s.to + (s.border ? "" : "*") + " " + s.km + "km").join(", "));
check(steps.every((s) => s.ok), "25 answers in a row: every next country came from the nearby pool");
check(steps.every((s) => s.same), "25 answers in a row: every next country is on the same continent");
check(steps.every((s) => s.border || !s.mustBorder), "whenever the last country still has an unfound neighbour, the next one borders it");
const pick = (await found()).includes("BRA") || third === "BRA" ? "AUS" : "BRA";
await look(pick, 1);
await clickCountry(pick);
check((await sel()) === pick, "clicking a country selects it");
await frames(2);
const pickColor = await looksLike(pick, "selected");
check(pickColor.ok, "the selected country is highlighted " + JSON.stringify(pickColor));
await typeSlow(pick === "BRA" ? "brazil" : "australia");
check((await found()).includes(pick), "the clicked country's name counts");
const after = await sel();
check(!!after && !(await found()).includes(after), "after a clicked country, another one is highlighted");
await sleep(1000);
await look(pick);
await clickCountry(pick);
check(await visible(".map-toast"), "clicking a found country shows its name");
check((await sel()) === after, "clicking a found country keeps the current selection");
// enclaves and microstates pick the small country, not the one around it
const picks = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  const at = (id, k) => {
    const l = window.GEO_GLOBE.meta[id].l;
    v.flyTo(l[0], l[1], k, 0);
    v.applyView();
    const p = v.proj(l);
    return v.pickAt(p[0], p[1]);
  };
  const out = { vat: at("VAT", 400), lso: at("LSO", 3), smr: at("SMR", 60), ita: at("ITA", 3) };
  v.flyTo(-30, 0, 1, 0);
  v.applyView();
  out.ocean = v.pickAt(v.cw / 2, v.ch / 2);
  out.space = v.pickAt(3, 3);
  return out;
});
check(picks.vat === "VAT" && picks.smr === "SMR" && picks.lso === "LSO" && picks.ita === "ITA", "clicks inside Vatican City, San Marino and Lesotho pick them, not the country around them " + JSON.stringify(picks));
check(picks.ocean === null && picks.space === null, "clicking ocean or space picks nothing");
// tiny country via its marker
await look("TUV", 6);
if (!(await found()).includes("TUV")) {
  await clickCountry("TUV", true);
  check((await sel()) === "TUV", "tiny Tuvalu can be selected by its marker");
  await page.screenshot({ path: SHOTS + "09-click-selected.png" });
  await typeSlow("tuvalu");
  check((await found()).includes("TUV"), "Tuvalu counts");
}
// auto-selection turns the globe to a country that is out of sight
const panned = await page.evaluate(async () => {
  const v = window.Boredism.mapView;
  v.select("NZL");
  v.flyTo(10, 50, 3, 0);
  window.Boredism.selectRandom();
  await new Promise((r) => setTimeout(r, 2000));
  v.applyView();
  const l = window.GEO_GLOBE.meta[v.selected].l;
  if (Math.hypot(((v.lon - l[0] + 540) % 360) - 180, v.lat - l[1]) > 0.01 || v.k !== 3) return false;
  const p = v.proj(l);
  const c = Math.cos(l[1] * Math.PI / 180);
  const u = [c * Math.cos(l[0] * Math.PI / 180), c * Math.sin(l[0] * Math.PI / 180), Math.sin(l[1] * Math.PI / 180)];
  const front = u[0] * v.centre[0] + u[1] * v.centre[1] + u[2] * v.centre[2] > 0.3;
  return front && p[0] > 0 && p[0] < v.cw && p[1] > 0 && p[1] < v.ch;
});
check(panned, "the globe turns to centre a highlighted country that was out of sight, keeping the zoom, as in Classic");
// first country differs between games
const firsts = new Set();
for (let i = 0; i < 4; i++) {
  await giveUp();
  await page.click("#replayBtn");
  await page.click("#playBtn");
  firsts.add(await sel());
}
check(firsts.size > 1, "the first country is random each game");
await giveUp();
await page.click("#backToMenu");

// ---------------------------------------------------------------- full game
console.log("Full game and personal best");
await play("map");
const names = await page.evaluate(() => window.GEO_COUNTRIES.map((c) => c.name));
for (const n of names) {
  await page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, n);
  if (await page.evaluate(() => !!window.Boredism.game.pending)) await sleep(680);
}
await sleep(500);
check(await visible("#endPanel"), "naming all 197 ends the game");
check((await text("#endPct")) === "100%", "100% at the end");
check((await text("#quizBestLabel")) === "New best", "personal best saved");
await page.screenshot({ path: SHOTS + "10-perfect.png" });
await page.click("#backToMenu");
const record = await page.evaluate(() => [document.querySelector('[data-best="map"] .record-score').textContent, document.querySelector('[data-best="map"] .record-date').textContent]);
const today = await page.evaluate(() => new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }));
check(record[0].startsWith("197/197 in ") && record[1] === "Personal best, " + today, "menu shows the personal best with the date it was set: " + JSON.stringify(record));

// ---------------------------------------------------------------- typing
// This happened twice: the answer box took no typing at all. One cause was
// a pause (or the app being hidden, which pauses) followed by a trip to the
// menu, which left the box disabled for every later game.
console.log("Typing always reaches the answer box");
await fresh();
const boxState = () => page.evaluate(() => ({ v: answer.value, dis: answer.disabled, ro: answer.readOnly, focus: document.activeElement === answer }));
for (const [mode, how] of [["map", "#backToMenu"], ["list", "#brandHome"], ["click", "#backToMenu"]]) {
  await play(mode);
  await page.click("#pauseBtn");
  await page.click(how);
  check(!(await page.$eval("#answer", (e) => e.disabled)), `the box isn't left locked on the menu after a pause (${mode})`);
  await play(mode);
  await page.keyboard.type("zzq");
  const b = await boxState();
  check(b.v === "zzq" && !b.dis && !b.ro && b.focus, `pause, then the menu, then a new game: typing works (${mode}) ` + JSON.stringify(b));
  await giveUp();
  await page.click("#backToMenu");
}
// the app being hidden pauses the game by itself
await play("map");
await page.evaluate(() => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  document.dispatchEvent(new Event("visibilitychange"));
  delete document.hidden;
});
check(await page.evaluate(() => window.Boredism.game.status === "paused"), "hiding the app pauses the game");
await page.click("#brandHome");
await play("map");
await page.keyboard.type("zzq");
check((await boxState()).v === "zzq", "after an automatic pause and a trip to the menu, typing still works");
await clearBox();
// focus wanders off the box: clicks and keyboard focus elsewhere
const typedAfter = async (what, act) => {
  await clearBox();
  await act();
  await page.keyboard.type("zzq");
  const b = await boxState();
  check(b.v === "zzq" && b.focus, `typing after ${what} lands in the box ` + JSON.stringify(b));
};
await typedAfter("clicking Dark", () => page.click('#lookSwitch button[data-look="slate"]'));
await typedAfter("clicking Light", () => page.click('#lookSwitch button[data-look="paper"]'));
await typedAfter("clicking a zoom button", () => page.click(".zoom-controls button"));
await typedAfter("clicking the Labels switch", async () => { await page.click("#toggleLabels"); await page.click("#toggleLabels"); });
await typedAfter("clicking the score", async () => { await page.click("#scoreToggle"); await page.click("#scoreToggle"); });
await typedAfter("clicking a blank bit of the page", () => page.click("#gameTitle"));
await typedAfter("the focus moving to a button", () => page.$eval("#giveUp", (e) => e.focus()));
await typedAfter("the focus being nowhere", () => page.evaluate(() => document.activeElement.blur()));
await page.$eval("#giveUp", (e) => e.focus());
await page.keyboard.press("Backspace");
check((await boxState()).v === "zz" && (await boxState()).focus, "Backspace from elsewhere edits the box");
await page.keyboard.down("Meta"); await page.keyboard.press("a"); await page.keyboard.up("Meta");
await page.$eval("#giveUp", (e) => e.focus());
await page.keyboard.down("Control"); await page.keyboard.press("c"); await page.keyboard.up("Control");
check(await page.evaluate(() => document.activeElement.id === "giveUp"), "shortcuts like Ctrl+C don't pull the focus");
await page.focus("#answer");

// the blinking caret
console.log("The blinking caret");
await clearBox();
await page.keyboard.type("Bosnia and Herz");
const caretAt = () => page.evaluate(() => {
  const c = document.querySelector(".caret"), cs = getComputedStyle(c), ics = getComputedStyle(answer);
  const m = document.createElement("span");
  ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing"].forEach((k) => { m.style[k] = ics[k]; });
  m.style.position = "absolute"; m.style.whiteSpace = "pre";
  m.textContent = answer.value.slice(0, answer.selectionStart);
  document.body.appendChild(m);
  const end = answer.getBoundingClientRect().left + parseFloat(ics.paddingLeft) + m.getBoundingClientRect().width;
  m.remove();
  const r = c.getBoundingClientRect(), a = answer.getBoundingClientRect();
  return { shown: cs.display !== "none" && r.width >= 2 && r.height > 20, blink: cs.animationName, x: r.left, end, inBox: r.top >= a.top && r.bottom <= a.bottom,
    ink: cs.backgroundColor === getComputedStyle(answer).color, native: ics.caretColor };
});
let ca = await caretAt();
check(ca.shown && ca.inBox && ca.ink, "a solid ink caret shows in the box while you can type " + JSON.stringify(ca));
check(Math.abs(ca.x - ca.end) <= 3, "the caret sits right after the last letter " + JSON.stringify([ca.x, ca.end]));
await sleep(700);
check((await caretAt()).blink === "caret-blink", "the caret blinks once you stop typing");
check(ca.native === "rgba(0, 0, 0, 0)", "the browser's thin caret is replaced, not doubled");
for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
ca = await caretAt();
check(Math.abs(ca.x - ca.end) <= 3 && ca.x < (await page.$eval("#answer", (e) => e.getBoundingClientRect().left + 200)), "the caret follows the arrow keys " + JSON.stringify([ca.x, ca.end]));
await clearBox();
await page.keyboard.type("germany");
ca = await caretAt();
check((await val("#answer")) === "" && ca.shown && Math.abs(ca.x - ca.end) <= 3, "after a right answer the caret goes back to the start of the empty box " + JSON.stringify([ca.x, ca.end]));
await page.click('#lookSwitch button[data-look="slate"]');
ca = await caretAt();
check(ca.shown && ca.ink, "the caret is ink on the dark look too " + JSON.stringify(ca));
await page.click('#lookSwitch button[data-look="paper"]');
await page.click("#pauseBtn");
check(!(await caretAt()).shown, "no caret while paused");
await page.click("#pauseBtn");
check((await caretAt()).shown, "the caret comes back on resume");
await page.evaluate(() => answer.blur());
check(!(await caretAt()).shown, "no caret when the box isn't taking typing");
await giveUp();
check(!(await caretAt()).shown, "no caret after the game ends");
await page.click("#backToMenu");
await page.evaluate(() => localStorage.clear());

}

// ---------------------------------------------------------------- America.
if (part === 3) {
await fresh();
console.log("America: the 50 states");
await fresh();
// ---- helpers for the states' globe
const US_META = (id) => page.evaluate((id) => window.GEO_US.meta[id].l, id);
// Mean brightness of a 5x5 patch of the globe drawing at [lon, lat].
const lumAt = (ll, view = "mapView") => page.evaluate((ll, view) => {
  const v = window.Boredism[view];
  v.applyView();
  const p = v.proj(ll);
  if (!p) return null;
  const d = v.ctx.getImageData(Math.round(p[0] * v.dpr) - 2, Math.round(p[1] * v.dpr) - 2, 5, 5).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
  return Math.round(sum / (d.length / 4));
}, ll, view);
const CANADA = [-100, 58], MEXICO = [-102, 24], LAKE_MICHIGAN = [-87, 43.5], LAKE_SUPERIOR_CA = [-86.5, 48.1];
const amMenu = () => page.evaluate(() => ({
  place: window.Boredism.place, title: document.title, h1: document.getElementById("menuTitle").textContent,
  sub: document.getElementById("menuSub").textContent, back: document.getElementById("menuBack").textContent,
  bests: [...document.querySelectorAll("[data-best]")].map((e) => e.textContent),
}));

await page.evaluate(() => window.Boredism.go("geographism"));
await sleep(1100);
await page.click('#hubList .card[data-to="americanism"]');
await sleep(300);
const curling = await page.evaluate(() => !document.getElementById("morphLayer").hidden);
check(curling, "picking America curls the map into the globe");
await sleep(1300);
let mt = await amMenu();
check(mt.place === "americanism" && mt.h1 === "America" && mt.sub === "Name All 50 States." && mt.back === "\u2190 Geographism." && mt.title === "America | Boredism",
  "America's menu: heading, subtitle, back link and title " + JSON.stringify(mt));
check(mt.bests.every((t) => t === ""), "its records start empty");
const mg = await page.evaluate(() => ({ lon: window.Boredism.menuGlobe.lon, lat: window.Boredism.menuGlobe.lat, spin: window.Boredism.menuGlobe.autoSpin }));
check(Math.abs(mg.lon + 98) < 1 && Math.abs(mg.lat - 38) < 1 && mg.spin === 0, "its globe faces the U.S. and holds still " + JSON.stringify(mg));
const menuLum = { canada: await lumAt(CANADA, "menuGlobe"), kansas: await lumAt(await US_META("KS"), "menuGlobe") };
check(menuLum.canada > 180 && menuLum.canada < 205 && menuLum.kansas > 220, "the rest of the world is flat grey on the menu globe, the states are not " + JSON.stringify(menuLum));
await page.screenshot({ path: SHOTS + "20-americanism-menu.png" });

// Classic
await stillMenu("#menu");
await page.click('.card[data-mode="map"]');
await sleep(300);
const gl = await page.evaluate(() => ({ layer: !document.getElementById("morphLayer").hidden, board: getComputedStyle(document.querySelector('#mapBoard [data-quiz="americanism"]')).visibility }));
check(gl.layer, "the menu globe glides into the game's globe " + JSON.stringify(gl));
await sleep(900);
const g0 = await page.evaluate(() => ({
  desc: document.getElementById("gameRules").textContent, score: document.getElementById("score").textContent,
  timer: document.getElementById("timer").textContent, back: document.getElementById("backToMenu").textContent, title: document.title,
  k: window.Boredism.mapView.k, lon: window.Boredism.mapView.lon, layer: !document.getElementById("morphLayer").hidden,
  globes: [...document.querySelectorAll("#mapBoard > [data-quiz]")].map((b) => b.getAttribute("data-quiz") + (b.hidden ? ":hidden" : "")),
}));
check(g0.desc.startsWith("Type the name of any state. Each one fills in on the globe.") && g0.score === "0/50" && g0.timer === "10:00" && g0.back === "\u2190 America",
  "Classic for the states: wording, 0/50, a 10:00 default " + JSON.stringify(g0));
check(!g0.layer && g0.k > 1.5 && Math.abs(g0.lon + 120.9) < 1, "the game's globe settles zoomed in on the U.S. " + JSON.stringify(g0));
check(g0.globes.join() === "americanism", "the states get a globe of their own " + JSON.stringify(g0.globes));
const inView = await page.evaluate(() => {
  const v = window.Boredism.mapView;
  v.applyView();
  return ["AK", "HI", "ME", "FL", "WA", "CA"].filter((id) => {
    const p = v.proj(window.GEO_US.meta[id].l);
    return p && p[0] > 0 && p[0] < v.cw && p[1] > 0 && p[1] < v.ch;
  });
});
check(inView.length === 6, "all 50 are in view, Alaska and Hawaii too: " + inView.join());
const clip = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = c.height = 200;
  const ctx = c.getContext("2d");
  window.Boredism.worldMap.render(ctx, { cx: 100, cy: 100, r: 90, t: 1, lon: -98, lat: 38, us: 1, clip: { x: 0, y: 0, w: 60, h: 60 } }, 1);
  return { inside: ctx.getImageData(40, 40, 1, 1).data[3], outside: ctx.getImageData(120, 120, 1, 1).data[3] };
});
check(clip.inside > 0 && clip.outside === 0, "the glide only draws inside the game's board " + JSON.stringify(clip));
let lum = { canada: await lumAt(CANADA), mexico: await lumAt(MEXICO), michigan: await lumAt(LAKE_MICHIGAN), superiorCA: await lumAt(LAKE_SUPERIOR_CA), kansas: await lumAt(await US_META("KS")) };
check(lum.canada > 180 && lum.canada < 205 && Math.abs(lum.mexico - lum.canada) < 4, "Canada and Mexico are flat grey " + JSON.stringify(lum));
check(lum.michigan > 170 && lum.superiorCA > 170, "the Great Lakes stay water, on the Canadian side too " + JSON.stringify(lum));
check(lum.kansas > 190, "unnamed states are blank " + JSON.stringify(lum));
await page.click("#playBtn");
await typeSlow("ks");
check((await found()).length === 0, "postal codes aren't answers ('ks')");
await clearBox();
await typeSlow("kansas");
check((await found()).join() === "KS", "typing 'kansas' names Kansas");
await typeSlow("washington");
await clearBox();
await typeSlow("hawai'i");
check((await found()).sort().join() === "HI,KS,WA", "'washington' and 'hawai'i' count " + (await found()).join());
await sleep(2400);
const ks = await US_META("KS");
await page.evaluate((l) => { const v = window.Boredism.mapView; v.flyTo(l[0], l[1], v.k, 0); v.lastMove = 0; }, ks);
await frames(3);
check((await lumAt(ks)) < 70, "Kansas fills in like a country on Globe's globe");
const lab = await page.evaluate(() => Array.from(document.querySelectorAll("#mapBoard .label text")).map((t) => t.textContent));
check(lab.includes("Kansas"), "the named state gets its label " + JSON.stringify(lab));
await page.screenshot({ path: SHOTS + "21-americanism-map.png" });
await page.evaluate(() => window.Boredism.setLook("slate"));
await frames(3);
lum = { canada: await lumAt(CANADA), kansas: await lumAt(ks), nebraska: await lumAt(await US_META("NE")) };
check(lum.canada < lum.nebraska - 8 && lum.kansas > 180, "dark look: the rest of the world is a darker grey than the states " + JSON.stringify(lum));
await page.screenshot({ path: SHOTS + "22-americanism-dark.png" });
await page.evaluate(() => window.Boredism.setLook("paper"));
await page.click("#mapBoard .zoom-controls [data-z=\"out\"]");
await sleep(400);
await page.click("#mapBoard .zoom-controls [data-z=\"reset\"]");
await sleep(900);
const home = await page.evaluate(() => ({ k: window.Boredism.mapView.k, lon: window.Boredism.mapView.lon, label: document.querySelector('#mapBoard [data-z="reset"]').getAttribute("aria-label") }));
check(Math.abs(home.lon + 120.9) < 1 && home.k > 1.5 && home.label === "Show all 50 states", "the reset button comes back to all 50 states " + JSON.stringify(home));
await giveUp();
check((await text("#endDetail")).startsWith("3 of 50 states in "), "the end screen counts states: " + (await text("#endDetail")));
await page.click("#backToMenu");

// Blind
await play("list", { quiz: "americanism" });
const bl = await page.evaluate(() => ({ cols: window.Boredism.listView.columnSizes(), desc: document.getElementById("gameRules").textContent }));
check(bl.cols.join() === "10,10,10,10,10" && bl.desc.startsWith("Name every state from memory."), "Blind: five columns of ten " + JSON.stringify(bl));
await typeSlow("maine");
await typeSlow("texas");
check(await page.evaluate(() => document.querySelector('#listBoard [data-id="ME"]').textContent === "Maine"), "a named state drops into its slot");
await giveUp();
const regions = await page.evaluate(() => [...document.querySelectorAll('#listBoard [data-quiz="americanism"] .continent-filter button')].map((b) => b.textContent));
check(regions.join() === "Northeast1/11,Midwest0/14,South1/11,West0/14", "the review buttons are the four regions, with counts " + JSON.stringify(regions));
await page.click('#listBoard [data-quiz="americanism"] .continent-filter button[data-cont="South"]');
const south = await page.evaluate(() => document.querySelectorAll('#listBoard [data-quiz="americanism"] .slot.cont-hi').length);
check(south === 11, "South greys out its 11 states");
await page.click("#backToMenu");

// Location
await play("click", { quiz: "americanism" });
await sleep(300);
let sel0 = await page.evaluate(() => window.Boredism.mapView.selected);
check(!!sel0, "Location highlights a random state " + sel0);
check(await page.evaluate(() => window.Boredism.mapView.hideBorders === true), "America's Location hides the state lines too");
const nb = await page.evaluate((id) => { const R = (s) => window.GEO_STATES.find((x) => x.id === s).cont; return window.GEO_US.meta[id].n.filter((s) => R(s) === R(id)); }, sel0);
const name0 = await page.evaluate((id) => window.GEO_STATES.find((s) => s.id === id).name, sel0);
await typeSlow(name0.toLowerCase());
const sel1 = await page.evaluate(() => window.Boredism.mapView.selected);
check((await found()).join() === sel0 && sel1 && sel1 !== sel0 && (nb.length === 0 || nb.includes(sel1)), `naming it lights up a bordering state in the same region (${sel0} > ${sel1})`);
const hiNext = await page.evaluate(() => window.Boredism.unfoundNear("HI"));
check(hiNext.length === 3 && !hiNext.includes("HI") && (await page.evaluate((ids) => ids.every((s) => window.GEO_STATES.find((x) => x.id === s).cont === "West"), hiNext)), "Hawaii has no neighbours, so the next one is one of the 3 nearest " + JSON.stringify(hiNext));
await giveUp();
await page.click("#backToMenu");

// a full game
await play("map", { quiz: "americanism" });
const states = await page.evaluate(() => window.GEO_STATES.map((s) => s.name));
for (const n of states) {
  await page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, n);
  if (await page.evaluate(() => !!window.Boredism.game.pending)) await sleep(680);
}
await sleep(400);
check((await text("#endPct")) === "100%" && (await text("#quizBestLabel")) === "New best",
  "naming all 50 ends the game with a perfect score and a personal best");
await page.screenshot({ path: SHOTS + "23-americanism-perfect.png" });
await page.click("#backToMenu");
mt = await amMenu();
check(mt.bests[0].startsWith("50/50 in "), "the record shows on America's menu " + JSON.stringify(mt.bests));
const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("best")));
check(keys.length === 3 && keys.every((k) => k.startsWith("boredism:best:americanism:")), "it's saved apart from Globe's records " + JSON.stringify(keys));

// back out to Geographism., then Globe is still Globe.
await stillMenu("#menu");
await page.click("#menuBack");
await sleep(250);
check(await page.evaluate(() => !document.getElementById("morphLayer").hidden), "going back, the globe flattens out into the map again");
await sleep(1300);
hs = await hubState();
check(hs.place === "geographism", "and lands on Geographism.");
await page.click('#hubList .card[data-to="globeism"]');
await sleep(1600);
mt = await amMenu();
check(mt.h1 === "Globe" && mt.sub === "Name Every Country On Earth." && mt.bests.every((t) => t === ""), "Globe's menu is its own again " + JSON.stringify(mt));
check(await page.evaluate(() => window.Boredism.menuGlobe.autoSpin >= 7), "and its globe turns");
await play("map");
check((await text("#score")) === "0/197" && (await text("#gameRules")).includes("country"), "Globe's game still has the 197 countries");
await giveUp();
await page.click("#backToMenu");
await page.evaluate(() => localStorage.clear());

// ---------------------------------------------------------------- Flags
console.log("Flags: name the flags");
await fresh();
const flagState = () => page.evaluate(() => {
  const B = window.Boredism, img = document.getElementById("flagImg");
  return {
    order: B.game.order.slice(), cursor: B.game.cursor, cur: B.game.order[B.game.cursor],
    count: document.getElementById("flagCount").textContent, name: document.getElementById("flagName").textContent,
    src: img.getAttribute("src") || "", alt: img.alt, shown: !img.hidden, opacity: getComputedStyle(document.getElementById("flagBox")).opacity,
    strip: !document.getElementById("flagStrip").hidden, named: document.querySelectorAll(".flag-cell.named").length,
    missed: document.querySelectorAll(".flag-cell.missed").length,
  };
});
const flagNameOf = (id) => page.evaluate((id) => window.Boredism.QUIZZES[window.Boredism.quiz.id].items.find((c) => c.id === id).name, id);
await page.evaluate(() => window.Boredism.go("globeism"));
await sleep(1600);
check(await page.evaluate(() => document.querySelector('#menu .card[data-mode="flag"] h2').textContent === "Flags"), "Globe's menu has a Flags row");
await stillMenu("#menu");
await page.click('.card[data-mode="flag"]');
await sleep(1100);
let fs0 = await flagState();
const fhead = await page.evaluate(() => ({ title: document.getElementById("gameTitle").textContent, desc: document.getElementById("gameRules").textContent, timer: document.getElementById("timer").textContent,
  panel: !document.getElementById("flagPanel").hidden, globe: !document.getElementById("mapBoard").hidden }));
check(fhead.title === "Flags" && fhead.desc.startsWith("Name each country's flag.") && fhead.timer === "15:00" && fhead.panel && fhead.globe, "Flags: the flag beside the globe, 15:00 by default " + JSON.stringify(fhead));
check(!fs0.src && !fs0.name && fs0.strip, "a blank card until you press Play " + JSON.stringify({ src: fs0.src, strip: fs0.strip }));
await page.click("#playBtn");
fs0 = await flagState();
check(fs0.order.length === 197 && new Set(fs0.order).size === 197 && fs0.cursor === 0 && fs0.count === "Flag 1 of 197", "Play deals all 197 flags in a random order " + fs0.count);
check(fs0.shown && fs0.src.startsWith("data:image/svg+xml") && fs0.alt === "Flag 1" && fs0.name === "", "the firstFlag flag shows, without giving its name away");
check(parseFloat(fs0.opacity) < 1, "the flag is slightly transparent, so the page shows through " + fs0.opacity);
const otherFlag = fs0.order[5];
await typeSlow((await flagNameOf(otherFlag)).toLowerCase());
check((await found()).length === 0, "another country's name doesn't count");
await clearBox();
const firstFlag = fs0.cur;
await typeSlow((await flagNameOf(firstFlag)).toLowerCase());
let fs1 = await flagState();
check((await found()).join() === firstFlag && fs1.cursor === 1 && fs1.named === 1, "naming the flag counts and moves on to the next " + JSON.stringify({ found: await found(), cursor: fs1.cursor }));
const flagTurning = await page.evaluate(() => !!window.Boredism.mapView.anim);
check(flagTurning, "the globe turns to it, as in Classic");
check(await page.evaluate((id) => window.Boredism.mapView.state[id] === "found", firstFlag), "and it fills in on the globe");
await page.click("#flagNext");
fs1 = await flagState();
check(fs1.cursor === 2, "Next skips to the next flag");
await page.keyboard.press("Escape");
check((await flagState()).cursor === 3, "so does Esc");
await page.click("#flagPrev");
check((await flagState()).cursor === 2, "Previous goes back");
await page.click("#flagPrev");
check((await flagState()).cursor === 1, "and again");
await page.click('.flag-cell[data-i="0"]');
fs1 = await flagState();
check(fs1.cursor === 0 && fs1.name === (await flagNameOf(firstFlag)) && fs1.alt === "Flag of " + fs1.name, "the numbered squares jump to any flag; a named one shows its name");
check(fs1.order.join() === fs0.order.join(), "the order never changes during the game");
await page.click('.flag-cell[data-i="7"]');
check((await flagState()).cursor === 7, "jump ahead to #8");
await giveUp();
fs1 = await flagState();
check(fs1.missed === 196 && fs1.name.endsWith("(missed)"), "giving up shows the missed flags' names " + fs1.name);
check((await text("#endDetail")).startsWith("1 of 197 flags in "), "the end screen counts flags");
await page.click("#flagNext");
check((await flagState()).cursor === 8, "and you can still flip through them to review");
// after the game, clicking a country on the globe brings up its flag
const reviewId = "BRA", reviewAt = fs1.order.indexOf("BRA");
await page.evaluate((id) => window.Boredism.mapView.focus(id), reviewId);
await sleep(2200);
await clickCountry(reviewId, true);
await sleep(100);
const rv = await flagState();
check(rv.cursor === reviewAt && rv.name.startsWith(await flagNameOf(reviewId)) && (await page.evaluate(() => window.Boredism.mapView.selected)) === reviewId, "after the game, clicking Brazil on the globe shows its flag, #" + (reviewAt + 1) + " " + JSON.stringify({ cursor: rv.cursor, name: rv.name, sel: await page.evaluate(() => [window.Boredism.mapView.selected, window.Boredism.mapView.selectable, document.elementFromPoint(0, 0) && 0]) }));
await page.evaluate(() => window.Boredism.setLook("slate"));
check(parseFloat((await flagState()).opacity) < 1, "dark look: the flag is still transparent");
await page.screenshot({ path: SHOTS + "30-flagism.png" });
await page.evaluate(() => window.Boredism.setLook("paper"));
await page.click("#backToMenu");

// the 50 state flags, a full game
await play("flag", { quiz: "americanism" });
let fa = await flagState();
check(fa.order.length === 50 && (await text("#score")) === "0/50" && (await text("#gameRules")).startsWith("Name each state's flag."), "America's Flags deals the 50 state flags");
check(await page.evaluate(() => window.Boredism.mapView.home && window.Boredism.mapView.k > 1.2), "with the globe on the U.S.");
// Montana's flag: the word MONTANA is covered by a navy box over the flag
const mtFlag = await page.evaluate(() => {
  const B = window.Boredism, i = B.game.order.indexOf("MT");
  document.querySelectorAll("#flagStrip .flag-cell")[i].click();
  const box = document.getElementById("flagBox").getBoundingClientRect(), img = document.getElementById("flagImg").getBoundingClientRect();
  const mask = document.getElementById("flagMask"), r = mask.querySelector("rect");
  return { n: mask.children.length, fill: r && r.getAttribute("fill"), w: Math.round(box.width), h: Math.round(box.height), iw: Math.round(img.width), ih: Math.round(img.height), mw: Math.round(mask.getBoundingClientRect().width) };
});
{ const mt = mtFlag; check(mt.n === 1 && /^#0/.test(mt.fill) && mt.w === mt.iw && mt.h === mt.ih && mt.mw === mt.w && Math.abs(mt.w / mt.h - 1.5) < 0.03, "Montana's name is masked, the mask lies exactly on the flag " + JSON.stringify(mt)); }
await page.screenshot({ path: SHOTS + "31-flag-mask.png" });
const ut = await page.evaluate(() => { const B = window.Boredism; document.querySelectorAll("#flagStrip .flag-cell")[B.game.order.indexOf("UT")].click(); return document.getElementById("flagMask").children.length; });
check(ut === 0, "Utah shows its current flag, with nothing to cover");
await page.evaluate(() => document.querySelectorAll("#flagStrip .flag-cell")[0].click());
for (let k = 0; k < 50; k++) {
  const cur = await page.evaluate(() => window.Boredism.game.order[window.Boredism.game.cursor]);
  const nm = await flagNameOf(cur);
  await page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, nm);
}
await sleep(300);
check((await text("#endPct")) === "100%" && (await text("#quizBestLabel")) === "New best", "all 50 state flags: a perfect game");
{
  const order = await page.evaluate(() => window.Boredism.game.order.slice());
  await page.evaluate(() => window.Boredism.mapView.focus("TX"));
  await sleep(2200);
  const tx = await page.evaluate(() => {
    const v = window.Boredism.mapView; v.applyView();
    const r = v.stage.getBoundingClientRect(), p = v.proj(window.GEO_US.meta.TX.l);
    return { x: r.left + p[0], y: r.top + p[1] };
  });
  await page.mouse.click(tx.x, tx.y);
  await sleep(100);
  check((await page.evaluate(() => window.Boredism.game.cursor)) === order.indexOf("TX") && (await text("#flagCount")) === "Flag " + (order.indexOf("TX") + 1) + " of 50" && (await text("#flagName")) === "Texas", "after the game, clicking Texas on the globe shows Texas's flag and number");
}
await page.click("#backToMenu");
check(await page.evaluate(() => localStorage.getItem("boredism:best:americanism:flag") !== null && document.querySelector('[data-best="flag"] .record-score').textContent.startsWith("50/50")), "the record lands on America's Flags row");
await page.evaluate(() => localStorage.clear());

console.log("Capitals and Shapes");
{
  const put = (v) => page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, v);
  const deckState = () => page.evaluate(() => { const B = window.Boredism; return { cur: B.game.order[B.game.cursor], cursor: B.game.cursor, n: B.game.order.length, count: document.getElementById("flagCount").textContent,
    text: document.getElementById("deckText").hidden ? null : document.getElementById("deckText").textContent, shape: !document.getElementById("deckShape").hasAttribute("hidden") && (document.querySelector("#deckShape path") || { getAttribute: () => "" }).getAttribute("d").length,
    flag: !document.getElementById("flagBox").hidden, name: document.getElementById("flagName").textContent, sel: B.mapView.selected, sx: document.documentElement.scrollWidth - innerWidth }; });
  await page.evaluate(() => window.Boredism.go("globeism")); await sleep(1600);
  const rows = await page.evaluate(() => [...document.querySelectorAll("#menu .card[data-mode] h2")].map((e) => e.textContent).join());
  check(rows === "Classic,Blind,Location,Flags,Capitals,Shapes", "Globe's menu lists Capitals and Shapes under Flags " + rows);
  // Capitals: France shows, lit on the globe; Paris is the answer
  await play("capital");
  let d = await deckState();
  const capOf = (id) => page.evaluate((id) => window.GEO_CAPITALS.countries[id], id);
  const nameOf = (id) => page.evaluate((id) => window.Boredism.QUIZZES.globeism.items.find((c) => c.id === id).name, id);
  check(d.n === 197 && d.count === "Capital 1 of 197" && d.text === (await nameOf(d.cur)) && d.sel === d.cur && !d.flag && !d.shape && d.name === "", "Capitals deals all 197 countries; each shows its name and lights up on the globe " + JSON.stringify(d));
  await put((await nameOf(d.cur)));
  check((await found()).length === 0 || (await capOf(d.cur)).some((c) => c.toLowerCase() === (d.text || "").toLowerCase()), "the country's own name isn't its capital");
  await clearBox();
  const c0 = d.cur;
  await put((await capOf(c0))[0].toLowerCase());
  d = await deckState();
  check((await found()).join() === c0 && d.cursor === 1 && d.sel === d.cur && d.sel !== c0, "typing the capital counts, fills it in and moves on " + JSON.stringify([c0, d.cur]));
  // other spellings: Kiev for Kyiv, La Paz for Bolivia, St Paul for Minnesota
  const jump = (id) => page.evaluate((id) => document.querySelectorAll("#flagStrip .flag-cell")[window.Boredism.game.order.indexOf(id)].click(), id);
  await jump("UKR"); await put("kiev");
  await jump("BOL"); await put("la paz");
  await jump("CIV"); await put("Yamoussoukro");
  check(await page.evaluate(() => ["UKR", "BOL", "CIV"].every((id) => window.Boredism.game.found.has(id))), "other accepted capitals count (Kiev, La Paz), accents optional " + JSON.stringify(await found()));
  await giveUp();
  await page.evaluate(() => { const B = window.Boredism, i = B.game.order.findIndex((id) => !B.game.found.has(id)); document.querySelectorAll("#flagStrip .flag-cell")[i].click(); });
  d = await deckState();
  check(/^[34] of 197 capitals in /.test(await text("#endDetail")) && / \(missed\)$/.test(d.name), "the end screen counts capitals; missed ones show their capital " + d.name);
  await page.click("#backToMenu");
  // Shapes: only the outline, no name
  await play("shape");
  d = await deckState();
  check(d.count === "Shape 1 of 197" && d.shape > 20 && d.text === null && !d.flag && d.name === "" && !d.sel, "Shapes shows only the outline of a country " + JSON.stringify(d));
  const s0 = d.cur;
  await put(await nameOf(s0));
  d = await deckState();
  check((await found()).join() === s0 && d.cursor === 1 && (await page.evaluate((id) => window.Boredism.mapView.state[id] === "found", s0)), "naming it counts and fills it in on the globe");
  const tiny = await page.evaluate(() => { document.querySelectorAll("#flagStrip .flag-cell")[window.Boredism.game.order.indexOf("VAT")].click(); const b = document.querySelector("#deckShape path").getBBox(); return Math.round(Math.max(b.width, b.height)); });
  check(tiny > 150, "even Vatican City fills the frame " + tiny);
  await page.screenshot({ path: SHOTS + "32-shapes.png" });
  await giveUp();
  await page.click("#backToMenu");
  // America: state capitals, a full game
  await play("capital", { quiz: "americanism" });
  d = await deckState();
  check(d.n === 50 && d.text === (await page.evaluate((id) => window.GEO_STATES.find((c) => c.id === id).name, d.cur)), "America's Capitals deals the 50 states");
  for (let k = 0; k < 50; k++) {
    const cur = await page.evaluate(() => window.Boredism.game.order[window.Boredism.game.cursor]);
    await put(await page.evaluate((id) => window.GEO_CAPITALS.states[id][0], cur));
  }
  await sleep(300);
  check((await text("#endPct")) === "100%", "all 50 state capitals: a perfect game");
  await page.click("#backToMenu");
  check(await page.evaluate(() => document.querySelector('[data-best="capital"] .record-score').textContent.startsWith("50/50")), "the record lands on America's Capitals row");
  await play("shape", { quiz: "americanism" });
  d = await deckState();
  check(d.n === 50 && d.shape > 20, "America's Shapes shows a state's outline");
  // phones, light and dark: the card sits under the answer box, nothing goes sideways
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await sleep(500);
  for (const look of ["paper", "slate"]) {
    await page.evaluate((l) => window.Boredism.setLook(l), look);
    for (const mode of ["capital", "shape"]) {
      await play(mode);
      const ph = await page.evaluate(() => { const f = document.querySelector(".flag-frame").getBoundingClientRect(), a = document.getElementById("answer").getBoundingClientRect(), g = document.getElementById("mapBoard").getBoundingClientRect();
        return { frameTop: Math.round(f.top), answerBottom: Math.round(a.bottom), globeBottom: Math.round(g.bottom), sx: document.documentElement.scrollWidth - innerWidth }; });
      check(ph.sx <= 0 && ph.frameTop >= ph.answerBottom && ph.globeBottom <= 844 + 1, `on a phone (${look === "paper" ? "light" : "dark"}) ${mode === "capital" ? "Capitals" : "Shapes"} fits: the card under the answer box, the globe below ` + JSON.stringify(ph));
      await giveUp(); await page.click("#backToMenu");
    }
  }
  await page.evaluate(() => window.Boredism.setLook("paper"));
  await page.setViewport({ width: 1366, height: 900 });
  await page.evaluate(() => localStorage.clear());
}

}

// ---------------------------------------------------------------- Gameism.
if (part === 4) {
await fresh();
console.log("Gameism.: Stack and Mines");
{
await fresh();
await page.click('#hubList .card[data-to="gameism"]');
await sleep(250);
const cabMid = await page.evaluate(() => ({ art: document.getElementById("hubMark").getAttribute("data-art"), anims: document.getAnimations().length }));
await sleep(1200);
hs = await hubState();
check(hs.place === "gameism" && hs.h1 === "Gameism." && hs.back === "\u2190 Boredism" && hs.rows.length === 10 && hs.rows.join() === "Stack|,Mines|,Link|,Blocks|,Pegs|,Echo|,Bricks|,Snake|,Chess|,Pool|" && hs.title === "Gameism. | Boredism", "Gameism. lists Stack, Mines, Link, Blocks, Pegs, Echo, Bricks, Snake, Chess and Pool " + JSON.stringify(hs));
const cab = await page.evaluate(() => {
  const sq = document.getElementById("hubSquare").getBoundingClientRect(), scr = document.getElementById("hubScreen");
  return { art: document.getElementById("hubMark").getAttribute("data-art"), sqW: Math.round(sq.width), screen: getComputedStyle(scr).opacity, cab: getComputedStyle(document.getElementById("hubCab")).opacity, tri: getComputedStyle(document.querySelector("#hubMark path.mk-only")).display };
});
check(cabMid.art === "cabinet" && cabMid.anims > 0 && cab.art === "cabinet" && cab.sqW < 240 && cab.screen === "1" && cab.cab === "1" && cab.tri === "none", "the logo's square shrinks into the screen of an arcade cabinet " + JSON.stringify([cabMid, cab]));
{
  // the screen's loop: the T drops into the gap, the full row clears, then it starts again
  const at = (t) => page.evaluate((t) => {
    document.getAnimations().filter((a) => a.animationName && a.animationName.startsWith("cab-")).forEach((a) => { a.pause(); a.currentTime = t; });
    const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.round(r.top); };
    return { stem: box(".cab-t-stem rect"), row: box(".cab-row rect"), rowOn: getComputedStyle(document.querySelector(".cab-row")).opacity, above: box(".cab-above rect") };
  }, t);
  const s0 = await at(0), s1 = await at(2240), s2 = await at(3300), s3 = await at(4700);
  check(s1.stem === s1.row && s1.rowOn === "1" && s2.rowOn === "0" && s2.above > s0.above && s3.stem === s0.stem && s3.rowOn === "1" && s3.above === s0.above, "the cabinet's T drops into the gap, the row clears, and the loop starts over " + JSON.stringify([s0, s1, s2, s3]));
  await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  const logo = await page.evaluate(() => document.querySelectorAll("#hubCab .cab-logo").length);
  check(logo === 4, "the cabinet's marquee carries the whole Boredism mark");
  check(!(await page.$(".cab-refresh")), "the cabinet loop has no black refresh flash");
}
await page.screenshot({ path: SHOTS + "40-gameism.png" });

// Stack
await page.click('#hubList .card[data-to="tetrism"]');
await sleep(900);
let tet = await page.evaluate(() => ({ place: window.Boredism.place, arcade: !document.getElementById("arcade").hidden, title: document.getElementById("arcadeTitle").textContent, panel: !document.getElementById("tetrismPanel").hidden, mine: document.getElementById("mineismPanel").hidden, grow: document.getElementById("screenGrow").hidden, status: window.Boredism.tetrism.status }));
check(await page.evaluate(() => { const c = document.querySelector(".tet-next"), g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data, ink = []; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 200) ink.push(1); const cell = c.width / 5; return Math.abs(ink.length / (cell * cell) - 3.5) < 1; }), "Stack shows one next piece");
check(tet.place === "tetrism" && tet.arcade && tet.title === "Stack" && tet.panel && tet.mine && tet.grow && tet.status === "ready", "Stack opens ready to play " + JSON.stringify(tet));
{
  // the rules sit behind "?" beside the name, and cover the game without moving it
  const rs = () => page.evaluate(() => { const r = document.getElementById("arcadeRules"), h = document.getElementById("arcadeHelp"), w = document.querySelector("#tetrismPanel .tet-well, #tetrismPanel canvas").getBoundingClientRect();
    return { open: !r.hidden, exp: h.getAttribute("aria-expanded"), lines: r.querySelectorAll("p").length, text: r.textContent, top: Math.round(w.top), sx: document.documentElement.scrollWidth - innerWidth }; });
  const r0 = await rs();
  await page.click("#arcadeHelp"); await sleep(50);
  const r1 = await rs();
  await page.keyboard.press("Escape"); await sleep(50);
  const r2 = await rs();
  await page.click("#arcadeHelp"); await sleep(50);
  await page.mouse.click(5, 300); await sleep(50);
  const r3 = await rs();
  check(!r0.open && r0.exp === "false" && r1.open && r1.exp === "true" && r1.lines >= 3 && /Fill a row/.test(r1.text) && r1.top === r0.top && r1.sx <= 0 && !r2.open && !r3.open, "? shows Stack's rules over the game; Esc or a tap outside closes them " + JSON.stringify([r0, r1, r2, r3]));
  const best = await page.evaluate(() => [...document.querySelectorAll("#tetrismPanel .tet-stat-label")].map((e) => e.textContent).join());
  check(best === "Score,Level,Lines,Best", "Stack shows Best beside Score, Level and Lines " + best);
}
await page.keyboard.press("Enter");
await sleep(50);
const t0 = await page.evaluate(() => { const e = window.Boredism.tetrism.engine; return { st: window.Boredism.tetrism.status, x: e.cur.x, r: e.cur.r, t: e.cur.t }; });
await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowUp");
const t1 = await page.evaluate(() => { const e = window.Boredism.tetrism.engine; return { x: e.cur.x, r: e.cur.r }; });
check(t0.st === "playing" && (t1.x !== t0.x || t0.t === "O") && (t1.r !== t0.r || t0.t === "O"), "Enter starts; arrows move and turn the piece " + JSON.stringify([t0, t1]));
await page.keyboard.press("Space");
await sleep(30);
const t2 = await page.evaluate(() => { const e = window.Boredism.tetrism.engine; return { score: e.score, filled: e.board.flat().filter(Boolean).length, score_ui: document.querySelector("#tetrismPanel .tet-stat-value").textContent }; });
check(t2.score > 0 && t2.filled === 4 && t2.score_ui === String(t2.score), "Space drops the piece hard and scores 2 a row " + JSON.stringify(t2));
{
  // PC uses the same arrow-key layout as phones, under the well; no hold
  const ui = await page.evaluate(() => {
    const well = document.querySelector(".tet-canvas").getBoundingClientRect(), pad = document.querySelector(".tet-pad");
    const r = pad.getBoundingClientRect();
    return { pad: getComputedStyle(pad).display, below: r.top >= well.bottom, keys: pad.querySelectorAll(".tet-pad-btn").length, hold: [...document.querySelectorAll("#tetrismPanel *")].some((e) => /hold/i.test(e.textContent) && !e.children.length), list: !!document.querySelector(".tet-keys") };
  });
  check(ui.pad === "grid" && ui.below && ui.keys === 4 && !ui.hold && !ui.list, "on PC Stack shows the arrow keys under the well, with no hold and no key list " + JSON.stringify(ui));
  await page.keyboard.down("ArrowLeft");
  const lit = await page.evaluate(() => document.querySelector(".tet-pad-left").classList.contains("on"));
  await page.keyboard.up("ArrowLeft");
  const unlit = await page.evaluate(() => !document.querySelector(".tet-pad-left").classList.contains("on"));
  check(lit && unlit, "pressing an arrow key lights up its key on screen");
  const before = await page.evaluate(() => window.Boredism.tetrism.engine.board.flat().filter(Boolean).length);
  await page.keyboard.press("ArrowDown"); await sleep(40); await page.keyboard.press("ArrowDown"); await sleep(40);
  const after = await page.evaluate(() => window.Boredism.tetrism.engine.board.flat().filter(Boolean).length);
  check(after === before + 4, "down twice quickly drops the piece on a keyboard too " + JSON.stringify([before, after]));
}
await page.keyboard.press("p");
const paused = await page.evaluate(() => window.Boredism.tetrism.status);
await page.keyboard.press("p");
check(paused === "paused" && (await page.evaluate(() => window.Boredism.tetrism.status)) === "playing", "P pauses and resumes");
// four rows ready with an I-shaped gap, then an I piece: a four-row clear
await page.evaluate(() => {
  const e = window.Boredism.tetrism.engine, R = e.board.length;
  for (let r = 0; r < R; r++) e.board[r] = e.board[r].map(() => 0);
  for (let r = R - 4; r < R; r++) for (let c = 0; c < 10; c++) if (c !== 0) e.board[r][c] = "Z";
  e.score = 0; e.cur = { t: "I", r: 1, x: -2, y: 0 };
});
await page.keyboard.press("Space");
const clear4 = await page.evaluate(() => ({ clearing: (window.Boredism.tetrism.engine.clearing || []).length }));
await sleep(600);
const after4 = await page.evaluate(() => { const e = window.Boredism.tetrism.engine; return { lines: e.lines, left: e.board.flat().filter(Boolean).length }; });
check(clear4.clearing === 4 && after4.lines === 4 && after4.left === 0, "a full set of four rows flashes and clears " + JSON.stringify([clear4, after4]));
await page.screenshot({ path: SHOTS + "41-tetrism.png" });
// top out
await page.evaluate(() => { const e = window.Boredism.tetrism.engine; for (let r = 2; r < e.board.length; r++) for (let c = 0; c < 9; c++) e.board[r][c] = "J"; e.cur = { t: "O", r: 0, x: 4, y: 0 }; });
await page.keyboard.press("Space");
await sleep(100);
const over = await page.evaluate(() => ({ st: window.Boredism.tetrism.status, best: JSON.parse(localStorage.getItem("boredism:best:tetrism") || "null") }));
check(over.st === "over" && over.best && over.best.score > 0 && over.best.date, "the game ends when blocks reach the top, and the best score is kept " + JSON.stringify(over));
await page.click("#arcadeBack");
await sleep(1300);
hs = await hubState();
check(hs.place === "gameism" && /^Stack\|Best \d/.test(hs.rows[0]), "back on Gameism., Stack's row shows the best score " + JSON.stringify(hs.rows));

// Mines
await page.click('#hubList .card[data-to="mineism"]');
await sleep(900);
let mi = await page.evaluate(() => ({ place: window.Boredism.place, title: document.getElementById("arcadeTitle").textContent, panel: !document.getElementById("mineismPanel").hidden, b: window.Boredism.mineism.board }));
check(mi.place === "mineism" && mi.title === "Mines" && mi.panel && mi.b.cols === 18 && mi.b.rows === 14 && mi.b.mines === 52, "Mines opens an 18 by 14 board with 52 mines " + JSON.stringify({ ...mi, b: undefined }));
let c = await page.evaluate(() => window.Boredism.mineism.cellCentre(8 + 18 * 6));
await page.mouse.click(c.x, c.y);
await sleep(50);
const dug = await page.evaluate(() => { const b = window.Boredism.mineism.board; return { st: b.status, opened: b.opened, mineNear: [-19, -18, -17, -1, 0, 1, 17, 18, 19].some((d) => b.mine[116 + d]) }; });
check(dug.st === "playing" && dug.opened >= 9 && !dug.mineNear, "the first dig is safe and opens an area " + JSON.stringify(dug));
const hid = await page.evaluate(() => window.Boredism.mineism.board.state.indexOf(0));
c = await page.evaluate((i) => window.Boredism.mineism.cellCentre(i), hid);
await page.mouse.click(c.x, c.y, { button: "right" });
await sleep(50);
const flg = await page.evaluate((i) => ({ s: window.Boredism.mineism.board.state[i], flags: window.Boredism.mineism.board.flags }), hid);
check(flg.flags === 1 && flg.s !== 0, "right-click puts a flag on a square " + JSON.stringify(flg));
await page.screenshot({ path: SHOTS + "42-mineism.png" });
// clear every safe square
await page.evaluate(() => { const M = window.Boredism.mineism, b = M.board; for (let i = 0; i < b.mine.length; i++) if (!b.mine[i] && b.state[i] !== 1) { if (b.state[i] === 2) M.flag(i); M.dig(i); } });
await sleep(100);
const won = await page.evaluate(() => ({ st: window.Boredism.mineism.board.status, note: (!!document.querySelector("#mineismPanel .is-again:not([hidden])")), best: JSON.parse(localStorage.getItem("boredism:best:mineism") || "null") }));
check(won.st === "won" && won.note && won.best && won.best.ms >= 0, "opening every safe square wins and keeps the best time " + JSON.stringify(won));
await page.click("#arcadeBack");
await sleep(1300);
hs = await hubState();
check(/^Mines\|Best \d+:\d\d/.test(hs.rows[1]), "Mines's row shows the best time " + JSON.stringify(hs.rows));
// Link
await page.click('#hubList .card[data-to="linkism"]');
await sleep(900);
{
  const lk = await page.evaluate(() => { const L = window.Boredism.linkism; return { place: window.Boredism.place, n: L.level.n, pairs: L.level.pairs.length, timer: /\d:\d\d/.test(document.getElementById("linkismPanel").textContent), best: /best/i.test(document.getElementById("linkismPanel").textContent) }; });
  check(lk.place === "linkism" && lk.n === 7 && lk.pairs >= 6 && !lk.timer && !lk.best, "Link opens a random 7 by 7 level, with no timer or best time " + JSON.stringify(lk));
  const pts = await page.evaluate(() => { const L = window.Boredism.linkism; return L.level.solution[0].map((c) => L.cellCentre(c)); });
  await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down();
  for (const q of pts) await page.mouse.move(q.x, q.y, { steps: 3 });
  await page.mouse.up();
  const drawn = await page.evaluate(() => { const L = window.Boredism.linkism; return { len: (L.paths[0] || []).length, want: L.level.solution[0].length }; });
  check(drawn.len === drawn.want, "dragging from a mark to its match draws the line " + JSON.stringify(drawn));
  // drag back along it to shorten it
  await page.mouse.move(pts.at(-2).x, pts.at(-2).y); await page.mouse.down();
  await page.mouse.move(pts.at(-3).x, pts.at(-3).y, { steps: 3 });
  await page.mouse.up();
  check((await page.evaluate(() => window.Boredism.linkism.paths[0].length)) === drawn.want - 2, "dragging back along a line shortens it");
  await page.evaluate(() => window.Boredism.linkism.solve()); await sleep(100);
  const solved = await page.evaluate(() => ({ won: window.Boredism.linkism.won, note: (!!document.querySelector("#linkismPanel .is-again:not([hidden])")) }));
  const before = await page.evaluate(() => window.Boredism.linkism.level.pairs.map(String).join());
  await page.click("#linkismPanel .is-again"); await sleep(100);
  const after = await page.evaluate(() => ({ pairs: window.Boredism.linkism.level.pairs.map(String).join(), won: window.Boredism.linkism.won }));
  check(solved.won && solved.note && after.pairs !== before && !after.won, "joining every pair and filling the grid solves it, and Play again brings a new random one " + JSON.stringify(solved));
  await page.click('#linkismPanel .link-size[data-size="5"]'); await sleep(100);
  check((await page.evaluate(() => window.Boredism.linkism.level.n)) === 5 && (await page.evaluate(() => localStorage.getItem("boredism:linkism:size"))) === "5", "the size buttons change the grid and are remembered");
}
await page.screenshot({ path: SHOTS + "47-linkism.png" });
await page.click("#arcadeBack"); await sleep(1300);
// Blocks
await page.click('#hubList .card[data-to="blockism"]');
await sleep(900);
{
  const bk = await page.evaluate(() => { const B = window.Boredism.blockism, r = document.querySelector(".blk-tray").getBoundingClientRect(); return { place: window.Boredism.place, n: window.Blockism.Game.N, hand: B.game.hand.filter(Boolean).length, trayBottom: Math.round(r.bottom), vh: innerHeight }; });
  check(bk.place === "blockism" && bk.n === 8 && bk.hand === 3 && bk.trayBottom <= bk.vh, "Blocks opens an 8 by 8 board with three pieces, all on screen " + JSON.stringify(bk));
  await page.evaluate(() => { const g = window.Boredism.blockism.game; g.hand = [[[0, 0], [1, 0]], [[0, 0]], [[0, 0], [0, 1]]]; for (let x = 0; x < 6; x++) g.board[x] = 1; window.Boredism.blockism.readColors(); });
  const s0 = await page.evaluate(() => window.Boredism.blockism.slotCentre(0));
  const c = await page.evaluate(() => window.Boredism.blockism.cellRect(6));
  await page.mouse.move(s0.x, s0.y); await page.mouse.down();
  await page.mouse.move(c.x + c.size, c.y + c.size / 2, { steps: 8 });
  const marked = await page.evaluate(() => window.Boredism.blockism.game.hand[0] !== null);
  await page.mouse.up(); await sleep(500);
  const g1 = await page.evaluate(() => { const g = window.Boredism.blockism.game; return { score: g.score, row: g.board.slice(0, 8).filter(Boolean).length, slot0: g.hand[0] }; });
  check(marked && g1.score === 2 + 10 && g1.row === 0 && g1.slot0 === null, "dragging a piece onto the board places it, and a full row clears and scores " + JSON.stringify(g1));
  // no room left: game over, and the best score is kept
  await page.evaluate(() => { const g = window.Boredism.blockism.game; g.board = g.board.map((_, i) => (i % 2 === (Math.floor(i / 8) % 2) ? 1 : 0)); g.board[1] = 0; g.board[0] = 0; g.hand = [[[0, 0]], null, [[0, 0], [1, 0], [2, 0]]]; window.Boredism.blockism.place(0, 0, 0); });
  await sleep(500);
  const over = await page.evaluate(() => ({ over: window.Boredism.blockism.game.over, note: (!!document.querySelector("#blockismPanel .is-again:not([hidden])")), best: JSON.parse(localStorage.getItem("boredism:best:blockism") || "null") }));
  check(over.over && over.note && over.best && over.best.score > 0, "the game ends when no piece fits, and the best score is kept " + JSON.stringify(over));
}
await page.screenshot({ path: SHOTS + "48-blockism.png" });
await page.click("#arcadeBack"); await sleep(1300);
hs = await hubState();
check(/^Blocks\|Best \d/.test(hs.rows[3]) && hs.rows[2] === "Link|", "Blocks's row shows its best score; Link's stays blank " + JSON.stringify(hs.rows));
// Sudoku (first in Logicism.)
await page.click("#hubBack"); await sleep(1600);
await page.click('#hubList .card[data-to="logicism"]'); await sleep(2600);
await page.click('#hubList .card[data-to="sudokism"]');
await sleep(1200);
{
  const S0 = await page.evaluate(() => { const S = window.Boredism.sudokism, g = S.game; return { place: window.Boredism.place, mode: S.mode, clues: g && g.puzzle.filter(Boolean).length, pressed: document.querySelector('#sudokismPanel .link-size[aria-pressed="true"]').textContent }; });
  check(S0.place === "sudokism" && S0.mode === "standard" && S0.clues >= 24 && S0.clues <= 30 && S0.pressed === "Standard", "Sudoku opens a Standard puzzle " + JSON.stringify(S0));
  // pick an empty square by clicking, type its number on the keyboard
  const empty = await page.evaluate(() => window.Boredism.sudokism.game.puzzle.indexOf(0));
  const c = await page.evaluate((i) => window.Boredism.sudokism.cellCentre(i), empty);
  await page.mouse.click(c.x, c.y);
  const want = await page.evaluate((i) => window.Boredism.sudokism.game.solution[i], empty);
  await page.keyboard.press(String(want));
  const e1 = await page.evaluate((i) => window.Boredism.sudokism.game.entries[i], empty);
  await page.keyboard.press("Backspace");
  const e2 = await page.evaluate((i) => window.Boredism.sudokism.game.entries[i], empty);
  // notes: N, then numbers go in small; placing a number nearby clears that note
  await page.keyboard.press("n"); await page.keyboard.press("1"); await page.keyboard.press("2"); await page.keyboard.press("n");
  const n1 = await page.evaluate((i) => window.Boredism.sudokism.game.notes[i], empty);
  await page.keyboard.press("z"); await page.keyboard.press("z");
  const n2 = await page.evaluate((i) => window.Boredism.sudokism.game.notes[i], empty);
  check(e1 === want && e2 === 0 && n1 === 3 && n2 === 0, "Sudoku: click a square, type a number, erase it, note 1 and 2, undo " + JSON.stringify({ e1, e2, n1, n2, want }));
  // the pad
  await page.click(`#sudokismPanel .sud-num[data-d="${want}"]`);
  const e3 = await page.evaluate((i) => window.Boredism.sudokism.game.entries[i], empty);
  check(e3 === want && (await page.evaluate(() => document.activeElement.classList.contains("sud-canvas"))), "the number pad fills the chosen square and keys keep working after it");
  // finish it: the last square solves it and keeps a best time for that mode
  const last = await page.evaluate(() => { const S = window.Boredism.sudokism, g = S.game; let k = -1; for (let i = 80; i >= 0; i--) if (!g.puzzle[i] && !g.entries[i]) { k = i; break; } S.fillAllBut(k); S.select(k); return { k, d: g.solution[k] }; });
  await page.keyboard.press(String(last.d)); await sleep(100);
  const won = await page.evaluate(() => ({ won: window.Boredism.sudokism.game.won, note: (!!document.querySelector("#sudokismPanel .is-again:not([hidden])")), best: JSON.parse(localStorage.getItem("boredism:best:sudokism:standard") || "null") }));
  check(won.won && won.note && won.best && won.best.ms >= 0, "filling every square right solves it and keeps a Standard best time " + JSON.stringify(won));
  // Hard
  await page.click('#sudokismPanel .link-size[data-mode="hard"]');
  await page.waitForFunction(() => !window.Boredism.sudokism.making, { timeout: 15000 });
  const h = await page.evaluate(() => { const S = window.Boredism.sudokism, g = S.game; return { mode: S.mode, clues: g.puzzle.filter(Boolean).length, saved: localStorage.getItem("boredism:sudokism:mode"), level: window.Sudokism.grade(g.puzzle).level }; });
  check(h.mode === "hard" && h.clues <= 28 && h.saved === '"hard"' && h.level === 3, "the Hard button makes a Hard puzzle (needs X-wing class techniques) and is remembered " + JSON.stringify(h));
  // a half-done puzzle is still there after leaving
  await page.evaluate(() => { const S = window.Boredism.sudokism, g = S.game, i = g.puzzle.indexOf(0); S.select(i); S.put(g.solution[i]); });
  const before = await page.evaluate(() => window.Boredism.sudokism.game.puzzle.join(""));
  await page.click("#arcadeBack"); await sleep(1300);
  await page.click('#hubList .card[data-to="sudokism"]'); await sleep(1200);
  const kept = await page.evaluate(() => { const g = window.Boredism.sudokism.game; return { same: g.puzzle.join(""), filled: g.entries.filter(Boolean).length, stored: JSON.parse(localStorage.getItem("boredism:sudokism:game:hard")).entries.filter(Boolean).length }; });
  check(kept.same === before && kept.filled === 1 && kept.stored === 1, "a puzzle left half-way is still there, and is saved " + JSON.stringify({ filled: kept.filled, stored: kept.stored }));
  const fit = await page.evaluate(() => { const t = document.querySelector(".sud-tools").getBoundingClientRect(); return { bottom: Math.round(t.bottom), vh: innerHeight }; });
  check(fit.bottom <= fit.vh, "on a computer the Sudoku board, pad and buttons fit on screen " + JSON.stringify(fit));
}
await page.screenshot({ path: SHOTS + "50-sudokism.png" });
await page.click("#arcadeBack"); await sleep(1300);
hs = await hubState();
check(hs.h1 === "Logicism." && /^Sudoku\|Best Standard \d+:\d\d$/.test(hs.rows[0]), "Sudoku's row, first in Logicism., shows its best time " + JSON.stringify(hs.rows[0]));
await page.click("#hubBack"); await sleep(1600);
await page.click('#hubList .card[data-to="gameism"]'); await sleep(1600);
// back home: the cabinet folds back into the logo
await page.click("#hubBack");
await sleep(1400);
const home = await page.evaluate(() => ({ place: window.Boredism.place, art: document.getElementById("hubMark").getAttribute("data-art"), tri: getComputedStyle(document.querySelector("#hubMark path.mk-only")).opacity, cab: getComputedStyle(document.getElementById("hubCab")).display, sqW: Math.round(document.getElementById("hubSquare").getBoundingClientRect().width) }));
check(home.place === "home" && home.tri === "1" && home.cab === "none" && home.sqW > 300, "back home, the cabinet folds back into the Boredism mark " + JSON.stringify(home));
// Wordism.: the triangle becomes the A of a word on a board of letter squares
await page.click('#hubList .card[data-to="wordism"]');
await sleep(500);
const wdMid = await page.evaluate(() => ({ anims: document.getElementById("hubTri").getAnimations().length, art: document.getElementById("hubMark").getAttribute("data-art") }));
await sleep(1500);
hs = await hubState();
const wd = await page.evaluate(() => { const t = document.getElementById("hubTri").getBoundingClientRect(), g = document.getElementById("hubWordGrid").getBoundingClientRect(), sq = getComputedStyle(document.getElementById("hubSquare")).display; return { tri: Math.round(t.width), grid: Math.round(g.width), sq, words: getComputedStyle(document.getElementById("hubWords")).display }; });
check(wdMid.anims > 0 && wdMid.art === "words" && hs.place === "wordism" && hs.h1 === "Wordism." && hs.rows.join() === "Guess|,Hunt|,Ladder|,Hangman|" && wd.sq === "none" && wd.words !== "none" && wd.tri < wd.grid / 6, "Wordism. lists Guess, Hunt, Ladder and Hangman; the mark's triangle shrinks into a letter on the board of squares " + JSON.stringify({ wdMid, wd, rows: hs.rows }));
// Guess
await page.click('#hubList .card[data-to="guessism"]');
await page.waitForFunction(() => window.Boredism.guessism && window.Boredism.guessism.game, { timeout: 5000 });
{
  await page.evaluate(() => window.Boredism.guessism.newWord("plays"));
  await page.keyboard.type("crane"); await page.keyboard.press("Enter"); await sleep(800);
  const g1 = await page.evaluate(() => ({ rows: window.Boredism.guessism.game.rows.length, tiles: [...document.querySelectorAll(".gs-row:first-child .gs-tile")].map((t) => t.className.replace("gs-tile filled ", "")).join(), keyA: document.querySelector('.gs-key[data-k="a"]').className, keyC: document.querySelector('.gs-key[data-k="c"]').className }));
  check(g1.rows === 1 && g1.tiles === "out,out,right,out,out" && /right/.test(g1.keyA) && /out/.test(g1.keyC), "Guess marks a typed guess letter by letter, and the keyboard keeps up " + JSON.stringify(g1));
  await page.keyboard.type("zzzzz"); await page.keyboard.press("Enter"); await sleep(100);
  const bad = await page.evaluate(() => ({ rows: window.Boredism.guessism.game.rows.length, msg: document.querySelector(".gs-msg").textContent }));
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
  check(bad.rows === 1 && bad.msg === "Not in the dictionary", "a guess that isn't a word is refused " + JSON.stringify(bad));
  // tap a square to type there, leaving gaps (M _ _ E R)
  {
    const sq3 = await page.evaluate(() => window.Boredism.guessism.tapSquare(3));
    await page.mouse.click(sq3.x, sq3.y);
    await page.keyboard.type("er");
    const sq0 = await page.evaluate(() => window.Boredism.guessism.tapSquare(0));
    await page.mouse.click(sq0.x, sq0.y);
    await page.keyboard.type("m");
    const gap = await page.evaluate(() => ({ typed: window.Boredism.guessism.typed.join("."), cur: window.Boredism.guessism.cur, shown: [...document.querySelectorAll(".gs-row:nth-child(2) .gs-tile")].map((t) => t.textContent || "_").join("") }));
    await page.keyboard.press("Enter"); await sleep(50);
    const refused = await page.evaluate(() => ({ rows: window.Boredism.guessism.game.rows.length, msg: document.querySelector(".gs-msg").textContent }));
    await page.keyboard.press("Backspace"); // the cursor sits on an empty square: steps back and clears M
    const back = await page.evaluate(() => window.Boredism.guessism.typed.join("."));
    for (let i = 0; i < 5; i++) { await page.keyboard.press("ArrowRight"); }
    for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
    const cleared = await page.evaluate(() => window.Boredism.guessism.typed.join(""));
    check(gap.typed === "m...e.r" && gap.shown === "M__ER" && gap.cur === 1 && refused.rows === 1 && /enough/.test(refused.msg) && back === "...e.r" && cleared === "", "Guess: tap a square to type there and leave gaps; a row with gaps can't be sent " + JSON.stringify({ gap, refused, back, cleared }));
  }
  // on-screen keys
  for (const k of ["l", "a", "p", "s", "e", "Enter"]) await page.click(`.gs-key[data-k="${k}"]`);
  await sleep(800);
  const g2 = await page.evaluate(() => [...document.querySelectorAll(".gs-row:nth-child(2) .gs-tile")].map((t) => t.className.replace("gs-tile filled ", "")).join());
  check(g2 === "moved,moved,moved,moved,out", "the on-screen keys type too, and letters in the wrong spot are marked " + g2);
  await page.keyboard.type("plays"); await page.keyboard.press("Enter"); await sleep(900);
  const won = await page.evaluate(() => ({ st: window.Boredism.guessism.game.status, note: (!!document.querySelector("#guessismPanel .is-again:not([hidden])")), text: document.querySelectorAll("#guessismPanel .tet-stat-value")[1].textContent, best: JSON.parse(localStorage.getItem("boredism:best:guessism") || "null") }));
  check(won.st === "won" && won.note && won.text === "100%" && won.best && won.best.streak === 1, "solving it counts as solved and keeps the best streak " + JSON.stringify(won));
  const before = await page.evaluate(() => window.Boredism.guessism.game.answer);
  await page.click("#guessismPanel .is-again"); await sleep(100);
  const next = await page.evaluate(() => ({ rows: window.Boredism.guessism.game.rows.length, st: window.Boredism.guessism.game.status, n: window.BOREDISM_WORDS.answers.length }));
  check(next.rows === 0 && next.st === "playing" && next.n > 1500, "Next word starts a fresh word straight away, from " + next.n + " answers");
  // a game left half-way comes back
  await page.keyboard.type("crane"); await page.keyboard.press("Enter"); await sleep(800);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("boredism:guessism:game")));
  check(saved && saved.rows.length === 1 && saved.status === "playing", "a word left half-way is saved " + JSON.stringify(saved && saved.rows));
}
await page.screenshot({ path: SHOTS + "51-guessism.png" });
await page.click("#arcadeBack"); await sleep(1300);
hs = await hubState();
check(/^Guess\|Best streak 1$/.test(hs.rows[0]), "Guess's row shows the best streak " + JSON.stringify(hs.rows));
// Hunt
await page.click('#hubList .card[data-to="huntism"]');
await sleep(1200);
{
  await page.waitForFunction(() => window.Boredism.huntism.status === "playing", { timeout: 5000 });
  const h0 = await page.evaluate(() => ({ cover: !!document.querySelector(".hs-cover") }));
  await page.waitForFunction(() => window.Boredism.huntism.status === "playing", { timeout: 5000 });
  const h1 = await page.evaluate(() => { const b = window.Boredism.huntism.board; return { letters: [...document.querySelectorAll(".hs-sq")].map((s) => s.textContent).join("").length, common: b.total() }; });
  check(!h0.cover && h1.letters >= 16 && h1.common >= 40, "Hunt starts as soon as it opens, with no box first, and deals a grid with at least 40 common words " + JSON.stringify({ h0, h1 }));
  // drag a word
  const w = await page.evaluate(() => { const b = window.Boredism.huntism.board; return Object.keys(b.all).filter((x) => b.all[x] === 1 && x.length >= 4).sort((a, c) => c.length - a.length)[0]; });
  const pts = await page.evaluate((w) => window.Boredism.huntism.pathFor(w).map((i) => window.Boredism.huntism.squareCentre(i)), w);
  await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down();
  for (const q of pts.slice(1)) await page.mouse.move(q.x, q.y, { steps: 6 });
  await page.mouse.up();
  const d = await page.evaluate(() => ({ found: window.Boredism.huntism.board.found.slice(), score: window.Boredism.huntism.board.score, list: document.querySelectorAll(".hs-item").length }));
  check(d.found[0] === w && d.score > 0 && d.list === 1, "dragging through touching letters finds the word " + JSON.stringify({ w, d }));
  // type a word
  const w2 = await page.evaluate((w) => { const b = window.Boredism.huntism.board; return Object.keys(b.all).find((x) => x !== w && b.all[x] === 1); }, w);
  await page.keyboard.type(w2); await page.keyboard.press("Enter");
  await page.keyboard.type(w2); await page.keyboard.press("Enter");
  const t = await page.evaluate(() => ({ n: window.Boredism.huntism.board.found.length, msg: document.querySelector(".hs-word").textContent }));
  check(t.n === 2 && /Already found/.test(t.msg), "typing a word and Enter works too, and a word only counts once " + JSON.stringify(t));
  // the clock runs out
  await page.evaluate(() => { window.Boredism.huntism.left = 300; });
  await sleep(900);
  const over = await page.evaluate(() => ({ st: window.Boredism.huntism.status, end: !!document.querySelector("#huntismPanel .is-again:not([hidden])"), missed: document.querySelectorAll(".hs-miss").length, best: JSON.parse(localStorage.getItem("boredism:best:huntism") || "null") }));
  check(over.st === "over" && over.end && over.missed > 0 && over.best && over.best.score > 0, "when time runs out the score and best are kept, and missed words are listed " + JSON.stringify(over));
  await page.click(".hs-miss"); await sleep(50);
  check((await page.evaluate(() => document.querySelectorAll(".hs-sq.on").length)) >= 3, "tapping a missed word shows where it was on the grid");
}
await page.screenshot({ path: SHOTS + "52-huntism.png" });
await page.click("#arcadeBack"); await sleep(1300);
await page.click("#hubBack"); await sleep(1600);
const home2 = await page.evaluate(() => ({ place: window.Boredism.place, art: document.getElementById("hubMark").getAttribute("data-art"), words: getComputedStyle(document.getElementById("hubWords")).display, sqW: Math.round(document.getElementById("hubSquare").getBoundingClientRect().width), triW: Math.round(document.getElementById("hubTri").getBoundingClientRect().width) }));
check(home2.place === "home" && home2.art === null && home2.words === "none" && home2.triW > 300, "back home, the letter board folds back into the Boredism mark " + JSON.stringify(home2));
// phone size
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.click('#hubList .card[data-to="gameism"]'); await sleep(1300);
await page.click('#hubList .card[data-to="tetrism"]'); await sleep(900);
const phone = await page.evaluate(() => { const w = document.querySelector(".tet-canvas").getBoundingClientRect(), n = document.querySelector(".tet-next").getBoundingClientRect(), p = document.querySelector(".tet-pad").getBoundingClientRect(); return { over: document.documentElement.scrollWidth > innerWidth + 1, pad: getComputedStyle(document.querySelector(".tet-pad")).display, left: Math.round(w.left), right: Math.round(w.right), next: Math.round(n.left), nextW: Math.round(n.width), padBottom: Math.round(p.bottom) }; });
check(!phone.over && phone.left >= 0 && phone.next > phone.right && phone.nextW > 0 && phone.pad !== "none" && phone.padBottom <= 844 + 60, "on a phone Stack fits the screen with the next pieces beside the well and touch buttons below " + JSON.stringify(phone));
{
  // the pad: an upside-down T of arrow keys with turn on top
  const keys = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".tet-pad-btn")].map((b) => { const r = b.getBoundingClientRect(); return [b.getAttribute("data-act"), [Math.round(r.left), Math.round(r.top)]]; })));
  check(keys.rotate[0] === keys.down[0] && keys.rotate[1] < keys.down[1] && keys.left[1] === keys.down[1] && keys.right[1] === keys.down[1] && keys.left[0] < keys.down[0] && keys.down[0] < keys.right[0] && !keys.drop, "Stack's touch keys sit like arrow keys, with turn on the up key " + JSON.stringify(keys));
  await page.tap(".tet-pause");
  await sleep(50);
  const y0 = await page.evaluate(() => window.Boredism.tetrism.engine.cur.y);
  await page.tap(".tet-pad-down"); await sleep(400);
  const y1 = await page.evaluate(() => ({ y: window.Boredism.tetrism.engine.cur.y, filled: window.Boredism.tetrism.engine.board.flat().filter(Boolean).length }));
  await page.tap(".tet-pad-down"); await sleep(60); await page.tap(".tet-pad-down"); await sleep(60);
  const filled = await page.evaluate(() => window.Boredism.tetrism.engine.board.flat().filter(Boolean).length);
  check(y1.y > y0 && y1.filled === 0 && filled === 4, "one tap on down moves the piece down; two quick taps drop it " + JSON.stringify([y0, y1, filled]));
  await page.evaluate(() => window.Boredism.tetrism.pause());
}
await page.screenshot({ path: SHOTS + "43-tetrism-phone.png" });
await page.click("#arcadeBack"); await sleep(1300);
await page.click('#hubList .card[data-to="mineism"]'); await sleep(900);
{
  const mp = await page.evaluate(() => { const c = document.querySelector(".mine-canvas").getBoundingClientRect(); return { over: document.documentElement.scrollWidth > innerWidth + 1, w: Math.round(c.width), h: Math.round(c.height), left: Math.round(c.left) }; });
  check(!mp.over && mp.left >= 0 && mp.h > mp.w && mp.w / 14 >= 24, "on a phone Mines stands the board on its side with big squares " + JSON.stringify(mp));
  const c0 = await page.evaluate(() => { window.Boredism.mineism.newGame(); return window.Boredism.mineism.cellCentre(3 + 18 * 10); });
  await page.mouse.click(c0.x, c0.y);
  const ph = await page.evaluate(() => { const b = window.Boredism.mineism.board; return { st: b.status, open: b.state[3 + 18 * 10] }; });
  check(ph.st === "playing" && ph.open === 1, "tapping a square on the turned board digs that square " + JSON.stringify(ph));
}
await page.screenshot({ path: SHOTS + "44-mineism-phone.png" });
for (const id of ["linkism", "blockism", "sudokism"]) {
  await page.click("#arcadeBack"); await sleep(1300);
  if (id === "sudokism") { await page.click("#hubBack"); await sleep(1600); await page.click('#hubList .card[data-to="logicism"]'); await sleep(2600); }
  await page.click(`#hubList .card[data-to="${id}"]`); await sleep(900);
  const ph = await page.evaluate((id) => {
    const f = document.querySelector(`#${id}Panel canvas`).getBoundingClientRect(), last = document.querySelector(id === "blockism" ? ".blk-tray" : id === "sudokism" ? ".sud-tools" : `#${id}Panel canvas`).getBoundingClientRect();
    return { place: window.Boredism.place, over: document.documentElement.scrollWidth > innerWidth + 1, left: Math.round(f.left), right: Math.round(f.right), bottom: Math.round(last.bottom), vh: innerHeight, w: innerWidth };
  }, id);
  check(!ph.over && ph.left >= 0 && ph.right <= ph.w && ph.bottom <= ph.vh, `on a phone ${id} fits the screen, with no scrolling ` + JSON.stringify(ph));
  await page.screenshot({ path: SHOTS + `49-${id}-phone.png` });
}
// phones: Wordism.'s games fit, with no sideways scrolling
await page.click("#arcadeBack"); await sleep(1300);
await page.click("#hubBack"); await sleep(1600);
await page.click('#hubList .card[data-to="wordism"]'); await sleep(1600);
for (const [id, last] of [["guessism", ".gs-keys"], ["huntism", ".hs-found"]]) {
  await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1200);
  if (id === "huntism") { await page.evaluate(() => window.Boredism.huntism.start()); await sleep(300); }
  const ph = await page.evaluate((last) => { const b = document.querySelector(last).getBoundingClientRect(), f = window.Boredism[window.Boredism.place].frame.getBoundingClientRect(); return { over: document.documentElement.scrollWidth > innerWidth + 1, left: Math.round(f.left), right: Math.round(f.right), bottom: Math.round(b.bottom), vh: innerHeight, w: innerWidth }; }, last);
  check(!ph.over && ph.left >= 0 && ph.right <= ph.w && ph.bottom <= ph.vh, `on a phone ${id} fits the screen ` + JSON.stringify(ph));
  if (id === "guessism") {
    await page.evaluate(() => window.Boredism.guessism.newWord("plays"));
    for (const k of ["p", "l", "a", "y", "s", "Enter"]) await page.tap(`.gs-key[data-k="${k}"]`);
    await sleep(900);
    check((await page.evaluate(() => window.Boredism.guessism.game.status)) === "won", "tapping the on-screen keys plays on a phone");
  } else {
    const w = await page.evaluate(() => { const b = window.Boredism.huntism.board; return Object.keys(b.all).find((x) => x.length >= 3 && !b.found.includes(x)); });
    const pts = await page.evaluate((w) => window.Boredism.huntism.pathFor(w).map((i) => window.Boredism.huntism.squareCentre(i)), w);
    const cdp = await page.target().createCDPSession();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pts[0].x, y: pts[0].y }] });
    for (const q of pts.slice(1)) for (let k = 1; k <= 5; k++) {
      const prev = pts[pts.indexOf(q) - 1];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: prev.x + (q.x - prev.x) * k / 5, y: prev.y + (q.y - prev.y) * k / 5 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(100);
    check((await page.evaluate((w) => window.Boredism.huntism.board.found.includes(w), w)), "dragging a finger through the letters finds a word on a phone (" + w + ")");
  }
  await page.screenshot({ path: SHOTS + `53-${id}-phone.png` });
  await page.click("#arcadeBack"); await sleep(1300);
}
await page.click("#hubBack"); await sleep(1600);
await page.click('#hubList .card[data-to="logicism"]'); await sleep(2600);
await page.click('#hubList .card[data-to="sudokism"]'); await sleep(900);
// phones: Classic keeps the answer box and the globe in sight, even with the keyboard up
await page.click("#arcadeBack"); await sleep(1300);
await page.click("#hubBack"); await sleep(1400);
await page.click('#hubList .card[data-to="geographism"]'); await sleep(1500);
await page.click('#hubList .card[data-to="globeism"]'); await sleep(2500);
await page.click('.card[data-mode="map"]'); await sleep(2500);
await page.click("#playBtn"); await sleep(1500);
for (const h of [844, 470]) {
  await page.setViewport({ width: 390, height: h, isMobile: true, hasTouch: true });
  await sleep(700);
  const lay = await page.evaluate(() => {
    const a = document.getElementById("answer").getBoundingClientRect(), g = document.getElementById("mapBoard").getBoundingClientRect(), t = document.getElementById("timer").getBoundingClientRect();
    return { play: document.getElementById("game").hasAttribute("data-play"), answerBottom: Math.round(a.bottom), timerTop: Math.round(t.top), globeTop: Math.round(g.top), globeBottom: Math.round(g.bottom), vh: innerHeight };
  });
  check(lay.play && lay.timerTop >= 0 && lay.answerBottom < 140 && lay.globeTop >= lay.answerBottom && lay.globeTop - lay.answerBottom < 40 && lay.globeBottom <= Math.min(lay.vh + 1, 520) && lay.globeBottom - lay.globeTop > Math.min(330, h - 200), "on a " + h + "px-tall phone screen the timer, answer box and globe all fit, the globe high enough to clear the keyboard " + JSON.stringify(lay));
}
await page.screenshot({ path: SHOTS + "45-default-phone.png" });
{
  const shown = await page.evaluate(() => getComputedStyle(document.getElementById("hideKeys")).display !== "none");
  await page.focus("#answer");
  await page.tap("#hideKeys"); await sleep(50);
  const away = await page.evaluate(() => document.activeElement !== document.getElementById("answer"));
  await page.tap("#mapBoard"); await sleep(50);
  const stays = await page.evaluate(() => document.activeElement !== document.getElementById("answer"));
  await page.tap("#answer"); await sleep(50);
  const back = await page.evaluate(() => document.activeElement === document.getElementById("answer"));
  check(shown && away && stays && back, "on a phone the hide-keyboard button puts the keyboard away until the answer box is tapped " + JSON.stringify({ shown, away, stays, back }));
}
await giveUp(); await sleep(300);
check(!(await page.evaluate(() => document.getElementById("game").hasAttribute("data-play"))), "after the game the phone page goes back to its usual layout");
{
  const end = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, box: !document.getElementById("pauseOverlay").hidden, btn: Math.round(document.getElementById("replayBtn").getBoundingClientRect().right) }));
  check(end.sw <= end.w && end.btn <= end.w && !end.box, "on a phone the end screen fits the width, with no sideways scrolling " + JSON.stringify(end));
}
// phones: Flags keeps the flag right under the answer box and the globe at the bottom, with no scrolling
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.click("#backToMenu"); await sleep(1500);
await page.click('.card[data-mode="flag"]'); await sleep(2500);
await page.click("#playBtn"); await sleep(1500);
{
  const fl = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    return { answer: Math.round(r("answer").bottom), flagTop: Math.round(r("flagBox").top), flagBottom: Math.round(r("flagBox").bottom), next: Math.round(r("flagNext").bottom), globeTop: Math.round(r("mapBoard").top), globeBottom: Math.round(r("mapBoard").bottom), vh: innerHeight, scroll: document.documentElement.scrollHeight > innerHeight + 1 && getComputedStyle(document.documentElement).overflow !== "hidden" };
  });
  check(fl.flagTop >= fl.answer && fl.flagTop - fl.answer < 30 && fl.next < 460 && fl.globeTop >= fl.next && fl.globeBottom <= fl.vh + 1 && !fl.scroll, "on a phone Flags shows the flag under the answer box and the globe at the bottom, all on one screen " + JSON.stringify(fl));
}
await page.screenshot({ path: SHOTS + "46-flag-phone.png" });
await giveUp(); await sleep(300);
await page.setViewport({ width: 1366, height: 900 });
await page.evaluate(() => localStorage.clear());
}

}

// ---------------------------------------------------------------- Echo, Bricks, Pegs
if (part === 5) {
await fresh();
console.log("Gameism.: Echo, Bricks and Pegs");
{
await page.setViewport({ width: 1366, height: 900 });
await fresh();
await page.click('#hubList .card[data-to="gameism"]'); await sleep(1300);
const waitFor = async (fn, arg, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg)) return true; await sleep(40); } return false; };
const fits = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { sideways: document.documentElement.scrollWidth > innerWidth + 1, left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), w: innerWidth, h: innerHeight, ok: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 200 }; }, sel);
// Echo
await page.click('#hubList .card[data-to="echo"]'); await sleep(1300);
f = await fits(".echo-board");
check(f.ok && !f.sideways, "Echo's board fits the screen " + JSON.stringify(f));
const echoMouse = async (i) => { const c = await page.evaluate((i) => window.Boredism.echo.padCentre(i), i); await page.mouse.move(c.x, c.y); await page.mouse.down(); await sleep(60); await page.mouse.up(); await sleep(220); };
await press("#echoPanel .mine-tools .ghost-btn");
check(await waitFor(() => window.Boredism.echo.state === "input"), "Echo plays the first light, then waits for you");
const lit = await page.evaluate(() => document.querySelectorAll(".echo-pad.lit").length);
let s1 = await page.evaluate(() => window.Boredism.echo.game.seq.slice());
await echoMouse(s1[0]);
const litAfter = await page.evaluate(() => document.querySelectorAll(".echo-pad.lit").length);
check(litAfter === 0, "the triangle you let go of goes dark before the next round plays (one used to stay lit)");
check(await waitFor(() => window.Boredism.echo.state === "input" && window.Boredism.echo.game.seq.length === 2), "clicking the right triangle scores and adds one more light");
s1 = await page.evaluate(() => window.Boredism.echo.game.seq.slice());
const keyFor = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];
await page.keyboard.press(keyFor[s1[0]]); await sleep(120);
await page.keyboard.press(keyFor[(s1[1] + 1) % 4]); await sleep(120);
const eo = await page.evaluate(() => ({ st: window.Boredism.echo.state, score: window.Boredism.echo.game.score, best: window.Boredism.echo.best() }));
check(lit === 0 && eo.st === "over" && eo.score === 1 && eo.best && eo.best.score === 1, "the arrow keys play too; a wrong one ends the game and keeps the best " + JSON.stringify(eo));
check(await waitFor(() => document.querySelector("#echoPanel .mine-tools .ghost-btn").textContent === "Play again", null, 3000), "after a mistake Echo's button says Play again, with no box over the pads");
await page.screenshot({ path: SHOTS + "54-echo.png" });
await page.click("#arcadeBack"); await sleep(1300);
// Bricks
await page.click('#hubList .card[data-to="bricks"]'); await sleep(1300);
f = await fits(".brk-canvas");
check(f.ok && !f.sideways, "Bricks fits the screen " + JSON.stringify(f));
{
  const a = await page.evaluate(() => window.Boredism.bricks.fieldToScreen(60, 300));
  await page.mouse.move(a.x, a.y); await sleep(60);
  const px = await page.evaluate(() => window.Boredism.bricks.game.px);
  await page.keyboard.press(" "); await sleep(300);
  const g1 = await page.evaluate(() => { const g = window.Boredism.bricks.game; return { stuck: g.stuck, by: g.by }; });
  check(Math.abs(px - 60) < 2 && !g1.stuck, "the mouse moves the paddle and Space launches the ball " + JSON.stringify({ px, g1 }));
  await page.keyboard.press("p"); await sleep(100);
  const paused = await page.evaluate(() => ({ p: window.Boredism.bricks.paused, note: document.querySelector(".brk").classList.contains("brk-paused") && document.querySelector("#bricksPanel .mine-tools .ghost-btn").textContent === "Resume" }));
  await page.keyboard.press("p"); await sleep(100);
  check(paused.p && paused.note && !(await page.evaluate(() => window.Boredism.bricks.paused)), "P pauses and resumes Bricks");
  // lose the last ball
  await page.evaluate(() => { const g = window.Boredism.bricks.game; g.score = 120; g.lives = 1; g.movePaddle(330); g.bx = 20; g.by = 400; g.vx = 0; g.vy = 400; });
  check(await waitFor(() => window.Boredism.bricks.game.over && document.querySelector("#bricksPanel .mine-tools .ghost-btn").textContent === "Play again"), "missing the last ball ends Bricks: Play again, no box");
  const bb = await page.evaluate(() => window.Boredism.bricks.best());
  check(bb && bb.score === 120, "Bricks keeps the best score " + JSON.stringify(bb));
}
await page.screenshot({ path: SHOTS + "55-bricks.png" });
await page.click("#arcadeBack"); await sleep(1300);
// Pegs
await page.click('#hubList .card[data-to="pegs"]'); await sleep(1300);
f = await fits(".pegs-canvas");
check(f.ok && !f.sideways, "Pegs fits the screen " + JSON.stringify(f));
{
  const P = () => page.evaluate(() => { const c = window.Boredism.pegs, g = c.game; return { angle: c.angle, ball: !!g.ball, balls: g.balls, score: g.score, popping: c.popping, over: g.over }; });
  const a = await page.evaluate(() => window.Boredism.pegs.fieldToScreen(300, 300));
  await page.mouse.move(a.x, a.y); await sleep(60);
  const p0 = await P();
  await page.mouse.click(a.x, a.y); await sleep(60);
  const p1 = await P();
  check(p0.angle > 0.3 && p1.ball && p1.balls === 9, "the mouse aims Pegs and a click shoots " + JSON.stringify([p0, p1]));
  check(await waitFor(() => { const c = window.Boredism.pegs; return !c.game.ball && !c.popping; }, null, 45000), "the ball falls out and the lit pegs clear");
  await page.keyboard.down("ArrowLeft"); await sleep(250); await page.keyboard.up("ArrowLeft");
  const p2 = await P();
  check(p2.angle !== p0.angle, "the arrow keys turn the aim " + JSON.stringify(p2));
  await page.evaluate(() => { const g = window.Boredism.pegs.game; g.balls = 1; g.score = Math.max(g.score, 10); });
  // (a ball caught in the cup comes back, so keep shooting until none are left)
  let ended = false;
  for (let k = 0; k < 5 && !ended; k++) {
    await page.keyboard.press(" ");
    await waitFor(() => { const c = window.Boredism.pegs; return !c.game.ball && !c.popping; }, null, 45000);
    ended = await waitFor(() => window.Boredism.pegs.game.over && document.querySelector("#pegsPanel .is-again").textContent === "Play again" && !document.querySelector("#pegsPanel .is-again").hidden, null, 1500);
  }
  check(ended, "the last ball ends Pegs with the score");
  const pb = await page.evaluate(() => window.Boredism.pegs.best());
  check(pb && pb.score > 0, "Pegs keeps the best score " + JSON.stringify(pb));
}
await page.screenshot({ path: SHOTS + "56-pegs.png" });
await page.click("#arcadeBack"); await sleep(1300);
hs = await hubState();
check(/^Pegs\|Best \d/.test(hs.rows[4]) && /^Echo\|Best 1$/.test(hs.rows[5]) && /^Bricks\|Best 120$/.test(hs.rows[6]), "the Echo, Bricks and Pegs rows show their bests " + JSON.stringify(hs.rows.slice(4)));
// phones, light and dark
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await sleep(400);
for (const look of ["paper", "slate"]) {
  await page.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
  await sleep(300);
  // a phone-sized viewport reloads the page, so open Gameism. again
  if ((await page.evaluate(() => window.Boredism.place)) !== "gameism") { await page.click('#hubList .card[data-to="gameism"]'); await sleep(1300); }
  for (const [id, sel] of [["echo", ".echo-board"], ["bricks", ".brk-canvas"], ["pegs", ".pegs-canvas"]]) {
    await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1300);
    f = await fits(sel);
    check(f.ok && !f.sideways && f.right - f.left >= 300, `on a phone (${look === "paper" ? "light" : "dark"}) ${id} fits the screen with no sideways scrolling ` + JSON.stringify(f));
    if (look === "paper" && id === "echo") {
      await page.tap("#echoPanel .mine-tools .ghost-btn");
      await waitFor(() => window.Boredism.echo.state === "input");
      const want = await page.evaluate(() => window.Boredism.echo.game.seq[0]);
      const c = await page.evaluate((i) => window.Boredism.echo.padCentre(i), want);
      await page.touchscreen.tap(c.x, c.y);
      check(await waitFor(() => window.Boredism.echo.game.score === 1), "tapping a triangle plays Echo on a phone");
    }
    if (look === "paper" && id === "bricks") {
      await page.tap("#bricksPanel .play-btn").catch(() => {});
      await sleep(100);
      const a = await page.evaluate(() => window.Boredism.bricks.fieldToScreen(180, 400));
      const px0 = await page.evaluate(() => window.Boredism.bricks.game.px);
      await page.touchscreen.touchStart(a.x, a.y);
      for (let k = 1; k <= 5; k++) { await page.touchscreen.touchMove(a.x - k * 12, a.y); await sleep(16); }
      await page.touchscreen.touchEnd();
      const px1 = await page.evaluate(() => window.Boredism.bricks.game.px);
      check(px1 < px0 - 40, "dragging a finger moves the paddle " + JSON.stringify({ px0, px1 }));
      await page.screenshot({ path: SHOTS + "57-bricks-phone.png" });
    }
    if (look === "slate" && id === "pegs") {
      await page.evaluate(() => { window.Boredism.pegs.game = new window.Pegs.Game(); });
      const a = await page.evaluate(() => window.Boredism.pegs.fieldToScreen(120, 250));
      await page.touchscreen.tap(a.x, a.y); await sleep(80);
      check(await page.evaluate(() => !!window.Boredism.pegs.game.ball && window.Boredism.pegs.angle < 0), "a tap aims and shoots in Pegs on a phone");
      await page.screenshot({ path: SHOTS + "58-pegs-phone-dark.png" });
    }
    await page.click("#arcadeBack"); await sleep(1300);
  }
}
await page.evaluate(() => document.querySelector("#lookSwitch [data-look=paper]").click());
await page.setViewport({ width: 1366, height: 900 });
await page.evaluate(() => localStorage.clear());
}

// ---------------------------------------------------------------- Recallism.
console.log("Recallism.: Presidents and Elements");
{
await page.setViewport({ width: 1366, height: 900 });
await fresh();
await page.click('#hubList .card[data-to="recallism"]');
await sleep(450);
const mid = await page.evaluate(() => ({ art: document.getElementById("hubMark").getAttribute("data-art"), d: document.getElementById("rcLeft").getAttribute("d") }));
await sleep(1500);
const rc = await page.evaluate(() => ({ art: document.getElementById("hubMark").getAttribute("data-art"), d: document.getElementById("rcLeft").getAttribute("d"), tri: getComputedStyle(document.getElementById("hubTri")).display, lines: getComputedStyle(document.querySelector("#hubMark .hub-lines")).display, rules: document.querySelectorAll("#hubRecall .rc-line").length }));
check(mid.art === "list" && /^M(9\d|1[01]\d)/.test(mid.d) && rc.d === "M60 24C60 93.33 60 162.67 60 232" && rc.tri === "none" && rc.lines === "none" && rc.rules === 7, "the globe's curved lines straighten into the rules of a numbered list " + JSON.stringify([mid, rc]));
await sleep(2500);
const shown = await page.evaluate(() => [...document.querySelectorAll("#hubRecall .rc-names text")].filter((t) => getComputedStyle(t).opacity === "1").map((t) => t.textContent));
check(shown.length >= 2 && shown[0] === "Washington", "then names fill it in " + shown.join());
hs = await hubState();
check(hs.h1 === "Recallism." && hs.rows.join() === "Presidents|,Elements|,Bible Books|,FBS Teams|,FBS Mascots|,Pro Teams|", "Recallism. lists Presidents, Elements, Bible Books, FBS Teams, FBS Mascots and Pro Teams " + JSON.stringify(hs.rows));
await page.screenshot({ path: SHOTS + "70-recallism.png" });
// Presidents
await page.click('#hubList .card[data-to="presidents"]'); await sleep(1300);
const pr0 = await page.evaluate(() => ({ cells: document.querySelectorAll("#presidentsPanel .rc-cell").length, input: document.querySelector("#presidentsPanel .rc-input").disabled, time: document.querySelector("#presidentsPanel .tet-stat-value:nth-child(1)") && [...document.querySelectorAll("#presidentsPanel .tet-stat-value")].map((e) => e.textContent).join(), help: !document.getElementById("arcadeHelp").hidden }));
await sleep(1200);
const pr0b = await page.evaluate(() => ({ cover: !!document.querySelector("#presidentsPanel .rc-cover"), time: [...document.querySelectorAll("#presidentsPanel .tet-stat-value")][1].textContent, status: window.Boredism.presidents.status }));
check(pr0.cells === 47 && !pr0.input && pr0.time === "0/47,8:00,\u2013" && pr0.help && !pr0b.cover && pr0b.time === "8:00" && pr0b.status === "ready", "Presidents: 47 numbered slots and no box first; the clock waits at 8:00 for the first letter " + JSON.stringify([pr0, pr0b]));
await page.click("#presidentsPanel .rc-input");
await page.keyboard.type("adams", { delay: 20 });
await page.keyboard.type("cleveland", { delay: 20 });
await sleep(100);
const pr1 = await page.evaluate(() => ({ named: [...document.querySelectorAll("#presidentsPanel .rc-cell.found .rc-name")].map((e) => e.textContent), score: document.querySelector("#presidentsPanel .tet-stat-value").textContent, box: document.querySelector("#presidentsPanel .rc-input").value }));
check(pr1.named.join() === "John Adams,John Quincy Adams,Grover Cleveland,Grover Cleveland" && pr1.score === "4/47" && pr1.box === "", "typing a last name fills every president who had it, no Enter needed " + JSON.stringify(pr1));
await page.keyboard.type("Abraham Lincoln", { delay: 15 });
check((await page.evaluate(() => window.Boredism.presidents.game.score())) === 5, "a full name works too");
await press("#presidentsPanel .mine-tools .ghost-btn");
const pr2 = await page.evaluate(() => ({ missed: document.querySelectorAll("#presidentsPanel .rc-cell.missed").length, cover: document.querySelector("#presidentsPanel .rc-input").placeholder, box: !!document.querySelector("#presidentsPanel .rc-cover"), best: localStorage.getItem("boredism:best:recall:presidents"), btn: document.querySelector("#presidentsPanel .mine-tools .ghost-btn").textContent }));
check(pr2.missed === 42 && /^5 of 47 in \d:\d\d\. New best!/.test(pr2.cover) && !pr2.box && pr2.best && pr2.btn === "Play again", "giving up shows the 42 missed with no box over them, and the score and a new best in the answer box " + JSON.stringify(pr2));
await page.screenshot({ path: SHOTS + "71-presidents.png" });
await press("#presidentsPanel .mine-tools .ghost-btn");
const pr3 = await page.evaluate(() => ({ status: window.Boredism.presidents.status, filled: document.querySelectorAll("#presidentsPanel .rc-cell.found, #presidentsPanel .rc-cell.missed").length, time: [...document.querySelectorAll("#presidentsPanel .tet-stat-value")][1].textContent, give: document.querySelector("#presidentsPanel .mine-tools .ghost-btn").hidden }));
check(pr3.status === "ready" && pr3.filled === 0 && pr3.time === "8:00" && !pr3.give, "Play again clears the list and waits for the first letter " + JSON.stringify(pr3));
await page.click("#arcadeBack"); await sleep(1300);
check((await hubState()).rows[0] === "Presidents|Best 5/47", "the best shows on Presidents' row");
// Elements: a full game
await page.click('#hubList .card[data-to="elements"]'); await sleep(1300);
const names = await page.evaluate(() => window.RECALL_SETS.elements.items.map((e) => e.name));
for (const n of names) await page.evaluate((n) => window.Boredism.elements.type(n), n);
await sleep(200);
const el = await page.evaluate(() => ({ found: document.querySelectorAll("#elementsPanel .rc-cell.found").length, cover: document.querySelector("#elementsPanel .rc-input").placeholder, box: !!document.querySelector("#elementsPanel .rc-cover"), fe: (() => { const c = [...document.querySelectorAll("#elementsPanel .rc-cell")][25]; const cs = getComputedStyle(c); return [cs.gridRowStart, cs.gridColumnStart, c.textContent]; })() }));
check(el.found === 118 && el.cover.startsWith("All 118 in ") && !el.box && el.fe.join() === "4,8,26Fe", "naming all 118 fills the table (iron in period 4, group 8) and ends the game " + JSON.stringify(el));
f = await page.evaluate(() => { const r = document.querySelector("#elementsPanel .rc-board").getBoundingClientRect(); return { bottom: Math.round(r.bottom), sx: document.documentElement.scrollWidth - innerWidth }; });
check(f.bottom <= 900 && f.sx <= 0, "the periodic table fits the screen " + JSON.stringify(f));
await page.screenshot({ path: SHOTS + "72-elements.png" });
await page.click("#arcadeBack"); await sleep(1300);
// the lists in groups: counts, groups, shared names and a full game each
const gl = await page.evaluate(() => Object.fromEntries(["bible", "fbs", "mascots", "pro"].map((k) => { const s = window.RECALL_SETS[k]; return [k, [s.items.length, [...new Set(s.items.map((i) => i.group))].length]]; })));
check(JSON.stringify(gl) === '{"bible":[66,2],"fbs":[138,11],"mascots":[138,11],"pro":[124,4]}', "66 books in 2 testaments, 138 FBS teams in 11 conferences (and their mascots), 124 pro teams in 4 leagues " + JSON.stringify(gl));
for (const [id, tries, want] of [["bible", ["1st samuel", "song of songs", "revelations"], 3], ["fbs", ["ole miss", "texas a&m", "miami ohio", "UConn"], 4], ["mascots", ["tigers", "ragin cajuns", "wolf pack"], 7], ["pro", ["giants", "new york jets", "st louis blues", "sixers"], 6]]) {
  await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1300);
  for (const t of tries) { await page.evaluate((a) => window.Boredism[a[0]].type(a[1]), [id, t]); await sleep(700); }
  const g1 = await page.evaluate((id) => ({ n: window.Boredism[id].game.score(), heads: document.querySelectorAll(`#${id}Panel .rc-group-name`).length, sx: document.documentElement.scrollWidth - innerWidth }), id);
  check(g1.n === want && g1.sx <= 0, `${id}: ${tries.join(", ")} name ${want} ` + JSON.stringify(g1));
  // longest first, so no name waits for a longer one (Texas after Texas Tech)
  const all = await page.evaluate((id) => window.RECALL_SETS[id].items.map((e) => e.name).sort((a, b) => b.length - a.length), id);
  for (const n of all) await page.evaluate((a) => window.Boredism[a[0]].type(a[1]), [id, n]);
  // a name that starts a longer unnamed one (Texas, while UTSA's "Texas San Antonio" is open) counts after a moment
  const waits = await page.evaluate((id) => { const g = window.Boredism[id].game; return window.RECALL_SETS[id].items.filter((e) => !g.found.has(e.key)).map((e) => e.name); }, id);
  for (const n of waits) { await page.evaluate((a) => window.Boredism[a[0]].type(a[1]), [id, n]); await sleep(700); }
  await sleep(300);
  const g2 = await page.evaluate((id) => ({ found: document.querySelectorAll(`#${id}Panel .rc-cell.found`).length, cover: document.querySelector(`#${id}Panel .rc-input`).placeholder, status: window.Boredism[id].status }), id);
  check(g2.found === all.length && g2.cover.startsWith("All " + all.length + " in ") && g2.status === "over", `${id}: typing every name fills all ${all.length} and ends the game ` + JSON.stringify(g2));
  await page.click("#arcadeBack"); await sleep(1300);
}
await page.evaluate(() => localStorage.clear());
// phones, light and dark
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await sleep(400);
for (const look of ["paper", "slate"]) {
  await page.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
  await sleep(300);
  if ((await page.evaluate(() => window.Boredism.place)) !== "recallism") { await page.click('#hubList .card[data-to="recallism"]'); await sleep(1600); }
  for (const id of ["presidents", "elements"]) {
    await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1300);
    f = await page.evaluate((id) => { const r = document.querySelector(`#${id}Panel .rc-board`).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), sx: document.documentElement.scrollWidth - innerWidth }; }, id);
    check(f.sx <= 0 && f.left >= 0 && f.right <= 390 && (f.bottom <= 844 || id === "elements"), `on a phone (${look === "paper" ? "light" : "dark"}) ${id} fits the screen (Elements is set in blocks you scroll) ` + JSON.stringify(f));
    await page.click("#arcadeBack"); await sleep(1300);
  }
  for (const id of ["bible", "fbs", "mascots", "pro"]) {
    await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1300);
    f = await page.evaluate((id) => { const r = document.querySelector(`#${id}Panel .rc-board`).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), sx: document.documentElement.scrollWidth - innerWidth }; }, id);
    check(f.sx <= 0 && f.left >= 0 && f.right <= 390, `on a phone (${look === "paper" ? "light" : "dark"}) ${id} has no sideways scroll ` + JSON.stringify(f));
    await page.click("#arcadeBack"); await sleep(1300);
  }
}
await page.evaluate(() => document.querySelector("#lookSwitch [data-look=paper]").click());
await page.setViewport({ width: 1366, height: 900 });
await page.evaluate(() => localStorage.clear());
}

// ---------------------------------------------------------------- Logicism.
console.log("Logicism.: Picture, Flip, Merge");
{
await page.setViewport({ width: 1280, height: 800 });
await page.goto("file://" + FILE); await sleep(900);
await page.click('#hubList .card[data-to="logicism"]');
await sleep(500);
let lg = await page.evaluate(() => ({ moving: document.getElementById("hubMark").classList.contains("px-in"), grid: getComputedStyle(document.getElementById("hubPix")).display }));
check(lg.moving && lg.grid !== "none", "picking Logicism. turns the mark's square into a picture grid " + JSON.stringify(lg));
await sleep(2400);
hs = await hubState();
lg = await page.evaluate(() => ({ art: document.getElementById("hubMark").getAttribute("data-art"), rows: document.querySelectorAll("#hubPix .px-r").length, sx: document.documentElement.scrollWidth - innerWidth, sy: document.documentElement.scrollHeight - innerHeight }));
check(hs.h1 === "Logicism." && hs.rows.join() === "Sudoku|,Picture|,Flip|,Merge|" && lg.art === "pix" && lg.rows === 12 && lg.sx <= 0 && lg.sy <= 0, "Logicism. lists Sudoku, Picture, Flip and Merge beside the pixel grid " + JSON.stringify({ rows: hs.rows, lg }));
await page.screenshot({ path: SHOTS + "80-logicism.png" });
// Picture: solve a 5 x 5
await page.click('#hubList .card[data-to="picture"]'); await sleep(1400);
await page.evaluate(() => [...document.querySelectorAll("#picturePanel .link-size")].find((b) => b.textContent.startsWith("5")).click());
let pc = await page.evaluate(() => ({ cells: document.querySelectorAll("#picturePanel .pic-cell").length, help: !document.getElementById("arcadeHelp").hidden, size: localStorage.getItem("boredism:picture:size") }));
check(pc.cells === 25 && pc.help && pc.size === "5", "Picture: the 5\u00d75 button makes a 5\u00d75 puzzle " + JSON.stringify(pc));
// drag a stroke across the first row: every square it crosses gets the same fill
const r0 = await page.evaluate(() => [...document.querySelectorAll('#picturePanel .pic-cell[data-r="0"]')].map((c) => { const b = c.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
await page.mouse.move(r0[0][0], r0[0][1]); await page.mouse.down(); await page.mouse.move(r0[2][0], r0[2][1], { steps: 6 }); await page.mouse.up();
pc = await page.evaluate(() => window.Boredism.picture.marks[0].slice(0, 4));
check(pc.join() === "1,1,1,0", "dragging fills a stretch of squares " + JSON.stringify(pc));
await page.evaluate(() => { const p = window.Boredism.picture; for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) p.set(r, c, 0); });
await press("#picturePanel [aria-pressed].ghost-btn"); // Mark on
await page.mouse.click(r0[4][0], r0[4][1]);
pc = await page.evaluate(() => ({ v: window.Boredism.picture.marks[0][4], x: document.querySelector('#picturePanel .pic-cell[data-r="0"][data-c="4"]').classList.contains("x") }));
check(pc.v === 2 && pc.x, "with Mark on, a tap marks a square empty " + JSON.stringify(pc));
await press("#picturePanel [aria-pressed].ghost-btn"); // Mark off
await page.evaluate(() => { const p = window.Boredism.picture; p.puzzle.grid.forEach((row, r) => row.forEach((v, c) => { if (v) p.set(r, c, 1); })); });
await sleep(700);
pc = await page.evaluate(() => ({ labels: [...document.querySelectorAll("#picturePanel .tet-stat-label")].map((e) => e.textContent).join(), done: document.querySelectorAll("#picturePanel .pic-clue.done").length, box: (!!document.querySelector("#picturePanel .is-again:not([hidden])")), best: JSON.parse(localStorage.getItem("boredism:best:picture:5") || "null"), xs: document.querySelectorAll("#picturePanel .pic-cell.x").length }));
check(pc.labels === "Time,New best" && pc.done === 10 && pc.box && pc.best && pc.xs === 0, "filling the picture solves it with no box over it, and saves a best " + JSON.stringify(pc));
await page.screenshot({ path: SHOTS + "81-picture.png" });
await page.click("#arcadeBack"); await sleep(1300);
check(/^Best 5\u00d75 \d:\d\d$/.test((await hubState()).rows[1].split("|")[1]), "Picture's row shows the best at the size played " + JSON.stringify((await hubState()).rows[1]));
// Flip: solve it in par
await page.click('#hubList .card[data-to="flip"]'); await sleep(1400);
const fb = await page.evaluate(() => ({ board: window.Boredism.flip.game.board.slice(), par: window.Boredism.flip.game.par, stats: [...document.querySelectorAll("#flipPanel .tet-stat-value")].map((e) => e.textContent).join() }));
check(fb.board.some(Boolean) && fb.par >= 6 && fb.stats.startsWith("0," + fb.par + ",0:00"), "Flip: a fresh board with its par " + JSON.stringify(fb.stats));
// fewest taps: try every set of first-row taps, chase the lights down, keep the shortest
let bestTaps = null;
for (let m = 0; m < 32; m++) {
  const b = fb.board.slice(), taps = [];
  const tap = (i) => { taps.push(i); const r = Math.floor(i / 5), c = i % 5; for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 5 && cc >= 0 && cc < 5) b[rr * 5 + cc] ^= 1; } };
  for (let c = 0; c < 5; c++) if (m >> c & 1) tap(c);
  for (let r = 1; r < 5; r++) for (let c = 0; c < 5; c++) if (b[(r - 1) * 5 + c]) tap(r * 5 + c);
  if (!b.some(Boolean) && (!bestTaps || taps.length < bestTaps.length)) bestTaps = taps;
}
check(bestTaps && bestTaps.length === fb.par, "par is the true fewest taps " + JSON.stringify({ par: fb.par, found: bestTaps && bestTaps.length }));
for (const i of bestTaps) await page.click(`#flipPanel .flip-cell:nth-child(${i + 1})`);
await sleep(300);
let fl = await page.evaluate(() => ({ status: window.Boredism.flip.status, moves: window.Boredism.flip.moves, btn: document.querySelector("#flipPanel .is-again").textContent, label: [...document.querySelectorAll("#flipPanel .tet-stat-label")].pop().textContent, best: localStorage.getItem("boredism:best:flip") }));
check(fl.status === "won" && fl.moves === fb.par && fl.btn === "Play again" && fl.label === "New best" && fl.best, "tapping the par squares clears the board with no box: New best and Play again " + JSON.stringify(fl));
await page.screenshot({ path: SHOTS + "82-flip.png" });
await page.click("#arcadeBack"); await sleep(1300);
// Merge
await page.click('#hubList .card[data-to="merge"]'); await sleep(1400);
await page.evaluate(() => window.Boredism.merge.load([2, 2, 4, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0));
await page.focus("#mergePanel .merge-grid");
await page.keyboard.press("ArrowLeft"); await sleep(300);
let mg = await page.evaluate(() => ({ row: window.Boredism.merge.game.board.slice(0, 4).join(), tiles: window.Boredism.merge.game.board.filter(Boolean).length, stats: [...document.querySelectorAll("#mergePanel .tet-stat-value")].map((e) => e.textContent).join(), saved: !!localStorage.getItem("boredism:merge:game") }));
check(mg.row.startsWith("4,8,") && mg.tiles === 3 && mg.stats.startsWith("12,8") && mg.saved, "Merge: the left arrow joins 2+2 and 4+4 and keeps the game " + JSON.stringify(mg));
// a swipe
const gr = await page.evaluate(() => { const b = document.querySelector("#mergePanel .merge-grid").getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
await page.evaluate(() => window.Boredism.merge.load([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0));
await page.mouse.move(gr[0] - 80, gr[1]); await page.mouse.down(); await page.mouse.move(gr[0] + 80, gr[1], { steps: 5 }); await page.mouse.up(); await sleep(250);
mg = await page.evaluate(() => window.Boredism.merge.game.board[3]);
check(mg === 2, "a drag to the right slides the tile right (swipe) " + mg);
await page.evaluate(() => window.Boredism.merge.load([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 8, 8], 0));
await page.keyboard.press("ArrowLeft"); await sleep(300);
mg = await page.evaluate(() => ({ over: window.Boredism.merge.game.over, note: (!!document.querySelector("#mergePanel .is-again:not([hidden])")), best: localStorage.getItem("boredism:best:merge") }));
// the new tile can open a move, so only check the end once the game is over
if (mg.over) { check(mg.note && mg.best, "when nothing can move, the game ends and the best is saved " + JSON.stringify(mg)); }
else check(true, "Merge kept going (the new tile opened a move)");
await page.screenshot({ path: SHOTS + "83-merge.png" });
await page.click("#arcadeBack"); await sleep(1300);
// back home: the grid turns back into the mark
await page.click("#hubBack"); await sleep(2600);
hs = await hubState();
check(hs.h1 === "Pick Something To Play." && (await page.evaluate(() => getComputedStyle(document.getElementById("hubPix")).display)) === "none", "going back, the grid turns back into the mark " + JSON.stringify(hs.h1));
// phones, light and dark
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await sleep(400);
for (const look of ["paper", "slate"]) {
  await page.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
  await sleep(300);
  if ((await page.evaluate(() => window.Boredism.place)) !== "logicism") { await page.click('#hubList .card[data-to="logicism"]'); await sleep(2600); }
  for (const [id, sel] of [["picture", ".pic-board"], ["flip", ".flip-grid"], ["merge", ".merge-grid"]]) {
    await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1300);
    if (id === "picture") await page.evaluate(() => [...document.querySelectorAll("#picturePanel .link-size")].find((b) => b.textContent.startsWith("15")).click());
    f = await page.evaluate((id, sel) => { const r = document.querySelector(`#${id}Panel ${sel}`).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), sx: document.documentElement.scrollWidth - innerWidth }; }, id, sel);
    check(f.sx <= 0 && f.left >= 0 && f.right <= 390 && f.bottom <= 844, `on a phone (${look === "paper" ? "light" : "dark"}) ${id}${id === "picture" ? " at 15\u00d715" : ""} fits the screen ` + JSON.stringify(f));
    if (id === "picture" && look === "slate") await page.screenshot({ path: SHOTS + "84-picture-phone.png" });
    await page.click("#arcadeBack"); await sleep(1300);
  }
}
await page.evaluate(() => document.querySelector("#lookSwitch [data-look=paper]").click());
await page.setViewport({ width: 1366, height: 900 });
await page.evaluate(() => localStorage.clear());
}

}

// ---------------------------------------------------------------- Ladder, Hangman, Snake
if (part === 6) {
await fresh();
console.log("Wordism.: Ladder and Hangman; Gameism.: Snake");
{
await page.setViewport({ width: 1280, height: 800 });
await page.goto("file://" + FILE); await sleep(900);
await page.evaluate(() => localStorage.clear());
await page.click('#hubList .card[data-to="wordism"]'); await sleep(2600);
hs = await hubState();
check(hs.rows.join() === "Guess|,Hunt|,Ladder|,Hangman|", "Wordism. lists Guess, Hunt, Ladder and Hangman " + JSON.stringify(hs.rows));
// Ladder: wrong steps are refused, the shortest way wins in par
await page.click('#hubList .card[data-to="ladder"]'); await sleep(1500);
await page.evaluate(() => window.Boredism.ladder.newLadder({ start: "cold", target: "warm", par: 4 }));
await page.keyboard.type("wxrm"); await page.keyboard.press("Enter"); await sleep(100);
let ld = await page.evaluate(() => ({ steps: window.Boredism.ladder.game.steps.length, msg: document.querySelector("#ladderPanel .gs-msg").textContent }));
check(ld.steps === 0 && ld.msg === "Change one letter", "a step that changes more than one letter is refused " + JSON.stringify(ld));
for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
for (const w of ["cord", "card", "ward", "warm"]) { await page.keyboard.type(w); await page.keyboard.press("Enter"); await sleep(120); }
ld = await page.evaluate(() => ({ status: window.Boredism.ladder.game.status, rows: document.querySelectorAll("#ladderPanel .ld-row").length, reached: !!document.querySelector("#ladderPanel .ld-reached"), btn: document.querySelector("#ladderPanel .mine-tools .ghost-btn").textContent, again: document.querySelector("#ladderPanel .mine-tools .ghost-btn").classList.contains("is-again"), stats: [...document.querySelectorAll("#ladderPanel .tet-stat-value")].map((e) => e.textContent).join(), label: [...document.querySelectorAll("#ladderPanel .tet-stat-label")].pop().textContent, right: document.querySelectorAll("#ladderPanel .ld-step .gs-tile.right").length, box: !!document.querySelector("#ladderPanel .mine-note:not([hidden])") }));
check(ld.status === "won" && ld.rows === 5 && ld.reached && ld.btn === "Play again" && ld.again && ld.stats === "4,4,1,1" && ld.label === "New best" && ld.right > 0 && !ld.box, "COLD > CORD > CARD > WARD > WARM wins in par, with no box: the stat row says New best and the button Play again " + JSON.stringify(ld));
await page.screenshot({ path: SHOTS + "90-ladder.png" });
await press("#ladderPanel .mine-tools .ghost-btn"); await sleep(200);
ld = await page.evaluate(() => { const g = window.Boredism.ladder.game; return { status: g.status, par: g.par, path: g.path.length }; });
check(ld.status === "playing" && (ld.par === 4 || ld.par === 5) && ld.path === ld.par + 1, "Play again makes a new one of par 4 or 5 " + JSON.stringify(ld));
await press("#ladderPanel .mine-tools .ghost-btn"); await sleep(200);
ld = await page.evaluate(() => ({ status: window.Boredism.ladder.game.status, shown: document.querySelectorAll("#ladderPanel .ld-shown").length, par: window.Boredism.ladder.game.par, streak: [...document.querySelectorAll("#ladderPanel .tet-stat-value")][2].textContent }));
check(ld.status === "lost" && ld.shown === ld.par - 1 && ld.streak === "0", "Give up shows the shortest way down and ends the streak " + JSON.stringify(ld));
await page.click("#arcadeBack"); await sleep(1300);
// Hangman: letters fill in, misses draw, a win counts
await page.click('#hubList .card[data-to="hangman"]'); await sleep(1500);
await page.evaluate(() => window.Boredism.hangman.newWord("planet"));
for (const c of "pzq") { await page.keyboard.press(c); await sleep(80); }
let hm = await page.evaluate(() => ({ slots: [...document.querySelectorAll("#hangmanPanel .hm-slot")].map((e) => e.textContent).join(""), parts: document.querySelectorAll("#hangmanPanel .hm-part.on").length, misses: document.querySelector("#hangmanPanel .tet-stat-value").textContent, keyP: document.querySelector('#hangmanPanel .gs-key[data-k="p"]').className, keyZ: document.querySelector('#hangmanPanel .gs-key[data-k="z"]').className }));
check(hm.slots === "P" && hm.parts === 2 && hm.misses === "2/6" && /right/.test(hm.keyP) && /out/.test(hm.keyZ), "a right letter fills in, a wrong one draws a stroke and both keys are marked " + JSON.stringify(hm));
await page.click('#hangmanPanel .gs-key[data-k="l"]'); await sleep(80);
for (const c of "anet") { await page.keyboard.press(c); await sleep(80); }
hm = await page.evaluate(() => ({ status: window.Boredism.hangman.game.status, again: !document.querySelector("#hangmanPanel .is-again").hidden, label: [...document.querySelectorAll("#hangmanPanel .tet-stat-label")].pop().textContent, stats: [...document.querySelectorAll("#hangmanPanel .tet-stat-value")].map((e) => e.textContent).join() }));
check(hm.status === "won" && hm.again && hm.label === "New best" && hm.stats === "2/6,1,1", "tapping and typing the rest wins: New best, Play again " + JSON.stringify(hm));
await page.screenshot({ path: SHOTS + "91-hangman.png" });
await page.click("#hangmanPanel .is-again"); await sleep(150);
await page.evaluate(() => window.Boredism.hangman.newWord("rhythm"));
for (const c of "aeioux") { await page.keyboard.press(c); await sleep(60); }
hm = await page.evaluate(() => ({ status: window.Boredism.hangman.game.status, missed: [...document.querySelectorAll("#hangmanPanel .hm-slot.hm-missed")].map((e) => e.textContent).join(""), parts: document.querySelectorAll("#hangmanPanel .hm-part.on").length, streak: [...document.querySelectorAll("#hangmanPanel .tet-stat-value")][1].textContent }));
check(hm.status === "lost" && hm.missed === "RHYTHM" && hm.parts === 6 && hm.streak === "0", "six misses finish the drawing and show the word, nothing over it " + JSON.stringify(hm));
await page.click("#arcadeBack"); await sleep(1300);
await page.click("#hubBack"); await sleep(2200);
// Snake
await page.click('#hubList .card[data-to="gameism"]'); await sleep(2600);
hs = await hubState();
check(hs.rows.map((r) => r.split("|")[0]).join() === "Stack,Mines,Link,Blocks,Pegs,Echo,Bricks,Snake,Chess,Pool", "Gameism. ends with Snake, Chess and Pool " + JSON.stringify(hs.rows));
await page.click('#hubList .card[data-to="snake"]'); await sleep(1500);
let sn = await page.evaluate(() => ({ status: window.Boredism.snake.game.status, btn: document.querySelector("#snakePanel .mine-tools .ghost-btn").textContent, best: [...document.querySelectorAll("#snakePanel .tet-stat-value")].pop().textContent }));
check(sn.status === "ready" && sn.btn === "Play" && sn.best === "\u2013", "Snake waits for the first turn, with no box " + JSON.stringify(sn));
await page.keyboard.press("ArrowUp"); await sleep(600);
sn = await page.evaluate(() => ({ status: window.Boredism.snake.game.status, head: window.Boredism.snake.game.cells[0].join(), btn: document.querySelector("#snakePanel .mine-tools .ghost-btn").textContent }));
check(sn.status === "playing" && sn.btn === "Pause" && +sn.head.split(",")[1] < 7, "the first arrow starts it moving that way " + JSON.stringify(sn));
await page.keyboard.press(" "); await sleep(250);
sn = await page.evaluate(() => ({ paused: window.Boredism.snake.paused, dim: document.querySelector("#snakePanel canvas").classList.contains("snk-dim"), btn: document.querySelector("#snakePanel .mine-tools .ghost-btn").textContent }));
check(sn.paused && sn.dim && sn.btn === "Resume", "Space pauses and dims the board " + JSON.stringify(sn));
await page.evaluate(() => { const c = window.Boredism.snake; c.act(); const g = c.game; g.food = [g.cells[0][0], g.cells[0][1] - 1]; });
await sleep(900);
sn = await page.evaluate(() => ({ score: window.Boredism.snake.game.score, len: window.Boredism.snake.game.cells.length }));
check(sn.score === 1 && sn.len === 4, "eating a ring scores and grows " + JSON.stringify(sn));
await sleep(3000);
sn = await page.evaluate(() => ({ status: window.Boredism.snake.game.status, btn: document.querySelector("#snakePanel .mine-tools .ghost-btn").textContent, label: [...document.querySelectorAll("#snakePanel .tet-stat-label")].pop().textContent, best: localStorage.getItem("boredism:best:snake") }));
check(sn.status === "over" && sn.btn === "Play again" && sn.label === "New best" && sn.best && JSON.parse(sn.best).score === 1, "hitting the wall ends it: New best, Play again " + JSON.stringify(sn));
await page.screenshot({ path: SHOTS + "92-snake.png" });
await press("#snakePanel .mine-tools .ghost-btn"); await sleep(200);
sn = await page.evaluate(() => ({ status: window.Boredism.snake.game.status, len: window.Boredism.snake.game.cells.length }));
check(sn.status === "playing" && sn.len === 3, "Play again starts a new snake " + JSON.stringify(sn));
await page.click("#arcadeBack"); await sleep(1300);
// Chess
await page.click('#hubList .card[data-to="chess"]'); await sleep(1500);
let ch = await page.evaluate(() => ({ pieces: document.querySelectorAll("#chessPanel .chs-pc").length, squares: document.querySelectorAll("#chessPanel .chs-sq").length, level: window.Boredism.chess.level, color: window.Boredism.chess.color, btns: [...document.querySelectorAll("#chessPanel .link-size")].map((b) => b.textContent).join(), best: [...document.querySelectorAll("#chessPanel .tet-stat-value")].pop().textContent, undo: document.querySelector("#chessPanel .chs-foot .ghost-btn").disabled, worker: window.Boredism.chess.usingWorker }));
check(ch.pieces === 32 && ch.squares === 64 && ch.level === 2 && ch.color === "w" && ch.btns === "500,1300,1600,1900,2200,White,Black" && ch.best === "\u2013" && ch.undo, "Chess opens on a full board: 1300 by default, you're White, no box " + JSON.stringify(ch));
// tap a pawn, then its square
let at = await page.evaluate(() => window.Boredism.chess.tap("e2")); await page.mouse.click(at.x, at.y); await sleep(150);
ch = await page.evaluate(() => ({ sel: !!document.querySelector('#chessPanel .chs-sq.sel[data-sq="20"]'), can: [...document.querySelectorAll("#chessPanel .chs-sq.can")].map((d) => d.getAttribute("data-sq")).sort().join() }));
check(ch.sel && ch.can === "36,52", "tapping the e-pawn marks it and its two squares " + JSON.stringify(ch));
at = await page.evaluate(() => window.Boredism.chess.tap("e4")); await page.mouse.click(at.x, at.y);
await sleep(300);
ch = await page.evaluate(() => ({ moves: window.Boredism.chess.moves, thinking: window.Boredism.chess.thinking, pawn: document.querySelector('#chessPanel .chs-pc[data-sq="52"]') && document.querySelector('#chessPanel .chs-pc[data-sq="52"]').getAttribute("data-p") }));
check(ch.moves.join() === "e2e4" && ch.pawn === "1", "the pawn goes to e4 " + JSON.stringify(ch));
await page.waitForFunction(() => window.Boredism.chess.moves.length === 2, { timeout: 8000 }).catch(() => {});
ch = await page.evaluate(() => ({ moves: window.Boredism.chess.moves, worker: window.Boredism.chess.usingWorker, last: document.querySelectorAll("#chessPanel .chs-sq.last").length, n: Math.round(performance.now()) }));
check(ch.moves.length === 2 && ch.worker && ch.last === 2, "the computer answers, thinking in a worker, and its move is marked " + JSON.stringify(ch));
// drag a knight
const g1 = await page.evaluate(() => window.Boredism.chess.tap("g1")), f3 = await page.evaluate(() => window.Boredism.chess.tap("f3"));
await page.mouse.move(g1.x, g1.y); await page.mouse.down(); await page.mouse.move((g1.x + f3.x) / 2, (g1.y + f3.y) / 2, { steps: 4 }); await page.mouse.move(f3.x, f3.y, { steps: 4 }); await page.mouse.up();
await sleep(200);
ch = await page.evaluate(() => ({ moves: window.Boredism.chess.moves }));
check(ch.moves[2] === "g1f3", "dragging the knight to f3 plays it " + JSON.stringify(ch.moves));
await page.waitForFunction(() => window.Boredism.chess.moves.length === 4, { timeout: 8000 }).catch(() => {});
await page.click("#chessPanel .chs-foot .ghost-btn"); await sleep(250);
ch = await page.evaluate(() => ({ moves: window.Boredism.chess.moves, pieces: document.querySelectorAll("#chessPanel .chs-pc").length }));
check(ch.moves.length === 2 && ch.pieces === 32, "Undo takes back your move and the answer " + JSON.stringify(ch));
// promotion: the choice shows under the board, never over it
await page.evaluate(() => window.Boredism.chess.load(["a2a4", "h7h5", "a4a5", "h5h4", "a5a6", "h4h3", "a6b7", "h3g2"], 1, "w"));
await sleep(200);
at = await page.evaluate(() => window.Boredism.chess.tap("b7")); await page.mouse.click(at.x, at.y); await sleep(100);
at = await page.evaluate(() => window.Boredism.chess.tap("a8")); await page.mouse.click(at.x, at.y); await sleep(200);
ch = await page.evaluate(() => { const r = document.querySelector("#chessPanel .chs-promo").getBoundingClientRect(), b = document.querySelector("#chessPanel .chs-board").getBoundingClientRect(); return { shown: !document.querySelector("#chessPanel .chs-promo").hidden, n: document.querySelectorAll("#chessPanel .chs-promo-btn").length, below: r.top >= b.bottom - 1, moves: window.Boredism.chess.moves.length }; });
check(ch.shown && ch.n === 4 && ch.below && ch.moves === 8, "a pawn on the last rank asks what it becomes, under the board " + JSON.stringify(ch));
await page.click('#chessPanel .chs-promo-btn[data-t="3"]'); await sleep(200);
ch = await page.evaluate(() => ({ moves: window.Boredism.chess.moves, a8: window.Boredism.chess.pos.b[112], hidden: document.querySelector("#chessPanel .chs-promo").hidden }));
check(ch.moves[8] === "b7a8b" && ch.a8 === 3 && ch.hidden, "picking the bishop promotes to a bishop " + JSON.stringify(ch));
// castling: the king set on the rook or the rook on the king, tapped or dragged
const square = (name) => page.evaluate((n) => window.Boredism.chess.tap(n), name);
const dragPiece = async (from, to) => {
  const a = await square(from), b = await square(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 }); await page.mouse.move(b.x, b.y, { steps: 3 }); await page.mouse.up();
};
const tapPiece = async (name) => { const a = await square(name); await page.mouse.click(a.x, a.y); };
const loadChess = async (list, color) => {
  await page.waitForFunction(() => !window.Boredism.chess.thinking, { timeout: 8000 }).catch(() => {});
  await page.evaluate((l, c) => window.Boredism.chess.load(l, 1, c), list, color);
  await sleep(60);
};
const OPEN_SHORT = ["e2e4", "e7e5", "g1f3", "g8f6", "f1c4", "f8c5"], OPEN_LONG = ["d2d4", "d7d5", "b1c3", "b8c6", "c1f4", "c8f5", "d1d2", "d8d7"];
for (const [color, list, king, rook, uci, kingTo, rookTo] of [
  ["w", OPEN_SHORT, "e1", "h1", "e1g1", "g1", "f1"], ["w", OPEN_LONG, "e1", "a1", "e1c1", "c1", "d1"],
  ["b", OPEN_SHORT.concat("d2d3"), "e8", "h8", "e8g8", "g8", "f8"], ["b", OPEN_LONG.concat("a2a3"), "e8", "a8", "e8c8", "c8", "d8"],
]) for (const [from, to] of [[king, rook], [rook, king]]) for (const how of ["tap", "drag"]) {
  await loadChess(list, color);
  let ringed = true;
  if (how === "drag") await dragPiece(from, to);
  else {
    await tapPiece(from);
    ringed = await page.evaluate((n) => document.querySelector(`#chessPanel .chs-sq[data-sq="${window.ChessCore.sqOf(n)}"]`).classList.contains("can-take"), to);
    await tapPiece(to);
  }
  const now = await page.evaluate((n, k, r) => {
    const on = (q) => { const e = document.querySelector(`#chessPanel .chs-pc[data-sq="${window.ChessCore.sqOf(q)}"]:not(.gone)`); return e && Math.abs(+e.getAttribute("data-p")); };
    return { move: window.Boredism.chess.moves[n], king: on(k), rook: on(r), pieces: document.querySelectorAll("#chessPanel .chs-pc:not(.gone)").length };
  }, list.length, kingTo, rookTo);
  check(now.move === uci && now.king === 6 && now.rook === 4 && now.pieces === 32 && ringed, `${how} ${from} onto ${to} castles (${uci}) ` + JSON.stringify(now));
}
// with the rook picked, dragging the king elsewhere is a king move, not castling
await loadChess(OPEN_SHORT, "w");
await tapPiece("h1"); await dragPiece("e1", "e2");
check((await page.evaluate(() => window.Boredism.chess.moves[6])) === "e1e2", "dragging the king away after picking the rook only moves the king");
// not allowed once the king has moved: the piece goes back, or the other is picked up
await loadChess(OPEN_SHORT.concat(["e1e2", "a7a6", "e2e1", "a6a5"]), "w");
await dragPiece("e1", "h1"); await sleep(300);
await tapPiece("h1");
let noCastle = await page.evaluate(() => ({ n: window.Boredism.chess.moves.length, sel: document.querySelector("#chessPanel .chs-sq.sel").getAttribute("data-sq"), ring: document.querySelectorAll("#chessPanel .chs-sq.can-take").length, king: !!document.querySelector('#chessPanel .chs-pc[data-sq="4"]') }));
check(noCastle.n === 10 && noCastle.sel === "7" && noCastle.ring === 0 && noCastle.king, "no castling once the king has moved " + JSON.stringify(noCastle));
// checkmate: you win, the best is kept and the button says Play again
await page.waitForFunction(() => !window.Boredism.chess.thinking, { timeout: 8000 }).catch(() => {});
await page.evaluate(() => window.Boredism.chess.load(["f2f3", "e7e5", "g2g4"], 3, "b"));
await sleep(200);
ch = await page.evaluate(() => ({ flipped: document.querySelector("#chessPanel .chs-sq").getAttribute("data-sq"), ok: window.Boredism.chess.move("d8h4") }));
await sleep(300);
ch = Object.assign(ch, await page.evaluate(() => ({ status: window.Boredism.chess.status, msg: document.querySelector("#chessPanel .chs-msg").textContent, btn: [...document.querySelectorAll("#chessPanel .mine-tools .ghost-btn")].pop().textContent, label: [...document.querySelectorAll("#chessPanel .tet-stat-label")].pop().textContent, best: [...document.querySelectorAll("#chessPanel .tet-stat-value")].pop().textContent, box: !!document.querySelector("#chessPanel .mine-note") })));
check(ch.flipped === "7" && ch.ok && ch.status === "won" && ch.msg === "Checkmate. You win." && ch.btn === "Play again" && ch.label === "New best" && ch.best === "1600" && !ch.box, "playing Black the board turns round; mating 1600 wins: New best 1600, Play again, no box " + JSON.stringify(ch));
await page.screenshot({ path: SHOTS + "93-chess.png" });
// a draw and check
await page.evaluate(() => window.Boredism.chess.load(["e2e4", "f7f6", "d2d4", "g7g5"], 5, "w"));
await sleep(200);
await page.evaluate(() => window.Boredism.chess.move("d1h5")); await sleep(300);
ch = await page.evaluate(() => ({ status: window.Boredism.chess.status, msg: document.querySelector("#chessPanel .chs-msg").textContent }));
check(ch.status === "won" && ch.msg === "Checkmate. You win.", "a quick mate against 2200 counts too " + JSON.stringify(ch));
await page.click("#arcadeBack"); await sleep(1300);
f = await hubState();
check(f.rows[8] === "Chess|Beat 2200", "the Chess row shows the strongest computer beaten " + JSON.stringify(f.rows[8]));
// Pool
await page.click('#hubList .card[data-to="pool"]'); await sleep(1500);
let pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, turn: window.Boredism.pool.rules.turn, brk: window.Boredism.pool.rules.isBreak, balls: [...window.Boredism.pool.table.on].reduce((a, b) => a + b), modes: [...document.querySelectorAll("#poolPanel .link-size")].map((b) => b.textContent + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).join(), msg: document.querySelector("#poolPanel .pool-msg").textContent, stats: [...document.querySelectorAll("#poolPanel .tet-stat-value")].map((e) => e.textContent).join() }));
check(pl.phase === "aim" && pl.turn === "p" && pl.brk && pl.balls === 16 && pl.modes === "Normal*,Hard" && pl.msg === "Your break." && pl.stats === "7,7,0,\u2013", "Pool opens racked for your break, Normal by default, no box " + JSON.stringify(pl));
// break: pull the power bar down and let go
let pw = await page.evaluate(() => { const e = document.querySelector("#poolPanel .pool-power").getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + 3, y2: e.bottom - 3 }; });
await page.mouse.move(pw.x, pw.y); await page.mouse.down(); await page.mouse.move(pw.x, pw.y2, { steps: 6 }); await page.mouse.up();
await sleep(200);
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, moving: window.Boredism.pool.table.moving() }));
check(pl.phase === "roll" && pl.moving, "letting go of the bar breaks " + JSON.stringify(pl));
await page.waitForFunction(() => window.Boredism.pool.phase !== "roll" && window.Boredism.pool.phase !== "settled", { timeout: 15000 }).catch(() => {});
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, brk: window.Boredism.pool.rules.isBreak, spread: (() => { const t = window.Boredism.pool.table; let n = 0; for (let i = 1; i < 16; i++) if (!t.on[i] || Math.abs(t.x[i] - window.Pool.FOOT.x) > 5) n++; return n; })() }));
check(!pl.brk && (pl.phase === "aim" || pl.phase === "cpu") && pl.spread >= 5, "the break spreads the rack and the next turn starts " + JSON.stringify(pl));
// a straight pot keeps your turn and gives you the group
await page.evaluate(() => { const L = window.Pool.L, d = Math.SQRT1_2; window.Boredism.pool.setup([[11, L - 8, 8], [0, L - 8 - d * 12, 8 + d * 12], [3, 20, 30], [8, 30, 25]], "p"); });
await sleep(100);
await page.evaluate(() => window.Boredism.pool.shoot(Math.atan2(-Math.SQRT1_2, Math.SQRT1_2), 0.35));
await page.waitForFunction(() => window.Boredism.pool.phase === "aim" || window.Boredism.pool.phase === "cpu", { timeout: 10000 }).catch(() => {});
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, g: window.Boredism.pool.rules.groups.p, msg: document.querySelector("#poolPanel .pool-msg").textContent, icon: !!document.querySelector("#poolPanel .tet-stat-value .pool-g-stripe"), stats: [...document.querySelectorAll("#poolPanel .tet-stat-value")].map((e) => e.textContent).join() }));
check(pl.phase === "aim" && pl.g === "stripe" && pl.msg === "You have stripes. Pick a pocket for the 8." && pl.icon && pl.stats.startsWith("0,1,"), "potting the 11 gives you stripes and another shot (now on the 8); the stat row shows the groups " + JSON.stringify(pl));
// a foul: the computer gets ball in hand, places the cue ball and shoots
await page.evaluate(() => window.Boredism.pool.setup([[0, 20, 20], [3, 60, 30], [12, 40, 10], [8, 50, 20]], "p", "stripe"));
await page.evaluate(() => window.Boredism.pool.shoot(Math.atan2(10, 40), 0.3));
await page.waitForFunction(() => window.Boredism.pool.phase === "cpu", { timeout: 10000 }).catch(() => {});
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, inHand: window.Boredism.pool.rules.inHand, msg: document.querySelector("#poolPanel .pool-msg").textContent }));
check(pl.phase === "cpu" && pl.inHand && pl.msg === "Foul: you hit the wrong ball first. Computer's ball in hand.", "hitting a solid first is a foul, ball in hand for the computer " + JSON.stringify(pl));
await page.waitForFunction(() => window.Boredism.pool.phase === "roll", { timeout: 10000 }).catch(() => {});
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, inHand: window.Boredism.pool.rules.inHand }));
check(pl.phase === "roll" && !pl.inHand, "the computer places the cue ball and shoots " + JSON.stringify(pl));
await page.waitForFunction(() => window.Boredism.pool.phase === "aim" || window.Boredism.pool.phase === "over", { timeout: 20000 }).catch(() => {});
// ball in hand for you: drag the cue ball
await page.evaluate(() => { const c = window.Boredism.pool; c.setup([[0, 20, 20], [9, 60, 30], [4, 40, 10], [8, 50, 20]], "p", "stripe"); c.rules.inHand = true; });
let cb = await page.evaluate(() => window.Boredism.pool.toScreen(20, 20)), to = await page.evaluate(() => window.Boredism.pool.toScreen(40, 30));
await page.mouse.move(cb.x, cb.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
pl = await page.evaluate(() => ({ x: Math.round(window.Boredism.pool.table.x[0]), y: Math.round(window.Boredism.pool.table.y[0]), phase: window.Boredism.pool.phase }));
check(pl.x === 40 && pl.y === 30 && pl.phase === "aim", "with ball in hand you drag the cue ball anywhere " + JSON.stringify(pl));
// the cue stays where you left it when your turn starts (it doesn't lock onto a ball)
pl = await page.evaluate(() => { const c = window.Boredism.pool; c.aim = 1.234; c.setup([[0, 20, 16], [9, 50, 26], [4, 40, 10], [8, 45, 20]], "p", "stripe"); return { aim: c.aim, phase: c.phase }; });
check(pl.aim === 1.234 && pl.phase === "aim", "a new turn keeps your cue where it was " + JSON.stringify(pl));
await page.evaluate(() => { const c = window.Boredism.pool; c.setup([[0, 40, 30], [9, 60, 26], [4, 40, 10], [8, 45, 20]], "p", "stripe"); });
// tapping the table aims at that point
to = await page.evaluate(() => window.Boredism.pool.toScreen(60, 30)); await page.mouse.click(to.x, to.y);
pl = await page.evaluate(() => Math.abs(window.Boredism.pool.aim) < 0.03);
check(pl, "tapping on the table aims the cue there");
// the 8 after your group wins: New best and Play again
await page.evaluate(() => { const L = window.Pool.L, d = Math.SQRT1_2; window.Boredism.pool.setup([[8, L - 8, 8], [0, L - 8 - d * 12, 8 + d * 12], [3, 20, 30]], "p", "stripe"); });
// on the 8 you call a pocket first: no shot until you do, then tap the pocket
pl = await page.evaluate(() => ({ msg: document.querySelector("#poolPanel .pool-msg").textContent, shot: window.Boredism.pool.shoot(0, 0.3), called: window.Boredism.pool.called, calling: document.querySelector("#poolPanel .pool").classList.contains("pool-calling") }));
check(pl.msg === "Pick a pocket for the 8." && pl.shot === false && pl.called === -1 && pl.calling, "on the 8 you must pick a pocket before shooting " + JSON.stringify(pl));
let pk = await page.evaluate(() => { const i = window.Pool.POCKETS.findIndex((p) => !p.side && p.x > window.Pool.L && p.y < 0), p = window.Pool.POCKETS[i]; return { i, at: window.Boredism.pool.toScreen(p.x, p.y) }; });
await page.mouse.click(pk.at.x, pk.at.y); await sleep(100);
pl = await page.evaluate(() => ({ called: window.Boredism.pool.called, msg: document.querySelector("#poolPanel .pool-msg").textContent }));
check(pl.called === pk.i && pl.msg === "Pocket called. Your shot.", "tapping a pocket calls it " + JSON.stringify(pl));
await page.evaluate(() => window.Boredism.pool.aim = Math.atan2(-Math.SQRT1_2, Math.SQRT1_2));
await page.evaluate(() => window.Boredism.pool.shoot(Math.atan2(-Math.SQRT1_2, Math.SQRT1_2), 0.35));
await page.waitForFunction(() => window.Boredism.pool.phase === "over", { timeout: 10000 }).catch(() => {});
pl = await page.evaluate(() => ({ phase: window.Boredism.pool.phase, msg: document.querySelector("#poolPanel .pool-msg").textContent, btn: document.querySelector("#poolPanel .mine-tools .ghost-btn").textContent, again: document.querySelector("#poolPanel .mine-tools .ghost-btn").classList.contains("is-again"), label: [...document.querySelectorAll("#poolPanel .tet-stat-label")].pop().textContent, best: JSON.parse(localStorage.getItem("boredism:best:pool") || "{}").normal }));
check(pl.phase === "over" && pl.msg === "You potted the 8. You win." && pl.btn === "Play again" && pl.again && pl.label === "New best" && pl.best === 1, "potting the 8 after your group wins: New best, Play again, no box " + JSON.stringify(pl));
await page.screenshot({ path: SHOTS + "94-pool.png" });
await page.click('#poolPanel .link-size[data-mode="hard"]'); await sleep(200);
pl = await page.evaluate(() => ({ mode: window.Boredism.pool.mode, brk: window.Boredism.pool.rules.isBreak, best: [...document.querySelectorAll("#poolPanel .tet-stat-value")].pop().textContent }));
check(pl.mode === "hard" && pl.brk && pl.best === "\u2013", "Hard starts a new game with its own best " + JSON.stringify(pl));
await page.click("#arcadeBack"); await sleep(1300);
f = await hubState();
check(f.rows[9] === "Pool|Best streak 1", "the Pool row shows the best streak " + JSON.stringify(f.rows[9]));
// phones, light and dark
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await sleep(400);
for (const look of ["paper", "slate"]) {
  await page.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
  await sleep(300);
  for (const [shelf, id, sel] of [["gameism", "snake", ".snk-pad"], ["gameism", "chess", ".chs-board"], ["gameism", "pool", ".pool-field"], ["wordism", "ladder", ".gs-keys"], ["wordism", "hangman", ".gs-keys"]]) {
    if ((await page.evaluate(() => window.Boredism.place)) !== shelf) {
      await page.goto("file://" + FILE); await sleep(900);
      await page.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
      await page.click(`#hubList .card[data-to="${shelf}"]`); await sleep(2600);
    }
    await page.click(`#hubList .card[data-to="${id}"]`); await sleep(1500);
    f = await page.evaluate((id, sel) => { const r = document.querySelector(`#${id}Panel ${sel}`).getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), sx: document.documentElement.scrollWidth - innerWidth }; }, id, sel);
    check(f.sx <= 0 && f.left >= 0 && f.right <= 390 && f.bottom <= 844, `on a phone (${look === "paper" ? "light" : "dark"}) ${id} fits the screen ` + JSON.stringify(f));
    await page.click("#arcadeBack"); await sleep(1300);
  }
}
await page.evaluate(() => document.querySelector("#lookSwitch [data-look=paper]").click());
await page.setViewport({ width: 1366, height: 900 });
await page.evaluate(() => localStorage.clear());
}

// long scores step down in size: nothing in the bar runs past the board
await page.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
for (const id of ["pegs", "merge", "blockism", "pool"]) {
  await page.evaluate((i) => window.Boredism.go(i), id); await sleep(900);
  const past = await page.evaluate(async (i) => {
    const bar = document.querySelector(`#${i}Panel .mine-bar`), v = bar.querySelectorAll(".tet-stat-value");
    const was = [v[0].textContent, v[v.length - 1].textContent];
    v[0].textContent = "1,284,500"; v[v.length - 1].textContent = "2,120,350";
    await new Promise((r) => setTimeout(r, 200));
    const right = bar.getBoundingClientRect().right;
    const n = [...bar.querySelectorAll("*")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > right + 1).length;
    v[0].textContent = was[0]; v[v.length - 1].textContent = was[1];
    return n;
  }, id);
  check(past === 0, `a score in the millions fits beside the button in ${id} on a small phone`);
}
// what a finished game says to a screen reader
await page.evaluate(() => window.Boredism.go("linkism")); await sleep(900);
await page.evaluate(() => window.Boredism.linkism.solve()); await sleep(300);
check(/^Solved\. Joined (\d+)\/\1\. Filled 100%\.$/.test(await text("#live")), "a finished game is read out: " + (await text("#live")));
}

// ---------------------------------------------------------------- the web app (docs/)
if (part === 7) {
console.log("The web app: addresses, Back, flags on demand, offline");
const { createServer } = await import("node:http");
const { readFile } = await import("node:fs/promises");
const DOCS = new URL("../docs/", import.meta.url);
const TYPES = { html: "text/html", js: "text/javascript", png: "image/png", webmanifest: "application/manifest+json" };
const asked = [];
const server = createServer(async (req, res) => {
  const p = new URL(req.url, "http://x").pathname.replace(/^\/app\//, "") || "index.html";
  asked.push(p);
  try { const b = await readFile(new URL(p, DOCS)); res.writeHead(200, { "content-type": TYPES[p.split(".").pop()] || "text/plain" }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/app/`;
// Chrome's own offer to install is noted, and kept back so the checks can stand in for it
await page.evaluateOnNewDocument(() => window.addEventListener("beforeinstallprompt", (e) => { if (e.isTrusted) { window.__installable = true; e.preventDefault(); e.stopImmediatePropagation(); } }));
await page.goto(URL0);
const first = asked.filter((p) => p.includes("flags")).length;
const head = await page.evaluate(async () => {
  const m = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
  const icon = document.querySelector('link[rel="apple-touch-icon"]').href;
  const im = await createImageBitmap(await (await fetch(icon)).blob());
  return { name: m.name, display: m.display, icons: await Promise.all(m.icons.map(async (i) => { const b = await createImageBitmap(await (await fetch(i.src)).blob()); return b.width + "x" + b.height === i.sizes; })), touch: im.width,
    bar: document.querySelector('meta[name="theme-color"]').content, bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() };
});
check(head.name === "Boredism" && head.display === "standalone" && head.icons.every(Boolean) && head.touch === 180, "it has a name, a 180 px icon and a full set of others for the Home Screen " + JSON.stringify(head));
check(head.bar === head.bg, "the status bar matches the page");
await page.click("#lookSwitch [data-look=slate]");
check(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content === getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()), "and follows Dark");
await page.click("#lookSwitch [data-look=paper]");
check(first === 0, "the page opens without waiting for the flags");
{
  // the link's own picture and description, and the pictures in the install box
  const og = await page.evaluate(async () => {
    const m = (p) => (document.querySelector(`meta[property="${p}"]`) || {}).content;
    const man = await (await fetch("manifest.webmanifest")).json(), size = async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()); return b.width + "x" + b.height; };
    return { title: m("og:title"), image: m("og:image"), size: await size("icons/" + m("og:image").split("/").pop()), shots: (await Promise.all(man.screenshots.map(async (s) => (await size(s.src)) === s.sizes))) };
  });
  check(og.title === "Boredism" && /^https:\/\/olivermonrose\.github\.io\/Boredism\/icons\/preview\.jpg$/.test(og.image) && og.size === "1200x630" && og.shots.length === 4 && og.shots.every(Boolean), "a link to it shows its name and picture " + JSON.stringify(og));
  // installing it
  const seen = () => page.evaluate(() => { const b = document.getElementById("installBar"), r = b.getBoundingClientRect(); return !b.hidden && r.top >= 0 && r.bottom <= innerHeight + 1; });
  check(await seen(), "the hosted copy offers to install it from the home screen");
  check(await page.waitForFunction(() => window.__installable, { timeout: 8000 }).then(() => true, () => false), "Chrome agrees it can be installed as an app");
  await page.click("#installBtn"); await sleep(500);
  const steps = await page.evaluate(() => ({ hash: location.hash, h1: document.getElementById("installTitle").textContent, n: document.querySelectorAll(".in-step").length, on: document.querySelector(".in-tabs [aria-pressed=true]").textContent }));
  check(steps.hash === "#install" && steps.h1 === "Put It On Your Computer." && steps.n === 2 && steps.on === "Computer", "without the browser's own box, it shows this computer's steps " + JSON.stringify(steps));
  await page.click('.in-tabs [data-tab="iphone"]');
  check(await page.evaluate(() => document.querySelectorAll(".in-step").length === 5 && document.getElementById("installTitle").textContent === "Put It On Your Phone."), "and the other devices' too");
  await page.click("#installBack"); await sleep(400);
  check(await page.evaluate(() => window.Boredism.place === "home"), "and goes back home");
  // a browser with its own box: one press opens it
  const asked1 = await page.evaluate(async () => {
    let n = 0; const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { n++; }; e.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(e); document.getElementById("installBtn").click();
    const stayed = window.Boredism.place === "home"; window.dispatchEvent(new Event("appinstalled"));
    return { n, held: e.defaultPrevented, stayed, gone: document.getElementById("installBar").hidden };
  });
  check(asked1.n === 1 && asked1.held && asked1.stayed && asked1.gone, "where the browser can ask, one press asks, and the button goes once it's in " + JSON.stringify(asked1));
  // on a phone it's in sight without scrolling; in the installed app it isn't there at all
  await page.setViewport({ width: 390, height: 664, isMobile: true, hasTouch: true }); await page.reload(); await sleep(700);
  const phone = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, last: Math.round(document.querySelector("#hubList .card:last-child").getBoundingClientRect().bottom), bar: Math.round(document.getElementById("installBar").getBoundingClientRect().top) }));
  check((await seen()) && phone.x <= 0 && phone.last <= phone.bar + 1, "on an iPhone in Safari the button and all five rows show without scrolling " + JSON.stringify(phone));
  const inside = await browser.newPage();
  await inside.evaluateOnNewDocument(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
  await inside.goto(URL0 + "#install"); await sleep(700);
  check(await inside.evaluate(() => document.getElementById("installBar").hidden && window.Boredism.place === "home"), "inside the installed app there's no install button, and its address leads home");
  await inside.close();
  await page.setViewport({ width: 1366, height: 900 }); await page.reload(); await sleep(500);
}
// addresses and Back
const at = () => page.evaluate(() => location.hash + "|" + window.Boredism.place + "|" + (window.Boredism.game.mode || ""));
await page.evaluate(() => window.Boredism.go("gameism")); await sleep(200);
await page.evaluate(() => window.Boredism.go("snake")); await sleep(200);
check((await at()) === "#snake|snake|", "each game has its own address: " + (await at()));
await page.goBack(); await sleep(400);
check((await at()) === "#gameism|gameism|", "Back leaves the game for its list: " + (await at()));
await page.goForward(); await sleep(400);
check((await at()) === "#snake|snake|", "and Forward returns to it");
await page.goto(URL0 + "#america-flags"); await page.reload(); await sleep(1200);
check((await at()) === "#america-flags|game|flag" && (await text("#gameTitle")) === "Flags" && (await page.evaluate(() => window.Boredism.quiz.id)) === "americanism", "a quiz opens from its own address: " + (await at()));
await page.click("#playBtn");
await page.waitForFunction(() => (document.getElementById("flagImg").src || "").startsWith("data:image/svg"), { timeout: 8000 });
check(true, "the flags arrive when they're needed");
const dupes = await page.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((e) => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i); });
check(!dupes.length, "no id is used twice " + dupes);
const clash = await page.evaluate(() => { const S = window.Boredism; return [...Object.keys(S.SHELVES), ...Object.keys(S.GAMES)].map((id) => (S.SHELVES[id] || S.GAMES[id]).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter((n) => document.getElementById(n)); });
check(!clash.length, "no address jumps to a part of the page " + clash);
// offline
await page.evaluate(() => navigator.serviceWorker.ready); await sleep(1500);
await page.evaluate(() => { window.Boredism.endGame("giveup"); });
server.closeAllConnections(); await new Promise((r) => server.close(r));
errors.length = 0;
await page.goto(URL0 + "#globe-flags"); await page.reload(); await sleep(1500);
check((await at()) === "#globe-flags|game|flag", "with no connection it still opens: " + (await at()));
await page.click("#playBtn");
await page.waitForFunction(() => (document.getElementById("flagImg").src || "").startsWith("data:image/svg"), { timeout: 8000 });
check(true, "flags included");
errors.splice(0, errors.length, ...errors.filter((e) => !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(e)));
}

check(errors.length === 0, "no JavaScript errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
