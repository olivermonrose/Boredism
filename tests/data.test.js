const test = require("node:test");
const assert = require("node:assert");
const COUNTRIES = require("../src/data/countries.js");
const GLOBE = require("../src/data/globe.js");
const { feature } = require("topojson-client");

test("exactly 197 countries with unique ids and names", () => {
  assert.strictEqual(COUNTRIES.length, 197);
  assert.strictEqual(new Set(COUNTRIES.map((c) => c.id)).size, 197);
  assert.strictEqual(new Set(COUNTRIES.map((c) => c.name)).size, 197);
});

test("193 UN members plus Vatican City, Palestine, Kosovo and Taiwan", () => {
  for (const id of ["VAT", "PSE", "XKX", "TWN"]) assert.ok(COUNTRIES.find((c) => c.id === id), id);
  for (const id of ["GRL", "ESH", "PRI"]) assert.ok(!COUNTRIES.find((c) => c.id === id), id);
});

test("every country has an outline at both levels of detail", () => {
  for (const level of ["hi", "lo"]) {
    const fc = feature(GLOBE.topo, GLOBE.topo.objects[level]);
    const ids = new Set(fc.features.filter((f) => f.id).map((f) => f.id));
    assert.strictEqual(ids.size, 197, level);
    for (const c of COUNTRIES) assert.ok(ids.has(c.id), level + " outline for " + c.id);
  }
});

test("every country has a label point, size and neighbour list", () => {
  assert.strictEqual(Object.keys(GLOBE.meta).length, 197);
  for (const c of COUNTRIES) {
    const m = GLOBE.meta[c.id];
    assert.ok(m, "meta for " + c.id);
    assert.ok(Math.abs(m.l[0]) <= 180 && Math.abs(m.l[1]) <= 90, "label for " + c.id);
    assert.ok(m.s > 0 && m.a > 0, "size for " + c.id);
    assert.ok(Array.isArray(m.n), "neighbours for " + c.id);
  }
});

test("land borders go both ways and match real geography", () => {
  for (const c of COUNTRIES) {
    for (const n of GLOBE.meta[c.id].n) assert.ok(GLOBE.meta[n].n.includes(c.id), c.id + " <-> " + n);
  }
  const nb = (id) => GLOBE.meta[id].n;
  assert.deepStrictEqual(nb("PRT"), ["ESP"]);
  assert.deepStrictEqual(nb("LSO"), ["ZAF"]);
  assert.deepStrictEqual(nb("VAT"), ["ITA"]);
  assert.ok(nb("FRA").includes("DEU") && nb("FRA").includes("BRA"));
  assert.ok(nb("RUS").includes("PRK") && nb("RUS").includes("NOR"));
  for (const island of ["JPN", "AUS", "ISL", "NZL", "CUB", "MDG"]) assert.deepStrictEqual(nb(island), [], island);
});

test("countries made of several map pieces have no inner borders (no circle inside Kazakhstan)", () => {
  for (const level of ["hi", "lo"]) {
    for (const id of ["KAZ", "CYP", "SOM", "CHN"]) {
      const g = GLOBE.topo.objects[level].geometries.find((x) => x.id === id);
      const used = new Set();
      for (const poly of g.arcs) for (const ring of poly) for (const a of ring) used.add(a < 0 ? ~a : a);
      let count = 0;
      for (const poly of g.arcs) for (const ring of poly) count += ring.length;
      assert.strictEqual(used.size, count, level + " " + id + " uses an arc twice (an inner border)");
    }
  }
});
