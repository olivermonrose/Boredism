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

test("Tetrism has no hold", () => {
  const e = new Engine({ random: seeded(5) });
  assert.equal(e.doHold, undefined);
  assert.equal(e.hold, undefined);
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

// ---------- Linkism ----------
const { Level } = require("../src/js/linkism.js");
test("Linkism levels are solvable, use every square, and pairs are at least 3 apart along their line", () => {
  for (const n of [5, 6, 7, 8, 9]) {
    for (let s = 1; s <= 15; s++) {
      const L = new Level(n, s * 7 + n);
      assert.ok(L.solved(L.solution), `size ${n} seed ${s}`);
      assert.equal(L.solution.reduce((t, p) => t + p.length, 0), n * n);
      assert.ok(L.solution.every((p) => p.length >= 3));
      assert.ok(L.pairs.length >= n - 1 && L.pairs.length <= n);
    }
  }
});
test("Linkism checks a win: crossing, gaps and wrong ends don't count", () => {
  const L = new Level(5, 42);
  const good = L.solution.map((p) => p.slice());
  assert.ok(L.solved(good));
  const short = good.map((p) => p.slice()); short[0] = short[0].slice(0, -1);
  assert.ok(!L.solved(short), "a line that stops short");
  const missing = good.map((p) => p.slice()); missing[1] = null;
  assert.ok(!L.solved(missing), "a pair left out");
  const jump = good.map((p) => p.slice()); if (jump[0].length > 3) { jump[0].splice(1, 1); assert.ok(!L.solved(jump), "a line that jumps a square"); }
  const twoLevels = [new Level(7).pairs.map(String).join(), new Level(7).pairs.map(String).join()];
  assert.notEqual(twoLevels[0], twoLevels[1], "levels are random");
});

// ---------- Blockism ----------
const { Game } = require("../src/js/blockism.js");
test("Blockism deals three pieces from 8 x 8, clears full rows and columns and scores them", () => {
  const g = new Game(seeded(3));
  assert.equal(Game.N, 8);
  assert.equal(g.hand.length, 3);
  // a row with one gap, then a single block in it
  for (let x = 0; x < 7; x++) g.board[x] = 1;
  g.hand[0] = [[0, 0]];
  const r = g.place(0, 7, 0);
  assert.equal(r.lines, 1);
  assert.equal(g.board.slice(0, 8).filter(Boolean).length, 0);
  assert.equal(g.score, 1 + 10);
  // a row and a column at once: 10 x (1 + 2), streak 2
  for (let x = 0; x < 7; x++) g.board[8 * 3 + x] = 1;
  for (let y = 0; y < 8; y++) if (y !== 3) g.board[y * 8 + 7] = 1;
  g.hand[1] = [[0, 0]];
  const r2 = g.place(1, 7, 3);
  assert.equal(r2.lines, 2);
  assert.equal(r2.streak, 2);
  assert.equal(g.score, 11 + 1 + 30 * 2);
  assert.ok(!g.place(2, 9, 9), "off the board");
});
test("Blockism deals three more once the hand is used, and ends when nothing fits", () => {
  const g = new Game(seeded(4));
  g.hand = [[[0, 0]], [[0, 0]], [[0, 0]]];
  g.place(0, 0, 0); g.place(1, 2, 0); g.place(2, 4, 0);
  assert.ok(g.hand.every(Boolean), "a new hand");
  const h = new Game(seeded(5));
  h.board = h.board.map((_, i) => (i % 2 === (Math.floor(i / 8) % 2) ? 1 : 0));
  h.hand = [[[0, 0], [1, 0]], null, null];
  assert.ok(h.checkOver(), "a checkerboard has no room for a two-block piece");
});

const Sudokism = require("../src/js/sudokism.js");

test("Sudokism puzzles have exactly one solution, and the clues match it", () => {
  for (const mode of ["standard", "hard"]) {
    for (let seed = 1; seed <= 6; seed++) {
      const p = Sudokism.make(mode, seed * 31);
      assert.ok(p, mode + " puzzle made");
      assert.equal(Sudokism.countSolutions(p.puzzle, 2), 1);
      p.puzzle.forEach((v, i) => { if (v) assert.equal(v, p.solution[i]); });
      // the solution is a real sudoku
      for (const u of Sudokism.UNITS) assert.deepEqual(u.map((i) => p.solution[i]).sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    }
  }
});

test("Sudokism grades by technique: Standard needs pairs or locked candidates but no X-wing class, Hard needs one", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = Sudokism.make("standard", seed);
    const gs = Sudokism.grade(s.puzzle);
    assert.equal(gs.level, 2);
    assert.ok(gs.tricky >= 3);
    assert.equal(Sudokism.grade(s.puzzle, 1).solved, false, "singles alone can't finish a Standard puzzle");
    const h = Sudokism.make("hard", seed);
    const gh = Sudokism.grade(h.puzzle);
    assert.equal(gh.level, 3);
    assert.equal(Sudokism.grade(h.puzzle, 2).solved, false, "a Hard puzzle can't be finished without level-3 techniques");
    assert.ok(h.clues <= 28 && s.clues <= 30);
  }
});

test("Sudokism's grader solves a known X-wing puzzle and finds the right answer", () => {
  // a published X-wing example
  const p = "100000569492056108056109240009640801064010000218035604040500016905061402621000005".split("").map(Number);
  const out = new Array(81);
  assert.equal(Sudokism.countSolutions(p, 2, out), 1);
  const g = Sudokism.grade(p);
  assert.ok(g.solved && g.level >= 2);
});

const Words = require("../src/data/words.js");
const Guessism = require("../src/js/guessism.js");
const Huntism = require("../src/js/huntism.js");

test("Word lists: thousands of five-letter answers, all of them accepted as guesses, no plurals", () => {
  assert.ok(Words.answers.length > 1800);
  const all = new Set([...Words.answers, ...Words.guesses]);
  for (const w of Words.answers) { assert.equal(w.length, 5); assert.ok(/^[a-z]+$/.test(w)); }
  assert.ok(!Words.answers.includes("books") && all.has("books"), "plurals can be guessed but are never the answer");
  for (const w of ["crane", "slate", "plays", "pizza"]) assert.ok(all.has(w), w);
});

test("Guessism marks repeated letters only as often as they're in the word", () => {
  const { score } = Guessism;
  assert.deepEqual(score("lapse", "plays"), [1, 1, 1, 1, 0]);
  assert.deepEqual(score("eerie", "elder"), [2, 1, 1, 0, 0]);
  assert.deepEqual(score("speed", "abide"), [0, 0, 1, 0, 1]);
  assert.deepEqual(score("plays", "plays"), [2, 2, 2, 2, 2]);
});

test("Guessism refuses non-words, wins on the word and loses after six", () => {
  const g = new Guessism.Game(Words, "plays");
  assert.equal(g.guess("zzzzz"), "unknown");
  assert.equal(g.guess("pla"), "short");
  g.guess("crane");
  assert.equal(g.keys().a, 2);
  assert.equal(g.keys().c, 0);
  g.guess("plays");
  assert.equal(g.status, "won");
  const h = new Guessism.Game(Words, "plays");
  for (let i = 0; i < 6; i++) h.guess("crane");
  assert.equal(h.status, "lost");
  assert.equal(h.guess("plays"), "done");
});

test("Huntism finds every word along touching squares, scores them, and counts each once", () => {
  const dict = new Huntism.Dict(Words);
  // c a t s / o x x x / ...: "cat", "cats", "coat"? (c-o down, o-a diagonal, a-t right)
  const grid = "catsoxxxxxxxxxxx".split("");
  const b = new Huntism.Board(dict, null, grid);
  assert.ok(b.all.cat && b.all.cats && b.all.coat);
  assert.deepEqual(Huntism.pathFor(grid, "coat"), [0, 4, 1, 2]);
  assert.equal(b.submit("cats").pts, 1);
  assert.equal(b.submit("cats").why, "again");
  assert.equal(b.submit("ca").why, "short");
  assert.equal(b.submit("tsac").why, "path");
  assert.equal(Huntism.points(8), 11);
  assert.equal(Huntism.points(5), 2);
  // random grids have plenty of common words
  for (let i = 0; i < 10; i++) assert.ok(new Huntism.Board(dict).total() >= 40);
});

// ---------- Echo, Bricks, Pegs ----------
const Echo = require("../src/js/echo.js");
const Bricks = require("../src/js/bricks.js");
const Pegs = require("../src/js/pegs.js");

test("Echo adds one light a round, scores the longest chain, and ends on a wrong press", () => {
  const g = new Echo.Game(seeded(5));
  g.grow();
  assert.equal(g.press(g.seq[0]), "done");
  assert.equal(g.score, 1);
  g.grow();
  assert.equal(g.seq.length, 2);
  assert.equal(g.press(g.seq[0]), "ok");
  assert.equal(g.press((g.seq[1] + 1) % 4), "wrong");
  assert.ok(g.over);
  assert.equal(g.score, 1);
  // the original game's timing: 0.42 s, then 0.32 s from round 6, 0.22 s from round 14
  assert.deepEqual([1, 5, 6, 13, 14, 31].map(Echo.lightFor), [0.42, 0.42, 0.32, 0.32, 0.22, 0.22]);
  assert.deepEqual(Echo.TONES, [415, 310, 252, 209]);
});

test("Bricks walls are random shapes with plenty of bricks", () => {
  const shapes = new Set();
  for (let s = 1; s <= 60; s++) {
    const w = Bricks.wall(1, Bricks.rng(s));
    shapes.add(w.shape);
    assert.ok(w.cells.filter(Boolean).length >= 34, w.shape);
  }
  assert.ok(shapes.size >= 8, [...shapes].join());
});

test("Bricks: the ball waits on the paddle, bounces off it, and a miss costs a ball", () => {
  const g = new Bricks.Game(Bricks.rng(3));
  g.movePaddle(100);
  assert.ok(g.stuck);
  assert.equal(g.bx, g.px);
  g.launch();
  assert.ok(!g.stuck && g.vy < 0);
  // drop the ball beside the paddle
  g.movePaddle(Bricks.Game.W - 40); g.bx = 20; g.by = 300; g.vx = 0; g.vy = 300;
  const lives = g.lives;
  for (let i = 0; i < 120 && !g.stuck; i++) g.step(1 / 60);
  assert.equal(g.lives, lives - 1);
  assert.ok(g.stuck);
});

test("Bricks: a played game breaks bricks and clears walls", () => {
  const g = new Bricks.Game(Bricks.rng(11));
  const start = g.left;
  let t = 0;
  g.launch();
  while (!g.over && g.level < 2 && t < 600) {
    g.movePaddle(g.bx); // a paddle that always follows the ball never misses
    if (g.stuck) g.launch();
    g.step(1 / 60);
    t += 1 / 60;
  }
  assert.ok(g.level >= 2 || g.left < start, "level " + g.level + " left " + g.left);
  assert.ok(g.score > 0);
});

test("Pegs levels are random, spaced apart, inside the field, with about a quarter targets", () => {
  const seen = new Set();
  for (let s = 1; s <= 30; s++) {
    const L = new Pegs.Level(Pegs.rng(s));
    seen.add(L.pieces.slice().sort().join());
    assert.ok(L.pegs.length >= 50, "pegs " + L.pegs.length);
    const orange = L.pegs.filter((p) => p.kind === Pegs.ORANGE).length;
    assert.equal(orange, L.orange);
    assert.ok(orange >= 12 && orange <= 25);
    for (let i = 0; i < L.pegs.length; i++) {
      const p = L.pegs[i];
      assert.ok(p.x >= 18 && p.x <= Pegs.Game.W - 18 && p.y >= 90 && p.y <= Pegs.Game.BOTTOM);
      for (let j = i + 1; j < L.pegs.length; j++) assert.ok(Math.hypot(p.x - L.pegs[j].x, p.y - L.pegs[j].y) >= 20);
    }
  }
  assert.ok(seen.size >= 25);
});

test("Pegs: one bonus peg a shot, multipliers, and hit pegs clear when the ball leaves", () => {
  assert.deepEqual([0, 9, 10, 15, 19, 22, 25].map(Pegs.multiplier), [1, 1, 2, 3, 5, 10, 10]);
  const g = new Pegs.Game(Pegs.rng(4));
  assert.equal(g.level.pegs.filter((p) => p.kind === Pegs.PURPLE).length, 1);
  assert.ok(g.shoot(0));
  assert.ok(!g.shoot(0), "one ball at a time");
  let ends = [], t = 0;
  while (g.ball && t < 60) { g.step(1 / 60).forEach((e) => { if (e.t === "end") ends.push(e); }); t += 1 / 60; }
  assert.equal(ends.length, 1);
  assert.ok(ends[0].lit.length > 0, "a straight-down shot hits something");
  assert.ok(ends[0].lit.every((p) => p.gone));
  assert.ok(g.score > 0);
  assert.equal(g.balls, 9 + ends[0].free);
  assert.equal(g.level.pegs.filter((p) => p.kind === Pegs.PURPLE && !p.gone).length, 1);
});

test("Pegs: only the solid pegs have to go; the last one opens the buckets and finishes the level", () => {
  const g = new Pegs.Game(Pegs.rng(9));
  const targets = g.level.pegs.filter((p) => p.kind === Pegs.ORANGE);
  targets.slice(1).forEach((p) => { p.gone = true; });
  g.cleared = targets.length - 1;
  const last = targets[0];
  g.shoot(0);
  g.ball.x = last.x; g.ball.y = last.y - 20; g.ball.vx = 0; g.ball.vy = 200;
  let t = 0, ev = [];
  while (g.ball && t < 60) { ev.push(...g.step(1 / 60)); t += 1 / 60; }
  assert.ok(ev.some((e) => e.t === "fever"));
  assert.equal(g.orangeLeft(), 0);
  assert.ok(g.left() > 0, "plain pegs can stay");
  assert.ok(ev.some((e) => e.t === "bucket"));
  const end = ev.find((e) => e.t === "end");
  assert.ok(end.done && g.done);
  assert.equal(end.bonus, g.balls * 10000);
  g.next();
  assert.equal(g.levelNo, 2);
  assert.equal(g.balls, 10);
});

test("Pegs: random shots never hang, and a stuck ball is freed", () => {
  for (let s = 1; s <= 15; s++) {
    const g = new Pegs.Game(Pegs.rng(s));
    const r = Pegs.rng(s + 100);
    for (let k = 0; k < 10 && !g.over && !g.done; k++) {
      g.shoot((r() - 0.5) * 2.6);
      let t = 0;
      while (g.ball && t < 40) { g.step(1 / 60); t += 1 / 60; }
      assert.ok(!g.ball, "seed " + s + " shot " + k + " still going");
    }
  }
});

test("Pegs: the free-ball cup catches a ball touching its outside walls, but not one beside them", () => {
  const W = Pegs.Game.CUP.w;
  for (const [dx, caught] of [[0, true], [-(W / 2 + 5), true], [-(W / 2 + 9), false]]) {
    const g = new Pegs.Game(Pegs.rng(2));
    g.level.pegs.forEach((p) => { p.gone = p.y > 200; });
    g.shoot(0);
    g.t = Math.PI / 2 / 0.9; // the cup at the end of its run, standing still for a moment
    const cx = g.cupX();
    g.ball.x = cx + dx; g.ball.y = Pegs.Game.CUP.y - 12; g.ball.vx = 0; g.ball.vy = 30;
    let ev = [];
    for (let k = 0; k < 20 && g.ball; k++) ev = ev.concat(g.step(1 / 120));
    assert.equal(ev.some((e) => e.t === "cup"), caught, "dx " + dx);
  }
});

// ---------- Luckism. ----------
const Blackjack = require("../src/js/blackjack.js");
const Craps = require("../src/js/craps.js");
const Roulette = require("../src/js/roulette.js");

// a shoe that deals the given cards in order (ranks: 1 = ace, 11-13 = faces)
function stacked(ranks) {
  const shoe = new Blackjack.Shoe(seeded(1));
  shoe.cards = ranks.slice().reverse().map((r) => ({ r, s: 0 }));
  shoe.low = () => false;
  return shoe;
}

test("Blackjack scores soft and hard hands", () => {
  const S = (...r) => Blackjack.score(r.map((x) => ({ r: x, s: 0 })));
  assert.deepEqual(S(1, 6), { total: 17, soft: true });
  assert.deepEqual(S(1, 6, 10), { total: 17, soft: false });
  assert.equal(S(1, 1, 9).total, 21);
  assert.equal(S(13, 12, 2).total, 22);
  assert.ok(Blackjack.isBlackjack([{ r: 1, s: 0 }, { r: 12, s: 1 }]));
});

test("Blackjack: natural pays 3 to 2; the dealer draws to 17 and stands on soft 17", () => {
  // deal order: player, dealer, player, dealer
  let r = new Blackjack.Round(stacked([1, 9, 13, 7]), 10);
  assert.equal(r.phase, "done");
  assert.equal(r.hands[0].result, "blackjack");
  assert.equal(r.payout(), 25);
  r = new Blackjack.Round(stacked([10, 1, 8, 6]), 10); // dealer soft 17 stands
  r.insure(false);
  r.stand();
  assert.deepEqual([r.dealer.length, r.hands[0].result], [2, "win"]);
  r = new Blackjack.Round(stacked([10, 10, 7, 5, 10]), 10); // dealer 15 draws a 10: bust
  r.stand();
  assert.equal(r.hands[0].result, "win");
  assert.equal(r.payout(), 20);
});

test("Blackjack: under an ace, insurance is offered first, then the dealer checks for blackjack", () => {
  let r = new Blackjack.Round(stacked([10, 1, 9, 13]), 10);
  assert.equal(r.phase, "insurance");
  assert.ok(!r.can("hit"));
  r.insure(true);
  assert.equal(r.phase, "done");
  assert.equal(r.hands[0].result, "lose");
  assert.equal(r.staked(), 15);
  assert.equal(r.payout(), 15); // insurance 5 pays 2 to 1: the hand's loss is covered
  r = new Blackjack.Round(stacked([10, 1, 9, 7]), 10);
  r.insure(true);
  assert.equal(r.phase, "play"); // no blackjack: play on, insurance lost
  r.stand();
  assert.equal(r.payout(), 20);
  assert.equal(r.staked(), 15);
  // under a ten: checked straight away, no insurance
  r = new Blackjack.Round(stacked([10, 13, 9, 1]), 10);
  assert.equal(r.phase, "done");
  assert.equal(r.hands[0].result, "lose");
  // 3 to 2 on an odd bet rounds the half credit up
  r = new Blackjack.Round(stacked([1, 9, 13, 7]), 5);
  assert.equal(r.payout(), 13);
});

test("Blackjack: double takes one card and doubles the bet; split makes two hands", () => {
  let r = new Blackjack.Round(stacked([6, 10, 5, 7, 10, 10]), 10);
  assert.equal(r.cost("double"), 10);
  r.double();
  assert.equal(r.hands[0].bet, 20);
  assert.equal(r.hands[0].cards.length, 3);
  assert.equal(r.phase, "done"); // dealer 17 vs 21
  assert.equal(r.hands[0].result, "win");
  r = new Blackjack.Round(stacked([8, 10, 8, 9, 3, 2]), 10);
  assert.ok(r.can("split"));
  r.split();
  assert.equal(r.hands.length, 2);
  assert.deepEqual(r.hands.map((h) => h.cards.map((c) => c.r)), [[8, 3], [8, 2]]);
  assert.equal(r.staked(), 20);
});

test("Craps: come-out naturals, craps, the point, and odds at true odds", () => {
  let t = new Craps.Table();
  t.bets.pass = 10; t.bets.dont = 10;
  let r = t.roll(5, 6);
  assert.deepEqual(r.results.map((x) => [x.spot, x.paid]), [["pass", 20], ["dont", 0]]);
  t.bets.dont = 10;
  r = t.roll(6, 6);
  assert.deepEqual(r.results.map((x) => [x.spot, x.paid]), [["dont", 10]]); // 12 ties
  t.bets.pass = 10;
  t.roll(2, 2);
  assert.equal(t.point, 4);
  assert.ok(!t.canBet("pass", 5) && !t.canTake("pass"));
  assert.ok(t.canBet("passOdds", 30) && !t.canBet("passOdds", 35)); // 3x on 4
  t.bets.passOdds = 30;
  r = t.roll(3, 1);
  assert.deepEqual(r.results.map((x) => [x.spot, x.paid]), [["pass", 20], ["passOdds", 90]]);
  assert.equal(t.point, 0);
  assert.equal(Craps.trueOdds(6, 25), 30);
  assert.equal(Craps.trueOdds(5, 5), 8); // 7.5 rounds up
  assert.equal(Craps.layOdds(4, 20), 10);
  // one-roll bets
  t.bets.field = 10; t.bets.any7 = 10; t.bets.anyCraps = 10;
  r = t.roll(1, 1);
  assert.deepEqual(r.results.map((x) => [x.spot, x.paid]), [["field", 30], ["any7", 0], ["anyCraps", 80]]);
});

test("Roulette: a single-zero wheel and its payouts", () => {
  assert.equal(Roulette.WHEEL.length, 37);
  assert.deepEqual([...Roulette.WHEEL].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i));
  assert.equal(Roulette.pays("n17", 17), 35);
  assert.equal(Roulette.pays("red", 0), -1);
  assert.equal(Roulette.pays("black", 17), 1);
  assert.equal(Roulette.pays("d2", 17), 2);
  assert.equal(Roulette.pays("c2", 17), 2);
  assert.equal(Roulette.pays("c1", 17), -1);
  assert.deepEqual(Roulette.settle({ n17: 5, red: 10, even: 10 }, 17), { paid: 180, won: 175, lost: 20 });
  // the house edge is one pocket in 37 for every bet
  for (const k of ["n5", "red", "odd", "high", "d1", "c3"]) {
    let back = 0;
    for (let n = 0; n <= 36; n++) { const m = Roulette.pays(k, n); if (m >= 0) back += m + 1; }
    assert.equal(back, 36, k);
  }
});

test("Credits start at 500, can't go below zero, and only whole credits are added", () => {
  const store = {};
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  try {
    const C = require("../src/js/credits.js");
    assert.equal(C.get(), 500);
    assert.ok(C.take(200));
    assert.ok(!C.take(400));
    assert.equal(C.get(), 300);
    C.add(12.7);
    C.add(-5);
    assert.equal(C.get(), 312);
  } finally { delete global.localStorage; }
});
