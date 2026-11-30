// Renders the app, tray and taskbar-button icons from SVG. Run `pnpm icons` after changing a drawing; the PNGs are
// committed so builds don't need this step.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAND = "#ff7a45";

// The Sonara mark (from the web app's icon.svg): a dot and two open rings on a 32×32 grid.
const mark = (stroke, width) => `
  <g fill="none" stroke="${stroke}" stroke-linecap="round" stroke-width="${width}">
    <circle cx="16" cy="16" r="3.2" fill="${stroke}" stroke="none"/>
    <path d="M24 16A8 8 0 1 1 12 9.07"/>
    <path d="M27.26 22.5A13 13 0 1 1 16 3" stroke-opacity="0.5"/>
  </g>`;

const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0b0d10"/>
  <g transform="translate(96 96) scale(10)">${mark(BRAND, 2.6)}</g>
</svg>`;

// Thicker strokes so the mark still reads at 16 pixels in the notification area.
const trayIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${mark(BRAND, 3.4)}</svg>`;

// Taskbar thumbnail buttons on a 16×16 grid.
const glyphs = {
  previous: '<rect x="2.5" y="3" width="2" height="10" rx="0.6"/><path d="M13 3.6v8.8a.6.6 0 0 1-.92.5L5.6 8.5a.6.6 0 0 1 0-1l6.48-4.4a.6.6 0 0 1 .92.5z"/>',
  play: '<path d="M4.5 2.9v10.2a.7.7 0 0 0 1.06.6l8.2-5.1a.7.7 0 0 0 0-1.2l-8.2-5.1a.7.7 0 0 0-1.06.6z"/>',
  pause: '<rect x="3.5" y="2.5" width="3" height="11" rx="0.8"/><rect x="9.5" y="2.5" width="3" height="11" rx="0.8"/>',
  next: '<rect x="11.5" y="3" width="2" height="10" rx="0.6"/><path d="M3 3.6v8.8a.6.6 0 0 0 .92.5l6.48-4.4a.6.6 0 0 0 0-1L3.92 3.1a.6.6 0 0 0-.92.5z"/>',
};
const glyph = (body, fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><g fill="${fill}">${body}</g></svg>`;

function render(svg, size, file) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png);
  console.log(`${file.slice(root.length + 1)} (${size}px)`);
}

render(appIcon, 1024, join(root, "build/icon.png"));
render(appIcon, 256, join(root, "assets/icon.png"));
render(trayIcon, 16, join(root, "assets/tray.png"));
render(trayIcon, 24, join(root, "assets/tray@1.5x.png"));
render(trayIcon, 32, join(root, "assets/tray@2x.png"));
// "dark": white glyphs for a dark taskbar; "light": near-black glyphs for a light one.
for (const [variant, fill] of [
  ["dark", "#ffffff"],
  ["light", "#1b1b1b"],
]) {
  for (const [name, body] of Object.entries(glyphs)) {
    render(glyph(body, fill), 16, join(root, `assets/thumbar-${name}-${variant}.png`));
    render(glyph(body, fill), 32, join(root, `assets/thumbar-${name}-${variant}@2x.png`));
  }
}
