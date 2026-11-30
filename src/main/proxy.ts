import { Readable } from "node:stream";
import { classifyNetworkError } from "./server-check";
import { sessionFromSetCookie } from "./session-cookie";
import { headerList, upstreamRequest, type UpstreamResponse } from "./upstream";

/**
 * The player's API calls go to `sonara-app://app/api/…` (the same origin as the page, so no CORS and no cookies);
 * the main process forwards them to the connected server with the session token. Pure helpers here are tested; the
 * forwarding itself is exercised end to end.
 */

/** Request headers that describe the page, not the API call. */
const DROP_REQUEST = new Set([
  "host",
  "origin",
  "referer",
  "cookie",
  "authorization",
  "connection",
  "content-length",
  "accept-encoding",
  "sec-fetch-site",
  "sec-fetch-mode",
  "sec-fetch-dest",
  "sec-fetch-user",
]);

const DROP_RESPONSE = new Set(["set-cookie", "connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection", "trailer", "te"]);

export function forwardHeaders(source: Headers, token: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  source.forEach((value, name) => {
    if (!DROP_REQUEST.has(name.toLowerCase())) headers[name] = value;
  });
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

/** Chromium has already decoded the body, so the encoding and the encoded length no longer apply. */
export function responseHeaders(source: Record<string, string | string[]>): Headers {
  const headers = new Headers();
  const decoded = Boolean(source["content-encoding"]);
  for (const [name, value] of Object.entries(source)) {
    const lower = name.toLowerCase();
    if (DROP_RESPONSE.has(lower)) continue;
    if (decoded && (lower === "content-encoding" || lower === "content-length")) continue;
    for (const item of headerList(value)) headers.append(name, item);
  }
  return headers;
}

/** An API error envelope the web client understands, for when the server can't be reached. */
export function offlineResponse(error: unknown): Response {
  const failure = classifyNetworkError(error);
  return new Response(JSON.stringify({ error: { code: "offline", message: failure.message } }), {
    status: 503,
    headers: { "content-type": "application/json", "x-sonara-offline": "1" },
  });
}

export function hasNoBody(method: string, status: number): boolean {
  return method === "HEAD" || status === 204 || status === 304 || (status >= 100 && status < 200);
}

/**
 * The body as a web stream that reads from the server only as the page reads it. When the page drops it (the player
 * stops loading a song, skips it or seeks elsewhere), the request to the server is cancelled: otherwise its connection
 * stays taken, and after six of those (Chromium allows six per server) nothing loads until the app restarts.
 */
export function cancellableBody(body: Readable, abort: () => void): ReadableStream<Uint8Array> {
  const reader = (Readable.toWeb(body) as ReadableStream<Uint8Array>).getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel(reason) {
        abort();
        return reader.cancel(reason);
      },
    },
    { highWaterMark: 0 },
  );
}

export function toResponse(method: string, upstream: UpstreamResponse): Response {
  if (hasNoBody(method, upstream.status)) {
    upstream.body.resume();
    return new Response(null, { status: upstream.status, headers: responseHeaders(upstream.headers) });
  }
  return new Response(cancellableBody(upstream.body, upstream.abort), {
    status: upstream.status,
    headers: responseHeaders(upstream.headers),
  });
}

/** Forwards one page request to the server; a new or cleared session cookie goes to `onSession`. */
export async function proxyToServer(
  request: Request,
  origin: string,
  token: string | null,
  onSession: (token: string | null) => void,
): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : Buffer.from(await request.arrayBuffer());
  let upstream: UpstreamResponse;
  try {
    upstream = await upstreamRequest(`${origin}${url.pathname}${url.search}`, {
      method,
      headers: forwardHeaders(request.headers, token),
      body,
      signal: request.signal,
    });
  } catch (error) {
    return offlineResponse(error);
  }
  const session = sessionFromSetCookie(headerList(upstream.headers["set-cookie"]));
  if (session !== undefined) onSession(session);
  return toResponse(method, upstream);
}
