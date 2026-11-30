import { describe, expect, it } from "vitest";
import { displayHost, findDeepLink, isLocalHost, parseDeepLink, parseServerAddress } from "../../src/main/server-address";

describe("parseServerAddress", () => {
  it("tries https for a bare public host", () => {
    expect(parseServerAddress("music.example.com")).toEqual({ ok: true, candidates: ["https://music.example.com"] });
  });

  it("keeps an explicit scheme and drops path, query and default port", () => {
    expect(parseServerAddress("  https://Music.Example.com:443/login?next=/ ")).toEqual({ ok: true, candidates: ["https://music.example.com"] });
    expect(parseServerAddress("http://music.example.com")).toEqual({ ok: true, candidates: ["http://music.example.com"] });
  });

  it("falls back to http for addresses on a home network", () => {
    expect(parseServerAddress("192.168.1.20:8080")).toEqual({
      ok: true,
      candidates: ["https://192.168.1.20:8080", "http://192.168.1.20:8080"],
    });
    expect(parseServerAddress("nas.local")).toEqual({ ok: true, candidates: ["https://nas.local", "http://nas.local"] });
    expect(parseServerAddress("localhost:3000")).toEqual({ ok: true, candidates: ["https://localhost:3000", "http://localhost:3000"] });
  });

  it("doesn't add an http fallback when https was typed", () => {
    expect(parseServerAddress("https://192.168.1.20")).toEqual({ ok: true, candidates: ["https://192.168.1.20"] });
  });

  it("rejects empty input, spaces, other schemes and credentials", () => {
    expect(parseServerAddress("   ")).toMatchObject({ ok: false });
    expect(parseServerAddress("music example.com")).toMatchObject({ ok: false });
    expect(parseServerAddress("ftp://music.example.com")).toMatchObject({ ok: false, message: expect.stringContaining("https://") });
    expect(parseServerAddress("file:///C:/Windows")).toMatchObject({ ok: false });
    expect(parseServerAddress("https://zoey:secret@music.example.com")).toMatchObject({ ok: false, message: expect.stringContaining("sign in") });
  });
});

describe("isLocalHost", () => {
  it.each(["localhost", "127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.1", "192.168.0.10", "169.254.1.1", "100.64.0.1", "nas", "jukebox.lan", "music.home.arpa", "[::1]", "[fd12::1]", "[fe80::1]"])(
    "%s is local",
    (host) => expect(isLocalHost(host)).toBe(true),
  );

  it.each(["music.example.com", "8.8.8.8", "172.32.0.1", "100.128.0.1", "[2001:db8::1]", "local.example.com"])("%s is not local", (host) =>
    expect(isLocalHost(host)).toBe(false),
  );
});

describe("deep links", () => {
  it("reads the server from sonara://connect", () => {
    expect(parseDeepLink("sonara://connect?server=https%3A%2F%2Fmusic.example.com")).toEqual({ server: "https://music.example.com" });
    expect(parseDeepLink("sonara://connect/?server=music.example.com")).toEqual({ server: "music.example.com" });
  });

  it("ignores other links and bad addresses", () => {
    expect(parseDeepLink("sonara://play?track=1")).toBeNull();
    expect(parseDeepLink("sonara://connect")).toBeNull();
    expect(parseDeepLink("sonara://connect?server=javascript%3Aalert(1)")).toBeNull();
    expect(parseDeepLink("https://connect?server=music.example.com")).toBeNull();
    expect(parseDeepLink("not a url")).toBeNull();
  });

  it("finds the link among Windows command-line arguments", () => {
    expect(findDeepLink(["C:\\Sonara\\Sonara.exe", "--hidden", "sonara://connect?server=x.example"])).toBe("sonara://connect?server=x.example");
    expect(findDeepLink(["Sonara.exe"])).toBeNull();
  });
});

it("displayHost shows host and port", () => {
  expect(displayHost("https://music.example.com:8443")).toBe("music.example.com:8443");
});
