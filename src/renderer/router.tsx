/**
 * A small hash router: the player's pages are `#/album/…`, `#/search`, and the window's history (back and forward,
 * including the mouse buttons and Alt+←/→) moves between them. No URL bar, so nothing more is needed.
 */
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";

/** The current page, for code outside React. */
export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, "");
  return hash.startsWith("/") ? hash : "/";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The current page, e.g. `/album/123?tab=x`. */
export function useLocation(): string {
  return useSyncExternalStore(subscribe, currentPath, () => "/");
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = `#${to.startsWith("/") ? to : `/${to}`}`;
  if (options.replace) window.location.replace(target);
  else window.location.hash = target;
}

export function back(): void {
  window.history.back();
}

export function forward(): void {
  window.history.forward();
}

export function splitPath(location: string): { pathname: string; search: URLSearchParams } {
  const [pathname = "/", query = ""] = location.split("?");
  return { pathname, search: new URLSearchParams(query) };
}

/** `/album/:id` against `/album/123` → `{ id: "123" }`, or null. */
export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean);
  const b = pathname.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    const part = a[i]!;
    const value = b[i]!;
    if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return null;
  }
  return params;
}

export function Link({
  to,
  children,
  onClick,
  ...rest
}: { to: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <a
      href={`#${to}`}
      draggable={false}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
