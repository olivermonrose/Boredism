/*
 * Boredism controller: the launcher (home and genre shelves), and the
 * quizzes (Globeism. and Americanism.): each one's menu, start screen,
 * timer, score, answer checking and the end screen for all three modes.
 * Also the transitions between screens.
 */
(function (root) {
  "use strict";

  var PREFIX_DELAY_MS = 600;
  var STORE = "boredism:";
  var MENU_SPIN = 7; // degrees per second for Globeism.'s globe beside the menu

  // ---------- the quizzes ----------
  // Each quiz is a set of places to name on the same globe, in the same three
  // modes. To add one, add it here and give it a row on a shelf (GAMES).
  //   items: the answers (src/data/*.js); meta: their label points, sizes
  //   and neighbours; one/many: what an answer is called; keys: what its
  //   records and timer settings are saved under; minutes: each mode's
  //   default time; groups: Blind Mode's review buttons (null: continents);
  //   home: where its game globe rests (null: the whole globe); menuHome:
  //   where the globe beside its menu faces; spin: that globe's turn.
  var QUIZZES = {
    globeism: {
      id: "globeism",
      name: "Globe",
      sub: "Name Every Country On Earth.",
      items: root.GEO_COUNTRIES,
      meta: root.GEO_GLOBE.meta,
      one: "country",
      many: "countries",
      keys: "", // "best:map": the keys from before there was a second quiz
      minutes: { map: 15, list: 15, click: 30, flag: 15, capital: 15, shape: 15 },
      flags: "countries", // Flagism.'s set in src/data/flags.js
      capitals: "countries", // src/data/capitals.js
      groups: null,
      groupsLabel: "Highlight a continent",
      columns: 6,
      home: null,
      menuHome: null,
      spin: MENU_SPIN,
      blackout: false,
    },
    // The 50 states, on the same globe with the rest of the world blacked
    // out (the "us-globe" class in the CSS).
    americanism: {
      id: "americanism",
      name: "America",
      sub: "Name All 50 States.",
      items: root.GEO_STATES,
      meta: root.GEO_US && root.GEO_US.meta,
      one: "state",
      many: "states",
      keys: "americanism:",
      minutes: { map: 10, list: 10, click: 12, flag: 8, capital: 8, shape: 8 },
      flags: "states",
      capitals: "states",
      groups: ["Northeast", "Midwest", "South", "West"],
      groupsLabel: "Highlight a region",
      columns: 5,
      // all 50 in view, Alaska and Hawaii included (span: how much of the
      // globe that takes, so the zoom fits the board)
      home: { lon: -120.9, lat: 50.8, k: 2.3, span: [1.2, 0.82], label: "Show all 50 states" },
      menuHome: { lon: -98, lat: 38, k: 1 },
      spin: 0,
      blackout: true,
      css: "us-globe",
    },
  };

  // {one} and {many} are filled in with the quiz's words (country, states...).
  var MODES = {
    map: {
      title: "Classic",
      desc: "Type the name of any {one}. Each one fills in on the globe.",
      board: "map",
      selectable: false,
    },
    list: {
      title: "Blind",
      desc: "Name every {one} from memory. Each one drops into its alphabetical slot.",
      board: "list",
      selectable: false,
    },
    click: {
      title: "Location",
      desc: "Type the name of the highlighted {one}. After each one, a new random {one} lights up. Click any {one} to pick it yourself.",
      board: "map",
      selectable: true,
      hideBorders: true, // outlines only for what's been found (Oliver)
    },
    // Flag Mode: every flag in a random order that stays put for the game.
    flag: {
      title: "Flags",
      desc: "Name each {one}'s flag. Skip any you don't know; every flag keeps its number, so you can go back to it.",
      board: "map",
      flags: true, // the deck panel beside the globe
      deck: "flag",
      selectable: false,
    },
    // Capitals and Shapes (Oliver): the same deck as Flags. Capitals shows a
    // name and lights it up on the globe; you type its capital. Shapes shows
    // only the outline; you type its name.
    capital: {
      title: "Capitals",
      desc: "Name the capital of each {one}.",
      board: "map",
      flags: true,
      deck: "capital",
      selectable: false,
    },
    shape: {
      title: "Shapes",
      desc: "Name each {one} from its outline.",
      board: "map",
      flags: true,
      deck: "shape",
      selectable: false,
    },
  };
  // what one card of each deck is called
  var DECK_WORD = { flag: ["Flag", "flags"], capital: ["Capital", "capitals"], shape: ["Shape", "shapes"] };
  function deck() { return game.mode && MODES[game.mode] ? MODES[game.mode].deck : null; }
  function capitalsOf(id) { return ((root.GEO_CAPITALS || {})[quiz.capitals] || {})[id] || []; }
  function matchesCapital(text, id) {
    var n = root.GeoAnswers.normalize(text);
    if (!n) return false;
    return capitalsOf(id).some(function (a) { return root.GeoAnswers.variants(a).indexOf(n) >= 0; });
  }
  function words(text) {
    return text.replace(/\{one\}/g, quiz.one).replace(/\{many\}/g, quiz.many);
  }

  var $ = function (id) { return document.getElementById(id); };
  var els = {};
  [
    "menu", "game", "brandHome", "backToMenu", "gameTitle", "gameDesc", "gameHelp", "gameRules",
    "startPanel", "playBtn", "limitMin", "limitSec", "limitFields", "startBest",
    "answerPanel", "answer", "hideKeys", "endPanel", "endPct", "endDetail",
    "endBest", "replayBtn", "endMenuBtn", "scoreToggle", "score", "pauseBtn",
    "timerLabel", "timer", "addMinute", "giveUp", "board", "mapBoard", "listBoard",
    "pauseOverlay", "resumeBtn", "mapToggles", "toggleLabels", "toggleLocations",
    "menuGlobe", "lookSwitch", "hub", "hubBack", "hubTitle", "hubList", "hubGlobe",
    "hubMark", "hubMap", "menuBack", "menuTitle", "menuSub", "morphLayer", "hubArt",
    "arcade", "arcadeBack", "arcadeTitle", "arcadeDesc", "arcadeHelp", "arcadeRules", "tetrismPanel", "mineismPanel", "linkismPanel", "blockismPanel", "sudokismPanel", "echoPanel", "bricksPanel", "pegsPanel", "guessismPanel", "huntismPanel", "ladderPanel", "hangmanPanel", "snakePanel", "chessPanel", "poolPanel", "presidentsPanel", "elementsPanel", "biblePanel", "fbsPanel", "mascotsPanel", "proPanel", "picturePanel", "flipPanel", "mergePanel", "hubPix", "hubPixGrid", "hubRecall", "rcLeft", "rcRight", "rcEquator", "hubWords", "hubWordGrid", "hubTri", "hubA", "screenGrow", "hubSquare", "hubScreen",
    "flagPanel", "deckText", "deckShape", "flagBox", "flagMask", "flagImg", "flagCount", "flagName", "flagPrev", "flagNext", "flagStrip",
  ].forEach(function (id) { els[id] = $(id); });

  // The quiz being played, and its answers, globes and list. Each quiz keeps
  // its own; these always point at the current quiz's (see useQuiz).
  var quiz = null;
  var ITEMS = null;
  var TOTAL = 0;
  var META = null;
  var matcher = null;
  var byId = null;
  var mapView = null; // the game's globe
  var listView = null; // Blind Mode's columns
  var menuGlobe = null; // the globe beside the menu
  var caret = null; // the blinking caret in the answer box

  function useQuiz(id) {
    if (quiz && quiz.id === id) return;
    if (quiz) {
      quiz.mapView = mapView;
      quiz.listView = listView;
      quiz.menuGlobe = menuGlobe;
      if (menuGlobe) menuGlobe.autoSpin = 0;
    }
    quiz = QUIZZES[id];
    ITEMS = quiz.items;
    TOTAL = ITEMS.length;
    META = quiz.meta;
    if (!quiz.matcher) {
      quiz.matcher = new root.GeoAnswers.Matcher(ITEMS);
      quiz.byId = {};
      ITEMS.forEach(function (c) { quiz.byId[c.id] = c; });
    }
    matcher = quiz.matcher;
    byId = quiz.byId;
    mapView = quiz.mapView || null;
    listView = quiz.listView || null;
    menuGlobe = quiz.menuGlobe || null;
    // each quiz draws into its own box inside the shared boards
    [els.menuGlobe, els.mapBoard, els.listBoard].forEach(function (board) {
      Array.prototype.forEach.call(board.children, function (box) {
        box.hidden = box.getAttribute("data-quiz") !== id;
      });
    });
  }

  // The current quiz's box inside a board (made the first time).
  function boxIn(board) {
    var box = board.querySelector('[data-quiz="' + quiz.id + '"]');
    if (!box) {
      box = document.createElement("div");
      box.setAttribute("data-quiz", quiz.id);
      box.className = (board === els.listBoard ? "list-box" : "globe-box") + (quiz.css ? " " + quiz.css : "");
      board.appendChild(box);
    }
    return box;
  }

  // What the current quiz's globe draws.
  function globeData(lite) {
    if (!quiz.blackout) return root.GEO_GLOBE;
    // Americanism.: the states, over the rest of the world as neutral land
    // (blacked out by the CSS), with the Great Lakes open as water.
    var G = root.GEO_GLOBE, US = root.GEO_US;
    function world(key) {
      return root.topojson.feature(G.topo, G.topo.objects[key]).features
        .filter(function (f) { return f.id !== "USA"; })
        .map(function (f) { return { type: "Feature", properties: {}, geometry: f.geometry }; });
    }
    function lakes(key) {
      return root.topojson.feature(US.topo, US.topo.objects[key]).features
        .map(function (f) { return { type: "Feature", properties: { water: true }, geometry: f.geometry }; });
    }
    function states(key) { return root.topojson.feature(US.topo, US.topo.objects[key]).features; }
    // the U.S.'s own outline: the state edges no other state shares
    function outline(key) { return root.topojson.mesh(US.topo, US.topo.objects[key], function (a, b) { return a === b; }); }
    return {
      meta: US.meta,
      edges: { lo: outline("lo"), hi: lite ? null : outline("hi") },
      features: {
        lo: world("lo").concat(lakes("lakesLo"), states("lo")),
        hi: lite ? null : world("hi").concat(lakes("lakesHi"), states("hi")),
      },
    };
  }
  function qkey(kind, mode) { return kind + ":" + quiz.keys + mode; }

  var game = {
    mode: null,
    status: "menu", // menu | ready | playing | paused | ended
    found: new Set(),
    timerType: "countdown",
    limitMs: 15 * 60 * 1000,
    addedMin: 0,
    elapsedMs: 0,
    lastTick: 0,
    interval: null,
    pending: null,
    showPct: false,
  };

  // ---------- storage ----------
  function load(key, fallback) {
    try {
      var v = localStorage.getItem(STORE + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(STORE + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }
  // The game used to be called Geographism: carry over bests and settings
  // saved under that name (the old copies are left as they were).
  (function carryOver(old) {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(function (k) {
        if (k && k.indexOf(old) === 0 && localStorage.getItem(STORE + k.slice(old.length)) === null) {
          localStorage.setItem(STORE + k.slice(old.length), localStorage.getItem(k));
        }
      });
    } catch (e) { /* storage unavailable */ }
  })("geographism:");
  // Luckism. and its credits were taken out (Oliver): drop the saved balance
  try { localStorage.removeItem(STORE + "credits"); localStorage.removeItem(STORE + "co" + "ins"); } catch (e) { /* storage unavailable */ }

  // ---------- formatting ----------
  function fmt(ms) {
    var total = Math.max(0, Math.round(ms / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    var ss = (s < 10 ? "0" : "") + s;
    if (h) return h + ":" + (m < 10 ? "0" : "") + m + ":" + ss;
    return m + ":" + ss;
  }
  function pct(n) { return Math.floor((n / TOTAL) * 100); }

  // The day a record was set, e.g. "Dec 17, 2026" (older records may have none).
  function fmtDate(when) {
    if (when === undefined || when === null) return "";
    var d = new Date(when);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
  function bestScore(b) { return b.found + "/" + TOTAL + " in " + fmt(b.timeMs); }
  function bestText(b) {
    if (!b) return "";
    var day = fmtDate(b.date);
    return "Personal best: " + bestScore(b) + (day ? ", set " + day : "");
  }
  // Menu rows read like a record board: the score, then when it was set.
  function renderRecord(el, b) {
    el.textContent = "";
    var top = document.createElement("span");
    var sub = document.createElement("span");
    top.className = "record-score";
    sub.className = "record-date";
    if (b) {
      top.textContent = bestScore(b);
      var day = fmtDate(b.date);
      sub.textContent = day ? "Personal best, " + day : "Personal best";
    } else {
      sub.textContent = ""; // blank until there's a best, like every list (Oliver)
    }
    if (b) el.appendChild(top);
    el.appendChild(sub);
  }

  // ---------- game status ----------
  // Every status change goes through here, so the answer box can't be left
  // locked: it is only ever disabled while the game is paused (a pause, then
  // a trip to the menu used to leave it disabled for every later game).
  function setStatus(status) {
    game.status = status;
    // phones: while a globe game is on, the screen becomes a compact bar
    // (score, timer, answer box) over a globe that fills the rest (css)
    if (els.game) els.game.toggleAttribute("data-ended", status === "ended");
    if (els.game) els.game.toggleAttribute("data-play", (status === "playing" || status === "paused") && (game.mode === "map" || game.mode === "click" || deck()));
    els.answer.disabled = status === "paused";
    els.answer.readOnly = false;
    if (caret) caret.update();
  }

  function clearAnswer() {
    els.answer.value = "";
    if (caret) caret.update();
  }

  // ---------- screens ----------
  // ---------- the launcher ----------
  // Boredism is a set of shelves. Home lists the genres, a genre's shelf
  // lists its games, and picking a game opens that game's own screen.
  // To add a genre or a game, add it here (and give a new game an opener).
  // art: what sits beside a shelf's list, the Boredism mark or the world map.
  var SHELVES = {
    home: { name: "Boredism", title: "Pick Something To Play.", items: ["geographism", "gameism", "wordism", "logicism", "recallism"], art: "mark" },
    geographism: { name: "Geographism.", title: "Geographism.", parent: "home", items: ["globeism", "americanism"], art: "map" },
    gameism: { name: "Gameism.", title: "Gameism.", parent: "home", items: ["tetrism", "mineism", "linkism", "blockism", "pegs", "echo", "bricks", "snake", "chess", "pool"], art: "cabinet" },
    wordism: { name: "Wordism.", title: "Wordism.", parent: "home", items: ["guessism", "huntism", "ladder", "hangman"], art: "words" },
    // Recallism.: name every one in a list from memory (js/recall.js)
    recallism: { name: "Recallism.", title: "Recallism.", parent: "home", items: ["presidents", "elements", "bible", "fbs", "mascots", "pro"], art: "list" },
    // Logicism.: puzzles worked out by logic (js/picture.js, js/flip.js, js/merge.js)
    logicism: { name: "Logicism.", title: "Logicism.", parent: "home", items: ["sudokism", "picture", "flip", "merge"], art: "pix" },
  };
  function recallMeta(id) { return function () { var b = load("best:recall:" + id, null); return b ? "Best " + b.n + "/" + root.RECALL_SETS[id].items.length : ""; }; }
  var GAMES = {
    picture: { name: "Picture", parent: "logicism", meta: function () { var n = load("picture:size", 10), b = load("best:picture:" + n, null); return b ? "Best " + n + "\u00d7" + n + " " + fmt(b.ms).replace(/^0(\d:)/, "$1") : ""; },
      open: function (from, kbd) { showArcade("picture", { from: from, kbd: kbd }); } },
    flip: { name: "Flip", parent: "logicism", meta: function () { var b = load("best:flip", null); return b ? "Best " + fmt(b.ms).replace(/^0(\d:)/, "$1") : ""; }, open: function (from, kbd) { showArcade("flip", { from: from, kbd: kbd }); } },
    merge: { name: "Merge", parent: "logicism", meta: function () { var b = load("best:merge", null); return b ? "Best " + b.score.toLocaleString("en-US") : ""; }, open: function (from, kbd) { showArcade("merge", { from: from, kbd: kbd }); } },
    presidents: { name: "Presidents", parent: "recallism", meta: recallMeta("presidents"), open: function (from, kbd) { showArcade("presidents", { from: from, kbd: kbd }); } },
    elements: { name: "Elements", parent: "recallism", meta: recallMeta("elements"), open: function (from, kbd) { showArcade("elements", { from: from, kbd: kbd }); } },
    bible: { name: "Bible Books", parent: "recallism", meta: recallMeta("bible"), open: function (from, kbd) { showArcade("bible", { from: from, kbd: kbd }); } },
    fbs: { name: "FBS Teams", parent: "recallism", meta: recallMeta("fbs"), open: function (from, kbd) { showArcade("fbs", { from: from, kbd: kbd }); } },
    mascots: { name: "FBS Mascots", parent: "recallism", meta: recallMeta("mascots"), open: function (from, kbd) { showArcade("mascots", { from: from, kbd: kbd }); } },
    pro: { name: "Pro Teams", parent: "recallism", meta: recallMeta("pro"), open: function (from, kbd) { showArcade("pro", { from: from, kbd: kbd }); } },
    globeism: { name: "Globe", parent: "geographism", meta: "", open: function (from, kbd) { showMenu({ quiz: "globeism", from: from, kbd: kbd }); } },
    americanism: { name: "America", parent: "geographism", meta: "", open: function (from, kbd) { showMenu({ quiz: "americanism", from: from, kbd: kbd }); } },
    tetrism: { name: "Stack", parent: "gameism", meta: function () { var b = load("best:tetrism", null); return b ? "Best " + b.score.toLocaleString("en-US") : ""; },
      open: function (from, kbd) { showArcade("tetrism", { from: from, kbd: kbd }); } },
    mineism: { name: "Mines", parent: "gameism", meta: function () { var b = load("best:mineism", null); return b ? "Best " + fmt(b.ms) : ""; },
      open: function (from, kbd) { showArcade("mineism", { from: from, kbd: kbd }); } },
    // random levels, so no timer or records (Oliver)
    linkism: { name: "Link", parent: "gameism", meta: "", open: function (from, kbd) { showArcade("linkism", { from: from, kbd: kbd }); } },
    blockism: { name: "Blocks", parent: "gameism", meta: function () { var b = load("best:blockism", null); return b ? "Best " + b.score.toLocaleString("en-US") : ""; },
      open: function (from, kbd) { showArcade("blockism", { from: from, kbd: kbd }); } },
    sudokism: { name: "Sudoku", parent: "logicism", meta: function () {
        var out = [];
        [["standard", "Standard"], ["hard", "Hard"]].forEach(function (m) { var b = load("best:sudokism:" + m[0], null); if (b) out.push(m[1] + " " + fmt(b.ms)); });
        return out.length ? "Best " + out.join(", ") : "";
      },
      open: function (from, kbd) { showArcade("sudokism", { from: from, kbd: kbd }); } },
    echo: { name: "Echo", parent: "gameism", meta: function () { var b = load("best:echo", null); return b ? "Best " + b.score : ""; },
      open: function (from, kbd) { showArcade("echo", { from: from, kbd: kbd }); } },
    bricks: { name: "Bricks", parent: "gameism", meta: function () { var b = load("best:bricks", null); return b ? "Best " + b.score.toLocaleString("en-US") : ""; },
      open: function (from, kbd) { showArcade("bricks", { from: from, kbd: kbd }); } },
    pegs: { name: "Pegs", parent: "gameism", meta: function () { var b = load("best:pegs", null); return b ? "Best " + b.score.toLocaleString("en-US") : ""; },
      open: function (from, kbd) { showArcade("pegs", { from: from, kbd: kbd }); } },
    guessism: { name: "Guess", parent: "wordism", meta: function () { var b = load("best:guessism", null); return b && b.streak ? "Best streak " + b.streak : ""; },
      open: function (from, kbd) { showArcade("guessism", { from: from, kbd: kbd }); } },
    huntism: { name: "Hunt", parent: "wordism", meta: function () { var b = load("best:huntism", null); return b ? "Best " + b.score : ""; },
      open: function (from, kbd) { showArcade("huntism", { from: from, kbd: kbd }); } },
    ladder: { name: "Ladder", parent: "wordism", meta: function () { var b = load("best:ladder", null); return b && b.streak ? "Best streak " + b.streak : ""; },
      open: function (from, kbd) { showArcade("ladder", { from: from, kbd: kbd }); } },
    hangman: { name: "Hangman", parent: "wordism", meta: function () { var b = load("best:hangman", null); return b && b.streak ? "Best streak " + b.streak : ""; },
      open: function (from, kbd) { showArcade("hangman", { from: from, kbd: kbd }); } },
    chess: { name: "Chess", parent: "gameism", meta: function () { var b = load("best:chess", null); return b ? "Beat " + b.rating : ""; },
      open: function (from, kbd) { showArcade("chess", { from: from, kbd: kbd }); } },
    pool: { name: "Pool", parent: "gameism", meta: function () { var b = load("best:pool", null); var n = b ? Math.max(b.normal || 0, b.hard || 0) : 0; return n ? "Best streak " + n : ""; },
      open: function (from, kbd) { showArcade("pool", { from: from, kbd: kbd }); } },
    snake: { name: "Snake", parent: "gameism", meta: function () { var b = load("best:snake", null); return b ? "Best " + b.score : ""; },
      open: function (from, kbd) { showArcade("snake", { from: from, kbd: kbd }); } },
  };
  var place = null; // where we are: a shelf id, a quiz's id (its menu) or "game"
  function atMenu() { return !!QUIZZES[place]; }

  function nameOf(id) { return (SHELVES[id] || GAMES[id]).name; }
  function parentOf(id) { return (SHELVES[id] || GAMES[id] || {}).parent; }
  function metaOf(id) {
    if (GAMES[id]) return typeof GAMES[id].meta === "function" ? GAMES[id].meta() : GAMES[id].meta;
    return ""; // rows stay blank unless there's a personal best (Oliver)
  }

  // Stop whatever game was going (a trip home from mid-game ends it).
  function leaveGame() {
    hideArcade();
    stopTimer();
    clearPending();
    setStatus("menu");
    game.mode = null;
  }

  function showScreen(id) {
    els.hub.hidden = id !== "hub";
    els.menu.hidden = id !== "menu";
    els.game.hidden = id !== "game";
    els.arcade.hidden = id !== "arcade";
    if (menuGlobe) menuGlobe.autoSpin = id === "menu" ? quiz.spin : 0;
    window.scrollTo(0, 0);
  }

  function showShelf(id, opts) {
    opts = opts || {};
    var shelf = SHELVES[id];
    var cameFrom = place;
    var from = snap(opts.from || currentHeading());
    var art0 = artView(); // the mark's circle, the map or the globe, as it is now
    var board0 = ARCADE[place] && !els.arcade.hidden ? arcadeBoard(place) : null; // leaving a game for its cabinet
    stopMorph();
    leaveGame();
    place = id;
    els.hubTitle.textContent = shelf.title;
    els.hubBack.hidden = !shelf.parent;
    if (shelf.parent) {
      els.hubBack.textContent = "\u2190 " + nameOf(shelf.parent);
      els.hubBack.setAttribute("data-to", shelf.parent);
    }
    els.hubList.textContent = "";
    shelf.items.forEach(function (item) {
      var b = document.createElement("button");
      b.className = "card";
      b.type = "button";
      b.setAttribute("data-to", item);
      var h = document.createElement("h2");
      h.textContent = nameOf(item);
      var m = document.createElement("span");
      m.className = "card-meta";
      m.textContent = metaOf(item);
      b.appendChild(h);
      b.appendChild(m);
      els.hubList.appendChild(b);
    });
    showScreen("hub");
    setArt(shelf.art);
    document.title = id === "home" ? "Boredism" : shelf.name + " | Boredism";
    // The name you picked becomes the heading; going back, the heading
    // settles into its row again.
    var target = null;
    if (opts.from) target = els.hubTitle;
    else if (cameFrom && parentOf(cameFrom) === id) target = rowFor(cameFrom);
    var art = cameFrom ? moveArt(art0, shelf.art) : false;
    if (board0 && shelf.art === "cabinet" && !reduceMotion) {
      // the game's board shrinks back into the cabinet's screen
      growBox(board0, els.hubSquare.getBoundingClientRect(), els.hubScreen);
      art = true;
    }
    if (board0 && shelf.art === "pix" && !reduceMotion) {
      // the puzzle shrinks back into the grid
      growBox(board0, els.hubPixGrid.getBoundingClientRect(), els.hubPix);
      art = true;
    }
    if (board0 && shelf.art === "list" && !reduceMotion) {
      // the list shrinks back into the page of names
      growBox(board0, els.hubSquare.getBoundingClientRect(), els.hubRecall);
      art = true;
    }
    if (board0 && shelf.art === "words" && !reduceMotion) {
      // the game's board shrinks back into the board of letter squares
      growBox(board0, els.hubWordGrid.getBoundingClientRect(), els.hubWords);
      art = true;
    }
    arrive(els.hub, target ? from : null, target, art ? els.hubArt : null);
    if (opts.kbd) focusFirst(els.hub);
  }

  // A quiz's menu (Globeism.'s, or another's: opts.quiz): the three modes
  // and the globe.
  function showMenu(opts) {
    opts = opts || {};
    var cameFrom = place;
    var lastMode = game.mode;
    var from = snap(opts.from || currentHeading());
    var art0 = artView();
    stopMorph();
    leaveGame();
    useQuiz(opts.quiz || quiz.id);
    place = quiz.id;
    els.menuTitle.textContent = quiz.name;
    els.menuSub.textContent = quiz.sub;
    els.menuBack.textContent = "\u2190 " + nameOf(GAMES[quiz.id].parent);
    els.backToMenu.textContent = "\u2190 " + quiz.name;
    renderRecords();
    ensureMenuGlobe();
    showScreen("menu");
    menuGlobe.resize();
    document.title = quiz.name + " | Boredism";
    var target = opts.from ? els.menuTitle : cameFrom === "game" && lastMode ? modeRow(lastMode) : null;
    // From Geographism.: the flat map curls up into the globe. Globeism.'s
    // spins up and settles into its slow turn; Americanism.'s turns to face
    // the U.S. as the rest of the world goes dark.
    var curl = art0 && art0.kind === "map" && !reduceMotion;
    if (curl) {
      var spins = quiz.spin > 0;
      if (spins) {
        menuGlobe.lon = root.GeoWorldMap.FLAT_LON;
        menuGlobe.lat = 20;
      } else if (quiz.menuHome) {
        menuGlobe.stopMotion();
        menuGlobe.flyTo(quiz.menuHome.lon, quiz.menuHome.lat, 1, 0);
      }
      els.menuGlobe.style.visibility = "hidden";
      if (spins) spinUp();
      runMorph(art0.view, globeDisc, CURL_MS, spins);
    }
    arrive(els.menu, target ? from : null, target, curl ? els.menuGlobe : null);
    if (opts.kbd) focusFirst(els.menu);
  }

  function renderRecords() {
    document.querySelectorAll("[data-best]").forEach(function (el) {
      renderRecord(el, load(qkey("best", el.getAttribute("data-best")), null));
    });
  }

  // The globe beside the menu: Globeism.'s turns slowly, Americanism.'s
  // faces the U.S. (either can be spun by hand).
  function ensureMenuGlobe() {
    if (menuGlobe) return;
    menuGlobe = new root.GeoGlobeView(boxIn(els.menuGlobe), globeData(true), ITEMS, { lite: true, home: quiz.menuHome });
    menuGlobe.setShowLabels(false);
    menuGlobe.setShowMarkers(false);
    menuGlobe.autoSpin = 0;
  }

  function go(id, from, kbd) {
    if (SHELVES[id]) showShelf(id, { from: from, kbd: kbd });
    else if (GAMES[id]) GAMES[id].open(from, kbd);
  }

  // ---------- Gameism. and Wordism.: each game's own screen ----------
  // Each game builds its own board (js/tetrism.js, js/mineism.js) the first
  // time it's opened, and keeps it, so a game left half-way is still there.
  var ARCADE = {
    tetrism: { module: "Tetrism", panel: "tetrismPanel", desc: "", ctl: null }, // Gameism. games: no line under the title (Oliver)
    mineism: { module: "Mineism", panel: "mineismPanel", desc: "", ctl: null },
    linkism: { module: "Linkism", panel: "linkismPanel", desc: "", ctl: null },
    blockism: { module: "Blockism", panel: "blockismPanel", desc: "", ctl: null },
    guessism: { module: "Guessism", panel: "guessismPanel", desc: "", ctl: null },
    huntism: { module: "Huntism", panel: "huntismPanel", desc: "", ctl: null },
    ladder: { module: "Ladder", panel: "ladderPanel", desc: "", ctl: null },
    hangman: { module: "Hangman", panel: "hangmanPanel", desc: "", ctl: null },
    snake: { module: "Snake", panel: "snakePanel", desc: "", ctl: null },
    chess: { module: "Chess", panel: "chessPanel", desc: "", ctl: null },
    pool: { module: "Pool", panel: "poolPanel", desc: "", ctl: null },
    sudokism: { module: "Sudokism", panel: "sudokismPanel", desc: "", ctl: null },
    echo: { module: "Echo", panel: "echoPanel", desc: "", ctl: null },
    bricks: { module: "Bricks", panel: "bricksPanel", desc: "", ctl: null },
    pegs: { module: "Pegs", panel: "pegsPanel", desc: "", ctl: null },
    presidents: { module: "Recall", set: "presidents", panel: "presidentsPanel", desc: "", ctl: null },
    elements: { module: "Recall", set: "elements", panel: "elementsPanel", desc: "", ctl: null },
    bible: { module: "Recall", set: "bible", panel: "biblePanel", desc: "", ctl: null },
    fbs: { module: "Recall", set: "fbs", panel: "fbsPanel", desc: "", ctl: null },
    mascots: { module: "Recall", set: "mascots", panel: "mascotsPanel", desc: "", ctl: null },
    pro: { module: "Recall", set: "pro", panel: "proPanel", desc: "", ctl: null },
    picture: { module: "Picture", panel: "picturePanel", desc: "", ctl: null },
    flip: { module: "Flip", panel: "flipPanel", desc: "", ctl: null },
    merge: { module: "Merge", panel: "mergePanel", desc: "", ctl: null },
  };
  // Each game's rules, shown only when "?" is tapped (Oliver: nothing on screen)
  var RULES = {
      "tetrism": [
          "Fill a row to clear it. Every 7 lines is a new level, and pieces fall faster.",
          "Left, right and down move the piece. Up turns it.",
          "Double-tap down, or press Space, to drop it.",
          "P or Esc pauses."
      ],
      "mineism": [
          "Dig every square that isn't a mine. The first square is always safe.",
          "A number says how many mines touch that square.",
          "Right-click, long-press, F, or switch on Flag to mark a mine.",
          "Click a number whose mines are all flagged to open the squares around it."
      ],
      "linkism": [
          "Join each pair of matching marks with a line.",
          "Lines can't cross, and every square has to be used.",
          "Drag back along a line to shorten it."
      ],
      "blockism": [
          "Drag a piece onto the board.",
          "Fill a row or a column to clear it. Clears close together build a streak.",
          "The game ends when none of your pieces fit."
      ],
      "sudokism": [
          "Fill every row, column and 3 by 3 box with 1 to 9, once each.",
          "Pick a square, then a number. Clashes are underlined.",
          "Notes (N) jot down possibilities. Backspace erases, Z undoes.",
          "Arrow keys move between squares."
      ],
      "echo": [
          "Watch the lights, then play them back in the same order.",
          "Each round adds one more light, and it gets faster.",
          "Tap the triangles or use the arrow keys. You have 3 seconds for each one."
      ],
      "bricks": [
          "Keep the ball in play with the paddle and break every brick.",
          "Solid bricks take two hits.",
          "Move with the mouse, a finger anywhere on the board, or the arrow keys.",
          "Tap, click or Space launches. P pauses."
      ],
      "pegs": [
          "Clear all the solid pegs with ten balls to finish the level.",
          "Aim with the mouse, a finger or the arrow keys (Shift for fine aim). The dotted line shows the path.",
          "Click, tap, Shoot or Space shoots.",
          "The peg with a dot is worth 500. Land in the moving bucket for a free ball.",
          "The last solid peg opens five bins worth 10K to 100K; every ball left adds 10,000."
      ],
      "guessism": [
          "Find the five-letter word in six tries.",
          "Solid: right letter, right square. Ring: in the word, wrong square. Faded: not in the word.",
          "Tap any square in your row to type there."
      ],
      "picture": [
          "The numbers by each row and above each column are the runs of filled squares in that line, in order, with at least one gap between runs.",
          "Fill squares to reveal the picture. Every puzzle can be solved by logic alone, no guessing.",
          "Tap to fill. Right-click, or switch on Mark, to mark a square you know is empty. Drag to do a whole stretch.",
          "A line whose numbers are done fades. Keys: arrows move, Space fills, X marks."
      ],
      "flip": [
          "Tapping a square flips it and the squares above, below and beside it.",
          "Clear every solid square. Par is the fewest taps that can do it.",
          "Tapping the same square twice undoes it, so the order never matters."
      ],
      "merge": [
          "Slide every tile one way with the arrow keys or a swipe.",
          "Two equal tiles that meet join into one worth both, and a new tile comes up.",
          "The game ends when nothing can move. Your game is kept if you leave."
      ],
      "presidents": [
          "Name all 47 presidents before the time runs out. No need to press Enter.",
          "Last names are enough. A name two presidents share (Adams, Harrison, Johnson, Roosevelt, Bush) fills in both.",
          "Grover Cleveland and Donald Trump each fill two spots."
      ],
      "elements": [
          "Name all 118 elements before the time runs out. No need to press Enter.",
          "Each one drops into its place on the periodic table.",
          "Aluminium, sulphur and caesium count too."
      ],
      "bible": [
          "Name all 66 books of the Bible before the time runs out. No need to press Enter.",
          "Write numbered books with a number or a word: 1 Samuel, First Samuel or I Samuel.",
          "Song of Songs and Revelations count too."
      ],
      "fbs": [
          "Name all 138 FBS college football teams of the 2026 season before the time runs out. No need to press Enter.",
          "Short names count: Ole Miss, UCF, LSU, BYU, Pitt, UConn. Miami is the one in Florida; type Miami Ohio for the other."
      ],
      "mascots": [
          "Each FBS school is listed. Name every team's nickname before the time runs out. No need to press Enter.",
          "A nickname fills in every school that has it, so Tigers fills five."
      ],
      "pro": [
          "Name all 124 NFL, NBA, NHL and MLB teams before the time runs out. No need to press Enter.",
          "The nickname is enough. A nickname two teams share (Giants, Cardinals, Panthers, Jets, Kings, Rangers) fills in both."
      ],
      "ladder": [
          "Turn the top word into the bottom word, one letter at a time. Every step has to be a real word.",
          "Type a word and press Enter. Letters already where the bottom word has them turn solid.",
          "Par is the fewest steps. Backspace on an empty row takes back your last step.",
          "Your streak counts ladders finished in par."
      ],
      "hangman": [
          "Guess the hidden word one letter at a time, with the keyboard or by tapping.",
          "Six wrong letters finish the drawing and end the round.",
          "Your streak counts words in a row."
      ],
      "chess": [
          "Play the computer at five strengths, rated about 500, 1300, 1600, 1900 and 2200. Picking a strength or a color starts a new game.",
          "Tap a piece and then a square, or drag it. Every rule counts: castling, en passant, promotion, and draws by stalemate, repetition, fifty moves and too little material.",
          "1300 likes to bring its queen out early and go after your king.",
          "Undo takes back your last move. Best is the strongest computer you've beaten without Undo."
      ],
      "pool": [
          "8-ball against the computer, Normal or Hard. Pot all of your group, solids (1 to 7) or stripes (9 to 15), then the 8.",
          "Aim by dragging on the table, or tap where to aim (arrow keys fine-tune). Pull the bar beside the table down and let go to shoot. Tap the small white ball to add spin: top follows through, bottom draws back, sides kick off the cushions.",
          "The table is open after the break; the first ball potted after it picks your group. The circles next to You and Computer show each group and how many are left.",
          "A foul (potting the cue ball, hitting nothing, or hitting another group's ball first) gives the other side the cue ball to place anywhere: drag it.",
          "On the 8, tap the pocket you're calling before you shoot (keys 1 to 6 on a computer). The 8 in that pocket wins; in any other pocket, too early, or with a foul, it loses. The computer calls its pocket too, marked with a ring.",
          "Your streak counts wins in a row on each level."
      ],
      "snake": [
          "Steer with the arrow keys, WASD, a swipe on the board or the arrows below it. The first turn starts the game.",
          "Eat the rings to grow one square each. Hitting a wall or yourself ends the game. The speed stays the same all game.",
          "Turns queue up, so two quick presses make a U-turn. Space or P pauses."
      ],
      "huntism": [
          "Find words of 3 letters or more in three minutes.",
          "Drag through letters that touch, sideways or corner to corner, or type a word and press Enter.",
          "Each square once per word. Longer words score more."
      ]
  };
  // The "?" and its rules: the same on every game and quiz screen.
  function rulesToggle(btn, panel) {
    function show(open) {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      btn.classList.toggle("on", open);
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = panel.hidden;
      show(open);
      // closed with a click: give Space and the arrows back to the game
      if (!open && e.detail) btn.blur();
    });
    panel.addEventListener("click", function () { show(false); });
    document.addEventListener("pointerdown", function (e) { if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) show(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { show(false); btn.focus({ preventScroll: true }); e.stopImmediatePropagation(); } }, true);
    return show;
  }
  var showRules = rulesToggle(els.arcadeHelp, els.arcadeRules);
  var showQuizRules = rulesToggle(els.gameHelp, els.gameRules);
  function arcadeCtl(id) {
    var a = ARCADE[id];
    if (!a.ctl && root[a.module]) {
      a.ctl = root[a.module].mount(els[a.panel], { load: load, save: save, fmtDate: fmtDate, words: root.BOREDISM_WORDS_READY, set: a.set && root.RECALL_SETS[a.set] });
    }
    return a.ctl;
  }
  function arcadeBoard(id) {
    var c = ARCADE[id].ctl;
    return c && c.frame ? c.frame.getBoundingClientRect() : null;
  }
  function hideArcade() {
    for (var id in ARCADE) if (ARCADE[id].ctl) ARCADE[id].ctl.hide();
  }
  function showArcade(id, opts) {
    opts = opts || {};
    var from = snap(opts.from || currentHeading());
    var art0 = artView();
    var screen0 = art0 && art0.kind === "cabinet" ? els.hubSquare.getBoundingClientRect() : art0 && art0.kind === "words" ? els.hubWordGrid.getBoundingClientRect() : art0 && art0.kind === "list" ? els.hubSquare.getBoundingClientRect() : art0 && art0.kind === "pix" ? els.hubPixGrid.getBoundingClientRect() : null;
    stopMorph();
    leaveGame();
    place = id;
    els.arcadeTitle.textContent = GAMES[id].name;
    els.arcadeDesc.textContent = ARCADE[id].desc;
    els.arcadeRules.textContent = "";
    (RULES[id] || []).forEach(function (line) { var p = document.createElement("p"); p.textContent = line; els.arcadeRules.appendChild(p); });
    els.arcadeHelp.hidden = !RULES[id];
    showRules(false);
    els.arcadeBack.textContent = "\u2190 " + nameOf(GAMES[id].parent);
    for (var k in ARCADE) els[ARCADE[k].panel].hidden = k !== id;
    showScreen("arcade");
    var ctl = arcadeCtl(id);
    if (ctl) ctl.show();
    document.title = GAMES[id].name + " | Boredism";
    arrive(els.arcade, opts.from ? from : null, opts.from ? els.arcadeTitle : null, null);
    // the cabinet's screen grows into the board
    if (screen0 && ctl && ctl.frame && !reduceMotion) growBox(screen0, ctl.frame.getBoundingClientRect());
    if (opts.kbd) {
      var first = els[ARCADE[id].panel].querySelector(".play-btn:not([hidden]), canvas");
      if (first) first.focus({ preventScroll: true });
    }
  }

  // A box that grows from one rectangle to another (the cabinet's screen and
  // a game's board), then steps away like the rest of the e-paper.
  var growAnim = null;
  var SMOOTH = "cubic-bezier(.25,.1,.25,1)"; // fades ease in and out smoothly (Oliver: smooth, not stepped)
  function growBox(a, b, hideDuring) {
    if (!a || !b || !a.width || !b.width) return;
    var box = els.screenGrow;
    if (growAnim) growAnim.cancel();
    box.hidden = false;
    if (hideDuring) hideDuring.style.visibility = "hidden";
    function frame(r) { return { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" }; }
    growAnim = box.animate([frame(a), frame(b)], { duration: GROW_MS, easing: "cubic-bezier(.3,.7,.2,1)", fill: "both" });
    var anim = growAnim;
    anim.onfinish = function () {
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DEVELOP_MS, easing: SMOOTH, fill: "both" }).onfinish = function () {
        if (growAnim !== anim) return;
        box.hidden = true;
        box.getAnimations().forEach(function (x) { x.cancel(); });
        growAnim = null;
      };
      if (hideDuring) hideDuring.style.visibility = "";
    };
    anim.oncancel = function () { if (hideDuring) hideDuring.style.visibility = ""; };
  }

  // The mark's square slides down into the cabinet's screen as the triangle
  // and globe step away; then the cabinet draws itself in around it, like a
  // pen plotter, and the screen lights up. Going back runs it the other way.
  var CAB_SQUARE = "translate(71.678px, 55.678px) scale(0.40268)";
  var CAB_STROKE = 3.973;
  var cabTimer = 0;
  function cabParts() {
    return {
      only: els.hubMark.querySelectorAll(".mk-only"),
      lines: els.hubMark.querySelectorAll("#hubCab .cab-line"),
      fills: els.hubMark.querySelectorAll("#hubCab .cab-fill, #hubScreen"),
    };
  }
  function drawLines(list, a, b, ms, delay) {
    Array.prototype.forEach.call(list, function (el, i) {
      el.animate([{ strokeDasharray: "1 1", strokeDashoffset: a }, { strokeDasharray: "1 1", strokeDashoffset: b }],
        { duration: ms, delay: delay + i * 22, easing: "cubic-bezier(.45,0,.25,1)", fill: "both" });
    });
  }
  function cabinetIn() {
    var p = cabParts();
    els.hubMark.classList.add("cab-in");
    fadeAll(p.only, 1, 0, DEVELOP_MS);
    els.hubSquare.animate([{ transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }, { transform: CAB_SQUARE, strokeWidth: CAB_STROKE }],
      { duration: CAB_MS, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    drawLines(p.lines, 1, 0, 520, CAB_MS * 0.45);
    fadeAll(p.fills, 0, 1, DEVELOP_MS, CAB_MS * 0.45 + 520);
    clearTimeout(cabTimer);
    cabTimer = setTimeout(settleArt, CAB_MS * 0.45 + 520 + DEVELOP_MS + 40);
  }
  function cabinetOut() {
    var p = cabParts();
    els.hubMark.classList.add("cab-out");
    fadeAll(p.fills, 1, 0, DEVELOP_MS);
    drawLines(p.lines, 0, 1, 420, 60);
    els.hubSquare.animate([{ transform: CAB_SQUARE, strokeWidth: CAB_STROKE }, { transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }],
      { duration: CAB_MS, delay: 300, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    fadeAll(p.only, 0, 1, DEVELOP_MS + 60, 300 + CAB_MS - DEVELOP_MS);
    clearTimeout(cabTimer);
    cabTimer = setTimeout(settleArt, 300 + CAB_MS + 120);
  }

  // The mark's triangle shrinks into the A of the first word (Oliver) as
  // the square and globe step away; then the letter squares draw in around
  // it and the guesses start filling in. Going back runs it the other way.
  var WD_TRI = "translate(111.96px, 48.1px) scale(0.06753)"; // over the A's own outline
  var WD_STROKE = 44;
  var wdTimer = 0;
  function wordParts() {
    return {
      away: els.hubMark.querySelectorAll(".mk-only:not(#hubTri), #hubSquare"),
      lines: els.hubMark.querySelectorAll("#hubWordGrid .wd-line"),
      rest: els.hubMark.querySelectorAll("#hubWords .wd-r"),
      letter: els.hubMark.querySelectorAll("#hubA"),
    };
  }
  function wordsIn() {
    var p = wordParts();
    els.hubMark.classList.add("wd-in");
    fadeAll(p.away, 1, 0, DEVELOP_MS);
    fadeAll(p.rest, 0, 0, CAB_MS * 0.45 + 520 + 20 * 22 + 40); // guesses wait until the board is drawn
    els.hubTri.animate([{ transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }, { transform: WD_TRI, strokeWidth: WD_STROKE }],
      { duration: CAB_MS, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    // once it's the A's size and place, the triangle steps over into the letter
    fadeAll([els.hubTri], 1, 0, DEVELOP_MS, CAB_MS);
    fadeAll(p.letter, 0, 1, DEVELOP_MS, CAB_MS);
    drawLines(p.lines, 1, 0, 520, CAB_MS * 0.45);
    clearTimeout(wdTimer);
    wdTimer = setTimeout(settleArt, CAB_MS * 0.45 + 520 + 20 * 22 + 40);
  }
  function wordsOut() {
    var p = wordParts();
    els.hubMark.classList.add("wd-out");
    fadeAll(p.rest, 1, 0, DEVELOP_MS);
    fadeAll(p.letter, 1, 0, DEVELOP_MS);
    fadeAll([els.hubTri], 0, 1, DEVELOP_MS);
    drawLines(p.lines, 0, 1, 420, 60);
    els.hubTri.animate([{ transform: WD_TRI, strokeWidth: WD_STROKE }, { transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }],
      { duration: CAB_MS, delay: 300, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    fadeAll(p.away, 0, 1, DEVELOP_MS + 60, 300 + CAB_MS - DEVELOP_MS);
    clearTimeout(wdTimer);
    wdTimer = setTimeout(settleArt, 300 + CAB_MS + 120);
  }

  // Recallism.: the globe's two curved lines and its equator straighten into
  // the rules of a numbered list as the circle and triangle step away; the
  // other rules and the numbers come up, then names fill it in. Going back
  // bends them into the globe again. (Cubic curves from the same points, so
  // every number can be eased from one shape to the other.)
  var RC_CURVE = {
    rcLeft: [120, 91.86, 90.16, 115.73, 90.16, 215.33, 120, 239.2],
    rcRight: [120, 91.86, 149.84, 115.73, 149.84, 215.33, 120, 239.2],
    rcEquator: [46.33, 165.53, 95.44, 165.53, 144.56, 165.53, 193.67, 165.53],
  };
  var RC_LIST = {
    rcLeft: [60, 24, 60, 93.33, 60, 162.67, 60, 232],
    rcRight: [24, 40, 88, 40, 152, 40, 216, 40],
    rcEquator: [24, 136, 88, 136, 152, 136, 216, 136],
  };
  var rcTimer = 0, rcFrame = 0;
  function rcPath(v) { return "M" + v[0] + " " + v[1] + "C" + v.slice(2).join(" "); }
  function bendLines(from, to, ms, delay) {
    cancelAnimationFrame(rcFrame);
    var t0 = performance.now() + (delay || 0);
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function step(now) {
      var t = Math.max(0, Math.min(1, (now - t0) / ms)), e = ease(t);
      Object.keys(from).forEach(function (id) {
        els[id].setAttribute("d", rcPath(from[id].map(function (a, i) { return +(a + (to[id][i] - a) * e).toFixed(2); })));
      });
      if (t < 1) rcFrame = requestAnimationFrame(step);
    }
    step(performance.now());
  }
  function recallParts() {
    return {
      away: els.hubMark.querySelectorAll(".mk-only:not(.hub-lines)"),
      rest: els.hubMark.querySelectorAll("#hubRecall .rc-rules, #hubRecall .rc-nums"),
      names: els.hubMark.querySelectorAll("#hubRecall .rc-names"),
    };
  }
  function recallIn() {
    var p = recallParts();
    els.hubMark.classList.add("rc-in");
    fadeAll(p.away, 1, 0, DEVELOP_MS);
    fadeAll(p.names, 0, 0, CAB_MS + 400);
    fadeAll(p.rest, 0, 0, CAB_MS);
    bendLines(RC_CURVE, RC_LIST, CAB_MS, 120);
    Array.prototype.forEach.call(p.rest, function (g, i) { fadeAll([g], 0, 1, DEVELOP_MS, CAB_MS + i * 120); });
    clearTimeout(rcTimer);
    rcTimer = setTimeout(settleArt, CAB_MS + 120 + DEVELOP_MS + 40);
  }
  function recallOut() {
    var p = recallParts();
    els.hubMark.classList.add("rc-out");
    els.hubMark.querySelectorAll("#hubRecall .rc-names text").forEach(function (t) { t.getAnimations().forEach(function (a) { a.pause(); }); });
    fadeAll(p.names, 1, 0, DEVELOP_MS);
    fadeAll(p.rest, 1, 0, DEVELOP_MS);
    fadeAll(p.away, 0, 0, 300);
    bendLines(RC_LIST, RC_CURVE, CAB_MS, 300);
    fadeAll(p.away, 0, 1, DEVELOP_MS + 60, 300 + CAB_MS - DEVELOP_MS);
    clearTimeout(rcTimer);
    rcTimer = setTimeout(settleArt, 300 + CAB_MS + 120);
  }

  // Logicism.: the mark's square shrinks into a picture-logic grid as the
  // triangle and circle step away; the grid lines and numbers come up, and
  // the triangle and circle come back filled in, square by square, row by row.
  var PX_SQUARE = "translate(77.4765px, 77.4765px) scale(0.65436)"; // over the 12 x 12 grid
  var PX_STROKE = 2.445;
  var pxTimer = 0;
  function pixParts() {
    return {
      away: els.hubMark.querySelectorAll(".mk-only"),
      grid: [els.hubPixGrid],
      clues: els.hubMark.querySelectorAll("#hubPix .px-clues"),
      rows: els.hubMark.querySelectorAll("#hubPix .px-rows"),
    };
  }
  function pixIn() {
    var p = pixParts();
    els.hubMark.classList.add("px-in");
    fadeAll(p.away, 1, 0, DEVELOP_MS);
    fadeAll(p.grid, 0, 0, CAB_MS);
    fadeAll(p.clues, 0, 0, CAB_MS);
    fadeAll(p.rows, 0, 0, CAB_MS + 300);
    els.hubSquare.animate([{ transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }, { transform: PX_SQUARE, strokeWidth: PX_STROKE }],
      { duration: CAB_MS, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    fadeAll(p.grid, 0, 1, DEVELOP_MS, CAB_MS);
    fadeAll(p.clues, 0, 1, DEVELOP_MS, CAB_MS + 140);
    clearTimeout(pxTimer);
    pxTimer = setTimeout(settleArt, CAB_MS + 140 + DEVELOP_MS + 40);
  }
  function pixOut() {
    var p = pixParts();
    els.hubMark.classList.add("px-out");
    fadeAll(p.rows, 1, 0, DEVELOP_MS);
    fadeAll(p.clues, 1, 0, DEVELOP_MS);
    fadeAll(p.grid, 1, 0, DEVELOP_MS, 120);
    fadeAll(p.away, 0, 0, 300);
    els.hubSquare.animate([{ transform: PX_SQUARE, strokeWidth: PX_STROKE }, { transform: "translate(0px, 0px) scale(1)", strokeWidth: 1.6 }],
      { duration: CAB_MS, delay: 300, easing: "cubic-bezier(.45,0,.2,1)", fill: "both" });
    fadeAll(p.away, 0, 1, DEVELOP_MS + 60, 300 + CAB_MS - DEVELOP_MS);
    clearTimeout(pxTimer);
    pxTimer = setTimeout(settleArt, 300 + CAB_MS + 120);
  }

  // ---------- the art beside the lists: the mark, the map, the globe ----------
  var worldMap = null;
  var mapCanvas = els.hubMap.querySelector("canvas");
  var MARK_PARTS = "#hubMark > rect, #hubMark > path";
  var MARK_CIRCLE = "#hubGlobe, #hubMark .hub-sea";
  var MARK_UNITS = 240; // the large mark's viewBox
  var MARK_STROKE = 1.6;
  var MAP_OUTLINE = 2;

  function ensureWorldMap() {
    if (!worldMap && root.GeoWorldMap) {
      worldMap = new root.GeoWorldMap(root.GEO_GLOBE, root.GEO_US);
      worldMap.readColors();
    }
    return worldMap;
  }

  function setArt(kind) {
    els.hubMark.toggleAttribute("hidden", kind !== "mark" && kind !== "cabinet" && kind !== "words" && kind !== "list" && kind !== "pix"); // an <svg>: no .hidden property
    if (kind === "cabinet" || kind === "words" || kind === "list" || kind === "pix") els.hubMark.setAttribute("data-art", kind);
    else els.hubMark.removeAttribute("data-art");
    els.hubMap.hidden = kind !== "map";
    if (kind === "map") drawHubMap();
  }

  function drawHubMap() {
    if (els.hubMap.hidden || !ensureWorldMap()) return;
    var f = root.GeoWorldMap.fit(mapCanvas);
    if (!f.w) return;
    worldMap.render(f.ctx, { cx: f.w / 2, cy: f.h / 2, r: f.w / 2 - MAP_OUTLINE / 2, t: 0, lon: root.GeoWorldMap.FLAT_LON, lat: 90, outline: MAP_OUTLINE }, f.dpr);
  }
  root.addEventListener("resize", drawHubMap);

  // The part of the page not under the on-screen keyboard, for the phone
  // layout above, so the answer box and the globe both stay in sight.
  (function trackViewport() {
    var vv = root.visualViewport;
    if (!vv) return;
    function set() {
      document.documentElement.style.setProperty("--vv-h", vv.height + "px");
      document.documentElement.style.setProperty("--vv-top", vv.offsetTop + "px");
    }
    vv.addEventListener("resize", set);
    vv.addEventListener("scroll", set);
    set();
  })();

  // Each piece of art as a disc on screen, so one can turn into another.
  function centreOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  }
  function markDisc() {
    var c = centreOf(els.hubGlobe);
    var scale = els.hubMark.getBoundingClientRect().width / MARK_UNITS;
    return { cx: c.x, cy: c.y, r: c.w / 2, t: 0, lon: root.GeoWorldMap.FLAT_LON, lat: 90, land: 0, grid: 0, us: 0, outline: MARK_STROKE * scale };
  }
  function mapDisc() {
    var c = centreOf(mapCanvas);
    return { cx: c.x, cy: c.y, r: c.w / 2 - MAP_OUTLINE / 2, t: 0, lon: root.GeoWorldMap.FLAT_LON, lat: 90, land: 1, grid: 1, us: 0, outline: MAP_OUTLINE };
  }
  function globeDisc() {
    var c = centreOf(els.menuGlobe);
    return { cx: c.x, cy: c.y, r: menuGlobe.R(), t: 1, lon: menuGlobe.lon, lat: menuGlobe.lat, land: 1, grid: 0, us: quiz.blackout ? 1 : 0, outline: 1 };
  }
  // The game's globe, which can be bigger than its board (Americanism.'s is
  // zoomed in on the U.S.), so it only shows inside the board.
  function gameDisc() {
    var c = centreOf(mapView.stage);
    var b = mapView.stage.getBoundingClientRect();
    return { cx: c.x, cy: c.y, r: mapView.R(), t: 1, lon: mapView.lon, lat: mapView.lat, land: 1, grid: 0, us: quiz.blackout ? 1 : 0, outline: 1,
      clip: { x: b.left, y: b.top, w: b.width, h: b.height } };
  }
  // What's showing now, measured before the screen changes.
  function artView() {
    if (!root.GeoWorldMap || reduceMotion) return null;
    if (atMenu() && menuGlobe && !els.menu.hidden) return { kind: "globe", view: globeDisc() };
    if (!els.hub.hidden && !els.hubMap.hidden) return { kind: "map", view: mapDisc() };
    if (!els.hub.hidden && els.hubMark.getAttribute("data-art") === "cabinet") return { kind: "cabinet" };
    if (!els.hub.hidden && els.hubMark.getAttribute("data-art") === "words") return { kind: "words" };
    if (!els.hub.hidden && els.hubMark.getAttribute("data-art") === "list") return { kind: "list" };
    if (!els.hub.hidden && els.hubMark.getAttribute("data-art") === "pix") return { kind: "pix" };
    if (!els.hub.hidden && !els.hubMark.hasAttribute("hidden")) return { kind: "mark", view: markDisc() };
    return null;
  }

  // Turn the art that was showing into the new shelf's art. Returns true if
  // it's animating (so the screen's own fade-in leaves it alone).
  function moveArt(art0, kind) {
    if (!art0 || !ensureWorldMap()) return false;
    var parts = document.querySelectorAll(MARK_PARTS);
    var circle = document.querySelectorAll(MARK_CIRCLE);
    if (art0.kind === "mark" && kind === "map") {
      // The circle in the mark grows into the map; the rest of the mark
      // steps away.
      els.hubMark.removeAttribute("hidden");
      els.hubMap.style.visibility = "hidden";
      fadeAll(circle, 0, 0, MARK_MS);
      fadeAll(parts, 1, 0, DEVELOP_MS + 60);
      runMorph(art0.view, mapDisc(), MARK_MS);
      return true;
    }
    if (art0.kind === "map" && kind === "mark") {
      // The map shrinks back into the circle as the mark steps back in.
      fadeAll(circle, 0, 0, MARK_MS);
      fadeAll(parts, 0, 1, DEVELOP_MS + 60, MARK_MS - DEVELOP_MS - 60);
      runMorph(art0.view, markDisc(), MARK_MS);
      return true;
    }
    if (art0.kind === "mark" && kind === "cabinet") { cabinetIn(); return true; }
    if (art0.kind === "cabinet" && kind === "mark") { cabinetOut(); return true; }
    if (art0.kind === "mark" && kind === "words") { wordsIn(); return true; }
    if (art0.kind === "words" && kind === "mark") { wordsOut(); return true; }
    if (art0.kind === "mark" && kind === "list") { recallIn(); return true; }
    if (art0.kind === "list" && kind === "mark") { recallOut(); return true; }
    if (art0.kind === "mark" && kind === "pix") { pixIn(); return true; }
    if (art0.kind === "pix" && kind === "mark") { pixOut(); return true; }
    if (art0.kind === "globe" && kind === "map") {
      // The globe flattens back out into the map.
      els.hubMap.style.visibility = "hidden";
      runMorph(art0.view, mapDisc(), CURL_MS);
      return true;
    }
    return false;
  }
  function fadeAll(list, a, b, ms, delay) {
    Array.prototype.forEach.call(list, function (el) {
      el.animate([{ opacity: a }, { opacity: b }], { duration: ms, delay: delay || 0, easing: SMOOTH, fill: "both" });
    });
  }

  // Put the art back to how it rests (after a morph, or when one is cut short).
  function settleArt() {
    var wordsArrived = els.hubMark.classList.contains("wd-in");
    els.hubMark.getAnimations({ subtree: true }).forEach(function (a) { if (!a.animationName) a.cancel(); }); // not the cabinet's own CSS loop
    els.hubMark.classList.remove("cab-in", "cab-out", "wd-in", "wd-out", "rc-in", "rc-out", "px-in", "px-out");
    clearTimeout(cabTimer);
    clearTimeout(wdTimer);
    clearTimeout(rcTimer);
    clearTimeout(pxTimer);
    cancelAnimationFrame(rcFrame);
    Object.keys(RC_LIST).forEach(function (id) { els[id].setAttribute("d", rcPath(RC_LIST[id])); });
    els.hubMap.style.visibility = "";
    els.menuGlobe.style.visibility = "";
    els.mapBoard.style.visibility = "";
    if (SHELVES[place]) setArt(SHELVES[place].art);
    // Wordism.: start the typing loop now, so the first word types around the A that just landed
    if (wordsArrived) els.hubWords.getAnimations({ subtree: true }).forEach(function (a) { a.currentTime = 0; });
    // Logicism.: the picture starts filling in from the top row
    if (SHELVES[place] && SHELVES[place].art === "pix") els.hubPix.querySelectorAll(".px-r").forEach(function (g) { g.getAnimations().forEach(function (a) { a.currentTime = 0; a.play(); }); });
    // Recallism.: the names start filling in from the top
    if (SHELVES[place] && SHELVES[place].art === "list") els.hubRecall.querySelectorAll(".rc-names text").forEach(function (t) { t.getAnimations().forEach(function (a) { a.currentTime = 0; a.play(); }); });
  }

  // ---------- transitions ----------
  // Screens change with a quick, smooth fade (Oliver asked for smooth over
  // e-paper steps). What you clicked carries over: a row's
  // name grows into the next screen's heading (and shrinks back going back),
  // the mark's circle grows into Geographism.'s map, and the map curls up
  // into Globeism.'s globe.
  var reduceMotion = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var DEVELOP_MS = 300;
  var MORPH_MS = 480;
  var MARK_MS = 760;
  var CURL_MS = 1250;
  var GLIDE_MS = 800;
  var CAB_MS = 760;
  var GROW_MS = 560;
  var SPIN_MS = 2200;
  var SPIN_RAMP_MS = 450;
  var SPIN_BOOST = 300; // extra degrees per second at the fastest

  function currentHeading() {
    if (place === "game") return els.gameTitle;
    if (ARCADE[place]) return els.arcadeTitle;
    if (atMenu()) return els.menuTitle;
    return place ? els.hubTitle : null;
  }
  function rowFor(id) { return els.hubList.querySelector('.card[data-to="' + id + '"] h2'); }
  function modeRow(mode) { return document.querySelector('.card[data-mode="' + mode + '"] h2'); }
  function focusFirst(screen) {
    var b = screen.querySelector(".card");
    if (b) b.focus({ preventScroll: true });
  }

  // Where an element is and how big its text is, before the screen changes.
  function snap(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { rect: r, size: parseFloat(root.getComputedStyle(el).fontSize) || 16 };
  }

  function arrive(screen, from, target, keep) {
    if (reduceMotion || !screen.animate) return;
    var lead = null;
    if (from && target) {
      var to = snap(target);
      if (to) {
        var s = from.size / to.size;
        var dx = from.rect.left - to.rect.left;
        var dy = (from.rect.top + from.rect.height / 2) - (to.rect.top + to.rect.height / 2);
        target.style.transformOrigin = "0 50%";
        target.animate([
          { transform: "translate(" + dx + "px," + dy + "px) scale(" + s + ")" },
          { transform: "none" },
        ], { duration: MORPH_MS, easing: "cubic-bezier(.2,.75,.25,1)" });
        lead = target;
      }
    }
    develop(screen, [lead, keep].filter(Boolean), lead ? 90 : 0);
  }

  // Step everything on the screen in, apart from the elements in skip.
  function develop(node, skip, delay) {
    Array.prototype.forEach.call(node.children, function (child) {
      if (child.hidden || skip.indexOf(child) >= 0) return;
      if (skip.some(function (x) { return child.contains(x); })) { develop(child, skip, delay); return; }
      child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DEVELOP_MS, delay: delay, easing: SMOOTH, fill: "backwards" });
    });
  }

  // Draw a disc on the morph layer going from one view to another: the
  // mark's circle, the flat map or the globe. `to` may be a function, for a
  // target that moves (the globe keeps turning underneath).
  var morphJob = null;
  function stopMorph() {
    if (morphJob) morphJob.finish();
  }
  // follow: turn with the target as it spins (the globe), rather than
  // easing towards where it is, so the map never swings back the other way.
  function runMorph(from, to, ms, follow, onDone) {
    stopMorph();
    var turned = null; // the target's longitude, unwrapped, while following
    var lastLon = null;
    var layer = els.morphLayer;
    var t0 = performance.now();
    var raf = 0;
    var job = morphJob = {
      finish: function () {
        if (morphJob !== job) return;
        morphJob = null;
        cancelAnimationFrame(raf);
        layer.hidden = true;
        settleArt();
        if (onDone) onDone();
      },
    };
    layer.hidden = false;
    function lerp(a, b, e) { return a + (b - a) * e; }
    function quarter(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); } // smooth (was e-paper quarter steps)
    function frame(now) {
      if (morphJob !== job) return;
      var p = Math.min(1, (now - t0) / ms);
      var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // ease in and out
      var b = typeof to === "function" ? to() : to;
      var lon;
      if (follow) {
        turned = lastLon === null ? from.lon + wrap180(b.lon - from.lon) : turned + wrap180(b.lon - lastLon);
        lastLon = b.lon;
        lon = turned;
      } else {
        lon = from.lon + wrap180(b.lon - from.lon) * e;
      }
      var f = root.GeoWorldMap.fit(layer);
      var clip = null;
      if (from.clip || b.clip) {
        // grow or shrink the visible box between the two (a disc with no box: its square)
        var c0 = from.clip || square(from), c1 = b.clip || square(b);
        clip = { x: lerp(c0.x, c1.x, e), y: lerp(c0.y, c1.y, e), w: lerp(c0.w, c1.w, e), h: lerp(c0.h, c1.h, e) };
      }
      worldMap.render(f.ctx, {
        cx: lerp(from.cx, b.cx, e), cy: lerp(from.cy, b.cy, e), r: lerp(from.r, b.r, e),
        t: lerp(from.t, b.t, e), lon: lon, lat: lerp(from.lat, b.lat, e),
        land: quarter(lerp(from.land, b.land, p)), grid: quarter(lerp(from.grid, b.grid, p)),
        us: smooth((p - 0.15) / 0.7, from.us || 0, b.us || 0), // eases in over the middle of the move, not in steps
        outline: lerp(from.outline, b.outline, e), clip: clip,
      }, f.dpr);
      if (p < 1) raf = requestAnimationFrame(frame);
      else job.finish();
    }
    frame(t0);
  }

  function smooth(x, a, b) { x = Math.max(0, Math.min(1, x)); return a + (b - a) * x * x * (3 - 2 * x); }
  function wrap180(d) { return ((d % 360) + 540) % 360 - 180; }
  function square(v) {
    var pad = (v.outline || 1) + 2;
    return { x: v.cx - v.r - pad, y: v.cy - v.r - pad, w: 2 * (v.r + pad), h: 2 * (v.r + pad) };
  }

  // The globe spins up as it comes up, then slows to its usual turn: a
  // smooth climb to full speed, then a long ease back down, never reversing.
  function spinUp() {
    var t0 = performance.now();
    (function spin(now) {
      if (place !== "globeism") return;
      var ms = now - t0;
      var g;
      if (ms < SPIN_RAMP_MS) {
        var u = ms / SPIN_RAMP_MS;
        g = u * u * (3 - 2 * u);
      } else {
        g = Math.pow(1 - Math.min(1, (ms - SPIN_RAMP_MS) / (SPIN_MS - SPIN_RAMP_MS)), 3);
      }
      menuGlobe.autoSpin = quiz.spin + SPIN_BOOST * g;
      if (ms < SPIN_MS) requestAnimationFrame(spin);
      else menuGlobe.autoSpin = quiz.spin;
    })(t0);
  }

  // ---------- look: e-paper light ("paper") or dark ("slate") ----------
  var LOOKS = ["paper", "slate"];
  var OLD_LOOKS = { ink: "paper", night: "slate" }; // names used by an earlier preview
  function defaultLook() {
    var dark = root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches;
    return dark ? "slate" : "paper";
  }
  // remember: only a pick from the toggle is saved, so until then the game
  // follows the system's light or dark setting.
  function setLook(look, remember) {
    look = OLD_LOOKS[look] || look;
    if (LOOKS.indexOf(look) < 0) look = defaultLook();
    document.documentElement.setAttribute("data-look", look);
    if (remember) save("look", look);
    els.lookSwitch.querySelectorAll("button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-look") === look));
    });
    var views = [mapView, menuGlobe];
    for (var id in QUIZZES) {
      if (QUIZZES[id] !== quiz) views.push(QUIZZES[id].mapView, QUIZZES[id].menuGlobe);
    }
    views.forEach(function (v) { if (v) v.readColors(); });
    for (var a in ARCADE) if (ARCADE[a].ctl) ARCADE[a].ctl.readColors();
    if (worldMap) {
      worldMap.readColors();
      drawHubMap();
    }
  }
  els.lookSwitch.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-look]");
    if (b) setLook(b.getAttribute("data-look"), true);
  });
  // the one sound switch, in the header beside Light/Dark (was a button in each game)
  (function () {
    var btn = document.getElementById("soundBtn"), K = root.ArcadeKit;
    if (!btn || !K) return;
    function show() { var on = K.soundOn; btn.setAttribute("aria-pressed", String(on)); btn.title = on ? "Sound on" : "Sound off"; btn.setAttribute("aria-label", on ? "Sound on" : "Sound off"); }
    show();
    btn.addEventListener("click", function () { K.setSound(!K.soundOn); show(); if (K.soundOn) K.tone(660, 0.08, "triangle", 0.15); });
  })();

  function openMode(mode) {
    var cfg = MODES[mode];
    var from = snap(modeRow(mode));
    stopMorph();
    // Default and Location Mode: the menu's globe glides down into the game's.
    var glide = cfg.board === "map" && atMenu() && menuGlobe && !reduceMotion && root.GeoWorldMap && ensureWorldMap()
      ? globeDisc() : null;
    game.mode = mode;
    place = "game";
    showScreen("game");
    els.game.setAttribute("data-mode", mode);
    els.game.setAttribute("data-quiz", quiz.id);
    els.gameTitle.textContent = cfg.title;
    els.gameDesc.textContent = "";
    // the mode's rules go behind "?", like every game's
    els.gameRules.textContent = "";
    [words(cfg.desc),
      "No need to press Enter: a right answer counts as soon as it's typed. Capitals, accents and punctuation don't matter.",
      cfg.board === "map" || cfg.flags ? "Drag to spin the globe. Scroll or pinch to zoom." : "",
      "+1:00 adds a minute (a run that uses it doesn't count as a best). Give up shows what you missed."].forEach(function (t) {
      if (!t) return;
      var p = document.createElement("p"); p.textContent = t; els.gameRules.appendChild(p);
    });
    showQuizRules(false);
    document.title = cfg.title + " | " + quiz.name + " | Boredism";

    var isMap = cfg.board === "map";
    els.mapBoard.hidden = !isMap;
    els.listBoard.hidden = isMap;
    els.mapToggles.hidden = !isMap;
    // Flag Mode: the flag beside the globe
    els.flagPanel.hidden = !cfg.flags;
    els.board.toggleAttribute("data-flags", !!cfg.flags);
    if (isMap) {
      if (!mapView) {
        mapView = new root.GeoGlobeView(boxIn(els.mapBoard), globeData(false), ITEMS, { home: quiz.home });
        mapView.onSelect = onMapSelect;
        mapView.onInteract = function () {
          focusAnswer();
        };
      }
      mapView.setSelectable(cfg.selectable);
      mapView.setHideBorders(!!cfg.hideBorders);
      mapView.setShowLabels(els.toggleLabels.checked);
      mapView.setShowMarkers(els.toggleLocations.checked);
      mapView.resize();
    } else if (!listView) {
      listView = new root.GeoListView(boxIn(els.listBoard), ITEMS, { groups: quiz.groups, columns: quiz.columns, groupsLabel: quiz.groupsLabel });
    }

    var settings = load(qkey("timer", mode), { type: "countdown", limitMs: quiz.minutes[mode] * 60 * 1000 });
    setTimerSettings(settings.type, settings.limitMs);
    resetGame();
    if (glide) {
      // pick up where the menu globe was facing (a quiz with a home view
      // starts there instead, and the glide zooms into it)
      if (!quiz.home) mapView.flyTo(glide.lon, glide.lat, 1, 0);
      els.mapBoard.style.visibility = "hidden";
      runMorph(glide, gameDisc, GLIDE_MS, false, function () {
        // then the dots, labels and zoom buttons step in on the real globe
        if (place !== "game") return;
        develop(boxIn(els.mapBoard), [mapView.stage.querySelector("canvas")], 0);
      });
    }
    arrive(els.game, from, els.gameTitle, glide ? els.mapBoard : null);
  }

  function view() {
    return MODES[game.mode].board === "map" ? mapView : listView;
  }

  // ---------- timer settings ----------
  function defaultLimitMs() {
    return (game.mode ? quiz.minutes[game.mode] : 15) * 60 * 1000;
  }

  function setTimerSettings(type, limitMs) {
    game.timerType = type === "stopwatch" ? "stopwatch" : "countdown";
    game.limitMs = limitMs > 0 ? limitMs : defaultLimitMs();
    document.querySelector('input[name="timerType"][value="' + game.timerType + '"]').checked = true;
    var total = Math.round(game.limitMs / 1000);
    els.limitMin.value = Math.floor(total / 60);
    var s = total % 60;
    els.limitSec.value = (s < 10 ? "0" : "") + s;
    syncTimerFields();
  }

  function readTimerSettings() {
    var type = document.querySelector('input[name="timerType"]:checked').value;
    var m = parseInt(els.limitMin.value, 10);
    var s = parseInt(els.limitSec.value, 10);
    if (!isFinite(m) || m < 0) m = 0;
    if (!isFinite(s) || s < 0) s = 0;
    if (s > 59) s = 59;
    if (m > 999) m = 999;
    var limitMs = (m * 60 + s) * 1000;
    if (limitMs <= 0) limitMs = defaultLimitMs();
    return { type: type, limitMs: limitMs };
  }

  function syncTimerFields() {
    var stopwatch = document.querySelector('input[name="timerType"]:checked').value === "stopwatch";
    els.limitFields.classList.toggle("disabled", stopwatch);
    els.limitMin.disabled = stopwatch;
    els.limitSec.disabled = stopwatch;
    if (game.status === "ready") {
      var st = readTimerSettings();
      els.timer.textContent = st.type === "stopwatch" ? "0:00" : fmt(st.limitMs);
      els.timerLabel.textContent = st.type === "stopwatch" ? "Stopwatch" : "Timer";
    }
  }

  // ---------- game lifecycle ----------
  function resetGame() {
    stopTimer();
    clearPending();
    setStatus("ready");
    game.found = new Set();
    game.addedMin = 0;
    game.elapsedMs = 0;
    var v = view();
    v.reset();
    els.startPanel.hidden = false;
    els.answerPanel.hidden = true;
    els.endPanel.hidden = true;
    els.pauseOverlay.hidden = true;
    els.pauseBtn.hidden = true;
    els.addMinute.hidden = true;
    els.giveUp.hidden = true;
    clearAnswer();
    els.startBest.textContent = bestText(load(qkey("best", game.mode), null));
    if (MODES[game.mode].flags) resetFlags();
    updateScore();
    syncTimerFields();
    els.playBtn.focus({ preventScroll: true });
  }

  function startGame() {
    var st = readTimerSettings();
    save(qkey("timer", game.mode), st);
    setTimerSettings(st.type, st.limitMs);
    setStatus("playing");
    els.startPanel.hidden = true;
    els.answerPanel.hidden = false;
    els.pauseBtn.hidden = false;
    els.giveUp.hidden = false;
    els.addMinute.hidden = game.timerType !== "countdown";
    els.timerLabel.textContent = game.timerType === "stopwatch" ? "Stopwatch" : "Timer";
    if (game.mode === "click") {
      selectRandom();
    }
    if (deck()) {
      startFlags();
    }
    game.elapsedMs = 0;
    game.lastTick = performance.now();
    game.interval = setInterval(tick, 100);
    tick();
    clearAnswer();
    kbHidden = false;
    els.answer.focus({ preventScroll: true });
  }

  // Add the time since the last tick to the clock (only while playing).
  function advanceClock() {
    var now = performance.now();
    if (game.status === "playing") game.elapsedMs += now - game.lastTick;
    game.lastTick = now;
  }

  function timeLeft() {
    return game.limitMs + game.addedMin * 60000 - game.elapsedMs;
  }

  function renderClock() {
    if (game.timerType === "countdown") {
      var left = timeLeft();
      // show 15:00 for the whole first second, like a real countdown
      els.timer.textContent = fmt(Math.ceil(Math.max(0, left) / 1000) * 1000);
      els.timer.classList.toggle("low", left <= 60000 && game.status !== "ended");
    } else {
      els.timer.textContent = fmt(Math.floor(game.elapsedMs / 1000) * 1000);
    }
  }

  function tick() {
    advanceClock();
    renderClock();
    if (game.timerType === "countdown" && timeLeft() <= 0 && game.status === "playing") endGame("time");
  }

  function stopTimer() {
    if (game.interval) clearInterval(game.interval);
    game.interval = null;
    els.timer.classList.remove("low");
  }

  function pauseGame() {
    if (game.status !== "playing") return;
    tick();
    clearPending();
    setStatus("paused");
    els.pauseOverlay.hidden = false;
    els.pauseBtn.setAttribute("aria-label", "Resume");
    els.resumeBtn.focus({ preventScroll: true });
  }

  function resumeGame() {
    if (game.status !== "paused") return;
    setStatus("playing");
    game.lastTick = performance.now();
    els.pauseOverlay.hidden = true;
    els.pauseBtn.setAttribute("aria-label", "Pause");
    kbHidden = false;
    els.answer.focus({ preventScroll: true });
    checkInput();
  }

  function addMinute() {
    if (game.status !== "playing" && game.status !== "paused") return;
    game.addedMin += 1;
    tick();
    focusAnswer();
  }

  function endGame(reason) {
    if (game.status === "ended") return;
    advanceClock();
    setStatus("ended");
    stopTimer();
    clearPending();
    if (game.timerType === "countdown" && timeLeft() < 0) game.elapsedMs = game.limitMs + game.addedMin * 60000;
    renderClock();
    els.answerPanel.hidden = true;
    els.pauseBtn.hidden = true;
    els.addMinute.hidden = true;
    els.giveUp.hidden = true;
    els.pauseOverlay.hidden = true;

    var v = view();
    if (v.select) v.select(null);
    var missed = ITEMS.filter(function (c) { return !game.found.has(c.id); }).map(function (c) { return c.id; });
    v.revealMissed(missed);
    if (v.showFilter) v.showFilter(game.found);
    if (MODES[game.mode].flags) endFlags();

    var n = game.found.size;
    var p = pct(n);
    els.endPct.textContent = "You got " + p + "%";
    var detail = n + " of " + TOTAL + " " + (deck() ? DECK_WORD[deck()][1] : quiz.many) + " in " + fmt(game.elapsedMs);
    if (game.timerType === "countdown") {
      var left = Math.max(0, game.limitMs + game.addedMin * 60000 - game.elapsedMs);
      detail += ", with " + fmt(left) + " left";
    }
    if (game.addedMin) {
      detail += " (" + game.addedMin + (game.addedMin === 1 ? " minute" : " minutes") + " added)";
    }
    els.endDetail.textContent = detail;

    var bestEl = els.endBest;
    bestEl.className = "end-best";
    var best = load(qkey("best", game.mode), null);
    var run = { found: n, timeMs: Math.round(game.elapsedMs), date: new Date().toISOString() };
    if (game.addedMin) {
      bestEl.textContent = "Runs with added minutes don't count toward your personal best.";
    } else if (n > 0 && (!best || n > best.found || (n === best.found && run.timeMs < best.timeMs))) {
      save(qkey("best", game.mode), run);
      bestEl.textContent = "New personal best!";
      bestEl.classList.add("new");
    } else {
      bestEl.textContent = bestText(best);
    }
    els.endPanel.hidden = false;
    els.replayBtn.focus({ preventScroll: true });
  }

  function updateScore() {
    var n = game.found.size;
    els.score.textContent = game.showPct ? pct(n) + "%" : n + "/" + TOTAL;
  }


  // ---------- answers ----------
  function clearPending() {
    if (game.pending) clearTimeout(game.pending);
    game.pending = null;
  }

  function accept(id) {
    clearPending();
    if (game.found.has(id)) return;
    game.found.add(id);
    clearAnswer();
    view().reveal(id);
    updateScore();
    if (game.found.size === TOTAL) {
      endGame("complete");
      return;
    }
    if (game.mode === "click") {
      selectRandom();
    } else if (game.mode === "map") {
      mapView.focus(id);
    } else if (deck()) {
      mapView.focus(id); // the globe turns to it, as in Default Mode
      markFlag(id);
      stepFlag(1);
    }
  }

  function checkInput() {
    if (game.status !== "playing") return;
    clearPending();
    var text = els.answer.value;

    if (deck()) {
      var cur = game.order[game.cursor];
      var ok = cur && !game.found.has(cur) && (deck() === "capital" ? matchesCapital(text, cur) : matcher.matchesCountry(text, cur));
      if (ok) accept(cur);
      return;
    }

    if (game.mode === "click") {
      var sel = mapView.selected;
      if (!sel) {
        return;
      }
      if (!game.found.has(sel) && matcher.matchesCountry(text, sel)) accept(sel);
      return;
    }

    var r = matcher.match(text, game.found);
    if (!r) return;
    if (!r.delay) {
      accept(r.id);
      return;
    }
    // The text is also the start of a longer unfound name (uk -> ukraine).
    // Wait a moment in case the player is still typing.
    game.pending = setTimeout(function () {
      game.pending = null;
      if (game.status !== "playing") return;
      var again = matcher.match(els.answer.value, game.found);
      if (again && again.id === r.id) accept(r.id);
    }, PREFIX_DELAY_MS);
  }

  // Location Mode: highlight a country that hasn't been found yet. After the
  // first (fully random) pick, the next one is a random country that borders
  // the last one. If none of its neighbours are left (islands, or all found),
  // it's one of the few nearest unfound countries instead.
  var NEAREST_FALLBACK = 3;

  // Only neighbours on the same continent (or, for states, the same region)
  // count, so France never jumps to Brazil through French Guiana.
  function unfoundNear(anchor, exclude) {
    var cont = byId[anchor].cont;
    function ok(id) { return id !== anchor && id !== exclude && !game.found.has(id) && byId[id].cont === cont; }
    var pool = META[anchor].n.filter(ok);
    if (pool.length) return pool;
    var from = META[anchor].l;
    return ITEMS.filter(function (c) { return ok(c.id); })
      .map(function (c) { return { id: c.id, d: arcDistance(from, META[c.id].l) }; })
      .sort(function (a, b) { return a.d - b.d; })
      .slice(0, NEAREST_FALLBACK)
      .map(function (x) { return x.id; });
  }

  // Great-circle distance in radians between two [lon, lat] points.
  function arcDistance(a, b) {
    var r = Math.PI / 180;
    var s1 = Math.sin((b[1] - a[1]) * r / 2);
    var s2 = Math.sin((b[0] - a[0]) * r / 2);
    var h = s1 * s1 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * s2 * s2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function selectRandom(exclude) {
    var anchor = mapView.selected;
    var pool = anchor ? unfoundNear(anchor, exclude) : [];
    if (!pool.length) {
      pool = ITEMS.filter(function (c) { return !game.found.has(c.id) && c.id !== exclude; })
        .map(function (c) { return c.id; });
    }
    if (!pool.length) pool = ITEMS.filter(function (c) { return !game.found.has(c.id); })
      .map(function (c) { return c.id; });
    if (!pool.length) return;
    var id = pool[Math.floor(Math.random() * pool.length)];
    mapView.select(id);
    mapView.focus(id); // the same smooth turn as Default Mode, keeping the zoom
  }

  function onMapSelect(id) {
    // Flag Mode, once the game is over: click a place to see its flag
    if (deck()) {
      if (game.status === "ended" && id && game.order.indexOf(id) >= 0) showFlag(game.order.indexOf(id));
      return;
    }
    if (game.mode !== "click") return;
    if (game.status !== "playing") return;
    if (!id) return;
    if (game.found.has(id)) {
      mapView.toast(byId[id].name + " (already found)");
      focusAnswer();
      return;
    }
    mapView.select(id);
    focusAnswer();
    checkInput();
  }

  // ---------- Flag Mode ----------
  // The flags come up in a random order, fixed when the game starts. Naming
  // the one showing moves on to the next unnamed flag; Next and Previous skip
  // through the unnamed ones, and the numbered squares jump to any flag.
  var flagUrls = {};
  var flagWait = null;
  function flagUrl(id) {
    if (!flagUrls[id]) {
      var svg = root.GEO_FLAGS[quiz.flags][id];
      flagUrls[id] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }
    return flagUrls[id];
  }
  // Each flag's shape (width / height, from its viewBox) and the boxes that
  // hide a written name (tools/flag-masks.json), drawn over it in an SVG
  // whose units run 0..1000 across the flag.
  var SVGNS = "http://www.w3.org/2000/svg";
  function flagRatio(id) {
    var m = /<svg\b[^>]*viewBox="([^"]+)"/.exec(root.GEO_FLAGS[quiz.flags][id]);
    var vb = m ? m[1].trim().split(/[\s,]+/).map(Number) : [0, 0, 3, 2];
    return vb[2] / vb[3];
  }
  function drawMask(id, ratio) {
    var svg = els.flagMask, h = 1000 / ratio;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute("viewBox", "0 0 1000 " + h);
    var all = root.GEO_FLAGS.masks || {};
    ((all[quiz.flags] || {})[id] || []).forEach(function (m) {
      var el;
      if (m.e) {
        el = document.createElementNS(SVGNS, "ellipse");
        el.setAttribute("cx", m.e[0] * 1000); el.setAttribute("cy", m.e[1] * h);
        el.setAttribute("rx", m.e[2] * 1000); el.setAttribute("ry", m.e[3] * h);
        el.setAttribute("fill", "none"); el.setAttribute("stroke", m.c);
        el.setAttribute("stroke-width", m.e[4] * 1000);
      } else if (m.p) {
        el = document.createElementNS(SVGNS, "polygon");
        el.setAttribute("points", m.p.map(function (v, j) { return j % 2 ? v * h : v * 1000; }).join(" "));
        el.setAttribute("fill", m.c);
      } else {
        el = document.createElementNS(SVGNS, "rect");
        el.setAttribute("x", m.r[0] * 1000); el.setAttribute("y", m.r[1] * h);
        el.setAttribute("width", m.r[2] * 1000); el.setAttribute("height", m.r[3] * h);
        el.setAttribute("fill", m.c);
      }
      svg.appendChild(el);
    });
  }
  // Shapes: the place's outline alone, solid ink, on an equal-area map
  // centred on it so nothing is stretched. Islands too small to see get a dot.
  function drawShape(id) {
    var svg = els.deckShape, S = 300, pad = 12;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var polys = mapView && mapView.hi && mapView.hi.byId[id];
    if (!polys || !root.d3) return;
    var geo = { type: "MultiPolygon", coordinates: polys.map(function (p) { return p.geo.coordinates; }) };
    var c = root.d3.geoCentroid(geo);
    var proj = root.d3.geoAzimuthalEqualArea().rotate([-c[0], -c[1]]).fitExtent([[pad, pad], [S - pad, S - pad]], geo);
    var path = root.d3.geoPath(proj);
    var d = "";
    polys.forEach(function (p) {
      var b = path.bounds(p.geo), w = b[1][0] - b[0][0], h = b[1][1] - b[0][1];
      if (w < 3 && h < 3) {
        var m = path.centroid(p.geo);
        if (isFinite(m[0])) d += "M" + (m[0] - 2.5) + " " + m[1] + "a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0Z";
      } else d += path(p.geo) || "";
    });
    var el = document.createElementNS(SVGNS, "path");
    el.setAttribute("d", d);
    svg.appendChild(el);
  }
  function shuffled(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function resetFlags() {
    if (mapView) mapView.select(null);
    game.order = [];
    game.cursor = 0;
    els.flagStrip.textContent = "";
    els.flagStrip.hidden = true;
    els.flagImg.removeAttribute("src");
    els.flagImg.alt = "";
    els.flagImg.hidden = true;
    els.flagBox.hidden = true;
    els.flagName.textContent = "";
    els.flagCount.textContent = TOTAL + " " + DECK_WORD[deck() || "flag"][1] + ", in a new order every game";
    els.deckText.hidden = true;
    els.deckShape.setAttribute("hidden", ""); // an <svg>: no .hidden property
    els.flagStrip.setAttribute("aria-label", "Jump to a " + DECK_WORD[deck() || "flag"][0].toLowerCase());
    els.flagPrev.disabled = els.flagNext.disabled = true;
  }
  function startFlags() {
    game.order = shuffled(ITEMS.map(function (c) { return c.id; }));
    els.flagStrip.textContent = "";
    game.order.forEach(function (id, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "flag-cell";
      b.setAttribute("data-i", i);
      b.setAttribute("aria-label", DECK_WORD[deck()][0] + " " + (i + 1));
      b.title = String(i + 1);
      els.flagStrip.appendChild(b);
    });
    els.flagStrip.hidden = false;
    els.flagImg.hidden = deck() !== "flag";
    els.flagBox.hidden = deck() !== "flag";
    els.deckText.hidden = deck() !== "capital";
    els.deckShape.toggleAttribute("hidden", deck() !== "shape");
    els.flagPrev.disabled = els.flagNext.disabled = false;
    showFlag(0);
  }
  function showFlag(i) {
    var n = game.order.length;
    if (!n) return;
    game.cursor = ((i % n) + n) % n;
    var id = game.order[game.cursor];
    var named = game.found.has(id);
    var over = game.status === "ended";
    var kind = deck(), word = DECK_WORD[kind][0];
    if (kind === "flag") {
      // The flags are stored compressed and unpacked as the page loads
      // (data/flags.js); on the rare chance they aren't ready, draw once they are.
      if (root.GEO_FLAGS) {
        var ratio = flagRatio(id);
        els.flagBox.style.setProperty("--ratio", ratio);
        els.flagImg.src = flagUrl(id);
        drawMask(id, ratio);
      } else if (root.GEO_FLAGS_READY && !flagWait) {
        flagWait = root.GEO_FLAGS_READY.then(function () {
          flagWait = null;
          if (deck() === "flag" && game.order.length) showFlag(game.cursor);
        });
      }
      // the name would give it away, so it's only there once it's been named
      els.flagImg.alt = named || over ? "Flag of " + byId[id].name : "Flag " + (game.cursor + 1);
    } else if (kind === "capital") {
      // the place is shown and lit on the globe; its capital is the answer
      els.deckText.textContent = byId[id].name;
      if (mapView && !over) { mapView.select(id); mapView.focus(id); }
    } else {
      drawShape(id);
      els.deckShape.setAttribute("aria-label", named || over ? "Outline of " + byId[id].name : "Shape " + (game.cursor + 1));
    }
    var answer = kind === "capital" ? capitalsOf(id)[0] : byId[id].name;
    els.flagCount.textContent = word + " " + (game.cursor + 1) + " of " + n;
    els.flagName.textContent = named ? answer : over ? answer + " (missed)" : "";
    els.flagName.className = "flag-name" + (over && !named ? " missed" : "");
    var cells = els.flagStrip.children;
    for (var k = 0; k < cells.length; k++) cells[k].classList.toggle("current", k === game.cursor);
    // after the game, the flag showing is marked on the globe too
    if (over && mapView) mapView.select(id);
  }
  // To the next (dir 1) or previous (-1) flag not named yet.
  function stepFlag(dir) {
    var n = game.order.length;
    for (var k = 1; k <= n; k++) {
      var i = game.cursor + dir * k;
      if (!game.found.has(game.order[((i % n) + n) % n])) return showFlag(i);
    }
    showFlag(game.cursor);
  }
  function markFlag(id) {
    var i = game.order.indexOf(id);
    if (i >= 0) els.flagStrip.children[i].classList.add("named");
  }
  function endFlags() {
    var cells = els.flagStrip.children;
    for (var k = 0; k < cells.length; k++) {
      if (!game.found.has(game.order[k])) cells[k].classList.add("missed");
    }
    // review: clicking a country or state on the globe brings up its flag
    if (mapView) mapView.setSelectable(true);
    showFlag(game.cursor);
  }

  // ---------- events ----------
  document.querySelectorAll(".card[data-mode]").forEach(function (card) {
    card.addEventListener("click", function () { openMode(card.getAttribute("data-mode")); });
  });
  els.brandHome.addEventListener("click", function (e) { showShelf("home", { kbd: e.detail === 0 }); });
  els.hubBack.addEventListener("click", function (e) { go(els.hubBack.getAttribute("data-to"), null, e.detail === 0); });
  els.hubList.addEventListener("click", function (e) {
    var row = e.target.closest(".card[data-to]");
    if (row) go(row.getAttribute("data-to"), row.querySelector("h2"), e.detail === 0);
  });
  els.menuBack.addEventListener("click", function (e) { showShelf(GAMES[quiz.id].parent, { kbd: e.detail === 0 }); });
  els.arcadeBack.addEventListener("click", function (e) { showShelf(GAMES[place] ? GAMES[place].parent : "gameism", { kbd: e.detail === 0 }); });
  els.backToMenu.addEventListener("click", function () { showMenu(); });
  els.endMenuBtn.addEventListener("click", function () { showMenu(); });
  els.playBtn.addEventListener("click", startGame);
  els.replayBtn.addEventListener("click", resetGame);
  els.pauseBtn.addEventListener("click", function () {
    if (game.status === "playing") pauseGame();
    else resumeGame();
  });
  els.resumeBtn.addEventListener("click", resumeGame);
  els.addMinute.addEventListener("click", addMinute);
  els.giveUp.addEventListener("click", function () { endGame("giveup"); });
  els.scoreToggle.addEventListener("click", function () {
    game.showPct = !game.showPct;
    updateScore();
  });
  els.answer.addEventListener("input", checkInput);
  els.flagNext.addEventListener("click", function () {
    if (game.status === "ended") return showFlag(game.cursor + 1);
    clearAnswer();
    stepFlag(1);
  });
  els.flagPrev.addEventListener("click", function () {
    if (game.status === "ended") return showFlag(game.cursor - 1);
    clearAnswer();
    stepFlag(-1);
  });
  els.flagStrip.addEventListener("click", function (e) {
    var b = e.target.closest(".flag-cell");
    if (!b || (game.status !== "playing" && game.status !== "ended")) return;
    clearAnswer();
    showFlag(+b.getAttribute("data-i"));
  });
  els.answer.addEventListener("keydown", function (e) {
    if (e.key === "Enter") e.preventDefault(); // Enter does nothing
    if (e.key === "Escape" && deck() && game.status === "playing") {
      e.preventDefault();
      clearAnswer();
      stepFlag(1);
    }
    if (e.key === "Escape" && game.mode === "click" && mapView && game.status === "playing") {
      e.preventDefault();
      clearAnswer();
      selectRandom(mapView.selected);
    }
  });
  document.querySelectorAll('input[name="timerType"]').forEach(function (r) {
    r.addEventListener("change", syncTimerFields);
  });
  [els.limitMin, els.limitSec].forEach(function (inp) {
    inp.addEventListener("input", syncTimerFields);
    inp.addEventListener("blur", function () {
      var st = readTimerSettings();
      if (st.type === "countdown") setTimerSettings(st.type, st.limitMs);
    });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") startGame();
    });
  });
  els.toggleLabels.addEventListener("change", function () {
    if (mapView) mapView.setShowLabels(els.toggleLabels.checked);
    save("labels", els.toggleLabels.checked);
  });
  els.toggleLocations.addEventListener("change", function () {
    if (mapView) mapView.setShowMarkers(els.toggleLocations.checked);
    save("locations", els.toggleLocations.checked);
  });
  els.toggleLabels.checked = load("labels", true);
  els.toggleLocations.checked = load("locations", true);

  // ---------- typing always reaches the answer box ----------
  function isTextField(el) {
    if (!el || !el.tagName) return false;
    if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
    return el.tagName === "INPUT" && !/^(button|checkbox|radio|range|color|file|submit|reset|image)$/i.test(el.type);
  }
  function answerReady() {
    return game.status === "playing" && !els.answerPanel.hidden && !els.answer.disabled;
  }
  // Phones: the hide-keyboard button puts the keyboard away (to see the
  // board) until the answer box itself is tapped again.
  var kbHidden = false;
  function focusAnswer() {
    if (kbHidden) return;
    if (answerReady() && document.activeElement !== els.answer) els.answer.focus({ preventScroll: true });
  }
  els.hideKeys.addEventListener("pointerdown", function (e) { e.preventDefault(); });
  els.hideKeys.addEventListener("click", function () {
    kbHidden = true;
    els.answer.blur();
  });
  els.answer.addEventListener("focus", function () { kbHidden = false; });
  // While playing, a letter typed anywhere lands in the answer box, even if
  // the focus had moved to a button, a toggle, the globe or the page itself.
  // (Moving the focus during keydown sends that same key to the box.)
  document.addEventListener("keydown", function (e) {
    if (e.target === els.answer || isTextField(e.target) || !answerReady()) return;
    if (e.metaKey || (e.ctrlKey && !e.altKey)) return; // shortcuts, but not AltGr letters
    if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") focusAnswer();
  }, true);
  // A click on anything that isn't a text field (a button, a toggle, a blank
  // bit of the page) hands the focus back, so the caret never goes missing.
  // Keyboard presses of buttons (detail 0) are left alone for Tab users.
  document.addEventListener("click", function (e) {
    if (e.detail > 0 && !isTextField(e.target)) focusAnswer();
  });
  // Coming back to the window or app puts the focus back in the box too.
  root.addEventListener("focus", focusAnswer);
  if (root.GeoCaret) caret = new root.GeoCaret.Caret(els.answer);

  // Pause when the tab is hidden so the clock doesn't run away.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && game.status === "playing") pauseGame();
  });

  // Exposed for automated tests.
  root.Boredism = { game: game, selectRandom: selectRandom, unfoundNear: unfoundNear, openMode: openMode, startGame: startGame, endGame: endGame, showMenu: showMenu,
    go: go, SHELVES: SHELVES, GAMES: GAMES, QUIZZES: QUIZZES, get quiz() { return quiz; }, get place() { return place; }, get worldMap() { return worldMap; },
    get tetrism() { return ARCADE.tetrism.ctl; }, get mineism() { return ARCADE.mineism.ctl; }, get linkism() { return ARCADE.linkism.ctl; }, get blockism() { return ARCADE.blockism.ctl; }, get sudokism() { return ARCADE.sudokism.ctl; }, get echo() { return ARCADE.echo.ctl; }, get bricks() { return ARCADE.bricks.ctl; }, get pegs() { return ARCADE.pegs.ctl; }, get guessism() { return ARCADE.guessism.ctl; }, get huntism() { return ARCADE.huntism.ctl; }, get ladder() { return ARCADE.ladder.ctl; }, get hangman() { return ARCADE.hangman.ctl; }, get snake() { return ARCADE.snake.ctl; }, get chess() { return ARCADE.chess.ctl; }, get pool() { return ARCADE.pool.ctl; }, get presidents() { return ARCADE.presidents.ctl; }, get picture() { return ARCADE.picture.ctl; }, get flip() { return ARCADE.flip.ctl; }, get merge() { return ARCADE.merge.ctl; }, get elements() { return ARCADE.elements.ctl; }, get bible() { return ARCADE.bible.ctl; }, get fbs() { return ARCADE.fbs.ctl; }, get mascots() { return ARCADE.mascots.ctl; }, get pro() { return ARCADE.pro.ctl; },
    setLook: setLook, get mapView() { return mapView; }, get listView() { return listView; }, get menuGlobe() { return menuGlobe; } };

  useQuiz("globeism");
  setLook(load("look", null));
  renderRecords();
  ensureMenuGlobe();
  showShelf("home");
})(window);
