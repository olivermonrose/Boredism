/*
 * Geographism map view: a zoomable, high-detail vector world map.
 * Shared by the World Map and Click & Name modes.
 */
(function (root) {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var MAX_ZOOM = 300;
  var FONT = "600 11.5px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  var FULL_NAME_ZOOM = 3; // full names are allowed from this zoom level up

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

  function MapView(container, map, countries) {
    this.container = container;
    this.map = map;
    this.countries = countries;
    this.byId = {};
    var self = this;
    countries.forEach(function (c) { self.byId[c.id] = c; });

    // Larger countries get first claim on full-length labels.
    this.order = countries.map(function (c) { return c.id; }).sort(function (a, b) {
      return map.countries[b].area - map.countries[a].area;
    });

    this.state = {}; // id -> "found" | "missed"
    this.showLabels = true;
    this.showMarkers = true;
    this.selectable = false;
    this.selected = null;
    this.onSelect = null; // function(id) in Click & Name mode
    this.onInteract = null; // called after any pointer interaction
    this.k = 1;
    this.tx = 0;
    this.ty = 0;

    container.style.aspectRatio = map.width + " / " + map.height;
    this.build();
    this.bind();
    this.resize();
  }

  MapView.prototype.build = function () {
    var m = this.map;
    this.container.innerHTML = "";
    var svg = svgEl("svg", { class: "geo-map", role: "img", "aria-label": "World map" }, this.container);
    this.svg = svg;
    var vp = svgEl("g", { class: "viewport" }, svg);
    this.viewport = vp;
    svgEl("path", { class: "sphere", d: m.sphere }, vp);
    svgEl("path", { class: "neutral", d: m.neutral, "vector-effect": "non-scaling-stroke" }, vp);
    var g = svgEl("g", { class: "countries" }, vp);
    this.paths = {};
    for (var i = 0; i < this.countries.length; i++) {
      var id = this.countries[i].id;
      this.paths[id] = svgEl("path", {
        class: "country",
        d: m.countries[id].d,
        "data-id": id,
        "vector-effect": "non-scaling-stroke",
      }, g);
    }
    this.selection = svgEl("path", { class: "selection", d: "", "vector-effect": "non-scaling-stroke" }, vp);

    var ov = svgEl("g", { class: "overlay" }, svg);
    this.ringLayer = svgEl("g", { class: "rings" }, ov);
    this.markerLayer = svgEl("g", { class: "markers" }, ov);
    this.labelLayer = svgEl("g", { class: "labels" }, ov);
    this.pulse = svgEl("circle", { class: "pulse", r: 18, cx: -100, cy: -100 }, ov);
    this.pulse.style.display = "none";
    this.rings = {};
    this.markers = {};
    this.labels = {};
    for (var j = 0; j < this.countries.length; j++) {
      var cid = this.countries[j].id;
      if (m.countries[cid].tiny) {
        this.rings[cid] = svgEl("circle", { class: "ring", r: 7, "data-id": cid }, this.ringLayer);
      }
      this.markers[cid] = svgEl("circle", { class: "marker", r: 4.6, "data-id": cid }, this.markerLayer);
    }

    var zc = document.createElement("div");
    zc.className = "zoom-controls";
    zc.innerHTML =
      '<button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>' +
      '<button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">&minus;</button>' +
      '<button type="button" data-z="reset" aria-label="Show whole map" title="Show whole map">&#8634;</button>';
    this.container.appendChild(zc);
    this.zoomControls = zc;

    var toast = document.createElement("div");
    toast.className = "map-toast";
    toast.hidden = true;
    this.container.appendChild(toast);
    this.toastEl = toast;
  };

  MapView.prototype.bind = function () {
    var self = this;
    var svg = this.svg;

    this.zoomControls.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      var z = b.getAttribute("data-z");
      if (z === "in") self.zoomAt(self.cw / 2, self.ch / 2, 2, true);
      else if (z === "out") self.zoomAt(self.cw / 2, self.ch / 2, 0.5, true);
      else self.resetView(true);
      if (self.onInteract) self.onInteract();
    });

    svg.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      var factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022));
      self.zoomAt(e.clientX - r.left, e.clientY - r.top, factor);
    }, { passive: false });

    var pointers = new Map();
    var drag = null;
    var pinch = null;

    svg.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      svg.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, tx: self.tx, ty: self.ty, moved: false, target: e.target };
      } else if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        pinch = { d: dist(pts[0], pts[1]), k: self.k };
        drag = null;
      }
    });

    svg.addEventListener("pointermove", function (e) {
      if (!pointers.has(e.pointerId)) {
        self.hover(e);
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var r = svg.getBoundingClientRect();
        var cx = (pts[0].x + pts[1].x) / 2 - r.left;
        var cy = (pts[0].y + pts[1].y) / 2 - r.top;
        var target = pinch.k * dist(pts[0], pts[1]) / pinch.d;
        self.zoomAt(cx, cy, target / self.k);
      } else if (drag) {
        var dx = e.clientX - drag.x;
        var dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) {
          drag.moved = true;
          svg.classList.add("dragging");
        }
        if (drag.moved) {
          self.tx = drag.tx + dx;
          self.ty = drag.ty + dy;
          self.clamp();
          self.schedule();
        }
      }
    });

    function end(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (drag && !drag.moved && e.type === "pointerup") self.click(drag.target);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        drag = null;
        svg.classList.remove("dragging");
        if (self.onInteract) self.onInteract();
      }
    }
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    svg.addEventListener("pointerleave", function () { self.setHover(null); });

    if (root.ResizeObserver) {
      new ResizeObserver(function () { self.resize(); }).observe(this.container);
    } else {
      root.addEventListener("resize", function () { self.resize(); });
    }
  };

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }

  MapView.prototype.idAt = function (target) {
    if (!target || !target.getAttribute) return null;
    var id = target.getAttribute("data-id");
    return id && this.byId[id] ? id : null;
  };

  MapView.prototype.hover = function (e) {
    if (!this.selectable) return;
    this.setHover(this.idAt(e.target));
  };

  MapView.prototype.setHover = function (id) {
    if (this.hovered === id) return;
    if (this.hovered && this.paths[this.hovered]) this.paths[this.hovered].classList.remove("hover");
    this.hovered = id;
    if (id) this.paths[id].classList.add("hover");
    this.svg.style.cursor = id ? "pointer" : "";
  };

  MapView.prototype.click = function (target) {
    if (!this.selectable) return;
    var id = this.idAt(target);
    if (this.onSelect) this.onSelect(id);
  };

  MapView.prototype.select = function (id) {
    if (this.selected && this.rings[this.selected]) this.rings[this.selected].classList.remove("selected");
    if (this.selected && this.paths[this.selected]) this.paths[this.selected].classList.remove("selected");
    this.selected = id || null;
    this.selection.setAttribute("d", id ? this.map.countries[id].d : "");
    if (id) {
      this.paths[id].classList.add("selected");
      if (this.rings[id]) this.rings[id].classList.add("selected");
      // Keep the outline above everything else.
      this.viewport.appendChild(this.selection);
    }
    this.schedule();
  };

  MapView.prototype.setSelectable = function (on) {
    this.selectable = !!on;
    this.container.classList.toggle("selectable", this.selectable);
    if (!on) {
      this.select(null);
      this.setHover(null);
    }
  };

  MapView.prototype.resize = function () {
    var r = this.container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var first = !this.cw;
    var oldFit = this.fit;
    this.cw = r.width;
    this.ch = r.height;
    this.fit = Math.min(this.cw / this.map.width, this.ch / this.map.height);
    this.svg.setAttribute("width", this.cw);
    this.svg.setAttribute("height", this.ch);
    if (first || !oldFit) this.resetView();
    else {
      // keep the same centre point when the window changes size
      this.clamp();
      this.schedule();
    }
  };

  MapView.prototype.scale = function () {
    return this.fit * this.k;
  };

  MapView.prototype.resetView = function (animate) {
    this.animateTo(1, (this.cw - this.map.width * this.fit) / 2, (this.ch - this.map.height * this.fit) / 2, animate);
  };

  MapView.prototype.clamp = function () {
    var s = this.scale();
    var w = this.map.width * s;
    var h = this.map.height * s;
    if (w <= this.cw) this.tx = (this.cw - w) / 2;
    else this.tx = Math.min(0, Math.max(this.cw - w, this.tx));
    if (h <= this.ch) this.ty = (this.ch - h) / 2;
    else this.ty = Math.min(0, Math.max(this.ch - h, this.ty));
  };

  MapView.prototype.zoomAt = function (px, py, factor, animate) {
    var s = this.scale();
    var mx = (px - this.tx) / s;
    var my = (py - this.ty) / s;
    var k = Math.max(1, Math.min(MAX_ZOOM, this.k * factor));
    var s2 = this.fit * k;
    this.animateTo(k, px - mx * s2, py - my * s2, animate);
  };

  MapView.prototype.animateTo = function (k, tx, ty, animate) {
    var self = this;
    if (this.anim) cancelAnimationFrame(this.anim);
    if (!animate) {
      this.k = k;
      this.tx = tx;
      this.ty = ty;
      this.clamp();
      this.schedule();
      return;
    }
    var k0 = this.k, tx0 = this.tx, ty0 = this.ty;
    // clamp the destination first so the animation ends where it should
    this.k = k; this.tx = tx; this.ty = ty; this.clamp();
    var k1 = this.k, tx1 = this.tx, ty1 = this.ty;
    this.k = k0; this.tx = tx0; this.ty = ty0;
    var t0 = performance.now();
    var dur = 220;
    function step(now) {
      var t = Math.min(1, (now - t0) / dur);
      var e = t * (2 - t);
      // interpolate zoom geometrically so it feels even
      self.k = k0 * Math.pow(k1 / k0, e);
      var s0 = self.fit * k0, s1 = self.fit * k1, s = self.fit * self.k;
      // keep the map point at the screen centre moving smoothly
      var cx0 = (self.cw / 2 - tx0) / s0, cy0 = (self.ch / 2 - ty0) / s0;
      var cx1 = (self.cw / 2 - tx1) / s1, cy1 = (self.ch / 2 - ty1) / s1;
      var cx = cx0 + (cx1 - cx0) * e, cy = cy0 + (cy1 - cy0) * e;
      self.tx = self.cw / 2 - cx * s;
      self.ty = self.ch / 2 - cy * s;
      if (t >= 1) { self.k = k1; self.tx = tx1; self.ty = ty1; }
      self.render();
      if (t < 1) self.anim = requestAnimationFrame(step);
      else self.anim = null;
    }
    this.anim = requestAnimationFrame(step);
  };

  MapView.prototype.schedule = function () {
    var self = this;
    if (this.pending) return;
    this.pending = requestAnimationFrame(function () {
      self.pending = null;
      self.render();
    });
  };

  MapView.prototype.render = function () {
    var s = this.scale();
    this.viewport.setAttribute("transform", "translate(" + this.tx + "," + this.ty + ") scale(" + s + ")");
    this.container.classList.toggle("zoomed", this.k > 1.01);
    this.renderOverlay(s);
  };

  MapView.prototype.renderOverlay = function (s) {
    var m = this.map;
    var cw = this.cw, ch = this.ch;
    var pad = 60;
    var visible = {};
    var i, id, c, sx, sy;

    // Rings around tiny countries and markers on unfound countries
    for (i = 0; i < this.countries.length; i++) {
      id = this.countries[i].id;
      c = m.countries[id];
      sx = c.lx * s + this.tx;
      sy = c.ly * s + this.ty;
      var onScreen = sx > -pad && sx < cw + pad && sy > -pad && sy < ch + pad;
      visible[id] = onScreen ? [sx, sy] : null;
      var st = this.state[id];

      var ring = this.rings[id];
      if (ring) {
        var mainSize = Math.max(c.main[2] - c.main[0], c.main[3] - c.main[1]) * s;
        var showRing = onScreen && mainSize < 14;
        if (showRing) {
          ring.setAttribute("cx", sx.toFixed(1));
          ring.setAttribute("cy", sy.toFixed(1));
          ring.setAttribute("class", "ring" + (st ? " " + st : "") + (this.selected === id ? " selected" : "") +
            (this.flashId === id ? " flash" : ""));
          ring.style.display = "";
        } else ring.style.display = "none";
      }

      var mk = this.markers[id];
      mk.classList.toggle("selected", this.selected === id);
      if (onScreen && !st && (this.showMarkers || this.selected === id)) {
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

    this.renderLabels(s, visible);
  };

  // Pan (keeping the zoom) so a country's marker is comfortably on screen.
  MapView.prototype.panTo = function (id, animate) {
    var c = this.map.countries[id];
    var s = this.scale();
    var sx = c.lx * s + this.tx;
    var sy = c.ly * s + this.ty;
    var mx = Math.min(80, this.cw * 0.15);
    var my = Math.min(60, this.ch * 0.15);
    if (sx >= mx && sx <= this.cw - mx && sy >= my && sy <= this.ch - my) return;
    this.animateTo(this.k, this.cw / 2 - c.lx * s, this.ch / 2 - c.ly * s, animate);
  };

  MapView.prototype.renderLabels = function (s, visible) {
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
        var wS = textWidth(short) + (st === "missed" ? 10 : 4);
        var wF = textWidth(full) + (st === "missed" ? 10 : 4);
        items.push({
          id: id, st: st, x: visible[id][0], y: visible[id][1],
          full: full, short: short, wS: wS, wF: wF, useFull: full === short,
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

    // Reuse label nodes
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
    for (var lid in this.labels) {
      if (!seen[lid]) this.labels[lid].style.display = "none";
    }
  };

  MapView.prototype.setState = function (id, st) {
    if (st) this.state[id] = st;
    else delete this.state[id];
    var p = this.paths[id];
    p.classList.toggle("found", st === "found");
    p.classList.toggle("missed", st === "missed");
    this.schedule();
  };

  // A newly found country flashes yellow, then settles to green, so each
  // answer gets a moment of feedback (like the No Map slots).
  MapView.prototype.reveal = function (id) {
    if (this.flashId && this.paths[this.flashId]) this.paths[this.flashId].classList.remove("flash");
    this.flashId = id;
    this.paths[id].classList.add("flash");
    this.setState(id, "found");
  };

  MapView.prototype.revealMissed = function (ids) {
    var self = this;
    ids.forEach(function (id) { self.setState(id, "missed"); });
  };

  MapView.prototype.reset = function () {
    var self = this;
    if (this.flashId && this.paths[this.flashId]) this.paths[this.flashId].classList.remove("flash");
    this.flashId = null;
    Object.keys(this.state).forEach(function (id) { self.setState(id, null); });
    this.select(null);
    this.hideToast();
    this.resetView();
  };

  MapView.prototype.setShowLabels = function (on) {
    this.showLabels = on;
    this.schedule();
  };

  MapView.prototype.setShowMarkers = function (on) {
    this.showMarkers = on;
    this.schedule();
  };

  MapView.prototype.toast = function (text, ms) {
    var t = this.toastEl;
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    var self = this;
    this.toastTimer = setTimeout(function () { self.hideToast(); }, ms || 1800);
  };

  MapView.prototype.hideToast = function () {
    clearTimeout(this.toastTimer);
    this.toastEl.hidden = true;
  };

  root.GeoMapView = MapView;
})(window);
