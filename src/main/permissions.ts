/**
 * Which browser permissions the connected server gets. Pure, so it is unit tested.
 *
 * Only the server's own origin is ever granted anything, so sign-in pages and the sandboxed frames modules use get
 * nothing. What is granted matches what the Sonara web UI uses:
 * - `media` (microphone only, main frame): "Listen" in song recognition;
 * - `clipboard-read` (main frame): pasting in the Flow editor;
 * - `clipboard-sanitized-write`: copy buttons;
 * - `fullscreen`: music videos and the Flow editor;
 * - `speaker-selection`: choosing the output device.
 */

export interface PermissionDetails {
  requestingOrigin: string | null;
  isMainFrame: boolean;
  /** For `media` requests: what the page asked for. */
  mediaTypes?: readonly string[];
}

export function allowPermission(permission: string, serverOrigin: string | null, details: PermissionDetails): boolean {
  if (!serverOrigin || details.requestingOrigin !== serverOrigin) return false;
  switch (permission) {
    case "fullscreen":
    case "clipboard-sanitized-write":
    case "speaker-selection":
      return true;
    case "clipboard-read":
      return details.isMainFrame;
    case "media": {
      const types = details.mediaTypes ?? [];
      return details.isMainFrame && types.length > 0 && types.every((t) => t === "audio");
    }
    default:
      return false;
  }
}
