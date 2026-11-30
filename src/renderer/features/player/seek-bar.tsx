import { Slider } from "radix-ui";
import { useState } from "react";
import { sendRemoteCommand, useRemoteDevice, useRemotePosition, useRemoteState } from "@/components/connect/use-remote";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";

/** A thin seek bar: the line thickens and its knob shows on hover, like the rest of the player's sliders. */
export function ThinSlider({
  value,
  max,
  onChange,
  onCommit,
  label,
  valueText,
  disabled,
  className,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  label: string;
  valueText?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Slider.Root
      className={cn("group relative flex h-4 w-full touch-none select-none items-center", disabled && "opacity-50", className)}
      value={[Math.min(value, max)]}
      max={max > 0 ? max : 1}
      step={max > 0 ? max / 1000 : 1}
      disabled={disabled}
      onValueChange={([v]) => onChange(v ?? 0)}
      onValueCommit={([v]) => onCommit?.(v ?? 0)}
      aria-label={label}
    >
      <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-white/20">
        <Slider.Range className="absolute h-full rounded-full bg-fg group-hover:bg-brand" />
      </Slider.Track>
      <Slider.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block size-3 rounded-full bg-fg opacity-0 shadow focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100"
      />
    </Slider.Root>
  );
}

function LocalSeek() {
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const fallback = usePlayerStore((s) => (selectCurrentEntry(s)?.track.duration_ms ?? 0) / 1000);
  const seek = usePlayerStore((s) => s.seek);
  const hasTrack = usePlayerStore((s) => s.index >= 0);
  const [dragging, setDragging] = useState<number | null>(null);
  const total = duration > 0 ? duration : fallback;
  const shown = dragging ?? currentTime;
  return (
    <SeekLayout
      position={shown}
      total={total}
      disabled={!hasTrack}
      onChange={setDragging}
      onCommit={(v) => {
        seek(v);
        setDragging(null);
      }}
    />
  );
}

function RemoteSeek() {
  const state = useRemoteState();
  const position = useRemotePosition();
  const [dragging, setDragging] = useState<number | null>(null);
  const total = (state?.duration_ms ?? 0) / 1000;
  return (
    <SeekLayout
      position={dragging ?? position}
      total={total}
      disabled={!state?.track_id}
      onChange={setDragging}
      onCommit={(v) => {
        sendRemoteCommand("seek", Math.round(v * 1000));
        setDragging(null);
      }}
    />
  );
}

function SeekLayout({ position, total, disabled, onChange, onCommit }: { position: number; total: number; disabled: boolean; onChange: (v: number) => void; onCommit: (v: number) => void }) {
  return (
    <div className="flex w-full items-center gap-2 text-[11px] text-muted tabular-nums">
      <span className="w-10 text-right">{formatDuration(position)}</span>
      <ThinSlider
        value={position}
        max={total}
        onChange={onChange}
        onCommit={onCommit}
        disabled={disabled || total <= 0}
        label="Position"
        valueText={`${formatDuration(position)} of ${formatDuration(total)}`}
      />
      <span className="w-10">{formatDuration(total)}</span>
    </div>
  );
}

export function SeekBar() {
  const remote = useRemoteDevice();
  return remote ? <RemoteSeek /> : <LocalSeek />;
}
