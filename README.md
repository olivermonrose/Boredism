# Geographism

Name all 197 countries of the world. Three ways to play:

1. **World Map**: type country names and watch them fill in green on a high-detail map.
2. **No Map**: name every country from memory into six alphabetical columns of blank slots.
3. **Click & Name**: click a country on the map, then type its name. It only counts for the country you selected.

## Play

Open `dist/geographism.html` in any browser. It is one self-contained file and works offline.

## How answers work

- Answers count the instant they match. There is no Enter key.
- Case, accents, punctuation, `&` vs `and`, hyphens and a leading "the" don't matter.
- Shortcuts like `dprk`, `burma`, `drc`, `uae`, `usa`, `uk`, `holy see`, `swaziland` are accepted. The full list lives in `src/data/countries.js` (`alt`).
- When a name is also the start of a longer one (`uk` / `ukraine`, `niger` / `nigeria`), the game waits 300 ms so you can keep typing.

## Timer

Set any time limit before you start (default 15:00), or pick the stopwatch to count up. During a countdown, **+1:00** adds a minute (runs with added time don't count as a personal best). Personal bests are saved in your browser.

## Countries

The 197 are the 193 UN member states plus Vatican City, Palestine, Kosovo and Taiwan. Territories such as Greenland and Western Sahara are drawn in grey and aren't part of the quiz.

## Development

```sh
npm install
npm run build:map   # rebuild src/data/map.js from Natural Earth (optional)
npm run build       # bundle src/ into dist/geographism.html
npm test            # answer-matching and data tests
npm run test:e2e    # browser tests of the built game (headless Chrome)
```

`src/index.html` also runs directly from the `src` folder without building.

Map data: [Natural Earth](https://www.naturalearthdata.com/) 1:10m admin-0 countries (public domain), via [world-atlas](https://github.com/topojson/world-atlas).
