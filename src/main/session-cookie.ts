/**
 * The Sonara server signs people in with a `sonara_session` cookie whose value is the session token, which also works
 * as `Authorization: Bearer <token>`. The app never keeps cookies: the API proxy reads this one from responses (sign-in,
 * the second sign-in step, demo, refresh, sign-out) and stores the token itself. Pure, so it is unit tested.
 */

export const SESSION_COOKIE = "sonara_session";

/**
 * What a response's `Set-Cookie` headers say about the session: a new token, `null` when the cookie is cleared
 * (sign-out), or `undefined` when they don't mention it.
 */
export function sessionFromSetCookie(headers: readonly string[], now: Date = new Date()): string | null | undefined {
  let result: string | null | undefined;
  for (const header of headers) {
    const [pair = "", ...attributes] = header.split(";");
    const eq = pair.indexOf("=");
    if (eq < 0 || pair.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    let value = pair.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    let expired = false;
    for (const attribute of attributes) {
      const [rawName = "", ...rest] = attribute.split("=");
      const name = rawName.trim().toLowerCase();
      const attrValue = rest.join("=").trim();
      if (name === "max-age" && Number(attrValue) <= 0) expired = true;
      if (name === "expires") {
        const when = Date.parse(attrValue);
        if (!Number.isNaN(when) && when <= now.getTime()) expired = true;
      }
    }
    result = !value || expired ? null : value;
  }
  return result;
}
