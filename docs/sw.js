/* Keeps Boredism working offline. The page itself is asked for fresh each
   time, so a new version shows up the next time it's opened; with no
   connection (or a slow one) the kept copy opens instead. Everything else
   is kept until a new version replaces it. */
var CACHE = "boredism-f828abb466";
var SHELL = ["./","manifest.webmanifest","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png"];
var FLAGS = "data/flags.js?v=283faf63fa";
var SLOW_MS = 3000;

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    var old = keys.filter(function (k) { return k.indexOf("boredism-") === 0 && k !== CACHE; });
    // the flags are big and rarely change: carry them over rather than fetch them again
    return caches.open(CACHE).then(function (c) {
      return c.match(FLAGS).then(function (had) { return had || caches.match(FLAGS).then(function (r) { return r && c.put(FLAGS, r); }); });
    }).then(function () { return Promise.all(old.map(function (k) { return caches.delete(k); })); });
  }).then(function () { return self.clients.claim(); }));
});

function keep(request, response) {
  if (response && response.ok) {
    var copy = response.clone();
    caches.open(CACHE).then(function (c) { c.put(request, copy); });
  }
  return response;
}

self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  if (r.mode === "navigate") {
    var fresh = fetch(r).then(function (res) { return keep("./", res); });
    var slow = new Promise(function (ok) { setTimeout(ok, SLOW_MS); }).then(function () { return caches.match("./"); });
    e.respondWith(Promise.race([fresh, slow.then(function (res) { return res || fresh; })]).catch(function () { return caches.match("./"); }));
    return;
  }
  e.respondWith(caches.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { return keep(r, res); }); }));
});
