/*
 * Boredism list view: Blind Mode. Alphabetical columns of blank slots (six
 * for the countries); each answer appears in its own slot. After a game, a
 * row of buttons, one per group (continents, or the states' regions), greys
 * out one group's slots for review.
 */
(function (root) {
  "use strict";

  var COLUMNS = 6;
  var CONTINENTS = ["Africa", "Asia", "Europe", "North America", "Oceania", "South America"];

  function sortKey(name) {
    return name.replace(/^The /, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  // opts.groups: the review buttons' groups, matched against each item's
  // `cont` (default: the continents); opts.columns (default 6);
  // opts.groupsLabel: what the row of buttons is called, for screen readers.
  function ListView(container, countries, opts) {
    opts = opts || {};
    this.container = container;
    this.columns = opts.columns || COLUMNS;
    this.groups = opts.groups || CONTINENTS;
    this.groupsLabel = opts.groupsLabel || "Highlight a continent";
    this.slots = {};
    this.sorted = countries.slice().sort(function (a, b) {
      var ka = sortKey(a.name), kb = sortKey(b.name);
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    this.build();
  }

  ListView.prototype.build = function () {
    var per = Math.ceil(this.sorted.length / this.columns); // 33, 33, 33, 33, 33, 32
    this.container.innerHTML = "";
    var grid = document.createElement("div");
    grid.className = "list-grid";
    grid.style.setProperty("--cols", this.columns);
    for (var col = 0; col < this.columns; col++) {
      var colEl = document.createElement("ol");
      colEl.className = "list-col";
      colEl.start = col * per + 1;
      var slice = this.sorted.slice(col * per, (col + 1) * per);
      for (var i = 0; i < slice.length; i++) {
        var li = document.createElement("li");
        li.className = "slot";
        li.setAttribute("data-id", slice[i].id);
        li.innerHTML = '<span class="slot-text"></span>';
        colEl.appendChild(li);
        this.slots[slice[i].id] = li;
      }
      grid.appendChild(colEl);
    }
    this.container.appendChild(grid);
    this.byId = {};
    var self = this;
    this.sorted.forEach(function (c) { self.byId[c.id] = c; });

    // Review after a game: pick a continent to grey out its slots.
    var bar = document.createElement("div");
    bar.className = "continent-filter";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", this.groupsLabel);
    bar.hidden = true;
    this.contButtons = {};
    this.groups.forEach(function (name) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-cont", name);
      b.setAttribute("aria-pressed", "false");
      b.innerHTML = '<span class="cf-name"></span><span class="cf-count"></span>';
      b.firstChild.textContent = name;
      bar.appendChild(b);
      self.contButtons[name] = b;
    });
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-cont]");
      if (!b) return;
      var name = b.getAttribute("data-cont");
      self.highlight(self.highlighted === name ? null : name);
    });
    this.container.appendChild(bar);
    this.filterBar = bar;
    this.highlighted = null;
  };

  // Show the group buttons, each with how many of its answers were found.
  ListView.prototype.showFilter = function (found) {
    var self = this;
    this.groups.forEach(function (name) {
      var all = self.sorted.filter(function (c) { return c.cont === name; });
      var got = all.filter(function (c) { return found.has(c.id); }).length;
      self.contButtons[name].lastChild.textContent = got + "/" + all.length;
    });
    this.filterBar.hidden = false;
  };

  // Grey out one continent's slots (null clears). Found and missed slots keep
  // their own look on top of the grey.
  ListView.prototype.highlight = function (name) {
    this.highlighted = name || null;
    for (var id in this.slots) {
      this.slots[id].classList.toggle("cont-hi", !!name && this.byId[id].cont === name);
    }
    for (var n in this.contButtons) {
      this.contButtons[n].setAttribute("aria-pressed", String(n === name));
    }
  };

  ListView.prototype.columnSizes = function () {
    return Array.prototype.map.call(this.container.querySelectorAll(".list-col"), function (c) {
      return c.children.length;
    });
  };

  ListView.prototype.write = function (id, cls) {
    var li = this.slots[id], name = this.byId[id].name;
    li.firstChild.textContent = name;
    li.title = name;
    li.classList.toggle("long", name.length > 24);
    li.classList.add(cls);
    return li;
  };

  // A run picked up again: its answers, without the flashes.
  ListView.prototype.restore = function (ids) {
    ids.forEach(function (id) { this.write(id, "found"); }, this);
  };

  ListView.prototype.reveal = function (id) {
    var li = this.write(id, "found");
    if (this.lastFlash) this.lastFlash.classList.remove("flash");
    // restart the animation even if this slot flashed before
    void li.offsetWidth;
    li.classList.add("flash");
    this.lastFlash = li;
  };

  ListView.prototype.revealMissed = function (ids) {
    ids.forEach(function (id) { this.write(id, "missed"); }, this);
  };

  ListView.prototype.reset = function () {
    for (var id in this.slots) {
      var li = this.slots[id];
      li.className = "slot";
      li.removeAttribute("title");
      li.firstChild.textContent = "";
    }
    this.lastFlash = null;
    this.highlight(null);
    this.filterBar.hidden = true;
  };

  root.GeoListView = ListView;
})(window);
