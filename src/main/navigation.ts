/**
 * The window only ever shows the player (`sonara-app://app/`). Links to anything else open in the browser. Pure, so it
 * is unit tested.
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

function isWebOrMail(url: URL): boolean {
  return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:";
}

/** A navigation of the window itself (a link without a target, `location.assign`). */
export function decideNavigation(target: string): NavigationDecision {
  const to = parse(target);
  if (!to) return "block";
  if (to.protocol === "sonara-app:" && to.host === "app") return "allow";
  return isWebOrMail(to) ? "external" : "block";
}

/** `window.open`, `target="_blank"` and middle clicks: web pages and e-mail links open in the browser. */
export function decideNewWindow(target: string): NavigationDecision {
  const to = parse(target);
  return to && isWebOrMail(to) ? "external" : "block";
}

export function originOf(url: string): string | null {
  const parsed = parse(url);
  if (!parsed) return null;
  if (parsed.protocol === "sonara-app:") return `sonara-app://${parsed.host}`;
  return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : null;
}
