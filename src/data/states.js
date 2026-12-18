/*
 * Americanism state list: the 50 U.S. states.
 *
 * Fields (the same as the country list, so every mode works with either)
 *   id      USPS postal code
 *   name    full name (Blind Mode, and map labels when zoomed in)
 *   short   map label when zoomed out (the postal code)
 *   cont    region (Blind Mode's review buttons): the Census regions, except
 *           that South is the 11 states that seceded (Oliver's call); DE and
 *           MD count as Northeast, KY and WV as Midwest, OK as West
 *   alt     extra accepted answers. Postal codes are not accepted: "ma",
 *           "mi", "ne" and others are the start of other states' names.
 *   fips    Census FIPS code (matches the map data)
 */
(function (root) {
  var STATES = [
    { id: "AL", fips: "01", name: "Alabama", cont: "South" },
    { id: "AK", fips: "02", name: "Alaska", cont: "West" },
    { id: "AZ", fips: "04", name: "Arizona", cont: "West" },
    { id: "AR", fips: "05", name: "Arkansas", cont: "South" },
    { id: "CA", fips: "06", name: "California", cont: "West" },
    { id: "CO", fips: "08", name: "Colorado", cont: "West" },
    { id: "CT", fips: "09", name: "Connecticut", cont: "Northeast" },
    { id: "DE", fips: "10", name: "Delaware", cont: "Northeast" },
    { id: "FL", fips: "12", name: "Florida", cont: "South" },
    { id: "GA", fips: "13", name: "Georgia", cont: "South" },
    { id: "HI", fips: "15", name: "Hawaii", cont: "West", alt: ["hawai'i"] },
    { id: "ID", fips: "16", name: "Idaho", cont: "West" },
    { id: "IL", fips: "17", name: "Illinois", cont: "Midwest" },
    { id: "IN", fips: "18", name: "Indiana", cont: "Midwest" },
    { id: "IA", fips: "19", name: "Iowa", cont: "Midwest" },
    { id: "KS", fips: "20", name: "Kansas", cont: "Midwest" },
    { id: "KY", fips: "21", name: "Kentucky", cont: "Midwest" },
    { id: "LA", fips: "22", name: "Louisiana", cont: "South" },
    { id: "ME", fips: "23", name: "Maine", cont: "Northeast" },
    { id: "MD", fips: "24", name: "Maryland", cont: "Northeast" },
    { id: "MA", fips: "25", name: "Massachusetts", cont: "Northeast" },
    { id: "MI", fips: "26", name: "Michigan", cont: "Midwest" },
    { id: "MN", fips: "27", name: "Minnesota", cont: "Midwest" },
    { id: "MS", fips: "28", name: "Mississippi", cont: "South" },
    { id: "MO", fips: "29", name: "Missouri", cont: "Midwest" },
    { id: "MT", fips: "30", name: "Montana", cont: "West" },
    { id: "NE", fips: "31", name: "Nebraska", cont: "Midwest" },
    { id: "NV", fips: "32", name: "Nevada", cont: "West" },
    { id: "NH", fips: "33", name: "New Hampshire", cont: "Northeast" },
    { id: "NJ", fips: "34", name: "New Jersey", cont: "Northeast" },
    { id: "NM", fips: "35", name: "New Mexico", cont: "West" },
    { id: "NY", fips: "36", name: "New York", cont: "Northeast" },
    { id: "NC", fips: "37", name: "North Carolina", cont: "South" },
    { id: "ND", fips: "38", name: "North Dakota", cont: "Midwest" },
    { id: "OH", fips: "39", name: "Ohio", cont: "Midwest" },
    { id: "OK", fips: "40", name: "Oklahoma", cont: "West" },
    { id: "OR", fips: "41", name: "Oregon", cont: "West" },
    { id: "PA", fips: "42", name: "Pennsylvania", cont: "Northeast" },
    { id: "RI", fips: "44", name: "Rhode Island", cont: "Northeast" },
    { id: "SC", fips: "45", name: "South Carolina", cont: "South" },
    { id: "SD", fips: "46", name: "South Dakota", cont: "Midwest" },
    { id: "TN", fips: "47", name: "Tennessee", cont: "South" },
    { id: "TX", fips: "48", name: "Texas", cont: "South" },
    { id: "UT", fips: "49", name: "Utah", cont: "West" },
    { id: "VT", fips: "50", name: "Vermont", cont: "Northeast" },
    { id: "VA", fips: "51", name: "Virginia", cont: "South" },
    { id: "WA", fips: "53", name: "Washington", cont: "West", alt: ["washington state"] },
    { id: "WV", fips: "54", name: "West Virginia", cont: "Midwest" },
    { id: "WI", fips: "55", name: "Wisconsin", cont: "Midwest" },
    { id: "WY", fips: "56", name: "Wyoming", cont: "West" }
  ];
  STATES.forEach(function (s) { s.short = s.id; });

  if (typeof module !== "undefined" && module.exports) module.exports = STATES;
  else root.GEO_STATES = STATES;
})(typeof window !== "undefined" ? window : this);
