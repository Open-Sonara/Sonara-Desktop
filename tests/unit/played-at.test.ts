import { describe, expect, it } from "vitest";
import { playedAt } from "../../src/renderer/features/history/played-at";

// Tuesday 1 December 2026, 10 PM, local time.
const now = new Date(2026, 11, 1, 22, 0);
const at = (...parts: [number, number, number, number, number, number?]) => new Date(parts[0], parts[1], parts[2], parts[3], parts[4], parts[5] ?? 0).toISOString();
// Newer ICU puts a narrow space before AM/PM.
const said = (iso: string) => playedAt(iso, now, "en-US").replace(/\s+/g, " ");

describe("when a song played", () => {
  it("is minutes ago within the hour", () => {
    expect(said(at(2026, 11, 1, 21, 59, 40))).toBe("just now");
    expect(said(at(2026, 11, 1, 21, 48))).toBe("12 minutes ago");
  });

  it("is today, yesterday or the weekday with the time within the week", () => {
    expect(said(at(2026, 11, 1, 9, 5))).toBe("Today, 9:05 AM");
    expect(said(at(2026, 10, 30, 23, 30))).toBe("Yesterday, 11:30 PM");
    expect(said(at(2026, 10, 27, 18, 0))).toBe("Friday, 6:00 PM");
  });

  it("is the date after that, with the year when it isn't this one", () => {
    expect(said(at(2026, 10, 20, 18, 0))).toBe("Nov 20");
    expect(said(at(2025, 11, 31, 18, 0))).toBe("Dec 31, 2025");
  });

  it("is empty for a date it can't read", () => {
    expect(playedAt("not a date", now)).toBe("");
  });
});
