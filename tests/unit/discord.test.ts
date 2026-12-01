import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildActivity, decodeFrames, DiscordPresence, discordAppId, encodeFrame, ipcPaths, Op, SONARA_ICON } from "../../src/main/discord";
import type { DiscordStatus, PresenceState } from "../../src/shared/ipc";

const playing: PresenceState = { playing: true, title: "Midnight Drive", artist: "Nova Lines", album: "Night Signals", durationMs: 219_000, positionMs: 62_000 };

describe("Discord messages", () => {
  it("frames JSON with its opcode and length, and reads frames back across chunks", () => {
    const a = encodeFrame(Op.Handshake, { v: 1, client_id: "123" });
    const b = encodeFrame(Op.Frame, { cmd: "SET_ACTIVITY" });
    const joined = Buffer.concat([a, b]);
    const first = decodeFrames(joined.subarray(0, a.length + 5));
    expect(first.frames).toEqual([{ op: 0, data: { v: 1, client_id: "123" } }]);
    const second = decodeFrames(Buffer.concat([first.rest, joined.subarray(a.length + 5)]));
    expect(second.frames).toEqual([{ op: 1, data: { cmd: "SET_ACTIVITY" } }]);
    expect(second.rest.length).toBe(0);
  });

  it("knows where Discord listens", () => {
    expect(ipcPaths("win32", {})[0]).toBe("\\\\?\\pipe\\discord-ipc-0");
    expect(ipcPaths("linux", { XDG_RUNTIME_DIR: "/run/user/1000" })).toContain(join("/run/user/1000", "discord-ipc-0"));
    expect(ipcPaths("linux", { SONARA_DESKTOP_DISCORD_IPC: "/tmp/x" })).toEqual(["/tmp/x"]);
    expect(discordAppId({ SONARA_DESKTOP_DISCORD_APP_ID: " 42 " })).toBe("42");
  });
});

describe("what Discord shows", () => {
  it("is the song, its artist and album, and how far along it is", () => {
    expect(buildActivity(playing, 1_000_000)).toEqual({
      type: 2,
      status_display_type: 2,
      details: "Midnight Drive by Nova Lines",
      state: "Night Signals",
      assets: { large_image: SONARA_ICON, large_text: "Night Signals" },
      timestamps: { start: 938_000, end: 1_157_000 },
    });
  });

  it("is nothing while paused or with nothing playing", () => {
    expect(buildActivity({ ...playing, playing: false })).toBeNull();
    expect(buildActivity(null)).toBeNull();
  });

  it("keeps each line between 2 and 128 characters", () => {
    const activity = buildActivity({ ...playing, title: "X", artist: null, album: null, positionMs: null });
    expect((activity?.details as string).length).toBe(2);
    expect(activity?.state).toBe("Sonara");
    expect(activity?.timestamps).toBeUndefined();
    expect((buildActivity({ ...playing, title: "a".repeat(300) })?.details as string).length).toBe(128);
  });
});

describe("the Discord connection", () => {
  let server: Server | null = null;
  afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

  function fakeDiscord(path: string) {
    const received: { op: number; data: { cmd?: string; client_id?: string; args?: { activity: unknown } } }[] = [];
    const sockets: Socket[] = [];
    server = createServer((socket) => {
      sockets.push(socket);
      let buffer: Buffer = Buffer.alloc(0);
      socket.on("data", (chunk: Buffer) => {
        const { frames, rest } = decodeFrames(Buffer.concat([buffer, chunk]));
        buffer = rest;
        for (const frame of frames) {
          received.push(frame as (typeof received)[number]);
          if (frame.op === Op.Handshake) socket.write(encodeFrame(Op.Frame, { cmd: "DISPATCH", evt: "READY", data: {} }));
        }
      });
    });
    return new Promise<{ received: typeof received; sockets: Socket[] }>((done) => server!.listen(path, () => done({ received, sockets })));
  }

  it("shakes hands with Sonara's application, then shows what's playing and clears it", async () => {
    const path = process.platform === "win32" ? `\\\\?\\pipe\\sonara-test-${process.pid}-${Date.now()}` : join(tmpdir(), `sonara-test-${process.pid}-${Date.now()}`);
    const discord = await fakeDiscord(path);
    const statuses: DiscordStatus[] = [];
    const presence = new DiscordPresence("app-1", (s) => statuses.push(s), [path]);
    presence.update(playing);
    presence.setEnabled(true);
    await expect.poll(() => discord.received.filter((f) => f.data?.cmd === "SET_ACTIVITY").length).toBe(1);
    expect(discord.received[0]).toMatchObject({ op: Op.Handshake, data: { client_id: "app-1" } });
    expect(discord.received[1]?.data.args?.activity).toMatchObject({ details: "Midnight Drive by Nova Lines", state: "Night Signals" });
    expect(statuses).toContain("connected");

    presence.update({ ...playing, playing: false });
    await expect.poll(() => discord.received.at(-1)?.data.args?.activity).toBeNull();
    presence.setEnabled(false);
    expect(presence.status).toBe("off");
    presence.dispose();
  });

  it("says Discord isn't running when nothing listens", () => {
    const statuses: DiscordStatus[] = [];
    const presence = new DiscordPresence("app-1", (s) => statuses.push(s), [], 60_000);
    presence.setEnabled(true);
    expect(presence.status).toBe("not-running");
    presence.dispose();
  });

  it("isn't offered without Sonara's Discord application", () => {
    const presence = new DiscordPresence("", () => undefined, ["unused"]);
    presence.setEnabled(true);
    expect(presence.status).toBe("unavailable");
    presence.dispose();
  });
});
