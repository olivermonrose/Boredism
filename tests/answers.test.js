// Answer-matching tests. The accepted / rejected lists come from typing
// each entry into the classic "Countries of the World" map quiz on
// 2026-12-17 as the first guess for that country.
const test = require("node:test");
const assert = require("node:assert");
const COUNTRIES = require("../src/data/countries.js");
const { Matcher, normalize } = require("../src/js/answers.js");

const m = new Matcher(COUNTRIES);
const idOf = (s) => { const r = m.match(s, new Set()); return r && r.id; };

const ACCEPTED = {
  "france": "FRA", "FRANCE": "FRA", "France": "FRA", "  spain": "ESP", "burma ": "MMR",
  "germany.": "DEU", "iceland!": "ISL",
  "usa": "USA", "u.s.a.": "USA", "united states": "USA", "united states of america": "USA",
  "the united states": "USA", "the usa": "USA",
  "uk": "GBR", "u.k.": "GBR", "the uk": "GBR", "the united kingdom": "GBR",
  "uae": "ARE", "u.a.e.": "ARE", "the uae": "ARE", "united arab emirates": "ARE", "the united arab emirates": "ARE",
  "ivory coast": "CIV", "the ivory coast": "CIV", "cote d'ivoire": "CIV", "cote divoire": "CIV",
  "cote d ivoire": "CIV", "côte d’ivoire": "CIV",
  "czechia": "CZE", "czech republic": "CZE", "the czech republic": "CZE",
  "myanmar": "MMR", "burma": "MMR",
  "eswatini": "SWZ", "swaziland": "SWZ",
  "north macedonia": "MKD", "macedonia": "MKD", "fyrom": "MKD",
  "drc": "COD", "democratic republic of the congo": "COD", "democratic republic of congo": "COD",
  "dem rep congo": "COD", "the democratic republic of the congo": "COD",
  "republic of the congo": "COG", "republic of congo": "COG", "rep of congo": "COG", "rep of the congo": "COG", "the republic of the congo": "COG",
  "the gambia": "GMB", "gambia": "GMB",
  "vatican": "VAT", "vatican city": "VAT", "holy see": "VAT", "the vatican": "VAT",
  "east timor": "TLS", "timor leste": "TLS", "timor-leste": "TLS",
  "cape verde": "CPV", "cabo verde": "CPV",
  "st lucia": "LCA", "st. lucia": "LCA", "saint lucia": "LCA",
  "south korea": "KOR", "republic of korea": "KOR",
  "north korea": "PRK", "dprk": "PRK", "democratic people's republic of korea": "PRK",
  "taiwan": "TWN", "republic of china": "TWN",
  "kosovo": "XKX", "palestine": "PSE",
  "st. kitts and nevis": "KNA", "st kitts and nevis": "KNA", "saint kitts and nevis": "KNA", "st. kitts & nevis": "KNA",
  "st vincent": "VCT", "st. vincent": "VCT", "saint vincent": "VCT", "saint vincent and the grenadines": "VCT",
  "st vincent and the grenadines": "VCT", "st. vincent and grenadines": "VCT",
  "micronesia": "FSM", "federated states of micronesia": "FSM",
  "bahamas": "BHS", "the bahamas": "BHS",
  "netherlands": "NLD", "the netherlands": "NLD",
  "car": "CAF", "c.a.r.": "CAF", "cen afr rep": "CAF", "central african republic": "CAF", "the central african republic": "CAF",
  "png": "PNG", "papua new guinea": "PNG",
  "turkiye": "TUR", "türkiye": "TUR", "turkey": "TUR",
  "laos": "LAO", "brunei": "BRN", "russia": "RUS", "viet nam": "VNM", "vietnam": "VNM",
  "bosnia and herzegovina": "BIH", "bosnia-herzegovina": "BIH", "bosnia & herzegovina": "BIH",
  "guinea": "GIN", "guinea bissau": "GNB", "guineabissau": "GNB", "guinea-bissau": "GNB",
  "equatorial guinea": "GNQ",
  "the philippines": "PHL", "philippines": "PHL",
  "sao tome and principe": "STP", "são tomé and príncipe": "STP", "sao tome & principe": "STP",
  "kyrgyz republic": "KGZ", "kyrgyzstan": "KGZ", "kirghizia": "KGZ",
  "kazakstan": "KAZ", "kazakhstan": "KAZ",
  "nauru": "NRU", "naoero": "NRU",
  "the maldives": "MDV", "maldives": "MDV",
  "antigua & barbuda": "ATG", "antigua and barbuda": "ATG",
  "trinidad & tobago": "TTO", "trinidad and tobago": "TTO",
  "the comoros": "COM", "the sudan": "SDN", "the ukraine": "UKR", "the lebanon": "LBN",
  "the solomon islands": "SLB", "the marshall islands": "MHL", "the seychelles": "SYC",
  "the dominican republic": "DOM",
  // Small differences from the original: accents typed by the player are
  // fine, and a hyphen always works as a space ("bosnia herzegovina").
  "bosnia herzegovina": "BIH",
  "méxico": "MEX", "perú": "PER",
};

const REJECTED = [
  "fra", "Fra", "holland", "nederland", "great britain", "england", "britain", "gb",
  "america", "us", "u.s.", "emirates", "zaire", "congo", "congo brazzaville",
  "congo-brazzaville", "congo republic", "roc", "congo kinshasa", "congo-kinshasa",
  "drcongo", "dr congo", "rok", "s korea", "s. korea", "korea south", "sk", "korea",
  "n korea", "n. korea", "korea north", "dpr korea", "nk", "antigua", "trinidad", "t&t",
  "bosnia", "b&h", "bih", "bosnia and hercegovina", "fsm", "f.s.m.",
  "persia", "siam", "ceylon", "deutschland", "espana", "timor", "state of palestine",
  "palestinian territories", "russian federation", "ussr", "lao", "lao pdr",
  "brunei darussalam", "syrian arab republic", "slovak republic", "kosova", "burkina",
  "solomons", "sao tome", "são tomé", "stp", "st kitts", "saint kitts", "skn", "svg",
  "chinese taipei", "formosa", "czech", "czech rep", "kyrgyz", "dominican rep", "dom rep",
  "dr", "eq. guinea", "eq guinea", "n macedonia", "ksa", "saudi", "nz", "aotearoa", "rsa",
  "sa", "republic of moldova", "united republic of tanzania", "marshalls", "phillipines",
  "phillippines", "columbia", "lichtenstein", "plurinational state of bolivia",
  "bolivarian republic of venezuela", "islamic republic of iran", "cape verde islands",
  "comoro islands", "seychelle", "maldive islands", "kiribas", "S P A I N", "greenland",
  "western sahara", "", "   ",
];

test("accepts every name and shortcut the classic quiz accepts", () => {
  for (const [input, id] of Object.entries(ACCEPTED)) {
    assert.strictEqual(idOf(input), id, `"${input}" should match ${id}`);
  }
});

test("rejects names the classic quiz rejects", () => {
  for (const input of REJECTED) {
    assert.strictEqual(idOf(input), null, `"${input}" should not match`);
  }
});

test("every country's own name matches it", () => {
  for (const c of COUNTRIES) assert.strictEqual(idOf(c.name), c.id, c.name);
});

test("a country already found cannot be scored again", () => {
  const found = new Set(["MMR"]);
  assert.strictEqual(m.match("burma", found), null);
  assert.strictEqual(m.match("myanmar", found), null);
});

test("prefix names wait (uk/ukraine, niger/nigeria, guinea, dominica)", () => {
  const none = new Set();
  assert.deepStrictEqual(m.match("uk", none), { id: "GBR", delay: true });
  assert.deepStrictEqual(m.match("niger", none), { id: "NER", delay: true });
  assert.deepStrictEqual(m.match("guinea", none), { id: "GIN", delay: true });
  assert.deepStrictEqual(m.match("dominica", none), { id: "DMA", delay: true });
  assert.deepStrictEqual(m.match("france", none), { id: "FRA", delay: false });
  assert.deepStrictEqual(m.match("ukraine", none), { id: "UKR", delay: false });
  // once the longer one is found, the short one is instant
  assert.deepStrictEqual(m.match("uk", new Set(["UKR"])), { id: "GBR", delay: false });
  assert.deepStrictEqual(m.match("niger", new Set(["NGA"])), { id: "NER", delay: false });
});

test("matchesCountry only accepts names of that country", () => {
  assert.ok(m.matchesCountry("dprk", "PRK"));
  assert.ok(!m.matchesCountry("south korea", "PRK"));
  assert.ok(!m.matchesCountry("uk", "UKR"));
});

test("normalize", () => {
  assert.strictEqual(normalize("  The  Côte d'Ivoire! "), "cote divoire");
  assert.strictEqual(normalize("Antigua & Barbuda"), "antigua and barbuda");
});
