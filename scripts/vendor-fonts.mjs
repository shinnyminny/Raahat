// Downloads the Google Fonts each sandbox portal uses (latin subset, woff2) into its public/fonts
// folder and writes public/fonts/fonts.css, so the portals never depend on fonts.googleapis.com.
// Browser automation (TinyFish, Playwright) waits for fonts, and remote fonts made it time out.
//   node scripts/vendor-fonts.mjs
import fs from "node:fs";
import path from "node:path";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const PORTALS = {
  "apps/mock-portal": "family=Public+Sans:wght@400;600;700;800&family=Sora:wght@600;700",
  "apps/hospital-portal": "family=Outfit:wght@500;600&family=Source+Sans+3:wght@400;600;700&family=JetBrains+Mono:wght@500",
};

for (const [dir, query] of Object.entries(PORTALS)) {
  const out = path.join(dir, "public", "fonts");
  fs.mkdirSync(out, { recursive: true });
  const css = await (await fetch(`https://fonts.googleapis.com/css2?${query}&display=swap`, { headers: { "User-Agent": UA } })).text();
  // Keep only the latin blocks.
  const blocks = css.split(/(?=\/\* )/).filter((b) => b.startsWith("/* latin */"));
  const saved = new Map();
  let result = "";
  for (const block of blocks) {
    const url = /url\((https:[^)]+\.woff2)\)/.exec(block)?.[1];
    const family = /font-family: '([^']+)'/.exec(block)?.[1];
    if (!url || !family) continue;
    if (!saved.has(url)) {
      const name = `${family.toLowerCase().replace(/\s+/g, "-")}-${saved.size}.woff2`;
      fs.writeFileSync(path.join(out, name), Buffer.from(await (await fetch(url)).arrayBuffer()));
      saved.set(url, name);
    }
    result += block.replace(url, `/static/fonts/${saved.get(url)}`);
  }
  fs.writeFileSync(path.join(out, "fonts.css"), result);
  console.log(dir, `${saved.size} font files, ${blocks.length} faces`);
}
