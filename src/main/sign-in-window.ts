import { BrowserWindow, session, shell } from "electron";
import { SESSION_COOKIE } from "./session-cookie";

export type BrowserSignIn = { ok: true; token: string } | { ok: false; reason: "closed" | "failed" };

/**
 * Signing in with the server's own sign-in page, for what the app's form doesn't do itself: single sign-on through an
 * identity provider, and the demo button. The page runs in a throwaway, isolated session with no access to the app;
 * once the server sets its session cookie, the app takes the token and closes the window.
 */
export function signInWithServerPage(parent: BrowserWindow | null, origin: string): Promise<BrowserSignIn> {
  return new Promise((resolve) => {
    const partition = `sign-in-${Date.now()}`;
    const ses = session.fromPartition(partition, { cache: false });
    const win = new BrowserWindow({
      parent: parent ?? undefined,
      modal: Boolean(parent),
      width: 520,
      height: 760,
      minWidth: 400,
      minHeight: 560,
      title: "Sign in to Sonara",
      backgroundColor: "#0b0d10",
      autoHideMenuBar: true,
      show: false,
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: true },
    });
    let settled = false;
    const finish = (result: BrowserSignIn) => {
      if (settled) return;
      settled = true;
      ses.cookies.removeAllListeners("changed");
      if (!win.isDestroyed()) win.close();
      void ses.clearStorageData().catch(() => undefined);
      resolve(result);
    };

    ses.cookies.on("changed", (_event, cookie, _cause, removed) => {
      if (removed || cookie.name !== SESSION_COOKIE || !cookie.value) return;
      const domain = (cookie.domain ?? "").replace(/^\./, "");
      if (domain && domain !== new URL(origin).hostname) return;
      finish({ ok: true, token: cookie.value });
    });
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: "deny" };
    });
    win.webContents.on("will-navigate", (event, url) => {
      if (!/^https?:\/\//i.test(url)) event.preventDefault();
    });
    win.once("ready-to-show", () => win.show());
    win.on("closed", () => finish({ ok: false, reason: "closed" }));
    win.loadURL(`${origin}/login`).catch(() => {
      if (!settled && !win.isDestroyed()) win.show();
    });
  });
}
