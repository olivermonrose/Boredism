/*
 * Capitals mode: the capital of every country and state.
 * The first name is the one shown; any name in the list is accepted. Where a
 * country has more than one capital (Bolivia, South Africa...), or the seat
 * of government differs from the official capital, each is accepted.
 * Typing follows the same rules as country names (js/answers.js): case,
 * accents, punctuation, hyphens and a leading "the" don't matter.
 */
(function (root) {
  var CAPITALS = {
    countries: {
      AFG: ["Kabul"], ALB: ["Tirana", "Tirane"], DZA: ["Algiers"], AND: ["Andorra la Vella"], AGO: ["Luanda"],
      ATG: ["Saint John's", "St John's", "St. John's"], ARG: ["Buenos Aires"], ARM: ["Yerevan"], AUS: ["Canberra"],
      AUT: ["Vienna", "Wien"], AZE: ["Baku"], BHS: ["Nassau"], BHR: ["Manama"], BGD: ["Dhaka"], BRB: ["Bridgetown"],
      BLR: ["Minsk"], BEL: ["Brussels"], BLZ: ["Belmopan"], BEN: ["Porto-Novo"], BTN: ["Thimphu"],
      BOL: ["Sucre", "La Paz"], BIH: ["Sarajevo"], BWA: ["Gaborone"], BRA: ["Brasília", "Brasilia"],
      BRN: ["Bandar Seri Begawan"], BGR: ["Sofia"], BFA: ["Ouagadougou"], BDI: ["Gitega", "Bujumbura"],
      CPV: ["Praia"], KHM: ["Phnom Penh"], CMR: ["Yaoundé"], CAN: ["Ottawa"], CAF: ["Bangui"], TCD: ["N'Djamena", "Ndjamena"],
      CHL: ["Santiago"], CHN: ["Beijing", "Peking"], COL: ["Bogotá"], COM: ["Moroni"], CRI: ["San José"],
      CIV: ["Yamoussoukro", "Abidjan"], HRV: ["Zagreb"], CUB: ["Havana", "La Habana"], CYP: ["Nicosia"], CZE: ["Prague", "Praha"],
      COD: ["Kinshasa"], DNK: ["Copenhagen"], DJI: ["Djibouti", "Djibouti City"], DMA: ["Roseau"], DOM: ["Santo Domingo"],
      ECU: ["Quito"], EGY: ["Cairo"], SLV: ["San Salvador"], GNQ: ["Malabo", "Ciudad de la Paz"], ERI: ["Asmara"],
      EST: ["Tallinn"], SWZ: ["Mbabane", "Lobamba"], ETH: ["Addis Ababa"], FJI: ["Suva"], FIN: ["Helsinki"],
      FRA: ["Paris"], GAB: ["Libreville"], GMB: ["Banjul"], GEO: ["Tbilisi"], DEU: ["Berlin"], GHA: ["Accra"],
      GRC: ["Athens"], GRD: ["Saint George's", "St George's", "St. George's"], GTM: ["Guatemala City"], GIN: ["Conakry"],
      GNB: ["Bissau"], GUY: ["Georgetown"], HTI: ["Port-au-Prince"], HND: ["Tegucigalpa"], HUN: ["Budapest"],
      ISL: ["Reykjavík"], IND: ["New Delhi", "Delhi"], IDN: ["Jakarta", "Nusantara"], IRN: ["Tehran"], IRQ: ["Baghdad"],
      IRL: ["Dublin"], ISR: ["Jerusalem"], ITA: ["Rome", "Roma"], JAM: ["Kingston"], JPN: ["Tokyo"], JOR: ["Amman"],
      KAZ: ["Astana"], KEN: ["Nairobi"], KIR: ["Tarawa", "South Tarawa"], XKX: ["Pristina", "Prishtina", "Priština"],
      KWT: ["Kuwait City"], KGZ: ["Bishkek"], LAO: ["Vientiane"], LVA: ["Riga"], LBN: ["Beirut"], LSO: ["Maseru"],
      LBR: ["Monrovia"], LBY: ["Tripoli"], LIE: ["Vaduz"], LTU: ["Vilnius"], LUX: ["Luxembourg", "Luxembourg City"],
      MDG: ["Antananarivo"], MWI: ["Lilongwe"], MYS: ["Kuala Lumpur", "Putrajaya"], MDV: ["Malé"], MLI: ["Bamako"],
      MLT: ["Valletta"], MHL: ["Majuro"], MRT: ["Nouakchott"], MUS: ["Port Louis"], MEX: ["Mexico City"],
      FSM: ["Palikir"], MDA: ["Chișinău", "Chisinau", "Kishinev"], MCO: ["Monaco"], MNG: ["Ulaanbaatar", "Ulan Bator"],
      MNE: ["Podgorica"], MAR: ["Rabat"], MOZ: ["Maputo"], MMR: ["Naypyidaw", "Nay Pyi Taw", "Naypyitaw"], NAM: ["Windhoek"],
      NRU: ["Yaren"], NPL: ["Kathmandu"], NLD: ["Amsterdam"], NZL: ["Wellington"], NIC: ["Managua"], NER: ["Niamey"],
      NGA: ["Abuja"], PRK: ["Pyongyang"], MKD: ["Skopje"], NOR: ["Oslo"], OMN: ["Muscat"], PAK: ["Islamabad"],
      PLW: ["Ngerulmud"], PSE: ["Ramallah", "East Jerusalem", "Jerusalem"], PAN: ["Panama City"], PNG: ["Port Moresby"],
      PRY: ["Asunción"], PER: ["Lima"], PHL: ["Manila"], POL: ["Warsaw"], PRT: ["Lisbon"], QAT: ["Doha"],
      COG: ["Brazzaville"], ROU: ["Bucharest"], RUS: ["Moscow"], RWA: ["Kigali"],
      KNA: ["Basseterre"], LCA: ["Castries"], VCT: ["Kingstown"], WSM: ["Apia"], SMR: ["San Marino", "City of San Marino"],
      STP: ["São Tomé"], SAU: ["Riyadh"], SEN: ["Dakar"], SRB: ["Belgrade"], SYC: ["Victoria"], SLE: ["Freetown"],
      SGP: ["Singapore"], SVK: ["Bratislava"], SVN: ["Ljubljana"], SLB: ["Honiara"], SOM: ["Mogadishu"],
      ZAF: ["Pretoria", "Cape Town", "Bloemfontein"], KOR: ["Seoul"], SSD: ["Juba"], ESP: ["Madrid"],
      LKA: ["Sri Jayawardenepura Kotte", "Kotte", "Colombo"], SDN: ["Khartoum"], SUR: ["Paramaribo"], SWE: ["Stockholm"],
      CHE: ["Bern", "Berne"], SYR: ["Damascus"], TWN: ["Taipei"], TJK: ["Dushanbe"], TZA: ["Dodoma", "Dar es Salaam"],
      THA: ["Bangkok"], TLS: ["Dili"], TGO: ["Lomé"], TON: ["Nukuʻalofa", "Nukualofa"], TTO: ["Port of Spain"],
      TUN: ["Tunis"], TUR: ["Ankara"], TKM: ["Ashgabat"], TUV: ["Funafuti"], UGA: ["Kampala"], UKR: ["Kyiv", "Kiev"],
      ARE: ["Abu Dhabi"], GBR: ["London"], USA: ["Washington, D.C.", "Washington", "Washington DC"], URY: ["Montevideo"],
      UZB: ["Tashkent"], VUT: ["Port Vila"], VAT: ["Vatican City"], VEN: ["Caracas"], VNM: ["Hanoi"], YEM: ["Sanaa", "Sana'a", "Aden"],
      ZMB: ["Lusaka"], ZWE: ["Harare"],
    },
    states: {
      AL: ["Montgomery"], AK: ["Juneau"], AZ: ["Phoenix"], AR: ["Little Rock"], CA: ["Sacramento"], CO: ["Denver"],
      CT: ["Hartford"], DE: ["Dover"], FL: ["Tallahassee"], GA: ["Atlanta"], HI: ["Honolulu"], ID: ["Boise"],
      IL: ["Springfield"], IN: ["Indianapolis"], IA: ["Des Moines"], KS: ["Topeka"], KY: ["Frankfort"], LA: ["Baton Rouge"],
      ME: ["Augusta"], MD: ["Annapolis"], MA: ["Boston"], MI: ["Lansing"], MN: ["Saint Paul", "St Paul", "St. Paul"],
      MS: ["Jackson"], MO: ["Jefferson City"], MT: ["Helena"], NE: ["Lincoln"], NV: ["Carson City"], NH: ["Concord"],
      NJ: ["Trenton"], NM: ["Santa Fe"], NY: ["Albany"], NC: ["Raleigh"], ND: ["Bismarck"], OH: ["Columbus"],
      OK: ["Oklahoma City"], OR: ["Salem"], PA: ["Harrisburg"], RI: ["Providence"], SC: ["Columbia"], SD: ["Pierre"],
      TN: ["Nashville"], TX: ["Austin"], UT: ["Salt Lake City"], VT: ["Montpelier"], VA: ["Richmond"], WA: ["Olympia"],
      WV: ["Charleston"], WI: ["Madison"], WY: ["Cheyenne"],
    },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = CAPITALS;
  else root.GEO_CAPITALS = CAPITALS;
})(typeof window !== "undefined" ? window : this);
