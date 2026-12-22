// A bot that plays every game over and over, looking for crashes, stuck
// screens and wrong scores. It drives the built game (dist/boredism.html) in
// headless Chrome with the clock sped up, so a round takes milliseconds.
//
//   npm run build && npm run test:bot              every game, about 40 s each
//   node tests/bot.mjs snake pegs --seconds 10     only these
//
// Along the way it checks that nothing throws, that nothing is drawn at an
// impossible place, that no number on screen reads NaN or undefined, that a
// finished game offers "Play again", that "New best" appears exactly when a
// record is set, that records never get worse, that a game left half-way comes
// back as it was, and that the page never scrolls sideways.
import puppeteer from "puppeteer";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const at = args.indexOf("--seconds");
const SECONDS = at >= 0 ? +args.splice(at, 2)[1] : 40;
const ALL = ["tetrism", "mineism", "linkism", "blockism", "pegs", "echo", "bricks", "snake", "chess", "pool", "guessism", "huntism", "ladder", "hangman",
  "sudokism", "picture", "flip", "merge", "presidents", "elements", "bible", "fbs", "mascots", "pro", "globeism", "americanism"];
const list = args.length ? args : ALL;
const FILE = process.env.PAGE || fileURLToPath(new URL("../dist/boredism.html", import.meta.url)); // PAGE: another copy to play

// ---------------------------------------------------------------- before the page's own code
function clockwork() {
  const native = { set: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window), every: window.setInterval.bind(window), stop: window.clearInterval.bind(window), now: performance.now.bind(performance) };
  const born = Date.now();
  let now = 0, id = 1, queue = [], ticker = 0, last = 0, frame = 16;
  const problems = (window.__problems = []);
  const seen = new Map();
  const note = (window.__note = (what) => {
    const n = (seen.get(what) || 0) + 1;
    seen.set(what, n);
    if (n === 1 && problems.length < 40) problems.push(what);
  });
  const add = (fn, t, a, every) => { const j = { id: id++, t, fn, a, every }; let i = queue.length; while (i && queue[i - 1].t > t) i--; queue.splice(i, 0, j); return j.id; };
  const drop = (n) => { const i = queue.findIndex((j) => j.id === n); if (i >= 0) queue.splice(i, 1); };
  function advance(ms) {
    const end = now + ms;
    while (queue.length && queue[0].t <= end) {
      const j = queue.shift();
      now = Math.max(now, j.t);
      if (j.every) { j.t = now + Math.max(1, j.every); let i = queue.length; while (i && queue[i - 1].t > j.t) i--; queue.splice(i, 0, j); }
      try { j.fn(...(j.a || [now])); } catch (e) { note("timer: " + (e && e.stack || e)); }
    }
    now = end;
  }
  window.setTimeout = (fn, ms, ...a) => add(fn, now + Math.max(0, +ms || 0), a);
  window.setInterval = (fn, ms, ...a) => add(fn, now + Math.max(1, +ms || 1), a, Math.max(1, +ms || 1));
  window.requestAnimationFrame = (fn) => add(fn, (Math.floor(now / frame + 1e-6) + 1) * frame);
  window.clearTimeout = window.clearInterval = window.cancelAnimationFrame = drop;
  performance.now = () => now;
  Date.now = () => born + Math.round(now);
  window.addEventListener("error", (e) => note("error: " + (e.error && e.error.stack || e.message)));
  window.addEventListener("unhandledrejection", (e) => note("promise: " + (e.reason && e.reason.stack || e.reason)));
  window.__clock = {
    advance,
    real: native.now,
    run() { last = native.now(); ticker = native.every(() => { const n = native.now(); advance(n - last); last = n; }, 8); },
    hold() { native.stop(ticker); },
    frames(ms) { frame = ms; }, // how often the page may redraw
    breathe: () => new Promise((r) => native.set(r, 0)),
    wait: (ms) => new Promise((r) => native.set(r, ms)),
  };
  window.__clock.run();
  // Drawing is checked instead of drawn: a broken number shows up here.
  const P = CanvasRenderingContext2D.prototype;
  window.__checkDrawing = () => {
    for (const m of ["fill", "stroke", "fillRect", "strokeRect", "clearRect", "arc", "ellipse", "moveTo", "lineTo", "quadraticCurveTo", "bezierCurveTo", "rect", "arcTo", "roundRect", "fillText", "strokeText", "drawImage", "translate", "rotate", "scale", "setTransform"]) {
      const was = P[m];
      if (!was) continue;
      const draws = /^(fill|stroke|fillRect|strokeRect|clearRect|fillText|strokeText|drawImage)$/.test(m);
      P[m] = function (...a) {
        for (const v of a) if (typeof v === "number" && !Number.isFinite(v)) { note(`drawing: ${m}(${a.join(", ")}) ` + new Error().stack.split("\n").slice(2, 5).join(" ")); break; }
        if (m === "arc" && a[2] < 0) note(`drawing: arc with radius ${a[2]} ` + new Error().stack.split("\n").slice(2, 5).join(" "));
        if (!draws) return was.apply(this, a);
      };
    }
  };
}

// ---------------------------------------------------------------- the players
async function play(id, seconds, seed) {
  const C = window.__clock, B = window.Boredism, note = window.__note;
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)], chance = (p) => rnd() < p;
  const quizGame = id === "globeism" || id === "americanism";
  const box = quizGame ? document.getElementById("game") : document.getElementById(id + "Panel");
  const g = () => B[id];
  const key = (k, up = true) => {
    const t = document.activeElement || document.body;
    t.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    if (up) t.dispatchEvent(new KeyboardEvent("keyup", { key: k, bubbles: true, cancelable: true }));
  };
  const point = (el, type, x, y, o) => el.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, pointerId: 1, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }, o)));
  const drag = (el, pts) => { point(el, "pointerdown", ...pts[0]); for (const p of pts.slice(1)) point(el, "pointermove", ...p); point(el, "pointerup", ...pts[pts.length - 1]); };
  const visible = (e) => e && !e.hidden && e.getClientRects().length > 0;
  const again = () => [...box.querySelectorAll(".is-again")].find(visible);
  const best = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("boredism:best:")) o[k] = localStorage.getItem(k); } return o; };
  const words = () => { const t = box.innerText; const m = /\b(NaN|undefined|null|Infinity|\[object)\b|-\d+:\d|:-\d/.exec(t); if (m) note(`screen says "${m[0]}": ` + t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")); };
  const settle = async (n = 3) => { for (let i = 0; i < n; i++) await C.breathe(); };

  // a game left half-way and picked up in a new page
  const kept = async () => {
    const c = g();
    if (!c.snapshot) return;
    const a = c.snapshot();
    if (!a) return;
    const saved = JSON.parse(JSON.stringify(a));
    const div = document.createElement("div");
    div.style.cssText = "position:absolute;left:-3000px;top:0;width:900px;height:700px";
    document.body.appendChild(div);
    const mod = { presidents: "Recall", elements: "Recall", bible: "Recall", fbs: "Recall", mascots: "Recall", pro: "Recall" }[id] || id[0].toUpperCase() + id.slice(1);
    const load = (k, f) => { const v = localStorage.getItem("boredism:" + k); return v === null ? f : JSON.parse(v); };
    let c2;
    try {
      c2 = window[mod].mount(div, { load, save() {}, fmtDate: String, words: window.BOREDISM_WORDS_READY, set: window.RECALL_SETS && window.RECALL_SETS[id], saved });
      c2.show();
      await settle();
      const b = c2.snapshot();
      const plain = (o) => JSON.stringify(o, (k, v) => (k === "elapsed" || k === "left" && typeof v === "number" && v > 1000 ? undefined : v));
      if (plain(b) !== plain(saved)) note(`a kept game came back different: ${plain(saved).slice(0, 220)} / ${(plain(b) || "nothing").slice(0, 220)}`);
      c2.hide();
    } catch (e) { note("picking a game up again: " + (e.stack || e)); }
    div.remove();
  };

  const stats = { games: 0, won: 0, moves: 0 };
  const over = (won) => { stats.games++; if (won) stats.won++; };

  // one whole round of each game; returns true if it was won
  const round = {
    async tetrism() {
      const c = g(), e = c.engine;
      if (c.status === "paused") c.resume();
      else if (c.status === "ready") key("ArrowDown"); // any arrow starts
      if (c.status !== "playing") { note("Stack didn't start: " + c.status); return; }
      const smart = chance(0.5), cap = 60 + int(300);
      for (let n = 0; c.status === "playing" || c.status === "paused"; n++) {
        if (c.status === "paused") { key("p"); if (c.status === "paused") c.resume(); }
        if (n > cap) { while (c.status === "playing" && n++ < 4000) { key(" "); C.advance(500); } if (c.status === "playing") note("Stack never ends"); break; }
        if (e.playable()) {
          let best = null;
          if (smart) for (let r = 0; r < 4; r++) for (let x = -2; x < 10; x++) {
            if (!e.fits(e.cur.t, r, x, e.cur.y)) continue;
            let y = e.cur.y; while (e.fits(e.cur.t, r, x, y + 1)) y++;
            const v = y * 3 + rnd() - [...Array(10).keys()].reduce((h, cx) => h, 0);
            if (!best || v > best.v) best = { v, r, x };
          }
          if (best) { for (let k = 0; k < 4 && e.cur.r !== best.r; k++) key("ArrowUp"); for (let k = 0; k < 12 && e.cur && e.cur.x !== best.x; k++) key(e.cur.x < best.x ? "ArrowRight" : "ArrowLeft"); }
          else for (let k = int(5); k > 0; k--) key(pick(["ArrowLeft", "ArrowRight", "ArrowUp", "z", "c", "ArrowDown"]));
          key(" ");
          stats.moves++;
        }
        C.advance(chance(0.1) ? 900 : 60);
        if (chance(0.004)) { key("p"); C.advance(3000); }
        if (n % 40 === 39) { words(); if (chance(0.15)) await kept(); }
      }
      return false;
    },
    async mineism() {
      const c = g(), b = c.board, n = b.state.length, good = chance(0.6);
      c.dig(int(n));
      for (let k = 0; b.status === "playing" && k < 4 * n; k++) {
        const i = int(n);
        if (good && b.mine[i]) { if (chance(0.3)) c.flag(i); }
        else if (chance(0.1)) { const p = c.cellCentre(i); drag(c.frame, [[p.x, p.y]]); }
        else if (!(b.state[i] === 2)) c.dig(i);
        stats.moves++;
        C.advance(40);
        if (chance(0.004)) await kept();
      }
      if (b.status === "playing") for (let i = 0; i < n && b.status === "playing"; i++) if (!b.mine[i] && b.state[i] !== 1) { if (b.state[i] === 2) c.flag(i); c.dig(i); }
      if (b.status === "playing") note("Mines never ends");
      C.advance(3000);
      return b.status === "won";
    },
    async linkism() {
      const c = g(), l = c.level, n = l.n;
      // the level itself: every square on exactly one line, each line joining its pair
      const on = new Set();
      l.solution.forEach((p, i) => {
        p.forEach((q, k) => { if (on.has(q)) note("Link: a square is on two lines"); on.add(q); if (k && Math.abs((q % n) - (p[k - 1] % n)) + Math.abs(Math.floor(q / n) - Math.floor(p[k - 1] / n)) !== 1) note("Link: a line jumps"); });
        const ends = [p[0], p[p.length - 1]].sort().join(), pair = [...l.pairs[i]].sort().join();
        if (ends !== pair) note(`Link: line ${i} doesn't join its pair ${ends} / ${pair}`);
      });
      if (on.size !== n * n) note(`Link: ${n * n - on.size} squares left over`);
      for (let k = int(6); k > 0; k--) { const pts = []; let q = int(n * n); for (let j = int(12); j >= 0; j--) { const p = c.cellCentre(q); pts.push([p.x, p.y]); const d = pick([1, -1, n, -n]); if (q + d >= 0 && q + d < n * n) q += d; } drag(c.frame, pts); C.advance(60); stats.moves++; if (c.won) return true; }
      if (chance(0.3)) await kept();
      // draw the answer with a finger
      if (chance(0.5)) for (const p of l.solution) { drag(c.frame, p.map((q) => { const r = c.cellCentre(q); return [r.x, r.y]; })); C.advance(30); }
      else c.solve();
      if (!c.won) note("Link: drawing the answer doesn't finish the level");
      C.advance(1500);
      const sizes = [...box.querySelectorAll(".link-size")];
      if (chance(0.3) && sizes.length) { again(); pick(sizes).click(); C.advance(50); if (!c.won) return "moved"; }
      return true;
    },
    async blockism() {
      const c = g(), G = c.game, smart = chance(0.5);
      while (!G.over) {
        const opts = [];
        G.hand.forEach((p, slot) => { if (!p) return; const bl = p.blocks || p; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (G.fits(bl, x, y)) opts.push([slot, x, y, smart ? G.fullLines(G.cellsOf(bl, x, y)).length || 0 : 0]); });
        if (!opts.length) { note("Blocks: nothing fits but the game goes on"); break; }
        const top = Math.max(...opts.map((o) => o[3]));
        const o = pick(opts.filter((q) => q[3] === top)), before = G.score;
        c.place(o[0], o[1], o[2]);
        if (G.score < before) note("Blocks: the score went down");
        stats.moves++;
        C.advance(80);
        if (stats.moves > 3000 && stats.games === 0) break;
        if (chance(0.01)) await kept();
      }
      C.advance(1500);
      return false;
    },
    async sudokism() {
      const c = g();
      for (let k = 0; c.making && k < 400; k++) { C.advance(30); await C.breathe(); }
      if (c.making) { note("Sudoku is still making a puzzle"); return; }
      const G = c.game;
      const grid = G.puzzle.map((v) => v || 0);
      if (window.Sudokism.countSolutions(grid.slice(), 2) !== 1) note("Sudoku: a puzzle with more than one answer");
      const left = [...Array(81).keys()].filter((i) => !G.puzzle[i]).sort(() => rnd() - 0.5);
      for (const i of left) {
        c.select(i);
        if (chance(0.1)) { c.put(1 + int(9)); C.advance(200); if (G.entries[i] === G.solution[i]) continue; c.select(i); }
        if (G.won) break;
        if (G.entries[i] !== G.solution[i]) c.put(G.solution[i]);
        stats.moves++;
        C.advance(300);
      }
      if (!G.won) note("Sudoku: filling in the answer doesn't finish it");
      C.advance(2500);
      if (chance(0.4)) { pick([...box.querySelectorAll(".link-size")]).click(); C.advance(50); return "moved"; }
      return true;
    },
    async picture() {
      const c = g(), p = c.puzzle, n = c.size, todo = [];
      if (window.Picture.solve) { /* the maker has already proved there is one answer */ }
      for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) todo.push([r, q]);
      todo.sort(() => rnd() - 0.5);
      for (const [r, q] of todo) { if (c.status !== "playing") break; if (chance(0.08)) c.set(r, q, pick([1, 2])); c.set(r, q, p.grid[r][q] ? 1 : chance(0.5) ? 2 : 0); stats.moves++; C.advance(120); if (chance(0.004)) await kept(); }
      if (c.status === "playing") note("Picture: filling in the answer doesn't finish it");
      C.advance(1500);
      if (chance(0.3)) { pick([...box.querySelectorAll(".link-size")]).click(); C.advance(50); return "moved"; }
      return true;
    },
    async flip() {
      const c = g();
      for (let k = int(8); k > 0; k--) { c.tap(int(25)); C.advance(200); stats.moves++; }
      if (chance(0.3)) await kept();
      if (c.status !== "playing") return true;
      const start = c.game.board.slice();
      let bestT = null;
      for (let m = 0; m < 32; m++) {
        const b = start.slice(), taps = [];
        const tap = (i) => { taps.push(i); const r = Math.floor(i / 5), q = i % 5; for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = q + dc; if (rr >= 0 && rr < 5 && cc >= 0 && cc < 5) b[rr * 5 + cc] ^= 1; } };
        for (let q = 0; q < 5; q++) if ((m >> q) & 1) tap(q);
        for (let r = 1; r < 5; r++) for (let q = 0; q < 5; q++) if (b[(r - 1) * 5 + q]) tap(r * 5 + q);
        if (!b.some(Boolean) && (!bestT || taps.length < bestT.length)) bestT = taps;
      }
      if (!bestT) { note("Flip: a board that can't be cleared"); return; }
      for (const i of bestT) { c.tap(i); C.advance(150); }
      if (c.status !== "won") note("Flip: a cleared board isn't won");
      C.advance(900);
      return true;
    },
    async merge() {
      const c = g(), greedy = chance(0.7), order = greedy ? ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"] : null;
      let last = 0;
      for (let k = 0; !c.game.over; k++) {
        const before = c.game.board.join();
        if (order) { for (const d of order) { key(d); if (c.game.over || c.game.board.join() !== before) break; } } else key(pick(["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]));
        if (order && !c.game.over && c.game.board.join() === before) { note("Merge: no move works but the game goes on"); break; }
        if (c.game.score < last) note("Merge: the score went down");
        last = c.game.score;
        stats.moves++;
        C.advance(60);
      }
      C.advance(1200);
      return false;
    },
    async echo() {
      const c = g();
      key("ArrowUp");
      const to = 3 + int(20), K = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];
      for (let k = 0; c.state !== "over" && k < 4000; k++) {
        if (c.state === "ready") { note("Echo didn't start"); break; }
        if (c.state !== "input") { C.advance(50); if (chance(0.01)) key(pick(K)); continue; }
        const want = c.game.seq[c.game.at];
        if (c.game.seq.length >= to && chance(0.5)) { if (chance(0.5)) C.advance(4000); else key(K[(want + 1) % 4]); }
        else key(K[want]);
        stats.moves++;
        C.advance(120);
      }
      if (c.state !== "over") note("Echo never ends: " + c.state);
      C.advance(3000);
      return false;
    },
    async bricks() {
      const c = g(), skill = chance(0.6) ? 1 : rnd(), stop = 4000 + int(12000);
      for (let k = 0; !c.game.over; k++) {
        const G = c.game;
        if (c.paused) key("p");
        if (G.stuck) key(" ");
        if (k < stop && (skill === 1 || chance(skill))) G.movePaddle(G.bx + (rnd() - 0.5) * G.pw * 0.8);
        C.advance(1000 / 60);
        stats.moves++;
        if (!(G.bx >= -5 && G.bx <= 365 && G.by >= -5 && G.by < 520)) { note(`Bricks: the ball left the field at ${G.bx}, ${G.by}`); break; }
        if (k % 600 === 599) { words(); if (chance(0.2)) await kept(); await C.breathe(); }
        if (k > 60000) { note("Bricks never ends"); break; }
      }
      C.advance(2500);
      return false;
    },
    async pegs() {
      const c = g(), aim = chance(0.5);
      for (let shots = 0; !c.game.over && shots < 200; shots++) {
        if (c.game.done) { const b = again(); if (!b) { C.advance(200); if (!again()) { note("Pegs: no way to the next level"); break; } continue; } b.click(); C.advance(400); if (c.game.done) { note("Pegs: Next level doesn't go on"); break; } continue; }
        let a = (rnd() - 0.5) * 2.6;
        if (aim) { // the best of a few tries, by the guide's own maths
          const o = c.game.level.pegs.filter((p) => p.kind === window.Pegs.ORANGE && !p.gone);
          if (o.length) { const p = pick(o); a = Math.atan2(p.x - window.Pegs.Game.LAUNCH.x, Math.max(20, p.y - window.Pegs.Game.LAUNCH.y)) + (rnd() - 0.5) * 0.05; }
        }
        const balls = c.game.balls;
        c.setAngle(a); c.fire();
        stats.moves++;
        let t = 0;
        for (; (c.game.ball || c.popping) && t < 60000; t += 100) { C.advance(100); const b = c.game.ball; if (b && !(b.x >= -5 && b.x <= 405 && b.y >= -60 && b.y < 640)) { note(`Pegs: the ball left the field at ${b.x}, ${b.y}`); break; } }
        if (t >= 60000) { note("Pegs: a ball never comes down"); break; }
        C.advance(700);
        if (c.game.balls > balls + 12) note("Pegs: too many balls came back");
        if (c.game.levelNo > 8) break;
        if (chance(0.03)) await kept();
      }
      C.advance(2500);
      if (!c.game.over) { for (let i = 0; !c.game.over && i < 300; i++) { if (c.game.done) { const b = again(); if (!b) { C.advance(200); if (!again()) { note("Pegs: no way to the next level"); break; } continue; } b.click(); C.advance(400); if (c.game.done) { note("Pegs: Next level doesn't go on"); break; } continue; } c.setAngle(1.45); c.fire(); for (let t = 0; (c.game.ball || c.popping) && t < 60000; t += 200) C.advance(200); C.advance(500); } }
      if (!c.game.over) { note("Pegs never ends"); return; }
      C.advance(2500);
      return false;
    },
    async snake() {
      const c = g(), K = { right: "ArrowRight", left: "ArrowLeft", up: "ArrowUp", down: "ArrowDown" }, D = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };
      const NX = window.Snake.NX, NY = window.Snake.NY, careless = chance(0.4) ? 0.05 : 0;
      key("ArrowRight");
      for (let k = 0; c.game.status === "playing" && k < 20000; k++) {
        if (c.paused) key(" ");
        const G = c.game, h = G.cells[0], body = new Set(G.cells.slice(0, -1).map(String));
        const free = (x, y) => x >= 0 && y >= 0 && x < NX && y < NY && !body.has(x + "," + y);
        const ways = Object.keys(D).map((d) => ({ d, x: h[0] + D[d][0], y: h[1] + D[d][1] })).filter((w) => free(w.x, w.y));
        if (ways.length) {
          // room to move first, then towards the ring
          const area = (x, y) => { const q = [[x, y]], hit = new Set([x + "," + y]); while (q.length && hit.size < G.cells.length + 8) { const [a, b] = q.pop(); for (const d in D) { const nx = a + D[d][0], ny = b + D[d][1], s2 = nx + "," + ny; if (free(nx, ny) && !hit.has(s2)) { hit.add(s2); q.push([nx, ny]); } } } return hit.size; };
          ways.forEach((w) => { w.v = Math.min(area(w.x, w.y), G.cells.length + 8) * 100 - (G.food ? Math.abs(w.x - G.food[0]) + Math.abs(w.y - G.food[1]) : 0); });
          ways.sort((a, b) => b.v - a.v);
          key(K[chance(careless) ? pick(Object.keys(D)) : ways[0].d]);
        }
        const len = G.cells.length;
        C.advance(window.Snake.STEP_MS);
        if (G.cells.length > len + 2) note("Snake grew by more than one");
        if (new Set(G.cells.map(String)).size !== G.cells.length && G.status === "playing") note("Snake crossed itself and went on");
        stats.moves++;
        if (k % 200 === 199 && chance(0.3)) { await kept(); }
      }
      if (c.game.status === "playing") note("Snake never ends");
      C.advance(3000);
      return c.game.status === "won";
    },
    async guessism() {
      const c = g();
      for (let i = 0; !c.game && i < 50; i++) { C.advance(20); await C.breathe(); }
      const W = await window.BOREDISM_WORDS_READY, all = [...W.allowed], knows = chance(0.6), when = 1 + int(6);
      for (let k = 0; c.game.status === "playing" && k < 60; k++) {
        const w = knows && c.game.rows.length + 1 >= when ? c.game.answer : pick(all);
        if (chance(0.1)) { for (const l of "zzzzz") key(l); key("Enter"); C.advance(800); for (let b = 0; b < 5; b++) key("Backspace"); }
        for (const l of w) { key(l); if (chance(0.05)) { key("Backspace"); key(l); } }
        key("Enter");
        stats.moves++;
        C.advance(2600); // the letters turn over
        if (c.busy) note("Guess: still busy after the row turned over");
      }
      if (c.game.status === "playing") note("Guess never ends");
      const st = c.stats;
      if (st && st.played < st.won) note("Guess: more wins than games");
      C.advance(2500);
      return c.game.status === "won";
    },
    async huntism() {
      const c = g();
      for (let i = 0; c.status === "ready" && i < 50; i++) { C.advance(20); await C.breathe(); }
      if (c.status !== "playing") { note("Hunt didn't start: " + c.status); return; }
      const words2 = Object.keys(c.board.all), n = int(30);
      for (let k = 0; k < n && c.status === "playing"; k++) {
        const w = words2.length && chance(0.8) ? pick(words2) : pick(["zzz", "cat", "a", "", "notaword"]);
        const before = c.board.score;
        if (typeof w === "string") c.submit(w);
        if (c.board.score < before) note("Hunt: the score went down");
        stats.moves++;
        C.advance(1000 + int(3000));
      }
      if (chance(0.3)) { // a finger wandering over the letters
        const p = [...Array(6)].map(() => { const q = c.squareCentre(int(16)); return [q.x, q.y]; }); drag(c.frame, p); C.advance(300);
      }
      if (chance(0.2)) await kept();
      for (let i = 0; c.status === "playing" && i < 100; i++) C.advance(5000);
      if (c.status !== "over") note("Hunt never ends: " + c.status);
      C.advance(1500);
      return false;
    },
    async ladder() {
      const c = g();
      for (let i = 0; !c.game && i < 50; i++) { C.advance(20); await C.breathe(); }
      const G = c.game, L = "abcdefghijklmnopqrstuvwxyz", near = (w) => { const o = []; for (let i = 0; i < w.length; i++) for (const l of L) { const v = w.slice(0, i) + l + w.slice(i + 1); if (v !== w && c.words.isWord(v)) o.push(v); } return o; };
      for (let k = int(4); k > 0 && G.status === "playing"; k--) { const o = near(G.last()).filter((w) => w !== G.start && G.steps.indexOf(w) < 0); if (!o.length) break; for (const l of pick(o)) key(l); key("Enter"); C.advance(300); stats.moves++; }
      if (G.status === "playing" && chance(0.3)) { key("Backspace"); C.advance(100); }
      if (G.status === "playing") { // the shortest way from here
        const from = G.last(), prev = new Map([[from, null]]), q = [from];
        while (q.length && !prev.has(G.target)) { const w = q.shift(); for (const v of near(w).concat(window.Ladder.diff(w, G.target) === 1 ? [G.target] : [])) if (!prev.has(v) && G.steps.indexOf(v) < 0 && v !== G.start) { prev.set(v, w); q.push(v); } }
        if (prev.has(G.target) && chance(0.85)) { const path = []; for (let w = G.target; w !== from; w = prev.get(w)) path.unshift(w); if (from === G.start && path.length > G.par) note(`Ladder: par ${G.par} but the shortest way is ${path.length}`); if (from === G.start && path.length < G.par && !path.length) note("Ladder: no steps"); for (const w of path) { for (const l of w) key(l); key("Enter"); C.advance(250); stats.moves++; } if (G.status !== "won") note(`Ladder: the way to ${G.target} doesn't count (${path})`); }
        else { const b = [...box.querySelectorAll(".mine-bar button")].filter(visible).pop(); b.click(); C.advance(50); if (G.status === "playing") b.click(); if (G.status !== "lost") note("Ladder: giving up doesn't end it: " + G.status); }
      }
      C.advance(1500);
      return G.status === "won";
    },
    async hangman() {
      const c = g();
      for (let i = 0; !c.game && i < 50; i++) { C.advance(20); await C.breathe(); }
      const G = c.game, knows = chance(0.6), letters = [..."abcdefghijklmnopqrstuvwxyz"].sort(() => rnd() - 0.5);
      if (!/^[a-z]{6,9}$/.test(G.word)) note("Hangman: odd word " + G.word);
      while (G.status === "playing" && letters.length) {
        let l = letters.pop();
        if (knows && chance(0.7)) { const h = [...G.word].find((x) => G.tried.indexOf(x) < 0); if (h) l = h; }
        key(l);
        stats.moves++;
        C.advance(400);
      }
      if (G.status === "playing") note("Hangman never ends");
      C.advance(1500);
      return G.status === "won";
    },
    async pool() {
      const c = g();
      let shots = 0;
      for (let k = 0; c.phase !== "over" && c.rules.status !== "over" && k < 200000; k++) {
        if (c.phase === "aim" && c.rules.turn === "p") {
          if (c.called < 0) c.call(int(6));
          c.aim = rnd() * Math.PI * 2;
          c.shoot(c.aim, 0.2 + rnd() * 0.8, rnd() - 0.5, rnd() - 0.5);
          shots++; stats.moves++;
          if (shots > 250) { note("Pool: 250 shots and no end"); break; }
          if (chance(0.03)) await kept();
        }
        C.advance(100);
        if (k % 100 === 99) await C.breathe();
        for (let i = 0; i < 16; i++) if (c.table.on[i] && !(Number.isFinite(c.table.x[i]) && Math.abs(c.table.x[i]) < 80 && Math.abs(c.table.y[i]) < 80)) { note(`Pool: ball ${i} is at ${c.table.x[i]}, ${c.table.y[i]}`); break; }
      }
      C.advance(3000);
      return c.rules.winner === "p";
    },
    async chess() {
      const c = g(), colour = pick(["w", "b"]);
      let n = 0;
      const t0 = C.real();
      while (c.status === "playing" && n < 160) {
        if (c.thinking) { await C.wait(4); C.advance(50); if (C.real() - t0 > 60000) { note("Chess: the computer never moves"); break; } continue; }
        const ms = c.pos.legal();
        if (!ms.length) break;
        const m = pick(ms), from = window.ChessCore.uci(m);
        if (!c.move(from)) { note("Chess refuses a legal move: " + from + " in " + c.pos.fen()); break; }
        n++; stats.moves++;
        C.advance(400);
      }
      void colour;
      if (c.status === "playing") { const b = [...box.querySelectorAll(".mine-bar button")].filter(visible).pop(); b.click(); C.advance(50); if (/Sure/.test(b.textContent)) b.click(); return "moved"; }
      return false;
    },
    async quiz() {
      const G = B.game, E = (x) => document.getElementById(x), inp = E("answer");
      const type = (t) => { inp.value = t; inp.dispatchEvent(new Event("input", { bubbles: true })); };
      if (G.status !== "playing") { B.startGame(); }
      const Q = B.quiz, all = Q.places || Q.items || [], names = all.map((p) => p.name), full = chance(0.25), stop = full ? 9999 : int(60);
      const left = names.slice().sort(() => rnd() - 0.5);
      for (let k = 0; k < stop && G.status === "playing" && G.found.size < names.length; k++) {
        if (G.mode === "map" || G.mode === "list") { if (!left.length) break; type(left.pop()); }
        else if (G.mode === "click") { if (chance(0.1)) key("Escape"); const p = B.mapView.selected && all.find((q) => q.id === B.mapView.selected); if (p) type(chance(0.1) ? "xx" : p.name); }
        else { const p = all.find((q) => q.id === G.order[G.cursor]); if (chance(0.15)) E(chance(0.5) ? "flagNext" : "flagPrev").click(); else if (p) type(G.mode === "capital" ? [].concat(window.GEO_CAPITALS[Q.id === "globeism" ? "countries" : "states"][p.id])[0] : p.name); if (p && k > 20 && !G.found.size) { note(`${id} ${G.mode}: right answers don't count (${p.name})`); break; } }
        if (chance(0.02)) { C.frames(50); C.advance(700); C.frames(1000); }
        C.advance(700);
        stats.moves++;
        if (k % 30 === 29) await C.breathe();
        if (chance(0.01)) { const was = E("timer").textContent; E("pauseBtn").click(); C.advance(20000); if (E("timer").textContent !== was) note("The clock runs while paused"); E("pauseBtn").click(); if (G.status !== "playing") note("Resume doesn't: " + G.status); }
      }
      if (G.status === "playing" && chance(0.5)) { C.frames(4000); for (let i = 0; G.status === "playing" && i < 200; i++) C.advance(20000); C.frames(1000); if (G.status === "playing") note("The quiz clock never runs out"); }
      if (G.status === "playing") B.endGame("giveup");
      C.advance(2500);
      if (!/^\d+%?$/.test((E("endPct").textContent || "").trim()) && !E("endPanel").hidden) note("The quiz result reads " + E("endPct").textContent);
      return G.found.size === names.length;
    },
  };
  const recall = async () => {
    const c = g(), set = window.RECALL_SETS[id], names = [...new Set(set.items.map((i) => i.key))].sort(() => rnd() - 0.5), full = chance(0.3), n = full ? names.length : int(names.length);
    const inp = box.querySelector("input");
    for (let k = 0; k < n; k++) {
      const G = c.game, had = G ? G.found.size : 0;
      if (chance(0.05)) c.type("qqq");
      c.type(names[k]);
      if (c.status === "over") break;
      if (!c.game.found.has(names[k])) C.advance(800); // "Cardinal" waits a moment in case it's "Cardinals"
      if (c.status === "over") break;
      if (c.game.found.size <= had && !c.game.found.has(names[k])) note(`${id}: "${names[k]}" isn't taken`);
      if (inp.value) inp.value = "";
      stats.moves++;
      C.advance(full ? 60 : 400);
      if (chance(0.004)) await kept();
    }
    if (c.status === "playing") { if (chance(0.5)) c.end(); else for (let i = 0; c.status === "playing" && i < 200; i++) C.advance(20000); }
    else if (c.status === "ready") { c.type("x"); C.advance(50); c.end(); }
    if (c.status !== "over") note(id + " never ends: " + c.status);
    if (full && c.game.found.size !== names.length) note(`${id}: naming them all leaves ${names.length - c.game.found.size}`);
    C.advance(2500);
    return full;
  };

  const modes = quizGame ? ["map", "list", "click", "flag", "capital", "shape"] : null;
  const run = quizGame ? round.quiz : round[id] || recall;
  if (quizGame) C.frames(1000); // turning the globe is the slow part
  const until = C.real() + seconds * 1000;
  while (C.real() < until) {
    if (modes) { B.openMode(modes[stats.games % modes.length]); C.advance(2500); for (let i = 0; i < 20 && !document.getElementById("playBtn").getClientRects().length; i++) { C.advance(500); await C.breathe(); } }
    if (chance(0.05)) { const c = quizGame ? null : g(); if (c) { c.hide(); C.advance(5000); c.show(); await settle(); } }
    const before = best(), games = stats.games;
    let r;
    try { r = await run(); } catch (e) { note("bot: " + (e.stack || e)); break; }
    await settle(1);
    words();
    if (r === "moved") { over(true); if (again()) { again().click(); C.advance(60); await settle(1); } continue; }
    over(r);
    const now = best(), better = Object.keys(now).filter((k) => now[k] !== before[k]);
    for (const k of Object.keys(before)) {
      if (!(k in now)) { note("a record vanished: " + k); continue; }
      const a = JSON.parse(before[k]), b = JSON.parse(now[k]);
      if (a && b && typeof a === "object") {
        if (typeof a.score === "number" && b.score < a.score) note(`a record got worse: ${k} ${before[k]} > ${now[k]}`);
        if (typeof a.n === "number" ? b.n < a.n || (b.n === a.n && b.ms > a.ms) : typeof a.ms === "number" && b.ms > a.ms) note(`a record got worse: ${k} ${before[k]} > ${now[k]}`);
      }
    }
    const label = [...box.querySelectorAll(".tet-stat-label")].filter(visible).map((e) => e.textContent), says = label.includes("New best");
    if (says !== better.length > 0 && !["ladder", "hangman", "guessism"].includes(id)) note(`"New best" is ${says ? "shown without" : "missing for"} a new record (${better.join() || "none"}; ${label.join()})`);
    const btn = quizGame ? [...box.querySelectorAll("button")].find((b) => visible(b) && b.textContent.trim() === "Play again") : again();
    if (!btn) { note("no Play again after a game: " + [...box.querySelectorAll("button")].filter(visible).map((b) => b.textContent.trim()).slice(0, 8).join(" | ")); break; }
    if (document.documentElement.scrollWidth > window.innerWidth) note("the page scrolls sideways after a game");
    if (!quizGame) {
      // by keyboard or by mouse, and the next game must take keys straight away
      if (chance(0.5)) btn.focus();
      btn.click();
      C.advance(60);
      await settle(1);
      if (document.activeElement === btn) note("Play again keeps the keyboard");
      if (again()) { note("Play again doesn't start a new game"); break; }
    } else if (chance(0.5)) { btn.click(); C.advance(60); if (B.game.status !== "playing" && B.game.status !== "ready") note("Play again leaves the quiz " + B.game.status); }
    if (stats.games === games) break;
  }
  stats.problems = window.__problems.slice();
  return stats;
}

// ---------------------------------------------------------------- run them
const browser = await puppeteer.launch({ args: ["--no-sandbox"], protocolTimeout: (SECONDS + 200) * 1000 });
let failed = 0, games = 0, moves = 0;
async function one(id, i) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(i % 2 ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1366, height: 900 });
  await page.evaluateOnNewDocument(clockwork);
  await page.goto("file://" + FILE);
  let r;
  try {
    await page.evaluate(async (id) => {
      const wait = window.__clock.wait;
      window.ArcadeKit.setSound(false);
      if (id === "globeism" || id === "americanism") { window.Boredism.go("geographism"); await wait(900); window.Boredism.go(id); await wait(1200); }
      else { const shelf = Object.keys(window.Boredism.SHELVES).find((s) => (window.Boredism.SHELVES[s].cards || window.Boredism.SHELVES[s].items || []).includes(id)); if (shelf) { window.Boredism.go(shelf); await wait(900); } window.Boredism.go(id); await wait(1200); }
      window.__clock.hold();
      window.__checkDrawing();
    }, id);
    r = await page.evaluate(`(${play})(${JSON.stringify(id)}, ${SECONDS}, ${Date.now() % 1e9 + i})`);
  } catch (e) { r = { games: 0, won: 0, moves: 0, problems: ["stopped: " + e.message.slice(0, 400)] }; }
  await context.close();
  games += r.games; moves += r.moves;
  if (r.problems.length || !r.games) failed++;
  console.log(`  ${r.problems.length || !r.games ? "FAIL" : "ok  "} ${id}: ${r.games} games, ${r.won} won, ${r.moves} moves`);
  r.problems.forEach((p) => console.log("         " + p.replace(/\n\s*/g, " < ").slice(0, 700)));
}
const queue = list.map((id, i) => [id, i]);
await Promise.all(Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, async () => { while (queue.length) await one(...queue.shift()); }));
await browser.close();
console.log(`\n${games} games, ${moves} moves, ${failed} of ${list.length} with problems`);
process.exit(failed ? 1 : 0);
