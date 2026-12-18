// Americanism.: the 50 states, their outlines and their answers.
const test = require("node:test");
const assert = require("node:assert");
const STATES = require("../src/data/states.js");
const US = require("../src/data/usgeo.js");
const { Matcher } = require("../src/js/answers.js");
const { feature } = require("topojson-client");

test("exactly 50 states with unique ids, names and FIPS codes", () => {
  assert.strictEqual(STATES.length, 50);
  for (const key of ["id", "name", "fips"]) assert.strictEqual(new Set(STATES.map((s) => s[key])).size, 50, key);
  assert.ok(!STATES.find((s) => s.id === "DC" || s.id === "PR"), "no D.C. or territories");
});

test("four regions; the South is the 11 states that seceded", () => {
  const count = {};
  for (const s of STATES) count[s.cont] = (count[s.cont] || 0) + 1;
  assert.deepStrictEqual(count, { South: 11, West: 14, Northeast: 11, Midwest: 14 });
  assert.deepStrictEqual(STATES.filter((s) => s.cont === "South").map((s) => s.id).sort(), ["AL", "AR", "FL", "GA", "LA", "MS", "NC", "SC", "TN", "TX", "VA"]);
});

test("every state has an outline at both levels of detail, and globe data", () => {
  for (const key of ["hi", "lo"]) {
    const ids = feature(US.topo, US.topo.objects[key]).features.map((f) => f.id).sort();
    assert.deepStrictEqual(ids, STATES.map((s) => s.id).sort(), key);
  }
  for (const s of STATES) {
    const m = US.meta[s.id];
    assert.ok(m && m.l.length === 2 && m.s > 0 && m.a > 0 && Array.isArray(m.n), s.id);
  }
  assert.deepStrictEqual(US.meta.TX.n, ["AR", "LA", "NM", "OK"]);
  assert.deepStrictEqual(US.meta.HI.n, []);
});

test("the Great Lakes and Lake of the Woods are there as water", () => {
  for (const key of ["lakesHi", "lakesLo"]) assert.strictEqual(feature(US.topo, US.topo.objects[key]).features.length, 6, key);
});

test("state names are answers; postal codes are not", () => {
  const m = new Matcher(STATES);
  const idOf = (s) => { const r = m.match(s, new Set()); return r && r.id; };
  assert.strictEqual(idOf("kansas"), "KS");
  assert.strictEqual(idOf("arkansas"), "AR");
  assert.strictEqual(idOf("West Virginia"), "WV");
  assert.strictEqual(idOf("virginia"), "VA");
  assert.strictEqual(idOf("hawai'i"), "HI");
  assert.strictEqual(idOf("washington state"), "WA");
  for (const code of ["ks", "tx", "ny", "ca", "wa"]) assert.strictEqual(idOf(code), null, code);
  // no state's name is the start of another's, so none has to wait
  for (const s of STATES) assert.strictEqual(m.match(s.name, new Set()).delay, false, s.name);
});

test("every country and state has a flag with its own proportions", () => {
  const FLAGS = require("../src/data/flags.js");
  const COUNTRIES = require("../src/data/countries.js");
  for (const c of COUNTRIES) assert.match(FLAGS.countries[c.id] || "", /<svg\b[^>]*viewBox="/, c.id);
  for (const s of STATES) assert.match(FLAGS.states[s.id] || "", /<svg\b[^>]*viewBox="/, s.id);
  // the published file byte for byte (Slovakia keeps its full-precision arms)
  const raw = require("node:fs").readFileSync(require.resolve("svg-country-flags/svg/sk.svg"), "utf8");
  assert.equal(FLAGS.countries.SVK, raw, "Slovakia: the file as published");
  // flags are the published files, not redrawn: Honduras keeps its blue
  assert.match(FLAGS.countries.HND, /#0073cf/i, "Honduras: as published");
  // current flags the package lacks, straight from Wikimedia Commons
  const fs = require("node:fs");
  for (const id of ["UT", "MN", "MS"]) {
    const raw = fs.readFileSync(`tools/flags/US-${id}.svg`, "utf8");
    // only a viewBox is added, and only where the file has none
    assert.equal(FLAGS.states[id], /<svg\b[^>]*viewBox=/.test(raw) ? raw : raw.replace(/<svg\b/, (t) => FLAGS.states[id].match(/<svg viewBox="[^"]*"/)[0]), id);
  }
  // written names are covered by masks: most states, and only Paraguay among countries
  assert.deepEqual(Object.keys(FLAGS.masks.countries), ["PRY"]);
  for (const id of ["MT", "KS", "FL", "CA", "WI", "OK"]) assert.ok(FLAGS.masks.states[id] && FLAGS.masks.states[id].length, id);
  for (const kind of ["countries", "states"]) for (const [id, shapes] of Object.entries(FLAGS.masks[kind])) {
    for (const m of shapes) assert.match(m.c, /^#[0-9a-f]{6}$/, id);
  }
});
