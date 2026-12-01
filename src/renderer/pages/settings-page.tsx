import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FolderOpen, RotateCcw } from "lucide-react";
import { Slider } from "radix-ui";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { useLyricsPrefs } from "@/components/player/use-lyrics-prefs";
import { usePlaybackPrefs } from "@/components/player/use-playback-prefs";
import { Button, PageTitle } from "@/components/ui";
import { desktop, openExternal, type DiscordStatus } from "@/desktop/api";
import { useLoadedAppState } from "@/desktop/app-state";
import { useDownloads } from "@/features/offline/use-offline";
import { useAppPrefs, type LyricsPlace } from "@/features/settings/app-prefs";
import { Equalizer, Select } from "@/features/sound/equalizer";
import { OutputSelect, useAudioOutputs } from "@/features/sound/output-select";
import { videoPrefsKey } from "@/features/video/open-video";
import { meApi, videosApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { StreamingQuality, VideoPreferences } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { OFFLINE_QUALITIES, type OfflineQuality } from "@/lib/offline/bookkeeping";
import { LYRICS_SIZES, type LyricsAlign, type LyricsSize } from "@/lib/player/lyrics-display";
import { MAX_CROSSFADE_S, SPEEDS, type NormalizationMode, type PreloadNext } from "@/lib/player/sound";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/utils/format";
import { navigate } from "@/router";

const STREAMING_QUALITIES: { value: StreamingQuality; label: string }[] = [
  { value: "original", label: "Original (lossless when the file is)" },
  { value: "lossless", label: "Lossless only (other files as they are)" },
  { value: "high", label: "High (about 320 kbps)" },
  { value: "standard", label: "Standard (about 160 kbps)" },
  { value: "data_saver", label: "Data saver (about 96 kbps)" },
];

const PRELOAD: { value: PreloadNext; label: string; hint: string }[] = [
  { value: "auto", label: "Automatically", hint: "While a song plays, the next one loads, except on a connection reported as cellular or with Data Saver on." },
  { value: "always", label: "Always", hint: "While a song plays, the next one loads, on every connection." },
  { value: "off", label: "Never", hint: "Each song starts loading when it begins: there can be a short gap between songs, and no crossfade into the next one." },
];

const SHORTCUTS: [keys: string[], action: string][] = [
  [["Space"], "Play or pause"],
  [["←"], "Back 5 seconds"],
  [["→"], "Forward 5 seconds"],
  [["Shift", "←"], "Previous song"],
  [["Shift", "→"], "Next song"],
  [["M"], "Mute or unmute"],
  [["Ctrl", "↑"], "Volume up"],
  [["Ctrl", "↓"], "Volume down"],
  [["Alt", "←"], "Go back"],
  [["Alt", "→"], "Go forward"],
  [["Ctrl", "K"], "Search"],
  [["Ctrl", "F"], "Search in a playlist or Liked Songs"],
  [["Ctrl", "Z"], "Undo (changes from the last 15 minutes)"],
  [["Ctrl", "Y"], "Redo (also Ctrl+Shift+Z)"],
  [["F11"], "Full screen"],
  [["Esc"], "Leave full screen, or close Now Playing"],
];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="mt-10" aria-labelledby={id}>
      <h2 id={id} className="text-xl font-bold tracking-tight">
        {title}
      </h2>
      {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      <div className="mt-3 grid gap-1">{children}</div>
    </section>
  );
}

/** A setting: what it is on the left, its control on the right. */
function Row({ label, description, htmlFor, children }: { label: ReactNode; description?: ReactNode; htmlFor?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-6 py-1.5">
      <div className="grid min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[15px] text-fg">
            {label}
          </label>
        ) : (
          <span className="text-[15px] text-fg">{label}</span>
        )}
        {description && <span className="text-[13px] text-muted">{description}</span>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

function Switch({ id, checked, onChange, disabled }: { id: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40",
        checked ? "bg-brand" : "bg-white/25",
      )}
    >
      <span aria-hidden className={cn("absolute top-1 size-4 rounded-full bg-white shadow transition-all", checked ? "left-6" : "left-1")} />
    </button>
  );
}

function ToggleRow({ label, description, checked, onChange, disabled }: { label: string; description?: ReactNode; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <Row label={label} description={description} htmlFor={id}>
      <Switch id={id} checked={checked} onChange={onChange} disabled={disabled} />
    </Row>
  );
}

function SelectRow<T extends string>({ label, description, value, options, onChange, disabled }: { label: string; description?: ReactNode; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean }) {
  return (
    <Row label={label} description={description}>
      <fieldset disabled={disabled} className="disabled:opacity-50">
        <Select label={label} value={value} onChange={(v) => onChange(v as T)} options={options} className="min-w-52" />
      </fieldset>
    </Row>
  );
}

function SliderRow({ label, description, value, min, max, step, format, onChange, disabled }: { label: string; description?: ReactNode; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void; disabled?: boolean }) {
  return (
    <Row label={label} description={description}>
      <span className="w-14 text-right text-[13px] tabular-nums text-muted">{format(value)}</span>
      <Slider.Root
        className={cn("group relative flex h-5 w-52 touch-none select-none items-center", disabled && "opacity-40")}
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([v]) => onChange(v ?? min)}
        aria-label={label}
      >
        <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-white/20">
          <Slider.Range className="absolute h-full rounded-full bg-fg group-hover:bg-brand" />
        </Slider.Track>
        <Slider.Thumb aria-label={label} aria-valuetext={format(value)} className="block size-3.5 rounded-full bg-fg shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
      </Slider.Root>
    </Row>
  );
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex gap-1">
      {keys.map((k) => (
        <kbd key={k} className="min-w-7 rounded border border-line bg-raised px-1.5 py-0.5 text-center font-sans text-xs text-fg">
          {k}
        </kbd>
      ))}
    </span>
  );
}

function AccountSection() {
  const state = useLoadedAppState();
  const { user, offline, signOut } = useAuth();
  const origin = state.server?.origin ?? null;
  const host = origin ? new URL(origin).host : "";
  return (
    <Section title="Account">
      <Row
        label={user ? user.display_name || user.username : "Not connected"}
        description={
          <>
            {user ? `${user.username} on ${host}` : host}
            {state.server?.version && ` · Sonara ${state.server.version}`}
            {offline && " · Offline"}
          </>
        }
      >
        <Button size="sm" onClick={() => navigate("/servers")}>
          Change server
        </Button>
        <Button size="sm" onClick={() => void signOut()}>
          Sign out
        </Button>
      </Row>
      {origin && (
        <Row label="Profile, password and sign-in methods" description={`Managed on ${host}.`}>
          <Button size="sm" variant="ghost" onClick={() => openExternal(`${origin}/settings/account`)}>
            Open <ExternalLink className="size-3.5" aria-hidden />
          </Button>
        </Row>
      )}
    </Section>
  );
}

function ContentSection() {
  const { user } = useAuth();
  const allowExplicit = useAppPrefs((s) => s.allowExplicit);
  const set = useAppPrefs((s) => s.set);
  const restricted = user?.restrictions?.hide_explicit ?? false;
  return (
    <Section title="Explicit content">
      <ToggleRow
        label="Allow explicit content"
        description={
          restricted
            ? "Your server’s administrator has turned explicit content off for your account."
            : allowExplicit
              ? "Songs marked E play."
              : "Songs marked E are skipped on this computer and dimmed in lists."
        }
        checked={allowExplicit && !restricted}
        disabled={restricted}
        onChange={(value) => set({ allowExplicit: value })}
      />
    </Section>
  );
}

function AudioQualitySection() {
  const { preferences, applyPreferences } = useAuth();
  const quality = useDownloads((s) => s.quality);
  const setQuality = useDownloads((s) => s.setQuality);
  const save = useMutation({
    mutationFn: (streaming_quality: StreamingQuality) => {
      if (!preferences) throw new Error("Not signed in");
      const body = { ...preferences, streaming_quality };
      delete body.theme_id;
      return meApi.updatePreferences(body);
    },
    onSuccess: applyPreferences,
    onError: (error) => toast.error(errorMessage(error, "Couldn’t save the streaming quality.")),
  });
  const streaming = save.isPending && save.variables ? save.variables : preferences?.streaming_quality;
  // "Lossless only" is for servers that know it (Phase 34; their preferences also have a quality for away from home).
  const losslessKnown = Boolean(preferences && "remote_streaming_quality" in preferences) || streaming === "lossless";
  const offered = STREAMING_QUALITIES.filter((q) => q.value !== "lossless" || losslessKnown);
  const streamingOptions = streaming === "custom" ? [...offered, { value: "custom" as const, label: "Custom (set on the web)" }] : offered;
  return (
    <Section title="Audio quality">
      {preferences && streaming && (
        <SelectRow
          label="Streaming quality"
          description="Saved to your account. Used from the next song."
          value={streaming}
          options={streamingOptions}
          onChange={(value) => value !== "custom" && save.mutate(value)}
        />
      )}
      <SelectRow
        label="Download quality"
        description="For songs you download to this computer from now on."
        value={quality}
        options={OFFLINE_QUALITIES.map((q) => ({ value: q.value, label: `${q.label} · ${q.hint}` }))}
        onChange={(value) => setQuality(value as OfflineQuality)}
      />
    </Section>
  );
}

function SpeakersRow() {
  const outputs = useAudioOutputs();
  if (outputs.length === 0) return null;
  return (
    <Row label="Speakers" description="Where this computer plays. Also in the Connect menu; kept on this computer.">
      <OutputSelect className="w-60" />
    </Row>
  );
}

function PlaybackSection() {
  const { prefs, update, ready } = usePlaybackPrefs();
  return (
    <Section title="Playback" description="Saved to your account, so they follow you to Sonara’s other players (except the speakers).">
      <SpeakersRow />
      <ToggleRow label="Autoplay" description="When your music ends, similar music keeps playing." checked={prefs.autoplay} disabled={!ready} onChange={(autoplay) => update({ autoplay })} />
      <SliderRow
        label="Crossfade songs"
        description="Fades each song into the next."
        value={prefs.crossfade_s}
        min={0}
        max={MAX_CROSSFADE_S}
        step={1}
        format={(v) => (v ? `${v} s` : "Off")}
        disabled={!ready}
        onChange={(crossfade_s) => update({ crossfade_s })}
      />
      <SelectRow
        label="Normalize volume"
        description="Plays songs at a similar loudness, using the levels Sonara measured."
        value={prefs.normalization}
        options={[
          { value: "off", label: "Off" },
          { value: "track", label: "By song" },
          { value: "album", label: "By album" },
        ]}
        disabled={!ready}
        onChange={(normalization) => update({ normalization: normalization as NormalizationMode })}
      />
      {prefs.normalization !== "off" && (
        <SliderRow
          label="Normalization level"
          description="Louder or quieter than the standard level."
          value={prefs.preamp_db}
          min={-12}
          max={12}
          step={0.5}
          format={(v) => `${v > 0 ? "+" : ""}${v} dB`}
          disabled={!ready}
          onChange={(preamp_db) => update({ preamp_db })}
        />
      )}
      <SelectRow
        label="Buffer the next song"
        description={PRELOAD.find((p) => p.value === prefs.preload_next)?.hint}
        value={prefs.preload_next}
        options={PRELOAD.map((p) => ({ value: p.value, label: p.label }))}
        disabled={!ready}
        onChange={(preload_next) => update({ preload_next: preload_next as PreloadNext })}
      />
      <SelectRow
        label="Playback speed"
        value={String(prefs.speed)}
        options={SPEEDS.map((s) => ({ value: String(s), label: s === 1 ? "Normal" : `${s}×` }))}
        disabled={!ready}
        onChange={(v) => update({ speed: Number(v) })}
      />
      <div className="mt-3 rounded-lg bg-raised p-4">
        <p className="mb-1 text-[15px] text-fg">Equalizer</p>
        <p className="mb-4 text-[13px] text-muted">Shapes the sound with a preset or by hand. Also in the player’s sound button.</p>
        <Equalizer />
      </div>
    </Section>
  );
}

function LyricsSection() {
  const { prefs, update, ready } = useLyricsPrefs();
  const place = useAppPrefs((s) => s.lyricsPlace);
  const setPrefs = useAppPrefs((s) => s.set);
  return (
    <Section title="Lyrics" description="Saved to your account, except where the Lyrics button shows them (this computer’s choice).">
      <SelectRow
        label="The Lyrics button shows them"
        description="In the middle, Your Library and the side panel (the queue, say) stay beside them. Now Playing, the button by the volume, shows them with the cover over the whole window."
        value={place}
        options={[
          { value: "panel", label: "In the side panel" },
          { value: "middle", label: "In the middle" },
        ]}
        onChange={(lyricsPlace) => setPrefs({ lyricsPlace: lyricsPlace as LyricsPlace })}
      />
      <ToggleRow label="Light up each word" description="Where the lyrics have word timings." checked={prefs.word_highlight} disabled={!ready} onChange={(word_highlight) => update({ word_highlight })} />
      <ToggleRow
        label="Estimate words for line-timed lyrics"
        description="Sweeps across each line at a guessed pace, not the song’s real timing."
        checked={prefs.estimate_words}
        disabled={!ready || !prefs.word_highlight}
        onChange={(estimate_words) => update({ estimate_words })}
      />
      <ToggleRow label="Dim lines already sung" checked={prefs.dim_past} disabled={!ready} onChange={(dim_past) => update({ dim_past })} />
      <ToggleRow label="Follow along" description="Keeps the current line in view; scrolling pauses it for a few seconds." checked={prefs.auto_scroll} disabled={!ready} onChange={(auto_scroll) => update({ auto_scroll })} />
      <SelectRow
        label="Text size"
        value={prefs.size}
        options={LYRICS_SIZES.map((s) => ({ value: s.value, label: s.label }))}
        disabled={!ready}
        onChange={(size) => update({ size: size as LyricsSize })}
      />
      <SelectRow
        label="Alignment"
        value={prefs.align}
        options={[
          { value: "left", label: "Left" },
          { value: "center", label: "Centered" },
        ]}
        disabled={!ready}
        onChange={(align) => update({ align: align as LyricsAlign })}
      />
    </Section>
  );
}

function VideosSection() {
  const queryClient = useQueryClient();
  const musicVideos = useAppPrefs((s) => s.musicVideos);
  const set = useAppPrefs((s) => s.set);
  const prefs = useQuery({ queryKey: videoPrefsKey, queryFn: videosApi.preferences, staleTime: 5 * 60_000, retry: false, enabled: musicVideos });
  const save = useMutation({
    mutationFn: (prefer_video: boolean) => videosApi.savePreferences({ prefer_video }),
    onSuccess: (saved: VideoPreferences) => queryClient.setQueryData(videoPrefsKey, saved),
    onError: (error) => toast.error(errorMessage(error, "Couldn’t save the setting.")),
  });
  const prefer = save.isPending && save.variables !== undefined ? save.variables : (prefs.data?.prefer_video ?? false);
  return (
    <Section title="Music videos">
      <ToggleRow label="Show music videos" description="The video button and “Watch video” for songs that have one." checked={musicVideos} onChange={(value) => set({ musicVideos: value })} />
      {musicVideos && prefs.data && (
        <ToggleRow label="Switch to videos automatically" description="When a song with a video starts. Saved to your account." checked={prefer} onChange={(value) => save.mutate(value)} />
      )}
    </Section>
  );
}

function LibrarySection() {
  const compact = useAppPrefs((s) => s.compactLibrary);
  const set = useAppPrefs((s) => s.set);
  return (
    <Section title="Your Library">
      <ToggleRow label="Compact layout" description="Smaller rows, so more of Your Library fits." checked={compact} onChange={(value) => set({ compactLibrary: value })} />
    </Section>
  );
}

/** Whether Sonara records what you play (for your listening history, statistics, Rewind and recommendations). */
function HistorySection() {
  const { user, applyUser } = useAuth();
  const toggle = useMutation({
    mutationFn: (history_enabled: boolean) => meApi.update({ history_enabled }),
    onSuccess: (updated) => {
      applyUser(updated);
      toast.success(updated.history_enabled ? "Listening history is on" : "Listening history is off");
    },
    onError: (error) => toast.error(errorMessage(error, "Couldn’t change listening history.")),
  });
  if (!user) return null;
  return (
    <Section title="Listening history" description="Saved to your account.">
      <ToggleRow
        label="Keep a listening history"
        description="Sonara records what you play for your listening history, statistics, Rewind and recommendations. Off: nothing new is recorded; what’s already there stays until you clear it."
        checked={toggle.isPending ? toggle.variables : user.history_enabled}
        disabled={toggle.isPending}
        onChange={(value) => toggle.mutate(value)}
      />
      <Row label="See or clear your history" description="Everything you’ve played, newest first.">
        <Button size="sm" onClick={() => navigate("/history")}>
          Open
        </Button>
      </Row>
    </Section>
  );
}

function NotificationsSection() {
  const notify = useAppPrefs((s) => s.notifyTrackChange);
  const set = useAppPrefs((s) => s.set);
  return (
    <Section title="Notifications">
      <ToggleRow
        label="When the song changes"
        description="A quiet desktop notification, only while Sonara isn’t the window in front."
        checked={notify}
        onChange={(value) => set({ notifyTrackChange: value })}
      />
    </Section>
  );
}

const DISCORD_STATUS: Record<DiscordStatus, string> = {
  off: "",
  unavailable: "",
  connecting: "Connecting to Discord…",
  connected: "Connected to Discord.",
  "not-running": "Discord isn’t open on this computer. Sonara connects when it is.",
  error: "Discord didn’t accept the status.",
};

/** Showing what’s playing on Discord ("Song by Artist"), through the Discord app on this computer. */
function DiscordSection() {
  const state = useLoadedAppState();
  if (!state.discord.available) return null;
  const status = state.preferences.discordPresence ? DISCORD_STATUS[state.discord.status] : "";
  return (
    <Section title="Discord">
      <ToggleRow
        label="Show what you’re listening to on Discord"
        description="Your Discord status shows the song, its artist, its cover and how far along it is, also for music you play on your other devices (the website too) while Sonara runs here. Needs the Discord app on this computer."
        checked={state.preferences.discordPresence}
        onChange={(value) => void desktop().setPreference("discordPresence", value)}
      />
      {status && (
        <p className="-mt-2 pb-2 text-xs text-muted" data-testid="discord-status">
          {status}
        </p>
      )}
      <ToggleRow
        label="Show the album cover"
        description="Discord loads the cover from your Sonara server, so this needs a server people can reach from the internet over https; the picture’s link includes the server’s address. Otherwise Sonara’s icon shows."
        checked={state.preferences.discordCover}
        disabled={!state.preferences.discordPresence}
        onChange={(value) => void desktop().setPreference("discordCover", value)}
      />
    </Section>
  );
}

function WindowSection() {
  const state = useLoadedAppState();
  return (
    <Section title="Startup and window">
      <ToggleRow
        label="Close button keeps Sonara in the tray"
        description="Music keeps playing; quit from the tray icon."
        checked={state.preferences.closeToTray}
        onChange={(value) => void desktop().setPreference("closeToTray", value)}
      />
      <ToggleRow
        label={`Open Sonara when you sign in to ${state.platformName}`}
        description={state.preferences.openAtLoginSupported ? "Starts in the tray." : "Available in the installed app."}
        checked={state.preferences.openAtLogin}
        disabled={!state.preferences.openAtLoginSupported}
        onChange={(value) => void desktop().setPreference("openAtLogin", value)}
      />
    </Section>
  );
}

function StorageSection() {
  const offline = useDownloads((s) => s.state);
  const [clearing, setClearing] = useState(false);
  if (!offline) return null;
  const count = offline.tracks.length;
  return (
    <Section title="Storage">
      <Row
        label="Downloads"
        description={
          <>
            {count === 1 ? "1 song" : `${count} songs`} · {formatBytes(offline.bytes)}
            {offline.freeBytes !== null && ` · ${formatBytes(offline.freeBytes)} free on the drive`}
          </>
        }
      >
        {offline.folder && (
          <Button size="sm" variant="ghost" onClick={() => desktop().offline.openFolder()}>
            <FolderOpen className="size-4" aria-hidden /> Show folder
          </Button>
        )}
        <Button
          size="sm"
          variant="danger"
          busy={clearing}
          disabled={count === 0 && offline.collections.length === 0}
          onClick={async () => {
            if (!window.confirm("Remove all downloads from this computer? The music stays on your server.")) return;
            setClearing(true);
            try {
              await desktop().offline.clear();
              toast.success("Downloads removed.");
            } catch (error) {
              toast.error(errorMessage(error, "Couldn’t remove the downloads."));
            } finally {
              setClearing(false);
            }
          }}
        >
          Remove all
        </Button>
      </Row>
      {offline.folder && <p className="break-all text-xs text-muted">{offline.folder}</p>}
    </Section>
  );
}

function CompatibilitySection() {
  const state = useLoadedAppState();
  return (
    <Section title="Compatibility">
      <ToggleRow
        label="Hardware acceleration"
        description="Uses the graphics card to draw the window. Turn it off if the window flickers or stays blank."
        checked={state.preferences.hardwareAcceleration}
        onChange={(value) => void desktop().setPreference("hardwareAcceleration", value)}
      />
      {state.restartNeeded && (
        <Row label="Restart Sonara to apply this change." description="Playback stops for a moment.">
          <Button size="sm" variant="primary" onClick={() => desktop().relaunch()}>
            <RotateCcw className="size-4" aria-hidden /> Restart now
          </Button>
        </Row>
      )}
    </Section>
  );
}

function ShortcutsSection() {
  return (
    <Section title="Keyboard shortcuts" description="Media keys and the Windows media controls work too.">
      <dl className="grid gap-x-10 gap-y-2 py-1 text-[15px] sm:grid-cols-2">
        {SHORTCUTS.map(([keys, action]) => (
          <div key={action} className="flex items-center justify-between gap-4">
            <dt className="text-fg">{action}</dt>
            <dd>
              <Keys keys={keys} />
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function AboutSection() {
  const state = useLoadedAppState();
  const update = state.update;
  const status = update.status;
  return (
    <Section title="About">
      <Row
        label={`Sonara for ${state.platformName} ${state.appVersion}`}
        description={
          update.status === "ready"
            ? `${update.version} is ready; it installs when Sonara restarts.`
            : update.status === "downloading"
              ? `Downloading ${update.version}…`
              : status === "checking"
                ? "Checking for updates…"
                : status === "unsupported"
                  ? "Updates come with the installed app."
                  : "Updates download in the background."
        }
      >
        {status !== "unsupported" && (
          <Button size="sm" disabled={status === "checking" || status === "downloading"} onClick={() => desktop().checkForUpdates()}>
            Check for updates
          </Button>
        )}
      </Row>
    </Section>
  );
}

/** Settings like a desktop player's: the account's own (saved to the server) and this computer's. */
export function SettingsPage() {
  return (
    <Page label="Settings">
      <div className="mx-auto max-w-3xl pb-10">
        <PageTitle className="pt-4 text-3xl">Settings</PageTitle>
        <AccountSection />
        <ContentSection />
        <AudioQualitySection />
        <PlaybackSection />
        <LyricsSection />
        <VideosSection />
        <LibrarySection />
        <HistorySection />
        <NotificationsSection />
        <DiscordSection />
        <WindowSection />
        <StorageSection />
        <CompatibilitySection />
        <ShortcutsSection />
        <AboutSection />
      </div>
    </Page>
  );
}
