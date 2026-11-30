import { SlidersHorizontal } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useState } from "react";
import { usePlaybackPrefs } from "@/components/player/use-playback-prefs";
import { IconButton } from "@/components/ui";
import { SLEEP_OPTIONS, SPEEDS, sleepRemaining } from "@/lib/player/sound";
import { cn } from "@/lib/utils";
import { navigate } from "@/router";
import { usePlaybackSettings } from "@/stores/playback-settings-store";
import { usePlayerStore } from "@/stores/player-store";
import { Equalizer, Select } from "./equalizer";

function SleepTimer() {
  const sleep = usePlaybackSettings((s) => s.sleep);
  const setSleep = usePlaybackSettings((s) => s.setSleep);
  const uid = usePlayerStore((s) => s.queue[s.index]?.uid ?? null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (sleep?.kind !== "minutes") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sleep]);
  const value = !sleep ? "off" : sleep.kind === "track" ? "track" : String(sleep.minutes);
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="grid">
        <span className="text-sm font-medium">Sleep timer</span>
        {sleep && <span className="text-xs text-brand">{sleep.kind === "track" ? "Stops after this song" : sleepRemaining(sleep, now)}</span>}
      </span>
      <Select
        label="Sleep timer"
        value={value}
        onChange={(v) => {
          if (v === "off") setSleep(null);
          else if (v === "track") setSleep(uid ? { kind: "track", uid } : null);
          else setSleep({ kind: "minutes", minutes: Number(v), endsAt: Date.now() + Number(v) * 60_000 });
        }}
        options={[
          { value: "off", label: "Off" },
          ...SLEEP_OPTIONS.map((m) => ({ value: String(m), label: `${m} minutes` })),
          { value: "track", label: "End of this song" },
        ]}
      />
    </label>
  );
}

/** Quick sound settings in the player: equalizer, speed and sleep timer. */
export function SoundButton() {
  const { prefs, update } = usePlaybackPrefs();
  const sleep = usePlaybackSettings((s) => s.sleep);
  const active = prefs.eq_preset !== "flat" || prefs.speed !== 1 || sleep !== null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label="Sound: equalizer, speed and sleep timer" tooltip="Equalizer and sound" active={active} size="sm">
          <SlidersHorizontal className="size-[18px]" aria-hidden />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" align="end" sideOffset={10} className="z-50 grid w-[380px] gap-5 rounded-lg border border-line bg-raised p-4 text-sm shadow-menu">
          <div>
            <p className="mb-3 text-base font-bold">Equalizer</p>
            <Equalizer compact />
          </div>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Playback speed</span>
            <Select
              label="Playback speed"
              value={String(prefs.speed)}
              onChange={(v) => update({ speed: Number(v) })}
              options={SPEEDS.map((s) => ({ value: String(s), label: s === 1 ? "Normal" : `${s}×` }))}
            />
          </label>
          <SleepTimer />
          <button type="button" onClick={() => navigate("/settings")} className={cn("justify-self-start text-[13px] font-semibold text-muted hover:text-fg hover:underline")}>
            More in Settings
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
