import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, type ElectronApplication } from "@playwright/test";

const ROOT = resolve(__dirname, "../..");

/** A stand-in for a Sonara server: the public info endpoint and a page that looks for the desktop bridge. */
export async function fakeSonara(info: object = { name: "Sonara", version: "9.9.9", api_version: "v1" }): Promise<{ origin: string; close(): Promise<void> }> {
  const server: Server = createServer((req, res) => {
    if (req.url === "/api/v1/system/info") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(info));
      return;
    }
    if (req.url === "/frame") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<!doctype html><title>frame</title><p>frame</p>");
      return;
    }
    if (req.url === "/" || req.url?.startsWith("/?")) {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html>
        <title>Fake Sonara</title>
        <h1>Fake Sonara</h1>
        <a id="external" href="https://example.org/somewhere">An outside link</a>
        <a id="internal" href="/?page=2">Page 2</a>
        <iframe id="frame" src="/frame"></iframe>
        <script>
          window.received = [];
          if (window.sonaraDesktop) window.sonaraDesktop.onCommand((c) => window.received.push(c));
        </script>`);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((done) => server.close(() => done())),
  };
}

export interface LaunchedApp {
  app: ElectronApplication;
  userData: string;
  externalLog: string;
}

/** Starts the built app (dist/) with its own data folder; pass `userData` again to simulate a restart. */
export async function launchApp(userData = mkdtempSync(join(tmpdir(), "sonara-desktop-e2e-"))): Promise<LaunchedApp> {
  const externalLog = join(userData, "external-links.txt");
  // Linux CI runners often run jobs as root or without user namespaces, where Chromium's sandbox can't start.
  const linuxCi = process.platform === "linux" && Boolean(process.env.CI);
  const app = await electron.launch({
    args: [...(linuxCi ? ["--no-sandbox", "--disable-dev-shm-usage"] : []), ROOT],
    cwd: ROOT,
    env: { ...process.env, SONARA_DESKTOP_USER_DATA: userData, SONARA_DESKTOP_E2E_EXTERNAL_LOG: externalLog },
  });
  return { app, userData, externalLog };
}

export function readSettings(userData: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(userData, "settings.json"), "utf8")) as Record<string, unknown>;
}

export function readExternalLinks(file: string): string[] {
  try {
    return readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
}
