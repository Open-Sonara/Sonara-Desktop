import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ net: {}, protocol: {} }));

const { AccountStore } = await import("../../src/main/accounts");
const { contentSecurityPolicy } = await import("../../src/main/app-protocol");
const { parseRange, streamedTrackId } = await import("../../src/main/offline-store");
const { cancellableBody, forwardHeaders, hasNoBody, offlineResponse, responseHeaders } = await import("../../src/main/proxy");
const { sessionFromSetCookie } = await import("../../src/main/session-cookie");

describe("sessionFromSetCookie", () => {
  it("reads a new session token", () => {
    expect(sessionFromSetCookie(["sonara_session=abc123; HttpOnly; Path=/; SameSite=Lax", "sonara_csrf=x; Path=/"])).toBe("abc123");
  });

  it("sees a cleared cookie as signed out", () => {
    expect(sessionFromSetCookie(['sonara_session=""; Max-Age=0; Path=/'])).toBeNull();
    expect(sessionFromSetCookie(["sonara_session=abc; Expires=Thu, 01 Jan 1970 00:00:00 GMT"])).toBeNull();
  });

  it("ignores responses that don't mention it", () => {
    expect(sessionFromSetCookie([])).toBeUndefined();
    expect(sessionFromSetCookie(["sonara_csrf=x"])).toBeUndefined();
    expect(sessionFromSetCookie(["sonara_session_extra=x"])).toBeUndefined();
  });
});

describe("AccountStore", () => {
  const codec = { available: () => true, encrypt: (s: string) => `enc:${Buffer.from(s).toString("base64")}`, decrypt: (s: string) => Buffer.from(s.slice(4), "base64").toString() };

  it("keeps one encrypted token per server", () => {
    const file = join(mkdtempSync(join(tmpdir(), "sonara-accounts-")), "accounts.json");
    const store = new AccountStore(file, codec);
    store.setToken("https://a.example", "secret-a");
    store.setToken("https://b.example", "secret-b");
    expect(readFileSync(file, "utf8")).not.toContain("secret-a");
    const again = new AccountStore(file, codec);
    expect(again.token("https://a.example")).toBe("secret-a");
    again.setToken("https://a.example", null);
    expect(new AccountStore(file, codec).token("https://a.example")).toBeNull();
    expect(new AccountStore(file, codec).token("https://b.example")).toBe("secret-b");
  });

  it("asks to sign in again when a token can't be decrypted", () => {
    const file = join(mkdtempSync(join(tmpdir(), "sonara-accounts-")), "accounts.json");
    new AccountStore(file, codec).setToken("https://a.example", "secret");
    const broken = { ...codec, decrypt: () => { throw new Error("other machine"); } };
    expect(new AccountStore(file, broken).token("https://a.example")).toBeNull();
  });

  it("remembers whose session a token is, and forgets it with the token or for a new one", () => {
    const file = join(mkdtempSync(join(tmpdir(), "sonara-accounts-")), "accounts.json");
    const store = new AccountStore(file, codec);
    store.setToken("https://a.example", "session-1");
    expect(store.user("https://a.example")).toBeNull();
    store.setUser("https://a.example", "user-a", "session-1");
    expect(new AccountStore(file, codec).user("https://a.example")).toBe("user-a");
    // An answer about an older session doesn't count.
    store.setToken("https://a.example", "session-2");
    expect(store.user("https://a.example")).toBeNull();
    store.setUser("https://a.example", "user-a", "session-1");
    expect(store.user("https://a.example")).toBeNull();
    store.setUser("https://a.example", "user-b", "session-2");
    expect(store.user("https://a.example")).toBe("user-b");
    store.setToken("https://a.example", null);
    expect(store.user("https://a.example")).toBeNull();
  });
});

describe("proxy helpers", () => {
  it("forwards API headers with the token, not the page's own", () => {
    const headers = forwardHeaders(new Headers({ accept: "application/json", range: "bytes=0-", cookie: "x=1", origin: "sonara-app://app", authorization: "Bearer page" }), "tok");
    expect(headers).toEqual({ accept: "application/json", range: "bytes=0-", authorization: "Bearer tok" });
    expect(forwardHeaders(new Headers({ accept: "*/*" }), null)).toEqual({ accept: "*/*" });
  });

  it("drops cookies, hop-by-hop headers and the encoding Chromium already undid", () => {
    const headers = responseHeaders({ "content-type": "application/json", "content-encoding": "gzip", "content-length": "120", "set-cookie": ["a=1"], connection: "keep-alive" });
    expect([...headers.keys()]).toEqual(["content-type"]);
    const media = responseHeaders({ "content-type": "audio/flac", "content-length": "5000", "content-range": "bytes 0-4999/9000" });
    expect(media.get("content-length")).toBe("5000");
    expect(media.get("content-range")).toBe("bytes 0-4999/9000");
  });

  it("answers an unreachable server with the API's error envelope", async () => {
    const response = offlineResponse(new Error("net::ERR_CONNECTION_REFUSED"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "offline" } });
  });

  it("reads the body as the page reads it, and cancels the server request when the page drops it", async () => {
    const { Readable } = await import("node:stream");
    const abort = vi.fn();
    const reader = cancellableBody(Readable.from([Buffer.from("one"), Buffer.from("two"), Buffer.from("three")]), abort).getReader();
    expect(Buffer.from((await reader.read()).value!).toString()).toBe("one");
    await reader.cancel();
    expect(abort).toHaveBeenCalledOnce();

    const whole = cancellableBody(Readable.from([Buffer.from("a"), Buffer.from("b")]), abort);
    expect(await new Response(whole).text()).toBe("ab");
    expect(abort).toHaveBeenCalledOnce();
  });

  it("knows which answers have no body", () => {
    expect(hasNoBody("HEAD", 200)).toBe(true);
    expect(hasNoBody("GET", 204)).toBe(true);
    expect(hasNoBody("GET", 304)).toBe(true);
    expect(hasNoBody("GET", 200)).toBe(false);
  });
});

describe("offline helpers", () => {
  it("parses byte ranges", () => {
    expect(parseRange("bytes=0-", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=100-199", 1000)).toEqual({ start: 100, end: 199 });
    expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=2000-", 1000)).toBeNull();
    expect(parseRange("items=0-1", 1000)).toBeNull();
    expect(parseRange(null, 1000)).toBeNull();
  });

  it("recognises track streams", () => {
    expect(streamedTrackId("/api/v1/tracks/44444444-4444-4444-8444-444444444441/stream")).toBe("44444444-4444-4444-8444-444444444441");
    expect(streamedTrackId("/api/v1/tracks/44444444-4444-4444-8444-444444444441/lyrics")).toBeNull();
    expect(streamedTrackId("/api/v1/tracks/../stream")).toBeNull();
  });
});

describe("contentSecurityPolicy", () => {
  it("allows the app's own files and the server's socket only", () => {
    const csp = contentSecurityPolicy("https://music.example.com");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'self' wss://music.example.com");
    expect(contentSecurityPolicy("http://192.168.1.20:8080")).toContain("connect-src 'self' ws://192.168.1.20:8080");
    expect(contentSecurityPolicy(null)).toContain("connect-src 'self';");
  });
});
