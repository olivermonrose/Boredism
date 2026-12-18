# Boredism

A home for quick games, grouped by genre. It opens on a launcher:

- **Geographism.** (geography): shown beside a round world map centred on the North Pole (an azimuthal equidistant projection, like the UN flag's, out to 60°S), drawn by `src/js/worldmap.js`.
  - **Globeism.**: name all 197 countries of the world.

To add a genre or a game, add it to `SHELVES` / `GAMES` at the top of the launcher section in `src/js/game.js`. A game needs an `open` function that shows its screen.

Screens change like an e-paper page: the new one develops in a few quick steps and the name you picked grows into the next heading. The circle in the Boredism mark grows into Geographism.'s map as the rest of the mark steps away, and the map curls up into Globeism.'s globe (a blend of the two projections), turning with it as it spins up and settles. Opening Default or Location Mode, the menu's globe glides down into the game's globe, still facing the same way. Going back runs each one in reverse. With reduced motion turned on, screens just switch.

## Globeism.

Three ways to play:

1. **Default Mode**: type country names and watch them fill in on a high-detail 3D globe you can spin and zoom.
2. **Blind Mode**: name every country from memory into six alphabetical columns of blank slots.
3. **Location Mode**: name the highlighted country on the globe. It only counts for that country. The game starts on a random country, and after each answer it highlights a random country that borders the last one (or one of the nearest few if none of its neighbours are left). Click any country to pick it yourself; Esc skips.

## Play

Open `dist/boredism.html` in any browser. It is one self-contained file and works offline.

## How answers work

- Answers count the instant they match. There is no Enter key.
- Case, accents, punctuation, `&` vs `and`, hyphens and a leading "the" don't matter.
- Shortcuts like `dprk`, `burma`, `drc`, `uae`, `usa`, `uk`, `holy see`, `swaziland` are accepted. The full list lives in `src/data/countries.js` (`alt`).
- When a name is also the start of a longer one (`uk` / `ukraine`, `niger` / `nigeria`), the game waits 300 ms so you can keep typing.

## Timer

Set any time limit before you start (default 15:00), or pick the stopwatch to count up. During a countdown, **+1:00** adds a minute (runs with added time don't count as a personal best). Personal bests are saved in your browser, with the date you set them.

## Look

An e-paper style: bold Helvetica (a bundled clone, TeX Gyre Heros), soft ink on off-white paper with a fine grain, and greys printed as dots. Countries you name turn solid; ones you missed get a fine dot screen. The Light / Dark toggle in the top bar is remembered; until you use it the game follows your system setting.

## Countries

The 197 are the 193 UN member states plus Vatican City, Palestine, Kosovo and Taiwan. Territories such as Greenland and Western Sahara are drawn in a darker paper tone and aren't part of the quiz.

## Development

```sh
npm install
npm run build:map   # rebuild src/data/globe.js from Natural Earth (optional)
npm run build       # bundle src/ into dist/boredism.html
npm test            # answer-matching and data tests
npm run test:e2e    # browser tests of the built game (headless Chrome)
```

`src/index.html` also runs directly from the `src` folder without building.

Map data: [Natural Earth](https://www.naturalearthdata.com/) 1:10m admin-0 countries (public domain), via [world-atlas](https://github.com/topojson/world-atlas). The globe uses [d3-geo](https://github.com/d3/d3-geo), [d3-array](https://github.com/d3/d3-array) and [topojson-client](https://github.com/topojson/topojson-client) (ISC licence), copied into `src/js/vendor/`.

Font: Latin subsets of [TeX Gyre Heros](https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros) by the GUST e-foundry, renamed "Boredism Sans" as its licence requests for changed copies (GUST Font License, in `src/fonts/`).
