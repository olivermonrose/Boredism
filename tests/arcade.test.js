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

test("Tetrism brings each new piece in whole, at the very top of the well", () => {
  const e = new Engine({ random: seeded(4) });
  const rows = () => Engine.ROT[e.cur.t][0].map((b) => b[1] + e.cur.y);
  const seen = new Set();
  while (seen.size < 7) {
    seen.add(e.cur.t);
    assert.equal(Math.min(...rows()), Engine.HIDDEN, e.cur.t + " starts in the top row, all of it in view");
    e.next();
  }
  // a stack in the way: it comes in higher, and the game goes on
  for (const top of [3, 2]) {
    for (let r = 0; r < Engine.ROWS; r++) for (let c = 0; c < Engine.COLS; c++) e.board[r][c] = r >= top && c ? "J" : "";
    e.spawn("T");
    assert.ok(!e.over && Math.max(...rows()) === top - 1, "just above a stack that reaches row " + top);
  }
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

test("Pegs: in fever the ball bounces off the bin posts and always lands in a bin", () => {
  const T = Pegs.Game.TRAY, W = Pegs.Game.W;
  for (let x = 2; x < W - 2; x += 7) {
    const g = new Pegs.Game(Pegs.rng(x));
    g.level.pegs.forEach((p) => { p.gone = true; });
    g.fever = true;
    g.shoot(0);
    g.ball.x = x; g.ball.y = T.top - 60; g.ball.vx = 0; g.ball.vy = 60;
    let ev = [], t = 0;
    while (g.ball && t < 10) { ev = ev.concat(g.step(1 / 60)); t += 1 / 60; }
    const bin = ev.find((e) => e.t === "bucket");
    assert.ok(bin, "x " + x + " lands in a bin");
    const k = Math.floor(x / (W / 5));
    const postNear = Math.min(...[0, 1, 2, 3, 4, 5].map((j) => Math.abs(x - j * W / 5))) < T.post + Pegs.Game.BR;
    if (!postNear) assert.equal(bin.k, k, "x " + x + " falls straight in");
    else assert.ok(ev.some((e) => e.t === "post"), "x " + x + " touches a post");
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

// ---------- Recallism. ----------
const RecallSets = require("../src/data/recall.js");
const Recall = require("../src/js/recall.js");
const Answers = require("../src/js/answers.js");
test("Recallism: 47 presidents in order; a shared last name fills every one", () => {
  const P = RecallSets.presidents;
  assert.equal(P.items.length, 47);
  assert.equal(P.items[0].name, "George Washington");
  assert.equal(P.items[46].name, "Donald Trump");
  const g = new Recall.Game(P, Answers);
  assert.equal(g.match("Washingto"), null);
  assert.deepEqual(g.name(g.match("ADAMS").key), [1, 5]);
  assert.deepEqual(g.name(g.match("grover cleveland").key), [21, 23]);
  assert.deepEqual(g.name(g.match("Donald Trump").key), [44, 46]);
  assert.deepEqual(g.name(g.match("van buren").key), [7]);
  assert.equal(g.match("adams"), null, "already named");
  assert.equal(g.match("Martin Van Buren"), null);
  assert.ok(g.match("FDR") && g.match("FDR").key === "roosevelt");
  assert.equal(g.score(), 7);
});
test("Recallism: 118 elements, each in its own square of the periodic table, British spellings too", () => {
  const E = RecallSets.elements;
  assert.equal(E.items.length, 118);
  const at = (n) => E.items[n - 1];
  assert.deepEqual([at(1).row, at(1).col, at(2).col, at(5).col, at(26).col, at(57).row, at(57).col, at(71).col, at(72).col, at(118).row, at(118).col, at(103).row], [1, 1, 18, 13, 8, 9, 3, 17, 4, 7, 18, 10]);
  const spots = new Set(E.items.map((e) => e.row + "," + e.col));
  assert.equal(spots.size, 118);
  const g = new Recall.Game(E, Answers);
  ["aluminium", "sulphur", "caesium", "Oganesson"].forEach((w) => assert.ok(g.match(w), w));
  g.name("iron");
  assert.equal(g.score(), 1);
});

// ---------------------------------------------------------------- Logicism.
const Picture = require("../src/js/picture.js");
const Flip = require("../src/js/flip.js");
const Merge = require("../src/js/merge.js");

test("Picture: the numbers are the runs of filled squares in each line", () => {
  assert.deepEqual(Picture.runs([1, 1, 0, 1, 0, 0, 1, 1, 1]), [2, 1, 3]);
  assert.deepEqual(Picture.runs([0, 0, 0]), []);
  const c = Picture.cluesOf([[1, 0], [1, 1]]);
  assert.deepEqual(c, { rows: [[1], [2]], cols: [[2], [1]] });
  // a line of 5 with a run of 4 must have its middle three filled
  assert.deepEqual(Picture.solveLine([4], [-1, -1, -1, -1, -1]), [-1, 1, 1, 1, -1]);
});

test("Picture: every puzzle, at every size, can be solved by logic alone to the one picture", () => {
  for (const n of [5, 10, 15]) {
    for (let k = 0; k < 6; k++) {
      const p = Picture.generate(n, seeded(n * 100 + k));
      assert.equal(p.grid.length, n);
      const g = Picture.solve(p.clues);
      assert.deepEqual(g, p.grid, `size ${n} seed ${k}`);
      const fill = p.grid.flat().reduce((a, b) => a + b, 0) / (n * n);
      assert.ok(fill > 0.3 && fill < 0.8, `fill ${fill}`);
    }
  }
});

test("Flip: a tap flips the square and its neighbours; par taps always clear the board", () => {
  const b = Flip.press(new Array(25).fill(0), 0);
  assert.deepEqual([0, 1, 5].map((i) => b[i]), [1, 1, 1]);
  assert.equal(b.reduce((a, v) => a + v, 0), 3);
  assert.equal(Flip.press(Flip.press(new Array(25).fill(0), 12), 12).reduce((a, v) => a + v, 0), 0);
  for (let k = 0; k < 8; k++) {
    const g = Flip.generate(seeded(k + 1));
    assert.ok(g.par >= 6);
    assert.equal(Flip.par(g.board.slice()), g.par);
    assert.ok(g.board.some(Boolean));
  }
  // one tap from clear has par 1
  assert.equal(Flip.par(Flip.press(new Array(25).fill(0), 7)), 1);
});

test("Merge: equal tiles join once per move, scores add up, and a full locked board ends the game", () => {
  const g = new Merge.Game(seeded(3), { board: [2, 2, 2, 2, 4, 0, 4, 8, 0, 0, 0, 0, 0, 0, 0, 0], score: 0 });
  const r = g.move("left");
  assert.ok(r.moved);
  assert.deepEqual(g.board.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(g.board.slice(4, 6), [8, 8]);
  assert.equal(g.score, 16);
  assert.equal(g.board.filter(Boolean).length, 5); // 4 tiles left plus one new
  const stuck = new Merge.Game(seeded(1), { board: [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2], score: 0 });
  assert.equal(stuck.canMove(), false);
  assert.equal(stuck.move("up").moved, false);
  const one = new Merge.Game(seeded(2), { board: [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 0], score: 0 });
  one.move("right");
  assert.equal(one.board.filter(Boolean).length, 16);
});
