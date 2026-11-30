import { ChevronLeft, ChevronRight, Download, Home, LogOut, Search, Server, Settings, WifiOff } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { menuContent, menuItem, menuSeparator } from "@/components/track-menu";
import { IconButton, Tooltip } from "@/components/ui";
import { useLoadedAppState } from "@/desktop/app-state";
import { useAuth } from "@/lib/auth/auth-provider";
import { cn } from "@/lib/utils";
import { back, forward, navigate, splitPath, useLocation } from "@/router";

/** Leaves room for Windows' own minimize, maximize and close buttons (the title bar overlay). */
function useControlsInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const overlay = (navigator as Navigator & { windowControlsOverlay?: EventTarget & { visible: boolean; getTitlebarAreaRect(): DOMRect } })
      .windowControlsOverlay;
    if (!overlay) return;
    const update = () => {
      if (!overlay.visible) return setInset(0);
      const rect = overlay.getTitlebarAreaRect();
      setInset(Math.max(0, window.innerWidth - rect.x - rect.width));
    };
    update();
    overlay.addEventListener("geometrychange", update);
    window.addEventListener("resize", update);
    return () => {
      overlay.removeEventListener("geometrychange", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return inset;
}

function SearchBox() {
  const location = useLocation();
  const { pathname, search } = splitPath(location);
  const onSearch = pathname === "/search";
  const [value, setValue] = useState(onSearch ? (search.get("q") ?? "") : "");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!onSearch) setValue("");
  }, [onSearch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (q: string) => navigate(`/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, { replace: onSearch });
  return (
    <form
      role="search"
      className="app-no-drag relative w-full max-w-[460px]"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        go(value);
      }}
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          go(e.target.value);
        }}
        onFocus={() => !onSearch && go(value)}
        placeholder="What do you want to play?"
        aria-label="Search"
        className="h-10 w-full rounded-full border border-transparent bg-raised pl-11 pr-4 text-sm text-fg placeholder:text-muted hover:border-line hover:bg-hover focus:border-white/40 focus:bg-hover focus:outline-none"
      />
    </form>
  );
}

function AccountMenu() {
  const { user, signOut } = useAuth();
  const state = useLoadedAppState();
  const name = user ? user.display_name || user.username : "Offline";
  const initial = name.slice(0, 1).toUpperCase();
  return (
    <DropdownMenu.Root modal={false}>
      <Tooltip label={name} side="bottom">
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            aria-label={`Account: ${name}`}
            className="app-no-drag grid size-9 place-items-center rounded-full bg-raised p-1 hover:scale-105"
          >
            <span className="grid size-full place-items-center rounded-full bg-brand text-[13px] font-bold text-brand-fg">{initial}</span>
          </button>
        </DropdownMenu.Trigger>
      </Tooltip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={menuContent} align="end" sideOffset={6}>
          <div className="px-2.5 py-2">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-xs text-muted">{state.server ? new URL(state.server.origin).host : ""}</p>
          </div>
          <DropdownMenu.Separator className={menuSeparator} />
          <DropdownMenu.Item className={menuItem} onSelect={() => navigate("/downloads")}>
            <Download className="size-4" aria-hidden /> Downloads
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => navigate("/settings")}>
            <Settings className="size-4" aria-hidden /> Settings
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => navigate("/servers")}>
            <Server className="size-4" aria-hidden /> Change server
          </DropdownMenu.Item>
          <DropdownMenu.Separator className={menuSeparator} />
          <DropdownMenu.Item className={menuItem} onSelect={() => void signOut()}>
            <LogOut className="size-4" aria-hidden /> Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The window's top bar: back and forward, Home, search, the account menu. It also moves the window. */
export function TitleBar() {
  const inset = useControlsInset();
  const { pathname } = splitPath(useLocation());
  const { offline } = useAuth();
  const state = useLoadedAppState();
  return (
    <header className="app-drag flex h-12 shrink-0 items-center gap-2 pl-3" style={{ paddingRight: Math.max(inset, 12) + 8, paddingLeft: state.platform === "darwin" ? 84 : undefined }}>
      <div className="app-no-drag flex items-center gap-1">
        <IconButton label="Back" size="sm" onClick={back} tooltip="Back (Alt+←)" className="bg-panel">
          <ChevronLeft className="size-5" aria-hidden />
        </IconButton>
        <IconButton label="Forward" size="sm" onClick={forward} tooltip="Forward (Alt+→)" className="bg-panel">
          <ChevronRight className="size-5" aria-hidden />
        </IconButton>
      </div>
      <div className="flex flex-1 items-center justify-center gap-2">
        <IconButton
          label="Home"
          size="lg"
          onClick={() => navigate("/")}
          className={cn("app-no-drag bg-raised hover:scale-105", pathname === "/" && "text-fg")}
        >
          <Home className="size-5" fill={pathname === "/" ? "currentColor" : "none"} aria-hidden />
        </IconButton>
        <SearchBox />
      </div>
      {offline && (
        <span className="app-no-drag flex items-center gap-1.5 rounded-full bg-raised px-3 py-1.5 text-xs font-medium text-muted" role="status">
          <WifiOff className="size-3.5" aria-hidden /> Offline
        </span>
      )}
      <AccountMenu />
    </header>
  );
}
