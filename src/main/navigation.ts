/**
 * Where the window may go. Pure, so it is unit tested.
 *
 * The window shows the connected server. Pages on the server can still send it elsewhere for a while: single sign-on
 * and linking a Spotify, TIDAL or identity-provider account go to the provider's sign-in page and come back to the
 * server. Those stay in the window, so the sign-in finishes with this app's session. While the window is away from the
 * server its title names the site, and the bridge and permissions are off (they only answer the server's origin).
 *
 * Links someone clicks to other sites open in their browser instead: the preload script turns those clicks into
 * `window.open`, which `decideNewWindow` sends to the browser.
 */

export type NavigationDecision = "allow" | "external" | "block";

export const APP_ORIGIN = "sonara-app://app";

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function isWeb(url: URL): boolean {
  return url.protocol === "https:" || url.protocol === "http:";
}

/** A navigation the page itself started (a link without a target, a form, `location.assign`). */
export function decideNavigation(target: string, serverOrigin: string | null, currentUrl: string): NavigationDecision {
  const to = parse(target);
  if (!to) return "block";
  if (to.protocol === "mailto:") return "external";
  if (!isWeb(to)) return "block";
  if (!serverOrigin) return "block";
  if (to.origin === serverOrigin) return "allow";
  const from = parse(currentUrl);
  // The picker never navigates by itself; the main process loads servers into the window.
  if (!from || !isWeb(from)) return "block";
  return "allow";
}

/** `window.open`, `target="_blank"` and middle clicks: web pages and e-mail links open in the browser. */
export function decideNewWindow(target: string): NavigationDecision {
  const to = parse(target);
  if (!to) return "block";
  return isWeb(to) || to.protocol === "mailto:" ? "external" : "block";
}

/** The site the window shows when it isn't the server (a sign-in page), for the title bar; null on the server. */
export function offServerHost(currentUrl: string, serverOrigin: string | null): string | null {
  const url = parse(currentUrl);
  if (!url || !isWeb(url)) return null;
  return url.origin === serverOrigin ? null : url.host;
}

export function originOf(url: string): string | null {
  const parsed = parse(url);
  if (!parsed) return null;
  if (parsed.protocol === "sonara-app:") return APP_ORIGIN;
  return isWeb(parsed) ? parsed.origin : null;
}
