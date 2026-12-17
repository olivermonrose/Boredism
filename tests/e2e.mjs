// End-to-end checks of the built game (dist/geographism.html) in headless
// Chrome, following the requirements checklist.
//
//   npm run build && npm run test:e2e
//
// Screenshots go to scratch/shots/ for a visual check.
import puppeteer from "puppeteer";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../dist/geographism.html", import.meta.url));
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
const found = () => page.evaluate(() => Array.from(window.Geographism.game.found));
async function typeSlow(s, delay = 35) {
  await page.type("#answer", s, { delay });
}
async function clearBox() {
  await page.$eval("#answer", (e) => { e.value = ""; e.dispatchEvent(new Event("input")); });
}
async function play(mode, opts = {}) {
  await page.click(`.card[data-mode="${mode}"]`);
  await page.waitForSelector("#playBtn", { visible: true });
  if (opts.stopwatch) await page.click('input[name="timerType"][value="stopwatch"]');
  if (opts.min !== undefined) {
    await page.$eval("#limitMin", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, String(opts.min));
    await page.$eval("#limitSec", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, String(opts.sec || 0));
  }
  await page.click("#playBtn");
  await page.waitForSelector("#answer", { visible: true });
}

// ---------------------------------------------------------------- menu
console.log("Menu");
await fresh();
check((await page.$$(".card[data-mode]")).length === 3, "menu shows three modes");
check(!(await page.content()).toLowerCase().includes("coming soon"), "no 'coming soon'");
check((await page.content()).indexOf("Sporcle") === -1, "no Sporcle branding in the page");
check(!(await page.evaluate(() => document.body.innerText)).includes("193 UN"), "no note under the menu cards");
await page.screenshot({ path: SHOTS + "01-menu.png" });

// ---------------------------------------------------------------- map mode
console.log("World Map: start screen and typing");
await page.click('.card[data-mode="map"]');
check(await visible("#playBtn"), "Play button shown before starting");
check((await val("#limitMin")) === "15" && (await val("#limitSec")) === "00", "time limit defaults to 15:00");
check((await text("#timer")) === "15:00", "timer shows 15:00 before start");
check(await visible("#mapBoard svg"), "map is visible before starting");
check((await page.$$(".marker")).length === 197, "197 country markers");
await page.screenshot({ path: SHOTS + "02-map-ready.png" });
await page.click("#playBtn");
check(await page.evaluate(() => document.activeElement.id === "answer"), "answer box is focused on start");
check((await text('label[for="answer"]')) === "Answer:", "box is labelled 'Answer:'");
// The page must stay readable when the host app is in dark mode.
const inputColors = await page.evaluate(() => {
  const root = document.documentElement;
  root.setAttribute("data-theme", "dark");
  root.style.colorScheme = "dark";
  const out = ["answer", "limitMin"].map((id) => {
    const cs = getComputedStyle(document.getElementById(id));
    return [cs.color, cs.backgroundColor];
  });
  root.removeAttribute("data-theme");
  root.style.colorScheme = "";
  return out;
});
check(inputColors.every(([c, b]) => c !== b && c === "rgb(20, 33, 61)"), "typed text stays dark on white in dark mode: " + JSON.stringify(inputColors));
check((await text("#score")) === "0/197", "score starts at 0/197");

await typeSlow("france");
check((await val("#answer")) === "", "box clears on a correct answer");
check((await text("#score")) === "1/197", "score goes to 1/197");
check(await page.$eval('path.country[data-id="FRA"]', (e) => e.classList.contains("found")), "France fills green");
check(await page.$eval('path.country[data-id="FRA"]', (e) => e.classList.contains("flash") && getComputedStyle(e).fill === "rgb(246, 224, 94)"), "France flashes yellow first");
await sleep(1700);
check(await page.$eval('path.country[data-id="FRA"]', (e) => getComputedStyle(e).fill === "rgb(143, 209, 138)"), "then settles to green");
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
await page.click("#resumeBtn");
check(!(await visible("#pauseOverlay")), "resume shows the board again");
const before = await page.evaluate(() => window.Geographism.game.addedMin);
await page.click("#addMinute");
check((await page.evaluate(() => window.Geographism.game.addedMin)) === before + 1, "+1:00 adds a minute");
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
  const v = window.Geographism.mapView;
  const c = window.GEO_MAP.countries.CAF;
  const s = v.scale();
  v.zoomAt(c.lx * s + v.tx, c.ly * s + v.ty, 10);
});
await sleep(200);
const labelsZoomed = await page.evaluate(() => Array.from(document.querySelectorAll(".label")).filter((g) => g.style.display !== "none").map((g) => g.textContent));
check(labelsZoomed.includes("Central African Republic"), "zoomed in: full label 'Central African Republic'");
await page.screenshot({ path: SHOTS + "04-map-zoomed.png" });
// wheel zoom
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(300);
const box = await page.$eval("#mapBoard", (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
await page.mouse.move(box.x + box.w * 0.53, box.y + box.h * 0.38);
for (let i = 0; i < 8; i++) await page.mouse.wheel({ deltaY: -200 });
await sleep(150);
check((await page.evaluate(() => window.Geographism.mapView.k)) > 3, "mouse wheel zooms in");
const tx0 = await page.evaluate(() => window.Geographism.mapView.tx);
await page.mouse.down();
await page.mouse.move(box.x + box.w * 0.53 + 120, box.y + box.h * 0.38 + 40, { steps: 6 });
await page.mouse.up();
check((await page.evaluate(() => window.Geographism.mapView.tx)) !== tx0, "drag pans the map");
check(await page.evaluate(() => document.activeElement.id === "answer"), "answer box keeps focus after panning");
// perf: time 30 zoom steps
const ms = await page.evaluate(async () => {
  const v = window.Geographism.mapView;
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) { v.zoomAt(v.cw / 2, v.ch / 2, i < 15 ? 1.15 : 1 / 1.15); v.render(); await new Promise((r) => requestAnimationFrame(r)); }
  return (performance.now() - t0) / 30;
});
console.log(`  info average frame while zooming: ${ms.toFixed(1)} ms`);
// Microstates at full zoom: San Marino is big enough to see and click,
// Vatican City gets a ring + marker so it can still be found and clicked.
const micro = await page.evaluate(() => {
  const v = window.Geographism.mapView;
  const c = window.GEO_MAP.countries.SMR;
  v.zoomAt(v.cw / 2, v.ch / 2, 1000);
  v.tx = v.cw / 2 - c.lx * v.scale(); v.ty = v.ch / 2 - c.ly * v.scale(); v.clamp(); v.render();
  const r = document.querySelector('path.country[data-id="SMR"]').getBoundingClientRect();
  const vc = window.GEO_MAP.countries.VAT;
  v.tx = v.cw / 2 - vc.lx * v.scale(); v.ty = v.ch / 2 - vc.ly * v.scale(); v.clamp(); v.render();
  const ring = document.querySelector('circle.ring[data-id="VAT"]');
  return { k: v.k, smr: Math.max(r.width, r.height), vatRing: ring.style.display !== "none" };
});
check(micro.k === 300, "zoom stops at 300x");
check(micro.smr > 20, `San Marino is ${micro.smr.toFixed(0)}px across at full zoom`);
check(micro.vatRing, "Vatican City has a ring and marker at full zoom");
await page.screenshot({ path: SHOTS + "05-vatican.png" });
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(300);

await page.click("#toggleLabels + .track");
await sleep(100);
check((await page.evaluate(() => Array.from(document.querySelectorAll(".label")).every((g) => g.style.display === "none"))), "Answer labels switch hides labels");
await page.click("#toggleLabels + .track");
await page.click("#toggleLocations + .track");
await sleep(100);
check((await page.evaluate(() => Array.from(document.querySelectorAll(".marker")).every((g) => g.style.display === "none"))), "Answer locations switch hides markers");
await page.click("#toggleLocations + .track");

console.log("World Map: give up");
const nFound = (await found()).length;
await page.click("#giveUp");
check(await visible("#endPanel"), "end screen appears");
check(!(await visible("#answer")), "answer box disappears at the end");
check((await text("#endPct")) === `You got ${Math.floor((nFound / 197) * 100)}%`, "end screen shows the percentage");
check((await page.$$("path.country.missed")).length === 197 - nFound, "every missed country is filled red");
check((await text("#endBest")).includes("added minutes"), "run with +1:00 doesn't count as a best");
await page.screenshot({ path: SHOTS + "06-map-end.png" });

console.log("Timer options");
await page.click("#replayBtn");
check((await text("#score")) === "0/197" && (await page.$$("path.country.found")).length === 0, "Play again resets the board");
await page.click("#backToMenu");
await play("map", { min: 0, sec: 3 });
check((await text("#timer")) === "0:03", "custom time limit 0:03");
await sleep(3600);
check(await visible("#endPanel"), "game ends at 0:00");
check((await text("#endMsg")).startsWith("Time's up"), "end message says time's up");
await page.click("#backToMenu");
await play("map", { stopwatch: true });
check(!(await visible("#addMinute")), "+1:00 hidden in stopwatch mode");
await sleep(2200);
check(tsec(await text("#timer")) >= 2, "stopwatch counts up");
check((await text("#timerLabel")) === "Stopwatch", "timer label says Stopwatch");
await page.click("#giveUp");
await page.click("#backToMenu");
await page.click('.card[data-mode="map"]');
check(await page.$eval('input[name="timerType"][value="stopwatch"]', (e) => e.checked), "timer choice is remembered");
await page.click('input[name="timerType"][value="countdown"]');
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
await page.screenshot({ path: SHOTS + "07-list-playing.png" });
await page.click("#giveUp");
check((await page.$$(".slot.missed")).length === 195, "missed names are revealed in the list");
await page.screenshot({ path: SHOTS + "08-list-end.png" });
await page.click("#endMenuBtn");

// ---------------------------------------------------------------- click mode
console.log("Click & Name mode");
await page.click('.card[data-mode="click"]');
await page.waitForSelector("#playBtn", { visible: true });
check((await val("#limitMin")) === "20" && (await text("#timer")) === "20:00", "Click & Name defaults to 20:00");
await page.click("#playBtn");
await page.waitForSelector("#answer", { visible: true });
const sel = () => page.evaluate(() => window.Geographism.mapView.selected);
const first = await sel();
check(!!first, "a random country is selected at the start");
check(await page.$eval("path.selection", (e) => e.getAttribute("d").length > 20), "the selected country is outlined");
check(await page.$eval(".pulse", (e) => e.style.display !== "none"), "a pulsing ring marks the selected country");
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
const near = (anchor, exclude) => page.evaluate((a, x) => window.Geographism.unfoundNear(a, x), anchor, exclude);
check((await near(first)).includes(second), "the next country borders the last one, or borders one of its neighbours");
await page.keyboard.press("Escape");
const third = await sel();
check(!!third && third !== second, "Esc skips to a different random country");
check((await near(second, second)).includes(third), "Esc also skips to a nearby country");
// A run of answers should move around the map in small steps.
const steps = await page.evaluate(async () => {
  const G = window.Geographism;
  const M = window.GEO_MAP.countries;
  const N = (id) => window.GEO_COUNTRIES.find((c) => c.id === id).name;
  const box = document.getElementById("answer");
  const out = [];
  for (let i = 0; i < 25; i++) {
    const from = G.mapView.selected;
    const pool = G.unfoundNear(from);
    const twoHop = new Set(M[from].nb.concat(...M[from].nb.map((n) => M[n].nb)));
    box.value = N(from);
    box.dispatchEvent(new Event("input"));
    const to = G.mapView.selected;
    const r = Math.PI / 180, a = M[from].geo, b = M[to].geo;
    const km = 6371 * Math.acos(Math.min(1, Math.sin(a[1] * r) * Math.sin(b[1] * r) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r)));
    out.push({ from, to, ok: pool.includes(to), hop: twoHop.has(to), km: Math.round(km) });
  }
  return out;
});
console.log("    " + steps.map((s) => s.from + ">" + s.to + (s.hop ? "" : "*") + " " + s.km + "km").join(", "));
check(steps.every((s) => s.ok), "25 answers in a row: every next country was picked from the nearby pool");
check(steps.filter((s) => s.hop).length >= 15, "most steps go to a neighbour or a neighbour's neighbour (" + steps.filter((s) => s.hop).length + "/25)");
async function clickCountry(id, exact) {
  const pt = await page.evaluate((id) => {
    const v = window.Geographism.mapView;
    const c = window.GEO_MAP.countries[id];
    const r = v.svg.getBoundingClientRect();
    const s = v.scale();
    return { x: r.left + c.lx * s + v.tx, y: r.top + c.ly * s + v.ty };
  }, id);
  await page.mouse.click(pt.x + (exact ? 0 : 12), pt.y + (exact ? 0 : 6));
}
await page.click('#mapBoard .zoom-controls [data-z="reset"]');
await sleep(300);
const pick = (await found()).includes("BRA") || third === "BRA" ? "AUS" : "BRA";
await clickCountry(pick);
check((await sel()) === pick, "clicking a country selects it");
await typeSlow(pick === "BRA" ? "brazil" : "australia");
check((await found()).includes(pick), "the clicked country's name counts");
const after = await sel();
check(!!after && !(await found()).includes(after), "after a clicked country, a random one is highlighted");
await clickCountry(pick);
check(await visible(".map-toast"), "clicking a found country shows its name");
check((await sel()) === after, "clicking a found country keeps the current selection");
// tiny country via its marker
await page.evaluate(() => {
  const v = window.Geographism.mapView;
  const c = window.GEO_MAP.countries.TUV;
  v.k = 6; v.tx = v.cw / 2 - c.lx * v.scale(); v.ty = v.ch / 2 - c.ly * v.scale(); v.clamp(); v.render();
});
if (!(await found()).includes("TUV")) {
  await clickCountry("TUV", true);
  check((await sel()) === "TUV", "tiny Tuvalu can be selected by its marker");
  await page.screenshot({ path: SHOTS + "09-click-selected.png" });
  await typeSlow("tuvalu");
  check((await found()).includes("TUV"), "Tuvalu counts");
}
// auto-selection pans to a country that is off screen
const panned = await page.evaluate(async () => {
  const v = window.Geographism.mapView;
  window.Geographism.selectRandom();
  await new Promise((r) => setTimeout(r, 400));
  const c = window.GEO_MAP.countries[v.selected];
  const s = v.scale();
  const x = c.lx * s + v.tx, y = c.ly * s + v.ty;
  return x > 0 && x < v.cw && y > 0 && y < v.ch;
});
check(panned, "the map moves to show a highlighted country that was off screen");
// first country differs between games
const firsts = new Set();
for (let i = 0; i < 4; i++) {
  await page.click("#giveUp");
  await page.click("#replayBtn");
  await page.click("#playBtn");
  firsts.add(await sel());
}
check(firsts.size > 1, "the first country is random each game");
await page.click("#giveUp");
await page.click("#endMenuBtn");

// ---------------------------------------------------------------- full game
console.log("Full game and personal best");
await play("map");
const names = await page.evaluate(() => window.GEO_COUNTRIES.map((c) => c.name));
for (const n of names) {
  await page.$eval("#answer", (e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, n);
  if (await page.evaluate(() => !!window.Geographism.game.pending)) await sleep(380);
}
await sleep(500);
check(await visible("#endPanel"), "naming all 197 ends the game");
check((await text("#endPct")) === "You got 100%", "100% at the end");
check((await text("#endBest")) === "New personal best!", "personal best saved");
await page.screenshot({ path: SHOTS + "10-perfect.png" });
await page.click("#endMenuBtn");
check((await text('[data-best="map"]')).startsWith("Personal best: 197/197"), "menu shows the personal best");

check(errors.length === 0, "no JavaScript errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
