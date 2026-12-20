// Chess rules and computer levels (src/js/chess-core.js).
const test = require("node:test");
const assert = require("node:assert");
const C = require("../src/js/chess-core.js");

test("move generation matches the standard perft counts", () => {
  const cases = [
    [C.START, [20, 400, 8902]],
    ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039]], // castling, en passant, promotions
    ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812]],
    ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
    ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486]],
  ];
  for (const [fen, want] of cases) {
    const p = new C.Position(fen);
    assert.deepEqual(want.map((_, i) => p.perft(i + 1)), want, fen);
    assert.equal(p.fen(), fen, "make/unmake leaves the position as it was");
  }
});

test("the game knows checkmate, stalemate and the draws", () => {
  const after = (moves) => { const p = new C.Position(); for (const m of moves) p.make(p.find(m)); return p; };
  assert.equal(after(["f2f3", "e7e5", "g2g4", "d8h4"]).state(), "checkmate");
  assert.equal(new C.Position("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").state(), "stalemate");
  assert.equal(new C.Position("8/8/4k3/8/8/3NK3/8/8 w - - 0 1").state(), "material");
  assert.equal(new C.Position("8/8/4k3/8/8/3BK3/8/8 w - - 0 1").state(), "material");
  assert.equal(new C.Position("8/8/4k3/8/8/3RK3/8/8 w - - 0 1").state(), "playing");
  assert.equal(new C.Position("8/8/4k3/8/8/3RK3/8/8 w - - 100 80").state(), "fifty");
  assert.equal(after(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]).state(), "repetition");
  // castling through check isn't allowed
  const p = new C.Position("r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1");
  assert.ok(!p.find("e1g1"), "can't castle while f1 is attacked... or in check");
  assert.ok(new C.Position("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1").find("e1g1"));
});

test("every level plays a legal move, and levels 2 to 5 take a mate in one", () => {
  const moves = ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6"]; // Qxf7 is mate
  for (let lv = 1; lv <= 5; lv++) {
    const mv = C.think(moves, lv, 42);
    const p = new C.Position();
    for (const m of moves) p.make(p.find(m));
    assert.ok(p.find(mv), `level ${lv} played ${mv}`);
    if (lv >= 2) assert.equal(mv, "h5f7", `level ${lv} mates`);
  }
});

test("the strongest level sees mates a few moves deep", () => {
  const mv = C.think([], 5, 1); // from the start, just legal and fast
  assert.ok(new C.Position().find(mv));
  // mate in 2: 1. Qd8+ Bxd8 2. Re8#
  const p = new C.Position("r1b2k1r/ppp1bppp/8/1B1Q4/5q2/2P5/PPP2PPP/R3R1K1 w - - 1 1");
  const s = new C.Search(p, {});
  const r = s.think(64, 1500);
  assert.ok(r.score >= C.MATE - 4, "sees a mate in 2: " + C.uci(r.move) + " " + r.score);
  p.make(r.move);
  const reply = p.legal();
  assert.ok(reply.length > 0);
  // whatever black does, white mates next move
  for (const m of reply) {
    p.make(m);
    const s2 = new C.Search(p, {}).think(4, 500);
    assert.ok(s2.score >= C.MATE - 2, "mate follows " + C.uci(m));
    p.unmake();
  }
});
