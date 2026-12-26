// A private copy of the game for comparing colour schemes: the usual page with
// a row of schemes under the header. Nothing here touches dist/ or docs/, so
// the public site keeps its look.
//
//   node tools/build-palettes.mjs OUT_DIR
//
// Each scheme is a page colour, an ink and seven hues; every other shade is
// mixed from those. The hues reach the canvases as --c1 to --c7 (hues() in
// src/js/arcade-kit.js). Without them, everything is drawn in ink, as always.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) throw new Error("say where to put it: node tools/build-palettes.mjs OUT_DIR");
const root = new URL("../", import.meta.url);

const grey = "#4a4a46";
//          tomato/first  second     third      fourth     fifth      sixth      seventh
export const PALETTES = {
  quiet:    { name: "Quiet",    look: "paper", bg: "#dedcd6", ink: "#3b3b38", accent: grey, hues: null, sea: "#dedcd6", land: "#ebe9e4" },
  garden:   { name: "Garden",   look: "paper", bg: "#dde6da", ink: "#283a30", accent: "#2f6b4f", hues: ["#a65a40", "#3f7d57", "#927020", "#3a7088", "#7c5a80", "#2f7a76", "#697530"], sea: "#c9dcdc", land: "#eef2e6" },
  harbor:   { name: "Harbor",   look: "paper", bg: "#dbe4ec", ink: "#24364b", accent: "#2c5c8c", hues: ["#8f6f22", "#38699c", "#a3643a", "#2f7a86", "#5c6c94", "#747426", "#4d7f9f"], sea: "#c3d6e6", land: "#efeedd" },
  confetti: { name: "Confetti", look: "paper", bg: "#e9e5ee", ink: "#352f47", accent: "#6148a0", hues: ["#bd4f4c", "#3673b0", "#b0651c", "#34835a", "#7a5cba", "#ad4c80", "#1f7f86"], sea: "#cfdcf0", land: "#f6f1e4" },
  dusk:     { name: "Dusk",     look: "slate", bg: "#262d39", ink: "#d3d9e1", accent: "#8db4da", hues: ["#d99a8c", "#8db4da", "#d8b57c", "#8cc2a0", "#b0a4d8", "#7dbfc0", "#c4c486"], sea: "#2b3a4c", land: "#4a5566" },
};

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
const light = (c) => rgb(c).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// Names and small numbers are written in the hues, so each is deepened, as
// little as it takes, until it reads clearly on the page (4.5 to 1).
const readable = (c, bg) => { let k = 0, d = c; while (contrast(d, bg) < 4.55) d = mix(c, "#000000", (k += 0.01)); return d; };

function css(id, p) {
  const { bg, ink, accent, sea, land } = p, h = p.hues && p.hues.map((c) => readable(c, bg)), dark = p.look === "slate";
  const at = `:root[data-palette="${id}"]`;
  const shade = h ? accent : ink; // what tints the page's quiet squares
  const found = h ? h[dark ? 3 : 1] : ink;
  const v = {
    bg, fg: ink, muted: mix(ink, bg, dark ? 0.3 : 0.2), faint: mix(ink, bg, 0.5), rule: mix(bg, ink, 0.17), "rule-strong": ink,
    wash: mix(bg, shade, 0.08), hi: mix(bg, shade, 0.2), "flash-bg": mix(bg, shade, 0.2),
    "mine-a": mix(bg, shade, 0.2), "mine-b": mix(bg, shade, 0.26), "mine-hover": mix(bg, shade, 0.12),
    accent, "grain-opacity": 0, low: h ? h[0] : dark ? "#ff7a70" : "#a63a33",
    // flat colour on the globe: no dot screens
    "globe-ocean": sea, "globe-dots": "none", "globe-land": land, "globe-neutral": mix(land, ink, 0.12), "globe-border": mix(land, ink, 0.45),
    "globe-found": found, "globe-found-border": mix(found, dark ? "#000000" : "#ffffff", 0.35),
    "globe-missed": h ? mix(land, h[0], 0.45) : mix(land, ink, 0.35), "globe-missed-dots": "none",
    "globe-hover": mix(land, accent, 0.2), "globe-hover-found": mix(found, ink, 0.3), "globe-selected": h ? h[2] : mix(land, ink, 0.5),
    "globe-select": ink, "globe-flash": h ? h[2] : mix(bg, ink, 0.5), "globe-outline": mix(ink, bg, 0.3),
    marker: ink, "marker-edge": land, "label-found": dark ? mix(bg, "#000000", 0.3) : "#ffffff", "label-found-halo": dark ? mix(ink, bg, 0.1) : ink,
    "label-missed": ink, "label-missed-halo": land,
    "chs-light": mix(bg, dark ? ink : "#ffffff", dark ? 0.4 : 0.35), "chs-dark": mix(bg, accent, dark ? 0.35 : 0.38),
    "cp-w": "#f4f2ec", "cp-w-line": dark ? "#1b2029" : ink, "cp-b": dark ? "#1b2029" : ink, "cp-b-line": "#e8e6e0",
    "pool-cloth": h ? mix(h[dark ? 5 : 3], bg, dark ? 0.62 : 0.45) : "#b4b2aa", "pool-cush": h ? mix(h[dark ? 5 : 3], bg, dark ? 0.72 : 0.3) : "#a3a199",
    "pool-rail": dark ? "#1b2029" : mix(ink, bg, 0.12), "pool-hole": dark ? "#12161d" : mix(ink, "#000000", 0.35), "pool-lip": mix(ink, bg, 0.5),
  };
  if (h) h.forEach((c, i) => { v["c" + (i + 1)] = c; });
  return `${at} {\n${Object.entries(v).map(([k, x]) => `  --${k}: ${x};`).join("\n")}\n}\n`;
}

const tiles = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
const tileHue = [4, 6, 2, 7, 3, 1, 5, 4, 2, 1, 5];
const shared = `
/* what's pressed or chosen, in the scheme's main colour */
[data-palette] :is(.ghost-btn.is-again, .ghost-btn.is-sure, .pegs-shoot, .ghost-btn[aria-pressed="true"], .link-size[aria-pressed="true"], .help-btn.on, .continent-filter button[aria-pressed="true"]) { background: var(--accent); color: var(--bg); border-color: var(--accent); }
[data-palette] :is(.ghost-btn, .link-sizes, .help-btn, .tet-pad-btn, .zoom-controls button, .limit, .continent-filter button) { border-color: var(--accent); }
[data-palette] .switch input:checked + .track { background: var(--accent); border-color: var(--accent); }
[data-palette] .board-edge, [data-palette] .pic-frame { outline-color: var(--faint); }
[data-palette] .us-globe { --globe-neutral: var(--rule); --globe-neutral-border: var(--rule); --globe-edge: var(--faint); }
[data-palette] .rc-cell.found { background: var(--accent); }
[data-palette] .hub-mark .hub-sea { fill: var(--globe-ocean); }
[data-palette] .hub-mark .cab-screen .cab-dots { fill: none; }
`;
const colourful = Object.keys(PALETTES).filter((id) => PALETTES[id].hues).map((id) => `[data-palette="${id}"]`).join(", ");
const hue = (n) => `var(--c${n})`;
const many = `
/* a hue for each part, where there are hues */
:is(${colourful}) {
  & #hubSquare, & .logo rect { stroke: ${hue(4)}; }
  & #hubTri { stroke: ${hue(1)}; }
  & .card:nth-child(7n+1) h2 { color: ${hue(4)}; }
  & .card:nth-child(7n+2) h2 { color: ${hue(1)}; }
  & .card:nth-child(7n+3) h2 { color: ${hue(2)}; }
  & .card:nth-child(7n+4) h2 { color: ${hue(5)}; }
  & .card:nth-child(7n+5) h2 { color: ${hue(3)}; }
  & .card:nth-child(7n+6) h2 { color: ${hue(6)}; }
  & .card:nth-child(7n+7) h2 { color: ${hue(7)}; }
  & .card:is(:hover, :focus-visible, :active) h2 { color: inherit; }
  & .hub-mark .cab-fill, & .hub-mark .cab-screen rect:not(.cab-dots) { fill: ${hue(1)}; }
  & .hub-mark .wd rect.wd-right { fill: ${hue(2)}; }
  & .hub-mark .wd rect.wd-moved { stroke: ${hue(3)}; }
  & .gs-tile.right, & .gs-key.right, & .ld-reached .gs-tile { background: ${hue(2)}; border-color: ${hue(2)}; }
  & .gs-tile.moved, & .gs-key.moved { border-color: ${hue(3)}; box-shadow: inset 0 0 0 3.5px ${hue(3)}; }
  & .hs-lines polyline { stroke: ${hue(1)}; opacity: .45; }
  & .hs-miss.got { background: ${hue(2)}; }
  & .pic-cell.on { background: ${hue(4)}; }
  & .flip-cell { border-color: ${hue(4)}; }
  & .flip-cell.on { background: ${hue(4)}; }
  & .echo-pad { color: var(--fg); }
${[1, 4, 3, 2].map((c, i) => `  & .echo-pad-${i} { background: color-mix(in srgb, ${hue(c)} 38%, var(--bg)); }\n  & .echo-pad-${i}.lit { background: ${hue(c)}; color: var(--bg); }`).join("\n")}
  & .hm-art .hm-part { stroke: ${hue(1)}; }
  & .rc-cell.found { background: ${hue(4)}; }
${tiles.map((v, i) => `  & .merge-tile[data-v="${v}"] .merge-face { border-color: ${hue(tileHue[i])}; ${v >= 128 ? `background: ${hue(tileHue[i])}` : v >= 16 ? `background: color-mix(in srgb, ${hue(tileHue[i])} 22%, var(--bg))` : ""}; }`).join("\n")}
}
`;
const bar = `
/* the row of schemes */
.look-switch { display: none !important; }
.pal-row { max-width: 1280px; margin: 0 auto; padding: 12px 32px 0; }
.pal-row div { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; max-width: 520px; }
.pal-row button { height: 48px; padding: 0; border: 1.5px solid transparent; border-radius: 6px; background: none; color: var(--fg); font-size: 12px; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; }
.pal-row button[aria-pressed="true"] { border-color: var(--fg); font-weight: 700; }
.pal-row i { display: flex; gap: 2px; } .pal-row b { width: 10px; height: 10px; border-radius: 50%; }
@media (max-width: 760px) { .pal-row { padding: 10px 16px 0; } }
`;
const dots = (list) => `<i aria-hidden="true">${list.map((c) => `<b style="background:${c}"></b>`).join("")}</i>`;
const buttons = [`<button type="button" data-pal="" data-in="paper">${dots(["#1c1c1a", "#84827c", "#cdcbc3"])}Original</button>`]
  .concat(Object.entries(PALETTES).map(([id, p]) => `<button type="button" data-pal="${id}" data-in="${p.look}">${dots(p.hues ? p.hues.slice(0, 4) : [p.ink, "#8f8e89", "#c5c3bc"])}${p.name}</button>`)).join("");
const script = `
(function () {
  var row = document.querySelector(".pal-row"), html = document.documentElement;
  function pick(id) {
    var b = row.querySelector('[data-pal="' + id + '"]') || row.querySelector('[data-pal="garden"]');
    id = b.getAttribute("data-pal");
    if (id) html.setAttribute("data-palette", id); else html.removeAttribute("data-palette");
    row.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
    document.querySelector('#lookSwitch [data-look="' + b.getAttribute("data-in") + '"]').click(); // redraws every board
    try { localStorage.setItem("boredism-colours", id || "original"); } catch (e) {}
  }
  row.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) pick(b.getAttribute("data-pal")); });
  var was = null;
  try { was = localStorage.getItem("boredism-colours"); } catch (e) {}
  pick(was === "original" ? "" : was || "garden");
})();
`;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error("not in the page: " + a); return s.replace(a, () => b); };
let page = readFileSync(new URL("dist/page/index.html", root), "utf8");
page = page.replace(/<title>[^<]*<\/title>/, () => `<title>Boredism colour samples</title>
  <meta name="claude:search" content="A set of small games, puzzles and quizzes, shown in six colour schemes. A row of buttons under the header switches the colours of every screen, to compare which is easiest on the eyes.">`);
page = swap(page, "</head>", `<style>${Object.entries(PALETTES).map(([id, p]) => css(id, p)).join("")}${shared}${many}${bar}</style>\n</head>`);
page = swap(page, "</header>", `</header>\n  <nav class="pal-row" aria-label="Colour scheme"><div>${buttons}</div></nav>`);
page = swap(page, "</body>", `<script>${script}</script>\n</body>`);
mkdirSync(out + "/data", { recursive: true });
writeFileSync(out + "/index.html", page);
cpSync(new URL("dist/page/data/flags.js", root), out + "/data/flags.js");
console.log("wrote " + out);
