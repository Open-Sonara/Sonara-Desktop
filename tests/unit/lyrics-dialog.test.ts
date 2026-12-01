import { describe, expect, it } from "vitest";
import { looksTimed } from "../../src/renderer/features/lyrics/lyrics-dialog";

describe("written lyrics", () => {
  it("are timed when most lines start with a time", () => {
    expect(looksTimed("[00:12.30] City lights in the rear view\n[00:15.00] Radio low\n\n[00:18.2] Every sign says keep going")).toBe(true);
    expect(looksTimed("[01:02] Line one\nLine two")).toBe(true);
  });

  it("are plain otherwise", () => {
    expect(looksTimed("City lights in the rear view\nRadio low, just me and you")).toBe(false);
    expect(looksTimed("[Chorus]\nCity lights\nRadio low")).toBe(false);
    expect(looksTimed("")).toBe(false);
  });
});
