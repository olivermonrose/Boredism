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

  // ------------------------------------------------- lists in groups
  // Rows "Display|key|other,accepted,answers" grouped under a heading.
  function grouped(groups, opts) {
    opts = opts || {};
    var items = [], say = {}, n = 0;
    groups.forEach(function (g) {
      g[1].forEach(function (row, k) {
        var p = row.split("|"), name = p[0], key = p[1] || name.toLowerCase();
        n++;
        var it = { n: opts.count === "group" ? k + 1 : n, name: name, key: key, group: g[0] };
        if (p[3]) it.clue = p[3];
        if (p[4]) it.full = p[4];
        items.push(it);
        if (p[2]) say[key] = (say[key] || []).concat(p[2].split(","));
        if (name.toLowerCase() !== key) say[key] = (say[key] || []).concat([name]);
      });
    });
    return { items: items, say: say };
  }

  // Books of the Bible: the 66 books of the Protestant canon, in order
  var numbered = { "1": ["first", "1st", "i"], "2": ["second", "2nd", "ii"], "3": ["third", "3rd", "iii"] };
  function book(name) {
    var m = /^([123]) (.*)$/.exec(name), alt = [];
    if (m) numbered[m[1]].forEach(function (w) { alt.push(w + " " + m[2]); });
    var extra = { "Psalms": ["psalm"], "Song of Solomon": ["song of songs", "songs of solomon", "song of songs"], "Revelation": ["revelations"], "Lamentations": ["lamentation"] }[name] || [];
    return name + "||" + alt.concat(extra).join(",");
  }
  var bible = grouped([
    ["Old Testament", ("Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1 Samuel,2 Samuel,1 Kings,2 Kings,1 Chronicles,2 Chronicles," +
      "Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,Song of Solomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah," +
      "Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi").split(",").map(book)],
    ["New Testament", ("Matthew,Mark,Luke,John,Acts,Romans,1 Corinthians,2 Corinthians,Galatians,Ephesians,Philippians,Colossians," +
      "1 Thessalonians,2 Thessalonians,1 Timothy,2 Timothy,Titus,Philemon,Hebrews,James,1 Peter,2 Peter,1 John,2 John,3 John,Jude,Revelation").split(",").map(book)],
  ]);
  bible.say["acts"] = ["acts of the apostles"];

  // FBS college football, 2026 season (138 teams). Row: school | key | other
  // names | nickname (| nickname answers)
  var FBS = [
    ["ACC", ["Boston College|boston college|bc|Eagles", "California|california|cal|Golden Bears", "Clemson||Tigers", "Duke||Blue Devils", "Florida State|florida state|fsu|Seminoles",
      "Georgia Tech|georgia tech||Yellow Jackets", "Louisville||Cardinals", "Miami (FL)|miami|miami fl,miami florida,the u|Hurricanes", "NC State|nc state|north carolina state|Wolfpack",
      "North Carolina|north carolina|unc|Tar Heels", "Pittsburgh|pittsburgh|pitt|Panthers", "SMU|smu|southern methodist|Mustangs", "Stanford||Cardinal", "Syracuse||Orange",
      "Virginia||Cavaliers", "Virginia Tech|virginia tech||Hokies", "Wake Forest|wake forest||Demon Deacons"]],
    ["Big Ten", ["Illinois||Fighting Illini", "Indiana||Hoosiers", "Iowa||Hawkeyes", "Maryland||Terrapins", "Michigan||Wolverines", "Michigan State|michigan state|msu|Spartans",
      "Minnesota||Golden Gophers", "Nebraska||Cornhuskers", "Northwestern||Wildcats", "Ohio State|ohio state|osu|Buckeyes", "Oregon||Ducks", "Penn State|penn state|psu|Nittany Lions",
      "Purdue||Boilermakers", "Rutgers||Scarlet Knights", "UCLA||Bruins", "USC|usc|southern california,southern cal|Trojans", "Washington||Huskies", "Wisconsin||Badgers"]],
    ["Big 12", ["Arizona||Wildcats", "Arizona State|arizona state|asu|Sun Devils", "Baylor||Bears", "BYU|byu|brigham young|Cougars", "Cincinnati||Bearcats", "Colorado||Buffaloes",
      "Houston||Cougars", "Iowa State|iowa state||Cyclones", "Kansas||Jayhawks", "Kansas State|kansas state|k state|Wildcats", "Oklahoma State|oklahoma state|okstate|Cowboys",
      "TCU|tcu|texas christian|Horned Frogs", "Texas Tech|texas tech||Red Raiders", "UCF|ucf|central florida|Knights", "Utah||Utes", "West Virginia|west virginia|wvu|Mountaineers"]],
    ["SEC", ["Alabama||Crimson Tide", "Arkansas||Razorbacks", "Auburn||Tigers", "Florida||Gators", "Georgia||Bulldogs", "Kentucky||Wildcats", "LSU|lsu|louisiana state|Tigers",
      "Mississippi State|mississippi state|miss state,msst|Bulldogs", "Missouri||Tigers", "Oklahoma||Sooners", "Ole Miss|ole miss|mississippi|Rebels", "South Carolina|south carolina||Gamecocks",
      "Tennessee||Volunteers", "Texas||Longhorns", "Texas A&M|texas a and m|texas am,tamu,a and m,am|Aggies", "Vanderbilt|vanderbilt|vandy|Commodores"]],
    ["Pac-12", ["Boise State|boise state||Broncos", "Colorado State|colorado state||Rams", "Fresno State|fresno state||Bulldogs", "Oregon State|oregon state||Beavers",
      "San Diego State|san diego state|sdsu|Aztecs", "Texas State|texas state||Bobcats", "Utah State|utah state||Aggies", "Washington State|washington state|wazzu,wsu|Cougars"]],
    ["American", ["Army|army|army west point|Black Knights", "Charlotte||49ers", "East Carolina|east carolina|ecu|Pirates", "Florida Atlantic|florida atlantic|fau|Owls",
      "Memphis||Tigers", "Navy||Midshipmen", "North Texas|north texas|unt|Mean Green", "Rice||Owls", "South Florida|south florida|usf|Bulls", "Temple||Owls", "Tulane||Green Wave",
      "Tulsa||Golden Hurricane", "UAB|uab|alabama birmingham|Blazers", "UTSA|utsa|texas san antonio|Roadrunners"]],
    ["Conference USA", ["Delaware||Blue Hens", "FIU|fiu|florida international|Panthers", "Jacksonville State|jacksonville state|jax state|Gamecocks", "Kennesaw State|kennesaw state||Owls",
      "Liberty||Flames", "Middle Tennessee|middle tennessee|mtsu,middle tennessee state|Blue Raiders", "Missouri State|missouri state||Bears", "New Mexico State|new mexico state|nmsu|Aggies",
      "Sam Houston|sam houston|sam houston state|Bearkats", "Western Kentucky|western kentucky|wku|Hilltoppers"]],
    ["MAC", ["Akron||Zips", "Ball State|ball state||Cardinals", "Bowling Green|bowling green|bgsu|Falcons", "Buffalo||Bulls", "Central Michigan|central michigan|cmu|Chippewas",
      "Eastern Michigan|eastern michigan|emu|Eagles", "Kent State|kent state||Golden Flashes", "Miami (OH)|miami oh|miami ohio,miami of ohio|RedHawks", "Ohio||Bobcats",
      "Sacramento State|sacramento state|sac state|Hornets", "Toledo||Rockets", "UMass|umass|massachusetts|Minutemen", "Western Michigan|western michigan|wmu|Broncos"]],
    ["Mountain West", ["Air Force|air force||Falcons", "Hawaii|hawaii||Rainbow Warriors", "Nevada||Wolf Pack", "New Mexico|new mexico|unm|Lobos", "North Dakota State|north dakota state|ndsu|Bison",
      "Northern Illinois|northern illinois|niu|Huskies", "San Jose State|san jose state|sjsu|Spartans", "UNLV|unlv|nevada las vegas|Rebels", "UTEP|utep|texas el paso|Miners", "Wyoming||Cowboys"]],
    ["Sun Belt", ["Appalachian State|appalachian state|app state|Mountaineers", "Arkansas State|arkansas state||Red Wolves", "Coastal Carolina|coastal carolina|coastal|Chanticleers",
      "Georgia Southern|georgia southern||Eagles", "Georgia State|georgia state||Panthers", "James Madison|james madison|jmu|Dukes", "Louisiana|louisiana|louisiana lafayette,ul lafayette|Ragin' Cajuns",
      "Louisiana Tech|louisiana tech|la tech|Bulldogs", "Louisiana-Monroe|ulm|louisiana monroe,ul monroe|Warhawks", "Marshall||Thundering Herd", "Old Dominion|old dominion|odu|Monarchs",
      "South Alabama|south alabama||Jaguars", "Southern Miss|southern miss|southern mississippi|Golden Eagles", "Troy||Trojans"]],
    ["Independent", ["Notre Dame|notre dame||Fighting Irish", "UConn|uconn|connecticut|Huskies"]],
  ];
  // nickname answers besides the nickname itself
  var nickSay = { "fighting illini": ["illini"], "golden gophers": ["gophers"], "tar heels": ["tarheels"], "crimson tide": ["tide"], "razorbacks": ["hogs"], "volunteers": ["vols"],
    "thundering herd": ["herd"], "ragin cajuns": ["cajuns", "raging cajuns"], "49ers": ["niners"], "midshipmen": ["mids"], "golden flashes": ["flashes"], "chippewas": ["chips"],
    "redhawks": ["red hawks"], "wolfpack": ["wolf pack"], "rainbow warriors": ["warriors"], "cornhuskers": ["huskers"], "terrapins": ["terps"], "buffaloes": ["buffs"],
    "yellow jackets": ["jackets"], "hokies": ["gobblers"] };
  delete nickSay.wolfpack; // Nevada's Wolf Pack is its own answer
  // rows with three parts have no other names: school | key | nickname
  FBS.forEach(function (g) { g[1] = g[1].map(function (r) { var p = r.split("|"); return p.length === 3 ? [p[0], p[1], "", p[2]].join("|") : r; }); });
  var fbsTeams = grouped(FBS.map(function (g) {
    return [g[0], g[1].map(function (r) { var p = r.split("|"); return p[0] + "|" + (p[1] || p[0].toLowerCase()) + "|" + (p[2] || ""); })];
  }), { count: "group" });
  var fbsMascots = grouped(FBS.map(function (g) {
    return [g[0], g[1].map(function (r) {
      var p = r.split("|"), nick = p[3], key = nick.toLowerCase().replace(/'/g, "");
      return nick + "|" + key + "|" + (nickSay[key] || []).join(",") + "|" + p[0] + "|" + p[0] + " " + nick;
    })];
  }));

  // NFL, NBA, NHL and MLB (124 teams). Row: city | nickname (| other answers)
  var PRO = [
    ["NFL", ["Arizona|Cardinals", "Atlanta|Falcons", "Baltimore|Ravens", "Buffalo|Bills", "Carolina|Panthers", "Chicago|Bears", "Cincinnati|Bengals", "Cleveland|Browns",
      "Dallas|Cowboys", "Denver|Broncos", "Detroit|Lions", "Green Bay|Packers", "Houston|Texans", "Indianapolis|Colts", "Jacksonville|Jaguars", "Kansas City|Chiefs",
      "Las Vegas|Raiders", "Los Angeles|Chargers|bolts", "Los Angeles|Rams", "Miami|Dolphins|fins", "Minnesota|Vikings|vikes", "New England|Patriots|pats", "New Orleans|Saints",
      "New York|Giants", "New York|Jets", "Philadelphia|Eagles", "Pittsburgh|Steelers", "San Francisco|49ers|niners", "Seattle|Seahawks", "Tampa Bay|Buccaneers|bucs",
      "Tennessee|Titans", "Washington|Commanders"]],
    ["NBA", ["Atlanta|Hawks", "Boston|Celtics", "Brooklyn|Nets", "Charlotte|Hornets", "Chicago|Bulls", "Cleveland|Cavaliers|cavs", "Dallas|Mavericks|mavs", "Denver|Nuggets",
      "Detroit|Pistons", "Golden State|Warriors", "Houston|Rockets", "Indiana|Pacers", "LA|Clippers", "Los Angeles|Lakers", "Memphis|Grizzlies|grizz", "Miami|Heat",
      "Milwaukee|Bucks", "Minnesota|Timberwolves|wolves,t wolves", "New Orleans|Pelicans|pels", "New York|Knicks", "Oklahoma City|Thunder", "Orlando|Magic",
      "Philadelphia|76ers|sixers", "Phoenix|Suns", "Portland|Trail Blazers|blazers,trailblazers", "Sacramento|Kings", "San Antonio|Spurs", "Toronto|Raptors", "Utah|Jazz", "Washington|Wizards"]],
    ["NHL", ["Anaheim|Ducks", "Boston|Bruins", "Buffalo|Sabres", "Calgary|Flames", "Carolina|Hurricanes|canes", "Chicago|Blackhawks|black hawks", "Colorado|Avalanche|avs",
      "Columbus|Blue Jackets", "Dallas|Stars", "Detroit|Red Wings", "Edmonton|Oilers", "Florida|Panthers", "Los Angeles|Kings", "Minnesota|Wild", "Montreal|Canadiens|canadians,habs",
      "Nashville|Predators|preds", "New Jersey|Devils", "New York|Islanders|isles", "New York|Rangers", "Ottawa|Senators|sens", "Philadelphia|Flyers", "Pittsburgh|Penguins|pens",
      "San Jose|Sharks", "Seattle|Kraken", "St. Louis|Blues", "Tampa Bay|Lightning|bolts", "Toronto|Maple Leafs|leafs", "Utah|Mammoth", "Vancouver|Canucks",
      "Vegas|Golden Knights", "Washington|Capitals|caps", "Winnipeg|Jets"]],
    ["MLB", ["Arizona|Diamondbacks|d backs,dbacks", "Sacramento|Athletics|as", "Atlanta|Braves", "Baltimore|Orioles|os", "Boston|Red Sox", "Chicago|Cubs", "Chicago|White Sox",
      "Cincinnati|Reds", "Cleveland|Guardians", "Colorado|Rockies", "Detroit|Tigers", "Houston|Astros", "Kansas City|Royals", "Los Angeles|Angels", "Los Angeles|Dodgers",
      "Miami|Marlins", "Milwaukee|Brewers", "Minnesota|Twins", "New York|Mets", "New York|Yankees", "Philadelphia|Phillies", "Pittsburgh|Pirates", "San Diego|Padres",
      "San Francisco|Giants", "Seattle|Mariners", "St. Louis|Cardinals", "Tampa Bay|Rays", "Texas|Rangers", "Toronto|Blue Jays|jays", "Washington|Nationals|nats"]],
  ];
  var proTeams = grouped(PRO.map(function (g) {
    return [g[0], g[1].map(function (r) {
      var p = r.split("|"), key = p[1].toLowerCase();
      return p[1] + "|" + key + "|" + (p[2] || "") + "||" + (p[1] === "Athletics" ? "Athletics" : p[0] + " " + p[1]);
    })];
  }), { count: "group" });
  // "Bolts" is both the Chargers and the Lightning, so it counts for neither
  ["chargers", "lightning"].forEach(function (k) { proTeams.say[k] = (proTeams.say[k] || []).filter(function (a) { return a !== "bolts"; }); });
  // the city with the nickname counts too ("New York Jets")
  proTeams.items.forEach(function (it) { if (it.full !== it.name) (proTeams.say[it.key] = proTeams.say[it.key] || []).push(it.full, it.full.replace("St. ", "Saint ")); });

  var SETS = {
    presidents: { id: "presidents", name: "Presidents", one: "president", minutes: 8, items: presidents, say: pSay, layout: "list" },
    elements: { id: "elements", name: "Elements", one: "element", minutes: 15, items: elements, say: eSay, layout: "table" },
    bible: { id: "bible", name: "Bible Books", one: "book", minutes: 8, items: bible.items, say: bible.say, layout: "groups" },
    fbs: { id: "fbs", name: "FBS Teams", one: "team", minutes: 15, items: fbsTeams.items, say: fbsTeams.say, layout: "groups" },
    mascots: { id: "mascots", name: "FBS Mascots", one: "mascot", minutes: 12, items: fbsMascots.items, say: fbsMascots.say, layout: "groups" },
    pro: { id: "pro", name: "Pro Teams", one: "team", minutes: 12, items: proTeams.items, say: proTeams.say, layout: "groups" },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = SETS;
  else root.RECALL_SETS = SETS;
})(typeof window !== "undefined" ? window : this);
