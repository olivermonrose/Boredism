// Builds the game from src/:
//
//   dist/boredism.html  everything in one file; opens anywhere, online or not
//   dist/page/          the same page with the flags (5 MB) in a file of their
//                       own, so it opens fast (the claude.ai copy)
//   docs/               that page as a web app for GitHub Pages: an icon and
//                       a name for the Home Screen, and it works offline
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url);
const src = (p) => readFileSync(new URL("src/" + p, root), "utf8");
const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 10);
const put = (p, data) => {
  const to = new URL(p, root);
  mkdirSync(new URL(".", to), { recursive: true });
  writeFileSync(to, data);
};

// Fonts referenced from the CSS (url("../fonts/x.woff2")) become data URLs.
const font = (p) => readFileSync(new URL("src/" + p, root)).toString("base64");
const FLAGS = "data/flags.js";
const inline = (html, apart = []) => html
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
    "<style>\n" +
    src(href).replace(/url\("\.\.\/(fonts\/[^"]+\.woff2)"\)/g, (_, f) => `url("data:font/woff2;base64,${font(f)}")`) +
    "</style>")
  .replace(/\n *<script src="([^"]+)"><\/script>/g, (_, file) =>
    apart.includes(file) ? "" : "\n<script>\n" + src(file).replace(/<\/script/gi, "<\\/script") + "\n</script>");

const index = src("index.html");
const flags = src(FLAGS);

// one file
const single = inline(index);
put("dist/boredism.html", single);

// a page, with the flags beside it
const flagsUrl = `${FLAGS}?v=${hash(flags)}`;
const page = inline(index, [FLAGS]).replace("<body>", `<body>\n<script>window.BOREDISM_FLAGS = "${flagsUrl}";</script>`);
put("dist/page/index.html", page.replace(flagsUrl, FLAGS));
put("dist/page/" + FLAGS, flags);

// a web app
const icons = { "icon-180.png": 180, "icon-192.png": 192, "icon-512.png": 512, "icon-maskable-512.png": 512 };
const about = "Games, puzzles and quizzes in black and white.";
const app = page
  .replace("</title>", `</title>
  <meta name="description" content="${about}">
  <meta name="application-name" content="Boredism">
  <meta name="apple-mobile-web-app-title" content="Boredism">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <meta property="og:title" content="Boredism">
  <meta property="og:description" content="${about}">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" href="icons/icon-180.png">`)
  .replace("</body>", `<script>
// offline, once it has been opened; and ask the browser to keep the records
if ("serviceWorker" in navigator) addEventListener("load", function () {
  navigator.serviceWorker.register("sw.js").catch(function () {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
});
</script>
</body>`);
if (app === page) throw new Error("the app page is missing its tags");
rmSync(new URL("docs/", root), { recursive: true, force: true });
put("docs/index.html", app);
put("docs/" + FLAGS, flags);
put("docs/.nojekyll", "");
mkdirSync(new URL("docs/icons/", root), { recursive: true });
for (const f of Object.keys(icons)) copyFileSync(new URL("src/icons/" + f, root), new URL("docs/icons/" + f, root));
put("docs/manifest.webmanifest", JSON.stringify({
  name: "Boredism", short_name: "Boredism", description: about,
  id: "./", start_url: "./", scope: "./", display: "standalone",
  background_color: "#ebe9e3", theme_color: "#ebe9e3", categories: ["games"],
  icons: [
    { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2) + "\n");
const shell = ["./", "manifest.webmanifest", ...Object.keys(icons).map((f) => "icons/" + f)];
put("docs/sw.js", src("sw.js").replace("__VERSION__", hash(app + flags)).replace("__SHELL__", JSON.stringify(shell)).replace("__FLAGS__", flagsUrl));

const kb = (s) => Math.round(s.length / 1024) + " KB";
console.log(`Wrote dist/boredism.html (${kb(single)}), dist/page/ and docs/ (${kb(page)} + flags)`);
