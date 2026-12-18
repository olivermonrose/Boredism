// Builds src/data/globe.js: the geographic outlines (longitude/latitude, as
// TopoJSON) for all 197 countries plus neutral territories, at two levels of
// detail, and per-country label points, sizes and land neighbours.
//
// Source: Natural Earth 1:10m admin-0 countries (public domain), via the
// world-atlas package. Simplified with mapshaper.
//
//   node tools/build-map.mjs [hiPercent] [loPercent]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { geoArea, geoAzimuthalEquidistant, geoContains, geoDistance } from "d3-geo";
import { feature, mergeArcs, neighbors } from "topojson-client";
import { topology } from "topojson-server";
import polylabel from "polylabel";

const require = createRequire(import.meta.url);
const COUNTRIES = require("../src/data/countries.js");

const HI = process.argv[2] || "20";
const LO = process.argv[3] || "3";
const SOURCE = "node_modules/world-atlas/countries-10m.json";
const DEG = 180 / Math.PI;

mkdirSync("build", { recursive: true });
const origTopo = JSON.parse(readFileSync(SOURCE, "utf8"));
const orig = feature(origTopo, origTopo.objects.countries);
const origByName = new Map(orig.features.map((f) => [f.properties.name, f]));

// Natural Earth name -> our country id
const neToId = new Map();
for (const c of COUNTRIES) {
  for (const n of c.ne || [c.name]) neToId.set(n, c.id);
}

function polygonsOf(g) {
  if (!g) return [];
  return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
}

function simplified(percent) {
  const out = `build/countries-10m-simplified-${percent}.json`;
  execFileSync("npx", ["mapshaper", "-i", SOURCE, "-simplify", `${percent}%`, "keep-shapes", "-o", out, "format=topojson"], {
    stdio: "inherit",
  });
  const topo = JSON.parse(readFileSync(out, "utf8"));
  const fc = feature(topo, topo.objects[Object.keys(topo.objects)[0]]);
  // Simplification can drop the very smallest shapes (Vatican City): put back
  // the original geometry for any feature that vanished.
  for (const f of fc.features) {
    if (!f.geometry || f.properties.name === "Vatican") f.geometry = origByName.get(f.properties.name).geometry;
  }
  // It can also flip the winding of a ring, which d3 then reads as "the whole
  // globe except this shape". Turn any such polygon back.
  const flipped = new Set();
  for (const f of fc.features) {
    for (const poly of polygonsOf(f.geometry)) {
      if (geoArea({ type: "Polygon", coordinates: poly }) > 2 * Math.PI) {
        for (const ring of poly) ring.reverse();
        flipped.add(f.properties.name);
      }
    }
  }
  if (flipped.size) console.log(`${percent}%: fixed winding for ${[...flipped].join(", ")}`);

  // One MultiPolygon per country (Cyprus, China, Somalia... merge several
  // Natural Earth features); every other territory stays a neutral feature.
  const byId = new Map();
  const neutral = [];
  for (const f of fc.features) {
    const id = neToId.get(f.properties.name);
    if (!id) {
      neutral.push({ type: "Feature", properties: { n: f.properties.name }, geometry: f.geometry });
      continue;
    }
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(...polygonsOf(f.geometry));
  }
  const missing = COUNTRIES.filter((c) => !byId.has(c.id)).map((c) => c.id);
  if (missing.length) throw new Error("Countries missing from map data: " + missing);
  const features = COUNTRIES.map((c) => ({
    type: "Feature",
    id: c.id,
    properties: {},
    geometry: { type: "MultiPolygon", coordinates: byId.get(c.id) },
  }));
  return { type: "FeatureCollection", features: features.concat(neutral) };
}

// Natural Earth's Vatican City is a zero-width sliver. Draw it from a
// hand-traced outline instead (St Peter's Square to the western walls).
const VATICAN = [[
  [12.4457, 41.9032], [12.4487, 41.906], [12.4532, 41.9074], [12.4569, 41.9068],
  [12.4582, 41.9031], [12.456, 41.9013], [12.452, 41.9003], [12.4475, 41.901], [12.4457, 41.9032],
]];
for (const f of orig.features) {
  if (f.properties.name === "Vatican") f.geometry = { type: "Polygon", coordinates: VATICAN };
}

const hi = simplified(HI);
const lo = simplified(LO);

// --- spherical helpers
const toVec = ([lon, lat]) => {
  const l = lon / DEG, p = lat / DEG;
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
};
const toLonLat = ([x, y, z]) => {
  const n = Math.hypot(x, y, z);
  return [Math.atan2(y, x) * DEG, Math.asin(z / n) * DEG];
};
function centreOf(points) {
  let x = 0, y = 0, z = 0;
  for (const p of points) {
    const v = toVec(p);
    x += v[0]; y += v[1]; z += v[2];
  }
  return toLonLat([x, y, z]);
}
const r3 = (v) => Math.round(v * 1000) / 1000;


// --- land neighbours, from the full-detail data so no shared border is lost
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

// --- per-country label point, size and area
const meta = {};
const hiById = new Map(hi.features.filter((f) => f.id).map((f) => [f.id, f]));
for (const c of COUNTRIES) {
  const f = hiById.get(c.id);
  const polys = polygonsOf(f.geometry);
  let main = polys[0];
  let mainArea = -1;
  let area = 0;
  for (const poly of polys) {
    const a = geoArea({ type: "Polygon", coordinates: poly });
    area += a;
    if (a > mainArea) {
      mainArea = a;
      main = poly;
    }
  }
  // Pole of inaccessibility of the largest piece, found in a projection
  // centred on that piece so nothing is stretched.
  const mc = centreOf(main[0]);
  const proj = geoAzimuthalEquidistant().rotate([-mc[0], -mc[1]]).scale(1000).translate([0, 0]);
  const rings = main.map((ring) => ring.map((p) => proj(p)));
  let size = 0;
  for (const p of main[0]) size = Math.max(size, geoDistance(mc, p));
  size = size * 2 * DEG; // rough diameter of the main piece, in degrees
  let label = c.label;
  if (!label) {
    const px = polylabel(rings, Math.max(0.01, (size / DEG) * 1000 * 0.002));
    label = proj.invert(px);
  }
  meta[c.id] = {
    l: label.map(r3),
    s: r3(size),
    a: Number(area.toPrecision(4)),
    t: size < 1.4 ? 1 : 0, // tiny: gets a ring so it can be seen and clicked
    n: [...nbSets.get(c.id)].sort(),
  };
  if (!c.label && !geoContains(f, label)) console.warn("Label outside", c.id);
}

const topo = topology({ hi, lo }, 1e6);
// Countries made of several Natural Earth features (Kazakhstan + Baikonur,
// Cyprus + N. Cyprus, Somalia + Somaliland, China + Hong Kong...) would keep
// the borders between those parts. Dissolve them so only real borders show.
let dissolved = 0;
for (const key of ["hi", "lo"]) {
  topo.objects[key].geometries = topo.objects[key].geometries.map((g) => {
    if (!g.id || g.type !== "MultiPolygon" || g.arcs.length < 2) return g;
    const m = mergeArcs(topo, [g]);
    if (m.arcs.length === g.arcs.length && JSON.stringify(m.arcs) === JSON.stringify(g.arcs)) return g;
    if (key === "hi") dissolved++;
    return { type: "MultiPolygon", arcs: m.arcs, id: g.id };
  });
}
console.log(`Dissolved inner borders in ${dissolved} countries`);
const out = {
  source: `Natural Earth 1:10m admin-0 (public domain) via world-atlas, simplified ${HI}% and ${LO}%`,
  topo,
  meta,
};
const js =
  "/* Generated by tools/build-map.mjs. Do not edit by hand. */\n" +
  "(function (root) {\n  var GLOBE = " + JSON.stringify(out) + ";\n" +
  "  if (typeof module !== \"undefined\" && module.exports) module.exports = GLOBE;\n" +
  "  else root.GEO_GLOBE = GLOBE;\n" +
  "})(typeof window !== \"undefined\" ? window : this);\n";
writeFileSync("src/data/globe.js", js);

const tiny = Object.entries(meta).filter(([, v]) => v.t).map(([k]) => k);
const count = (fc) => fc.features.reduce((n, f) => n + polygonsOf(f.geometry).reduce((m, p) => m + p.reduce((k, r) => k + r.length, 0), 0), 0);
console.log(`globe.js ${(js.length / 1024).toFixed(0)} KB; points hi ${count(hi)}, lo ${count(lo)}`);
console.log(`Tiny (ringed) countries: ${tiny.length}: ${tiny.join(" ")}`);
console.log(`Neutral territories: ${hi.features.length - COUNTRIES.length}`);
