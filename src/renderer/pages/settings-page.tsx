import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { Button, PageTitle } from "@/components/ui";
import { desktop } from "@/desktop/api";
import { useLoadedAppState } from "@/desktop/app-state";
import { meApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { StreamingQuality } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { MAX_CROSSFADE_S, readPlaybackPrefs, type NormalizationMode } from "@/lib/player/sound";
import { navigate } from "@/router";

const QUALITIES: { value: StreamingQuality; label: string; hint: string }[] = [
  { value: "original", label: "Original", hint: "The files as stored (lossless when they are)" },
  { value: "high", label: "High", hint: "About 320 kbps" },
  { value: "standard", label: "Standard", hint: "About 160 kbps" },
  { value: "data_saver", label: "Data saver", hint: "About 96 kbps" },
];

function Section({ title, children, description }: { title: string; children: ReactNode; description?: string }) {
  return (
    <section className="mt-10 max-w-2xl" aria-label={title}>
      <h2 className="text-lg font-bold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      <div className="mt-4 grid gap-3">{children}</div>
    </section>
  );
}

function Toggle({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-6 rounded-md py-1">
      <span className="grid">
        <span className="font-medium">{label}</span>
        {description && <span className="text-[13px] text-muted">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${checked ? "bg-brand" : "bg-active"}`}
      >
        <span className={`absolute top-1 size-4 rounded-full bg-white transition-all ${checked ? "left-6" : "left-1"}`} />
      </button>
    </label>
  );
}

/** Saved when the slider is let go, not on every step. */
function CrossfadeSlider({ value, onSave }: { value: number; onSave: (value: number) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onSave(draft);
  };
  return (
    <label className="grid gap-2">
      <span className="flex justify-between font-medium">
        Crossfade <span className="text-muted">{draft ? `${draft} s` : "Off"}</span>
      </span>
      <input
        type="range"
        min={0}
        max={MAX_CROSSFADE_S}
        step={1}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="accent-[var(--color-brand)]"
      />
    </label>
  );
}

export function SettingsPage() {
  const state = useLoadedAppState();
  const { user, preferences, applyPreferences, signOut } = useAuth();
  const playback = readPlaybackPrefs(preferences?.preferences);
  const save = useMutation({
    mutationFn: (patch: { streaming_quality?: StreamingQuality; playback?: Partial<typeof playback> }) => {
      if (!preferences) throw new Error("Not signed in");
      const body = {
        ...preferences,
        ...(patch.streaming_quality ? { streaming_quality: patch.streaming_quality } : {}),
        preferences: { ...preferences.preferences, ...(patch.playback ? { playback: { ...playback, ...patch.playback } } : {}) },
      };
      delete (body as { theme_id?: unknown }).theme_id;
      return meApi.updatePreferences(body);
    },
    onSuccess: applyPreferences,
    onError: (error) => toast.error(errorMessage(error, "Couldn’t save the setting.")),
  });
  const host = state.server ? new URL(state.server.origin).host : "";

  return (
    <Page label="Settings">
      <PageTitle className="pt-4">Settings</PageTitle>

      <Section title="Account">
        <div className="flex items-center justify-between gap-4">
          <div className="grid min-w-0">
            <span className="truncate font-medium">{user ? user.display_name || user.username : "Offline"}</span>
            <span className="truncate text-[13px] text-muted">
              {user?.username} on {host}
              {state.server?.version && ` · Sonara ${state.server.version}`}
            </span>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={() => navigate("/servers")}>
              Change server
            </Button>
            <Button size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </Section>

      {preferences && (
        <Section title="Playback" description="Saved to your account, so they follow you to your other devices.">
          <div role="radiogroup" aria-label="Streaming quality" className="grid gap-2">
            <span className="font-medium">Streaming quality</span>
            {QUALITIES.map((q) => (
              <label key={q.value} className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5 hover:bg-hover">
                <input
                  type="radio"
                  name="streaming"
                  checked={preferences.streaming_quality === q.value}
                  onChange={() => save.mutate({ streaming_quality: q.value })}
                  className="accent-[var(--color-brand)]"
                />
                <span className="font-medium">{q.label}</span>
                <span className="text-[13px] text-muted">{q.hint}</span>
              </label>
            ))}
          </div>
          <CrossfadeSlider value={playback.crossfade_s} onSave={(crossfade_s) => save.mutate({ playback: { crossfade_s } })} />
          <label className="flex items-center justify-between gap-6">
            <span className="grid">
              <span className="font-medium">Volume normalization</span>
              <span className="text-[13px] text-muted">Plays songs at a similar loudness.</span>
            </span>
            <select
              value={playback.normalization}
              onChange={(e) => save.mutate({ playback: { normalization: e.target.value as NormalizationMode } })}
              className="h-9 rounded-md border border-line bg-raised px-2 text-sm"
            >
              <option value="off">Off</option>
              <option value="track">By song</option>
              <option value="album">By album</option>
            </select>
          </label>
          <Toggle
            label="Autoplay"
            description="Keeps playing similar music when the queue ends."
            checked={playback.autoplay}
            onChange={(value) => save.mutate({ playback: { autoplay: value } })}
          />
        </Section>
      )}

      <Section title="This app">
        <Toggle
          label="Keep running in the tray when closed"
          description="Music keeps playing; quit from the tray icon."
          checked={state.preferences.closeToTray}
          onChange={(value) => void desktop().setPreference("closeToTray", value)}
        />
        <Toggle
          label="Open when you sign in to Windows"
          description={state.preferences.openAtLoginSupported ? "Starts in the tray." : "Available in the installed app."}
          checked={state.preferences.openAtLogin}
          disabled={!state.preferences.openAtLoginSupported}
          onChange={(value) => void desktop().setPreference("openAtLogin", value)}
        />
      </Section>

      <Section title="About">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted">
            Sonara for {state.platformName} {state.appVersion}
            {state.update.status === "ready" && ` · ${state.update.version} is ready to install`}
            {state.update.status === "downloading" && ` · Downloading ${state.update.version}…`}
          </span>
          {state.update.status !== "unsupported" && (
            <Button size="sm" disabled={state.update.status === "checking" || state.update.status === "downloading"} onClick={() => desktop().checkForUpdates()}>
              Check for updates
            </Button>
          )}
        </div>
      </Section>
    </Page>
  );
}
