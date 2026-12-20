// Ladder, Hangman (Wordism.) and Snake (Gameism.) rules.
const test = require("node:test");
const assert = require("node:assert");
const WORDS = require("../src/data/words.js");
const Ladder = require("../src/js/ladder.js");
const Hangman = require("../src/js/hangman.js");
const Snake = require("../src/js/snake.js");

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const lw = new Ladder.Words(WORDS);

test("Ladder makes ladders of par 4 or 5 whose shortest way is real words one letter apart", () => {
  const rnd = seeded(5);
  for (let i = 0; i < 30; i++) {
    const p = lw.make(rnd);
    assert.ok(p.par === 4 || p.par === 5, p.start + ">" + p.target);
    assert.equal(p.path.length, p.par + 1);
    assert.equal(p.path[0], p.start);
    assert.equal(p.path[p.par], p.target);
    for (let k = 1; k < p.path.length; k++) assert.equal(Ladder.diff(p.path[k - 1], p.path[k]), 1);
    assert.ok(!/s$/.test(p.start) || /ss$/.test(p.start), "no plural ends: " + p.start);
  }
});

test("Ladder takes one-letter steps through real words, and undo steps back", () => {
  const g = new Ladder.Game(lw, { start: "cold", target: "warm", par: 4 });
  assert.equal(g.play("warm"), "same");
  assert.equal(g.play("cxld"), "unknown");
  assert.equal(g.play("cold"), "same");
  assert.equal(g.play("cord"), "ok");
  assert.equal(g.play("cold"), "used");
  g.undo();
  assert.equal(g.last(), "cold");
  for (const w of ["cord", "card", "ward"]) assert.equal(g.play(w), "ok");
  assert.equal(g.play("warm"), "won");
  assert.equal(g.steps.length, 4);
});

test("Hangman words are everyday words of 6 to 9 letters, and six misses lose", () => {
  const pool = Hangman.pool(WORDS);
  assert.ok(pool.length > 3000, String(pool.length));
  assert.ok(pool.every((w) => w.length >= 6 && w.length <= 9));
  const g = new Hangman.Game("planet");
  assert.equal(g.guess("p"), "hit");
  assert.equal(g.guess("p"), "used");
  for (const c of "qwxyz") assert.equal(g.guess(c), "miss");
  assert.equal(g.guess("b"), "lost");
  const h = new Hangman.Game("planet");
  for (const c of "plane") assert.equal(h.guess(c), "hit");
  assert.equal(h.guess("t"), "won");
  assert.deepEqual(h.shown().join(""), "planet");
});

test("Snake can't turn back on itself, grows when it eats, and dies at a wall or its own body", () => {
  const g = new Snake.Game(seeded(1));
  assert.equal(g.turn("left"), false);
  assert.equal(g.turn("up"), true);
  g.status = "playing";
  g.tick();
  assert.equal(g.cells[0].join(), "6,8");
  // food right in front
  g.food = [6, 7];
  assert.equal(g.tick(), "eat");
  assert.equal(g.cells.length, 4);
  assert.equal(g.score, 1);
  // run into the top wall
  let r;
  for (let i = 0; i < 20 && r !== "dead"; i++) r = g.tick();
  assert.equal(r, "dead");
  // a long snake turning into itself
  const s = new Snake.Game(seeded(2));
  s.cells = [[5, 5], [4, 5], [3, 5], [3, 6], [4, 6], [5, 6], [6, 6]];
  s.food = [0, 0];
  s.turn("down");
  assert.equal(s.tick(), "dead");
});
