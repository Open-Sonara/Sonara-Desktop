import type { PublicArtworkLink } from "@/lib/api/types";

const ARTWORK_ID = /\/artwork\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?=[/?#]|$)/i;

/** The cover's id in an address from the server (`/api/v1/artwork/<id>?size=…`), or null. */
export function artworkIdOf(url: string | null | undefined): string | null {
  const match = url ? ARTWORK_ID.exec(url) : null;
  return match ? match[1]!.toLowerCase() : null;
}

/**
 * The server's public cover link as a full address: as it comes when the server knows its public address
 * (`SONARA_PUBLIC_URL`), otherwise on the address this app uses for the server. The main process still checks that
 * Discord could load it (https, not a home network).
 */
export function absoluteCoverLink(link: PublicArtworkLink | null | undefined, origin: string | null | undefined): string | null {
  if (!link?.url) return null;
  try {
    return link.absolute ? new URL(link.url).href : origin ? new URL(link.url, origin).href : null;
  } catch {
    return null;
  }
}
