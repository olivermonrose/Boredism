/*
 * Geographism list view: the no-map mode. Six alphabetical columns of
 * blank slots; each found country appears in its own slot.
 */
(function (root) {
  "use strict";

  var COLUMNS = 6;

  function sortKey(name) {
    return name.replace(/^The /, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function ListView(container, countries) {
    this.container = container;
    this.slots = {};
    this.sorted = countries.slice().sort(function (a, b) {
      var ka = sortKey(a.name), kb = sortKey(b.name);
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    this.build();
  }

  ListView.prototype.build = function () {
    var per = Math.ceil(this.sorted.length / COLUMNS); // 33, 33, 33, 33, 33, 32
    this.container.innerHTML = "";
    var grid = document.createElement("div");
    grid.className = "list-grid";
    for (var col = 0; col < COLUMNS; col++) {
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
  };

  ListView.prototype.columnSizes = function () {
    return Array.prototype.map.call(this.container.querySelectorAll(".list-col"), function (c) {
      return c.children.length;
    });
  };

  ListView.prototype.reveal = function (id) {
    var li = this.slots[id];
    li.firstChild.textContent = this.byId[id].name;
    li.title = this.byId[id].name;
    li.classList.toggle("long", this.byId[id].name.length > 24);
    li.classList.add("found");
    if (this.lastFlash) this.lastFlash.classList.remove("flash");
    // restart the animation even if this slot flashed before
    void li.offsetWidth;
    li.classList.add("flash");
    this.lastFlash = li;
  };

  ListView.prototype.revealMissed = function (ids) {
    var self = this;
    ids.forEach(function (id) {
      var li = self.slots[id];
      li.firstChild.textContent = self.byId[id].name;
      li.title = self.byId[id].name;
      li.classList.toggle("long", self.byId[id].name.length > 24);
      li.classList.add("missed");
    });
  };

  ListView.prototype.reset = function () {
    for (var id in this.slots) {
      var li = this.slots[id];
      li.className = "slot";
      li.removeAttribute("title");
      li.firstChild.textContent = "";
    }
    this.lastFlash = null;
  };

  root.GeoListView = ListView;
})(window);
