// Draws the app icons (src/icons/): the Boredism mark alone, black on white
// e-ink. Run it again only if the mark changes: npm run build:icons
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
await browser.close();
console.log("Wrote src/icons/");
