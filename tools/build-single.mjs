// Bundles src/ into one self-contained file: dist/geographism.html.
// Open it in any browser, online or offline.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const src = (p) => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");
let html = src("index.html");

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
  "<style>\n" + src(href) + "</style>"
);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, file) =>
  "<script>\n" + src(file).replace(/<\/script/gi, "<\\/script") + "\n</script>"
);

mkdirSync(new URL("../dist/", import.meta.url), { recursive: true });
writeFileSync(new URL("../dist/geographism.html", import.meta.url), html);
console.log("Wrote dist/geographism.html (" + Math.round(html.length / 1024) + " KB)");
