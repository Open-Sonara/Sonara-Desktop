import { Readable } from "node:stream";
import { net } from "electron";

export interface UpstreamResponse {
  status: number;
  headers: Record<string, string | string[]>;
  body: Readable;
}

export interface UpstreamInit {
  method: string;
  headers: Record<string, string>;
  body?: Buffer;
  signal?: AbortSignal;
}

/**
 * One request to the Sonara server through Chromium's network stack (system proxy settings and certificate store),
 * without the browser's cookie jar: the app sends its own `Authorization` header and reads `Set-Cookie` itself.
 */
export function upstreamRequest(url: string, init: UpstreamInit): Promise<UpstreamResponse> {
  return new Promise((resolve, reject) => {
    const request = net.request({
      url,
      method: init.method,
      credentials: "omit",
      useSessionCookies: false,
      redirect: "manual",
    });
    for (const [name, value] of Object.entries(init.headers)) {
      try {
        request.setHeader(name, value);
      } catch {
        // Headers Chromium sets itself (Host, Content-Length…) can't be set; they're not needed.
      }
    }
    const abort = () => request.abort();
    init.signal?.addEventListener("abort", abort, { once: true });
    request.on("redirect", (statusCode, _method, redirectUrl, headers) => {
      // Manual redirects arrive here; answer them to the caller like any other response.
      init.signal?.removeEventListener("abort", abort);
      request.abort();
      resolve({ status: statusCode, headers: { ...headers, location: redirectUrl }, body: Readable.from([]) });
    });
    request.on("response", (response) => {
      init.signal?.removeEventListener("abort", abort);
      resolve({ status: response.statusCode, headers: response.headers, body: response as unknown as Readable });
    });
    request.on("error", (error) => {
      init.signal?.removeEventListener("abort", abort);
      reject(error);
    });
    request.on("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
    request.end(init.body);
  });
}

export function headerList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function headerValue(headers: Record<string, string | string[]>, name: string): string | undefined {
  return headerList(headers[name])[0];
}
