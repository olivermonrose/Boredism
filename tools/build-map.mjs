// Builds src/data/map.js: projected, high-detail SVG paths for all 197
// countries plus neutral territories, label points and bounding boxes.
//
// Source: Natural Earth 1:10m admin-0 countries (public domain), via the
// world-atlas package. Simplified with mapshaper, projected with d3-geo.
//
//   node tools/build-map.mjs [simplifyPercent]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { geoArea, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature, neighbors } from "topojson-client";
import polylabel from "polylabel";

const require = createRequire(import.meta.url);
const COUNTRIES = require("../src/data/countries.js");

const SIMPLIFY = process.argv[2] || "20";
const WIDTH = 2000;
const DIGITS = 2;

mkdirSync("build", { recursive: true });
const simpPath = `build/countries-10m-simplified-${SIMPLIFY}.json`;
execFileSync(
  "npx",
  [
    "mapshaper",
    "-i", "node_modules/world-atlas/countries-10m.json",
    "-simplify", `${SIMPLIFY}%`, "keep-shapes",
    "-o", simpPath, "format=topojson",
  ],
  { stdio: "inherit" }
);

const topo = JSON.parse(readFileSync(simpPath, "utf8"));
const objName = Object.keys(topo.objects)[0];
const fc = feature(topo, topo.objects[objName]);

// Simplification can drop the very smallest shapes (Vatican City).
// Put back the original high-detail geometry for any feature that vanished.
const origTopo = JSON.parse(readFileSync("node_modules/world-atlas/countries-10m.json", "utf8"));
const orig = feature(origTopo, origTopo.objects.countries);
const origByName = new Map(orig.features.map((f) => [f.properties.name, f]));
for (const f of fc.features) {
  if (!f.geometry) {
    f.geometry = origByName.get(f.properties.name).geometry;
    console.log("Restored original shape for", f.properties.name);
  }
}

// Simplification can flip the winding of a small ring, which makes d3 read
// it as "the whole globe except this shape". Turn any such polygon back.
let flipped = [];
for (const f of fc.features) {
  const g = f.geometry;
  if (!g) continue;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  for (const poly of polys) {
    if (geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI) {
      for (const ring of poly) ring.reverse();
      flipped.push(f.properties.name);
    }
  }
}
if (flipped.length) console.log("Fixed winding for:", [...new Set(flipped)].join(", "));

// Drop Antarctica: none of the 197 are there and it wastes half the map.
fc.features = fc.features.filter((f) => f.properties.name !== "Antarctica");

// Natural Earth name -> our country id
const neToId = new Map();
for (const c of COUNTRIES) {
  for (const n of c.ne || [c.name]) neToId.set(n, c.id);
}

// Centre on 10.7°E so the map edge falls in the Bering Strait / open
// Pacific, keeping Samoa, Tonga, Fiji and Tuvalu together on the right.
const projection = geoNaturalEarth1().rotate([-10.7, 0]).precision(0.05);
projection.fitWidth(WIDTH, fc);
const path = geoPath(projection).digits(DIGITS);
// Extra precision for the smallest countries so they keep their shape at full zoom.
const finePath = geoPath(projection).digits(DIGITS + 1);
const bounds = path.bounds(fc);
const top = Math.floor(bounds[0][1]) - 10;
const height = Math.ceil(bounds[1][1] - top) + 10;
projection.translate([projection.translate()[0], projection.translate()[1] - top]);

const groups = new Map(); // id -> [features]
const neutral = [];
const unmatched = [];
for (const f of fc.features) {
  const id = neToId.get(f.properties.name);
  if (id) {
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(f);
  } else {
    neutral.push(f);
    unmatched.push(f.properties.name);
  }
}

const missing = COUNTRIES.filter((c) => !groups.has(c.id)).map((c) => c.id);
if (missing.length) {
  console.error("Countries missing from map data:", missing);
  process.exit(1);
}

// Parse an SVG path made of M/L/Z commands into rings of [x, y].
function rings(d) {
  const out = [];
  let cur = null;
  const re = /([MLZ])([^MLZ]*)/g;
  let m;
  while ((m = re.exec(d))) {
    if (m[1] === "M") {
      cur = [];
      out.push(cur);
    }
    if (m[1] === "Z") continue;
    const [x, y] = m[2].split(",").map(Number);
    cur.push([x, y]);
  }
  return out;
}
const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  }
  return Math.abs(a / 2);
};

// Land neighbours, from the full-detail data so no shared border is lost.
const origGeoms = origTopo.objects.countries.geometries;
const origNb = neighbors(origGeoms);
const nbSets = new Map(COUNTRIES.map((c) => [c.id, new Set()]));
origGeoms.forEach((g, i) => {
  const a = neToId.get(g.properties.name);
  if (!a) return;
  for (const j of origNb[i]) {
    const b = neToId.get(origGeoms[j].properties.name);
    if (b && b !== a) nbSets.get(a).add(b);
  }
});

const r2 = (v) => Math.round(v * 100) / 100;
const countries = {};
for (const c of COUNTRIES) {
  const feats = groups.get(c.id);
  let d = feats.map((f) => path(f)).filter(Boolean).join("");
  const roughBox = path.bounds({ type: "FeatureCollection", features: feats });
  if (Math.max(roughBox[1][0] - roughBox[0][0], roughBox[1][1] - roughBox[0][1]) < 2) {
    d = feats.map((f) => finePath(f)).filter(Boolean).join("");
  }
  const rs = rings(d);
  let best = rs[0];
  let total = 0;
  for (const r of rs) {
    const a = ringArea(r);
    total += a;
    if (a > ringArea(best)) best = r;
  }
  let lx, ly;
  if (c.label) {
    [lx, ly] = projection(c.label);
  } else {
    if (!best || !best.length) { console.error("No rings for", c.id, d.slice(0, 200)); process.exit(1); }
    const p = polylabel([best], 0.05);
    [lx, ly] = p;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rs) for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  // Bounding box of the main shape, used to zoom to a country.
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const [x, y] of best) {
    if (x < bx0) bx0 = x;
    if (y < by0) by0 = y;
    if (x > bx1) bx1 = x;
    if (y > by1) by1 = y;
  }
  const mainSize = Math.max(bx1 - bx0, by1 - by0);
  countries[c.id] = {
    d,
    lx: r2(lx),
    ly: r2(ly),
    box: [r2(x0), r2(y0), r2(x1), r2(y1)],
    main: [r2(bx0), r2(by0), r2(bx1), r2(by1)],
    area: r2(total),
    tiny: mainSize < 7 ? 1 : 0,
    nb: [...nbSets.get(c.id)].sort(),
    geo: projection.invert([lx, ly]).map(r2),
  };
}

const neutralD = neutral.map((f) => path(f)).filter(Boolean).join("");
const sphereD = path({ type: "Sphere" });

const out = {
  width: WIDTH,
  height,
  source: "Natural Earth 1:10m admin-0 (public domain) via world-atlas, simplified " + SIMPLIFY + "%",
  sphere: sphereD,
  neutral: neutralD,
  countries,
};

const js =
  "/* Generated by tools/build-map.mjs. Do not edit by hand. */\n" +
  "(function (root) {\n  var MAP = " + JSON.stringify(out) + ";\n" +
  "  if (typeof module !== \"undefined\" && module.exports) module.exports = MAP;\n" +
  "  else root.GEO_MAP = MAP;\n" +
  "})(typeof window !== \"undefined\" ? window : this);\n";
writeFileSync("src/data/map.js", js);

const tiny = Object.entries(countries).filter(([, v]) => v.tiny).map(([k]) => k);
console.log(`Map ${WIDTH}x${height}, ${(js.length / 1024).toFixed(0)} KB`);
console.log(`Tiny (ringed) countries: ${tiny.length}: ${tiny.join(" ")}`);
console.log(`Neutral territories: ${unmatched.length}: ${unmatched.join(", ")}`);
