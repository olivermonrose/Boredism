// Rules for Gameism.'s two games: Tetrism (falling blocks) and Mineism.
const test = require("node:test");
const assert = require("node:assert");
const { Engine } = require("../src/js/tetrism.js");
const { Board } = require("../src/js/mineism.js");

// a repeatable random source
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

test("Tetrism deals each bag of seven with every piece once", () => {
  const e = new Engine({ random: seeded(7) });
  const seen = [e.cur.t, ...e.queue.slice(0, 6)];
  assert.deepEqual([...seen].sort(), ["I", "J", "L", "O", "S", "T", "Z"]);
});

test("Tetrism pieces have four blocks in every turn, and turning four times comes back", () => {
  for (const t of Object.keys(Engine.ROT)) {
    for (const r of Engine.ROT[t]) assert.equal(r.length, 4, t);
  }
  const e = new Engine({ random: seeded(3) });
  while (e.cur.t === "O") e.next();
  const start = JSON.stringify(e.cur);
  for (let i = 0; i < 4; i++) assert.ok(e.rotate(1));
  assert.equal(JSON.stringify(e.cur), start);
});

test("Tetrism walls stop a piece, and a turn against the wall kicks it back in", () => {
  const e = new Engine({ random: seeded(5) });
  while (e.cur.t !== "T") e.next();
  while (e.move(-1));
  assert.ok(Math.min(...Engine.ROT.T[e.cur.r].map((b) => b[0] + e.cur.x)) === 0);
  assert.ok(!e.move(-1));
  e.rotate(1); // pointing right
  while (e.move(-1));
  assert.ok(e.rotate(1) && e.rotate(1)); // kicked off the wall rather than refused
  assert.ok(Engine.ROT.T[e.cur.r].every((b) => b[0] + e.cur.x >= 0));
});

test("Tetrism hard drop lands on the floor and scores 2 a row", () => {
  const e = new Engine({ random: seeded(1) });
  const y0 = e.cur.y, g = e.ghostY();
  const n = e.hardDrop();
  assert.equal(n, g - y0);
  assert.equal(e.score, 2 * n);
  assert.ok(e.board[Engine.ROWS - 1].some(Boolean), "something on the bottom row");
});

test("Tetrism clears full rows and scores 100/300/500/800 times the level", () => {
  const e = new Engine({ random: seeded(2) });
  // fill the bottom four rows but for the left column, then drop an I down it
  for (let r = Engine.ROWS - 4; r < Engine.ROWS; r++) for (let c = 1; c < Engine.COLS; c++) e.board[r][c] = "J";
  e.cur = { t: "I", r: 1, x: -2, y: 2 }; // standing up in the left column
  assert.ok(e.fits("I", 1, -2, 2));
  e.score = 0;
  const drop = e.hardDrop();
  assert.deepEqual(e.clearing, [18, 19, 20, 21]);
  e.collapse();
  assert.equal(e.lines, 4);
  assert.equal(e.score, 800 + 2 * drop);
  assert.ok(!e.board[Engine.ROWS - 1].some(Boolean), "the well is empty again");
});

test("Tetrism levels up every 7 lines and each level falls a lot faster", () => {
  const e = new Engine({ random: seeded(9) });
  e.lines = 6;
  e.score_(1);
  assert.equal(e.level, 2);
  assert.ok(Engine.gravityMs(1) === 1000 && Engine.gravityMs(2) < 720 && Engine.gravityMs(3) < 500 && Engine.gravityMs(6) / Engine.gravityMs(5) > 0.7 && Engine.gravityMs(9) < 70);
  for (let l = 1; l < 20; l++) assert.ok(Engine.gravityMs(l + 1) <= Engine.gravityMs(l));
});

test("Tetrism hold swaps once per piece", () => {
  const e = new Engine({ random: seeded(4) });
  const first = e.cur.t, second = e.queue[0];
  assert.ok(e.doHold());
  assert.equal(e.hold, first);
  assert.equal(e.cur.t, second);
  assert.ok(!e.doHold(), "only once until the piece is down");
  e.hardDrop();
  if (e.clearing) e.collapse();
  assert.ok(e.doHold());
  assert.equal(e.cur.t, first);
});

test("Tetrism ends when a new piece has no room", () => {
  const e = new Engine({ random: seeded(6) });
  for (let r = 0; r < Engine.ROWS; r++) for (let c = 0; c < Engine.COLS; c++) e.board[r][c] = (c + r) % 2 ? "L" : "";
  e.next();
  assert.ok(e.over);
});

test("Mineism is 18 x 14 with 52 mines, and the first dig opens an area", () => {
  assert.deepEqual(Board.MEDIUM, { cols: 18, rows: 14, mines: 52 });
  for (let s = 1; s <= 30; s++) {
    const b = new Board(18, 14, 52, seeded(s));
    const first = b.index(9, 7);
    const opened = b.dig(first);
    assert.equal(b.mine.filter(Boolean).length, 52);
    assert.ok(!b.mine[first] && b.around(first).every((i) => !b.mine[i]), "nothing around the first dig");
    assert.equal(b.adj[first], 0);
    assert.ok(opened.length >= 9, "an area opens");
    assert.equal(b.status, "playing");
  }
});

test("Mineism numbers count the mines around", () => {
  const b = new Board(18, 14, 40, seeded(11));
  b.dig(0);
  for (let i = 0; i < b.mine.length; i++) assert.equal(b.adj[i], b.around(i).filter((j) => b.mine[j]).length);
});

test("Mineism flags, chords, wins and loses", () => {
  const b = new Board(18, 14, 40, seeded(12));
  b.dig(b.index(9, 7));
  // flag every mine next to an open number, then chord it
  const n = b.state.findIndex((s, i) => s === Board.OPEN && b.adj[i] > 0);
  b.around(n).forEach((j) => { if (b.mine[j]) b.flag(j); });
  b.chord(n);
  assert.ok(b.around(n).every((j) => b.mine[j] ? b.state[j] === Board.FLAG : b.state[j] === Board.OPEN));
  assert.ok(!b.flag(n), "an open square can't be flagged");
  // dig every safe square: a win, with the mines flagged
  for (let i = 0; i < b.mine.length; i++) if (!b.mine[i]) b.dig(i);
  assert.equal(b.status, "won");
  assert.equal(b.flags, 40);
  // a fresh board: dig a mine and it's lost
  const c = new Board(18, 14, 40, seeded(13));
  c.dig(0);
  const m = c.mine.findIndex(Boolean);
  c.dig(m);
  assert.equal(c.status, "lost");
  assert.equal(c.exploded, m);
});
