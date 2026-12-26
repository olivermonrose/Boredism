/*
 * Boredism globe: a rotatable, zoomable 3D globe, shared by the Default
 * and Location modes. Countries are drawn on a canvas (orthographic
 * projection via d3-geo); markers, click targets and labels sit in an SVG layer on
 * top so they stay crisp and clickable.
 */
(function (root) {
  "use strict";

  var d3 = root.d3;
  var topojson = root.topojson;
  var NS = "http://www.w3.org/2000/svg";
  var RAD = Math.PI / 180;
  var MAX_ZOOM = 400;
  var FULL_NAME_ZOOM = 1.6; // full names are allowed from this zoom level up
  var FONT = "600 11.5px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  var EDGE_COS = Math.cos(74 * RAD); // markers and labels this close to the rim are hidden
  var LIGHT_BELOW = 2.5; // below this zoom, lighter outlines are drawn while the globe moves
  var SETTLE_MS = 140; // stillness before the detailed outlines come back
  var FLASH_MS = 1500;
  // Turning to an answer: a short hop takes FOCUS_MS, half a turn of the
  // globe adds FOCUS_PER_HALF_TURN_MS (so Japan after China is quick and the
  // USA after China is a slow, smooth swing).
  var FOCUS_MS = 650;
  // Small countries and islands: below SMALL_PX across on screen, a found,
  // missed, hovered or highlighted one gets a HALO_PX halo that follows its
  // own outline, so it reads as a small region instead of a speck.
  var SMALL_PX = 14;
  var HALO_PX = 4;
  var EDGE_PX = 1.6;
  var FOCUS_PER_HALF_TURN_MS = 950;
  var START = [12, 22]; // starting view: Europe, Africa and the Middle East

  // Default colours. Each can be overridden by a CSS custom property on the
  // page (--globe-ocean, --globe-land, ...), so the stylesheet owns the look.
  var COLORS = {
    ocean: "#b9dcf3",
    land: "#f8f5ec",
    neutral: "#e4e0d4",
    neutralBorder: "", // lines between neutral land (none set: the border colour)
    edge: "", // the line drawn along data.edges (none set: not drawn)
    border: "#8f9aa8",
    foundBorder: "#8f9aa8",
    found: "#8fd18a",
    missed: "#f3a3a3",
    dots: "",
    missedDots: "",
    hover: "#fff3c4",
    hoverFound: "#a6dca1",
    selected: "#ffe68a",
    select: "#1d4ed8",
    flash: "#f6e05e",
    grid: "rgba(255, 255, 255, 0.55)",
    glow: "rgba(125, 190, 255, 0.55)",
    rim: "rgba(10, 30, 70, 0.2)",
    shine: "rgba(255, 255, 255, 0.16)",
    outline: "",
  };
  function cssName(key) {
    return "--globe-" + key.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); });
  }


  var reduceMotion = !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  var measureCtx = null;
  var widthCache = {};
  function textWidth(s) {
    if (widthCache[s] !== undefined) return widthCache[s];
    if (!measureCtx) {
      measureCtx = document.createElement("canvas").getContext("2d");
      measureCtx.font = FONT;
    }
    widthCache[s] = measureCtx.measureText(s).width;
    return widthCache[s];
  }

  function vec(p) {
    var l = p[0] * RAD, f = p[1] * RAD, c = Math.cos(f);
    return [c * Math.cos(l), c * Math.sin(l), Math.sin(f)];
  }
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }
  function angle(a, b) {
    return Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  }
  function clampLat(v) {
    return Math.max(-89, Math.min(89, v));
  }
  function wrapLon(v) {
    return ((v + 540) % 360) - 180;
  }
  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }
  function easeInOut(t) {
    return 0.5 - Math.cos(Math.PI * t) / 2;
  }
  function easeOut(t) {
    return 1 - (1 - t) * (1 - t);
  }
  function hex(c) {
    var n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  // Newly found: hold the flash colour briefly, then ease to the found colour.
  function flashColor(colors, t, found) {
    var from = hex(colors.flash), to = hex(found);
    var u = t < 0.22 ? 0 : (t - 0.22) / 0.78;
    u = 1 - (1 - u) * (1 - u);
    var c = from.map(function (v, i) { return Math.round(v + (to[i] - v) * u); });
    return "rgb(" + c.join(",") + ")";
  }

  // Split every country (and neutral territory) into polygons, each with its
  // points as unit vectors and a bounding circle (centre vector, radius).
  function prep(features) {
    var polys = [];
    var byId = {};
    features.forEach(function (f) {
      var g = f.geometry;
      var list = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      list.forEach(function (coords) {
        var rings = coords.map(function (ring) {
          var n = ring.length - 1; // the last point repeats the first
          var a = new Float64Array(n * 3);
          for (var i = 0; i < n; i++) {
            var v = vec(ring[i]);
            a[i * 3] = v[0];
            a[i * 3 + 1] = v[1];
            a[i * 3 + 2] = v[2];
          }
          return a;
        });
        var outer = rings[0];
        var sx = 0, sy = 0, sz = 0, i;
        for (i = 0; i < outer.length; i += 3) {
          sx += outer[i];
          sy += outer[i + 1];
          sz += outer[i + 2];
        }
        var len = Math.hypot(sx, sy, sz) || 1;
        var c = [sx / len, sy / len, sz / len];
        var minDot = 1;
        for (i = 0; i < outer.length; i += 3) {
          minDot = Math.min(minDot, c[0] * outer[i] + c[1] * outer[i + 1] + c[2] * outer[i + 2]);
        }
        var poly = {
          id: f.id || null,
          water: !!(f.properties && f.properties.water), // a lake drawn over neutral land
          rings: rings,
          geo: { type: "Polygon", coordinates: coords },
          v: c,
          r: Math.acos(Math.max(-1, minDot)) + 1e-4,
        };
        polys.push(poly);
        if (poly.id) (byId[poly.id] = byId[poly.id] || []).push(poly);
      });
    });
    return { polys: polys, byId: byId };
  }

  // opts.lite: a light, decorative globe (menu screen): low detail only, no
  // zoom, markers or labels; it can still be spun by dragging.
  // opts.home: { lon, lat, k, span, label } where the globe starts and where
  // its reset button goes (default: the whole globe, Europe and Africa in
  // front). span: [width, height] of the area to fit, in globe radii, so the
  // zoom suits the board's shape; k is used before the board has a size.
  // data.features: { hi, lo } GeoJSON features to draw instead of data.topo
  // (features without an id are neutral land, not part of the quiz, and ones
  // with properties.water are lakes, drawn as sea over the neutral land).
  // data.edges: { hi, lo } GeoJSON lines drawn over the land in the edge
  // colour (Americanism.: the U.S.'s outline, so its filled-in states never
  // run into the blacked-out land around them).
  function GlobeView(container, data, countries, opts) {
    var self = this;
    this.lite = !!(opts && opts.lite);
    this.home = (opts && opts.home) || null;
    this.container = container;
    this.meta = data.meta;
    this.countries = countries;
    this.byId = {};
    countries.forEach(function (c) { self.byId[c.id] = c; });

    // Larger countries get first claim on full-length labels.
    this.order = countries.map(function (c) { return c.id; }).sort(function (a, b) {
      return data.meta[b].a - data.meta[a].a;
    });

    var topo = data.topo;
    var feats = data.features || {
      lo: topojson.feature(topo, topo.objects.lo).features,
      hi: this.lite ? null : topojson.feature(topo, topo.objects.hi).features,
    };
    this.lo = prep(feats.lo);
    this.hi = this.lite ? this.lo : prep(feats.hi);
    this.edges = data.edges || null;
    this.edgePath = null;
    this.labelVec = {};
    countries.forEach(function (c) { self.labelVec[c.id] = vec(data.meta[c.id].l); });
    this.grid = d3.geoGraticule10();
    this.proj = d3.geoOrthographic().clipAngle(90).precision(0.7);
    this.d3path = d3.geoPath(this.proj);

    this.state = {}; // id -> "found" | "missed"
    this.stateVersion = 0;
    this.overlayVersion = 0;
    this.flashes = {}; // id -> start time
    this.flashId = null;
    this.showLabels = true;
    this.showMarkers = true;
    this.selectable = false;
    this.selected = null;
    this.hovered = null;
    this.onSelect = null; // function(id) in Location Mode
    this.onInteract = null; // called after any pointer interaction
    this.lon = this.home ? this.home.lon : START[0];
    this.lat = this.home ? this.home.lat : START[1];
    this.k = this.home ? this.home.k || 1 : 1;
    this.anim = null;
    this.spin = null;
    this.lastMove = 0;
    this.pointersDown = 0;
    this.hiCost = Infinity; // how long a full-detail drawing takes at low zoom

    this.autoSpin = 0; // degrees per second, while nobody is touching it
    this.build();
    this.bind();
    this.readColors();
    this.resize();
    if (this.home) this.k = this.homeK();
  }

  // Pick up the globe colours from the page's CSS (call after a theme change).
  GlobeView.prototype.readColors = function () {
    var cs = getComputedStyle(this.container);
    var c = {};
    for (var k in COLORS) {
      var v = cs.getPropertyValue(cssName(k)).trim();
      c[k] = v || COLORS[k];
      if (v === "none") c[k] = "";
    }
    this.colors = c;
    // a colour scheme may give each continent (or region) its own found colour
    this.foundBy = {};
    var hues = [], conts = [];
    for (var i = 1; i <= 7; i++) hues.push(cs.getPropertyValue("--c" + i).trim());
    for (var id in this.byId) {
      var ct = this.byId[id].cont;
      if (conts.indexOf(ct) < 0) conts.push(ct);
      this.foundBy[id] = hues[conts.indexOf(ct) % 7] || c.found;
    }
    this.tiles = {};
    this.baseKey = null;
    this.schedule();
  };

  // A repeating dot screen, drawn at the canvas's real pixel density so the
  // dots stay crisp: the sea's light halftone, or the denser screen that
  // marks missed countries. Cached until the colours or density change.
  GlobeView.prototype.dotPattern = function (ctx, key) {
    var col = this.colors, dpr = this.dpr || 1;
    var spec = key === "sea"
      ? { ink: col.dots, bg: "", step: 4, r: 0.55, two: true }
      : { ink: col.missedDots, bg: col.missed, step: 3, r: 0.95, two: false };
    if (!spec.ink) return null;
    var id = key + dpr;
    var tile = this.tiles[id];
    if (!tile) {
      var n = Math.round(spec.step * dpr);
      tile = document.createElement("canvas");
      tile.width = tile.height = n;
      var t = tile.getContext("2d");
      t.scale(n / spec.step, n / spec.step);
      if (spec.bg) {
        t.fillStyle = spec.bg;
        t.fillRect(0, 0, spec.step, spec.step);
      }
      t.fillStyle = spec.ink;
      t.beginPath();
      var q = spec.step / 4;
      if (spec.two) {
        t.arc(q, q, spec.r, 0, 2 * Math.PI);
        t.moveTo(3 * q + spec.r, 3 * q);
        t.arc(3 * q, 3 * q, spec.r, 0, 2 * Math.PI);
      } else {
        t.arc(2 * q, 2 * q, spec.r, 0, 2 * Math.PI);
      }
      t.fill();
      this.tiles[id] = tile;
    }
    var pat = ctx.createPattern(tile, "repeat");
    // the context is scaled by dpr, so shrink the tile back to one tile pixel per screen pixel
    if (pat && pat.setTransform && root.DOMMatrix) pat.setTransform(new root.DOMMatrix().scale(spec.step / tile.width));
    return pat;
  };

  GlobeView.prototype.build = function () {
    var c = this.container;
    c.innerHTML = "";
    c.classList.add("globe-board");
    var stage = document.createElement("div");
    stage.className = "globe-stage";
    c.appendChild(stage);
    this.stage = stage;

    var canvas = document.createElement("canvas");
    canvas.className = "globe-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Globe");
    stage.appendChild(canvas);
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.base = document.createElement("canvas");
    this.bctx = this.base.getContext("2d");

    var svg = svgEl("svg", { class: "globe-overlay" }, stage);
    this.svg = svg;
    var ov = svgEl("g", { class: "overlay" }, svg);
    this.ringLayer = svgEl("g", { class: "rings" }, ov);
    this.markerLayer = svgEl("g", { class: "markers" }, ov);
    this.labelLayer = svgEl("g", { class: "labels" }, ov);
    this.pulse = svgEl("circle", { class: "pulse", r: 18, cx: -100, cy: -100 }, ov);
    this.pulse.style.display = "none";
    this.rings = {};
    this.markers = {};
    this.labels = {};
    this.shown = {}; // the names showing now
    for (var j = 0; j < this.countries.length; j++) {
      var cid = this.countries[j].id;
      if (this.meta[cid].t) {
        this.rings[cid] = svgEl("circle", { class: "ring", r: 7, "data-id": cid }, this.ringLayer);
      }
      this.markers[cid] = svgEl("circle", { class: "marker", r: 3.8, "data-id": cid }, this.markerLayer);
    }

    if (this.lite) {
      c.classList.add("lite");
      return;
    }
    var zc = document.createElement("div");
    zc.className = "zoom-controls";
    zc.innerHTML =
      '<button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>' +
      '<button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">&minus;</button>' +
      '<button type="button" data-z="reset"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.2-5.1M4.5 4v4.5H9"/></svg></button>';
    var resetLabel = (this.home && this.home.label) || "Show the whole globe";
    zc.lastChild.setAttribute("aria-label", resetLabel);
    zc.lastChild.setAttribute("title", resetLabel);
    c.appendChild(zc);
    this.zoomControls = zc;

    var toast = document.createElement("div");
    toast.className = "map-toast";
    toast.hidden = true;
    c.appendChild(toast);
    this.toastEl = toast;
  };

  GlobeView.prototype.bind = function () {
    var self = this;
    var stage = this.stage;

    if (this.zoomControls) this.zoomControls.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      var z = b.getAttribute("data-z");
      if (z === "in") self.zoomBy(2);
      else if (z === "out") self.zoomBy(0.5);
      else self.resetView(true);
      if (self.onInteract) self.onInteract();
    });

    if (!this.lite) stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = stage.getBoundingClientRect();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      var factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022));
      self.zoomAt(e.clientX - r.left, e.clientY - r.top, factor);
    }, { passive: false });

    var pointers = new Map();
    var drag = null;
    var pinch = null;

    function local(p) {
      var r = stage.getBoundingClientRect();
      return { x: p.x - r.left, y: p.y - r.top };
    }
    function mid() {
      var pts = Array.from(pointers.values());
      return { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2, d: dist(pts[0], pts[1]) };
    }

    stage.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      stage.setPointerCapture(e.pointerId);
      self.stopMotion();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      self.pointersDown = pointers.size;
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, target: e.target, track: [] };
      } else if (pointers.size === 2) {
        var m = mid();
        pinch = { d: m.d, k: self.k, x: m.x, y: m.y };
        drag = null;
      }
    });

    stage.addEventListener("pointermove", function (e) {
      if (!pointers.has(e.pointerId)) {
        self.hoverAt(e);
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        var m = mid();
        self.rotateBy(m.x - pinch.x, m.y - pinch.y);
        pinch.x = m.x;
        pinch.y = m.y;
        var p = local(m);
        self.zoomAt(p.x, p.y, (pinch.k * m.d) / pinch.d / self.k);
      } else if (drag) {
        if (!drag.moved && Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) {
          drag.moved = true;
          stage.classList.add("dragging");
          self.setHover(null);
        }
        if (drag.moved) {
          self.rotateBy(e.clientX - drag.lx, e.clientY - drag.ly);
          drag.lx = e.clientX;
          drag.ly = e.clientY;
          var now = performance.now();
          drag.track.push({ x: e.clientX, y: e.clientY, t: now });
          while (drag.track.length > 2 && now - drag.track[0].t > 100) drag.track.shift();
        }
      }
    });

    function end(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      self.pointersDown = pointers.size;
      if (drag && e.type === "pointerup") {
        if (!drag.moved) self.click(e, drag.target);
        else self.fling(drag.track);
      }
      if (pointers.size === 1 && pinch) {
        // Lifting one finger of a pinch carries on as a drag with the other.
        var rest = Array.from(pointers.values())[0];
        drag = { x: rest.x, y: rest.y, lx: rest.x, ly: rest.y, moved: true, target: null, track: [] };
      }
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        drag = null;
        stage.classList.remove("dragging");
        self.schedule();
        if (self.onInteract) self.onInteract();
      }
    }
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
    stage.addEventListener("pointerleave", function () { self.setHover(null); });

    if (root.ResizeObserver) {
      new ResizeObserver(function () { self.resize(); }).observe(this.container);
    } else {
      root.addEventListener("resize", function () { self.resize(); });
    }
  };

  // ---------- view ----------

  GlobeView.prototype.R = function () {
    return this.fitR * this.k;
  };
  GlobeView.prototype.scale = GlobeView.prototype.R;

  GlobeView.prototype.resize = function () {
    var r = this.stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var atHome = this.home && this.fitR && Math.abs(this.k - this.homeK()) < 1e-6; // still the old size's home view
    this.cw = r.width;
    this.ch = r.height;
    this.dpr = Math.min(2, root.devicePixelRatio || 1);
    var W = Math.round(this.cw * this.dpr), H = Math.round(this.ch * this.dpr);
    this.canvas.width = this.base.width = W;
    this.canvas.height = this.base.height = H;
    this.fitR = Math.max(60, Math.min(this.cw, this.ch) / 2 - 22);
    if (atHome) this.k = this.homeK();
    this.svg.setAttribute("width", this.cw);
    this.svg.setAttribute("height", this.ch);
    this.proj.clipExtent([[-4, -4], [this.cw + 4, this.ch + 4]]);
    this.baseKey = this.overlayKey = null;
    this.schedule();
  };

  GlobeView.prototype.applyView = function () {
    var R = this.R();
    this.proj.rotate([-this.lon, -this.lat]).scale(R).translate([this.cw / 2, this.ch / 2]);
    this.centre = vec([this.lon, this.lat]);
    // East and north at the centre of the view: screen x and (upside-down) y.
    var l = this.lon * RAD, f = this.lat * RAD;
    this.east = [-Math.sin(l), Math.cos(l), 0];
    this.north = [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)];
    var hd = Math.hypot(this.cw, this.ch) / 2;
    this.viewAngle = R > hd ? Math.asin(hd / R) : Math.PI / 2;
  };

  // 0: out of view, 1: wholly on the near side, 2: crosses the rim.
  GlobeView.prototype.visibility = function (p) {
    var a = angle(this.centre, p.v);
    if (a - p.r > this.viewAngle + 0.01) return 0;
    return a + p.r < Math.PI / 2 - 0.002 ? 1 : 2;
  };

  // Add a polygon's outline to a path (canvas context or Path2D), projecting
  // it ourselves: much faster than a general projection pipeline. Points
  // closer than a pixel to the last one, and runs of points that stay beyond
  // one edge of the screen, are skipped since they can't change the image.
  // Points on the far side are pushed out to the rim, which is exact enough
  // for any polygon smaller than a hemisphere (all of ours but one).
  GlobeView.prototype.trace = function (path, poly, vis) {
    if (vis === 2 && poly.r > Math.PI / 4) {
      this.d3path.context(path)(poly.geo);
      return;
    }
    var R = this.R(), cx = this.cw / 2, cy = this.ch / 2;
    var e = this.east, n = this.north, c = this.centre;
    var ex = e[0], ey = e[1], nx = n[0], ny = n[1], nz = n[2], cxv = c[0], cyv = c[1], czv = c[2];
    var x0 = -40, y0 = -40, x1 = this.cw + 40, y1 = this.ch + 40;
    var clampRim = vis === 2;
    for (var r = 0; r < poly.rings.length; r++) {
      var a = poly.rings[r];
      var len = a.length;
      var lx = 0, ly = 0, run = 0, px = 0, py = 0, pending = false;
      for (var i = 0; i < len; i += 3) {
        var vx = a[i], vy = a[i + 1], vz = a[i + 2];
        var x = vx * ex + vy * ey;
        var y = vx * nx + vy * ny + vz * nz;
        if (clampRim && vx * cxv + vy * cyv + vz * czv < 0) {
          var m = Math.hypot(x, y);
          if (m < 1e-9) continue;
          x /= m;
          y /= m;
        }
        x = cx + R * x;
        y = cy - R * y;
        var code = (x < x0 ? 1 : 0) | (x > x1 ? 2 : 0) | (y < y0 ? 4 : 0) | (y > y1 ? 8 : 0);
        if (i === 0) {
          path.moveTo(x, y);
          lx = x;
          ly = y;
          run = code;
          continue;
        }
        if (run & code) {
          // still beyond the same edge as the last drawn point
          run &= code;
          px = x;
          py = y;
          pending = true;
          continue;
        }
        if (pending) {
          path.lineTo(px, py);
          pending = false;
          lx = px;
          ly = py;
        }
        if (Math.abs(x - lx) + Math.abs(y - ly) < 0.7 && i < len - 3) {
          run = code;
          continue;
        }
        path.lineTo(x, y);
        lx = x;
        ly = y;
        run = code;
      }
      if (pending) path.lineTo(px, py);
      path.closePath();
    }
  };

  GlobeView.prototype.moved = function () {
    this.lastMove = performance.now();
    this.schedule();
  };

  // Drag: turn the globe so the ground under the pointer follows it.
  GlobeView.prototype.rotateBy = function (dx, dy) {
    if (!dx && !dy) return;
    var R = this.R();
    this.lat = clampLat(this.lat + dy / R / RAD);
    this.lon = wrapLon(this.lon - dx / R / RAD / Math.max(0.3, Math.cos(this.lat * RAD)));
    this.moved();
  };

  // Where the view must go so the point under (px, py) stays put at zoom k1.
  GlobeView.prototype.viewAfterZoom = function (px, py, k1) {
    this.applyView();
    var dx = px - this.cw / 2, dy = py - this.ch / 2;
    var R = this.R();
    var p = dx * dx + dy * dy < R * R * 0.995 ? this.proj.invert([px, py]) : null;
    if (!p) return [this.lon, this.lat];
    var c0 = [this.lon, this.lat];
    var th = d3.geoDistance(p, c0);
    if (th < 1e-9) return c0;
    var th1 = Math.asin(Math.min(1, (Math.sin(th) * this.k) / k1));
    var c1 = d3.geoInterpolate(p, c0)(th1 / th);
    c1 = [wrapLon(c1[0]), clampLat(c1[1])];
    // That's close; nudge the centre until the point is exactly under the pointer.
    var proj = this.proj.scale(this.fitR * k1);
    for (var i = 0; i < 5; i++) {
      var q = proj.rotate([-c1[0], -c1[1]])(p);
      var ex = q[0] - px, ey = q[1] - py;
      if (Math.abs(ex) + Math.abs(ey) < 0.05) break;
      var n = proj.invert([this.cw / 2 + ex, this.ch / 2 + ey]);
      if (!n || !isFinite(n[0]) || !isFinite(n[1])) break;
      c1 = [wrapLon(n[0]), clampLat(n[1])];
    }
    this.applyView();
    return c1;
  };

  GlobeView.prototype.zoomAt = function (px, py, factor) {
    var k1 = Math.max(1, Math.min(MAX_ZOOM, this.k * factor));
    if (k1 === this.k) return;
    var c = this.viewAfterZoom(px, py, k1);
    this.anim = null;
    this.spin = null;
    this.lon = c[0];
    this.lat = c[1];
    this.k = k1;
    this.moved();
  };

  GlobeView.prototype.zoomBy = function (factor) {
    var k1 = Math.max(1, Math.min(MAX_ZOOM, this.k * factor));
    this.flyTo(this.lon, this.lat, k1, 240);
  };

  // The zoom of the home view: enough to fit its span on the board.
  var HOME_PAD = 18;
  GlobeView.prototype.homeK = function () {
    var h = this.home;
    if (!h) return 1;
    if (!h.span || !this.cw) return h.k || 1;
    var k = Math.min((this.cw - 2 * HOME_PAD) / (h.span[0] * this.fitR), (this.ch - 2 * HOME_PAD) / (h.span[1] * this.fitR));
    return Math.max(1, Math.min(h.k || MAX_ZOOM, k));
  };

  GlobeView.prototype.resetView = function (animate) {
    if (this.home) this.flyTo(this.home.lon, this.home.lat, this.homeK(), animate ? 520 : 0, true);
    else this.flyTo(this.lon, clampLat(this.lat * 0.5 + 10), 1, animate ? 380 : 0, true);
  };

  // Turn the globe to centre (lon, lat) at zoom k: a spin around the axis
  // plus a tilt, so north stays up the whole way. With dip, long trips zoom
  // out a little on the way and back in at the end.
  GlobeView.prototype.flyTo = function (lon, lat, k, ms, dip) {
    var wasMoving = !!(this.anim || this.spin);
    this.spin = null;
    if (!ms || reduceMotion || !this.cw) {
      this.anim = null;
      this.lon = wrapLon(lon);
      this.lat = clampLat(lat);
      this.k = k;
      this.moved();
      return;
    }
    this.applyView();
    var kMid = Math.min(this.k, k);
    if (dip) {
      var travel = d3.geoDistance([this.lon, this.lat], [lon, lat]);
      if (travel > this.viewAngle) kMid = Math.max(1, kMid * Math.min(1, (this.viewAngle * 1.4) / travel));
    }
    this.anim = {
      t0: performance.now(),
      ms: ms,
      lon0: this.lon,
      lat0: this.lat,
      dLon: wrapLon(lon - this.lon),
      dLat: clampLat(lat) - this.lat,
      k0: this.k,
      k1: k,
      kMid: kMid,
      // already moving: carry on smoothly instead of starting from rest
      ease: wasMoving ? easeOut : easeInOut,
    };
    this.schedule();
  };

  GlobeView.prototype.stepAnim = function (now) {
    var a = this.anim;
    var t = Math.max(0, Math.min(1, (now - a.t0) / a.ms));
    var e = a.ease(t);
    this.lon = wrapLon(a.lon0 + a.dLon * e);
    this.lat = clampLat(a.lat0 + a.dLat * e);
    var lk = Math.log(a.k0) + (Math.log(a.k1) - Math.log(a.k0)) * e;
    var dip = Math.log(a.kMid) - Math.min(Math.log(a.k0), Math.log(a.k1));
    this.k = Math.exp(lk + dip * Math.sin(Math.PI * e));
    this.lastMove = now;
    if (t >= 1) {
      this.lon = wrapLon(a.lon0 + a.dLon);
      this.lat = clampLat(a.lat0 + a.dLat);
      this.k = a.k1;
      this.anim = null;
      return false;
    }
    return true;
  };

  // After a correct answer, turn the globe so a country is in the middle,
  // keeping the zoom the player chose: the answer in Default Mode, the next
  // highlighted country in Location Mode.
  GlobeView.prototype.focus = function (id) {
    if (this.pointersDown) return;
    var l = this.meta[id].l;
    var k = this.anim ? this.anim.k1 : this.k;
    var dLon = wrapLon(l[0] - this.lon), dLat = l[1] - this.lat;
    var arc = Math.min(180, Math.hypot(dLon * Math.cos(((this.lat + l[1]) / 2) * RAD), dLat));
    this.flyTo(l[0], l[1], k, FOCUS_MS + FOCUS_PER_HALF_TURN_MS * (arc / 180));
  };

  GlobeView.prototype.fling = function (track) {
    if (reduceMotion || track.length < 2) return;
    var a = track[0], b = track[track.length - 1];
    var dt = b.t - a.t;
    if (dt <= 0 || performance.now() - b.t > 60) return;
    var vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < 0.3) return;
    this.spin = { vx: vx, vy: vy, t: performance.now() };
    this.schedule();
  };

  GlobeView.prototype.stepSpin = function (now) {
    var s = this.spin;
    var dt = Math.min(40, now - s.t);
    s.t = now;
    this.rotateBy(s.vx * dt, s.vy * dt);
    var f = Math.exp(-dt / 280);
    s.vx *= f;
    s.vy *= f;
    if (Math.hypot(s.vx, s.vy) < 0.02) {
      this.spin = null;
      return false;
    }
    return true;
  };

  GlobeView.prototype.stopMotion = function () {
    this.anim = null;
    this.spin = null;
  };

  // Turn the globe (keeping the zoom) so a country is comfortably in view.
  // ---------- drawing ----------

  GlobeView.prototype.schedule = function () {
    if (this.raf) return;
    var self = this;
    this.raf = requestAnimationFrame(function (now) {
      self.raf = null;
      self.frame(now);
    });
  };

  GlobeView.prototype.frame = function (now) {
    if (!this.cw) return;
    var more = false;
    if (this.anim) more = this.stepAnim(now) || more;
    if (this.spin) more = this.stepSpin(now) || more;
    if (this.autoSpin && !this.anim && !this.spin && !this.pointersDown && !reduceMotion && this.cw) {
      var dt = this.lastSpinAt ? Math.min(50, now - this.lastSpinAt) : 0;
      this.lon = wrapLon(this.lon + (this.autoSpin * dt) / 1000);
      more = true;
    }
    this.lastSpinAt = now;
    var moving = more || this.pointersDown > 0 || now - this.lastMove < SETTLE_MS;
    // Full detail while moving too if this device draws it quickly enough.
    var detailed = !moving || this.k >= LIGHT_BELOW || this.hiCost < 12;
    this.applyView();
    var view = [this.lon, this.lat, this.k, this.cw, this.ch].join();
    var key = view + "|" + detailed + "|" + this.stateVersion;
    if (key !== this.baseKey) {
      var t0 = performance.now();
      this.drawBase(detailed);
      if (detailed && this.k < LIGHT_BELOW) {
        var cost = performance.now() - t0;
        this.hiCost = this.hiCost === Infinity ? cost : this.hiCost * 0.7 + cost * 0.3;
      }
      this.baseKey = key;
      this.detailed = detailed;
    }
    var okey = view + "|" + this.overlayVersion;
    if (okey !== this.overlayKey) {
      this.renderOverlay();
      this.overlayKey = okey;
    }
    if (this.composite(now)) more = true;
    this.container.classList.toggle("zoomed", this.k > 1.01);
    if (more) this.schedule();
    else if (!detailed) {
      var self = this;
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(function () { self.schedule(); }, SETTLE_MS);
    }
  };

  // Ocean, grid, every country in its current colour, and borders.
  GlobeView.prototype.drawBase = function (detailed) {
    var ctx = this.bctx;
    var col = this.colors;
    var w = this.cw, h = this.ch, R = this.R(), cx = w / 2, cy = h / 2;
    var hd = Math.hypot(w, h) / 2;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (R < hd && col.glow) {
      // a soft atmosphere around the rim
      var glow = ctx.createRadialGradient(cx, cy, R * 0.985, cx, cy, R * 1.08);
      glow.addColorStop(0, col.glow);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.08, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = col.ocean;
    ctx.beginPath();
    if (R < hd) ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    else ctx.rect(0, 0, w, h);
    ctx.fill();
    var sea = this.dotPattern(ctx, "sea");
    if (sea) {
      ctx.fillStyle = sea;
      ctx.fill();
    }

    if (col.grid) {
      ctx.beginPath();
      this.d3path.context(ctx)(this.grid);
      ctx.strokeStyle = col.grid;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    var polys = (detailed ? this.hi : this.lo).polys;
    // drawn in this order: neutral land, lakes over it, then the quiz's own
    var groups = { neutral: new Path2D(), water: new Path2D(), land: new Path2D(), missed: new Path2D() };
    for (var i = 0; i < polys.length; i++) {
      var p = polys[i];
      var vis = this.visibility(p);
      if (!vis) continue;
      var st = p.id ? this.state[p.id] || "land" : p.water ? "water" : "neutral";
      if (st === "found") {
        var fc = this.foundBy[p.id];
        st = "found:" + fc;
        if (!groups[st]) groups[st] = new Path2D();
      }
      this.trace(groups[st], p, vis);
    }
    ctx.lineWidth = 0.6;
    ctx.lineJoin = "round";
    var missedFill = this.dotPattern(ctx, "missed");
    for (var g in groups) {
      ctx.fillStyle = g === "missed" && missedFill ? missedFill : g === "water" ? col.ocean : g.slice(0, 6) === "found:" ? g.slice(6) : col[g];
      ctx.fill(groups[g]);
      if (g === "water" && sea) {
        ctx.fillStyle = sea;
        ctx.fill(groups[g]);
      }
    }
    for (var b in groups) {
      if (b === "water") continue;
      // Location Mode: no lines between places not found yet, so their shapes
      // can't be hunted for; each one's outline comes in as it's found
      if (this.hideBorders && (b === "land" || b === "neutral")) continue;
      ctx.strokeStyle = b.slice(0, 6) === "found:" ? col.foundBorder : b === "neutral" && col.neutralBorder ? col.neutralBorder : col.border;
      ctx.stroke(groups[b]);
    }
    this.edgePath = null;
    if (this.edges && col.edge) {
      this.edgePath = new Path2D();
      this.d3path.context(this.edgePath)(detailed || this.lite ? this.edges.hi || this.edges.lo : this.edges.lo);
      this.strokeEdge(ctx);
    }
    for (var id in this.state) {
      if (!this.isSmall(id)) continue;
      var sp = this.countryPath(id, detailed);
      if (!sp) continue;
      var found = this.state[id] === "found";
      haloFill(ctx, sp, found ? this.foundBy[id] : missedFill || col.missed, found ? col.foundBorder : col.border);
    }
  };

  GlobeView.prototype.strokeEdge = function (ctx) {
    ctx.strokeStyle = this.colors.edge;
    ctx.lineWidth = EDGE_PX;
    ctx.lineJoin = "round";
    ctx.stroke(this.edgePath);
  };

  // Is this one of the tiny countries, and too small on screen to see?
  GlobeView.prototype.isSmall = function (id) {
    var m = this.meta[id];
    return !!(m && m.t && m.s * RAD * this.R() < SMALL_PX);
  };

  // Fill a small country with a halo around its own shape: an outer edge in
  // `edge` (if any), then the halo and the shape itself in `fill`.
  function haloFill(ctx, path, fill, edge, extra) {
    ctx.lineJoin = "round";
    ctx.lineCap = "round"; // so even a sub-pixel island leaves a round mark
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = HALO_PX + (extra || 1.4);
      ctx.stroke(path);
    }
    ctx.strokeStyle = fill;
    ctx.lineWidth = HALO_PX;
    ctx.stroke(path);
    ctx.fillStyle = fill;
    ctx.fill(path);
  }

  // One country's outline as a Path2D (null if it's out of view).
  GlobeView.prototype.countryPath = function (id, detailed) {
    if (detailed === undefined) detailed = this.detailed;
    var list = (detailed ? this.hi : this.lo).byId[id];
    if (!list) return null;
    var path = null;
    for (var i = 0; i < list.length; i++) {
      var vis = this.visibility(list[i]);
      if (!vis) continue;
      path = path || new Path2D();
      this.trace(path, list[i], vis);
    }
    return path;
  };

  // Base image plus what changes between frames: hover, flashes, selection.
  // Returns true while a flash is still animating.
  GlobeView.prototype.composite = function (now) {
    var ctx = this.ctx;
    var self = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.lineJoin = "round";
    var paths = {};
    function outline(id) {
      if (!(id in paths)) paths[id] = self.countryPath(id);
      return paths[id];
    }
    var col = this.colors;
    var covered = false; // painted over part of the edge line
    function paint(id, fill, border) {
      var p = outline(id);
      if (!p) return;
      if (self.isSmall(id)) return haloFill(ctx, p, fill, border || col.border);
      covered = true;
      ctx.fillStyle = fill;
      ctx.fill(p);
      ctx.strokeStyle = border || col.border;
      ctx.lineWidth = 0.6;
      ctx.stroke(p);
    }

    var flashing = false;
    if (this.hovered && this.hovered !== this.selected && !this.flashes[this.hovered] && !(this.hideBorders && this.state[this.hovered] !== "found")) {
      paint(this.hovered, this.state[this.hovered] === "found" ? col.hoverFound : col.hover);
    }
    for (var id in this.flashes) {
      var t = Math.max(0, (now - this.flashes[id]) / FLASH_MS);
      if (t >= 1) {
        delete this.flashes[id];
        continue;
      }
      flashing = true;
      if (id !== this.selected) paint(id, flashColor(col, t, this.foundBy[id]), col.foundBorder);
    }
    var selSmall = this.selected && this.isSmall(this.selected);
    if (this.selected) {
      if (selSmall && outline(this.selected)) haloFill(ctx, outline(this.selected), col.selected, col.select, 5);
      else paint(this.selected, col.selected);
    }

    if (covered && this.edgePath) this.strokeEdge(ctx);
    this.shade(ctx);

    var sel = this.selected && !selSmall && outline(this.selected);
    if (sel) {
      ctx.strokeStyle = col.select;
      ctx.lineWidth = 3;
      ctx.stroke(sel);
    }
    return flashing;
  };

  // A darker rim and soft light from the upper left make it read as a
  // sphere; an optional fine outline draws its edge.
  GlobeView.prototype.shade = function (ctx) {
    var col = this.colors;
    var R = this.R(), cx = this.cw / 2, cy = this.ch / 2;
    if (R > Math.hypot(this.cw, this.ch)) return;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    if (col.rim) {
      var rim = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
      rim.addColorStop(0, "rgba(0, 0, 0, 0)");
      rim.addColorStop(1, col.rim);
      ctx.fillStyle = rim;
      ctx.fill();
    }
    if (col.shine) {
      var hl = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, 0, cx - R * 0.38, cy - R * 0.42, R * 0.9);
      hl.addColorStop(0, col.shine);
      hl.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = hl;
      ctx.fill();
    }
    if (col.outline) {
      ctx.strokeStyle = col.outline;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  };

  GlobeView.prototype.renderOverlay = function () {
    var cw = this.cw, ch = this.ch, R = this.R();
    var pad = 60;
    var visible = {};
    for (var i = 0; i < this.countries.length; i++) {
      var id = this.countries[i].id;
      var m = this.meta[id];
      var on = false, sx = 0, sy = 0;
      if (dot(this.centre, this.labelVec[id]) > EDGE_COS) {
        var p = this.proj(m.l);
        sx = p[0];
        sy = p[1];
        on = sx > -pad && sx < cw + pad && sy > -pad && sy < ch + pad;
      }
      visible[id] = on ? [sx, sy] : null;
      var st = this.state[id];

      var ring = this.rings[id];
      if (ring) {
        if (on && m.s * RAD * R < SMALL_PX) {
          ring.setAttribute("cx", sx.toFixed(1));
          ring.setAttribute("cy", sy.toFixed(1));
          ring.setAttribute("class", "ring" + (st ? " " + st : "") + (this.selected === id ? " selected" : "") +
            (this.flashId === id ? " flash" : ""));
          ring.style.display = "";
        } else ring.style.display = "none";
      }

      var mk = this.markers[id];
      mk.classList.toggle("selected", this.selected === id);
      if (on && !st && (this.showMarkers || this.selected === id)) {
        mk.setAttribute("cx", sx.toFixed(1));
        mk.setAttribute("cy", sy.toFixed(1));
        mk.style.display = "";
      } else mk.style.display = "none";
    }

    // A pulsing ring makes the selected country easy to spot at any zoom.
    if (this.selected && visible[this.selected]) {
      this.pulse.setAttribute("cx", visible[this.selected][0].toFixed(1));
      this.pulse.setAttribute("cy", visible[this.selected][1].toFixed(1));
      this.pulse.style.display = "";
    } else this.pulse.style.display = "none";

    this.renderLabels(visible);
  };

  GlobeView.prototype.renderLabels = function (visible) {
    var layer = this.labelLayer;
    var self = this;
    var items = [];
    if (this.showLabels) {
      for (var i = 0; i < this.order.length; i++) {
        var id = this.order[i];
        var st = this.state[id];
        if (!st || !visible[id]) continue;
        var c = this.byId[id];
        var full = c.name;
        var short = c.short || c.name;
        items.push({
          id: id, st: st, x: visible[id][0], y: visible[id][1],
          full: full, short: short,
          wS: textWidth(short) + (st === "missed" ? 10 : 4),
          wF: textWidth(full) + (st === "missed" ? 10 : 4),
          useFull: full === short,
        });
      }
    }
    var H = 16;
    function box(it, full) {
      var w = full ? it.wF : it.wS;
      return [it.x - w / 2, it.y - H / 2, it.x + w / 2, it.y + H / 2];
    }
    function hit(a, b) {
      return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    }
    // Names never sit on top of each other. The latest answer and the picked
    // place come first, then answers, then whatever was already showing (so
    // nothing flickers as the globe turns), then the bigger places. The rest
    // step in as you zoom.
    var GAP = 3;
    function rank(it) {
      return (it.id === self.selected || it.id === self.flashId ? 1e6 : 0) + (it.st === "found" ? 1e4 : 0) +
        (self.shown[it.id] ? 60 : 0) + Math.min(50, self.meta[it.id].s || 0);
    }
    items.forEach(function (it) { it.rank = rank(it); });
    var placed = [], culled = [];
    items.slice().sort(function (a, b) { return b.rank - a.rank; }).forEach(function (it) {
      var bx = box(it, false);
      var wide = [bx[0] - GAP, bx[1] + 1, bx[2] + GAP, bx[3] - 1];
      if (placed.some(function (p) { return hit(wide, p); })) culled.push(it);
      else { placed.push(bx); it.on = true; }
    });
    this.shown = {};
    items = items.filter(function (it) { if (it.on) self.shown[it.id] = true; return it.on; });
    // Full names only when zoomed in and the longer label touches nothing.
    if (this.k >= FULL_NAME_ZOOM && items.length) {
      var boxes = items.map(function (it) { return box(it, it.useFull); });
      for (var a = 0; a < items.length; a++) {
        if (items[a].useFull) continue;
        var fb = box(items[a], true);
        var clear = true;
        for (var b = 0; b < items.length && clear; b++) {
          if (b !== a && hit(fb, boxes[b])) clear = false;
        }
        if (clear) {
          items[a].useFull = true;
          boxes[a] = fb;
        }
      }
    }

    var seen = {};
    items.forEach(function (it) {
      seen[it.id] = true;
      var g = self.labels[it.id];
      if (!g) {
        g = svgEl("g", { class: "label" }, layer);
        g._rect = svgEl("rect", { rx: 3, ry: 3, height: H }, g);
        g._text = svgEl("text", { "text-anchor": "middle", dy: "0.35em" }, g);
        self.labels[it.id] = g;
      }
      var text = it.useFull ? it.full : it.short;
      var w = it.useFull ? it.wF : it.wS;
      if (g._text.textContent !== text) g._text.textContent = text;
      g.setAttribute("class", "label " + it.st + (it.id === self.flashId ? " fresh" : ""));
      g.setAttribute("transform", "translate(" + it.x.toFixed(1) + "," + it.y.toFixed(1) + ")");
      g._rect.setAttribute("x", (-w / 2).toFixed(1));
      g._rect.setAttribute("y", -H / 2);
      g._rect.setAttribute("width", w.toFixed(1));
      g.style.display = "";
    });
    // names that lost their place fade out where they are
    culled.forEach(function (it) {
      var g = self.labels[it.id];
      if (!g || g.style.display === "none") return;
      seen[it.id] = true;
      g.setAttribute("class", "label " + it.st + " off");
      g.setAttribute("transform", "translate(" + it.x.toFixed(1) + "," + it.y.toFixed(1) + ")");
    });
    for (var lid in this.labels) {
      if (!seen[lid]) this.labels[lid].style.display = "none";
    }
  };

  // ---------- picking ----------

  GlobeView.prototype.idFromTarget = function (target) {
    if (!target || !target.getAttribute) return null;
    var id = target.getAttribute("data-id");
    return id && this.byId[id] ? id : null;
  };

  // The country under a point on screen, or null for ocean, space and
  // territories that aren't one of the 197.
  GlobeView.prototype.pickAt = function (x, y) {
    this.applyView();
    var dx = x - this.cw / 2, dy = y - this.ch / 2, R = this.R();
    if (dx * dx + dy * dy > R * R) return null;
    var p = this.proj.invert([x, y]);
    if (!p) return null;
    var pv = vec(p);
    var polys = this.hi.polys;
    var best = null, bestR = Infinity;
    for (var i = 0; i < polys.length; i++) {
      var q = polys[i];
      if (!q.id || q.r >= bestR || angle(pv, q.v) > q.r) continue;
      if (d3.geoContains(q.geo, p)) {
        best = q.id;
        bestR = q.r;
      }
    }
    return best;
  };

  GlobeView.prototype.pointIn = function (e) {
    var r = this.stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  GlobeView.prototype.hoverAt = function (e) {
    if (!this.selectable) return;
    var self = this;
    this.hoverEvent = { target: e.target, p: this.pointIn(e) };
    if (this.hoverRaf) return;
    this.hoverRaf = requestAnimationFrame(function () {
      self.hoverRaf = null;
      var h = self.hoverEvent;
      self.setHover(self.idFromTarget(h.target) || self.pickAt(h.p[0], h.p[1]));
    });
  };

  GlobeView.prototype.setHover = function (id) {
    if (this.hovered === id) return;
    this.hovered = id;
    this.stage.style.cursor = id ? "pointer" : "";
    this.schedule();
  };

  GlobeView.prototype.click = function (e, target) {
    if (!this.selectable) return;
    var p = this.pointIn(e);
    var id = this.idFromTarget(target) || this.pickAt(p[0], p[1]);
    if (this.onSelect) this.onSelect(id);
  };

  // ---------- game state ----------

  GlobeView.prototype.select = function (id) {
    this.selected = id || null;
    this.overlayVersion++;
    this.schedule();
  };

  GlobeView.prototype.setSelectable = function (on) {
    this.selectable = !!on;
    this.container.classList.toggle("selectable", this.selectable);
    if (!on) {
      this.select(null);
      this.setHover(null);
    }
  };

  GlobeView.prototype.setState = function (id, st) {
    if (st) this.state[id] = st;
    else delete this.state[id];
    this.stateVersion++;
    this.overlayVersion++;
    this.schedule();
  };

  // A newly found country flashes, then settles, so each answer gets a
  // moment of feedback (like Blind's slots).
  GlobeView.prototype.reveal = function (id) {
    if (!reduceMotion) this.flashes[id] = performance.now();
    this.flashId = id;
    this.setState(id, "found");
  };

  // A run picked up again: its answers, without the flashes.
  GlobeView.prototype.restore = function (ids) { this.setAll(ids, "found"); };
  GlobeView.prototype.revealMissed = function (ids) { this.setAll(ids, "missed"); };
  GlobeView.prototype.setAll = function (ids, st) {
    ids.forEach(function (id) { this.state[id] = st; }, this);
    this.stateVersion++;
    this.overlayVersion++;
    this.schedule();
  };

  GlobeView.prototype.reset = function () {
    this.state = {};
    this.flashes = {};
    this.flashId = null;
    this.stateVersion++;
    this.overlayVersion++;
    this.select(null);
    this.setHover(null);
    this.hideToast();
    this.stopMotion();
    this.lon = this.home ? this.home.lon : START[0];
    this.lat = this.home ? this.home.lat : START[1];
    this.k = this.homeK();
    this.schedule();
  };

  GlobeView.prototype.setShowLabels = function (on) {
    this.showLabels = on;
    this.overlayVersion++;
    this.schedule();
  };

  GlobeView.prototype.setHideBorders = function (on) {
    if (this.hideBorders === !!on) return;
    this.hideBorders = !!on;
    this.stateVersion++;
    this.overlayVersion++;
    this.schedule();
  };

  GlobeView.prototype.setShowMarkers = function (on) {
    this.showMarkers = on;
    this.overlayVersion++;
    this.schedule();
  };

  GlobeView.prototype.toast = function (text, ms) {
    var t = this.toastEl;
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    var self = this;
    this.toastTimer = setTimeout(function () { self.hideToast(); }, ms || 1800);
  };

  GlobeView.prototype.hideToast = function () {
    clearTimeout(this.toastTimer);
    this.toastEl.hidden = true;
  };

  root.GeoGlobeView = GlobeView;
})(window);
