// Bundles the main process, the preload script and the picker into dist/ (what electron-builder packages).
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "renderer"), { recursive: true });

const common = { bundle: true, sourcemap: true, logLevel: "warning", legalComments: "none" };

await Promise.all([
  // Main process: everything bundled (electron-updater included), so the package needs no node_modules.
  build({
    ...common,
    entryPoints: [join(root, "src/main/index.ts")],
    outfile: join(dist, "main.js"),
    platform: "node",
    format: "cjs",
    target: "node24",
    external: ["electron"],
  }),
  // A sandboxed preload can only require "electron", so it is one self-contained file.
  build({
    ...common,
    entryPoints: [join(root, "src/preload/index.ts")],
    outfile: join(dist, "preload.js"),
    platform: "browser",
    format: "cjs",
    target: "chrome140",
    external: ["electron"],
  }),
  build({
    ...common,
    entryPoints: [join(root, "src/renderer/picker.ts")],
    outfile: join(dist, "renderer/picker.js"),
    platform: "browser",
    format: "iife",
    target: "chrome140",
  }),
]);

cpSync(join(root, "src/renderer/index.html"), join(dist, "renderer/index.html"));
cpSync(join(root, "src/renderer/picker.css"), join(dist, "renderer/picker.css"));
cpSync(join(root, "assets"), join(dist, "assets"), { recursive: true });
