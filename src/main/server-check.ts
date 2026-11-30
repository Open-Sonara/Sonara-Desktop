import type { ConnectFailure, ConnectResult } from "../shared/ipc";

/** Public on every Sonara server; answers `{"name": "Sonara", "version": …, "api_version": "v1", …}`. */
export const INFO_PATH = "/api/v1/system/info";
export const SUPPORTED_API_VERSION = "v1";

const NOT_SONARA: ConnectFailure = {
  ok: false,
  kind: "not-sonara",
  message: "Something answered at this address, but it isn’t a Sonara server. Check the address you open Sonara at in a browser.",
};

/** Reads the answer to `GET /api/v1/system/info`. */
export function interpretInfo(status: number, body: string): { ok: true; version: string } | ConnectFailure {
  if (status >= 500) {
    return {
      ok: false,
      kind: "server-error",
      message: `The server answered with an error (${status}). If Sonara is starting or updating, try again in a minute.`,
    };
  }
  if (status !== 200) return NOT_SONARA;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return NOT_SONARA;
  }
  if (!data || typeof data !== "object") return NOT_SONARA;
  const info = data as Record<string, unknown>;
  if (info.name !== "Sonara" || typeof info.api_version !== "string") return NOT_SONARA;
  if (info.api_version !== SUPPORTED_API_VERSION) {
    return {
      ok: false,
      kind: "unsupported",
      message: `This server uses Sonara API ${info.api_version}, which this version of the app doesn’t support. Update the app and try again.`,
    };
  }
  const version = typeof info.version === "string" && info.version.length <= 64 ? info.version : "unknown";
  return { ok: true, version };
}

/** Chromium network errors (`net::ERR_…`) and timeouts, in words. */
export function classifyNetworkError(error: unknown): ConnectFailure {
  const name = error instanceof Error ? error.name : "";
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : String(error);
  if (/ERR_CERT_|ERR_SSL_|ERR_BAD_SSL/.test(text)) {
    return {
      ok: false,
      kind: "certificate",
      message:
        "The server’s security certificate isn’t trusted, so the connection was stopped. Give the server a valid certificate (for example from Let’s Encrypt), or use its http:// address on your home network.",
    };
  }
  if (/ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED/.test(text)) {
    return { ok: false, kind: "unreachable", message: "Couldn’t find a server at this address. Check the spelling." };
  }
  if (/ERR_INTERNET_DISCONNECTED/.test(text)) {
    return { ok: false, kind: "unreachable", message: "This computer is offline. Connect to the internet or your home network and try again." };
  }
  if (name === "TimeoutError" || name === "AbortError" || /ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT/.test(text)) {
    return {
      ok: false,
      kind: "unreachable",
      message: "The server didn’t answer in time. Check that it’s running and that this computer can reach it.",
    };
  }
  return {
    ok: false,
    kind: "unreachable",
    message: "Couldn’t connect to the server. Check that it’s running and that this computer can reach it.",
  };
}

export type FetchLike = (url: string, init: { signal: AbortSignal; redirect: "follow"; headers: Record<string, string> }) => Promise<{
  status: number;
  url: string;
  text: () => Promise<string>;
}>;

/** Asks one origin whether it is a Sonara server. A redirect (http → https, a moved domain) gives the final origin. */
export async function checkServer(origin: string, fetchFn: FetchLike, timeoutMs = 10_000): Promise<ConnectResult> {
  const requested = new URL(INFO_PATH, origin);
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchFn(requested.href, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
      headers: { accept: "application/json" },
    });
  } catch (error) {
    return classifyNetworkError(error);
  }
  let final: URL;
  try {
    final = new URL(response.url || requested.href);
  } catch {
    return NOT_SONARA;
  }
  if (final.pathname !== INFO_PATH) return NOT_SONARA;
  if (requested.protocol === "https:" && final.protocol === "http:") {
    return {
      ok: false,
      kind: "not-sonara",
      message: "The server sent this app from its secure address to an unencrypted one, so the connection was stopped.",
    };
  }
  let body: string;
  try {
    body = await response.text();
  } catch (error) {
    return classifyNetworkError(error);
  }
  const result = interpretInfo(response.status, body);
  return result.ok ? { ok: true, origin: final.origin, version: result.version } : result;
}

/**
 * Tries each candidate origin in turn. When all fail, the most telling failure wins: "this isn't Sonara" or a
 * certificate problem says more than "couldn't connect" to a fallback address.
 */
export async function checkCandidates(candidates: readonly string[], fetchFn: FetchLike, timeoutMs?: number): Promise<ConnectResult> {
  const failures: ConnectFailure[] = [];
  for (const origin of candidates) {
    const result = await checkServer(origin, fetchFn, timeoutMs);
    if (result.ok) return result;
    failures.push(result);
  }
  return failures.find((f) => f.kind !== "unreachable") ?? failures[0] ?? { ok: false, kind: "invalid", message: "Enter your server’s address." };
}
