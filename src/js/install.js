/*
 * How to install Boredism as an app: the steps for the phone or computer
 * that's looking, and its own Install button where the browser has one.
 *
 * Only the hosted copy (docs/) offers it: tools/build-single.mjs sets
 * BOREDISM_APP there. It hides itself once the app is installed.
 */
(function (root) {
  "use strict";

  // ---------- who's looking ----------
  // { tab: "iphone" | "android" | "computer", kind, version }
  function device(ua, touches) {
    ua = ua || "";
    var m, ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touches > 1);
    var inside = /FBAN|FBAV|Instagram|Line\/|Snapchat|musical_ly|TikTok|BytedanceWebview|Pinterest|LinkedInApp|GSA\//.test(ua);
    if (ipad || /iPhone|iPod/.test(ua)) {
      // the system's own number stopped moving at 18, Safari's didn't
      m = /Version\/(\d+)/.exec(ua);
      return { tab: "iphone", ipad: ipad, inside: inside, browser: /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua) ? "other" : "safari", version: m ? +m[1] : 0 };
    }
    if (/Android/.test(ua)) return { tab: "android", inside: inside || /; wv\)/.test(ua), browser: /SamsungBrowser/.test(ua) ? "samsung" : /Firefox/.test(ua) ? "firefox" : "chrome" };
    var chromium = /Chrome\//.test(ua);
    return { tab: "computer", mac: /Macintosh/.test(ua), browser: /Edg\//.test(ua) ? "edge" : chromium ? "chrome" : /Firefox/.test(ua) ? "firefox" : /Safari/.test(ua) ? "safari" : "chrome" };
  }

  // ---------- the steps ----------
  // Each is [what to do, the button to look for]. *Stars* mark a button's name.
  var ADD = ["Tap *Add*.", "app"];
  function steps(tab, d) {
    var here = d.tab === tab ? d : {}; // someone else's device: the newest way
    var list = [];
    if (tab === "iphone") {
      if (here.inside) list.push(["Open this page in *Safari*: tap the menu, then *Open in browser*.", "compass"]);
      var v = here.inside ? 0 : here.version || 0;
      if (here.browser === "other" && !here.inside) list.push(["Tap *Share*, beside the address.", "share"]);
      else if (here.ipad) list.push(["Tap *Share*, at the top beside the address.", "share"]);
      else if (v && v < 26) list.push(["Tap *Share*, at the bottom of the screen.", "share"]);
      else {
        list.push(v === 26 ? ["Tap the *three dots*, right of the address.", "dots"] : ["Tap the *three lines*, left of the address.", "lines"]);
        list.push(["Tap *Share*.", "share"]);
      }
      if (v && v < 26) list.push(["Scroll down and tap *Add to Home Screen*.", "plus"]);
      else {
        list.push([here.browser === "other" || here.ipad ? "Tap *View More*, if it's there." : "Tap *View More*.", "more"]);
        list.push(["Tap *Add to Home Screen*.", "plus"]);
      }
      list.push(ADD);
    } else if (tab === "android") {
      if (here.inside) list.push(["Open this page in *Chrome*: tap the menu, then *Open in browser*.", "compass"]);
      if (here.browser === "samsung" && !here.inside) {
        list.push(["Tap the *menu*, at the bottom right.", "lines"], ["Tap *Add page to*, then *Home screen*.", "plus"], ADD);
      } else {
        list.push(["Tap the *three dots*, beside the address.", "dotsUp"], ["Tap *Install and create shortcut*, or *Add to Home screen*.", "phone"], ["Tap *Install*.", "app"]);
      }
    } else if (here.browser === "safari") {
      list.push(["Click *File*, at the top of the screen.", "file"], ["Click *Add to Dock*.", "plus"], ["Click *Add*.", "app"]);
    } else {
      if (here.browser === "firefox") list.push(["Open this page in *Chrome* or *Edge*.", "compass"]);
      list.push(["Click the *install button*, at the right end of the address bar.", "screen"], ["Click *Install*.", "app"]);
    }
    return list;
  }
  // under the steps: the one thing that might trip you up, then what to expect
  function notes(tab, d) {
    var here = d.tab === tab ? d : {}, out = [];
    if (tab === "iphone") {
      if (here.version === 26 && !here.inside && !here.ipad) out.push("If you can already see the Share button, start with that.");
      if (!here.tab || here.inside) out.push("On an older iPhone, look for three dots or the Share button instead.");
      out.push("Install it before you play. Scores from the browser don't move into the app.");
    } else if (tab === "computer" && here.browser !== "safari") {
      out.push("No install button? Open the browser's menu and look for Install page as app.");
      if (!here.tab || here.mac) out.push("In Safari on a Mac: File, then Add to Dock.");
    }
    return out;
  }

  // ---------- drawings of the buttons ----------
  var DRAW = {
    lines: '<path d="M5 8h14M5 12h14M5 16h14"/>',
    dots: '<g class="solid"><circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/></g>',
    dotsUp: '<g class="solid"><circle cx="12" cy="6" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="18" r="1.7"/></g>',
    share: '<path d="M8.5 9.5H6v11h12v-11h-2.5M12 14.5V3.5M8.5 6.8 12 3.3l3.5 3.5"/>',
    more: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 10.5 3.7 3.7 3.7-3.7"/>',
    plus: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.3v7.400M8.3 12h7.400"/>',
    phone: '<path d="M17.5 15v4.5a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3h4M10.5 18h3M17 3v8M13.7 8 17 11.3 20.3 8"/>',
    screen: '<path d="M12 4.5H4.5A1.5 1.5 0 0 0 3 6v9.5A1.5 1.5 0 0 0 4.5 17h15a1.5 1.5 0 0 0 1.5-1.5V13M8 20.5h8M17 3v7M13.900 7.200 17 10.3l3.100-3.100"/>',
    file: '<path d="M3 5.5h18v13H3zM3 9.5h18"/><path class="solid" d="M5.5 6.8h4v1.5h-4z"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.8 8.200-2.3 5.3-5.3 2.3 2.3-5.3z"/>',
    app: '<g class="mark"><rect x="5" y="5" width="14" height="14"/><path d="M12 5l7 14H5z"/><circle cx="12" cy="14.67" r="4.33"/></g>',
  };
  function picture(name) {
    return '<svg class="in-pic' + (name === "app" ? " in-app" : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + DRAW[name] + "</svg>";
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // opts: bar and its button (on the home screen), open() (show the steps), panel, title, art
  function mount(opts) {
    var nav = root.navigator || {};
    var d = device(nav.userAgent, nav.maxTouchPoints);
    var offered = !!root.BOREDISM_APP && !(nav.standalone === true || (root.matchMedia && root.matchMedia("(display-mode: standalone)").matches));
    var ask = null; // the browser's own install question, when it has one ready
    var done = false, tab = d.tab, tabs = null, body = null;
    var TABS = [["iphone", "iPhone or iPad"], ["android", "Android"], ["computer", "Computer"]];

    function changed() { opts.bar.hidden = !offered || done || !opts.atHome(); if (body) draw(); }
    function install() {
      if (!ask) return opts.open();
      var a = ask;
      ask = null; // it can only be asked once
      a.prompt();
      if (a.userChoice) a.userChoice.then(function (c) { if (c && c.outcome !== "accepted") changed(); });
    }
    root.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); ask = e; changed(); });
    root.addEventListener("appinstalled", function () { done = true; ask = null; changed(); });
    opts.button.addEventListener("click", install);

    function build() {
      tabs = el("div", "link-sizes in-tabs");
      tabs.setAttribute("role", "group");
      tabs.setAttribute("aria-label", "Your device");
      tabs.style.setProperty("--n", TABS.length);
      TABS.forEach(function (t) {
        var b = el("button", "link-size", t[1]);
        b.type = "button";
        b.setAttribute("data-tab", t[0]);
        tabs.appendChild(b);
      });
      tabs.addEventListener("click", function (e) {
        var b = e.target.closest("[data-tab]");
        if (b) { tab = b.getAttribute("data-tab"); draw(); }
      });
      body = el("div", "in-body");
      opts.panel.appendChild(tabs);
      opts.panel.appendChild(body);
    }
    function draw() {
      opts.title.textContent = tab === "computer" ? "Put It On Your Computer." : tab === "iphone" && d.ipad ? "Put It On Your iPad." : "Put It On Your Phone.";
      opts.art.setAttribute("data-tab", tab);
      [].forEach.call(tabs.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tab") === tab)); });
      body.textContent = "";
      if (done) { body.appendChild(el("p", "in-done", "It's installed. Open Boredism from its new icon.")); return; }
      if (ask && tab === d.tab) {
        var b = el("button", "ghost-btn is-again in-now", "Install");
        b.type = "button";
        b.addEventListener("click", install);
        body.appendChild(b);
        return;
      }
      var ol = el("ol", "in-steps");
      steps(tab, d).forEach(function (s, i) {
        var li = el("li", "in-step"), p = el("p");
        li.appendChild(el("span", "in-n", String(i + 1)));
        s[0].split("*").forEach(function (t, k) { p.appendChild(k % 2 ? el("b", "", t) : document.createTextNode(t)); });
        li.appendChild(p);
        li.insertAdjacentHTML("beforeend", picture(s[1]));
        ol.appendChild(li);
      });
      body.appendChild(ol);
      notes(tab, d).forEach(function (n) { body.appendChild(el("p", "in-note", n)); });
    }
    return {
      get offered() { return offered; },
      changed: changed,
      show: function () { if (!tabs) build(); tab = d.tab; draw(); },
    };
  }

  var api = { device: device, steps: steps, notes: notes, mount: mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Install = api;
})(typeof window !== "undefined" ? window : this);
