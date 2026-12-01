function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const DAY_MS = 86_400_000;

/**
 * When a song played, the way a person says it: "just now" and "12 minutes ago" within the hour, then "Today, 9:40 PM",
 * "Yesterday, 9:40 PM", the weekday within the week, and the date after that (with the year when it isn't this one).
 */
export function playedAt(iso: string, now: Date = new Date(), locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const ago = now.getTime() - date.getTime();
  if (ago < 45_000) return "just now";
  if (ago < 60 * 60_000) return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.max(1, Math.round(ago / 60_000)), "minute");
  const time = date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (days <= 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  if (days < 7) return `${date.toLocaleDateString(locale, { weekday: "long" })}, ${time}`;
  return date.toLocaleDateString(locale, date.getFullYear() === now.getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}
