import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { protocol } from "electron";

export const APP_SCHEME = "sonara-app";
export const PICKER_URL = `${APP_SCHEME}://app/index.html`;

/** The picker's files: the only things this scheme serves. */
const FILES: Record<string, { file: string; type: string }> = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/picker.js": { file: "picker.js", type: "text/javascript; charset=utf-8" },
  "/picker.css": { file: "picker.css", type: "text/css; charset=utf-8" },
};

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Must run before the app is ready: the picker gets a proper, secure origin instead of `file://`. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true } }]);
}

export function serveAppScheme(rendererDir: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    const entry = url.host === "app" ? FILES[url.pathname] : undefined;
    if (!entry) return new Response("Not found", { status: 404 });
    try {
      const body = await readFile(join(rendererDir, entry.file));
      return new Response(body, {
        headers: { "content-type": entry.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}
