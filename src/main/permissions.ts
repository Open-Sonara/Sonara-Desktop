/**
 * Which browser permissions the player gets. Pure, so it is unit tested.
 *
 * Only the app's own page is ever granted anything (never the video players it embeds), and only what the player uses:
 * full screen for videos and Now Playing, copying share links, and choosing the audio output device.
 */

export interface PermissionDetails {
  requestingOrigin: string | null;
  isMainFrame: boolean;
}

const GRANTED = new Set(["fullscreen", "clipboard-sanitized-write", "speaker-selection"]);

export function allowPermission(permission: string, appOrigin: string, details: PermissionDetails): boolean {
  return details.requestingOrigin === appOrigin && GRANTED.has(permission);
}
