/*
 * Chess (Gameism.): play the computer (js/chess-core.js) at five strengths,
 * about 500, 1300, 1600, 1900 and 2200. Tap or drag a piece; every rule
 * counts (castling, en passant, promotion, and draws by stalemate,
 * repetition, fifty moves and too little material). The computer thinks in
 * a Web Worker when the page allows one, so the board never stalls.
 * Records: "best:chess" { level, rating, date } (the strongest level beaten
 * without Undo); the game in progress is kept in "chess:game".
 */
(function (root) {
  "use strict";
  var Core = root.ChessCore;
  var RATINGS = [0, 500, 1300, 1600, 1900, 2200];
  var NAMES = " pnbrqk";
  var MIN_THINK_MS = 380; // the computer never answers before your piece has landed

  // pieces drawn for Boredism: bold, plain shapes in a 45 by 45 box
  var SHAPES = {
    1: '<circle class="cp-body" cx="22.5" cy="12.5" r="5.6"/><path class="cp-body" d="M17 33C17 27 19.5 22.5 22.5 20C25.5 22.5 28 27 28 33Z"/><path class="cp-body" d="M12.5 39.5V36.5C12.5 34.5 14 33 16 33H29C31 33 32.5 34.5 32.5 36.5V39.5Z"/>',
    2: '<path class="cp-body" d="M14 39.5H34C34.5 30 33 22 29 16C26.5 12 23 10 20 10L19 6.5L16.5 10.5L14 8L13.5 12.5C10.5 15 8.5 19 8 23C7.8 25 9.5 26.5 11.5 25.8C13.5 25 16 23.8 18.5 23C17.5 28 14 31 14 39.5Z"/><circle class="cp-dot" cx="15.6" cy="15.2" r="1.4"/><path class="cp-line" d="M27.5 17C30 22 31 28 31 36.5"/>',
    3: '<circle class="cp-body" cx="22.5" cy="8.2" r="2.7"/><path class="cp-body" d="M22.5 11C17 16 15 21.5 15.5 26C16 29.5 18.5 31 22.5 31C26.5 31 29 29.5 29.5 26C30 21.5 28 16 22.5 11Z"/><path class="cp-body" d="M16.5 31H28.5L27.5 35H17.5Z"/><path class="cp-body" d="M12.5 39.5V37.5C12.5 36 13.5 35 15 35H30C31.5 35 32.5 36 32.5 37.5V39.5Z"/><path class="cp-line" d="M25.3 18.2L20.2 24.2"/>',
    4: '<path class="cp-body" d="M12 39.5H33V35.5H30L29 20H32V10.5H28V13.5H24.5V10.5H20.5V13.5H17V10.5H13V20H16L15 35.5H12Z"/><path class="cp-line" d="M16 20H29M15.4 31.5H29.6"/>',
    5: '<path class="cp-body" d="M11.5 35L9 15L15 25L16 11L20.5 24L22.5 9L24.5 24L29 11L30 25L36 15L33.5 35Z"/><circle class="cp-body" cx="9" cy="14" r="2.3"/><circle class="cp-body" cx="16" cy="10" r="2.3"/><circle class="cp-body" cx="22.5" cy="8" r="2.3"/><circle class="cp-body" cx="29" cy="10" r="2.3"/><circle class="cp-body" cx="36" cy="14" r="2.3"/><path class="cp-body" d="M11 39.5V36.5C11 35.5 11.5 35 12.5 35H32.5C33.5 35 34 35.5 34 36.5V39.5Z"/><path class="cp-line" d="M13.2 31.5H31.8"/>',
    6: '<path class="cp-body" d="M21 4H24V8H28V11H24V16H21V11H17V8H21Z"/><path class="cp-body" d="M12.5 35C10.5 30 9 25 11 21.5C13.5 17.5 19 18 22.5 23C26 18 31.5 17.5 34 21.5C36 25 34.5 30 32.5 35Z"/><path class="cp-body" d="M22.5 23C20.6 20.8 20.4 18.4 22.5 16.6C24.6 18.4 24.4 20.8 22.5 23Z"/><path class="cp-body" d="M11 39.5V36.5C11 35.5 11.5 35 12.5 35H32.5C33.5 35 34 35.5 34 36.5V39.5Z"/><path class="cp-line" d="M14 31.5H31"/>',
  };
  function pieceSvg(p) {
    return '<svg viewBox="0 0 45 45" aria-hidden="true" class="cp ' + (p > 0 ? "cp-w" : "cp-b") + '">' + SHAPES[Math.abs(p)] + "</svg>";
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // the computer: a worker built from ChessCore's own source, or the page
  function Thinker() {
    var worker = null, failed = false, waiting = {};
    function start() {
      if (worker || failed || typeof Worker === "undefined" || !Core.factory) return;
      try {
        var src = "var Core=(" + Core.factory.toString() + ")();" +
          "self.onmessage=function(e){var d=e.data;var m=null;try{m=Core.think(d.moves,d.level,d.seed);}catch(x){}self.postMessage({id:d.id,move:m});};";
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
        worker.onmessage = function (e) { var cb = waiting[e.data.id]; delete waiting[e.data.id]; if (cb) cb(e.data.move); };
        worker.onerror = function () {
          // no worker here: answer what was asked on the page instead
          failed = true;
          worker = null;
          var w = waiting;
          waiting = {};
          Object.keys(w).forEach(function (id) { w[id](null, true); });
        };
      } catch (e) { failed = true; worker = null; }
    }
    return {
      ask: function (req, cb) {
        start();
        function local() { setTimeout(function () { cb(Core.think(req.moves, req.level, req.seed)); }, 30); }
        if (!worker) return local();
        waiting[req.id] = function (m, broke) { if (broke) local(); else cb(m); };
        worker.postMessage(req);
      },
      get usingWorker() { return !!worker; },
    };
  }

  function mount(container, opts) {
    opts = opts || {};
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var prefs = load("chess:prefs", null) || { level: 2, color: "w" };
    var level = prefs.level >= 1 && prefs.level <= 5 ? prefs.level : 2, color = prefs.color === "b" ? "b" : "w";
    var me = color === "w" ? 1 : -1;
    var pos = null, moves = [], undone = false, status = "playing", seed = 1, reqId = 0, thinking = false;
    var sel = -1, targets = [], castles = {}, lastMove = 0, pendingPromo = null, active = false;
    var thinker = Thinker();

    var wrap = el("div", "chs");
    var K = root.ArcadeKit;
    wrap.classList.add("game");
    var bar = K.bar();
    var levels = bar.choices("Computer strength", "data-level", [1, 2, 3, 4, 5].map(function (lv) { return [lv, RATINGS[lv], "Computer rated about " + RATINGS[lv]]; }));
    levels.classList.add("chs-levels");
    var sides = bar.choices("Your pieces", "data-color", [["w", "White"], ["b", "Black"]]);
    sides.classList.add("chs-sides");
    var movesEl = bar.stat("Moves"), bestStat = bar.stat("Best");
    var bestLabel = bestStat.nextSibling;
    var newBtn = bar.button("New game"); // Play again once it's over
    wrap.appendChild(bar.el);
    var undoBtn = K.button("Undo");
    undoBtn.classList.add("chs-undo");

    var board = el("div", "chs-board board-edge");
    board.tabIndex = 0;
    board.setAttribute("data-keys", "");
    board.setAttribute("role", "grid");
    board.setAttribute("aria-label", "Chess board. Arrow keys move between squares, Enter picks up and sets down a piece.");
    var squares = {}; // 0x88 square -> element
    var layer = el("div", "chs-pieces");
    var pieceEls = {}; // 0x88 square -> piece element
    wrap.appendChild(board);
    var foot = el("div", "chs-foot");
    var msg = el("p", "gs-msg chs-msg");
    msg.setAttribute("aria-live", "polite");
    var promo = el("div", "chs-promo");
    promo.setAttribute("role", "group");
    promo.setAttribute("aria-label", "Promote to");
    promo.hidden = true;
    foot.appendChild(msg);
    foot.appendChild(promo);
    foot.appendChild(undoBtn);
    wrap.appendChild(foot);
    container.appendChild(wrap);

    // ---------------------------------------------------------- board
    function view(sq) {
      // where a square sits on screen: your pieces at the bottom
      var f = sq & 7, r = sq >> 4;
      return me > 0 ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
    }
    function buildSquares() {
      board.textContent = "";
      squares = {};
      for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
        var f = me > 0 ? x : 7 - x, r = me > 0 ? 7 - y : y, sq = r * 16 + f;
        var d = el("div", "chs-sq " + ((r + f) % 2 ? "chs-light" : "chs-dark"));
        d.setAttribute("data-sq", sq);
        d.setAttribute("role", "gridcell");
        if (y === 7) d.appendChild(el("span", "chs-file", "abcdefgh"[f]));
        if (x === 0) d.appendChild(el("span", "chs-rank", String(r + 1)));
        board.appendChild(d);
        squares[sq] = d;
      }
      board.appendChild(layer);
    }
    function place(elp, sq) {
      var v = view(sq);
      elp.style.transform = "translate(" + v.x * 100 + "%," + v.y * 100 + "%)";
      elp.setAttribute("data-sq", sq);
    }
    function pieceEl(p, sq) {
      var e = el("div", "chs-pc");
      e.innerHTML = pieceSvg(p);
      e.setAttribute("data-p", p);
      e.setAttribute("aria-label", (p > 0 ? "White " : "Black ") + ["", "pawn", "knight", "bishop", "rook", "queen", "king"][Math.abs(p)] + " on " + Core.sqName(sq));
      e.setAttribute("role", "img");
      place(e, sq);
      return e;
    }
    // draw every piece where the position has it, without animation
    function syncPieces() {
      layer.textContent = "";
      pieceEls = {};
      for (var sq = 0; sq < 120; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        var p = pos.b[sq];
        if (!p) continue;
        var e = pieceEl(p, sq);
        e.classList.add("still");
        layer.appendChild(e);
        pieceEls[sq] = e;
      }
      void layer.offsetWidth;
      Object.keys(pieceEls).forEach(function (k) { pieceEls[k].classList.remove("still"); });
    }
    // slide the pieces a move changes (call before pos.make)
    function animateMove(m, dropped) {
      var from = m & 127, to = (m >> 7) & 127, prm = (m >> 14) & 7, flag = m >> 17, s = pos.side;
      var mover = pieceEls[from];
      var gone = pieceEls[to] || (flag === 2 ? pieceEls[to - 16 * s] : null);
      if (gone) {
        gone.classList.add("gone");
        setTimeout(function () { if (gone.parentNode) gone.parentNode.removeChild(gone); }, 260);
        if (pieceEls[to] === gone) delete pieceEls[to]; else delete pieceEls[to - 16 * s];
      }
      if (mover) {
        if (dropped) mover.classList.add("still");
        place(mover, to);
        if (dropped) { void mover.offsetWidth; mover.classList.remove("still"); }
        delete pieceEls[from];
        pieceEls[to] = mover;
        if (prm) { mover.innerHTML = pieceSvg(prm * s); mover.setAttribute("data-p", prm * s); }
      }
      if (flag === 3) {
        var rk = to === 6 ? [7, 5] : to === 2 ? [0, 3] : to === 118 ? [119, 117] : [112, 115];
        var rook = pieceEls[rk[0]];
        if (rook) { place(rook, rk[1]); delete pieceEls[rk[0]]; pieceEls[rk[1]] = rook; }
      }
    }
    function marks() {
      Object.keys(squares).forEach(function (k) {
        var d = squares[k], sq = +k;
        d.classList.toggle("sel", sq === sel);
        var t = targets.indexOf(sq) >= 0;
        d.classList.toggle("can", t && !pos.b[sq] && !(sel >= 0 && Math.abs(pos.b[sel]) === 1 && (sq & 7) !== (sel & 7)));
        d.classList.toggle("can-take", t && !d.classList.contains("can"));
        d.classList.toggle("last", !!lastMove && (sq === (lastMove & 127) || sq === ((lastMove >> 7) & 127)));
        d.classList.toggle("check", status !== "stalemate" && pos.inCheck() && sq === pos.kings[pos.side > 0 ? 0 : 1]);
      });
    }

    // ---------------------------------------------------------- game
    function best() { return load("best:chess", null); }
    function showStats() {
      movesEl.textContent = Math.floor((moves.length + 1) / 2);
      var b = best();
      bestStat.textContent = b ? b.rating : "\u2013";
      [].forEach.call(levels.children, function (b2) { b2.setAttribute("aria-pressed", +b2.getAttribute("data-level") === level ? "true" : "false"); });
      [].forEach.call(sides.children, function (b2) { b2.setAttribute("aria-pressed", b2.getAttribute("data-color") === color ? "true" : "false"); });
      var mine = 0;
      for (var i = color === "w" ? 0 : 1; i < moves.length; i += 2) mine++;
      undoBtn.disabled = !mine;
      newBtn.textContent = status === "playing" ? "New game" : "Play again";
      newBtn.classList.toggle("is-again", status !== "playing");
    }
    // each level keeps its own game, so changing level never loses one
    function persist() { save("chess:game:" + level, { moves: moves, level: level, color: color, undone: undone, seed: seed }); }
    function rebuild(list) {
      pos = new Core.Position();
      moves = [];
      lastMove = 0;
      for (var i = 0; i < list.length; i++) {
        var m = pos.find(list[i]);
        if (!m) break;
        pos.make(m);
        moves.push(list[i]);
        lastMove = m;
      }
    }
    function begin(saved) {
      reqId++;
      thinking = false;
      if (saved) { level = saved.level; color = saved.color; undone = !!saved.undone; seed = saved.seed || 1; }
      else { undone = false; seed = (Math.random() * 2147483647) | 0; }
      me = color === "w" ? 1 : -1;
      save("chess:prefs", { level: level, color: color });
      rebuild(saved ? saved.moves || [] : []);
      sel = -1; targets = []; pendingPromo = null; promo.hidden = true;
      bestLabel.textContent = "Best";
      buildSquares();
      syncPieces();
      status = "playing";
      settle(false);
      persist();
    }
    var ENDS = {
      stalemate: "Stalemate. A draw.",
      repetition: "Draw by repetition.",
      fifty: "Draw: fifty moves without a capture or a pawn move.",
      material: "Draw: neither side can mate.",
    };
    // after any move: game over? check? whose turn?
    function settle(record) {
      var st = pos.state();
      status = st === "playing" ? "playing" : st;
      var won = false;
      msg.textContent = "";
      if (st === "checkmate") {
        var youWon = pos.side !== me;
        msg.textContent = youWon ? "Checkmate. You win." : "Checkmate. " + RATINGS[level] + " wins.";
        status = youWon ? "won" : "lost";
        if (record && youWon) {
          var b = best();
          won = true;
          if (!undone && (!b || level > b.level)) {
            save("best:chess", { level: level, rating: RATINGS[level], date: Date.now() });
            bestLabel.textContent = "New best";
            if (opts.onRecord) opts.onRecord();
          }
        }
      } else if (st !== "playing") msg.textContent = ENDS[st];
      else if (pos.inCheck()) msg.textContent = "Check";
      if (record && status !== "playing") {
        if (status === "won" || status === "lost") K.finish(board, won, won ? "Checkmate. You win" : "Checkmate. You lose"); else K.sfx.undo();
      }
      marks();
      showStats();
      if (status === "playing" && pos.side !== me) computer();
    }
    function computer() {
      if (!active) return;
      var id = ++reqId, t0 = Date.now();
      thinking = true;
      board.classList.add("thinking");
      thinker.ask({ id: id, moves: moves.slice(), level: level, seed: seed }, function (mv) {
        setTimeout(function () {
          if (id !== reqId) return;
          thinking = false;
          board.classList.remove("thinking");
          var m = mv && pos.find(mv);
          if (!m) return;
          play(m, false);
        }, Math.max(0, MIN_THINK_MS - (Date.now() - t0)));
      });
    }
    var NAMES = ["", "Pawn", "Knight", "Bishop", "Rook", "Queen", "King"];
    function play(m, dropped) {
      var to = (m >> 7) & 127, taken = pos.b[to];
      K.sfx.place();
      if (taken) K.mallet(330, 0.1, 0.05, 0.1);
      if (pos.side !== me) K.say(NAMES[Math.abs(pos.b[m & 127])] + (taken ? " takes on " : " to ") + Core.sqName(to));
      animateMove(m, dropped);
      pos.make(m);
      moves.push(Core.uci(m));
      lastMove = m;
      sel = -1; targets = [];
      persist();
      settle(true);
    }
    function yourTurn() { return status === "playing" && !thinking && pos.side === me && !pendingPromo; }
    function select(sq) {
      sel = sq;
      targets = [];
      castles = {}; // the king or rook to set the picked piece on -> the castling move
      if (sq >= 0) pos.legal().forEach(function (m) {
        var from = m & 127, to = (m >> 7) & 127;
        if (from === sq) targets.push(to);
        if (m >> 17 !== 3) return;
        var rook = to > from ? from + 3 : from - 4;
        if (sq === from || sq === rook) {
          var other = sq === from ? rook : from;
          castles[other] = m;
          targets.push(other);
        }
      });
      marks();
    }
    function tryMove(from, to, dropped) {
      // both pieces glide to their squares, even one just dropped on the other
      if (castles[to]) { play(castles[to], false); return true; }
      var list = pos.legal().filter(function (m) { return (m & 127) === from && ((m >> 7) & 127) === to; });
      if (!list.length) return false;
      if (list.length > 1) {
        // a pawn reaching the last rank: pick what it becomes, under the board
        pendingPromo = { list: list, dropped: dropped };
        if (dropped) { var pe = pieceEls[from]; if (pe) { pe.classList.add("still"); place(pe, to); } }
        showPromo();
        return true;
      }
      play(list[0], dropped);
      return true;
    }
    function showPromo() {
      promo.textContent = "";
      msg.hidden = true;
      [5, 4, 3, 2].forEach(function (t) {
        var b = el("button", "chs-promo-btn");
        b.type = "button";
        b.setAttribute("data-t", t);
        b.setAttribute("aria-label", ["", "", "Knight", "Bishop", "Rook", "Queen"][t]);
        b.innerHTML = pieceSvg(t * me);
        promo.appendChild(b);
      });
      promo.hidden = false;
      promo.firstChild.focus({ preventScroll: true });
    }
    promo.addEventListener("click", function (e) {
      var b = e.target.closest(".chs-promo-btn");
      if (!b || !pendingPromo) return;
      var t = +b.getAttribute("data-t"), pp = pendingPromo;
      pendingPromo = null;
      promo.hidden = true;
      msg.hidden = false;
      var m = pp.list.filter(function (x) { return ((x >> 14) & 7) === t; })[0];
      play(m, pp.dropped);
    });

    // ---------------------------------------------------------- input
    function squareAt(x, y) {
      var r = board.getBoundingClientRect(), s = r.width / 8;
      var cx = Math.floor((x - r.left) / s), cy = Math.floor((y - r.top) / s);
      if (cx < 0 || cy < 0 || cx > 7 || cy > 7) return -1;
      var f = me > 0 ? cx : 7 - cx, rk = me > 0 ? 7 - cy : cy;
      return rk * 16 + f;
    }
    var drag = null;
    board.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      var sq = squareAt(e.clientX, e.clientY);
      if (sq < 0) return;
      if (pendingPromo) return;
      if (!yourTurn()) { return; }
      var p = pos.b[sq];
      // tapping the other piece castles, on release: it may be the start of a drag
      var castle = sel >= 0 && targets.indexOf(sq) >= 0 && !!castles[sq];
      if (sel >= 0 && targets.indexOf(sq) >= 0 && !castle) { e.preventDefault(); tryMove(sel, sq, false); return; }
      if (p && (p > 0) === (me > 0)) {
        e.preventDefault();
        var already = sel === sq;
        if (!castle) select(sq);
        var pe = pieceEls[sq];
        if (pe) {
          var r = board.getBoundingClientRect();
          drag = { sq: sq, el: pe, x: e.clientX, y: e.clientY, moved: false, size: r.width / 8, left: r.left, top: r.top, again: already, castle: castle };
          try { board.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
        }
        return;
      }
      select(-1);
    });
    board.addEventListener("pointermove", function (e) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      if (!drag.moved) { drag.moved = true; drag.el.classList.add("lift"); if (drag.castle) select(drag.sq); }
      var px = (e.clientX - drag.left) / drag.size - 0.5, py = (e.clientY - drag.top) / drag.size - 0.5;
      drag.el.style.transform = "translate(" + px * 100 + "%," + py * 100 + "%)";
    });
    function endDrag(e, cancel) {
      if (!drag) return;
      var d = drag;
      drag = null;
      d.el.classList.remove("lift");
      if (!d.moved) { if (d.castle && !cancel) tryMove(sel, d.sq, false); else if (d.again) select(-1); return; }
      var to = cancel ? -1 : squareAt(e.clientX, e.clientY);
      if (to >= 0 && targets.indexOf(to) >= 0 && tryMove(d.sq, to, true)) return;
      place(d.el, d.sq); // back where it was, gliding
    }
    board.addEventListener("pointerup", function (e) { endDrag(e, false); });
    board.addEventListener("pointercancel", function (e) { endDrag(e, true); });
    board.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    levels.addEventListener("click", function (e) {
      var b = e.target.closest(".link-size");
      if (!b || +b.getAttribute("data-level") === level) return;
      level = +b.getAttribute("data-level");
      resume();
    });
    function going() { return status === "playing" && moves.length > 1; }
    [].forEach.call(sides.children, function (b) {
      K.sure(b, function () { return going() && b.getAttribute("data-color") !== color; }, function () {
        if (b.getAttribute("data-color") === color) return;
        color = b.getAttribute("data-color");
        begin();
      });
    });
    K.sure(newBtn, going, function () { begin(); });
    function resume() {
      var g = load("chess:game:" + level, null);
      begin(g && g.moves && g.moves.length && g.level === level ? g : null);
    }
    // the keyboard: a ring moves over the squares; Enter picks up, sets down
    var at = -1;
    function ringAt(sq) {
      if (squares[at]) squares[at].classList.remove("at");
      at = sq;
      if (squares[at]) squares[at].classList.add("at");
      if (at >= 0) { var p = pos.b[at]; K.say(Core.sqName(at) + (p ? ", " + (p > 0 ? "white " : "black ") + NAMES[Math.abs(p)].toLowerCase() : "")); }
    }
    board.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (d) {
        var sq = at < 0 ? (me > 0 ? 4 : 116) : at, f = (sq & 7) + d[0] * me, r = (sq >> 4) + d[1] * me;
        if (at < 0) ringAt(sq); else if (f >= 0 && f < 8 && r >= 0 && r < 8) ringAt(r * 16 + f);
      } else if ((e.key === "Enter" || e.key === " ") && at >= 0) {
        if (yourTurn()) {
          var p = pos.b[at];
          if (sel >= 0 && targets.indexOf(at) >= 0) tryMove(sel, at, false);
          else if (p && (p > 0) === (me > 0)) select(sel === at ? -1 : at);
          else select(-1);
        }
      } else if (e.key === "Escape" && sel >= 0) select(-1);
      else return;
      e.preventDefault();
    });
    board.addEventListener("blur", function () { ringAt(-1); });
    board.addEventListener("pointerdown", function () { ringAt(-1); }, true);
    undoBtn.addEventListener("click", function () {
      // take back your last move (and the computer's answer)
      reqId++;
      thinking = false;
      board.classList.remove("thinking");
      pendingPromo = null;
      promo.hidden = true;
      msg.hidden = false;
      var list = moves.slice();
      do { list.pop(); } while (list.length && (list.length % 2 === 0 ? 1 : -1) !== me);
      undone = true;
      rebuild(list);
      sel = -1; targets = [];
      bestLabel.textContent = "Best";
      syncPieces();
      status = "playing";
      persist();
      settle(false);
    });

    function size() {
      var r = K.room(board), s = Math.floor(Math.max(240, Math.min(r.w, r.h, 640)) / 8) * 8;
      board.style.width = board.style.height = s + "px";
      wrap.style.setProperty("--board", s + "px");
    }
    root.addEventListener("resize", function () { if (active) size(); });

    return {
      show: function () {
        active = true;
        size();
        if (!pos) {
          var old = load("chess:game", null); // before each level kept its own
          if (old && old.level && old.moves) { save("chess:game:" + old.level, old); save("chess:game", null); }
          resume();
        } else if (status === "playing" && pos.side !== me && !thinking) computer();
      },
      hide: function () {
        active = false;
        if (thinking) { reqId++; thinking = false; board.classList.remove("thinking"); }
      },
      readColors: function () {},
      get frame() { return board; },
      begin: function (lv, c) { if (lv) level = lv; if (c) color = c; begin(); },
      load: function (list, lv, c) { begin({ moves: list, level: lv || level, color: c || color, seed: 7 }); },
      move: function (text) { var m = pos.find(text); if (!m || !yourTurn()) return false; play(m, false); return true; },
      tap: function (sqName) { var r = squares[Core.sqOf(sqName)].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
      get pos() { return pos; },
      get moves() { return moves.slice(); },
      get status() { return status; },
      get thinking() { return thinking; },
      get level() { return level; },
      get color() { return color; },
      get usingWorker() { return thinker.usingWorker; },
      best: best,
    };
  }

  var api = { mount: mount, RATINGS: RATINGS, pieceSvg: pieceSvg };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Chess = api;
})(typeof window !== "undefined" ? window : this);
