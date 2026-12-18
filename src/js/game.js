/*
 * Boredism game controller: menu, start screen, timer, score,
 * answer checking and the end screen for all three modes.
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
    "menuGlobe", "lookSwitch",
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
  function showMenu() {
    stopTimer();
    clearPending();
    setStatus("menu");
    game.mode = null;
    els.menu.hidden = false;
    els.game.hidden = true;
    document.querySelectorAll("[data-best]").forEach(function (el) {
      renderRecord(el, load("best:" + el.getAttribute("data-best"), null));
    });
    document.title = "Boredism";
    // A slowly turning globe beside the menu (it can be spun by hand too).
    if (!menuGlobe) {
      menuGlobe = new root.GeoGlobeView(els.menuGlobe, GLOBE, COUNTRIES, { lite: true });
      menuGlobe.setShowLabels(false);
      menuGlobe.setShowMarkers(false);
    }
    menuGlobe.autoSpin = 7;
    menuGlobe.resize();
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
  }
  els.lookSwitch.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-look]");
    if (b) setLook(b.getAttribute("data-look"), true);
  });

  function openMode(mode) {
    var cfg = MODES[mode];
    game.mode = mode;
    els.menu.hidden = true;
    els.game.hidden = false;
    els.game.setAttribute("data-mode", mode);
    if (menuGlobe) menuGlobe.autoSpin = 0;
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
    window.scrollTo(0, 0);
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
  els.brandHome.addEventListener("click", showMenu);
  els.backToMenu.addEventListener("click", showMenu);
  els.endMenuBtn.addEventListener("click", showMenu);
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
    setLook: setLook, get mapView() { return mapView; }, get listView() { return listView; }, get menuGlobe() { return menuGlobe; } };

  setLook(load("look", null));
  showMenu();
})(window);
