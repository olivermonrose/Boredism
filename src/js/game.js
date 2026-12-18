/*
 * Boredism controller: the launcher (home and genre shelves), and Globeism:
 * its menu, start screen, timer, score, answer checking and the end screen
 * for all three modes. Also the transitions between screens.
 */
(function (root) {
  "use strict";

  var COUNTRIES = root.GEO_COUNTRIES;
  var GLOBE = root.GEO_GLOBE;
  var TOTAL = COUNTRIES.length;
  var PREFIX_DELAY_MS = 300;
  var CLICK_HINT = "Name the highlighted country, or click a different one. Esc skips to a random one.";
  var STORE = "boredism:";

  var MODES = {
    map: {
      title: "Default Mode",
      desc: "Type the name of any country. Each one fills in on the globe.",
      board: "map",
      selectable: false,
      defaultMin: 15,
    },
    list: {
      title: "Blind Mode",
      desc: "Name every country from memory. Each one drops into its alphabetical slot.",
      board: "list",
      selectable: false,
      defaultMin: 15,
    },
    click: {
      title: "Location Mode",
      desc: "Type the name of the highlighted country. After each one, a new random country lights up. Click any country to pick it yourself.",
      board: "map",
      selectable: true,
      defaultMin: 20,
    },
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {};
  [
    "menu", "game", "brandHome", "backToMenu", "gameTitle", "gameDesc",
    "startPanel", "playBtn", "limitMin", "limitSec", "limitFields", "startBest",
    "answerPanel", "answer", "hint", "endPanel", "endPct", "endMsg", "endDetail",
    "endBest", "replayBtn", "endMenuBtn", "scoreToggle", "score", "pauseBtn",
    "timerLabel", "timer", "addMinute", "giveUp", "board", "mapBoard", "listBoard",
    "pauseOverlay", "resumeBtn", "mapToggles", "toggleLabels", "toggleLocations",
    "menuGlobe", "lookSwitch", "hub", "hubBack", "hubTitle", "hubList", "hubGlobe",
    "hubMark", "hubMap", "menuBack", "menuTitle", "morphLayer", "hubArt",
  ].forEach(function (id) { els[id] = $(id); });

  var matcher = new root.GeoAnswers.Matcher(COUNTRIES);
  var byId = {};
  COUNTRIES.forEach(function (c) { byId[c.id] = c; });

  var mapView = null;
  var listView = null;
  var menuGlobe = null;
  var caret = null; // the blinking caret in the answer box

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
      sub.textContent = "No personal best yet";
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
    home: { name: "Boredism", title: "Pick Something To Play.", items: ["geographism"], art: "mark" },
    geographism: { name: "Geographism.", title: "Geographism.", parent: "home", items: ["globeism"], art: "map" },
  };
  var GAMES = {
    globeism: { name: "Globeism.", parent: "geographism", meta: "3 modes", open: function (from, kbd) { showMenu({ from: from, kbd: kbd }); } },
  };
  var place = null; // where we are: a shelf id, "globeism" or "game"
  var MENU_SPIN = 7; // degrees per second for the globe beside the menu

  function nameOf(id) { return (SHELVES[id] || GAMES[id]).name; }
  function parentOf(id) { return (SHELVES[id] || GAMES[id] || {}).parent; }
  function countGames(id) {
    if (GAMES[id]) return 1;
    return SHELVES[id].items.reduce(function (n, x) { return n + countGames(x); }, 0);
  }
  function metaOf(id) {
    if (GAMES[id]) return GAMES[id].meta;
    var n = countGames(id);
    return n + (n === 1 ? " game" : " games");
  }

  // Stop whatever game was going (a trip home from mid-game ends it).
  function leaveGame() {
    stopTimer();
    clearPending();
    setStatus("menu");
    game.mode = null;
  }

  function showScreen(id) {
    els.hub.hidden = id !== "hub";
    els.menu.hidden = id !== "menu";
    els.game.hidden = id !== "game";
    if (menuGlobe) menuGlobe.autoSpin = id === "menu" ? MENU_SPIN : 0;
    window.scrollTo(0, 0);
  }

  function showShelf(id, opts) {
    opts = opts || {};
    var shelf = SHELVES[id];
    var cameFrom = place;
    var from = snap(opts.from || currentHeading());
    var art0 = artView(); // the mark's circle, the map or the globe, as it is now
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
    arrive(els.hub, target ? from : null, target, art ? els.hubArt : null);
    if (opts.kbd) focusFirst(els.hub);
  }

  // Globeism's menu: the three modes and the globe.
  function showMenu(opts) {
    opts = opts || {};
    var cameFrom = place;
    var lastMode = game.mode;
    var from = snap(opts.from || currentHeading());
    var art0 = artView();
    stopMorph();
    leaveGame();
    place = "globeism";
    renderRecords();
    ensureMenuGlobe();
    showScreen("menu");
    menuGlobe.resize();
    document.title = "Globeism. | Boredism";
    var target = opts.from ? els.menuTitle : cameFrom === "game" && lastMode ? modeRow(lastMode) : null;
    // From Geographism.: the flat map curls up into the globe, which spins
    // up and settles into its slow turn.
    var curl = art0 && art0.kind === "map" && !reduceMotion;
    if (curl) {
      menuGlobe.lon = root.GeoWorldMap.FLAT_LON;
      menuGlobe.lat = 20;
      els.menuGlobe.style.visibility = "hidden";
      spinUp();
      runMorph(art0.view, globeDisc, CURL_MS, true);
    }
    arrive(els.menu, target ? from : null, target, curl ? els.menuGlobe : null);
    if (opts.kbd) focusFirst(els.menu);
  }

  function renderRecords() {
    document.querySelectorAll("[data-best]").forEach(function (el) {
      renderRecord(el, load("best:" + el.getAttribute("data-best"), null));
    });
  }

  // A slowly turning globe beside the menu (it can be spun by hand too).
  function ensureMenuGlobe() {
    if (menuGlobe) return;
    menuGlobe = new root.GeoGlobeView(els.menuGlobe, GLOBE, COUNTRIES, { lite: true });
    menuGlobe.setShowLabels(false);
    menuGlobe.setShowMarkers(false);
    menuGlobe.autoSpin = 0;
  }

  function go(id, from, kbd) {
    if (SHELVES[id]) showShelf(id, { from: from, kbd: kbd });
    else if (GAMES[id]) GAMES[id].open(from, kbd);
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
      worldMap = new root.GeoWorldMap(GLOBE);
      worldMap.readColors();
    }
    return worldMap;
  }

  function setArt(kind) {
    els.hubMark.toggleAttribute("hidden", kind !== "mark"); // an <svg>: no .hidden property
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

  // Each piece of art as a disc on screen, so one can turn into another.
  function centreOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  }
  function markDisc() {
    var c = centreOf(els.hubGlobe);
    var scale = els.hubMark.getBoundingClientRect().width / MARK_UNITS;
    return { cx: c.x, cy: c.y, r: c.w / 2, t: 0, lon: root.GeoWorldMap.FLAT_LON, lat: 90, land: 0, grid: 0, outline: MARK_STROKE * scale };
  }
  function mapDisc() {
    var c = centreOf(mapCanvas);
    return { cx: c.x, cy: c.y, r: c.w / 2 - MAP_OUTLINE / 2, t: 0, lon: root.GeoWorldMap.FLAT_LON, lat: 90, land: 1, grid: 1, outline: MAP_OUTLINE };
  }
  function globeDisc() {
    var c = centreOf(els.menuGlobe);
    return { cx: c.x, cy: c.y, r: menuGlobe.R(), t: 1, lon: menuGlobe.lon, lat: menuGlobe.lat, land: 1, grid: 0, outline: 1 };
  }
  function gameDisc() {
    var c = centreOf(mapView.stage);
    return { cx: c.x, cy: c.y, r: mapView.R(), t: 1, lon: mapView.lon, lat: mapView.lat, land: 1, grid: 0, outline: 1 };
  }
  // What's showing now, measured before the screen changes.
  function artView() {
    if (!root.GeoWorldMap || reduceMotion) return null;
    if (place === "globeism" && menuGlobe && !els.menu.hidden) return { kind: "globe", view: globeDisc() };
    if (!els.hub.hidden && !els.hubMap.hidden) return { kind: "map", view: mapDisc() };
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
      el.animate([{ opacity: a }, { opacity: b }], { duration: ms, delay: delay || 0, easing: "steps(4, end)", fill: "both" });
    });
  }

  // Put the art back to how it rests (after a morph, or when one is cut short).
  function settleArt() {
    els.hubMark.getAnimations({ subtree: true }).forEach(function (a) { a.cancel(); });
    els.hubMap.style.visibility = "";
    els.menuGlobe.style.visibility = "";
    els.mapBoard.style.visibility = "";
    if (SHELVES[place]) setArt(SHELVES[place].art);
  }

  // ---------- transitions ----------
  // Screens change like an e-paper page: the new one develops in a few quick
  // steps rather than a smooth fade. What you clicked carries over: a row's
  // name grows into the next screen's heading (and shrinks back going back),
  // the mark's circle grows into Geographism.'s map, and the map curls up
  // into Globeism.'s globe.
  var reduceMotion = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var DEVELOP_MS = 280;
  var MORPH_MS = 480;
  var MARK_MS = 760;
  var CURL_MS = 1250;
  var GLIDE_MS = 800;
  var SPIN_MS = 2200;
  var SPIN_RAMP_MS = 450;
  var SPIN_BOOST = 300; // extra degrees per second at the fastest

  function currentHeading() {
    if (place === "game") return els.gameTitle;
    if (place === "globeism") return els.menuTitle;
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
      child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DEVELOP_MS, delay: delay, easing: "steps(4, end)", fill: "backwards" });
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
    function quarter(x) { return Math.round(Math.max(0, Math.min(1, x)) * 4) / 4; } // e-paper steps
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
      worldMap.render(f.ctx, {
        cx: lerp(from.cx, b.cx, e), cy: lerp(from.cy, b.cy, e), r: lerp(from.r, b.r, e),
        t: lerp(from.t, b.t, e), lon: lon, lat: lerp(from.lat, b.lat, e),
        land: quarter(lerp(from.land, b.land, p)), grid: quarter(lerp(from.grid, b.grid, p)),
        outline: lerp(from.outline, b.outline, e),
      }, f.dpr);
      if (p < 1) raf = requestAnimationFrame(frame);
      else job.finish();
    }
    frame(t0);
  }

  function wrap180(d) { return ((d % 360) + 540) % 360 - 180; }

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
      menuGlobe.autoSpin = MENU_SPIN + SPIN_BOOST * g;
      if (ms < SPIN_MS) requestAnimationFrame(spin);
      else menuGlobe.autoSpin = MENU_SPIN;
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
    [mapView, menuGlobe].forEach(function (v) { if (v) v.readColors(); });
    if (worldMap) {
      worldMap.readColors();
      drawHubMap();
    }
  }
  els.lookSwitch.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-look]");
    if (b) setLook(b.getAttribute("data-look"), true);
  });

  function openMode(mode) {
    var cfg = MODES[mode];
    var from = snap(modeRow(mode));
    stopMorph();
    // Default and Location Mode: the menu's globe glides down into the game's.
    var glide = cfg.board === "map" && place === "globeism" && menuGlobe && !reduceMotion && root.GeoWorldMap && ensureWorldMap()
      ? globeDisc() : null;
    game.mode = mode;
    place = "game";
    showScreen("game");
    els.game.setAttribute("data-mode", mode);
    els.gameTitle.textContent = cfg.title;
    els.gameDesc.textContent = cfg.desc;
    document.title = cfg.title + " | Boredism";

    var isMap = cfg.board === "map";
    els.mapBoard.hidden = !isMap;
    els.listBoard.hidden = isMap;
    els.mapToggles.hidden = !isMap;
    if (isMap) {
      if (!mapView) {
        mapView = new root.GeoGlobeView(els.mapBoard, GLOBE, COUNTRIES);
        mapView.onSelect = onMapSelect;
        mapView.onInteract = function () {
          if (game.status === "playing") els.answer.focus({ preventScroll: true });
        };
      }
      mapView.setSelectable(cfg.selectable);
      mapView.setShowLabels(els.toggleLabels.checked);
      mapView.setShowMarkers(els.toggleLocations.checked);
      mapView.resize();
    } else if (!listView) {
      listView = new root.GeoListView(els.listBoard, COUNTRIES);
    }

    var settings = load("timer:" + mode, { type: "countdown", limitMs: cfg.defaultMin * 60 * 1000 });
    setTimerSettings(settings.type, settings.limitMs);
    resetGame();
    if (glide) {
      mapView.flyTo(glide.lon, glide.lat, 1, 0); // pick up where the menu globe was facing
      els.mapBoard.style.visibility = "hidden";
      runMorph(glide, gameDisc, GLIDE_MS, false, function () {
        // then the dots, labels and zoom buttons step in on the real globe
        if (place !== "game") return;
        develop(els.mapBoard, [mapView.stage.querySelector("canvas")], 0);
      });
    }
    arrive(els.game, from, els.gameTitle, glide ? els.mapBoard : null);
  }

  function view() {
    return MODES[game.mode].board === "map" ? mapView : listView;
  }

  // ---------- timer settings ----------
  function defaultLimitMs() {
    return (game.mode ? MODES[game.mode].defaultMin : 15) * 60 * 1000;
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
    setHint("");
    els.startBest.textContent = bestText(load("best:" + game.mode, null));
    updateScore();
    syncTimerFields();
    els.playBtn.focus({ preventScroll: true });
  }

  function startGame() {
    var st = readTimerSettings();
    save("timer:" + game.mode, st);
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
      setHint(CLICK_HINT);
    }
    game.elapsedMs = 0;
    game.lastTick = performance.now();
    game.interval = setInterval(tick, 100);
    tick();
    clearAnswer();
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
    els.answer.focus({ preventScroll: true });
    checkInput();
  }

  function addMinute() {
    if (game.status !== "playing" && game.status !== "paused") return;
    game.addedMin += 1;
    tick();
    if (game.status === "playing") els.answer.focus({ preventScroll: true });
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
    var missed = COUNTRIES.filter(function (c) { return !game.found.has(c.id); }).map(function (c) { return c.id; });
    v.revealMissed(missed);
    if (v.showFilter) v.showFilter(game.found);

    var n = game.found.size;
    var p = pct(n);
    els.endPct.textContent = "You got " + p + "%";
    var lead = reason === "time" ? "Time's up! " : reason === "complete" ? "" : "";
    els.endMsg.textContent = lead + message(n);
    var detail = n + " of " + TOTAL + " countries in " + fmt(game.elapsedMs);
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
    var best = load("best:" + game.mode, null);
    var run = { found: n, timeMs: Math.round(game.elapsedMs), date: new Date().toISOString() };
    if (game.addedMin) {
      bestEl.textContent = "Runs with added minutes don't count toward your personal best.";
    } else if (n > 0 && (!best || n > best.found || (n === best.found && run.timeMs < best.timeMs))) {
      save("best:" + game.mode, run);
      bestEl.textContent = "New personal best!";
      bestEl.classList.add("new");
    } else {
      bestEl.textContent = bestText(best);
    }
    els.endPanel.hidden = false;
    els.replayBtn.focus({ preventScroll: true });
  }

  function message(n) {
    if (n === TOTAL) return "Perfect! You named every country on Earth.";
    var p = n / TOTAL;
    if (p >= 0.9) return "Outstanding. Only a handful slipped away.";
    if (p >= 0.75) return "Great job. That's a serious world tour.";
    if (p >= 0.5) return "Solid. More than half the world, named.";
    if (p >= 0.25) return "Good start. Every replay gets you further.";
    return "Some quizzes are just hard. Try again!";
  }

  function updateScore() {
    var n = game.found.size;
    els.score.textContent = game.showPct ? pct(n) + "%" : n + "/" + TOTAL;
  }

  function setHint(text, kind) {
    els.hint.textContent = text;
    els.hint.className = "hint" + (kind ? " " + kind : "");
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
      setHint(byId[id].name + "! Here's another one.", "good");
    } else if (game.mode === "map") {
      mapView.focus(id);
    }
  }

  function checkInput() {
    if (game.status !== "playing") return;
    clearPending();
    var text = els.answer.value;

    if (game.mode === "click") {
      var sel = mapView.selected;
      if (!sel) {
        if (text.trim()) setHint("Click a country first.", "warn");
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

  function unfoundNear(anchor, exclude) {
    function ok(id) { return id !== anchor && id !== exclude && !game.found.has(id); }
    var pool = GLOBE.meta[anchor].n.filter(ok);
    if (pool.length) return pool;
    var from = GLOBE.meta[anchor].l;
    return COUNTRIES.filter(function (c) { return ok(c.id); })
      .map(function (c) { return { id: c.id, d: arcDistance(from, GLOBE.meta[c.id].l) }; })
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
      pool = COUNTRIES.filter(function (c) { return !game.found.has(c.id) && c.id !== exclude; })
        .map(function (c) { return c.id; });
    }
    if (!pool.length) pool = COUNTRIES.filter(function (c) { return !game.found.has(c.id); })
      .map(function (c) { return c.id; });
    if (!pool.length) return;
    var id = pool[Math.floor(Math.random() * pool.length)];
    mapView.select(id);
    mapView.focus(id); // the same smooth turn as Default Mode, keeping the zoom
  }

  function onMapSelect(id) {
    if (game.mode !== "click") return;
    if (game.status !== "playing") return;
    if (!id) return;
    if (game.found.has(id)) {
      mapView.toast(byId[id].name + " (already found)");
      els.answer.focus({ preventScroll: true });
      return;
    }
    mapView.select(id);
    setHint("Name the highlighted country.");
    els.answer.focus({ preventScroll: true });
    checkInput();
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
  els.menuBack.addEventListener("click", function (e) { showShelf(GAMES.globeism.parent, { kbd: e.detail === 0 }); });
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
  els.answer.addEventListener("keydown", function (e) {
    if (e.key === "Enter") e.preventDefault(); // Enter does nothing
    if (e.key === "Escape" && game.mode === "click" && mapView && game.status === "playing") {
      e.preventDefault();
      clearAnswer();
      selectRandom(mapView.selected);
      setHint(CLICK_HINT);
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
  function focusAnswer() {
    if (answerReady() && document.activeElement !== els.answer) els.answer.focus({ preventScroll: true });
  }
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
    go: go, SHELVES: SHELVES, GAMES: GAMES, get place() { return place; }, get worldMap() { return worldMap; },
    setLook: setLook, get mapView() { return mapView; }, get listView() { return listView; }, get menuGlobe() { return menuGlobe; } };

  setLook(load("look", null));
  renderRecords();
  ensureMenuGlobe();
  showShelf("home");
})(window);
