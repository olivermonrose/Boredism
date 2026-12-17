const test = require("node:test");
const assert = require("node:assert");
const COUNTRIES = require("../src/data/countries.js");
const MAP = require("../src/data/map.js");

test("exactly 197 countries with unique ids and names", () => {
  assert.strictEqual(COUNTRIES.length, 197);
  assert.strictEqual(new Set(COUNTRIES.map((c) => c.id)).size, 197);
  assert.strictEqual(new Set(COUNTRIES.map((c) => c.name)).size, 197);
});

test("193 UN members plus Vatican City, Palestine, Kosovo and Taiwan", () => {
  for (const id of ["VAT", "PSE", "XKX", "TWN"]) assert.ok(COUNTRIES.find((c) => c.id === id), id);
  for (const id of ["GRL", "ESH", "PRI"]) assert.ok(!COUNTRIES.find((c) => c.id === id), id);
});

test("every country has a map shape, label point and box", () => {
  for (const c of COUNTRIES) {
    const s = MAP.countries[c.id];
    assert.ok(s && s.d && s.d.length > 10, "shape for " + c.id);
    assert.ok(Number.isFinite(s.lx) && Number.isFinite(s.ly), "label for " + c.id);
    assert.ok(s.lx >= 0 && s.lx <= MAP.width && s.ly >= 0 && s.ly <= MAP.height, "label inside map for " + c.id);
  }
  assert.strictEqual(Object.keys(MAP.countries).length, 197);
});
