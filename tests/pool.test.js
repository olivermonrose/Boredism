// Pool (8-ball): table physics, rules and the computer.
const test = require("node:test");
const assert = require("node:assert");
const P = require("../src/js/pool.js");

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function only(balls) {
  const t = new P.Table();
  balls.forEach(([n, x, y]) => { t.x[n] = x; t.y[n] = y; t.on[n] = 1; });
  return t;
}
// a straight-in shot of ball n into the top right corner pocket
function straight(n) {
  const bx = P.L - 8, by = 8, d = Math.SQRT1_2;
  const t = only([[n, bx, by], [0, bx - d * 12, by + d * 12]]);
  return { t, angle: Math.atan2(-d, d) };
}

test("the rack: 15 balls in a triangle on the foot spot, the 8 in the middle, nothing touching", () => {
  const t = new P.Table();
  t.rack(seeded(3));
  assert.equal([...t.on].reduce((a, b) => a + b), 16);
  const mid = { x: P.FOOT.x + 2 * Math.sqrt(3) * (P.R + 0.004), y: P.FOOT.y };
  assert.ok(Math.abs(t.x[8] - mid.x) < 1e-9 && Math.abs(t.y[8] - mid.y) < 1e-9);
  for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) assert.ok(Math.hypot(t.x[i] - t.x[j], t.y[i] - t.y[j]) >= 2 * P.R, `${i} and ${j}`);
  // the back corners hold one solid and one stripe
  const back = [];
  for (let n = 1; n < 16; n++) if (Math.abs(t.x[n] - (P.FOOT.x + 4 * Math.sqrt(3) * (P.R + 0.004))) < 1e-6 && Math.abs(Math.abs(t.y[n] - P.FOOT.y) - 4 * (P.R + 0.004)) < 1e-6) back.push(n);
  assert.equal(back.length, 2);
  assert.ok((back[0] < 8) !== (back[1] < 8), "a solid and a stripe in the back corners " + back);
});

test("a straight shot pots the ball, the cue ball stops, and everything comes to rest", () => {
  const { t, angle } = straight(3);
  t.shoot(angle, 0.35);
  t.run();
  assert.deepEqual(t.potted, [3]);
  assert.equal(t.first, 3);
  assert.ok(t.on[0] && !t.moving());
  // draw brings the cue ball back toward where it came from
  const s = straight(3), x0 = s.t.x[0];
  s.t.shoot(s.angle, 0.45, 0, -1);
  s.t.run();
  assert.ok(s.t.x[0] < x0 - 3, "drawn back: " + s.t.x[0] + " < " + x0);
});

test("balls bounce off cushions and lose speed, and the break spreads the rack", () => {
  const t = only([[0, P.L / 2, P.W / 2]]);
  t.shoot(-Math.PI / 2 + 0.3, 0.4);
  t.run();
  assert.ok(t.rails >= 1 && t.on[0]);
  const b = new P.Table();
  b.rack(seeded(9));
  b.shoot(0, 1);
  b.run();
  let spread = 0;
  for (let n = 1; n < 16; n++) if (b.on[n] && Math.abs(b.x[n] - P.FOOT.x) > 6) spread++;
  assert.ok(spread + b.potted.length >= 6, "the break moved the rack apart");
});

test("8-ball rules: groups, fouls, ball in hand, and the 8", () => {
  // first legal pot after the break gives the group, and the turn continues
  let { t, angle } = straight(11);
  t.x[2] = 20; t.y[2] = 20; t.on[2] = 1; t.on[8] = 1; t.x[8] = 30; t.y[8] = 30;
  let r = new P.Rules(); r.isBreak = false; r.inHand = false; r.kitchen = false;
  let targets = r.targets(t, "p");
  t.shoot(angle, 0.35); t.run();
  let res = r.judge(t, targets);
  assert.ok(!res.foul && res.again);
  assert.equal(r.groups.p, "stripe"); assert.equal(r.groups.c, "solid"); assert.equal(r.turn, "p");
  // hitting the other group first is a foul: the computer gets ball in hand
  ({ t, angle } = straight(2));
  t.on[8] = 1; t.x[8] = 30; t.y[8] = 30; t.on[12] = 1; t.x[12] = 20; t.y[12] = 20;
  targets = r.targets(t, "p");
  t.shoot(angle, 0.35); t.run();
  res = r.judge(t, targets);
  assert.ok(res.foul && r.turn === "c" && r.inHand && r.why === "wrong");
  // potting the cue ball is a foul too
  ({ t, angle } = straight(2));
  r.turn = "c";
  t.on[8] = 1; t.x[8] = 30; t.y[8] = 30;
  targets = r.targets(t, "c");
  t.x[2] = P.L - 30; t.y[2] = 30; // out of the way: the cue ball runs into the pocket
  t.shoot(angle, 0.5); t.run();
  res = r.judge(t, targets);
  assert.ok(res.foul && r.why === "scratch" && t.on[0] && r.turn === "p");
  // the 8 early loses; the 8 after the group wins
  ({ t, angle } = straight(8));
  t.on[9] = 1; t.x[9] = 20; t.y[9] = 30;
  r = new P.Rules(); r.isBreak = false; r.groups = { p: "stripe", c: "solid" };
  targets = r.targets(t, "p");
  t.shoot(angle, 0.35); t.run();
  r.judge(t, targets);
  assert.ok(r.status === "over" && r.winner === "c" && r.why === "eight-early");
  ({ t, angle } = straight(8));
  r = new P.Rules(); r.isBreak = false; r.groups = { p: "stripe", c: "solid" };
  targets = r.targets(t, "p");
  assert.deepEqual(targets, [8]);
  assert.ok(r.onEight(t, "p"));
  const corner = P.POCKETS.findIndex((p) => !p.side && p.x > P.L && p.y < 0);
  t.shoot(angle, 0.35); t.run();
  assert.equal(t.pocketOf[8], corner);
  r.judge(t, targets, corner);
  assert.ok(r.status === "over" && r.winner === "p" && r.why === "eight", "the 8 in the called pocket wins");
  // the same shot with another pocket called loses
  ({ t, angle } = straight(8));
  r = new P.Rules(); r.isBreak = false; r.groups = { p: "stripe", c: "solid" };
  targets = r.targets(t, "p");
  t.shoot(angle, 0.35); t.run();
  r.judge(t, targets, 0);
  assert.ok(r.status === "over" && r.winner === "c" && r.why === "eight-pocket", "the 8 in another pocket loses");
});

test("on the 8 the computer calls the pocket it plays for", () => {
  const rnd = seeded(7);
  for (const hard of [true, false]) {
    const { t } = straight(8);
    t.on[12] = 1; t.x[12] = 15; t.y[12] = 26;
    const r = new P.Rules(); r.isBreak = false; r.inHand = false; r.kitchen = false; r.turn = "c"; r.groups = { p: "stripe", c: "solid" };
    const pl = P.plan(t, r, hard, rnd);
    assert.ok(pl.call >= 0 && pl.call < 6, "a pocket is called");
    t.shoot(pl.angle, pl.power, pl.spinX, pl.spinY); t.run();
    if (t.potted.includes(8)) assert.equal(t.pocketOf[8], pl.call, (hard ? "hard" : "normal") + " pots the 8 where it called");
  }
});

test("the computer finds a pot: Hard sinks a simple shot, Normal at least hits its own ball", () => {
  const rnd = seeded(5);
  for (const hard of [true, false]) {
    const { t } = straight(4);
    t.on[12] = 1; t.x[12] = 15; t.y[12] = 30;
    const r = new P.Rules(); r.isBreak = false; r.inHand = false; r.kitchen = false; r.turn = "c"; r.groups = { p: "stripe", c: "solid" };
    const pl = P.plan(t, r, hard, rnd);
    t.shoot(pl.angle, pl.power, pl.spinX, pl.spinY); t.run();
    assert.equal(t.first, 4, (hard ? "hard" : "normal") + " hits its ball first");
    if (hard) assert.ok(t.potted.includes(4), "hard pots it");
  }
});

test("pockets: a ball along the cushion drops in the corner; one driven into a jaw comes back out", () => {
  const t = only([[0, 20, P.R + 0.05]]);
  t.shoot(Math.PI, 0.3);
  t.run();
  assert.deepEqual(t.potted, [0], "rolled along the cushion into the corner");
  const side = P.POCKETS.find((p) => p.side && p.y < 0), jx = side.jaws[1][0];
  const j = only([[0, jx, 10]]);
  j.shoot(-Math.PI / 2, 0.3);
  j.run();
  assert.ok(j.on[0] && j.rails >= 1 && j.y[0] > 2, "bounced off the jaw: " + j.y[0]);
  const s = only([[0, P.L / 2, 10]]);
  s.shoot(-Math.PI / 2, 0.3);
  s.run();
  assert.deepEqual(s.potted, [0], "straight into the side pocket");
});
