// Builds src/data/usgeo.js: the outlines (longitude/latitude, as TopoJSON)
// of the 50 U.S. states for Americanism., at two levels of detail, plus each
// state's label point, size, area and land neighbours, in the same shape as
// src/data/globe.js so the same globe can draw them.
//
// Source: U.S. Census Bureau cartographic boundaries, 2017 (public domain),
// via the us-atlas package (states-10m.json). The low detail copy is
// simplified with mapshaper.
//
// Also the Great Lakes and Lake of the Woods from Natural Earth 1:10m lakes
// (public domain). The world map draws these lakes as land, but the state
// outlines leave them open, so the U.S. globe draws them as water on top of
// Canada to match. Downloaded to build/ne/ the first time.
//
//   node tools/build-states.mjs [loPercent]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { geoArea, geoAzimuthalEquidistant, geoContains, geoDistance } from "d3-geo";
import { feature, neighbors } from "topojson-client";
import { topology } from "topojson-server";
import polylabel from "polylabel";

const require = createRequire(import.meta.url);
const STATES = require("../src/data/states.js");

const LO = process.argv[2] || "30";
const SOURCE = "node_modules/us-atlas/states-10m.json";
const LAKES_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_lakes.geojson";
const LAKES_FILE = "build/ne/ne_10m_lakes.geojson";
const LAKES = ["Lake Superior", "Lake Michigan", "Lake Huron", "Lake Erie", "Lake Ontario", "Lake of the Woods"];
// the same simplification as the world's outlines (tools/build-map.mjs)
const LAKES_HI = "20";
const LAKES_LO = "3";
const DEG = 180 / Math.PI;

mkdirSync("build/ne", { recursive: true });
if (!existsSync(LAKES_FILE)) {
  const res = await fetch(LAKES_URL);
  if (!res.ok) throw new Error(`lakes download failed: ${res.status}`);
  writeFileSync(LAKES_FILE, Buffer.from(await res.arrayBuffer()));
}
const srcTopo = JSON.parse(readFileSync(SOURCE, "utf8"));
const fipsToId = new Map(STATES.map((s) => [s.fips, s.id]));
const keep = (g) => fipsToId.has(g.id);
srcTopo.objects.states.geometries = srcTopo.objects.states.geometries.filter(keep);

function polygonsOf(g) {
  if (!g) return [];
  return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
}

function asFeatures(topo, key) {
  return feature(topo, topo.objects[key]).features
    .filter((f) => fipsToId.has(f.id))
    .map((f) => ({ type: "Feature", id: fipsToId.get(f.id), properties: {}, geometry: f.geometry }));
}

const hi = { type: "FeatureCollection", features: asFeatures(srcTopo, "states") };

// Low detail, for the small menu globe and the map-to-globe transition.
writeFileSync("build/states-50.json", JSON.stringify(srcTopo));
const loFile = `build/states-50-${LO}.json`;
execFileSync("npx", ["mapshaper", "-i", "build/states-50.json", "-simplify", `${LO}%`, "keep-shapes", "-o", loFile, "format=topojson"], { stdio: "inherit" });
const loTopo = JSON.parse(readFileSync(loFile, "utf8"));
const lo = { type: "FeatureCollection", features: asFeatures(loTopo, Object.keys(loTopo.objects).find((k) => k === "states") || Object.keys(loTopo.objects)[0]) };
if (lo.features.length !== 50 || hi.features.length !== 50) throw new Error(`expected 50 states, got hi ${hi.features.length} lo ${lo.features.length}`);

// Rings the wrong way round read as "everything except this shape" to d3.
for (const fc of [hi, lo]) {
  for (const f of fc.features) {
    for (const poly of polygonsOf(f.geometry)) {
      if (geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI) for (const ring of poly) ring.reverse();
    }
  }
}

function centreOf(ring) {
  let x = 0, y = 0, z = 0;
  for (const [lon, lat] of ring) {
    const l = lon / DEG, p = lat / DEG;
    x += Math.cos(p) * Math.cos(l);
    y += Math.cos(p) * Math.sin(l);
    z += Math.sin(p);
  }
  return [Math.atan2(y, x) * DEG, Math.atan2(z, Math.hypot(x, y)) * DEG];
}
const r3 = (v) => Math.round(v * 1000) / 1000;

// --- land neighbours (shared borders in the source topology)
const geoms = srcTopo.objects.states.geometries;
const nb = neighbors(geoms);
const nbSets = new Map(STATES.map((s) => [s.id, new Set()]));
geoms.forEach((g, i) => {
  for (const j of nb[i]) nbSets.get(fipsToId.get(g.id)).add(fipsToId.get(geoms[j].id));
});

// --- per-state label point, size and area
const meta = {};
const hiById = new Map(hi.features.map((f) => [f.id, f]));
for (const s of STATES) {
  const f = hiById.get(s.id);
  const polys = polygonsOf(f.geometry);
  let main = polys[0], mainArea = -1, area = 0;
  for (const poly of polys) {
    const a = geoArea({ type: "Polygon", coordinates: poly });
    area += a;
    if (a > mainArea) { mainArea = a; main = poly; }
  }
  const mc = centreOf(main[0]);
  const proj = geoAzimuthalEquidistant().rotate([-mc[0], -mc[1]]).scale(1000).translate([0, 0]);
  const rings = main.map((ring) => ring.map((p) => proj(p)));
  let size = 0;
  for (const p of main[0]) size = Math.max(size, geoDistance(mc, p));
  size = size * 2 * DEG;
  const label = proj.invert(polylabel(rings, Math.max(0.01, (size / DEG) * 1000 * 0.002)));
  meta[s.id] = {
    l: label.map(r3),
    s: r3(size),
    a: Number(area.toPrecision(4)),
    t: size < 2 ? 1 : 0, // small: gets a halo and a click ring when it would be too small to see
    n: [...nbSets.get(s.id)].sort(),
  };
  if (!geoContains(f, label)) console.warn("Label outside", s.id);
}

// --- the lakes, at the world map's two levels of detail
const allLakes = JSON.parse(readFileSync(LAKES_FILE, "utf8"));
const lakes = {
  type: "FeatureCollection",
  features: allLakes.features.filter((f) => LAKES.includes(f.properties.name))
    .map((f) => ({ type: "Feature", properties: { name: f.properties.name }, geometry: f.geometry })),
};
if (lakes.features.length !== LAKES.length) throw new Error(`expected ${LAKES.length} lakes, got ${lakes.features.length}`);
writeFileSync("build/lakes.json", JSON.stringify(lakes));
function simplifiedLakes(pct) {
  const file = `build/lakes-${pct}.json`;
  execFileSync("npx", ["mapshaper", "-i", "build/lakes.json", "-simplify", `${pct}%`, "keep-shapes", "-o", file, "format=geojson"], { stdio: "inherit" });
  const fc = JSON.parse(readFileSync(file, "utf8"));
  for (const f of fc.features) {
    delete f.properties;
    f.properties = {};
    for (const poly of polygonsOf(f.geometry)) {
      if (geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI) for (const ring of poly) ring.reverse();
    }
  }
  return fc;
}
const lakesHi = simplifiedLakes(LAKES_HI);
const lakesLo = simplifiedLakes(LAKES_LO);

const topo = topology({ hi, lo, lakesHi, lakesLo }, 1e6);
const out = {
  source: `U.S. Census Bureau cartographic boundaries 2017 (public domain) via us-atlas; low detail simplified ${LO}%. ` +
    `Lakes: Natural Earth 1:10m (public domain), simplified ${LAKES_HI}% and ${LAKES_LO}%`,
  topo,
  meta,
};
const js =
  "/* Generated by tools/build-states.mjs. Do not edit by hand. */\n" +
  "(function (root) {\n  var US = " + JSON.stringify(out) + ";\n" +
  "  if (typeof module !== \"undefined\" && module.exports) module.exports = US;\n" +
  "  else root.GEO_US = US;\n" +
  "})(typeof window !== \"undefined\" ? window : this);\n";
writeFileSync("src/data/usgeo.js", js);
const tiny = Object.entries(meta).filter(([, v]) => v.t).map(([k]) => k);
console.log(`usgeo.js ${(js.length / 1024).toFixed(0)} KB; tiny: ${tiny.join(", ")}`);
