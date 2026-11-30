import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { protocol } from "electron";

export const APP_SCHEME = "sonara-app";
export const APP_ORIGIN = "sonara-app://app";
export const APP_URL = `${APP_ORIGIN}/`;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".map": "application/json",
};

/** Must run before the app is ready: the player gets a secure origin that can stream media and use fetch. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
  ]);
}

/** The page's Content Security Policy: only the app's own files, plus the server's socket for Sonara Connect. */
export function contentSecurityPolicy(serverOrigin: string | null): string {
  const socket = serverOrigin ? ` ${serverOrigin.replace(/^http/, "ws")}` : "";
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self'${socket}`,
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.dailymotion.com https://geo.dailymotion.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export interface AppProtocolOptions {
  rendererDir: string;
  /** Requests under `/api/`: the server (through the proxy) or downloads. */
  api: (request: Request, url: URL) => Promise<Response>;
  serverOrigin: () => string | null;
}

async function fileResponse(path: string, csp: string | null): Promise<Response | null> {
  try {
    const info = await stat(path);
    if (!info.isFile()) return null;
    const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
    const headers = new Headers({ "content-type": type, "x-content-type-options": "nosniff" });
    if (csp) headers.set("content-security-policy", csp);
    headers.set("cache-control", type.startsWith("text/html") ? "no-cache" : "max-age=31536000, immutable");
    return new Response(await readFile(path), { status: 200, headers });
  } catch {
    return null;
  }
}

export function serveApp(options: AppProtocolOptions): void {
  const root = normalize(options.rendererDir);
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== "app") return new Response("Not found", { status: 404 });
    if (url.pathname.startsWith("/api/")) return options.api(request, url);
    let relative: string;
    try {
      relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const csp = contentSecurityPolicy(options.serverOrigin());
    const target = normalize(join(root, relative || "index.html"));
    if (target !== root && !target.startsWith(root + sep)) return new Response("Not found", { status: 404 });
    const isHtml = !extname(target) || extname(target) === ".html";
    const response = (await fileResponse(target, isHtml ? csp : null)) ?? (isHtml ? await fileResponse(join(root, "index.html"), csp) : null);
    return response ?? new Response("Not found", { status: 404 });
  });
}
