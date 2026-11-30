/**
 * Turning what someone types into the address box into server origins to try. Pure, so it is unit tested.
 */

export type AddressResult =
  | {
      ok: true;
      /** Origins to try in order. Without a scheme that is https first, then http for addresses on a home network. */
      candidates: string[];
    }
  | { ok: false; message: string };

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const LOCAL_SUFFIXES = [".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".localhost"];

function ipv4(hostname: string): number[] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return numbers.every((n) => n >= 0 && n <= 255) ? numbers : null;
}

/**
 * Whether a host is on this computer or a private network (where plain http is common and acceptable): localhost,
 * private and link-local IP ranges, the shared range Tailscale uses, single-label names and home-network suffixes.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "localhost") return true;
  if (host.startsWith("[")) {
    const v6 = host.slice(1, -1);
    return v6 === "::1" || /^f[cd][0-9a-f]{2}:/.test(v6) || /^fe[89ab][0-9a-f]:/.test(v6);
  }
  const ip = ipv4(host);
  if (ip) {
    const [a, b] = ip as [number, number, number, number];
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (!host.includes(".")) return true;
  return LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function isInsecureOrigin(origin: string): boolean {
  return origin.startsWith("http:");
}

/** `https://music.example.com:8443` → `music.example.com:8443` (what the picker shows). */
export function displayHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

export function parseServerAddress(input: string): AddressResult {
  const text = input.trim();
  if (!text) return { ok: false, message: "Enter your server’s address." };
  if (/\s/.test(text) || text.length > 2048) {
    return { ok: false, message: "That doesn’t look like a web address. Use the address you open Sonara at in a browser." };
  }

  const scheme = SCHEME.exec(text)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") {
    return { ok: false, message: "Use an address that starts with https:// or http://." };
  }

  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text}`);
  } catch {
    return { ok: false, message: "That doesn’t look like a web address. Use the address you open Sonara at in a browser." };
  }
  if (!url.hostname) {
    return { ok: false, message: "That doesn’t look like a web address. Use the address you open Sonara at in a browser." };
  }
  if (url.username || url.password) {
    return { ok: false, message: "Leave the user name and password out of the address. You sign in on the next screen." };
  }

  if (scheme) return { ok: true, candidates: [url.origin] };
  const candidates = [url.origin];
  if (isLocalHost(url.hostname)) {
    const plain = new URL(url.href);
    plain.protocol = "http:";
    candidates.push(plain.origin);
  }
  return { ok: true, candidates };
}

/** The address in a `sonara://connect?server=…` link, or null when the link is anything else. */
export function parseDeepLink(link: string): { server: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "sonara:") return null;
  const action = (url.host || url.pathname).replace(/^\/+|\/+$/g, "").toLowerCase();
  if (action !== "connect") return null;
  const server = url.searchParams.get("server")?.trim();
  if (!server || !parseServerAddress(server).ok) return null;
  return { server };
}

/** Windows passes a clicked `sonara://` link as a command-line argument. */
export function findDeepLink(argv: readonly string[]): string | null {
  return argv.find((arg) => /^sonara:/i.test(arg)) ?? null;
}
