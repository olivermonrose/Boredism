/*
 * Pool (Gameism.): 8-ball against the computer, Normal or Hard.
 *
 * The table is in inches: a 64 by 32 playing surface (a little smaller than a
 * bar table, so the balls read well on a phone), balls 2.25 across. Corner
 * pockets are 4.6 across the mouth and side pockets 5.2, with angled facings
 * (142 degrees at the corners, 104 at the sides) that balls rattle off. It
 * steps at 480 Hz: rolling drag, ball-ball collisions, cushions and jaws as
 * line segments, and the cue ball's spin after the first hit (natural roll,
 * follow, draw), plus side spin off the cushions. The same steps run the shots
 * you see and the shots the computer tries out in its head.
 *
 * Rules (8-ball): break from behind the head string; the table is open
 * until someone pots a ball after the break, which gives them that group
 * (solids 1-7 or stripes 9-15). Pot your group, then the 8. Fouls (the cue
 * ball potted, nothing hit, or the wrong ball hit first) give the other
 * side ball in hand anywhere. On the 8 you call a pocket first: the 8 in that
 * pocket wins, in any other pocket (or early, or on a foul) loses; an 8
 * potted on the break is set back on its spot.
 *
 * Drawing: the table is painted once to a layer; each ball is a small sphere
 * painted pixel by pixel from its own turning (it rolls as it moves), with
 * its number in a disc on each side.
 *
 * Records: "pool:stats" { normal, hard: { played, won, streak, best } } and
 * "best:pool" { normal, hard } (best win streaks).
 */
(function (root) {
  "use strict";
  var L = 64, W = 32, R = 1.125;
  var CM = 3.25, SM = 2.6, CUSH = 1.5, RAILW = 2.8, RAIL = CUSH + RAILW;
  var DT = 1 / 480, A = 10, K = 0.95, E_BALL = 0.95, E_RAIL = 0.75, VMAX = 300, STOP = 0.6, SLIP = 0.12;
  var HEAD = L / 4, FOOT = { x: L * 3 / 4, y: W / 2 };
  var COT_C = 1 / Math.tan(38 * Math.PI / 180), TAN_S = Math.tan(14 * Math.PI / 180);
  var POCKETS = [], SEGS = [];
  (function build() {
    function seg(a, b, kind) {
      var dx = b[0] - a[0], dy = b[1] - a[1];
      SEGS.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], dx: dx, dy: dy, l2: dx * dx + dy * dy, kind: kind });
    }
    function corner(cx, cy, sx, sy) {
      // (sx, sy) points into the table
      var j1 = [cx + sx * CM, cy], e1 = [cx + sx * (CM - COT_C * CUSH), cy - sy * CUSH];
      var j2 = [cx, cy + sy * CM], e2 = [cx - sx * CUSH, cy + sy * (CM - COT_C * CUSH)];
      seg(j1, e1, 3); seg(j2, e2, 3);
      var mx = (j1[0] + j2[0]) / 2, my = (j1[1] + j2[1]) / 2, ix = -sx * Math.SQRT1_2, iy = -sy * Math.SQRT1_2;
      var ax = mx + ix, ay = my + iy, tx = sx * Math.SQRT1_2, ty = -sy * Math.SQRT1_2;
      POCKETS.push({ x: cx - sx * 0.55, y: cy - sy * 0.55, r: 2.25, dr: 2.25, side: false, jaws: [j1, j2], ends: [e1, e2],
        aims: [[ax, ay], [ax + tx * 0.5, ay + ty * 0.5], [ax - tx * 0.5, ay - ty * 0.5]], ax: ax, ay: ay });
    }
    function side(cy, sy) {
      var mx = L / 2, j1 = [mx - SM, cy], e1 = [mx - SM + TAN_S * CUSH, cy - sy * CUSH], j2 = [mx + SM, cy], e2 = [mx + SM - TAN_S * CUSH, cy - sy * CUSH];
      seg(j1, e1, 3); seg(j2, e2, 3);
      var ay = cy - sy * 0.6;
      POCKETS.push({ x: mx, y: cy - sy * 1.9, r: 2.3, dr: 2.15, side: true, jaws: [j1, j2], ends: [e1, e2],
        aims: [[mx, ay], [mx - 0.6, ay], [mx + 0.6, ay]], ax: mx, ay: ay });
    }
    corner(0, 0, 1, 1); side(0, 1); corner(L, 0, -1, 1);
    corner(0, W, 1, -1); side(W, -1); corner(L, W, -1, -1);
    // the cushion noses between the pockets
    seg([CM, 0], [L / 2 - SM, 0], 1); seg([L / 2 + SM, 0], [L - CM, 0], 1);
    seg([CM, W], [L / 2 - SM, W], 1); seg([L / 2 + SM, W], [L - CM, W], 1);
    seg([0, CM], [0, W - CM], 2); seg([L, CM], [L, W - CM], 2);
  })();
  var EDGE = R + 0.001;
  function solid(n) { return n >= 1 && n <= 7; }
  function stripe(n) { return n >= 9 && n <= 15; }
  // a ball centred at (x, y) is in pocket p's hole
  function inPocket(x, y) {
    for (var p = 0; p < 6; p++) {
      var P = POCKETS[p], dx = x - P.x, dy = y - P.y;
      if (dx * dx + dy * dy < P.r * P.r) return p;
    }
    return -1;
  }
  // a ball centred at (x, y) touches a cushion or jaw
  function onCushion(x, y) {
    if (x > EDGE && x < L - EDGE && y > EDGE && y < W - EDGE) return false;
    if (x < -CUSH || x > L + CUSH || y < -CUSH || y > W + CUSH) return true;
    for (var k = 0; k < SEGS.length; k++) {
      var s = SEGS[k], u = ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.l2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      var qx = x - s.ax - s.dx * u, qy = y - s.ay - s.dy * u;
      if (qx * qx + qy * qy < R * R) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- table
  function Table() {
    this.x = new Float64Array(16); this.y = new Float64Array(16);
    this.vx = new Float64Array(16); this.vy = new Float64Array(16);
    this.on = new Uint8Array(16);
    this.spinX = 0; this.spinY = 0; this.travel = 0;
    this.slipX = 0; this.slipY = 0; this.slipT = 0;
    this.first = -1; this.potted = []; this.rails = 0; this.pocketOf = new Int8Array(16).fill(-1);
    this.events = null; // a list to fill with sounds, or null
  }
  Table.prototype.clone = function () {
    var t = new Table();
    t.x.set(this.x); t.y.set(this.y); t.vx.set(this.vx); t.vy.set(this.vy); t.on.set(this.on);
    return t;
  };
  Table.prototype.rack = function (rnd) {
    rnd = rnd || Math.random;
    // the 8 in the middle, a solid and a stripe in the back corners, the rest mixed
    var rest = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
    var s = 1 + Math.floor(rnd() * 7), st = 9 + Math.floor(rnd() * 7);
    rest.splice(rest.indexOf(s), 1); rest.splice(rest.indexOf(st), 1);
    for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    var corners = rnd() < 0.5 ? [s, st] : [st, s], k = 0;
    this.on.fill(0); this.vx.fill(0); this.vy.fill(0);
    var gap = 0.004, dx = Math.sqrt(3) * (R + gap);
    for (var row = 0; row < 5; row++) for (var c = 0; c <= row; c++) {
      var ball;
      if (row === 2 && c === 1) ball = 8;
      else if (row === 4 && c === 0) ball = corners[0];
      else if (row === 4 && c === 4) ball = corners[1];
      else ball = rest[k++];
      this.x[ball] = FOOT.x + row * dx;
      this.y[ball] = FOOT.y + (c - row / 2) * 2 * (R + gap);
      this.on[ball] = 1;
    }
    this.x[0] = HEAD; this.y[0] = W / 2; this.on[0] = 1;
  };
  Table.prototype.moving = function () {
    if (this.slipT > 0 && this.on[0]) return true;
    for (var i = 0; i < 16; i++) if (this.on[i] && (this.vx[i] || this.vy[i])) return true;
    return false;
  };
  Table.prototype.shoot = function (angle, power, spinX, spinY) {
    var v = Math.max(0, Math.min(1, power)) * VMAX;
    this.vx[0] = Math.cos(angle) * v; this.vy[0] = Math.sin(angle) * v;
    this.spinX = spinX || 0; this.spinY = spinY || 0; this.travel = 0;
    this.slipX = this.slipY = this.slipT = 0;
    this.first = -1; this.potted = []; this.rails = 0; this.pocketOf.fill(-1);
  };
  Table.prototype.free = function (px, py, skip) {
    if (px < R || px > L - R || py < R || py > W - R) return false;
    for (var i = 0; i < 16; i++) if (i !== skip && this.on[i] && (this.x[i] - px) * (this.x[i] - px) + (this.y[i] - py) * (this.y[i] - py) < 4 * R * R + 0.01) return false;
    return true;
  };
  // put ball n on (or near) a spot, moving along the table's length until it's free
  Table.prototype.spot = function (n, px, py, dir) {
    var x = px;
    for (var tries = 0; tries < 200 && !this.free(x, py, n); tries++) x += (dir || 1) * 0.5;
    this.x[n] = Math.max(R, Math.min(L - R, x)); this.y[n] = py; this.vx[n] = this.vy[n] = 0; this.on[n] = 1;
  };
  function ev(t, e) { if (t.events) t.events.push(e); }
  Table.prototype.step = function () {
    var x = this.x, y = this.y, vx = this.vx, vy = this.vy, on = this.on, i, j;
    if (this.slipT > 0) {
      // the cue ball's spin grips the cloth after the first hit
      if (on[0]) { vx[0] += this.slipX * DT; vy[0] += this.slipY * DT; }
      this.slipT -= DT;
    }
    for (i = 0; i < 16; i++) {
      if (!on[i] || !(vx[i] || vy[i])) continue;
      var sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]), dec = (A + K * sp) * DT;
      if (dec >= sp || sp < STOP) { if (!(i === 0 && this.slipT > 0)) { vx[i] = vy[i] = 0; continue; } }
      else { var f = (sp - dec) / sp; vx[i] *= f; vy[i] *= f; }
      x[i] += vx[i] * DT; y[i] += vy[i] * DT;
      if (i === 0 && this.first < 0) this.travel += sp * DT;
    }
    var D2 = 4 * R * R;
    for (i = 0; i < 15; i++) {
      if (!on[i]) continue;
      for (j = i + 1; j < 16; j++) {
        if (!on[j] || !(vx[i] || vy[i] || vx[j] || vy[j])) continue;
        var dx = x[j] - x[i], dy = y[j] - y[i], d2 = dx * dx + dy * dy;
        if (d2 >= D2 || d2 === 0) continue;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, over = 2 * R - d;
        x[i] -= nx * over / 2; y[i] -= ny * over / 2; x[j] += nx * over / 2; y[j] += ny * over / 2;
        var rel = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
        if (rel <= 0) continue;
        var firstHit = i === 0 && this.first < 0, ux = 0, uy = 0, s0 = 0;
        if (firstHit) { this.first = j; s0 = Math.sqrt(vx[0] * vx[0] + vy[0] * vy[0]); ux = vx[0] / s0; uy = vy[0] / s0; }
        var imp = rel * (1 + E_BALL) / 2;
        vx[i] -= imp * nx; vy[i] -= imp * ny; vx[j] += imp * nx; vy[j] += imp * ny;
        if (firstHit && s0 > 0) {
          // spin at contact: struck high or low, it relaxes toward a natural roll
          // as the ball travels; afterwards the ball heads toward (5v + 2w) / 7
          var reach = 8 + s0 * 0.06, sig = 1 + (3.5 * this.spinY - 1) * Math.exp(-this.travel / reach);
          var wx = sig * s0 * ux, wy = sig * s0 * uy;
          this.slipX = 2 * (wx - vx[0]) / 7 / SLIP; this.slipY = 2 * (wy - vy[0]) / 7 / SLIP; this.slipT = SLIP;
          this.spinY = 0;
        }
        ev(this, { t: "ball", v: rel });
      }
    }
    for (i = 0; i < 16; i++) {
      if (!on[i]) continue;
      if (x[i] > EDGE && x[i] < L - EDGE && y[i] > EDGE && y[i] < W - EDGE) continue; // clear of every cushion and pocket
      var hit = 0;
      for (var k = 0; k < SEGS.length; k++) {
        var s = SEGS[k], u = ((x[i] - s.ax) * s.dx + (y[i] - s.ay) * s.dy) / s.l2;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        var qx = s.ax + s.dx * u, qy = s.ay + s.dy * u, ex = x[i] - qx, ey = y[i] - qy, e2 = ex * ex + ey * ey;
        if (e2 >= R * R || e2 === 0) continue;
        var e = Math.sqrt(e2), mx = ex / e, my = ey / e, vn = vx[i] * mx + vy[i] * my;
        x[i] = qx + mx * R; y[i] = qy + my * R;
        if (vn < 0) { vx[i] -= (1 + E_RAIL) * vn * mx; vy[i] -= (1 + E_RAIL) * vn * my; hit = s.kind; }
      }
      if (hit) {
        this.rails++;
        if (i === 0 && this.spinX && this.first >= 0 && hit < 3) {
          // side spin pushes the cue ball along the cushion as it comes off
          var spd = Math.sqrt(vx[0] * vx[0] + vy[0] * vy[0]);
          if (hit === 1) vx[0] += this.spinX * 0.3 * spd * (y[0] < W / 2 ? 1 : -1);
          else vy[0] += this.spinX * 0.3 * spd * (x[0] < L / 2 ? -1 : 1);
          this.spinX *= 0.4;
        }
        ev(this, { t: "rail", v: Math.abs(vx[i]) + Math.abs(vy[i]) });
      }
      var pk = inPocket(x[i], y[i]);
      if (pk < 0 && (x[i] < -CUSH || x[i] > L + CUSH || y[i] < -CUSH || y[i] > W + CUSH)) pk = nearestPocket(x[i], y[i]);
      if (pk >= 0) {
        ev(this, { t: "pot", n: i, x: x[i], y: y[i], p: pk, vx: vx[i], vy: vy[i] });
        on[i] = 0; vx[i] = vy[i] = 0;
        if (i === 0) this.slipT = 0;
        this.potted.push(i);
        this.pocketOf[i] = pk;
      }
    }
  };
  function nearestPocket(px, py) {
    var best = 0, bd = Infinity;
    for (var p = 0; p < 6; p++) { var d = (px - POCKETS[p].x) * (px - POCKETS[p].x) + (py - POCKETS[p].y) * (py - POCKETS[p].y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  // run a shot to the end (for the computer's look-ahead)
  Table.prototype.run = function () {
    for (var n = 0; n < 480 * 30; n++) { this.step(); if ((n & 31) === 0 && !this.moving()) break; }
  };

  // ---------------------------------------------------------------- rules
  function Rules() {
    this.groups = { p: null, c: null };
    this.turn = "p";
    this.isBreak = true;
    this.inHand = true; // the breaker places the cue ball behind the head string
    this.kitchen = true;
    this.status = "playing";
    this.winner = null;
    this.why = "";
  }
  Rules.prototype.clone = function () {
    var r = new Rules();
    r.groups = { p: this.groups.p, c: this.groups.c };
    r.turn = this.turn; r.isBreak = this.isBreak; r.inHand = this.inHand; r.kitchen = this.kitchen;
    r.status = this.status; r.winner = this.winner;
    return r;
  };
  function other(s) { return s === "p" ? "c" : "p"; }
  // the balls side s has to hit first (and pot), on table t
  Rules.prototype.targets = function (t, s) {
    var g = this.groups[s], out = [];
    for (var n = 1; n < 16; n++) {
      if (!t.on[n] || n === 8) continue;
      if (!g || (g === "solid" ? solid(n) : stripe(n))) out.push(n);
    }
    if (g && !out.length && t.on[8]) out.push(8);
    if (!g && !out.length && t.on[8]) out.push(8);
    return out;
  };
  // side s is shooting at the 8 (and has to call a pocket)
  Rules.prototype.onEight = function (t, s) {
    var tg = this.targets(t, s);
    return !this.isBreak && tg.length === 1 && tg[0] === 8;
  };
  Rules.prototype.left = function (t, s) {
    var g = this.groups[s];
    if (!g) return null;
    var c = 0;
    for (var n = 1; n < 16; n++) if (t.on[n] && (g === "solid" ? solid(n) : stripe(n))) c++;
    return c;
  };
  // after a shot on t (targets = what the shooter could hit, worked out before;
  // called = the pocket called for the 8); returns { foul, again }
  Rules.prototype.judge = function (t, targets, called) {
    var s = this.turn, potted = t.potted, cueIn = potted.indexOf(0) >= 0, eightIn = potted.indexOf(8) >= 0;
    var first = t.first, brk = this.isBreak;
    var foul = cueIn || first < 0 || (!brk && targets.indexOf(first) < 0);
    var why = cueIn ? "scratch" : first < 0 ? "miss" : foul ? "wrong" : "";
    this.isBreak = false;
    this.kitchen = false;
    if (eightIn) {
      if (brk) { t.spot(8, FOOT.x, FOOT.y, 1); eightIn = false; }
      else {
        var onEight = targets.length === 1 && targets[0] === 8;
        var rightPocket = t.pocketOf[8] === called;
        this.status = "over";
        this.winner = onEight && !foul && rightPocket ? s : other(s);
        this.why = !onEight ? "eight-early" : foul ? "eight-foul" : rightPocket ? "eight" : "eight-pocket";
        return { foul: foul, again: false };
      }
    }
    var balls = potted.filter(function (n) { return n !== 0 && n !== 8; });
    if (!this.groups[s] && !brk && !foul && balls.length) {
      var g = solid(balls[0]) ? "solid" : "stripe";
      this.groups[s] = g;
      this.groups[other(s)] = g === "solid" ? "stripe" : "solid";
    }
    var mine = this.groups[s];
    var scored = balls.some(function (n) { return !mine || (mine === "solid" ? solid(n) : stripe(n)); });
    var again = !foul && scored;
    if (foul) {
      this.turn = other(s);
      this.inHand = true;
      if (cueIn) t.spot(0, HEAD, W / 2, -1);
    } else {
      this.inHand = false;
      if (!again) this.turn = other(s);
    }
    this.why = why;
    return { foul: foul, again: again };
  };

  // ---------------------------------------------------------------- the computer
  function clearPath(t, ax, ay, bx, by, skipA, skipB) {
    var dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (var n = 0; n < 16; n++) {
      if (!t.on[n] || n === skipA || n === skipB) continue;
      var u = len2 ? ((t.x[n] - ax) * dx + (t.y[n] - ay) * dy) / len2 : 0;
      u = Math.max(0, Math.min(1, u));
      var qx = ax + dx * u - t.x[n], qy = ay + dy * u - t.y[n];
      if (qx * qx + qy * qy < 4 * R * R * 0.98) return false;
    }
    return true;
  }
  // how far a ball rolling from (ox, oy) to (ax, ay) passes the pocket's jaws (beyond touching)
  function jawClear(p, ox, oy, ax, ay) {
    var dx = ax - ox, dy = ay - oy, l2 = dx * dx + dy * dy, worst = Infinity;
    for (var k = 0; k < 2; k++) {
      var j = p.jaws[k], u = l2 ? ((j[0] - ox) * dx + (j[1] - oy) * dy) / l2 : 0;
      u = Math.max(0, Math.min(1, u));
      var qx = ox + dx * u - j[0], qy = oy + dy * u - j[1];
      worst = Math.min(worst, Math.sqrt(qx * qx + qy * qy));
    }
    return worst - R;
  }
  // the best line into pocket p for a ball at (ox, oy): { x, y, clear } or null
  function pocketLine(p, ox, oy) {
    var best = null, bc = 0.05;
    for (var k = 0; k < p.aims.length; k++) {
      var c = jawClear(p, ox, oy, p.aims[k][0], p.aims[k][1]);
      if (c > bc) { bc = c; best = p.aims[k]; }
    }
    return best ? { x: best[0], y: best[1], clear: bc } : null;
  }
  // distance a ball rolls slowing from v0 to v1
  function rollDist(v0, v1) { return (v0 - v1) / K - (A / (K * K)) * Math.log((A + K * v0) / (A + K * v1)); }
  function speedFor(d, vEnd) {
    var lo = vEnd, hi = 2000;
    for (var i = 0; i < 40; i++) { var m = (lo + hi) / 2; if (rollDist(m, vEnd) < d) lo = m; else hi = m; }
    return hi;
  }
  // every pot the shooter could try from the cue ball's spot: [{ ball, pocket, angle, power, cut, score }]
  function chances(t, targets, cx, cy) {
    var out = [];
    cx = cx === undefined ? t.x[0] : cx; cy = cy === undefined ? t.y[0] : cy;
    targets.forEach(function (n) {
      POCKETS.forEach(function (p, pi) {
        var ox = t.x[n], oy = t.y[n], line = pocketLine(p, ox, oy);
        if (!line) return;
        var dx = line.x - ox, dy = line.y - oy, d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 < 0.01) return;
        dx /= d2; dy /= d2;
        if (p.side && Math.abs(dy) < 0.55) return; // side pockets only take balls coming fairly square
        var gx = ox - dx * 2 * R, gy = oy - dy * 2 * R;
        if (gx < R * 0.9 || gx > L - R * 0.9 || gy < R * 0.9 || gy > W - R * 0.9) return;
        var ax = gx - cx, ay = gy - cy, d1 = Math.sqrt(ax * ax + ay * ay);
        if (d1 < 0.05) return;
        ax /= d1; ay /= d1;
        var cut = ax * dx + ay * dy;
        if (cut < 0.25) return;
        if (!clearPath(t, cx, cy, gx, gy, 0, n) || !clearPath(t, ox, oy, line.x, line.y, n, 0)) return;
        var vObj = speedFor(d2 + 2, 22), vHit = vObj / (cut * (1 + E_BALL) / 2), v0 = speedFor(d1, vHit);
        var score = cut * cut / (1 + (d1 + 1.6 * d2) / 45) * (p.side ? 0.8 : 1) * (0.75 + 0.25 * Math.min(1, line.clear / 0.5));
        out.push({ ball: n, pocket: pi, angle: Math.atan2(ay, ax), power: Math.min(1, v0 / VMAX), cut: cut, score: score });
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }
  function gauss(rnd) { return (rnd() + rnd() + rnd() + rnd() - 2) * 0.87; }
  // where to put the cue ball with ball in hand
  function placeCue(t, rules, side, hard, rnd) {
    var targets = rules.targets(t, side), best = null;
    targets.forEach(function (n) {
      POCKETS.forEach(function (p, pi) {
        var ox = t.x[n], oy = t.y[n], line = pocketLine(p, ox, oy);
        if (!line) return;
        var dx = line.x - ox, dy = line.y - oy, d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 < 0.01) return;
        dx /= d2; dy /= d2;
        if (p.side && Math.abs(dy) < 0.55) return;
        [6, 9, 13].forEach(function (k) {
          [0, 0.25, -0.25].forEach(function (tilt) {
            var c = Math.cos(tilt), s = Math.sin(tilt), ex = dx * c - dy * s, ey = dx * s + dy * c;
            var cx = ox - dx * 2 * R - ex * k, cy = oy - dy * 2 * R - ey * k;
            if (rules.kitchen && cx > HEAD) return;
            if (!t.free(cx, cy, 0)) return;
            var list = chances(t, [n], cx, cy).filter(function (o) { return o.pocket === pi; });
            if (!list.length) return;
            var sc = list[0].score + (hard ? 0 : rnd() * 0.15);
            if (!best || sc > best.score) best = { x: cx, y: cy, score: sc };
          });
        });
      });
    });
    if (best) return best;
    for (var i = 0; i < 200; i++) {
      var x = R + rnd() * ((rules.kitchen ? HEAD : L) - 2 * R), y = R + rnd() * (W - 2 * R);
      if (t.free(x, y, 0)) return { x: x, y: y };
    }
    return { x: HEAD, y: W / 2 };
  }
  // how good a finished look-ahead is for side s
  function outcome(t, rules, s, targets, called) {
    var r = rules.clone();
    var res = r.judge(t, targets, called);
    if (r.status === "over") return r.winner === s ? 1e6 : -1e6;
    if (res.foul) return -600;
    var mine = r.targets(t, s), theirs = r.targets(t, other(s));
    if (res.again) {
      var next = chances(t, mine);
      return 1000 + (next.length ? 300 * next[0].score + 20 * Math.min(4, next.length) : -150) - 30 * (r.left(t, s) || 0);
    }
    var opp = chances(t, theirs);
    return -(opp.length ? 300 * opp[0].score + 20 * Math.min(4, opp.length) : -100);
  }
  // the pocket nearest ball n, to call when no pot is on
  function nearCall(t, n) { return t.on[n] ? nearestPocket(t.x[n], t.y[n]) : -1; }
  // the computer's shot: { angle, power, spinX, spinY, place: {x, y} or null, call: pocket for the 8 or -1 }
  function plan(t, rules, hard, rnd) {
    rnd = rnd || Math.random;
    var s = rules.turn, place = null, work = t;
    if (rules.inHand) {
      if (rules.isBreak) place = { x: HEAD - 2 * rnd(), y: W / 2 + (rnd() - 0.5) * 12 };
      else place = placeCue(t, rules, s, hard, rnd);
      work = t.clone();
      work.x[0] = place.x; work.y[0] = place.y; work.on[0] = 1;
    }
    if (rules.isBreak) {
      var bx = FOOT.x - work.x[0], by = FOOT.y - work.y[0];
      return { angle: Math.atan2(by, bx) + gauss(rnd) * 0.004, power: 0.97 + rnd() * 0.03, spinX: 0, spinY: 0, place: place };
    }
    var targets = rules.targets(work, s), list = chances(work, targets);
    if (!hard) {
      // Normal: a likely pot, aimed by eye
      if (list.length) {
        var pick = list[Math.min(list.length - 1, rnd() < 0.7 ? 0 : rnd() < 0.6 ? 1 : 2)];
        var err = (1.1 + (1 - pick.cut) * 2) * Math.PI / 180;
        return { angle: pick.angle + gauss(rnd) * err, power: Math.min(1, pick.power * (1.15 + (rnd() - 0.5) * 0.3)), spinX: 0, spinY: 0, place: place, call: pick.ball === 8 ? pick.pocket : -1 };
      }
      var n = targets[Math.floor(rnd() * targets.length)] || 8;
      return { angle: Math.atan2(work.y[n] - work.y[0], work.x[n] - work.x[0]) + gauss(rnd) * 0.02, power: 0.35 + rnd() * 0.2, spinX: 0, spinY: 0, place: place, call: nearCall(work, 8) };
    }
    // Hard: tries the best pots with different speeds and spins, and plays
    // for the next shot; with nothing on, it plays safe
    var tries = [];
    list.slice(0, 6).forEach(function (o) {
      [1.0, 1.35, 1.8].forEach(function (k) {
        [0, 0.6, -0.6].forEach(function (sy) { tries.push({ angle: o.angle, power: Math.min(1, o.power * k + 0.02), spinX: 0, spinY: sy, call: o.ball === 8 ? o.pocket : -1 }); });
      });
    });
    if (!list.length || tries.length < 9) {
      targets.forEach(function (n) {
        var base = Math.atan2(work.y[n] - work.y[0], work.x[n] - work.x[0]), d = Math.hypot(work.y[n] - work.y[0], work.x[n] - work.x[0]);
        [-0.8, -0.4, 0, 0.4, 0.8].forEach(function (off) {
          var a = base + Math.asin(Math.max(-1, Math.min(1, off * 2 * R / Math.max(d, 2 * R))));
          [0.22, 0.38, 0.6].forEach(function (pw) { tries.push({ angle: a, power: pw, spinX: 0, spinY: 0, call: nearCall(work, 8) }); });
        });
      });
    }
    var best = null, bestScore = -Infinity;
    tries.forEach(function (tr) {
      var sim = work.clone();
      sim.shoot(tr.angle, tr.power, tr.spinX, tr.spinY);
      sim.run();
      var sc = outcome(sim, rules, s, targets, tr.call);
      if (sc > bestScore) { bestScore = sc; best = tr; }
    });
    if (!best) best = { angle: 0, power: 0.4, spinX: 0, spinY: 0, call: nearCall(work, 8) };
    return { angle: best.angle + gauss(rnd) * 0.0022, power: best.power * (1 + (rnd() - 0.5) * 0.03), spinX: best.spinX, spinY: best.spinY, place: place, call: best.call };
  }

  // the aim guide: where the cue ball meets the first ball or cushion
  // where a ball rolling from (x0, y0) along (ux, uy) first meets a cushion or
  // drops into a pocket: { t, pocket }
  function castWall(x0, y0, ux, uy) {
    function at(tt) { var x = x0 + ux * tt, y = y0 + uy * tt; return inPocket(x, y) >= 0 ? 2 : onCushion(x, y) ? 1 : 0; }
    var t = 0, step = 0.25, kind = 0;
    while (t < 160) { kind = at(t + step); if (kind) break; t += step; }
    if (!kind) return { t: t, pocket: false };
    var lo = t, hi = t + step;
    for (var i = 0; i < 10; i++) { var m = (lo + hi) / 2, k = at(m); if (k) { hi = m; kind = k; } else lo = m; }
    return { t: lo, pocket: kind === 2 };
  }
  function guide(t, angle) {
    var ux = Math.cos(angle), uy = Math.sin(angle), x0 = t.x[0], y0 = t.y[0], bestT = Infinity, hit = -1;
    for (var n = 1; n < 16; n++) {
      if (!t.on[n]) continue;
      var fx = t.x[n] - x0, fy = t.y[n] - y0, b = fx * ux + fy * uy;
      if (b <= 0) continue;
      var c = fx * fx + fy * fy - 4 * R * R, disc = b * b - c;
      if (disc < 0) continue;
      var tt = b - Math.sqrt(disc);
      if (tt > 0 && tt < bestT) { bestT = tt; hit = n; }
    }
    var wall = castWall(x0, y0, ux, uy);
    if (hit < 0 || wall.t < bestT) return { x: x0 + ux * wall.t, y: y0 + uy * wall.t, ball: -1, pocket: wall.pocket };
    var gx = x0 + ux * bestT, gy = y0 + uy * bestT, nx = t.x[hit] - gx, ny = t.y[hit] - gy, nl = Math.sqrt(nx * nx + ny * ny);
    nx /= nl; ny /= nl;
    var dot = ux * nx + uy * ny;
    return { x: gx, y: gy, ball: hit, ox: nx, oy: ny, cut: dot, cx: ux - dot * nx, cy: uy - dot * ny };
  }

  // ---------------------------------------------------------------- screen
  var Kit = root.ArcadeKit;
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  var probe = null;
  function rgb(str) {
    if (!probe) { var c = document.createElement("canvas"); c.width = c.height = 1; probe = c.getContext("2d", { willReadFrequently: true }); }
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = str || "#000";
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  }
  function tint(c, k) { return "rgb(" + Math.round(Math.min(255, c[0] * k)) + "," + Math.round(Math.min(255, c[1] * k)) + "," + Math.round(Math.min(255, c[2] * k)) + ")"; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  // the look of a ball: a stripe is |y| < HB; the number discs are |z| > CD
  var HB = 0.5, CD = 0.82, SD = Math.sqrt(1 - CD * CD), EQ = 0.075, TEX = 64;
  var SVGNS = "http://www.w3.org/2000/svg";
  // a cue, tip up, for the power slot (drawn in a 12 by 240 box, stretched to fit)
  function cueSvg() {
    var s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("viewBox", "0 0 12 240");
    s.setAttribute("preserveAspectRatio", "none");
    s.setAttribute("class", "pool-power-cue");
    s.setAttribute("aria-hidden", "true");
    function w(y) { return 2.3 + 2.6 * y / 240; }
    function part(y1, y2, cls) {
      var p = document.createElementNS(SVGNS, "polygon");
      p.setAttribute("points", [6 - w(y1), y1, 6 + w(y1), y1, 6 + w(y2), y2, 6 - w(y2), y2].join(" "));
      p.setAttribute("class", cls);
      s.appendChild(p);
    }
    part(0, 4, "pc-tip"); part(4, 12, "pc-light"); part(12, 150, "pc-light"); part(150, 240, "pc-dark");
    var o = document.createElementNS(SVGNS, "polygon");
    o.setAttribute("points", [6 - w(0), 0, 6 + w(0), 0, 6 + w(240), 240, 6 - w(240), 240].join(" "));
    o.setAttribute("class", "pc-line");
    s.appendChild(o);
    return s;
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var mode = load("pool:mode", "normal") === "hard" ? "hard" : "normal";
    var stats = load("pool:stats", null) || {};
    ["normal", "hard"].forEach(function (m) { stats[m] = stats[m] || { played: 0, won: 0, streak: 0, best: 0 }; });
    var table = null, rules = null, breaker = "p", phase = "idle", active = false;
    var aim = 0, power = 0, setPower = 0.5, spinX = 0, spinY = 0, shotTargets = [], sinking = [];
    var colors = {}, scale = 6, dpr = 1, portrait = false, raf = 0, last = 0, acc = 0, cpuTimer = 0, cpuAnim = null, msgText = "";
    var placing = false, strike = null, follow = null, PULL = 9, called = -1;

    var wrap = el("div", "pool");
    wrap.classList.add("game");
    var bar = Kit.bar("pool-bar");
    var modes = bar.choices("Computer", "data-mode", [["normal", "Normal"], ["hard", "Hard"]]);
    var youEl = bar.stat("You"), cpuEl = bar.stat("Computer"), streakEl = bar.stat("Streak"), bestStat = bar.stat("Best");
    var youLabel = youEl.nextSibling, cpuLabel = cpuEl.nextSibling, bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again once it's over
    wrap.appendChild(bar.el);

    var field = el("div", "pool-field");
    var canvas = el("canvas", "pool-canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Pool table");
    field.appendChild(canvas);
    // the cue is drawn on a layer a little bigger than the table, so it can
    // reach off the rail and fade out instead of stopping at the table's edge
    var over = el("canvas", "pool-over");
    over.setAttribute("aria-hidden", "true");
    field.appendChild(over);
    var side = el("div", "pool-side");
    var spinEl = el("div", "pool-spin");
    spinEl.setAttribute("role", "slider");
    spinEl.setAttribute("aria-label", "Spin");
    var spinDot = el("div", "pool-spin-dot");
    spinEl.appendChild(spinDot);
    var powerEl = el("div", "pool-power");
    powerEl.setAttribute("role", "slider");
    powerEl.setAttribute("aria-label", "Power: pull down and let go to shoot");
    var powerMarks = el("div", "pool-power-marks"), marks = [];
    for (var mk = 0; mk < 4; mk++) { var dm = el("span", "pool-power-mark"); powerMarks.appendChild(dm); marks.push(dm); }
    var powerCue = cueSvg();
    powerEl.appendChild(powerMarks);
    powerEl.appendChild(powerCue);
    side.appendChild(spinEl);
    side.appendChild(powerEl);
    field.appendChild(side);
    wrap.appendChild(field);
    var msg = el("p", "gs-msg pool-msg");
    msg.setAttribute("aria-live", "polite");
    wrap.appendChild(msg);
    container.appendChild(wrap);

    // ------------------------------------------------------------ colours and numbers
    var glyphs = [];
    function readColors() {
      colors = {
        w: css("--cp-w"), b: css("--cp-b"), cloth: css("--pool-cloth"), cush: css("--pool-cush"), rail: css("--pool-rail"),
        hole: css("--pool-hole"), lip: css("--pool-lip"), sight: css("--pool-sight"), line: css("--pool-line"), tip: css("--pool-tip"),
        font: css("--font") || "Helvetica, Arial, sans-serif",
      };
      // a colour scheme gives each number its hue, solid and striped alike; the 8 stays dark
      colors.balls = [];
      if (css("--c1")) root.ArcadeKit.hues().forEach(function (h, i) { colors.balls[i + 1] = colors.balls[i + 9] = rgb(h); });
      colors.wRGB = rgb(colors.w); colors.bRGB = rgb(colors.b); colors.clothRGB = rgb(colors.cloth);
      buildGlyphs();
      if (g) { paintTable(); dirtyAll(); }
    }
    // each number, white on clear, centred by its inked shape (not by the font's box)
    function buildGlyphs() {
      var c = document.createElement("canvas");
      c.width = c.height = TEX;
      var x = c.getContext("2d", { willReadFrequently: true });
      for (var n = 1; n < 16; n++) {
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, TEX, TEX);
        x.font = "700 100px " + colors.font;
        x.textAlign = "left";
        x.textBaseline = "alphabetic";
        var s = String(n), m = x.measureText(s);
        var left = m.actualBoundingBoxLeft || 0, right = m.actualBoundingBoxRight || m.width, up = m.actualBoundingBoxAscent || 72, down = m.actualBoundingBoxDescent || 0;
        var k = Math.min(0.6 * TEX / (up + down), 0.8 * TEX / (left + right));
        x.setTransform(k, 0, 0, k, TEX / 2, TEX / 2);
        x.fillStyle = "#fff";
        x.fillText(s, (left - right) / 2, (up - down) / 2);
        var d = x.getImageData(0, 0, TEX, TEX).data, a = new Uint8Array(TEX * TEX);
        for (var i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
        glyphs[n] = a;
      }
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (colors.font) { buildGlyphs(); dirtyAll(); draw(); } });

    // ------------------------------------------------------------ layout
    var g = null, og = null, OX = 0, OY = 0, bgc = document.createElement("canvas"), cw = 0, ch = 0;
    function size() {
      var phone = Kit.phone();
      portrait = phone && document.documentElement.clientHeight > document.documentElement.clientWidth;
      var sideW = phone ? 40 : 54, gap = phone ? 8 : 14;
      var r = Kit.room(field), availW = Math.min(r.w, 1100) - sideW - gap, availH = r.h;
      var TL = L + 2 * RAIL, TW = W + 2 * RAIL;
      var sW = portrait ? availW / TW : availW / TL, sH = portrait ? availH / TL : availH / TW;
      scale = Math.max(sW * 0.6, Math.min(sW, sH)); // a short window scrolls rather than shrinking the table to nothing
      scale = Math.max(2.4, scale);
      cw = Math.round((portrait ? TW : TL) * scale); ch = Math.round((portrait ? TL : TW) * scale);
      dpr = Math.min(3, root.devicePixelRatio || 1);
      canvas.style.width = cw + "px"; canvas.style.height = ch + "px";
      canvas.width = bgc.width = Math.round(cw * dpr); canvas.height = bgc.height = Math.round(ch * dpr);
      g = canvas.getContext("2d");
      side.style.height = ch + "px";
      var room = Math.max(0, ((wrap.clientWidth || cw) - field.offsetWidth) / 2);
      OX = Math.round(Math.min(phone ? 24 : 70, room)); OY = phone ? 14 : 60;
      over.style.left = -OX + "px"; over.style.top = -OY + "px";
      over.style.width = (cw + 2 * OX) + "px"; over.style.height = (ch + 2 * OY) + "px";
      over.width = Math.round((cw + 2 * OX) * dpr); over.height = Math.round((ch + 2 * OY) * dpr);
      og = over.getContext("2d");
      if (!colors.w) readColors();
      paintTable();
      prepArt();
      paintPower();
      draw();
    }
    root.addEventListener("resize", function () { if (active) size(); });
    // table inches -> canvas pixels
    function tableTransform(c, ox, oy) {
      var s = scale * dpr, x = (ox || 0) * dpr, y = (oy || 0) * dpr;
      if (portrait) c.setTransform(0, -s, s, 0, RAIL * s + x, (L + RAIL) * s + y); // the head at the bottom, the rack at the top
      else c.setTransform(s, 0, 0, s, RAIL * s + x, RAIL * s + y);
    }
    // a direction on screen as a direction on the table
    function screenVec(x, y) { return portrait ? [-y, x] : [x, y]; }
    function toTable(px, py) {
      var r = canvas.getBoundingClientRect(), x = px - r.left, y = py - r.top;
      if (portrait) return { x: L + RAIL - y / scale, y: x / scale - RAIL };
      return { x: x / scale - RAIL, y: y / scale - RAIL };
    }

    // ------------------------------------------------------------ the table (painted once)
    function rrect(c, x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
    function paintTable() {
      if (!bgc.width) return;
      var b = bgc.getContext("2d"), px = 1 / scale;
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, bgc.width, bgc.height);
      tableTransform(b);
      // rail, with a fine edge on its inside
      b.fillStyle = colors.rail;
      rrect(b, -RAIL, -RAIL, L + 2 * RAIL, W + 2 * RAIL, 1.7);
      b.fill();
      // cushions
      b.fillStyle = colors.cush;
      b.fillRect(-CUSH, -CUSH, L + 2 * CUSH, W + 2 * CUSH);
      // the bed, a touch lighter in the middle as if lit from above, and each pocket's throat
      var cl = colors.clothRGB, grad = b.createRadialGradient(L / 2, W / 2, 1, L / 2, W / 2, L * 0.62);
      grad.addColorStop(0, tint(cl, 1.045));
      grad.addColorStop(1, tint(cl, 0.955));
      b.fillStyle = grad;
      b.fillRect(0, 0, L, W);
      POCKETS.forEach(function (p) {
        b.beginPath();
        b.moveTo(p.jaws[0][0], p.jaws[0][1]); b.lineTo(p.ends[0][0], p.ends[0][1]);
        b.lineTo(p.ends[1][0], p.ends[1][1]); b.lineTo(p.jaws[1][0], p.jaws[1][1]);
        b.closePath();
        b.fill();
      });
      // a light line along each cushion's nose
      b.strokeStyle = "rgba(255,255,255,0.22)";
      b.lineWidth = px;
      b.beginPath();
      SEGS.forEach(function (s) { b.moveTo(s.ax, s.ay); b.lineTo(s.bx, s.by); });
      b.stroke();
      // the head string's spot and the foot spot
      b.fillStyle = colors.line;
      b.globalAlpha = 0.45;
      circle(b, FOOT.x, FOOT.y, 0.2); b.fill();
      b.globalAlpha = 1;
      // pockets: a lip, then the hole
      b.save();
      rrect(b, -RAIL, -RAIL, L + 2 * RAIL, W + 2 * RAIL, 1.7);
      b.clip();
      POCKETS.forEach(function (p) {
        b.fillStyle = colors.lip; circle(b, p.x, p.y, p.dr + 0.24); b.fill();
        var hg = b.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.dr);
        hg.addColorStop(0, "#000");
        hg.addColorStop(0.7, colors.hole);
        hg.addColorStop(1, colors.hole);
        b.fillStyle = hg; circle(b, p.x, p.y, p.dr); b.fill();
      });
      b.restore();
      // diamonds on the rails
      b.fillStyle = colors.sight;
      var mid = CUSH + RAILW / 2;
      function diamond(x, y, along) {
        var a = 0.42, c = 0.26;
        b.beginPath();
        if (along) { b.moveTo(x - a, y); b.lineTo(x, y - c); b.lineTo(x + a, y); b.lineTo(x, y + c); }
        else { b.moveTo(x, y - a); b.lineTo(x + c, y); b.lineTo(x, y + a); b.lineTo(x - c, y); }
        b.closePath();
        b.fill();
      }
      for (var i = 1; i < 8; i++) if (i !== 4) { diamond(i * L / 8, -mid, true); diamond(i * L / 8, W + mid, true); }
      for (var j = 1; j < 4; j++) { diamond(-mid, j * W / 4, false); diamond(L + mid, j * W / 4, false); }
    }

    // ------------------------------------------------------------ balls (painted pixel by pixel as they turn)
    var orient = [], lastX = new Float64Array(16), lastY = new Float64Array(16), turns = new Uint16Array(16);
    var sprites = [], dirty = new Uint8Array(16), art = null, shadow = null, shOff = [0, 0];
    for (var n0 = 0; n0 < 16; n0++) { orient.push(new Float64Array(9)); sprites.push(document.createElement("canvas")); }
    function dirtyAll() { dirty.fill(1); }
    // numbers upright on the screen
    function upright() {
      for (var n = 0; n < 16; n++) {
        var m = orient[n];
        if (portrait) m.set([0, -1, 0, 1, 0, 0, 0, 0, 1]);
        else m.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        if (table) { lastX[n] = table.x[n]; lastY[n] = table.y[n]; }
      }
      dirtyAll();
    }
    // roll ball n along the cloth by (dx, dy)
    function roll(n, dx, dy) {
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-6) return;
      var ax = dy / d, ay = -dx / d, th = d / R, c = Math.cos(th), s = Math.sin(th), C = 1 - c;
      var r00 = c + ax * ax * C, r01 = ax * ay * C, r02 = ay * s, r11 = c + ay * ay * C, r12 = -ax * s, r20 = -ay * s, r21 = ax * s;
      var m = orient[n];
      for (var j = 0; j < 3; j++) {
        var a0 = m[j], a1 = m[3 + j], a2 = m[6 + j];
        m[j] = r00 * a0 + r01 * a1 + r02 * a2;
        m[3 + j] = r01 * a0 + r11 * a1 + r12 * a2;
        m[6 + j] = r20 * a0 + r21 * a1 + c * a2;
      }
      if (++turns[n] % 24 === 0) {
        // keep it a true rotation
        var x0 = m[0], x1 = m[3], x2 = m[6], l = Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2);
        x0 /= l; x1 /= l; x2 /= l;
        var y0 = m[1], y1 = m[4], y2 = m[7], dd = x0 * y0 + x1 * y1 + x2 * y2;
        y0 -= dd * x0; y1 -= dd * x1; y2 -= dd * x2;
        l = Math.sqrt(y0 * y0 + y1 * y1 + y2 * y2); y0 /= l; y1 /= l; y2 /= l;
        m[0] = x0; m[3] = x1; m[6] = x2; m[1] = y0; m[4] = y1; m[7] = y2;
        m[2] = x1 * y2 - x2 * y1; m[5] = x2 * y0 - x0 * y2; m[8] = x0 * y1 - x1 * y0;
      }
      dirty[n] = 1;
    }
    // per-pixel normals, light and edges for the ball's size on screen
    function prepArt() {
      var rpx = R * scale * dpr, S = Math.ceil(2 * rpx + 3), c = S / 2;
      var ls = [-0.42, -0.62, -0.66], ll = Math.sqrt(ls[0] * ls[0] + ls[1] * ls[1] + ls[2] * ls[2]);
      ls = [ls[0] / ll, ls[1] / ll, ls[2] / ll];
      var lv = screenVec(ls[0], ls[1]), lt = [lv[0], lv[1], ls[2]];
      var hx = lt[0], hy = lt[1], hz = lt[2] - 1, hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
      hx /= hl; hy /= hl; hz /= hl;
      var cap = S * S, nx = new Float32Array(cap), ny = new Float32Array(cap), nz = new Float32Array(cap);
      var al = new Float32Array(cap), sh = new Float32Array(cap), sp = new Float32Array(cap), rim = new Float32Array(cap), pix = new Int32Array(cap), count = 0;
      for (var j = 0; j < S; j++) for (var i = 0; i < S; i++) {
        var u = (i + 0.5 - c) / rpx, v = (j + 0.5 - c) / rpx, d = Math.sqrt(u * u + v * v), a = clamp01((1 - d) * rpx + 0.5);
        if (a <= 0) continue;
        if (d > 1) { u /= d; v /= d; }
        var z = -Math.sqrt(Math.max(0, 1 - u * u - v * v));
        var dif = Math.max(0, u * lt[0] + v * lt[1] + z * lt[2]);
        nx[count] = u; ny[count] = v; nz[count] = z; al[count] = a;
        sh[count] = 0.8 + 0.25 * dif;
        sp[count] = Math.pow(Math.max(0, u * hx + v * hy + z * hz), 46) * 0.8;
        rim[count] = clamp01((d - 1) * rpx / 1.3 + 1) * 0.55;
        pix[count] = (j * S + i) * 4;
        count++;
      }
      art = { S: S, rpx: rpx, nx: nx, ny: ny, nz: nz, al: al, sh: sh, sp: sp, rim: rim, pix: pix, count: count,
        k: rpx / (Math.sqrt(1 - HB * HB) * 1.2), k2: rpx / (SD * 1.2), size: S / (scale * dpr) };
      for (var n = 0; n < 16; n++) { sprites[n].width = sprites[n].height = S; }
      art.img = sprites[0].getContext("2d").createImageData(S, S);
      // a soft shadow, cast down and to the right of the light
      var SS = Math.ceil(rpx * 2.7), sc = document.createElement("canvas");
      sc.width = sc.height = SS;
      var x = sc.getContext("2d"), gr = x.createRadialGradient(SS / 2, SS / 2, 0, SS / 2, SS / 2, SS / 2);
      gr.addColorStop(0, "rgba(0,0,0,0.42)");
      gr.addColorStop(0.5, "rgba(0,0,0,0.3)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = gr;
      x.fillRect(0, 0, SS, SS);
      shadow = { c: sc, size: SS / (scale * dpr) };
      shOff = screenVec(R * 0.22, R * 0.34);
      dirtyAll();
    }
    function paintBall(n) {
      var a = art, m = orient[n], D = a.img.data, B = colors.balls[n] || colors.bRGB, Wc = colors.wRGB, gl = glyphs[n];
      var striped = stripe(n), dark = n === 8 || solid(n), k = a.k, k2 = a.k2;
      for (var i = 0; i < a.count; i++) {
        var nx = a.nx[i], ny = a.ny[i], nz = a.nz[i];
        var qx = m[0] * nx + m[3] * ny + m[6] * nz, qy = m[1] * nx + m[4] * ny + m[7] * nz, qz = m[2] * nx + m[5] * ny + m[8] * nz;
        var ay = qy < 0 ? -qy : qy, ink = dark ? 1 : 0;
        if (striped) ink = clamp01((HB - ay) * k + 0.5);
        else if (n === 8) ink = 1 - clamp01((EQ - ay) * k + 0.5);
        if (n) {
          var az = qz < 0 ? -qz : qz, dd = (az - CD) * k2 + 0.5;
          if (dd > 0) {
            if (dd > 1) dd = 1;
            var gv = 0;
            if (gl) {
              var tu = ((qz < 0 ? qx : -qx) / SD * 0.5 + 0.5) * TEX - 0.5, tv = (qy / SD * 0.5 + 0.5) * TEX - 0.5;
              var i0 = Math.floor(tu), j0 = Math.floor(tv), fu = tu - i0, fv = tv - j0;
              if (i0 >= 0 && j0 >= 0 && i0 < TEX - 1 && j0 < TEX - 1) {
                var o = j0 * TEX + i0;
                gv = ((gl[o] * (1 - fu) + gl[o + 1] * fu) * (1 - fv) + (gl[o + TEX] * (1 - fu) + gl[o + TEX + 1] * fu) * fv) / 255;
              }
            }
            ink = ink * (1 - dd) + dd * gv;
          }
        }
        var s = a.sh[i], h = a.sp[i] * 255, rm = a.rim[i], p = a.pix[i];
        var r = (Wc[0] + (B[0] - Wc[0]) * ink) * s + h, gg = (Wc[1] + (B[1] - Wc[1]) * ink) * s + h, bb = (Wc[2] + (B[2] - Wc[2]) * ink) * s + h;
        r += (B[0] - r) * rm; gg += (B[1] - gg) * rm; bb += (B[2] - bb) * rm;
        D[p] = r > 255 ? 255 : r; D[p + 1] = gg > 255 ? 255 : gg; D[p + 2] = bb > 255 ? 255 : bb; D[p + 3] = a.al[i] * 255;
      }
      sprites[n].getContext("2d").putImageData(a.img, 0, 0);
      dirty[n] = 0;
    }
    function ballAt(n, x, y, k) {
      if (dirty[n]) paintBall(n);
      var sz = art.size * (k || 1);
      g.drawImage(sprites[n], x - sz / 2, y - sz / 2, sz, sz);
    }
    function shadowAt(x, y, k, lift) {
      var sz = shadow.size * (k || 1), l = lift || 1;
      g.drawImage(shadow.c, x + shOff[0] * l - sz / 2, y + shOff[1] * l - sz / 2, sz, sz);
    }

    // ------------------------------------------------------------ drawing
    function draw() {
      if (!g || !art) return;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(bgc, 0, 0);
      if (!table) return;
      tableTransform(g);
      var px = 1 / scale;
      // the head string while you place the cue ball behind it
      if (rules && rules.kitchen && rules.inHand) {
        g.strokeStyle = colors.line;
        g.globalAlpha = 0.5;
        g.lineWidth = px;
        g.beginPath(); g.moveTo(HEAD, 0); g.lineTo(HEAD, W); g.stroke();
        g.globalAlpha = 1;
      }
      var n;
      for (n = 0; n < 16; n++) if (table.on[n]) shadowAt(table.x[n], table.y[n], n === 0 && placing ? 1.08 : 1, n === 0 && placing ? 2.2 : 1);
      if (phase === "aim" && rules.turn === "p" && table.on[0] && !placing) drawGuide();
      sinking.forEach(drawSinking);
      for (n = 15; n >= 0; n--) if (table.on[n]) ballAt(n, table.x[n], table.y[n], n === 0 && placing ? 1.06 : 1);
      if (phase === "aim" && rules.turn === "p" && rules.inHand && !placing && table.on[0]) {
        g.strokeStyle = colors.line;
        g.lineWidth = 1.5 * px;
        g.globalAlpha = 0.9;
        circle(g, table.x[0], table.y[0], R + 0.55); g.stroke();
        g.globalAlpha = 1;
      }
      // calling the 8: dashed rings ask for a pocket, a solid ring marks the call
      if (table.on[8] && (mustCall() || called >= 0)) {
        g.strokeStyle = colors.line;
        POCKETS.forEach(function (p, i) {
          if (called >= 0 && i !== called) return;
          g.lineWidth = (called >= 0 ? 2.4 : 1.5) * px;
          g.globalAlpha = called >= 0 ? 1 : 0.75;
          g.setLineDash(called >= 0 ? [] : [0.55, 0.45]);
          circle(g, p.x, p.y, p.dr + 0.8); g.stroke();
        });
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
      paintOver();
    }
    function paintOver() {
      if (!og) return;
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.clearRect(0, 0, over.width, over.height);
      var c = null;
      if ((phase === "aim" || phase === "cpu") && table.on[0] && !placing) c = [table.x[0], table.y[0], aim, power * PULL, 1];
      else if (strike) c = [table.x[0], table.y[0], strike.a, strike.pull, 1];
      else if (follow) c = [follow.x, follow.y, follow.a, follow.pull, follow.alpha];
      if (!c) return;
      tableTransform(og, OX, OY);
      drawCue(og, c[0], c[1], c[2], c[3], c[4]);
      // fade out past the table's edge
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.globalCompositeOperation = "destination-in";
      var Wd = over.width, Hd = over.height;
      [[Wd, OX * dpr, true], [Hd, OY * dpr, false]].forEach(function (f) {
        if (!f[1]) return;
        var gr = f[2] ? og.createLinearGradient(0, 0, Wd, 0) : og.createLinearGradient(0, 0, 0, Hd), m = f[1] / f[0];
        gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(m, "#000"); gr.addColorStop(1 - m, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)");
        og.fillStyle = gr;
        og.fillRect(0, 0, Wd, Hd);
      });
      og.globalCompositeOperation = "source-over";
    }
    function drawSinking(s) {
      var e = s.t * s.t, x = s.x + (s.hx - s.x) * Math.min(1, e * 1.6), y = s.y + (s.hy - s.y) * Math.min(1, e * 1.6);
      g.save();
      circle(g, s.hx, s.hy, s.r + R * Math.max(0, 1 - s.t * 2.6));
      g.clip();
      g.globalAlpha = 1 - clamp01((s.t - 0.45) / 0.55);
      ballAt(s.n, x, y, 1 - 0.22 * s.t);
      g.fillStyle = colors.hole;
      g.globalAlpha = 0.85 * s.t;
      circle(g, x, y, R * (1 - 0.22 * s.t) + 0.05); g.fill();
      g.restore();
    }
    function drawGuide() {
      var gd = guide(table, aim), px = 1 / scale, x0 = table.x[0], y0 = table.y[0], ux = Math.cos(aim), uy = Math.sin(aim);
      var len = Math.sqrt((gd.x - x0) * (gd.x - x0) + (gd.y - y0) * (gd.y - y0));
      g.strokeStyle = colors.line;
      g.lineCap = "round";
      g.lineWidth = 1.6 * px;
      g.globalAlpha = 0.92;
      if (len > 2 * R) { g.beginPath(); g.moveTo(x0 + ux * R, y0 + uy * R); g.lineTo(gd.x - ux * R, gd.y - uy * R); g.stroke(); }
      circle(g, gd.x, gd.y, R - 0.8 * px); g.stroke();
      if (gd.ball >= 0) {
        var ok = shotTargets.indexOf(gd.ball) >= 0 || rules.isBreak;
        if (!ok) {
          // the wrong ball first: a cross in the ghost ball
          var q = R * 0.5;
          g.beginPath(); g.moveTo(gd.x - q, gd.y - q); g.lineTo(gd.x + q, gd.y + q); g.moveTo(gd.x + q, gd.y - q); g.lineTo(gd.x - q, gd.y + q); g.stroke();
        } else {
          var bx = table.x[gd.ball], by = table.y[gd.ball], reach = castWall(bx, by, gd.ox, gd.oy).t;
          var ol = Math.min(reach, 4 + 14 * Math.max(0, gd.cut));
          g.beginPath(); g.moveTo(bx + gd.ox * R, by + gd.oy * R); g.lineTo(bx + gd.ox * Math.max(R, ol), by + gd.oy * Math.max(R, ol)); g.stroke();
          var cl = 2 + 7 * (1 - Math.max(0, gd.cut)), tl = Math.sqrt(gd.cx * gd.cx + gd.cy * gd.cy);
          if (tl > 0.05) {
            g.lineWidth = 1.1 * px;
            g.globalAlpha = 0.6;
            g.beginPath(); g.moveTo(gd.x + gd.cx / tl * R, gd.y + gd.cy / tl * R); g.lineTo(gd.x + gd.cx / tl * (R + cl), gd.y + gd.cy / tl * (R + cl)); g.stroke();
          }
        }
      }
      g.globalAlpha = 1;
      g.lineCap = "butt";
    }
    // the cue: tip, ferrule, light shaft, dark butt with rings; tapering, with a shadow
    function drawCue(g, cx, cy, a, pull, alpha) {
      var ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, s0 = R + 0.35 + pull, LEN = 57, px = 1 / scale;
      function hw(s) { return 0.24 + 0.36 * s / LEN; }
      function pt(s, k) { var w = hw(s) * k; return [cx - ux * (s0 + s) + nx * w, cy - uy * (s0 + s) + ny * w]; }
      function band(s1, s2) { var a1 = pt(s1, 1), a2 = pt(s2, 1), b2 = pt(s2, -1), b1 = pt(s1, -1); g.beginPath(); g.moveTo(a1[0], a1[1]); g.lineTo(a2[0], a2[1]); g.lineTo(b2[0], b2[1]); g.lineTo(b1[0], b1[1]); g.closePath(); }
      g.globalAlpha = alpha;
      // shadow
      var so = screenVec(0.55, 0.85);
      g.save();
      g.translate(so[0], so[1]);
      band(0, LEN);
      g.fillStyle = "rgba(0,0,0,0.2)";
      g.fill();
      g.restore();
      var W_ = colors.w, B_ = colors.b;
      [[0, 0.32, colors.tip], [0.32, 1.0, W_], [1.0, 29, W_], [29, 29.35, B_], [29.35, 41, B_], [41, 41.35, W_], [41.35, 50, tint(colors.bRGB, 1.9)], [50, 50.35, W_], [50.35, LEN, B_]].forEach(function (p) {
        band(p[0], p[1]);
        g.fillStyle = p[2];
        g.fill();
      });
      // round the tip
      var t0 = pt(0, 0);
      g.fillStyle = colors.tip;
      g.beginPath(); g.arc(t0[0], t0[1], hw(0), a - Math.PI / 2, a + Math.PI / 2); g.fill();
      // a long highlight on the side toward the light, a soft line on the other
      var lv = screenVec(-0.42, -0.62), lit = nx * lv[0] + ny * lv[1] > 0 ? 1 : -1;
      g.lineWidth = 1.2 * px;
      g.strokeStyle = "rgba(255,255,255,0.32)";
      var h1 = pt(29.6, 0.45 * lit), h2 = pt(LEN - 0.6, 0.45 * lit);
      g.beginPath(); g.moveTo(h1[0], h1[1]); g.lineTo(h2[0], h2[1]); g.stroke();
      g.strokeStyle = "rgba(0,0,0,0.14)";
      var d1 = pt(1.2, -0.5 * lit), d2 = pt(28.6, -0.5 * lit);
      g.beginPath(); g.moveTo(d1[0], d1[1]); g.lineTo(d2[0], d2[1]); g.stroke();
      // outline
      band(0, LEN);
      g.strokeStyle = B_;
      g.globalAlpha = alpha * 0.55;
      g.lineWidth = px;
      g.stroke();
      g.globalAlpha = 1;
    }

    // ------------------------------------------------------------ game flow
    function showStats() {
      [].forEach.call(modes.children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-mode") === mode ? "true" : "false"); });
      function sideStat(elv, lab, s, name) {
        var gp = rules && rules.groups[s];
        elv.textContent = "";
        if (gp) {
          var icon = el("span", "pool-g pool-g-" + gp);
          elv.appendChild(icon);
          elv.appendChild(document.createTextNode(String(rules.left(table, s))));
        } else elv.textContent = "7";
        lab.textContent = name;
        elv.title = gp ? (gp === "solid" ? "Solids" : "Stripes") : "Open table";
        elv.parentNode.classList.toggle("pool-turn", !!(rules && rules.status !== "over" && rules.turn === s));
      }
      wrap.classList.toggle("pool-calling", mustCall() && called < 0);
      sideStat(youEl, youLabel, "p", "You");
      sideStat(cpuEl, cpuLabel, "c", "Computer");
      var st = stats[mode];
      streakEl.textContent = st.streak;
      bestStat.textContent = st.best || "\u2013";
      var over = rules && rules.status === "over";
      newBtn.textContent = over ? "Play again" : "New game";
      newBtn.classList.toggle("is-again", !!over);
      wrap.classList.toggle("pool-yours", phase === "aim");
    }
    function say(t) { msgText = t; msg.textContent = t; }
    function begin() {
      clearTimeout(cpuTimer);
      cpuAnim = null; strike = null; follow = null;
      table = new Table();
      table.rack();
      upright();
      msgText = "";
      rules = new Rules();
      rules.turn = breaker;
      breaker = breaker === "p" ? "c" : "p";
      sinking = [];
      spinX = spinY = 0;
      paintSpin();
      bestLabel.textContent = "Best";
      aim = 0;
      nextTurn();
    }
    function mustCall() { return phase === "aim" && rules && rules.turn === "p" && !!table && rules.onEight(table, "p"); }
    function callPocket(i) {
      if (!mustCall() || i < 0 || i > 5) return;
      called = i;
      say("Pocket called. Your shot.");
      Kit.sfx.move();
      showStats();
      draw();
    }
    // each level keeps its own table, as it stood before the last shot
    var kept = {};
    function keepTable() {
      if (rules.status === "over" || rules.isBreak) { delete kept[mode]; return; }
      kept[mode] = { x: Array.from(table.x), y: Array.from(table.y), on: Array.from(table.on), groups: rules.groups, turn: rules.turn, inHand: rules.inHand, kitchen: rules.kitchen, breaker: breaker };
    }
    function resume() {
      var s = kept[mode];
      if (!s || !s.on || s.on.length !== 16 || !s.on[8]) { begin(); return; }
      clearTimeout(cpuTimer);
      cpuAnim = null; strike = null; follow = null; sinking = []; spinX = spinY = 0; aim = 0;
      table = new Table();
      table.x.set(s.x); table.y.set(s.y); table.on.set(s.on);
      upright();
      rules = new Rules();
      rules.groups = s.groups; rules.turn = s.turn; rules.inHand = s.inHand; rules.kitchen = s.kitchen; rules.isBreak = false;
      breaker = s.breaker;
      paintSpin();
      bestLabel.textContent = "Best";
      msgText = "";
      nextTurn();
    }
    function nextTurn() {
      keepTable();
      power = 0;
      called = -1;
      paintPower();
      shotTargets = rules.targets(table, rules.turn);
      if (rules.status === "over") return finish();
      if (rules.turn === "p") {
        phase = "aim";
        // the cue stays where it was: you aim it (on the break it points up the table)
        if (rules.isBreak) aim = Math.atan2(FOOT.y - table.y[0], FOOT.x - table.x[0]);
        if (!msgText) say(rules.isBreak ? "Your break." : rules.inHand ? "Ball in hand." : "Your shot.");
        if (rules.onEight(table, "p")) say(/^(Your shot|Ball in hand)\.$/.test(msgText) ? "Pick a pocket for the 8." : msgText + " Pick a pocket for the 8.");
      } else {
        phase = "cpu";
        if (!msgText) say(rules.isBreak ? "The computer breaks." : "Computer's shot.");
        cpuTimer = setTimeout(cpuTurn, 550);
      }
      showStats();
      draw();
    }
    function shoot(a, p, sx, sy) {
      if (!table.on[0]) return;
      shotTargets = rules.targets(table, rules.turn);
      table.events = [];
      table.shoot(a, p, sx, sy);
      { Kit.tone(420 + p * 260, 0.035, "triangle", 0.1 + p * 0.1); Kit.tone(170, 0.05, "sine", 0.06 + p * 0.08); }
      phase = "roll";
      say("");
      wrap.classList.remove("pool-yours");
      showStats();
      kick();
    }
    // the cue drives through from where it was pulled back to, then the shot starts
    function strikeShot(a, p, sx, sy) {
      strike = { a: a, p: p, sx: sx, sy: sy, from: power * PULL, pull: power * PULL, t0: 0 };
      power = 0;
      paintPower();
      phase = "strike";
      wrap.classList.remove("pool-yours");
      kick();
    }
    function settle() {
      var shooter = rules.turn, before = rules.groups[shooter];
      var res = rules.judge(table, shotTargets, called);
      var who = shooter === "p" ? "You" : "The computer";
      if (rules.status === "over") return finish();
      if (res.foul) {
        var why = { scratch: " potted the cue ball", miss: " didn't hit a ball", wrong: " hit the wrong ball first" }[rules.why] || "";
        say("Foul: " + (shooter === "p" ? "you" : "the computer") + why + ". " + (rules.turn === "p" ? "Ball in hand." : "Computer's ball in hand."));
      } else if (!before && rules.groups[shooter]) say(who + (shooter === "p" ? " have " : " has ") + (rules.groups[shooter] === "solid" ? "solids." : "stripes."));
      else say(rules.turn === "p" ? "Your shot." : "Computer's shot.");
      // a respotted ball doesn't roll there
      for (var n = 0; n < 16; n++) { lastX[n] = table.x[n]; lastY[n] = table.y[n]; }
      setTimeout(function () { if (table && phase === "settled") nextTurn(); }, 250);
      phase = "settled";
      showStats();
      draw();
    }
    function finish() {
      phase = "over";
      var won = rules.winner === "p", st = stats[mode], newBest = false;
      st.played++;
      if (won) { st.won++; st.streak++; if (st.streak > st.best) { st.best = st.streak; newBest = true; } }
      else st.streak = 0;
      save("pool:stats", stats);
      var bests = load("best:pool", null) || {};
      if (newBest) { bests[mode] = st.best; bests.date = Date.now(); save("best:pool", bests); if (opts.onRecord) opts.onRecord(); }
      bestLabel.textContent = newBest ? "New best" : "Best";
      var how = {
        eight: won ? "You potted the 8. You win." : "The computer potted the 8. It wins.",
        "eight-early": won ? "The computer potted the 8 too early. You win." : "You potted the 8 too early. The computer wins.",
        "eight-foul": won ? "The computer fouled on the 8. You win." : "You fouled on the 8. The computer wins.",
        "eight-pocket": won ? "The computer's 8 went in the wrong pocket. You win." : "The 8 went in the wrong pocket. The computer wins.",
      }[rules.why] || (won ? "You win." : "The computer wins.");
      say(how);
      Kit.finish(field, won, won ? "You win" : "You lose");
      showStats();
      draw();
    }

    // ------------------------------------------------------------ the computer's turn
    function cpuTurn() {
      if (!active || phase !== "cpu") return;
      var p = plan(table, rules, mode === "hard");
      called = rules.onEight(table, "c") ? (p.call >= 0 ? p.call : nearestPocket(table.x[8], table.y[8])) : -1;
      if (called >= 0) say("The computer calls its pocket for the 8.");
      var steps = [];
      if (p.place) steps.push({ kind: "place", from: { x: table.x[0], y: table.y[0] }, to: p.place, ms: rules.isBreak ? 350 : 650 });
      steps.push({ kind: "aim", ms: 750 });
      steps.push({ kind: "pull", ms: 520 });
      steps.push({ kind: "hold", ms: 160 });
      cpuAnim = { steps: steps, i: 0, t0: performance.now(), plan: p, startAim: aim };
      if (p.place && !table.on[0]) { table.on[0] = 1; table.x[0] = p.place.x; table.y[0] = p.place.y; steps[0].from = { x: p.place.x, y: p.place.y }; }
      kick();
    }
    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function cpuFrame(now) {
      var a = cpuAnim, st = a.steps[a.i], t = Math.min(1, (now - a.t0) / st.ms), e = ease(t);
      if (st.kind === "place") {
        placing = t < 1;
        table.x[0] = st.from.x + (st.to.x - st.from.x) * e; table.y[0] = st.from.y + (st.to.y - st.from.y) * e;
        lastX[0] = table.x[0]; lastY[0] = table.y[0];
      } else if (st.kind === "aim") {
        var d = a.plan.angle - a.startAim;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        aim = a.startAim + d * e;
      } else if (st.kind === "pull") power = a.plan.power * e;
      if (t === 1) {
        a.i++;
        a.t0 = now;
        if (st.kind === "place") { a.startAim = aim; placing = false; }
        if (a.i >= a.steps.length) {
          cpuAnim = null;
          rules.inHand = false;
          aim = a.plan.angle;
          strikeShot(a.plan.angle, a.plan.power, a.plan.spinX, a.plan.spinY);
        }
      }
    }

    // ------------------------------------------------------------ the loop
    function kick() { if (!raf && active) { last = 0; raf = requestAnimationFrame(loop); } }
    function loop(now) {
      raf = 0;
      if (!active) return;
      var dt = last ? Math.min(50, now - last) : 16;
      last = now;
      var busy = false, n;
      if (strike) {
        if (!strike.t0) strike.t0 = now;
        var st = Math.min(1, (now - strike.t0) / 90);
        strike.pull = strike.from - (strike.from + 0.3) * st * st;
        if (st >= 1) {
          var s = strike;
          strike = null;
          follow = { x: table.x[0], y: table.y[0], a: s.a, pull: -0.3, alpha: 1, t0: now };
          shoot(s.a, s.p, s.sx, s.sy);
        }
        busy = true;
      }
      if (phase === "roll") {
        acc += dt / 1000;
        var steps = 0;
        while (acc >= DT && steps < 400) { table.step(); acc -= DT; steps++; }
        if (table.events && table.events.length) {
          table.events.forEach(function (e) {
            if (e.t === "pot") {
              var p = POCKETS[e.p];
              roll(e.n, e.x - lastX[e.n], e.y - lastY[e.n]);
              sinking.push({ n: e.n, x: e.x, y: e.y, hx: p.x, hy: p.y, r: p.dr, t: 0 });
              { Kit.tone(150, 0.07, "triangle", 0.16); Kit.tone(96, 0.12, "sine", 0.14, 0.05); }
            } else if (e.t === "ball" && e.v > 6) {
              Kit.tone(1900 + Math.min(500, e.v * 2), 0.022, "sine", Math.min(0.16, e.v / 900));
            } else if (e.t === "rail" && e.v > 14) {
              Kit.tone(160, 0.045, "sine", Math.min(0.1, e.v / 1600));
            }
          });
          table.events = [];
        }
        for (n = 0; n < 16; n++) if (table.on[n]) {
          var dx = table.x[n] - lastX[n], dy = table.y[n] - lastY[n];
          if (dx || dy) { if (dx * dx + dy * dy < 9 * R * R) roll(n, dx, dy); lastX[n] = table.x[n]; lastY[n] = table.y[n]; }
        }
        if (!table.moving()) { acc = 0; table.events = null; settle(); }
        busy = true;
      }
      if (follow) {
        var ft = Math.min(1, (now - follow.t0) / 280);
        follow.pull = -0.3 - 1.4 * Math.sin(ft * Math.PI / 2);
        follow.alpha = 1 - ft;
        if (ft >= 1) follow = null;
        busy = true;
      }
      if (cpuAnim) { cpuFrame(now); busy = true; }
      if (sinking.length) {
        sinking.forEach(function (s) { s.t = Math.min(1, s.t + dt / 330); });
        sinking = sinking.filter(function (s) { return s.t < 1; });
        busy = true;
      }
      draw();
      if (busy || phase === "roll" || cpuAnim || sinking.length || strike || follow) raf = requestAnimationFrame(loop);
    }

    // ------------------------------------------------------------ your controls
    function yours() { return phase === "aim" && rules && rules.turn === "p"; }
    function wrapAngle(d) { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
    var drag = null;
    canvas.addEventListener("pointerdown", function (e) {
      if (!yours()) return;
      e.preventDefault();
      var p = toTable(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      if (rules.inHand && Math.hypot(p.x - table.x[0], p.y - table.y[0]) < R * 2.8) { drag = { kind: "cue" }; placing = true; draw(); return; }
      drag = { kind: "aim", x: e.clientX, y: e.clientY, moved: false, mouse: e.pointerType === "mouse", last: Math.atan2(p.y - table.y[0], p.x - table.x[0]), pocket: mustCall() ? pocketAt(p) : -1 };
      if (drag.mouse && drag.pocket < 0) aimAt(p);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var p = toTable(e.clientX, e.clientY);
      if (drag.kind === "cue") {
        var x = Math.max(R, Math.min((rules.kitchen ? HEAD : L - R), p.x)), y = Math.max(R, Math.min(W - R, p.y));
        if (table.free(x, y, 0)) { table.x[0] = x; table.y[0] = y; lastX[0] = x; lastY[0] = y; }
        draw();
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
      if (drag.mouse) { if (drag.moved || drag.pocket < 0) aimAt(p); return; }
      // a finger turns the cue around the cue ball by as much as it turns around it,
      // more gently close to the ball, so it never jumps to where you touch
      var ang = Math.atan2(p.y - table.y[0], p.x - table.x[0]), d = wrapAngle(ang - drag.last), r = Math.hypot(p.x - table.x[0], p.y - table.y[0]);
      drag.last = ang;
      if (drag.moved) { aim = wrapAngle(aim + d * Math.min(1, r / 12)); draw(); }
    });
    function endDrag(e) {
      if (!drag) return;
      if (drag.kind === "cue") placing = false;
      else if (!drag.moved && drag.pocket >= 0) callPocket(drag.pocket); // a tap on a pocket calls it for the 8
      else if (!drag.moved && !drag.mouse && e && e.type === "pointerup") aimAt(toTable(e.clientX, e.clientY)); // a tap aims there
      drag = null;
      draw();
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", function () { if (drag && drag.kind === "cue") placing = false; drag = null; draw(); });
    function pocketAt(p) {
      var best = -1, bd = Infinity;
      POCKETS.forEach(function (q, i) { var d = Math.hypot(p.x - q.x, p.y - q.y); if (d < q.dr + 2.8 && d < bd) { bd = d; best = i; } });
      return best;
    }
    // no shot on the 8 until a pocket is called
    function readyToShoot() {
      if (mustCall() && called < 0) { say("Pick a pocket for the 8 first."); return false; }
      return true;
    }
    function aimAt(p) {
      if (Math.hypot(p.x - table.x[0], p.y - table.y[0]) < 0.5) return;
      aim = Math.atan2(p.y - table.y[0], p.x - table.x[0]);
      draw();
    }
    // the power slot: grab anywhere, pull down, let go to shoot (back to the top to cancel)
    var pulling = null;
    function travel() { return Math.max(60, (powerEl.clientHeight || 200) - 24) * 0.6; }
    function paintPower() {
      var tr = travel();
      powerCue.style.transform = "translateY(" + (power * tr).toFixed(1) + "px)";
      marks.forEach(function (m, i) { m.style.top = (12 + tr * (i + 1) / 4 - 3).toFixed(1) + "px"; });
    }
    powerEl.addEventListener("pointerdown", function (e) {
      if (!yours()) return;
      e.preventDefault();
      if (!readyToShoot()) return;
      pulling = { y: e.clientY, tr: travel() };
      try { powerEl.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      power = 0;
      paintPower();
    });
    powerEl.addEventListener("pointermove", function (e) {
      if (!pulling) return;
      power = clamp01((e.clientY - pulling.y) / pulling.tr);
      paintPower();
      draw();
    });
    function release() {
      if (!pulling) return;
      pulling = null;
      if (power > 0.02 && yours() && readyToShoot()) { rules.inHand = false; placing = false; strikeShot(aim, power, spinX, spinY); }
      else { power = 0; paintPower(); draw(); }
    }
    powerEl.addEventListener("pointerup", release);
    powerEl.addEventListener("pointercancel", function () { pulling = null; power = 0; paintPower(); draw(); });
    // spin: where the cue hits the cue ball
    function paintSpin() {
      spinDot.style.left = (50 + spinX * 36) + "%";
      spinDot.style.top = (50 - spinY * 36) + "%";
    }
    var spinning = false;
    function spinFrom(e) {
      var r = spinEl.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) / 0.36, y = -((e.clientY - r.top) / r.height - 0.5) / 0.36;
      var d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; }
      if (d < 0.22) x = y = 0;
      spinX = x; spinY = y;
      paintSpin();
    }
    spinEl.addEventListener("pointerdown", function (e) { e.preventDefault(); spinning = true; try { spinEl.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } spinFrom(e); });
    spinEl.addEventListener("pointermove", function (e) { if (spinning) spinFrom(e); });
    spinEl.addEventListener("pointerup", function () { spinning = false; });
    function onKey(e) {
      if (!active || !yours() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key, step = (e.shiftKey ? 1 : 0.1) * Math.PI / 180;
      if (portrait && (k === "ArrowUp" || k === "ArrowDown")) k = k === "ArrowUp" ? "ArrowLeft" : "ArrowRight";
      if (k === "ArrowLeft") { aim -= step; draw(); e.preventDefault(); }
      else if (k === "ArrowRight") { aim += step; draw(); e.preventDefault(); }
      else if (k === "ArrowUp") { setPower = Math.min(1, setPower + 0.05); flashPower(); e.preventDefault(); }
      else if (k === "ArrowDown") { setPower = Math.max(0.05, setPower - 0.05); flashPower(); e.preventDefault(); }
      else if (/^[1-6]$/.test(k) && mustCall()) { callPocket(+k - 1); e.preventDefault(); }
      else if (k === " " || k === "Enter") {
        if (e.target && e.target.tagName === "BUTTON") return;
        e.preventDefault();
        if (!readyToShoot()) return;
        rules.inHand = false;
        clearTimeout(flashPower.t);
        power = setPower;
        strikeShot(aim, setPower, spinX, spinY);
      }
    }
    function flashPower() { power = setPower; paintPower(); draw(); clearTimeout(flashPower.t); flashPower.t = setTimeout(function () { if (phase === "aim") { power = 0; paintPower(); draw(); } }, 900); }
    document.addEventListener("keydown", onKey);
    modes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (!b || b.getAttribute("data-mode") === mode) return;
      mode = b.getAttribute("data-mode");
      save("pool:mode", mode);
      breaker = "p";
      resume();
    });
    Kit.sure(newBtn, function () { return !!kept[mode] && rules.status !== "over"; }, function () { begin(); });
    if (opts.saved && opts.saved.normal) kept.normal = opts.saved.normal;
    if (opts.saved && opts.saved.hard) kept.hard = opts.saved.hard;

    return {
      snapshot: function () { return kept.normal || kept.hard ? kept : null; },
      show: function () {
        active = true;
        readColors();
        size();
        if (!table) resume();
        else { showStats(); if (phase === "cpu" && !cpuAnim) cpuTimer = setTimeout(cpuTurn, 400); kick(); }
      },
      hide: function () { active = false; clearTimeout(cpuTimer); },
      readColors: function () { readColors(); draw(); },
      frame: canvas,
      get table() { return table; },
      get rules() { return rules; },
      get phase() { return phase; },
      get aim() { return aim; },
      set aim(v) { aim = v; draw(); },
      get mode() { return mode; },
      shoot: function (a, p, sx, sy) { if (yours() && !(mustCall() && called < 0)) { rules.inHand = false; shoot(a, p, sx || 0, sy || 0); return true; } return false; },
      call: callPocket,
      get called() { return called; },
      begin: begin,
      // tests: set up a table and whose turn it is
      setup: function (balls, turn, groups) {
        clearTimeout(cpuTimer); cpuAnim = null; strike = null; follow = null; sinking = [];
        table = new Table();
        balls.forEach(function (b) { table.x[b[0]] = b[1]; table.y[b[0]] = b[2]; table.on[b[0]] = 1; });
        upright();
        rules = new Rules();
        rules.isBreak = false; rules.kitchen = false; rules.inHand = false;
        rules.turn = turn || "p";
        if (groups) rules.groups = { p: groups, c: groups === "solid" ? "stripe" : "solid" };
        msgText = "";
        nextTurn();
      },
      toScreen: function (x, y) {
        var r = canvas.getBoundingClientRect();
        if (portrait) return { x: r.left + (y + RAIL) * scale, y: r.top + (L + RAIL - x) * scale };
        return { x: r.left + (x + RAIL) * scale, y: r.top + (y + RAIL) * scale };
      },
    };
  }

  var api = { Table: Table, Rules: Rules, plan: plan, chances: chances, guide: guide, mount: mount, L: L, W: W, R: R, POCKETS: POCKETS, SEGS: SEGS, HEAD: HEAD, FOOT: FOOT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pool = api;
})(typeof window !== "undefined" ? window : this);
