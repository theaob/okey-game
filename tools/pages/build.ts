/**
 * Builds the static GitHub Pages site: the privacy policy linked from Google Play,
 * from the same source the room server serves (server/privacy.ts).
 *   npx tsx tools/pages/build.ts [outDir]   (default site/)
 * CONTACT_EMAIL (env) sets the contact address shown on the page.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { privacyPage } from "../../server/privacy";

const out = process.argv[2] ?? "site";
for (const [dir, lang] of [["privacy", "en"], ["gizlilik", "tr"]] as const) {
  mkdirSync(join(out, dir), { recursive: true });
  writeFileSync(join(out, dir, "index.html"), privacyPage(lang));
}
writeFileSync(
  join(out, "index.html"),
  `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=privacy/"><title>The AoB's Okey</title></head><body><a href="privacy/">Privacy policy</a> · <a href="gizlilik/">Gizlilik politikası</a></body></html>`,
);
console.log(`wrote ${out}/privacy, ${out}/gizlilik`);
