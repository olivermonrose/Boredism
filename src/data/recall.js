/*
 * Recallism.: the lists you name from memory (js/recall.js).
 *
 * Each set: id, name, minutes (the default time), and items in order.
 *   key   what typing fills in: every item with the same key fills at once
 *         (Presidents: the last name, so "Adams" fills both Adamses)
 *   say   accepted answers for that key besides the key itself
 */
(function (root) {
  var P = [
    ["George Washington", "washington"], ["John Adams", "adams"], ["Thomas Jefferson", "jefferson"], ["James Madison", "madison"],
    ["James Monroe", "monroe"], ["John Quincy Adams", "adams"], ["Andrew Jackson", "jackson"], ["Martin Van Buren", "van buren"],
    ["William Henry Harrison", "harrison"], ["John Tyler", "tyler"], ["James K. Polk", "polk"], ["Zachary Taylor", "taylor"],
    ["Millard Fillmore", "fillmore"], ["Franklin Pierce", "pierce"], ["James Buchanan", "buchanan"], ["Abraham Lincoln", "lincoln"],
    ["Andrew Johnson", "johnson"], ["Ulysses S. Grant", "grant"], ["Rutherford B. Hayes", "hayes"], ["James A. Garfield", "garfield"],
    ["Chester A. Arthur", "arthur"], ["Grover Cleveland", "cleveland"], ["Benjamin Harrison", "harrison"], ["Grover Cleveland", "cleveland"],
    ["William McKinley", "mckinley"], ["Theodore Roosevelt", "roosevelt"], ["William Howard Taft", "taft"], ["Woodrow Wilson", "wilson"],
    ["Warren G. Harding", "harding"], ["Calvin Coolidge", "coolidge"], ["Herbert Hoover", "hoover"], ["Franklin D. Roosevelt", "roosevelt"],
    ["Harry S. Truman", "truman"], ["Dwight D. Eisenhower", "eisenhower"], ["John F. Kennedy", "kennedy"], ["Lyndon B. Johnson", "johnson"],
    ["Richard Nixon", "nixon"], ["Gerald Ford", "ford"], ["Jimmy Carter", "carter"], ["Ronald Reagan", "reagan"],
    ["George H. W. Bush", "bush"], ["Bill Clinton", "clinton"], ["George W. Bush", "bush"], ["Barack Obama", "obama"],
    ["Donald Trump", "trump"], ["Joe Biden", "biden"], ["Donald Trump", "trump"],
  ];
  var presidents = P.map(function (p, i) { return { n: i + 1, name: p[0], key: p[1] }; });
  // full names (and a few well-known forms) count too
  var pSay = { "van buren": ["vanburen"], "mckinley": ["mc kinley"], "eisenhower": ["ike"], "kennedy": ["jfk"], "johnson": ["lbj"], "roosevelt": ["fdr"] };
  presidents.forEach(function (p) { (pSay[p.key] = pSay[p.key] || []).push(p.name, p.name.replace(/ [A-Z]\. /g, " ").replace(/ H\. W\. /, " ")); });

  var E = ("Hydrogen H,Helium He,Lithium Li,Beryllium Be,Boron B,Carbon C,Nitrogen N,Oxygen O,Fluorine F,Neon Ne," +
    "Sodium Na,Magnesium Mg,Aluminum Al,Silicon Si,Phosphorus P,Sulfur S,Chlorine Cl,Argon Ar,Potassium K,Calcium Ca," +
    "Scandium Sc,Titanium Ti,Vanadium V,Chromium Cr,Manganese Mn,Iron Fe,Cobalt Co,Nickel Ni,Copper Cu,Zinc Zn," +
    "Gallium Ga,Germanium Ge,Arsenic As,Selenium Se,Bromine Br,Krypton Kr,Rubidium Rb,Strontium Sr,Yttrium Y,Zirconium Zr," +
    "Niobium Nb,Molybdenum Mo,Technetium Tc,Ruthenium Ru,Rhodium Rh,Palladium Pd,Silver Ag,Cadmium Cd,Indium In,Tin Sn," +
    "Antimony Sb,Tellurium Te,Iodine I,Xenon Xe,Cesium Cs,Barium Ba,Lanthanum La,Cerium Ce,Praseodymium Pr,Neodymium Nd," +
    "Promethium Pm,Samarium Sm,Europium Eu,Gadolinium Gd,Terbium Tb,Dysprosium Dy,Holmium Ho,Erbium Er,Thulium Tm,Ytterbium Yb," +
    "Lutetium Lu,Hafnium Hf,Tantalum Ta,Tungsten W,Rhenium Re,Osmium Os,Iridium Ir,Platinum Pt,Gold Au,Mercury Hg," +
    "Thallium Tl,Lead Pb,Bismuth Bi,Polonium Po,Astatine At,Radon Rn,Francium Fr,Radium Ra,Actinium Ac,Thorium Th," +
    "Protactinium Pa,Uranium U,Neptunium Np,Plutonium Pu,Americium Am,Curium Cm,Berkelium Bk,Californium Cf,Einsteinium Es,Fermium Fm," +
    "Mendelevium Md,Nobelium No,Lawrencium Lr,Rutherfordium Rf,Dubnium Db,Seaborgium Sg,Bohrium Bh,Hassium Hs,Meitnerium Mt,Darmstadtium Ds," +
    "Roentgenium Rg,Copernicium Cn,Nihonium Nh,Flerovium Fl,Moscovium Mc,Livermorium Lv,Tennessine Ts,Oganesson Og").split(",");
  // where each element sits on the periodic table: row 1-7, and rows 9-10
  // for the two f-block rows set below it
  function place(z) {
    var starts = [1, 3, 11, 19, 37, 55, 87], period = 0;
    while (period < 6 && z >= starts[period + 1]) period++;
    var row = period + 1, i = z - starts[period], col;
    if (row === 1) col = z === 1 ? 1 : 18;
    else if (row <= 3) col = i < 2 ? i + 1 : i + 11;
    else if (row <= 5) col = i + 1;
    else if (i < 2) col = i + 1;
    else if (i < 17) return { row: row + 3, col: i + 1 }; // La-Lu, Ac-Lr: cols 3-17 of the f-block rows
    else col = i - 13;
    return { row: row, col: col };
  }
  var elements = E.map(function (s, i) {
    var p = s.split(" "), at = place(i + 1);
    return { n: i + 1, name: p[0], sym: p[1], key: p[0].toLowerCase(), row: at.row, col: at.col };
  });
  var eSay = { aluminum: ["aluminium"], sulfur: ["sulphur"], cesium: ["caesium"] };

  var SETS = {
    presidents: { id: "presidents", name: "Presidents", one: "president", minutes: 8, items: presidents, say: pSay, layout: "list" },
    elements: { id: "elements", name: "Elements", one: "element", minutes: 15, items: elements, say: eSay, layout: "table" },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SETS;
  else root.RECALL_SETS = SETS;
})(typeof window !== "undefined" ? window : this);
