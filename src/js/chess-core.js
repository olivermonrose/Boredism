/*
 * Chess rules and the computer player (Gameism. > Chess), with no outside
 * code. ChessCore() builds everything from scratch so it can also run in a
 * Web Worker (game code sends it the source of this one function).
 *
 *   Board: 0x88 (square = rank * 16 + file, a1 = 0, h8 = 119); pieces
 *   1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king, white > 0.
 *   Move: from | to << 7 | promotion << 14 | flag << 17
 *         (flag 1 double pawn step, 2 en passant, 3 castling).
 *   Search: iterative deepening alpha-beta (PVS), quiescence, transposition
 *   table, null move, late move reductions, killers and history. Evaluation:
 *   tapered piece-square tables (the published PeSTO values) plus a bishop
 *   pair bonus.
 *
 *   Levels (rough ratings): 1 ~500 (sees one move, grabs material, often
 *   random), 2 ~1300 (two moves, brings the queen out early and attacks,
 *   sometimes blunders), 3 ~1600, 4 ~1900, 5 ~2200 (full search, ~1.5 s).
 */
function ChessCore() {
  "use strict";
  var WHITE = 1, BLACK = -1;
  var PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  var KN = [33, 31, 18, 14, -33, -31, -18, -14], KG = [1, -1, 16, -16, 17, 15, -17, -15];
  var DIAG = [17, 15, -17, -15], ORTH = [1, -1, 16, -16];
  var START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  var MATE = 30000, INF = 32000;

  // ------------------------------------------------------------ evaluation
  var MG_VAL = [0, 82, 337, 365, 477, 1025, 0], EG_VAL = [0, 94, 281, 297, 512, 936, 0];
  var PHASE = [0, 0, 1, 1, 2, 4, 0];
  // PeSTO tables, a8..h8 first (white's view)
  var MG = [null, [
    0, 0, 0, 0, 0, 0, 0, 0, 98, 134, 61, 95, 68, 126, 34, -11, -6, 7, 26, 31, 65, 56, 25, -20, -14, 13, 6, 21, 23, 12, 17, -23,
    -27, -2, -5, 12, 17, 6, 10, -25, -26, -4, -4, -10, 3, 3, 33, -12, -35, -1, -20, -23, -15, 24, 38, -22, 0, 0, 0, 0, 0, 0, 0, 0,
  ], [
    -167, -89, -34, -49, 61, -97, -15, -107, -73, -41, 72, 36, 23, 62, 7, -17, -47, 60, 37, 65, 84, 129, 73, 44, -9, 17, 19, 53, 37, 69, 18, 22,
    -13, 4, 16, 13, 28, 19, 21, -8, -23, -9, 12, 10, 19, 17, 25, -16, -29, -53, -12, -3, -1, 18, -14, -19, -105, -21, -58, -33, -17, -28, -19, -23,
  ], [
    -29, 4, -82, -37, -25, -42, 7, -8, -26, 16, -18, -13, 30, 59, 18, -47, -16, 37, 43, 40, 35, 50, 37, -2, -4, 5, 19, 50, 37, 37, 7, -2,
    -6, 13, 13, 26, 34, 12, 10, 4, 0, 15, 15, 15, 14, 27, 18, 10, 4, 15, 16, 0, 7, 21, 33, 1, -33, -3, -14, -21, -13, -12, -39, -21,
  ], [
    32, 42, 32, 51, 63, 9, 31, 43, 27, 32, 58, 62, 80, 67, 26, 44, -5, 19, 26, 36, 17, 45, 61, 16, -24, -11, 7, 26, 24, 35, -8, -20,
    -36, -26, -12, -1, 9, -7, 6, -23, -45, -25, -16, -17, 3, 0, -5, -33, -44, -16, -20, -9, -1, 11, -6, -71, -19, -13, 1, 17, 16, 7, -37, -26,
  ], [
    -28, 0, 29, 12, 59, 44, 43, 45, -24, -39, -5, 1, -16, 57, 28, 54, -13, -17, 7, 8, 29, 56, 47, 57, -27, -27, -16, -16, -1, 17, -2, 1,
    -9, -26, -9, -10, -2, -4, 3, -3, -14, 2, -11, -2, -5, 2, 14, 5, -35, -8, 11, 2, 8, 15, -3, 1, -1, -18, -9, 10, -15, -25, -31, -50,
  ], [
    -65, 23, 16, -15, -56, -34, 2, 13, 29, -1, -20, -7, -8, -4, -38, -29, -9, 24, 2, -16, -20, 6, 22, -22, -17, -20, -12, -27, -30, -25, -14, -36,
    -49, -1, -27, -39, -46, -44, -33, -51, -14, -14, -22, -46, -44, -30, -15, -27, 1, 7, -8, -64, -43, -16, 9, 8, -15, 36, 12, -54, 8, -28, 24, 14,
  ]];
  var EG = [null, [
    0, 0, 0, 0, 0, 0, 0, 0, 178, 173, 158, 134, 147, 132, 165, 187, 94, 100, 85, 67, 56, 53, 82, 84, 32, 24, 13, 5, -2, 4, 17, 17,
    13, 9, -3, -7, -7, -8, 3, -1, 4, 7, -6, 1, 0, -5, -1, -8, 13, 8, 8, 10, 13, 0, 2, -7, 0, 0, 0, 0, 0, 0, 0, 0,
  ], [
    -58, -38, -13, -28, -31, -27, -63, -99, -25, -8, -25, -2, -9, -25, -24, -52, -24, -20, 10, 9, -1, -9, -19, -41, -17, 3, 22, 22, 22, 11, 8, -18,
    -18, -6, 16, 25, 16, 17, 4, -18, -23, -3, -1, 15, 10, -3, -20, -22, -42, -20, -10, -5, -2, -20, -23, -44, -29, -51, -23, -15, -22, -18, -50, -64,
  ], [
    -14, -21, -11, -8, -7, -9, -17, -24, -8, -4, 7, -12, -3, -13, -4, -14, 2, -8, 0, -1, -2, 6, 0, 4, -3, 9, 12, 9, 14, 10, 3, 2,
    -6, 3, 13, 19, 7, 10, -3, -9, -12, -3, 8, 10, 13, 3, -7, -15, -14, -18, -7, -1, 4, -9, -15, -27, -23, -9, -23, -5, -9, -16, -5, -17,
  ], [
    13, 10, 18, 15, 12, 12, 8, 5, 11, 13, 13, 11, -3, 3, 8, 3, 7, 7, 7, 5, 4, -3, -5, -3, 4, 3, 13, 1, 2, 1, -1, 2,
    3, 5, 8, 4, -5, -6, -8, -11, -4, 0, -5, -1, -7, -12, -8, -16, -6, -6, 0, 2, -9, -9, -11, -3, -9, 2, 3, -1, -5, -13, 4, -20,
  ], [
    -9, 22, 22, 27, 27, 19, 10, 20, -17, 20, 32, 41, 58, 25, 30, 0, -20, 6, 9, 49, 47, 35, 19, 9, 3, 22, 24, 45, 57, 40, 57, 36,
    -18, 28, 19, 47, 31, 34, 39, 23, -16, -27, 15, 6, 9, 17, 10, 5, -22, -23, -30, -16, -16, -23, -36, -32, -33, -28, -22, -43, -5, -32, -20, -41,
  ], [
    -74, -35, -18, -18, -11, 15, 4, -17, -12, 17, 14, 17, 17, 38, 23, 11, 10, 17, 23, 15, 20, 45, 44, 13, -8, 22, 24, 27, 26, 33, 26, 3,
    -18, -4, 21, 24, 27, 23, 9, -11, -19, -3, 11, 21, 23, 16, 7, -9, -27, -11, 4, 13, 14, 4, -5, -17, -53, -34, -21, -11, -28, -14, -24, -43,
  ]];
  // score tables by [piece + 6][square 0x88], material included
  var MGT = [], EGT = [];
  (function () {
    for (var p = -6; p <= 6; p++) {
      var mg = new Int16Array(128), eg = new Int16Array(128);
      if (p) {
        var t = Math.abs(p);
        for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
          var i = p > 0 ? (7 - r) * 8 + f : r * 8 + f;
          mg[r * 16 + f] = MG_VAL[t] + MG[t][i];
          eg[r * 16 + f] = EG_VAL[t] + EG[t][i];
        }
      }
      MGT[p + 6] = mg;
      EGT[p + 6] = eg;
    }
  })();

  // ------------------------------------------------------------ hashing
  var seed = 0x9e3779b9;
  function rand32() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
  var ZLO = [], ZHI = [];
  for (var zp = 0; zp < 13; zp++) {
    var lo = new Int32Array(128), hi = new Int32Array(128);
    for (var zs = 0; zs < 128; zs++) { lo[zs] = rand32(); hi[zs] = rand32(); }
    ZLO.push(lo); ZHI.push(hi);
  }
  var ZSIDE_LO = rand32(), ZSIDE_HI = rand32();
  var ZC_LO = [], ZC_HI = [];
  for (var zc = 0; zc < 16; zc++) { ZC_LO.push(rand32()); ZC_HI.push(rand32()); }
  // castling rights kept after a move from or to each square
  var CR = new Int8Array(128).fill(15);
  CR[0] = 13; CR[7] = 14; CR[4] = 12; CR[112] = 7; CR[119] = 11; CR[116] = 3;

  // ------------------------------------------------------------ position
  function Position(fen) {
    this.b = new Int8Array(128);
    this.side = WHITE;
    this.castle = 0;
    this.ep = -1;
    this.half = 0;
    this.full = 1;
    this.kings = [0, 0]; // white, black
    this.lo = 0; this.hi = 0;
    this.mg = [0, 0]; this.eg = [0, 0]; this.phase = 0;
    this.bishops = [0, 0];
    this.hist = []; // hash (lo) of every position so far, for repetitions
    this.undo = [];
    this.load(fen || START);
  }
  Position.prototype.put = function (sq, p) {
    this.b[sq] = p;
    var c = p > 0 ? 0 : 1, t = p > 0 ? p : -p;
    this.mg[c] += MGT[p + 6][sq]; this.eg[c] += EGT[p + 6][sq];
    this.phase += PHASE[t];
    if (t === BISHOP) this.bishops[c]++;
    this.lo ^= ZLO[p + 6][sq]; this.hi ^= ZHI[p + 6][sq];
  };
  Position.prototype.take = function (sq) {
    var p = this.b[sq];
    this.b[sq] = 0;
    var c = p > 0 ? 0 : 1, t = p > 0 ? p : -p;
    this.mg[c] -= MGT[p + 6][sq]; this.eg[c] -= EGT[p + 6][sq];
    this.phase -= PHASE[t];
    if (t === BISHOP) this.bishops[c]--;
    this.lo ^= ZLO[p + 6][sq]; this.hi ^= ZHI[p + 6][sq];
    return p;
  };
  Position.prototype.load = function (fen) {
    var parts = fen.trim().split(/\s+/), rows = parts[0].split("/");
    this.b.fill(0);
    this.lo = this.hi = 0; this.mg = [0, 0]; this.eg = [0, 0]; this.phase = 0; this.bishops = [0, 0];
    var map = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
    for (var r = 0; r < 8; r++) {
      var f = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (/\d/.test(ch)) { f += +ch; continue; }
        var t = map[ch.toLowerCase()], p = ch === ch.toLowerCase() ? -t : t, sq = (7 - r) * 16 + f;
        this.put(sq, p);
        if (t === KING) this.kings[p > 0 ? 0 : 1] = sq;
        f++;
      }
    }
    this.side = parts[1] === "b" ? BLACK : WHITE;
    this.castle = 0;
    var cs = parts[2] || "-";
    if (cs.indexOf("K") >= 0) this.castle |= 1;
    if (cs.indexOf("Q") >= 0) this.castle |= 2;
    if (cs.indexOf("k") >= 0) this.castle |= 4;
    if (cs.indexOf("q") >= 0) this.castle |= 8;
    this.ep = parts[3] && parts[3] !== "-" ? sqOf(parts[3]) : -1;
    this.half = +(parts[4] || 0);
    this.full = +(parts[5] || 1);
    this.lo ^= ZC_LO[this.castle]; this.hi ^= ZC_HI[this.castle];
    if (this.ep >= 0) { this.lo ^= ZLO[6][this.ep]; this.hi ^= ZHI[6][this.ep]; }
    if (this.side === BLACK) { this.lo ^= ZSIDE_LO; this.hi ^= ZSIDE_HI; }
    this.hist = [this.lo];
    this.undo = [];
  };
  Position.prototype.fen = function () {
    var s = "", names = " pnbrqk";
    for (var r = 7; r >= 0; r--) {
      var empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = this.b[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        s += p > 0 ? names[p].toUpperCase() : names[-p];
      }
      if (empty) s += empty;
      if (r) s += "/";
    }
    var c = (this.castle & 1 ? "K" : "") + (this.castle & 2 ? "Q" : "") + (this.castle & 4 ? "k" : "") + (this.castle & 8 ? "q" : "");
    return s + " " + (this.side > 0 ? "w" : "b") + " " + (c || "-") + " " + (this.ep >= 0 ? sqName(this.ep) : "-") + " " + this.half + " " + this.full;
  };
  function sqOf(name) { return (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97); }
  function sqName(sq) { return String.fromCharCode(97 + (sq & 7)) + String.fromCharCode(49 + (sq >> 4)); }

  // is square sq attacked by side by (1 white, -1 black)?
  Position.prototype.attacked = function (sq, by) {
    var b = this.b, i, t, d;
    if (by > 0) {
      t = sq - 15; if (!(t & 0x88) && b[t] === PAWN) return true;
      t = sq - 17; if (!(t & 0x88) && b[t] === PAWN) return true;
    } else {
      t = sq + 15; if (!(t & 0x88) && b[t] === -PAWN) return true;
      t = sq + 17; if (!(t & 0x88) && b[t] === -PAWN) return true;
    }
    var kn = KNIGHT * by, kg = KING * by, bi = BISHOP * by, ro = ROOK * by, qu = QUEEN * by;
    for (i = 0; i < 8; i++) {
      t = sq + KN[i]; if (!(t & 0x88) && b[t] === kn) return true;
      t = sq + KG[i]; if (!(t & 0x88) && b[t] === kg) return true;
    }
    for (i = 0; i < 4; i++) {
      d = DIAG[i];
      for (t = sq + d; !(t & 0x88); t += d) { var p = b[t]; if (p) { if (p === bi || p === qu) return true; break; } }
      d = ORTH[i];
      for (t = sq + d; !(t & 0x88); t += d) { var q = b[t]; if (q) { if (q === ro || q === qu) return true; break; } }
    }
    return false;
  };
  Position.prototype.inCheck = function (side) {
    side = side || this.side;
    return this.attacked(this.kings[side > 0 ? 0 : 1], -side);
  };

  // pseudo-legal moves into out (captures and queen promotions only if caps)
  Position.prototype.gen = function (out, caps) {
    var b = this.b, s = this.side, n = 0;
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = b[sq];
      if (!p || (p > 0) !== (s > 0)) continue;
      var t = p > 0 ? p : -p, to, i, d, q;
      if (t === PAWN) {
        var dir = 16 * s, last = s > 0 ? 7 : 0, first = s > 0 ? 1 : 6;
        to = sq + dir;
        if (!(to & 0x88) && !b[to]) {
          if ((to >> 4) === last) {
            out[n++] = sq | to << 7 | QUEEN << 14;
            if (!caps) { out[n++] = sq | to << 7 | KNIGHT << 14; out[n++] = sq | to << 7 | ROOK << 14; out[n++] = sq | to << 7 | BISHOP << 14; }
          } else if (!caps) {
            out[n++] = sq | to << 7;
            if ((sq >> 4) === first && !b[to + dir]) out[n++] = sq | (to + dir) << 7 | 1 << 17;
          }
        }
        for (i = -1; i <= 1; i += 2) {
          to = sq + dir + i;
          if (to & 0x88) continue;
          q = b[to];
          if (q && (q > 0) !== (s > 0)) {
            if ((to >> 4) === last) {
              out[n++] = sq | to << 7 | QUEEN << 14;
              if (!caps) { out[n++] = sq | to << 7 | KNIGHT << 14; out[n++] = sq | to << 7 | ROOK << 14; out[n++] = sq | to << 7 | BISHOP << 14; }
            } else out[n++] = sq | to << 7;
          } else if (to === this.ep) out[n++] = sq | to << 7 | 2 << 17;
        }
      } else if (t === KNIGHT || t === KING) {
        var offs = t === KNIGHT ? KN : KG;
        for (i = 0; i < 8; i++) {
          to = sq + offs[i];
          if (to & 0x88) continue;
          q = b[to];
          if (q ? (q > 0) !== (s > 0) : !caps) out[n++] = sq | to << 7;
        }
        if (t === KING && !caps) {
          if (s > 0 && sq === 4) {
            if ((this.castle & 1) && !b[5] && !b[6] && b[7] === ROOK && !this.attacked(4, -1) && !this.attacked(5, -1) && !this.attacked(6, -1)) out[n++] = 4 | 6 << 7 | 3 << 17;
            if ((this.castle & 2) && !b[3] && !b[2] && !b[1] && b[0] === ROOK && !this.attacked(4, -1) && !this.attacked(3, -1) && !this.attacked(2, -1)) out[n++] = 4 | 2 << 7 | 3 << 17;
          } else if (s < 0 && sq === 116) {
            if ((this.castle & 4) && !b[117] && !b[118] && b[119] === -ROOK && !this.attacked(116, 1) && !this.attacked(117, 1) && !this.attacked(118, 1)) out[n++] = 116 | 118 << 7 | 3 << 17;
            if ((this.castle & 8) && !b[115] && !b[114] && !b[113] && b[112] === -ROOK && !this.attacked(116, 1) && !this.attacked(115, 1) && !this.attacked(114, 1)) out[n++] = 116 | 114 << 7 | 3 << 17;
          }
        }
      } else {
        var dirs = t === BISHOP ? DIAG : t === ROOK ? ORTH : KG, nd = t === QUEEN ? 8 : 4;
        for (i = 0; i < nd; i++) {
          d = dirs[i];
          for (to = sq + d; !(to & 0x88); to += d) {
            q = b[to];
            if (!q) { if (!caps) out[n++] = sq | to << 7; continue; }
            if ((q > 0) !== (s > 0)) out[n++] = sq | to << 7;
            break;
          }
        }
      }
    }
    return n;
  };

  // play move m; false (and nothing changed) if it leaves the mover in check
  Position.prototype.make = function (m) {
    var from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    var b = this.b, s = this.side;
    this.undo.push(m, b[to], this.castle, this.ep, this.half, this.lo, this.hi);
    var p = this.take(from), cap = 0;
    if (b[to]) cap = this.take(to);
    if (flag === 2) cap = this.take(to - 16 * s);
    this.put(to, promo ? promo * s : p);
    if (flag === 3) {
      if (to === 6) this.put(5, this.take(7));
      else if (to === 2) this.put(3, this.take(0));
      else if (to === 118) this.put(117, this.take(119));
      else this.put(115, this.take(112));
    }
    if (p === KING) this.kings[0] = to; else if (p === -KING) this.kings[1] = to;
    this.lo ^= ZC_LO[this.castle]; this.hi ^= ZC_HI[this.castle];
    this.castle &= CR[from] & CR[to];
    this.lo ^= ZC_LO[this.castle]; this.hi ^= ZC_HI[this.castle];
    if (this.ep >= 0) { this.lo ^= ZLO[6][this.ep]; this.hi ^= ZHI[6][this.ep]; }
    this.ep = flag === 1 ? from + 16 * s : -1;
    if (this.ep >= 0) { this.lo ^= ZLO[6][this.ep]; this.hi ^= ZHI[6][this.ep]; }
    this.half = (p === PAWN || p === -PAWN || cap) ? 0 : this.half + 1;
    if (s < 0) this.full++;
    this.side = -s;
    this.lo ^= ZSIDE_LO; this.hi ^= ZSIDE_HI;
    this.hist.push(this.lo);
    if (this.attacked(this.kings[s > 0 ? 0 : 1], -s)) { this.unmake(); return false; }
    return true;
  };
  Position.prototype.unmake = function () {
    var u = this.undo, hi = u.pop(), lo = u.pop(), half = u.pop(), ep = u.pop(), castle = u.pop(), cap = u.pop(), m = u.pop();
    var from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    this.hist.pop();
    this.side = -this.side;
    var s = this.side;
    if (s < 0) this.full--;
    if (flag === 3) {
      if (to === 6) this.put(7, this.take(5));
      else if (to === 2) this.put(0, this.take(3));
      else if (to === 118) this.put(119, this.take(117));
      else this.put(112, this.take(115));
    }
    var p = this.take(to);
    this.put(from, promo ? PAWN * s : p);
    if (cap) this.put(to, cap);
    if (flag === 2) this.put(to - 16 * s, -PAWN * s);
    if (p === KING) this.kings[0] = from; else if (p === -KING) this.kings[1] = from;
    this.castle = castle; this.ep = ep; this.half = half; this.lo = lo; this.hi = hi;
  };
  Position.prototype.makeNull = function () {
    this.undo.push(this.ep, this.lo, this.hi);
    if (this.ep >= 0) { this.lo ^= ZLO[6][this.ep]; this.hi ^= ZHI[6][this.ep]; }
    this.ep = -1;
    this.side = -this.side;
    this.lo ^= ZSIDE_LO; this.hi ^= ZSIDE_HI;
    this.hist.push(this.lo);
  };
  Position.prototype.unmakeNull = function () {
    var u = this.undo;
    this.hi = u.pop(); this.lo = u.pop(); this.ep = u.pop();
    this.side = -this.side;
    this.hist.pop();
  };
  Position.prototype.legal = function () {
    var buf = [], n = this.gen(buf, false), out = [];
    for (var i = 0; i < n; i++) if (this.make(buf[i])) { this.unmake(); out.push(buf[i]); }
    return out;
  };
  Position.prototype.repeats = function () {
    // how many earlier times this position (same side to move) has occurred
    var h = this.hist, n = h.length - 1, c = 0;
    for (var i = n - 2; i >= 0 && i >= n - this.half; i -= 2) if (h[i] === this.lo) c++;
    return c;
  };
  Position.prototype.insufficient = function () {
    var minors = [0, 0], bishopsOn = [], b = this.b;
    for (var sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      var p = b[sq], t = p > 0 ? p : -p;
      if (!p || t === KING) continue;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      minors[p > 0 ? 0 : 1]++;
      if (t === BISHOP) bishopsOn.push(((sq >> 4) + (sq & 7)) & 1);
    }
    var total = minors[0] + minors[1];
    if (total <= 1) return true;
    // only bishops, all on one colour of square
    if (bishopsOn.length === total && bishopsOn.every(function (c) { return c === bishopsOn[0]; })) return true;
    return false;
  };
  // "playing", "checkmate", "stalemate", "fifty", "repetition", "material"
  Position.prototype.state = function () {
    if (!this.legal().length) return this.inCheck() ? "checkmate" : "stalemate";
    if (this.insufficient()) return "material";
    if (this.half >= 100) return "fifty";
    if (this.repeats() >= 2) return "repetition";
    return "playing";
  };
  function uci(m) {
    var s = sqName(m & 127) + sqName((m >> 7) & 127), pr = (m >> 14) & 7;
    return pr ? s + " pnbrqk"[pr] : s;
  }
  Position.prototype.find = function (text) {
    var l = this.legal();
    for (var i = 0; i < l.length; i++) if (uci(l[i]) === text) return l[i];
    return 0;
  };
  Position.prototype.perft = function (d) {
    if (!d) return 1;
    var buf = [], n = this.gen(buf, false), c = 0;
    for (var i = 0; i < n; i++) if (this.make(buf[i])) { c += this.perft(d - 1); this.unmake(); }
    return c;
  };

  // ------------------------------------------------------------ search
  function Search(pos, opt) {
    this.pos = pos;
    this.opt = opt || {};
    this.noise = this.opt.noise || 0;
    this.noiseSeed = this.opt.seed | 0;
    this.queenStyle = this.opt.queenStyle ? this.opt.me : 0;
    this.nodes = 0;
    this.stop = false;
    this.deadline = Infinity;
    var size = 1 << 19;
    this.mask = size - 1;
    this.ttLo = new Int32Array(size); this.ttHi = new Int32Array(size);
    this.ttMove = new Int32Array(size); this.ttScore = new Int16Array(size);
    this.ttDepth = new Int8Array(size); this.ttFlag = new Int8Array(size);
    this.killers = new Int32Array(128);
    this.history = new Int32Array(13 * 128);
    this.bufs = [];
    for (var i = 0; i < 128; i++) this.bufs.push(new Int32Array(256));
    this.scores = [];
    for (var j = 0; j < 128; j++) this.scores.push(new Int32Array(256));
  }
  // score for the side to move
  Search.prototype.evaluate = function () {
    var p = this.pos, ph = p.phase > 24 ? 24 : p.phase;
    var mg = p.mg[0] - p.mg[1], eg = p.eg[0] - p.eg[1];
    if (p.bishops[0] >= 2) { mg += 30; eg += 50; }
    if (p.bishops[1] >= 2) { mg -= 30; eg -= 50; }
    var s = ((mg * ph + eg * (24 - ph)) / 24) | 0;
    if (this.queenStyle) s += this.queenBonus() * this.queenStyle;
    if (this.noise) {
      // the same small error every time a position comes up, different each game
      var h = (p.lo ^ this.noiseSeed) * 2654435761 | 0;
      s += ((h >>> 16) % (2 * this.noise + 1)) - this.noise;
    }
    return p.side > 0 ? s : -s;
  };
  // the level-2 player: out with the queen early, and at the king
  Search.prototype.queenBonus = function () {
    var p = this.pos, me = this.queenStyle, b = p.b, q = -1;
    for (var sq = 0; sq < 120; sq++) { if (sq & 0x88) { sq += 7; continue; } if (b[sq] === QUEEN * me) { q = sq; break; } }
    if (q < 0) return 0;
    var home = me > 0 ? 3 : 115, k = p.kings[me > 0 ? 1 : 0];
    var dist = Math.max(Math.abs((q >> 4) - (k >> 4)), Math.abs((q & 7) - (k & 7)));
    return (q !== home ? 45 : 0) + (7 - dist) * 9;
  };
  var VICTIM = [0, 100, 320, 330, 500, 900, 2000];
  Search.prototype.order = function (moves, n, scores, ttMove, ply) {
    var b = this.pos.b, k = this.killers[ply];
    for (var i = 0; i < n; i++) {
      var m = moves[i], to = (m >> 7) & 127, from = m & 127, cap = b[to], s;
      if (m === ttMove) s = 10000000;
      else if (cap || (m >> 17) === 2) s = 1000000 + VICTIM[cap ? Math.abs(cap) : 1] * 10 - Math.abs(b[from]);
      else if ((m >> 14) & 7) s = 900000;
      else if (m === k) s = 800000;
      else s = this.history[(b[from] + 6) * 128 + to];
      scores[i] = s;
    }
  };
  function pick(moves, scores, n, i) {
    var best = i;
    for (var j = i + 1; j < n; j++) if (scores[j] > scores[best]) best = j;
    if (best !== i) {
      var t = moves[i]; moves[i] = moves[best]; moves[best] = t;
      var u = scores[i]; scores[i] = scores[best]; scores[best] = u;
    }
    return moves[i];
  }
  Search.prototype.check = function () {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
  };
  Search.prototype.quiesce = function (alpha, beta, ply) {
    this.check();
    if (this.stop) return 0;
    var stand = this.evaluate();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply >= 120) return stand;
    var pos = this.pos, moves = this.bufs[ply], scores = this.scores[ply];
    var n = pos.gen(moves, true);
    this.order(moves, n, scores, 0, ply);
    for (var i = 0; i < n; i++) {
      var m = pick(moves, scores, n, i);
      // hopeless captures aren't worth a look
      var cap = pos.b[(m >> 7) & 127];
      if (cap && stand + VICTIM[Math.abs(cap)] + 200 < alpha && !((m >> 14) & 7)) continue;
      if (!pos.make(m)) continue;
      var sc = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (sc > alpha) { alpha = sc; if (sc >= beta) return sc; }
    }
    return alpha;
  };
  Search.prototype.negamax = function (depth, alpha, beta, ply, allowNull) {
    var pos = this.pos;
    this.check();
    if (this.stop) return 0;
    if (ply > 0 && (pos.half >= 100 || pos.repeats() >= 1)) return 0;
    if (ply >= 120) return this.evaluate();
    var inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    // mate distance pruning
    var ma = -MATE + ply, mb = MATE - ply - 1;
    if (alpha < ma) alpha = ma;
    if (beta > mb) beta = mb;
    if (alpha >= beta) return alpha;

    var idx = pos.lo & this.mask, ttMove = 0, pv = beta - alpha > 1;
    if (this.ttLo[idx] === pos.lo && this.ttHi[idx] === pos.hi) {
      ttMove = this.ttMove[idx];
      if (ply > 0 && this.ttDepth[idx] >= depth && !pv) {
        var ts = this.ttScore[idx], tf = this.ttFlag[idx];
        if (ts > MATE - 200) ts -= ply; else if (ts < -MATE + 200) ts += ply;
        if (tf === 0 || (tf === 1 && ts >= beta) || (tf === 2 && ts <= alpha)) return ts;
      }
    }
    // null move: if passing still beats beta, this node won't matter
    if (allowNull && !inCheck && !pv && depth >= 3 && ply > 0) {
      var me = pos.side > 0 ? 0 : 1, big = pos.phase - (pos.bishops[me] ? 0 : 0);
      if (big >= 3 && this.evaluate() >= beta) {
        pos.makeNull();
        var ns = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (this.stop) return 0;
        if (ns >= beta && ns < MATE - 200) return beta;
      }
    }
    var moves = this.bufs[ply], scores = this.scores[ply];
    var n = pos.gen(moves, false);
    this.order(moves, n, scores, ttMove, ply);
    var legal = 0, best = -INF, bestMove = 0, startAlpha = alpha;
    for (var i = 0; i < n; i++) {
      var m = pick(moves, scores, n, i);
      var quiet = !pos.b[(m >> 7) & 127] && !((m >> 14) & 7) && (m >> 17) !== 2;
      if (!pos.make(m)) continue;
      legal++;
      var sc;
      if (legal === 1) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        var r = 0;
        if (depth >= 3 && legal > 3 && quiet && !inCheck && m !== this.killers[ply] && !pos.inCheck()) r = legal > 10 ? 2 : 1;
        sc = -this.negamax(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (sc > alpha && (r || sc < beta)) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (this.stop) return 0;
      if (sc > best) {
        best = sc; bestMove = m;
        if (sc > alpha) {
          alpha = sc;
          if (alpha >= beta) {
            if (quiet) {
              this.killers[ply] = m;
              this.history[(pos.b[m & 127] + 6) * 128 + ((m >> 7) & 127)] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    var store = best;
    if (store > MATE - 200) store += ply; else if (store < -MATE + 200) store -= ply;
    this.ttLo[idx] = pos.lo; this.ttHi[idx] = pos.hi; this.ttMove[idx] = bestMove;
    this.ttScore[idx] = store; this.ttDepth[idx] = depth;
    this.ttFlag[idx] = best >= beta ? 1 : best <= startAlpha ? 2 : 0;
    return best;
  };
  // iterative deepening: { move, score, depth }
  Search.prototype.think = function (maxDepth, ms) {
    var pos = this.pos, root = pos.legal(), best = root[0], bestScore = 0, done = 0;
    if (root.length <= 1) return { move: best || 0, score: 0, depth: 0 };
    this.deadline = Date.now() + (ms || 1e9);
    for (var d = 1; d <= maxDepth; d++) {
      var alpha = -INF, beta = INF, cur = 0, curScore = -INF;
      // the best move so far goes first
      root.sort(function (a, b) { return (b === best) - (a === best); });
      for (var i = 0; i < root.length; i++) {
        pos.make(root[i]);
        var sc = i === 0 ? -this.negamax(d - 1, -beta, -alpha, 1, true) : -this.negamax(d - 1, -alpha - 1, -alpha, 1, true);
        if (!this.stop && i > 0 && sc > alpha) sc = -this.negamax(d - 1, -beta, -alpha, 1, true);
        pos.unmake();
        if (this.stop) break;
        if (sc > curScore) { curScore = sc; cur = root[i]; }
        if (sc > alpha) alpha = sc;
      }
      if (this.stop) { if (cur && curScore > bestScore && done) { best = cur; bestScore = curScore; } break; }
      best = cur; bestScore = curScore; done = d;
      if (Math.abs(bestScore) > MATE - 200) break;
      // a new depth that can't finish in time isn't started
      if (ms && Date.now() > this.deadline - ms * 0.55) break;
    }
    return { move: best, score: bestScore, depth: done };
  };
  // a full-window score for every root move at a fixed depth (weaker levels)
  Search.prototype.rootScores = function (depth) {
    var pos = this.pos, root = pos.legal(), out = [];
    this.deadline = Infinity;
    for (var i = 0; i < root.length; i++) {
      pos.make(root[i]);
      var sc = depth > 1 ? -this.negamax(depth - 1, -INF, INF, 1, true) : -this.quiesce(-INF, INF, 1);
      pos.unmake();
      out.push({ move: root[i], score: sc });
    }
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  };

  // ------------------------------------------------------------ levels
  var LEVELS = [
    null,
    { rating: 500 },
    { rating: 1300, depth: 2, noise: 30, slip: 0.12, slipRange: 260, queenStyle: true },
    { rating: 1600, depth: 3, noise: 18, slip: 0.06, slipRange: 130 },
    { rating: 1900, depth: 64, ms: 700, noise: 8, slip: 0.025, slipRange: 60 },
    { rating: 2200, depth: 64, ms: 1500, noise: 0 },
  ];
  function rng(seed) {
    var s = (seed | 0) || 1;
    return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
  }
  // the computer's move (as "e2e4") after the moves so far
  function think(moves, level, seed) {
    var pos = new Position(), i;
    for (i = 0; i < moves.length; i++) { var m = pos.find(moves[i]); if (!m) break; pos.make(m); }
    var legal = pos.legal();
    if (!legal.length) return null;
    if (legal.length === 1) return uci(legal[0]);
    var L = LEVELS[level] || LEVELS[3], r = rng((seed | 0) ^ (moves.length * 7919 + 1));
    var me = pos.side, ply = moves.length;
    if (level === 1) {
      // sees only what each move does right away, with a lot of noise, and
      // sometimes just moves something
      if (r() < 0.3) return uci(legal[Math.floor(r() * legal.length)]);
      var s1 = new Search(pos, {}), bestM = legal[0], bestS = -INF;
      for (i = 0; i < legal.length; i++) {
        pos.make(legal[i]);
        var sc = -s1.evaluate() + (r() + r() + r() - 1.5) * 260;
        pos.unmake();
        if (sc > bestS) { bestS = sc; bestM = legal[i]; }
      }
      return uci(bestM);
    }
    var search = new Search(pos, { noise: L.noise + (ply < 12 ? 6 : 0), seed: seed, queenStyle: L.queenStyle && ply < 40, me: me });
    if (L.ms) {
      var res = search.think(L.depth, L.ms);
      if (L.slip && r() < L.slip) {
        var alt = search.rootScores(2).filter(function (x) { return x.move !== res.move && x.score >= res.score - L.slipRange && Math.abs(x.score) < MATE - 200; });
        if (alt.length) return uci(alt[Math.floor(r() * alt.length)].move);
      }
      return uci(res.move);
    }
    var list = search.rootScores(L.depth), top = list[0];
    // a mate it can see is always played
    if (top.score > MATE - 200) return uci(top.move);
    if (r() < L.slip) {
      var near = list.filter(function (x) { return x.score >= top.score - L.slipRange && x.score > -MATE + 200; });
      return uci(near[Math.floor(r() * near.length)].move);
    }
    // among moves within a few points of the best, any one
    var close = list.filter(function (x) { return x.score >= top.score - 6; });
    return uci(close[Math.floor(r() * close.length)].move);
  }

  return {
    Position: Position, Search: Search, think: think, uci: uci, sqName: sqName, sqOf: sqOf,
    START: START, LEVELS: LEVELS, MATE: MATE,
    PAWN: PAWN, KNIGHT: KNIGHT, BISHOP: BISHOP, ROOK: ROOK, QUEEN: QUEEN, KING: KING,
  };
}
(function (root) {
  var api = ChessCore();
  api.factory = ChessCore;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ChessCore = api;
})(typeof window !== "undefined" ? window : this);
