// The Geographism. world map: a flat, round map of the world centred on the
// North Pole, out to 60°S (an azimuthal equidistant projection, the kind on
// the UN flag), drawn in the same e-paper look as the globe.
//
// The same drawing can bend into Globeism's orthographic globe: `t` 0 is the
// flat map and 1 is the globe, and anything in between is a blend of the two
// projections. That is how the map curls up into the globe (and back).
// It can also black out the world apart from the 50 states, as Americanism.'s
// globe does, so the map can turn into that globe too.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GeoWorldMap = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var RAD = Math.PI / 180;
  var FLAT_REACH = 150; // degrees from the pole the flat map shows (to 60°S)
  var FLAT_LON = 12; // the meridian that points straight down on the flat map

  // A blend of the two projections, each scaled so its edge is at radius 1.
  function blend(t) {
    var k = 1 / (FLAT_REACH * RAD);
    return function (x, y) {
      var a = d3.geoAzimuthalEquidistantRaw(x, y);
      var b = d3.geoOrthographicRaw(x, y);
      return [a[0] * k * (1 - t) + b[0] * t, a[1] * k * (1 - t) + b[1] * t];
    };
  }

  function rgb(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  // a colour partway to another (both #rrggbb)
  function mix(a, b, t) {
    var x = rgb(a), y = rgb(b);
    return "rgb(" + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t); }).join() + ")";
  }

  // Colours come from the page's CSS, the same ones the globe uses.
  var KEYS = { ocean: "--globe-ocean", dots: "--globe-dots", land: "--globe-land", neutral: "--globe-neutral",
    border: "--globe-border", outline: "--globe-outline", found: "--globe-found" };

  // states: optional, the 50 states' outlines (src/data/usgeo.js) for the
  // blacked-out world.
  function WorldMap(data, states) {
    var feats = topojson.feature(data.topo, data.topo.objects.lo).features;
    this.land = { type: "FeatureCollection", features: feats.filter(function (f) { return f.id; }) };
    this.neutral = { type: "FeatureCollection", features: feats.filter(function (f) { return !f.id; }) };
    if (states) {
      var st = states.topo;
      // everything but the U.S., which the states replace
      this.others = { type: "FeatureCollection", features: feats.filter(function (f) { return f.id !== "USA"; }) };
      this.states = topojson.feature(st, st.objects.lo);
      this.lakes = topojson.feature(st, st.objects.lakesLo);
    }
    this.grid = d3.geoGraticule().step([30, 30]).extentMinor([[-180, -60], [180, 90]])();
    this.mutate = d3.geoProjectionMutator(blend);
    this.proj = this.mutate(0).precision(0);
    this.path = d3.geoPath(this.proj);
    this.tiles = {};
    this.colors = {};
  }

  WorldMap.FLAT_LON = FLAT_LON;

  WorldMap.prototype.readColors = function (el) {
    var cs = getComputedStyle(el || document.documentElement);
    for (var k in KEYS) {
      var v = cs.getPropertyValue(KEYS[k]).trim();
      this.colors[k] = v === "none" ? "" : v;
    }
    this.tiles = {};
  };

  // The sea's dot screen, drawn at the canvas's real pixel density.
  WorldMap.prototype.seaDots = function (ctx, dpr) {
    var ink = this.colors.dots;
    if (!ink) return null;
    var step = 4, n = Math.round(step * dpr);
    var tile = this.tiles[dpr];
    if (!tile) {
      tile = this.tiles[dpr] = document.createElement("canvas");
      tile.width = tile.height = n;
      var t = tile.getContext("2d");
      t.scale(n / step, n / step);
      t.fillStyle = ink;
      t.beginPath();
      t.arc(1, 1, 0.55, 0, 2 * Math.PI);
      t.arc(3, 3, 0.55, 0, 2 * Math.PI);
      t.fill();
    }
    var pat = ctx.createPattern(tile, "repeat");
    if (pat.setTransform && typeof DOMMatrix !== "undefined") pat.setTransform(new DOMMatrix().scale(step / tile.width));
    return pat;
  };

  // Draw the map (or the globe, or a blend) into ctx, whose transform is
  // already set to CSS pixels.
  //   v.cx, v.cy, v.r: centre and radius of the disc on screen
  //   v.t: 0 flat map ... 1 globe
  //   v.lon, v.lat: the point in the middle (the flat map: FLAT_LON, 90)
  //   v.land: 0..1 how far the land has developed in (default 1)
  //   v.grid: 0..1 the graticule's strength (default 1 - t)
  //   v.outline: width of the edge line (default 1.6)
  //   v.us: 0..1 how far the world apart from the states has blacked out
  //   v.clip: { x, y, w, h } only draw inside this box (optional)
  WorldMap.prototype.render = function (ctx, v, dpr) {
    var col = this.colors;
    var t = Math.max(0, Math.min(1, v.t || 0));
    var clip = FLAT_REACH + (90 - FLAT_REACH) * t;
    // keep the disc the same size all the way through the blend
    var edge = (1 - t) * (clip / FLAT_REACH) + t * Math.sin(clip * RAD);
    this.mutate(t);
    this.proj.clipAngle(clip).rotate([-v.lon, -v.lat]).scale(v.r / edge).translate([v.cx, v.cy]);
    var path = this.path.context(ctx);
    var land = v.land === undefined ? 1 : v.land;
    var grid = v.grid === undefined ? 1 - t : v.grid;
    var us = this.states ? Math.max(0, Math.min(1, v.us || 0)) : 0;

    if (v.clip) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.clip.x, v.clip.y, v.clip.w, v.clip.h);
      ctx.clip();
    }
    ctx.beginPath();
    ctx.arc(v.cx, v.cy, v.r, 0, 2 * Math.PI);
    ctx.fillStyle = col.ocean;
    ctx.fill();
    var dots = this.seaDots(ctx, dpr || 1);
    if (dots) {
      ctx.fillStyle = dots;
      ctx.fill();
    }
    ctx.lineJoin = "round";
    if (grid > 0) {
      ctx.globalAlpha = grid * 0.5;
      ctx.beginPath();
      path(this.grid);
      ctx.strokeStyle = col.border;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (land > 0) {
      ctx.globalAlpha = land;
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = col.border;
      if (us > 0) {
        // the world apart from the states goes to solid ink: each colour
        // moves towards the ink in a single pass (no double drawing)
        ctx.beginPath();
        path(this.neutral);
        ctx.fillStyle = mix(col.neutral, col.found, us);
        ctx.strokeStyle = mix(col.border, col.found, us);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        path(this.others);
        ctx.fillStyle = mix(col.land, col.found, us);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        path(this.lakes);
        ctx.fillStyle = col.ocean;
        ctx.fill();
        if (dots) {
          ctx.fillStyle = dots;
          ctx.fill();
        }
        ctx.beginPath();
        path(this.states);
        ctx.fillStyle = col.land;
        ctx.strokeStyle = col.border;
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        path(this.neutral);
        ctx.fillStyle = col.neutral;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        path(this.land);
        ctx.fillStyle = col.land;
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(v.cx, v.cy, v.r, 0, 2 * Math.PI);
    ctx.strokeStyle = col.outline;
    ctx.lineWidth = v.outline === undefined ? 1.6 : v.outline;
    ctx.stroke();
    if (v.clip) ctx.restore();
  };

  // Size a canvas to its box at the screen's pixel density; returns the
  // context (in CSS pixels) and the box size.
  WorldMap.fit = function (canvas) {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    return { ctx: ctx, w: r.width, h: r.height, dpr: dpr };
  };

  return WorldMap;
});
