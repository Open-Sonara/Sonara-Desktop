import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { desktop, type ConnectResult } from "@/desktop/api";
import { useLoadedAppState } from "@/desktop/app-state";
import { navigate } from "@/router";
import { cn } from "@/lib/utils";
import { OnboardingFrame } from "./onboarding-frame";

function host(origin: string): string {
  try {
    return new URL(origin.includes("://") ? origin : `https://${origin}`).host;
  } catch {
    return origin;
  }
}

/** Choose the Sonara server: type its address, or pick one used before. */
export function ServersScreen() {
  const state = useLoadedAppState();
  const [address, setAddress] = useState(state.prefill ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.prefill) setAddress(state.prefill);
  }, [state.prefill]);
  useEffect(() => input.current?.focus(), []);

  const finish = (result: ConnectResult, label: string) => {
    if (result.ok) {
      if (result.origin !== state.server?.origin) {
        // Another server: start the player afresh, so nothing of the previous server's library or queue stays.
        window.location.replace("#/");
        window.location.reload();
        return;
      }
      // The gate shows sign-in (or the player, when a session is kept) for the chosen server.
      navigate("/", { replace: true });
      return;
    }
    if (result.kind === "invalid") {
      setFieldError(result.message);
      input.current?.focus();
    } else {
      setFailure({ title: `Couldn’t connect to ${host(label)}`, message: result.message });
    }
  };

  const connect = async (value: string) => {
    setFieldError(null);
    setFailure(null);
    setBusy(value);
    try {
      finish(await desktop().connect(value), value);
    } catch {
      setFailure({ title: "Something went wrong", message: "Try again." });
    } finally {
      setBusy(null);
    }
  };

  const useSaved = async (origin: string) => {
    setFailure(null);
    setBusy(origin);
    try {
      // Saved servers are checked again, so a changed or unreachable one says so here.
      finish(await desktop().connect(origin), origin);
    } finally {
      setBusy(null);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void connect(address);
  };

  return (
    <OnboardingFrame>
      <h1 className="text-[26px] font-bold leading-tight tracking-tight">Connect to your Sonara server</h1>
      <p className="mt-1.5 text-muted">Enter the address you open Sonara at in your browser.</p>

      {state.prefill && !failure && (
        <p className="mt-5 rounded-lg border border-line bg-panel px-4 py-3 text-sm">
          A link asked Sonara to connect to this server. Check that you know the address, then select Connect.
        </p>
      )}
      {failure && (
        <div role="alert" className="mt-5 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          <p className="font-semibold text-danger">{failure.title}</p>
          <p className="mt-1">{failure.message}</p>
        </div>
      )}

      <form className="mt-6 grid gap-1.5" onSubmit={onSubmit} noValidate>
        <label htmlFor="address" className="text-sm font-semibold">
          Server address
        </label>
        <Input
          ref={input}
          id="address"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setFieldError(null);
          }}
          placeholder="music.example.com"
          inputMode="url"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={Boolean(fieldError)}
          aria-describedby="address-hint address-error"
          readOnly={Boolean(busy)}
        />
        <p id="address-hint" className="text-xs text-muted">
          For a server on your home network, an address like 192.168.1.20:8080 works too.
        </p>
        {fieldError && (
          <p id="address-error" className="text-sm text-danger">
            {fieldError}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" className="mt-3 w-full" busy={busy === address && Boolean(busy)} disabled={Boolean(busy)}>
          {busy === address && busy ? "Connecting…" : "Connect"}
        </Button>
      </form>

      {state.servers.length > 0 && (
        <section className="mt-9" aria-labelledby="saved-heading">
          <h2 id="saved-heading" className="text-sm font-semibold">
            Your servers
          </h2>
          <ul className="mt-2.5 grid gap-2">
            {state.servers.map((server) => (
              <li key={server.origin} className="flex overflow-hidden rounded-lg border border-line bg-panel">
                <button
                  type="button"
                  className={cn("grid min-w-0 flex-1 gap-0.5 px-4 py-2.5 text-left hover:bg-hover", busy && "opacity-60")}
                  disabled={Boolean(busy)}
                  onClick={() => void useSaved(server.origin)}
                >
                  <span className="truncate font-semibold">{host(server.origin)}</span>
                  <span className="text-xs text-muted">
                    {[server.version && `Sonara ${server.version}`, server.origin === state.server?.origin && "current"].filter(Boolean).join(" · ")}
                    {server.origin.startsWith("http:") && <span className="text-brand"> · Not encrypted</span>}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${host(server.origin)}`}
                  title="Remove"
                  className="grid w-11 place-items-center border-l border-line text-muted hover:bg-hover hover:text-fg"
                  disabled={Boolean(busy)}
                  onClick={() => void desktop().removeServer(server.origin)}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {state.server && state.signedIn && (
        <Button variant="ghost" className="mt-6 px-0" onClick={() => navigate("/", { replace: true })}>
          Back to {host(state.server.origin)}
        </Button>
      )}
    </OnboardingFrame>
  );
}
