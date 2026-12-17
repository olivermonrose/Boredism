/*
 * Geographism answer engine.
 *
 * Turns typed text into a country id. Matching rules (from testing the
 * classic map quiz):
 *   - case does not matter
 *   - spaces at the start and end are ignored
 *   - punctuation is ignored ("u.s.a.", "iceland!", "cote divoire")
 *   - a hyphen counts as a space or as nothing ("guinea bissau", "guineabissau")
 *   - an apostrophe counts as nothing or as a space ("cote divoire", "cote d ivoire")
 *   - "&" counts as "and"
 *   - a leading "the" is optional
 *   - accents are optional on both sides ("sao tome", "méxico")
 *   - spaces inside words still matter ("s p a i n" is wrong)
 */
(function (root) {
  "use strict";

  var APOS = /['\u2018\u2019\u02bc`\u00b4]/g;
  var HYPHEN = /[-\u2010\u2011\u2012\u2013\u2014_\/]/g;

  function fold(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  // apos / hyphen: what to replace apostrophes and hyphens with ("" or " ")
  function normalizeWith(s, apos, hyphen) {
    s = fold(String(s).toLowerCase());
    s = s.replace(/&/g, " and ");
    s = s.replace(APOS, apos);
    s = s.replace(HYPHEN, hyphen);
    s = s.replace(/[^a-z0-9 ]/g, "");
    s = s.replace(/\s+/g, " ").trim();
    s = s.replace(/^the /, "");
    return s;
  }

  // How typed input is normalized.
  function normalize(s) {
    return normalizeWith(s, "", " ");
  }

  // Every normalized form a stored answer can be typed as.
  function variants(answer) {
    var out = {};
    ["", " "].forEach(function (apos) {
      ["", " "].forEach(function (hyphen) {
        var v = normalizeWith(answer, apos, hyphen);
        if (v) out[v] = true;
      });
    });
    return Object.keys(out);
  }

  function acceptedAnswers(country) {
    return [country.name].concat(country.alt || []);
  }

  function Matcher(countries) {
    this.countries = countries;
    this.byId = {};
    this.index = new Map(); // variant -> id
    this.variantsById = {};
    this.all = []; // [variant, id]
    var self = this;
    countries.forEach(function (c) {
      self.byId[c.id] = c;
      var vs = {};
      acceptedAnswers(c).forEach(function (a) {
        variants(a).forEach(function (v) { vs[v] = true; });
      });
      self.variantsById[c.id] = Object.keys(vs);
      self.variantsById[c.id].forEach(function (v) {
        if (self.index.has(v) && self.index.get(v) !== c.id) {
          throw new Error("Answer '" + v + "' is used by " + self.index.get(v) + " and " + c.id);
        }
        self.index.set(v, c.id);
        self.all.push([v, c.id]);
      });
    });
  }

  // Returns { id, delay } when the input names a country that is not found
  // yet, otherwise null. `delay` is true when the text is also the start of
  // another unfound country's name (uk / ukraine, niger / nigeria), so the
  // game should wait briefly in case the player is still typing.
  Matcher.prototype.match = function (input, found) {
    var n = normalize(input);
    if (!n) return null;
    var id = this.index.get(n);
    if (!id || (found && found.has(id))) return null;
    var delay = false;
    for (var i = 0; i < this.all.length; i++) {
      var v = this.all[i][0];
      var other = this.all[i][1];
      if (other === id || (found && found.has(other))) continue;
      if (v.length > n.length && v.lastIndexOf(n, 0) === 0) {
        delay = true;
        break;
      }
    }
    return { id: id, delay: delay };
  };

  // True when the input is one of the names of this specific country.
  Matcher.prototype.matchesCountry = function (input, id) {
    var n = normalize(input);
    return !!n && this.index.get(n) === id;
  };

  var api = {
    normalize: normalize,
    variants: variants,
    Matcher: Matcher,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GeoAnswers = api;
})(typeof window !== "undefined" ? window : this);
