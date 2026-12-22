// Draws the app icons (src/icons/): the Boredism mark alone, black on white
// e-ink, and the pictures that go with a link. Run it again only if the mark changes: npm run build:icons
import puppeteer from "puppeteer";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const out = (f) => fileURLToPath(new URL("../src/icons/" + f, import.meta.url));
mkdirSync(fileURLToPath(new URL("../src/icons/", import.meta.url)), { recursive: true });
const PAPER = "#faf9f5", INK = "#1a1a18";

// fill: how much of the icon the mark's square takes up
const page = (size, fill) => {
  const s = size * fill, at = (size - s) / 2, line = 1.42, thin = 0.98; // in the mark's 24 units
  // the grain is drawn at the icon's own pixels, so it stays fine at every size
  const grain = (id, r, a) => `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${Math.min(0.9, 460 / size)}" numOctaves="3" seed="7"/><feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${r} 0 0 0 0 ${r} 0 0 0 -2.2 ${a}"/></filter>`;
  return `<!DOCTYPE html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" style="display:block">
  <defs>${grain("dark", 0.1, 1.25)}${grain("light", 0.95, 1.2)}</defs>
  <rect width="100%" height="100%" fill="${PAPER}"/>
  <svg x="${at}" y="${at}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${INK}" stroke-width="${line}">
    <rect x="${line / 2}" y="${line / 2}" width="${24 - line}" height="${24 - line}"/>
    <path d="M12 ${line / 2} ${24 - line / 2} ${24 - line / 2}H${line / 2}Z" stroke-linejoin="round"/>
    ${(() => {
      // the globe touches all three sides of the triangle
      const w = 24 - line, h = w, side = Math.hypot(w / 2, h), r = (w * h) / (w + 2 * side), cy = 24 - line / 2 - r, k = r * 0.405;
      return `<circle cx="12" cy="${cy}" r="${r}"/><path d="M12 ${cy - r}c${-k} ${r * 0.324} ${-k} ${r * 1.676} 0 ${2 * r}M12 ${cy - r}c${k} ${r * 0.324} ${k} ${r * 1.676} 0 ${2 * r}M${12 - r} ${cy}h${2 * r}" stroke-width="${thin}"/>`;
    })()}
  </svg>
  <rect width="100%" height="100%" filter="url(#dark)" opacity=".3"/>
  <rect width="100%" height="100%" filter="url(#light)" opacity=".1"/>
</svg></body>`;
};

const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
const tab = await browser.newPage();
for (const [file, size, fill] of [["icon-1024.png", 1024, 0.64], ["icon-512.png", 512, 0.64], ["icon-192.png", 192, 0.64], ["icon-180.png", 180, 0.64], ["icon-maskable-512.png", 512, 0.5]]) {
  await tab.setViewport({ width: size, height: size });
  await tab.setContent(page(size, fill));
  await tab.screenshot({ path: out(file) });
}

// what a link to it looks like in a message, and the pictures in Android's
// and Chrome's install box: taken from the built game (npm run build first)
const GAME = new URL("../dist/boredism.html", import.meta.url).href;
const shot = async (file, view, look, hash, setUp) => {
  await tab.setViewport(view);
  await tab.goto("about:blank");
  await tab.goto(GAME + hash);
  await tab.evaluate((l) => document.querySelector(`#lookSwitch [data-look=${l}]`).click(), look);
  await new Promise((r) => setTimeout(r, 1200));
  if (setUp) await tab.evaluate(setUp);
  await new Promise((r) => setTimeout(r, 900));
  await tab.screenshot({ path: out(file), type: "jpeg", quality: 82 });
};
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
await shot("preview.jpg", { width: 1200, height: 630 }, "paper", "", () => {
  const mark = document.getElementById("hubMark").cloneNode(true);
  mark.removeAttribute("id"); mark.style.cssText = "width:390px;height:390px;margin:0;display:block";
  const name = Object.assign(document.createElement("h1"), { textContent: "Boredism" });
  name.style.cssText = "margin:0;font-size:132px;font-weight:700;letter-spacing:-.05em;line-height:1";
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;z-index:9;background:var(--bg);display:flex;align-items:center;justify-content:center;gap:64px";
  box.append(mark, name);
  document.body.append(box);
});
await shot("shot-home.jpg", PHONE, "paper", "");
await shot("shot-globe.jpg", PHONE, "paper", "#globe");
await shot("shot-pegs.jpg", PHONE, "slate", "#pegs");
await shot("shot-wide.jpg", { width: 1280, height: 800, deviceScaleFactor: 1 }, "paper", "");
await browser.close();
console.log("Wrote src/icons/");
