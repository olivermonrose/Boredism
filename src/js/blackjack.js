/* Blackjack, for Luckism.
 *
 * Common casino rules: six decks, reshuffled once three quarters are dealt;
 * the dealer stands on all 17s and checks for blackjack when showing an ace
 * or a ten; blackjack pays 3 to 2; double down on any first two cards (after
 * a split too); split any two cards of the same value, up to four hands;
 * split aces get one card each. Insurance (or even money on a blackjack)
 * is offered when the dealer shows an ace: half the bet, paid 2 to 1 if the
 * dealer has blackjack. No surrender (most tables don't offer it).
 *
 * Round is the rules alone (no DOM), for Node tests. Credits are handled by
 * the screen (js/credits.js): a bet is taken when you deal, double or split.
 */
(function (root) {
  "use strict";

  var DECKS = 6;
  var RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  var SUITS = ["spades", "hearts", "diamonds", "clubs"];

  function Shoe(random, decks) {
    this.random = random || Math.random;
    this.decks = decks || DECKS;
    this.shuffle();
  }
  Shoe.prototype.shuffle = function () {
    var c = [];
    for (var d = 0; d < this.decks; d++) for (var s = 0; s < 4; s++) for (var r = 1; r <= 13; r++) c.push({ r: r, s: s });
    for (var i = c.length - 1; i > 0; i--) { var j = Math.floor(this.random() * (i + 1)), t = c[i]; c[i] = c[j]; c[j] = t; }
    this.cards = c;
    this.size = c.length;
  };
  Shoe.prototype.draw = function () { if (!this.cards.length) this.shuffle(); return this.cards.pop(); };
  Shoe.prototype.low = function () { return this.cards.length < this.size / 4; };

  function cardValue(c) { return c.r === 1 ? 11 : Math.min(10, c.r); }
  // { total, soft } with aces counted 11 while that doesn't bust
  function score(cards) {
    var t = 0, aces = 0;
    cards.forEach(function (c) { t += cardValue(c); if (c.r === 1) aces++; });
    while (t > 21 && aces) { t -= 10; aces--; }
    return { total: t, soft: aces > 0 };
  }
  function isBlackjack(cards) { return cards.length === 2 && score(cards).total === 21; }

  // One round. bet: credits on the first hand. Results per hand once done:
  // "blackjack" (paid 3:2), "win", "push", "lose", "bust".
  function Round(shoe, bet) {
    this.shoe = shoe;
    var a = shoe.draw(), b = shoe.draw(), c = shoe.draw(), d = shoe.draw();
    this.hands = [{ cards: [a, c], bet: bet, done: false, doubled: false, split: false, result: null }];
    this.dealer = [b, d];
    this.active = 0;
    this.phase = "play"; // insurance | play | done
    this.holeShown = false;
    this.insurance = 0;
    if (this.dealer[0].r === 1) this.phase = "insurance"; // asked before the dealer checks
    else this.peek();
  }
  // the dealer checks for blackjack (under an ace or a ten); a blackjack either way ends the round
  Round.prototype.peek = function () {
    var up = this.dealer[0];
    var check = up.r === 1 || cardValue(up) === 10;
    if (isBlackjack(this.hands[0].cards) || (check && isBlackjack(this.dealer))) this.finish();
  };
  // take insurance (half the bet) or not, when the dealer shows an ace
  Round.prototype.insure = function (take) {
    if (this.phase !== "insurance") return false;
    this.insurance = take ? Math.floor(this.hands[0].bet / 2) : 0;
    this.phase = "play";
    this.peek();
    return true;
  };
  Round.prototype.hand = function () { return this.hands[this.active]; };
  Round.prototype.can = function (what) {
    if (this.phase !== "play") return false;
    var h = this.hand();
    if (what === "hit" || what === "stand") return true;
    if (what === "double") return h.cards.length === 2;
    if (what === "split") return h.cards.length === 2 && this.hands.length < 4 && cardValue(h.cards[0]) === cardValue(h.cards[1]);
    return false;
  };
  // the credits an action needs on top of what's bet already
  Round.prototype.cost = function (what) { return what === "double" || what === "split" ? this.hand().bet : what === "insure" ? Math.floor(this.hands[0].bet / 2) : 0; };
  Round.prototype.hit = function () {
    if (!this.can("hit")) return false;
    var h = this.hand();
    h.cards.push(this.shoe.draw());
    var t = score(h.cards).total;
    if (t >= 21) this.next(); // bust, or 21: nothing more to do
    return true;
  };
  Round.prototype.stand = function () { if (!this.can("stand")) return false; this.next(); return true; };
  Round.prototype.double = function () {
    if (!this.can("double")) return false;
    var h = this.hand();
    h.bet *= 2;
    h.doubled = true;
    h.cards.push(this.shoe.draw());
    this.next();
    return true;
  };
  Round.prototype.split = function () {
    if (!this.can("split")) return false;
    var h = this.hand();
    var aces = h.cards[0].r === 1;
    var other = { cards: [h.cards.pop()], bet: h.bet, done: false, doubled: false, split: true, result: null };
    h.split = true;
    h.cards.push(this.shoe.draw());
    other.cards.push(this.shoe.draw());
    this.hands.splice(this.active + 1, 0, other);
    if (aces) { h.done = true; other.done = true; this.next(); }
    else if (score(h.cards).total === 21) this.next();
    return true;
  };
  // on to the next hand that still needs playing, or the dealer
  Round.prototype.next = function () {
    this.hand().done = true;
    while (this.active < this.hands.length && this.hands[this.active].done) {
      this.active++;
      if (this.active < this.hands.length) {
        var h = this.hands[this.active];
        if (!h.done && score(h.cards).total === 21) h.done = true; // 21 straight after a split
      }
    }
    if (this.active >= this.hands.length) { this.active = this.hands.length - 1; this.finish(); }
  };
  // the dealer plays (if any hand is still alive) and every hand is settled
  Round.prototype.finish = function () {
    this.phase = "done";
    this.holeShown = true;
    var self = this;
    var dealerBJ = isBlackjack(this.dealer);
    var alive = this.hands.some(function (h) { return score(h.cards).total <= 21; });
    var natural = this.hands.length === 1 && !this.hands[0].split && isBlackjack(this.hands[0].cards);
    if (alive && !dealerBJ && !natural) {
      while (score(this.dealer).total < 17) this.dealer.push(this.shoe.draw());
    }
    var d = score(this.dealer).total;
    this.hands.forEach(function (h) {
      var p = score(h.cards).total, bj = !h.split && self.hands.length === 1 && isBlackjack(h.cards);
      if (p > 21) h.result = "bust";
      else if (bj && dealerBJ) h.result = "push";
      else if (bj) h.result = "blackjack";
      else if (dealerBJ) h.result = "lose";
      else if (d > 21 || p > d) h.result = "win";
      else if (p === d) h.result = "push";
      else h.result = "lose";
    });
  };
  // credits handed back for a hand (stake included)
  function payout(h) {
    return h.result === "blackjack" ? h.bet + Math.ceil(h.bet * 1.5) : h.result === "win" ? h.bet * 2 : h.result === "push" ? h.bet : 0;
  }
  Round.prototype.payout = function () {
    var ins = this.insurance && isBlackjack(this.dealer) ? this.insurance * 3 : 0;
    return this.hands.reduce(function (s, h) { return s + payout(h); }, 0) + ins;
  };
  Round.prototype.staked = function () { return this.hands.reduce(function (s, h) { return s + h.bet; }, 0) + this.insurance; };

  // ---------------------------------------------------------------- screen
  var SUIT_PATHS = [
    "M12 2C9.2 6 4 9.2 4 13.6 4 16.2 6 18 8.4 18c1.3 0 2.5-.5 3.1-1.4L10.2 22h3.6l-1.3-5.4c.6.9 1.8 1.4 3.1 1.4 2.4 0 4.4-1.8 4.4-4.4C20 9.2 14.8 6 12 2z",
    "M12 21.2C6.6 17 2 13.4 2 8.6 2 5.5 4.3 3 7.3 3c2 0 3.7 1.1 4.7 2.8C13 4.1 14.7 3 16.7 3 19.7 3 22 5.5 22 8.6c0 4.8-4.6 8.4-10 12.6z",
    "M12 1.8 20.2 12 12 22.2 3.8 12z",
    "M12 2a4.3 4.3 0 0 0-3.9 6.1A4.3 4.3 0 1 0 10.6 16L9.9 22h4.2l-.7-6a4.3 4.3 0 1 0 2.5-7.9A4.3 4.3 0 0 0 12 2z",
  ];
  function suitSvg(s, cls) { return '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + SUIT_PATHS[s] + '"/></svg>'; }
  function cardName(c) { return ["Ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Jack", "Queen", "King"][c.r - 1] + " of " + SUITS[c.s]; }

  function mount(container, opts) {
    opts = opts || {};
    var C = root.Credits, K = root.ArcadeKit, el = C.el;
    function load(k, f) { return opts.load ? opts.load(k, f) : f; }
    function save(k, v) { if (opts.save) opts.save(k, v); }
    var active = false, shoe = new Shoe(), round = null, bet = load("blackjack:bet", 25), busy = false, timers = [];

    var wrap = el("div", "lk bj");
    var bar = el("div", "mine-bar lk-bar");
    var creditsEl = C.stat(bar, "Credits"), betEl = C.stat(bar, "Bet");
    bar.appendChild(K.soundButton());
    wrap.appendChild(bar);

    var table = el("div", "bj-table");
    var dealerRow = el("div", "bj-side");
    var dealerLabel = el("div", "bj-label");
    var dealerCards = el("div", "bj-cards");
    dealerRow.appendChild(dealerLabel);
    dealerRow.appendChild(dealerCards);
    var handsRow = el("div", "bj-hands");
    var status = el("p", "bj-status");
    status.setAttribute("aria-live", "polite");
    table.appendChild(dealerRow);
    table.appendChild(status);
    table.appendChild(handsRow);
    wrap.appendChild(table);

    // betting: chips add to the bet; Deal plays it
    var betRow = el("div", "lk-controls");
    var chips = el("div", "lk-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Add to the bet");
    C.CHIPS.forEach(function (c) {
      var b = el("button", "lk-chip", String(c));
      b.type = "button";
      b.setAttribute("aria-label", "Add " + c + " to the bet");
      b.addEventListener("click", function () { addBet(c); });
      chips.appendChild(b);
    });
    var clearBtn = el("button", "ghost-btn", "Clear");
    clearBtn.type = "button";
    var dealBtn = el("button", "play-btn small", "Deal");
    dealBtn.type = "button";
    betRow.appendChild(chips);
    betRow.appendChild(clearBtn);
    betRow.appendChild(dealBtn);
    wrap.appendChild(betRow);

    var playRow = el("div", "lk-controls bj-actions");
    var actions = {};
    [["hit", "Hit", "H"], ["stand", "Stand", "S"], ["double", "Double", "D"], ["split", "Split", "P"]].forEach(function (a) {
      var b = el("button", a[0] === "hit" || a[0] === "stand" ? "play-btn small" : "ghost-btn", a[1]);
      b.type = "button";
      b.setAttribute("aria-keyshortcuts", a[2]);
      b.addEventListener("click", function () { act(a[0]); });
      playRow.appendChild(b);
      actions[a[0]] = b;
    });
    wrap.appendChild(playRow);
    var insRow = el("div", "lk-controls bj-actions");
    var insYes = el("button", "ghost-btn", "Insurance"), insNo = el("button", "play-btn small", "No insurance");
    insYes.type = insNo.type = "button";
    insYes.setAttribute("aria-keyshortcuts", "I");
    insNo.setAttribute("aria-keyshortcuts", "N");
    insYes.addEventListener("click", function () { insure(true); });
    insNo.addEventListener("click", function () { insure(false); });
    insRow.appendChild(insYes);
    insRow.appendChild(insNo);
    insRow.hidden = true;
    wrap.appendChild(insRow);
    wrap.appendChild(el("p", "mine-help", "Blackjack pays 3 to 2. The dealer stands on 17. Keys: H hit, S stand, D double, P split, Enter deals."));
    container.appendChild(wrap);

    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function cardEl(c, hidden, delay) {
      var d = el("div", "bj-card" + (hidden ? " back" : "") + (c.s === 1 || c.s === 2 ? " red" : ""));
      if (hidden) d.setAttribute("aria-label", "Face-down card");
      else {
        d.setAttribute("aria-label", cardName(c));
        var rank = RANKS[c.r - 1];
        d.innerHTML = '<span class="bj-rank">' + rank + suitSvg(c.s, "bj-pip") + '</span>' + suitSvg(c.s, "bj-suit") + '<span class="bj-rank bj-rank-b">' + rank + suitSvg(c.s, "bj-pip") + "</span>";
      }
      d.setAttribute("role", "img");
      if (delay !== undefined) d.style.animationDelay = delay + "ms";
      return d;
    }
    function totalText(cards) {
      var s = score(cards);
      if (isBlackjack(cards)) return "Blackjack";
      return (s.soft && s.total < 21 ? (s.total - 10) + " or " + s.total : String(s.total));
    }
    var RESULT = { blackjack: "Blackjack!", win: "Win", push: "Push", lose: "Lose", bust: "Bust" };

    // draw the table; fresh: cards dealt since the last draw step in one by one
    var shown = { dealer: 0, hands: [] };
    function draw(stagger) {
      var t = 0, step = stagger ? 230 : 0;
      dealerLabel.textContent = "Dealer" + (round ? "  " + (round.holeShown ? totalText(round.dealer) : totalText([round.dealer[0]])) : "");
      dealerCards.textContent = "";
      if (round) round.dealer.forEach(function (c, i) {
        var fresh = i >= shown.dealer || (i === 1 && round.holeShown && !shown.hole);
        dealerCards.appendChild(cardEl(c, i === 1 && !round.holeShown, fresh ? (t += step) - step : undefined));
        if (!fresh) dealerCards.lastChild.classList.add("still");
      });
      handsRow.textContent = "";
      if (round) round.hands.forEach(function (h, k) {
        var box = el("div", "bj-hand" + (round.phase === "play" && k === round.active && round.hands.length > 1 ? " active" : ""));
        var cards = el("div", "bj-cards");
        h.cards.forEach(function (c, i) {
          var fresh = i >= (shown.hands[k] || 0);
          cards.appendChild(cardEl(c, false, fresh ? (t += step) - step : undefined));
          if (!fresh) cards.lastChild.classList.add("still");
        });
        var info = el("div", "bj-label");
        // the total, then (with more than one hand) its bet, then how it ended
        info.textContent = totalText(h.cards) + (round.hands.length > 1 || h.doubled ? "  \u00b7  bet " + C.fmt(h.bet) : "") + (h.result ? "  \u00b7  " + RESULT[h.result] : "");
        if (h.result) box.classList.add("r-" + h.result);
        box.appendChild(cards);
        box.appendChild(info);
        handsRow.appendChild(box);
      });
      if (round) { shown.dealer = round.dealer.length; shown.hole = round.holeShown; shown.hands = round.hands.map(function (h) { return h.cards.length; }); }
      return t;
    }
    function refresh() {
      var asking = round && round.phase === "insurance";
      var playing = round && round.phase === "play";
      creditsEl.textContent = C.fmt(C.get());
      betEl.textContent = C.fmt(playing || asking ? round.staked() : bet);
      betRow.hidden = !!(playing || asking);
      playRow.hidden = !playing;
      insRow.hidden = !asking;
      insYes.disabled = busy || !asking || round.cost("insure") > C.get() || round.cost("insure") < 1;
      insNo.disabled = busy || !asking;
      dealBtn.disabled = busy || bet < C.MIN || bet > C.get();
      clearBtn.disabled = busy || bet === 0;
      Array.prototype.forEach.call(chips.children, function (b) { b.disabled = busy || bet + +b.textContent > C.get(); });
      if (playing) ["hit", "stand", "double", "split"].forEach(function (a) {
        actions[a].disabled = busy || !round.can(a) || round.cost(a) > C.get();
      });
    }
    function addBet(c) { if (busy || (round && round.phase === "play")) return; if (bet + c <= C.get()) { bet += c; K.tone(880, 0.04, "square", 0.06); } refresh(); }
    clearBtn.addEventListener("click", function () { bet = 0; refresh(); });

    function deal() {
      if (busy || (round && round.phase === "play")) return;
      if (bet < C.MIN) { status.textContent = "Add some chips to bet."; return; }
      if (!C.take(bet)) { status.textContent = "Not enough credits. Play a Gameism. or Wordism. game to earn more."; return; }
      save("blackjack:bet", bet);
      if (shoe.low()) { shoe.shuffle(); }
      shown = { dealer: 0, hands: [] };
      round = new Round(shoe, bet);
      status.textContent = "";
      busy = true;
      refresh();
      var t = draw(true);
      for (var i = 0; i < 4; i++) K.tone(1200, 0.03, "square", 0.04, i * 0.23);
      later(function () {
        busy = false;
        if (round.phase === "done") settle();
        else if (round.phase === "insurance") {
          status.textContent = (isBlackjack(round.hands[0].cards) ? "Even money? " : "Insurance? ") + "It costs " + C.fmt(round.cost("insure")) + " and pays 2 to 1 if the dealer has blackjack.";
          refresh();
        } else { status.textContent = "Hit or stand?"; refresh(); focusAction(); }
      }, t + 200);
    }
    function insure(take) {
      if (busy || !round || round.phase !== "insurance") return;
      if (take && !C.take(round.cost("insure"))) { status.textContent = "Not enough credits for insurance."; return; }
      round.insure(take);
      if (round.phase === "done") settle();
      else { status.textContent = take ? "The dealer doesn't have blackjack. Insurance lost." : "The dealer doesn't have blackjack. Hit or stand?"; refresh(); focusAction(); }
    }
    function act(a) {
      if (busy || !round || round.phase !== "play" || !round.can(a)) return;
      var cost = round.cost(a);
      if (cost && !C.take(cost)) { status.textContent = "Not enough credits to " + a + "."; return; }
      round[a]();
      K.tone(a === "stand" ? 500 : 1200, 0.04, "square", 0.05);
      busy = true;
      refresh();
      var t = draw(true);
      later(function () {
        busy = false;
        if (round.phase === "done") settle();
        else { status.textContent = round.hands.length > 1 ? "Hand " + (round.active + 1) + " of " + round.hands.length + "." : ""; refresh(); focusAction(); }
      }, t + 120);
    }
    // the dealer's cards turn up one by one, then the hands are paid
    function settle() {
      busy = true;
      refresh();
      var t = draw(true);
      later(function () {
        var pay = round.payout(), staked = round.staked();
        if (pay) C.add(pay);
        var net = pay - staked;
        var res = round.hands.map(function (h) { return h.result; });
        var insured = round.insurance && isBlackjack(round.dealer) ? "Insurance pays " + C.fmt(round.insurance * 2) + ". " : "";
        status.textContent = insured + (res.indexOf("blackjack") >= 0 ? "Blackjack! +" + C.fmt(net) + "." :
          net > 0 ? "You win " + C.fmt(net) + "." : net === 0 ? (res.every(function (r) { return r === "push"; }) ? "Push. Your bet comes back." : "Even.") : (res.every(function (r) { return r === "bust"; }) ? "Bust. " : "Dealer wins. ") + "\u2212" + C.fmt(-net) + ".");
        if (net > 0) { K.tone(660, 0.1, "triangle", 0.2); K.tone(880, 0.1, "triangle", 0.2, 0.1); K.tone(1320, 0.2, "triangle", 0.2, 0.2); }
        else if (net < 0) K.tone(150, 0.3, "triangle", 0.2);
        draw(false);
        if (bet > C.get()) bet = Math.max(0, Math.floor(C.get() / C.MIN) * C.MIN);
        busy = false;
        refresh();
        if (C.get() < C.MIN) status.textContent += " You're out of credits. Play a Gameism. or Wordism. game to earn more.";
        dealBtn.focus({ preventScroll: true });
      }, t + 350);
    }
    function focusAction() { if (document.activeElement && document.activeElement.closest && document.activeElement.closest(".bj")) { var b = actions.hit; if (!b.disabled) b.focus({ preventScroll: true }); } }
    dealBtn.addEventListener("click", deal);

    document.addEventListener("keydown", function (e) {
      if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var k = e.key.toLowerCase();
      var map = { h: "hit", s: "stand", d: "double", p: "split" };
      if (map[k] && round && round.phase === "play") { e.preventDefault(); act(map[k]); }
      else if ((k === "i" || k === "n") && round && round.phase === "insurance") { e.preventDefault(); insure(k === "i"); }
      else if (e.key === "Enter" && !(e.target && e.target.tagName === "BUTTON") && !(round && round.phase === "play")) { e.preventDefault(); deal(); }
    });
    C.on(function () { if (active) refresh(); });

    dealerLabel.textContent = "Dealer";
    status.textContent = "Pick your bet, then deal.";
    return {
      show: function () { active = true; if (bet > C.get()) bet = Math.max(0, Math.floor(C.get() / C.MIN) * C.MIN); refresh(); },
      hide: function () { active = false; },
      readColors: function () {},
      frame: table,
      get round() { return round; },
      deal: deal,
      act: act,
      insure: insure,
      get bet() { return bet; },
      set bet(v) { bet = v; refresh(); },
      get busy() { return busy; },
      shoe: shoe,
    };
  }

  var api = { Shoe: Shoe, Round: Round, score: score, isBlackjack: isBlackjack, payout: payout, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Blackjack = api;
})(typeof window !== "undefined" ? window : this);
