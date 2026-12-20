/*
 * Pool (Gameism.): 8-ball against the computer, Normal or Hard.
 *
 * Table in inches (a 7-foot table: 78 by 39 playing surface, balls 2.25 across), stepped
 * at 480 Hz: rolling drag, ball-ball collisions, cushions with pocket jaws,
 * follow/draw and side spin on the cue ball. The same steps run the shots
 * you see and the shots the computer tries out in its head.
 *
 * Rules (8-ball): break from behind the head string; the table is open
 * until someone pots a ball after the break, which gives them that group
 * (solids 1-7 or stripes 9-15). Pot your group, then the 8. Fouls (the cue
 * ball potted, nothing hit, or the wrong ball hit first) give the other
 * side ball in hand anywhere. Potting the 8 early, or on a foul, loses; an 8
 * potted on the break is set back on its spot.
 *
 * Records: "pool:stats" { normal, hard: { played, won, streak, best } } and
 * "best:pool" { normal, hard } (best win streaks).
 */
(function (root) {
  "use strict";
  var L = 78, W = 39, R = 1.125, C = 3.2, S = 2.4;
  var DT = 1 / 480, A = 10, K = 0.95, E_BALL = 0.95, E_RAIL = 0.75, VMAX = 300, STOP = 0.6;
  var HEAD = L / 4, FOOT = { x: L * 3 / 4, y: W / 2 };
  var POCKETS = [
    { x: -1, y: -1, r: 3, ax: 0.4, ay: 0.4, side: false }, { x: L / 2, y: -1.7, r: 2.7, ax: L / 2, ay: -0.6, side: true }, { x: L + 1, y: -1, r: 3, ax: L - 0.4, ay: 0.4, side: false },
    { x: -1, y: W + 1, r: 3, ax: 0.4, ay: W - 0.4, side: false }, { x: L / 2, y: W + 1.7, r: 2.7, ax: L / 2, ay: W + 0.6, side: true }, { x: L + 1, y: W + 1, r: 3, ax: L - 0.4, ay: W - 0.4, side: false },
  ];
  var JAWS = [[C, 0], [L / 2 - S, 0], [L / 2 + S, 0], [L - C, 0], [C, W], [L / 2 - S, W], [L / 2 + S, W], [L - C, W], [0, C], [0, W - C], [L, C], [L, W - C]];
  function inX(x) { return (x >= C && x <= L / 2 - S) || (x >= L / 2 + S && x <= L - C); }
  function inY(y) { return y >= C && y <= W - C; }
  function solid(n) { return n >= 1 && n <= 7; }
  function stripe(n) { return n >= 9 && n <= 15; }

  // ---------------------------------------------------------------- table
  function Table() {
    this.x = new Float64Array(16); this.y = new Float64Array(16);
    this.vx = new Float64Array(16); this.vy = new Float64Array(16);
    this.on = new Uint8Array(16);
    this.spinX = 0; this.spinY = 0;
    this.first = -1; this.potted = []; this.rails = 0;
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
    var rest = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15], order = [];
    var s = 1 + Math.floor(rnd() * 7), st = 9 + Math.floor(rnd() * 7);
    rest.splice(rest.indexOf(s), 1); rest.splice(rest.indexOf(st), 1);
    for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    var corners = rnd() < 0.5 ? [s, st] : [st, s], k = 0;
    this.on.fill(0); this.vx.fill(0); this.vy.fill(0);
    var gap = 0.004, dx = Math.sqrt(3) * (R + gap), n = 0;
    for (var row = 0; row < 5; row++) for (var c = 0; c <= row; c++) {
      var ball;
      if (row === 2 && c === 1) ball = 8;
      else if (row === 4 && c === 0) ball = corners[0];
      else if (row === 4 && c === 4) ball = corners[1];
      else ball = rest[k++];
      this.x[ball] = FOOT.x + row * dx;
      this.y[ball] = FOOT.y + (c - row / 2) * 2 * (R + gap);
      this.on[ball] = 1;
      n++;
    }
    this.x[0] = HEAD; this.y[0] = W / 2; this.on[0] = 1;
  };
  Table.prototype.moving = function () {
    for (var i = 0; i < 16; i++) if (this.on[i] && (this.vx[i] || this.vy[i])) return true;
    return false;
  };
  Table.prototype.shoot = function (angle, power, spinX, spinY) {
    var v = Math.max(0, Math.min(1, power)) * VMAX;
    this.vx[0] = Math.cos(angle) * v; this.vy[0] = Math.sin(angle) * v;
    this.spinX = spinX || 0; this.spinY = spinY || 0;
    this.first = -1; this.potted = []; this.rails = 0;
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
    for (i = 0; i < 16; i++) {
      if (!on[i] || !(vx[i] || vy[i])) continue;
      var sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]), dec = (A + K * sp) * DT;
      if (dec >= sp || sp < STOP) { vx[i] = vy[i] = 0; continue; }
      var f = (sp - dec) / sp;
      vx[i] *= f; vy[i] *= f;
      x[i] += vx[i] * DT; y[i] += vy[i] * DT;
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
        if (firstHit && this.spinY) {
          // follow or draw: the cue ball's spin takes over once it has hit
          vx[0] += this.spinY * 0.5 * s0 * ux; vy[0] += this.spinY * 0.5 * s0 * uy;
          this.spinY = 0;
        }
        ev(this, { t: "ball", v: rel });
      }
    }
    for (i = 0; i < 16; i++) {
      if (!on[i]) continue;
      var hit = 0;
      if (y[i] < R && inX(x[i])) { y[i] = R; if (vy[i] < 0) { vy[i] = -vy[i] * E_RAIL; hit = 1; } }
      else if (y[i] > W - R && inX(x[i])) { y[i] = W - R; if (vy[i] > 0) { vy[i] = -vy[i] * E_RAIL; hit = 1; } }
      if (x[i] < R && inY(y[i])) { x[i] = R; if (vx[i] < 0) { vx[i] = -vx[i] * E_RAIL; hit = 2; } }
      else if (x[i] > L - R && inY(y[i])) { x[i] = L - R; if (vx[i] > 0) { vx[i] = -vx[i] * E_RAIL; hit = 2; } }
      for (var k = 0; k < JAWS.length; k++) {
        var jx = x[i] - JAWS[k][0], jy = y[i] - JAWS[k][1], jd2 = jx * jx + jy * jy;
        if (jd2 >= R * R || jd2 === 0) continue;
        var jd = Math.sqrt(jd2), mx = jx / jd, my = jy / jd, vn = vx[i] * mx + vy[i] * my;
        x[i] = JAWS[k][0] + mx * R; y[i] = JAWS[k][1] + my * R;
        if (vn < 0) { vx[i] -= (1 + E_RAIL) * vn * mx; vy[i] -= (1 + E_RAIL) * vn * my; hit = 3; }
      }
      if (hit) {
        this.rails++;
        if (i === 0 && this.spinX && this.first >= 0) {
          // side spin pushes the cue ball along the cushion as it comes off
          var spd = Math.sqrt(vx[0] * vx[0] + vy[0] * vy[0]);
          if (hit === 1) vx[0] += this.spinX * 0.3 * spd * (y[0] < W / 2 ? 1 : -1);
          else if (hit === 2) vy[0] += this.spinX * 0.3 * spd * (x[0] < L / 2 ? -1 : 1);
          this.spinX *= 0.4;
        }
        ev(this, { t: "rail", v: Math.abs(vx[i]) + Math.abs(vy[i]) });
      }
      var out = x[i] < 0 || x[i] > L || y[i] < 0 || y[i] > W, pk = -1;
      for (var p = 0; p < 6; p++) {
        var px = x[i] - POCKETS[p].x, py = y[i] - POCKETS[p].y;
        if (px * px + py * py < POCKETS[p].r * POCKETS[p].r) { pk = p; break; }
      }
      if (out || pk >= 0) {
        if (pk < 0) pk = nearestPocket(x[i], y[i]);
        on[i] = 0; vx[i] = vy[i] = 0;
        this.potted.push(i);
        ev(this, { t: "pot", n: i, x: x[i], y: y[i], p: pk });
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
  Rules.prototype.left = function (t, s) {
    var g = this.groups[s];
    if (!g) return null;
    var c = 0;
    for (var n = 1; n < 16; n++) if (t.on[n] && (g === "solid" ? solid(n) : stripe(n))) c++;
    return c;
  };
  // after a shot on t (targets = what the shooter could hit, worked out before)
  // returns { foul, again, msg }
  Rules.prototype.judge = function (t, targets) {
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
        this.status = "over";
        this.winner = onEight && !foul ? s : other(s);
        this.why = onEight ? (foul ? "eight-foul" : "eight") : "eight-early";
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
        var ox = t.x[n], oy = t.y[n], dx = p.ax - ox, dy = p.ay - oy, d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 < 0.01) return;
        dx /= d2; dy /= d2;
        if (p.side && Math.abs(dy) < 0.6) return; // side pockets only take balls coming fairly square
        var gx = ox - dx * 2 * R, gy = oy - dy * 2 * R;
        if (gx < R * 0.9 || gx > L - R * 0.9 || gy < R * 0.9 || gy > W - R * 0.9) return;
        var ax = gx - cx, ay = gy - cy, d1 = Math.sqrt(ax * ax + ay * ay);
        if (d1 < 0.05) return;
        ax /= d1; ay /= d1;
        var cut = ax * dx + ay * dy;
        if (cut < 0.25) return;
        if (!clearPath(t, cx, cy, gx, gy, 0, n) || !clearPath(t, ox, oy, p.ax, p.ay, n, 0)) return;
        var vObj = speedFor(d2 + 2, 22), vHit = vObj / (cut * (1 + E_BALL) / 2), v0 = speedFor(d1, vHit);
        var score = cut * cut / (1 + (d1 + 1.6 * d2) / 45) * (p.side ? 0.8 : 1);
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
      POCKETS.forEach(function (p) {
        var ox = t.x[n], oy = t.y[n], dx = p.ax - ox, dy = p.ay - oy, d2 = Math.sqrt(dx * dx + dy * dy);
        if (d2 < 0.01) return;
        dx /= d2; dy /= d2;
        if (p.side && Math.abs(dy) < 0.6) return;
        [6, 9, 13].forEach(function (k) {
          [0, 0.25, -0.25].forEach(function (tilt) {
            var c = Math.cos(tilt), s = Math.sin(tilt), ex = dx * c - dy * s, ey = dx * s + dy * c;
            var cx = ox - dx * 2 * R - ex * k, cy = oy - dy * 2 * R - ey * k;
            if (rules.kitchen && cx > HEAD) return;
            if (!t.free(cx, cy, 0)) return;
            var list = chances(t, [n], cx, cy).filter(function (o) { return o.pocket === POCKETS.indexOf(p); });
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
  function outcome(t, rules, s, targets) {
    var r = rules.clone();
    var res = r.judge(t, targets);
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
  // the computer's shot: { angle, power, spinX, spinY, place: {x, y} or null }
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
        return { angle: pick.angle + gauss(rnd) * err, power: Math.min(1, pick.power * (1.15 + (rnd() - 0.5) * 0.3)), spinX: 0, spinY: 0, place: place };
      }
      var n = targets[Math.floor(rnd() * targets.length)] || 8;
      return { angle: Math.atan2(work.y[n] - work.y[0], work.x[n] - work.x[0]) + gauss(rnd) * 0.02, power: 0.35 + rnd() * 0.2, spinX: 0, spinY: 0, place: place };
    }
    // Hard: tries the best pots with different speeds and spins, and plays
    // for the next shot; with nothing on, it plays safe
    var tries = [];
    list.slice(0, 6).forEach(function (o) {
      [1.0, 1.35, 1.8].forEach(function (k) {
        [0, 0.6, -0.6].forEach(function (sy) { tries.push({ angle: o.angle, power: Math.min(1, o.power * k + 0.02), spinX: 0, spinY: sy }); });
      });
    });
    if (!list.length || tries.length < 9) {
      targets.forEach(function (n) {
        var base = Math.atan2(work.y[n] - work.y[0], work.x[n] - work.x[0]), d = Math.hypot(work.y[n] - work.y[0], work.x[n] - work.x[0]);
        [-0.8, -0.4, 0, 0.4, 0.8].forEach(function (off) {
          var a = base + Math.asin(Math.max(-1, Math.min(1, off * 2 * R / Math.max(d, 2 * R))));
          [0.22, 0.38, 0.6].forEach(function (pw) { tries.push({ angle: a, power: pw, spinX: 0, spinY: 0 }); });
        });
      });
    }
    var best = null, bestScore = -Infinity;
    tries.forEach(function (tr) {
      var sim = work.clone();
      sim.shoot(tr.angle, tr.power, tr.spinX, tr.spinY);
      sim.run();
      var sc = outcome(sim, rules, s, targets);
      if (sc > bestScore) { bestScore = sc; best = tr; }
    });
    if (!best) best = { angle: 0, power: 0.4, spinX: 0, spinY: 0 };
    return { angle: best.angle + gauss(rnd) * 0.0022, power: best.power * (1 + (rnd() - 0.5) * 0.03), spinX: best.spinX, spinY: best.spinY, place: place };
  }

  // the aim guide: where the cue ball meets the first ball or cushion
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
    // the cushions (with the ball's radius taken off)
    var wall = Infinity;
    if (ux > 0) wall = Math.min(wall, (L - R - x0) / ux); else if (ux < 0) wall = Math.min(wall, (R - x0) / ux);
    if (uy > 0) wall = Math.min(wall, (W - R - y0) / uy); else if (uy < 0) wall = Math.min(wall, (R - y0) / uy);
    if (hit < 0 || wall < bestT) return { x: x0 + ux * wall, y: y0 + uy * wall, ball: -1 };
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
  var RAIL = 3.6;

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var mode = load("pool:mode", "normal") === "hard" ? "hard" : "normal";
    var stats = load("pool:stats", null) || {};
    ["normal", "hard"].forEach(function (m) { stats[m] = stats[m] || { played: 0, won: 0, streak: 0, best: 0 }; });
    var table = null, rules = null, breaker = "p", phase = "idle", active = false;
    var aim = 0, power = 0, setPower = 0.5, spinX = 0, spinY = 0, shotTargets = [], sinking = [];
    var colors = {}, scale = 6, portrait = false, raf = 0, last = 0, acc = 0, cpuTimer = 0, cpuAnim = null, msgText = "";
    var placing = false;

    var wrap = el("div", "pool");
    var bar = el("div", "mine-bar pool-bar");
    var modes = el("div", "link-sizes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Computer");
    [["normal", "Normal"], ["hard", "Hard"]].forEach(function (m) {
      var b = el("button", "link-size", m[1]);
      b.type = "button";
      b.setAttribute("data-mode", m[0]);
      modes.appendChild(b);
    });
    bar.appendChild(modes);
    function stat(label) {
      var s = el("div", "tet-stat");
      var v = el("div", "tet-stat-value", "0");
      s.appendChild(v);
      s.appendChild(el("div", "tet-stat-label", label));
      bar.appendChild(s);
      return v;
    }
    var youEl = stat("You"), cpuEl = stat("Computer"), streakEl = stat("Streak"), bestStat = stat("Best");
    var youLabel = youEl.nextSibling, cpuLabel = cpuEl.nextSibling, bestLabel = bestStat.nextSibling;
    var tools = el("div", "mine-tools");
    var newBtn = el("button", "ghost-btn", "New game");
    newBtn.type = "button";
    tools.appendChild(newBtn);
    bar.appendChild(tools);
    wrap.appendChild(bar);

    var field = el("div", "pool-field");
    var canvas = el("canvas", "pool-canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Pool table");
    field.appendChild(canvas);
    var side = el("div", "pool-side");
    var spinEl = el("div", "pool-spin");
    spinEl.setAttribute("role", "slider");
    spinEl.setAttribute("aria-label", "Spin");
    var spinDot = el("div", "pool-spin-dot");
    spinEl.appendChild(spinDot);
    var powerEl = el("div", "pool-power");
    powerEl.setAttribute("role", "slider");
    powerEl.setAttribute("aria-label", "Power: pull down and let go to shoot");
    var powerFill = el("div", "pool-power-fill");
    powerEl.appendChild(powerFill);
    side.appendChild(spinEl);
    side.appendChild(powerEl);
    field.appendChild(side);
    wrap.appendChild(field);
    var msg = el("p", "gs-msg pool-msg");
    msg.setAttribute("aria-live", "polite");
    wrap.appendChild(msg);
    container.appendChild(wrap);

    function readColors() {
      colors = { ink: css("--fg"), paper: css("--bg"), cloth: css("--chs-light"), rail: css("--chs-dark"), w: css("--cp-w"), wl: css("--cp-w-line"), b: css("--cp-b"), bl: css("--cp-b-line"), muted: css("--muted"), font: css("--font") || "sans-serif" };
    }
    // ------------------------------------------------------------ layout
    var g = null, cw = 0, ch = 0;
    function size() {
      var phone = root.innerWidth < 760;
      portrait = phone && root.innerHeight > root.innerWidth;
      var sideW = phone ? 44 : 52;
      var availW = Math.min(container.clientWidth || 600, 1000) - sideW - 10;
      var availH = root.innerHeight - (phone ? 250 : 300);
      var TL = L + 2 * RAIL, TW = W + 2 * RAIL;
      scale = portrait ? Math.min(availW / TW, availH / TL) : Math.min(availW / TL, availH / TW);
      scale = Math.max(2.4, scale);
      cw = Math.round((portrait ? TW : TL) * scale); ch = Math.round((portrait ? TL : TW) * scale);
      var dpr = root.devicePixelRatio || 1;
      canvas.style.width = cw + "px"; canvas.style.height = ch + "px";
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
      g = canvas.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.__dpr = dpr;
      powerEl.style.height = Math.max(120, ch - (phone ? 56 : 64)) + "px";
      draw();
    }
    root.addEventListener("resize", function () { if (active) size(); });
    // table inches -> canvas pixels
    function setTableTransform() {
      var dpr = g.__dpr || 1, s = scale * dpr;
      if (portrait) g.setTransform(0, -s, s, 0, RAIL * s, (L + RAIL) * s); // x along the table runs up the screen, the head at the bottom
      else g.setTransform(s, 0, 0, s, RAIL * s, RAIL * s);
    }
    function toTable(px, py) {
      var r = canvas.getBoundingClientRect(), x = px - r.left, y = py - r.top;
      if (portrait) return { x: L + RAIL - y / scale, y: x / scale - RAIL };
      return { x: x / scale - RAIL, y: y / scale - RAIL };
    }

    // ------------------------------------------------------------ drawing
    function ballAt(n, x, y, rad, alpha) {
      g.globalAlpha = alpha === undefined ? 1 : alpha;
      g.save();
      g.translate(x, y);
      if (portrait) g.rotate(Math.PI / 2); // numbers read upright
      g.beginPath();
      g.arc(0, 0, rad, 0, Math.PI * 2);
      var dark = n === 8 || solid(n);
      g.fillStyle = dark ? colors.b : colors.w;
      g.fill();
      if (stripe(n)) {
        g.save();
        g.clip();
        g.fillStyle = colors.b;
        g.fillRect(-rad, -rad * 0.52, rad * 2, rad * 1.04);
        g.restore();
      }
      g.lineWidth = rad * 0.1;
      g.strokeStyle = n === 0 ? colors.wl : colors.b;
      g.stroke();
      if (n) {
        if (n === 8 || stripe(n)) {
          g.beginPath();
          g.arc(0, 0, rad * 0.5, 0, Math.PI * 2);
          g.fillStyle = colors.w;
          g.fill();
        }
        g.fillStyle = solid(n) ? colors.w : colors.b;
        g.font = "700 " + (rad * (n > 9 ? 0.62 : 0.72)) + "px " + colors.font;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(n), 0, rad * 0.04);
      }
      g.restore();
      g.globalAlpha = 1;
    }
    function draw() {
      if (!g) return;
      if (!colors.ink) readColors();
      var dpr = g.__dpr || 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, cw, ch);
      setTableTransform();
      // rails, cloth, pockets
      g.fillStyle = colors.rail;
      roundRect(-RAIL, -RAIL, L + 2 * RAIL, W + 2 * RAIL, 2.2);
      g.fill();
      g.fillStyle = colors.cloth;
      g.fillRect(0, 0, L, W);
      g.lineWidth = 0.22;
      g.strokeStyle = colors.ink;
      g.strokeRect(0, 0, L, W);
      roundRect(-RAIL, -RAIL, L + 2 * RAIL, W + 2 * RAIL, 2.2);
      g.lineWidth = 0.3;
      g.stroke();
      // sights on the rails
      g.fillStyle = colors.ink;
      for (var i = 1; i < 8; i++) if (i !== 4) { dot(i * L / 8, -RAIL / 2, 0.32); dot(i * L / 8, W + RAIL / 2, 0.32); }
      for (var j = 1; j < 4; j++) { dot(-RAIL / 2, j * W / 4, 0.32); dot(L + RAIL / 2, j * W / 4, 0.32); }
      g.fillStyle = colors.b;
      POCKETS.forEach(function (p) {
        g.beginPath();
        if (p.side) g.arc(p.x, p.y + (p.y < 0 ? 0.5 : -0.5), 2.35, 0, Math.PI * 2);
        else g.arc(p.x + (p.x < 0 ? 0.6 : -0.6), p.y + (p.y < 0 ? 0.6 : -0.6), 2.6, 0, Math.PI * 2);
        g.fill();
      });
      // head string while placing behind it, and the foot spot
      if (rules && rules.kitchen && rules.inHand) {
        g.strokeStyle = colors.ink;
        g.globalAlpha = 0.35;
        g.lineWidth = 0.15;
        g.beginPath(); g.moveTo(HEAD, 0); g.lineTo(HEAD, W); g.stroke();
        g.globalAlpha = 1;
      }
      g.fillStyle = colors.ink;
      g.globalAlpha = 0.35;
      dot(FOOT.x, FOOT.y, 0.3);
      g.globalAlpha = 1;
      if (!table) return;
      // aim guide and cue stick
      var aiming = (phase === "aim" || phase === "cpu") && table.on[0];
      if (aiming && phase === "aim") drawGuide();
      sinking.forEach(function (s) {
        ballAt(s.n, s.x + (s.px - s.x) * s.t, s.y + (s.py - s.y) * s.t, R * (1 - 0.35 * s.t), 1 - s.t);
      });
      for (var n = 15; n >= 0; n--) if (table.on[n]) ballAt(n, table.x[n], table.y[n], R);
      if (aiming && !placing) drawCue();
    }
    function dot(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    function roundRect(x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
      g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
      g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
      g.closePath();
    }
    function drawGuide() {
      var gd = guide(table, aim);
      g.strokeStyle = colors.ink;
      g.lineWidth = 0.16;
      g.globalAlpha = 0.85;
      g.beginPath(); g.moveTo(table.x[0], table.y[0]); g.lineTo(gd.x, gd.y); g.stroke();
      g.beginPath(); g.arc(gd.x, gd.y, R, 0, Math.PI * 2); g.stroke();
      if (gd.ball >= 0) {
        var ok = shotTargets.indexOf(gd.ball) >= 0 || rules.isBreak;
        var len = 4 + 10 * Math.max(0, gd.cut);
        g.lineWidth = 0.22;
        g.beginPath(); g.moveTo(table.x[gd.ball], table.y[gd.ball]); g.lineTo(table.x[gd.ball] + gd.ox * len, table.y[gd.ball] + gd.oy * len); g.stroke();
        g.lineWidth = 0.12;
        var cl = 3 + 7 * (1 - Math.max(0, gd.cut));
        g.beginPath(); g.moveTo(gd.x, gd.y); g.lineTo(gd.x + gd.cx * cl, gd.y + gd.cy * cl); g.stroke();
        if (!ok) {
          // the wrong ball first: a cross on the ghost ball
          g.lineWidth = 0.2;
          g.beginPath(); g.moveTo(gd.x - 0.7, gd.y - 0.7); g.lineTo(gd.x + 0.7, gd.y + 0.7); g.moveTo(gd.x + 0.7, gd.y - 0.7); g.lineTo(gd.x - 0.7, gd.y + 0.7); g.stroke();
        }
      }
      g.globalAlpha = 1;
    }
    function drawCue() {
      var ux = Math.cos(aim), uy = Math.sin(aim), back = R + 0.6 + power * 11, len = 44;
      var sx = table.x[0] - ux * back, sy = table.y[0] - uy * back, ex = sx - ux * len, ey = sy - uy * len;
      g.lineCap = "round";
      g.strokeStyle = colors.ink;
      g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(sx - ux * 1.4, sy - uy * 1.4); g.lineTo(ex, ey); g.stroke();
      g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - ux * 1.4, sy - uy * 1.4); g.stroke();
      g.lineCap = "butt";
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
      }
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
      cpuAnim = null;
      table = new Table();
      table.rack();
      msgText = "";
      rules = new Rules();
      rules.turn = breaker;
      breaker = breaker === "p" ? "c" : "p";
      sinking = [];
      spinX = spinY = 0;
      paintSpin();
      bestLabel.textContent = "Best";
      nextTurn();
    }
    function nextTurn() {
      power = 0;
      paintPower();
      shotTargets = rules.targets(table, rules.turn);
      if (rules.status === "over") return finish();
      if (rules.turn === "p") {
        phase = "aim";
        aim = defaultAim();
        if (!msgText) say(rules.isBreak ? "Your break." : rules.inHand ? "Ball in hand." : "Your shot.");
      } else {
        phase = "cpu";
        if (!msgText) say(rules.isBreak ? "The computer breaks." : "Computer's shot.");
        cpuTimer = setTimeout(cpuTurn, 550);
      }
      showStats();
      draw();
    }
    function defaultAim() {
      if (rules.isBreak) return Math.atan2(FOOT.y - table.y[0], FOOT.x - table.x[0]);
      var list = chances(table, shotTargets);
      if (list.length) return list[0].angle;
      var n = shotTargets[0];
      return n ? Math.atan2(table.y[n] - table.y[0], table.x[n] - table.x[0]) : aim;
    }
    function shoot(a, p, sx, sy) {
      if (!table.on[0]) return;
      shotTargets = rules.targets(table, rules.turn);
      table.events = [];
      table.shoot(a, p, sx, sy);
      Kit && Kit.tone(180 + p * 160, 0.05, "triangle", 0.12);
      phase = "roll";
      say("");
      wrap.classList.remove("pool-yours");
      kick();
    }
    function settle() {
      var shooter = rules.turn, before = rules.groups[shooter];
      var res = rules.judge(table, shotTargets);
      var who = shooter === "p" ? "You" : "The computer";
      if (rules.status === "over") return finish();
      if (res.foul) {
        var why = { scratch: " potted the cue ball", miss: " didn't hit a ball", wrong: " hit the wrong ball first" }[rules.why] || "";
        say("Foul: " + (shooter === "p" ? "you" : "the computer") + why + ". " + (rules.turn === "p" ? "Ball in hand." : "Computer's ball in hand."));
      } else if (!before && rules.groups[shooter]) say(who + (shooter === "p" ? " have " : " has ") + (rules.groups[shooter] === "solid" ? "solids." : "stripes."));
      else if (res.again) say(shooter === "p" ? "Your shot." : "Computer's shot.");
      else say(rules.turn === "p" ? "Your shot." : "Computer's shot.");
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
      }[rules.why] || (won ? "You win." : "The computer wins.");
      say(how);
      showStats();
      draw();
    }

    // ------------------------------------------------------------ the computer's turn
    function cpuTurn() {
      if (!active || phase !== "cpu") return;
      var p = plan(table, rules, mode === "hard");
      var steps = [];
      if (p.place) steps.push({ kind: "place", from: { x: table.x[0], y: table.y[0] }, to: p.place, ms: rules.isBreak ? 300 : 650 });
      steps.push({ kind: "aim", ms: 700 });
      steps.push({ kind: "pull", ms: 450 });
      var startAim = aim;
      cpuAnim = { steps: steps, i: 0, t0: performance.now(), plan: p, startAim: startAim };
      if (p.place && !table.on[0]) { table.on[0] = 1; table.x[0] = p.place.x; table.y[0] = p.place.y; }
      kick();
    }
    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function cpuFrame(now) {
      var a = cpuAnim, st = a.steps[a.i], t = Math.min(1, (now - a.t0) / st.ms), e = ease(t);
      if (st.kind === "place") {
        table.x[0] = st.from.x + (st.to.x - st.from.x) * e; table.y[0] = st.from.y + (st.to.y - st.from.y) * e;
        if (t === 1) a.startAim = aim = Math.atan2(FOOT.y - table.y[0], FOOT.x - table.x[0]);
      } else if (st.kind === "aim") {
        var d = a.plan.angle - a.startAim;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        aim = a.startAim + d * e;
      } else if (st.kind === "pull") power = a.plan.power * e;
      if (t === 1) {
        a.i++;
        a.t0 = now;
        if (st.kind === "place") a.startAim = aim;
        if (a.i >= a.steps.length) {
          cpuAnim = null;
          rules.inHand = false;
          power = 0;
          shoot(a.plan.angle, a.plan.power, a.plan.spinX, a.plan.spinY);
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
      var busy = false;
      if (phase === "roll") {
        acc += dt / 1000;
        var n = 0;
        while (acc >= DT && n < 400) { table.step(); acc -= DT; n++; }
        if (table.events && table.events.length) {
          table.events.forEach(function (e) {
            if (e.t === "pot") {
              var p = POCKETS[e.p];
              sinking.push({ n: e.n, x: e.x, y: e.y, px: p.x, py: p.y, t: 0 });
              Kit && Kit.tone(110, 0.12, "triangle", 0.22);
            } else if (e.t === "ball" && e.v > 8) Kit && Kit.tone(900 + Math.min(600, e.v * 2), 0.025, "square", Math.min(0.12, e.v / 1500));
          });
          table.events = [];
        }
        if (!table.moving()) { acc = 0; table.events = null; settle(); }
        busy = true;
      }
      if (cpuAnim) { cpuFrame(now); busy = true; }
      if (sinking.length) {
        sinking.forEach(function (s) { s.t = Math.min(1, s.t + dt / 240); });
        sinking = sinking.filter(function (s) { return s.t < 1; });
        busy = true;
      }
      draw();
      if (busy || phase === "roll" || cpuAnim || sinking.length) raf = requestAnimationFrame(loop);
    }

    // ------------------------------------------------------------ your controls
    function yours() { return phase === "aim" && rules && rules.turn === "p"; }
    var dragging = null;
    canvas.addEventListener("pointerdown", function (e) {
      if (!yours()) return;
      e.preventDefault();
      var p = toTable(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      if (rules.inHand && Math.hypot(p.x - table.x[0], p.y - table.y[0]) < R * 2.6) { dragging = "cue"; placing = true; draw(); return; }
      dragging = "aim";
      aimAt(p);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var p = toTable(e.clientX, e.clientY);
      if (dragging === "cue") {
        var x = Math.max(R, Math.min((rules.kitchen ? HEAD : L - R), p.x)), y = Math.max(R, Math.min(W - R, p.y));
        if (table.free(x, y, 0)) { table.x[0] = x; table.y[0] = y; }
        draw();
      } else aimAt(p);
    });
    function endDrag() { if (dragging === "cue") { placing = false; draw(); } dragging = null; }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    function aimAt(p) {
      if (Math.hypot(p.x - table.x[0], p.y - table.y[0]) < 0.5) return;
      aim = Math.atan2(p.y - table.y[0], p.x - table.x[0]);
      draw();
    }
    // the power strip: pull down, let go to shoot
    var pulling = false;
    function powerFrom(e) {
      var r = powerEl.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    }
    function paintPower() { powerFill.style.height = (power * 100) + "%"; }
    powerEl.addEventListener("pointerdown", function (e) {
      if (!yours()) return;
      e.preventDefault();
      pulling = true;
      try { powerEl.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      power = powerFrom(e);
      paintPower();
      draw();
    });
    powerEl.addEventListener("pointermove", function (e) {
      if (!pulling) return;
      power = powerFrom(e);
      paintPower();
      draw();
    });
    function release() {
      if (!pulling) return;
      pulling = false;
      var p = power;
      power = 0;
      paintPower();
      if (p > 0.03 && yours()) { rules.inHand = false; shoot(aim, p, spinX, spinY); }
      else draw();
    }
    powerEl.addEventListener("pointerup", release);
    powerEl.addEventListener("pointercancel", function () { pulling = false; power = 0; paintPower(); draw(); });
    // spin: where the cue hits the cue ball
    function paintSpin() {
      spinDot.style.left = (50 + spinX * 38) + "%";
      spinDot.style.top = (50 - spinY * 38) + "%";
    }
    var spinning = false;
    function spinFrom(e) {
      var r = spinEl.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) / 0.38, y = -((e.clientY - r.top) / r.height - 0.5) / 0.38;
      var d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; }
      if (d < 0.2) x = y = 0;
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
      else if (k === " " || k === "Enter") {
        if (e.target && e.target.tagName === "BUTTON") return;
        e.preventDefault();
        rules.inHand = false;
        shoot(aim, setPower, spinX, spinY);
      }
    }
    function flashPower() { power = setPower; paintPower(); draw(); clearTimeout(flashPower.t); flashPower.t = setTimeout(function () { if (phase === "aim") { power = 0; paintPower(); draw(); } }, 700); }
    document.addEventListener("keydown", onKey);
    modes.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (!b) return;
      mode = b.getAttribute("data-mode");
      save("pool:mode", mode);
      breaker = "p";
      begin();
    });
    newBtn.addEventListener("click", function () { begin(); });

    return {
      show: function () {
        active = true;
        readColors();
        size();
        if (!table) begin();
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
      shoot: function (a, p, sx, sy) { if (yours()) { rules.inHand = false; shoot(a, p, sx || 0, sy || 0); return true; } return false; },
      begin: begin,
      // tests: set up a table and whose turn it is
      setup: function (balls, turn, groups) {
        clearTimeout(cpuTimer); cpuAnim = null;
        table = new Table();
        balls.forEach(function (b) { table.x[b[0]] = b[1]; table.y[b[0]] = b[2]; table.on[b[0]] = 1; });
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

  var api = { Table: Table, Rules: Rules, plan: plan, chances: chances, guide: guide, mount: mount, L: L, W: W, R: R, POCKETS: POCKETS, HEAD: HEAD, FOOT: FOOT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pool = api;
})(typeof window !== "undefined" ? window : this);
