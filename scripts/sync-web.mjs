// Copies the files the player shares with the Sonara web app (scripts/web-files.json) from a checkout of
// Open-Sonara/Sonara into src/renderer. `node scripts/sync-web.mjs --check` only reports files that differ.
// The web app's folder: SONARA_WEB_SRC, or ../Sonara/web/src, or ../../Sonara/web/src. Paths given after the options
// (`node scripts/sync-web.mjs lib/api/types.ts`) copy only those of the listed files.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [process.env.SONARA_WEB_SRC, join(root, "../Sonara/web/src"), join(root, "../../Sonara/web/src")].filter(Boolean);
const webSrc = candidates.map((p) => resolve(p)).find((p) => existsSync(join(p, "lib/api/types.ts")));
if (!webSrc) {
  console.error(`Couldn't find the Sonara web app. Set SONARA_WEB_SRC to its web/src folder. Tried:\n  ${candidates.join("\n  ")}`);
  process.exit(1);
}
const check = process.argv.includes("--check");
const header = (path) => `// Shared with the Sonara web app (web/src/${path}); copied by scripts/sync-web.mjs. Change it there, then sync.\n`;
const { files: listed } = JSON.parse(readFileSync(join(root, "scripts/web-files.json"), "utf8"));
const only = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const unknown = only.filter((path) => !listed.includes(path));
if (unknown.length > 0) {
  console.error(`Not in scripts/web-files.json: ${unknown.join(", ")}`);
  process.exit(1);
}
const files = only.length > 0 ? listed.filter((path) => only.includes(path)) : listed;
let changed = 0;
for (const path of files) {
  const source = readFileSync(join(webSrc, path), "utf8").replace(/\r\n/g, "\n");
  const content = header(path) + source;
  const target = join(root, "src/renderer", path);
  const current = existsSync(target) ? readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
  if (current === content) continue;
  changed += 1;
  if (check) {
    console.log(`differs: ${path}`);
    continue;
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, "utf8");
  console.log(`synced: ${path}`);
}
console.log(check ? `${changed} file(s) differ from ${webSrc}` : `${changed} file(s) updated from ${webSrc}`);
if (check && changed > 0) process.exit(1);
