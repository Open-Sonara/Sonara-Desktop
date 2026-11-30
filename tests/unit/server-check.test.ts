import { describe, expect, it } from "vitest";
import { checkCandidates, checkServer, classifyNetworkError, interpretInfo, type FetchLike } from "../../src/main/server-check";

const INFO = JSON.stringify({ name: "Sonara", version: "1.2.0", api_version: "v1", setup_completed: true });

function fakeFetch(routes: Record<string, { status?: number; body?: string; url?: string } | Error>): FetchLike {
  return async (url) => {
    const route = routes[url];
    if (!route) throw new TypeError("net::ERR_CONNECTION_REFUSED");
    if (route instanceof Error) throw route;
    return { status: route.status ?? 200, url: route.url ?? url, text: async () => route.body ?? INFO };
  };
}

describe("interpretInfo", () => {
  it("accepts a Sonara server", () => {
    expect(interpretInfo(200, INFO)).toEqual({ ok: true, version: "1.2.0" });
  });

  it("rejects other servers", () => {
    expect(interpretInfo(200, "<html>")).toMatchObject({ ok: false, kind: "not-sonara" });
    expect(interpretInfo(200, JSON.stringify({ name: "Jellyfin", api_version: "v1" }))).toMatchObject({ ok: false, kind: "not-sonara" });
    expect(interpretInfo(404, "")).toMatchObject({ ok: false, kind: "not-sonara" });
  });

  it("explains server errors and newer APIs", () => {
    expect(interpretInfo(502, "Bad gateway")).toMatchObject({ ok: false, kind: "server-error", message: expect.stringContaining("502") });
    expect(interpretInfo(200, JSON.stringify({ name: "Sonara", api_version: "v2" }))).toMatchObject({ ok: false, kind: "unsupported" });
  });
});

describe("classifyNetworkError", () => {
  it("recognises certificate, name and offline errors", () => {
    expect(classifyNetworkError(new TypeError("net::ERR_CERT_AUTHORITY_INVALID")).kind).toBe("certificate");
    expect(classifyNetworkError(new Error("ERR_NAME_NOT_RESOLVED")).message).toContain("spelling");
    expect(classifyNetworkError(new Error("net::ERR_INTERNET_DISCONNECTED")).message).toContain("offline");
    const timeout = new Error("The operation timed out.");
    timeout.name = "TimeoutError";
    expect(classifyNetworkError(timeout).message).toContain("in time");
    expect(classifyNetworkError(new Error("net::ERR_CONNECTION_REFUSED")).kind).toBe("unreachable");
  });
});

describe("checkServer", () => {
  it("returns the final origin after an http → https redirect", async () => {
    const fetch = fakeFetch({ "http://music.example.com/api/v1/system/info": { url: "https://music.example.com/api/v1/system/info" } });
    expect(await checkServer("http://music.example.com", fetch)).toEqual({ ok: true, origin: "https://music.example.com", version: "1.2.0" });
  });

  it("refuses a redirect to an unencrypted address", async () => {
    const fetch = fakeFetch({ "https://music.example.com/api/v1/system/info": { url: "http://music.example.com/api/v1/system/info" } });
    expect(await checkServer("https://music.example.com", fetch)).toMatchObject({ ok: false });
  });

  it("treats a redirect elsewhere (a login portal) as not Sonara", async () => {
    const fetch = fakeFetch({ "https://music.example.com/api/v1/system/info": { url: "https://sso.example.com/login" } });
    expect(await checkServer("https://music.example.com", fetch)).toMatchObject({ ok: false, kind: "not-sonara" });
  });
});

describe("checkCandidates", () => {
  it("uses the http fallback when https doesn't answer", async () => {
    const fetch = fakeFetch({ "http://192.168.1.20:8080/api/v1/system/info": {} });
    expect(await checkCandidates(["https://192.168.1.20:8080", "http://192.168.1.20:8080"], fetch)).toEqual({
      ok: true,
      origin: "http://192.168.1.20:8080",
      version: "1.2.0",
    });
  });

  it("reports the most telling failure", async () => {
    const fetch = fakeFetch({
      "https://nas.local/api/v1/system/info": new TypeError("net::ERR_CERT_AUTHORITY_INVALID"),
    });
    expect(await checkCandidates(["https://nas.local", "http://nas.local"], fetch)).toMatchObject({ ok: false, kind: "certificate" });
  });
});
