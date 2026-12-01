import { useQuery } from "@tanstack/react-query";
import { Slider } from "radix-ui";
import { usePlaybackPrefs } from "@/components/player/use-playback-prefs";
import { Button } from "@/components/ui";
import { eqApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { isGraphicLayout } from "@/lib/player/eq";
import { EQ_BANDS, EQ_PRESETS, EQ_RANGE_DB, matchPreset, SAVED_PRESET } from "@/lib/player/sound";
import { cn } from "@/lib/utils";

const bandLabel = (hz: number) => (hz >= 1000 ? `${hz / 1000}K` : String(hz));
const bandName = (hz: number) => (hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`);
const dbText = (db: number) => `${db > 0 ? "+" : ""}${db} dB`;

export function Select({ value, onChange, options, label, className }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; label: string; className?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-9 rounded-md border border-line bg-raised px-2.5 text-sm text-fg hover:bg-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand", className)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/**
 * The 10-band equalizer: a preset (Sonara's, or one you saved on the website), or each band from −12 to +12 dB, and
 * on or off. Changes are heard at once and saved to your account shortly after, so they follow you to Sonara's other
 * players. An EQ made in the website's advanced editor plays as it is; moving a slider here switches to the 10 bands.
 */
export function Equalizer({ compact = false }: { compact?: boolean }) {
  const { prefs, update, ready } = usePlaybackPrefs();
  const saved = useQuery({ queryKey: queryKeys.eqPresets, queryFn: () => eqApi.presets(), staleTime: 60_000, enabled: ready });
  const mine = saved.data?.items ?? [];
  const on = prefs.eq.enabled;
  const graphic = isGraphicLayout(prefs.eq.bands);
  const known = prefs.eq_preset in EQ_PRESETS || mine.some((p) => `${SAVED_PRESET}${p.id}` === prefs.eq_preset);
  const presets = [
    ...Object.entries(EQ_PRESETS).map(([value, p]) => ({ value, label: p.label })),
    ...mine.map((p) => ({ value: `${SAVED_PRESET}${p.id}`, label: p.name })),
    ...(known ? [] : [{ value: prefs.eq_preset, label: prefs.eq_preset === "custom" ? "Custom" : "Saved preset" }]),
  ];
  const choose = (value: string) => {
    if (value in EQ_PRESETS) return update({ eq_preset: value, eq_gains: EQ_PRESETS[value]!.gains });
    const preset = mine.find((p) => `${SAVED_PRESET}${p.id}` === value);
    if (preset) update({ eq_preset: value, eq: { ...prefs.eq, bands: preset.bands, preamp_db: preset.preamp_db } });
  };
  const setBand = (index: number, db: number) => {
    const gains = (graphic ? prefs.eq_gains : EQ_PRESETS.flat!.gains).map((g, i) => (i === index ? db : g));
    update({ eq_gains: gains, eq_preset: matchPreset(gains) });
  };
  const flat = graphic && prefs.eq.preamp_db === 0 && prefs.eq_gains.every((g) => g === 0);
  return (
    <div className={cn("grid gap-4", !ready && "pointer-events-none opacity-50")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="Equalizer"
            title={on ? "Turn the equalizer off" : "Turn the equalizer on"}
            onClick={() => update({ eq: { ...prefs.eq, enabled: !on } })}
            className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-white/25")}
          >
            <span aria-hidden className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left]", on ? "left-[18px]" : "left-0.5")} />
          </button>
          <Select label="Equalizer preset" value={prefs.eq_preset} onChange={choose} options={presets} className="min-w-44" />
        </div>
        <Button size="sm" variant="ghost" disabled={flat} onClick={() => update({ eq_preset: "flat", eq_gains: EQ_PRESETS.flat!.gains })}>
          Reset
        </Button>
      </div>
      {!graphic && (
        <p className="-mt-1 text-xs text-muted">
          This equalizer was made in the advanced editor on the website ({prefs.eq.bands.length} {prefs.eq.bands.length === 1 ? "band" : "bands"}) and plays as it is. Moving a slider here switches to the 10 bands.
        </p>
      )}
      <div className={cn("grid grid-cols-10 gap-1 rounded-lg bg-white/[0.04] px-2 pb-2 pt-3", compact ? "h-44" : "h-56", !on && "opacity-50")} role="group" aria-label="Equalizer bands">
        {EQ_BANDS.map((hz, i) => {
          const db = prefs.eq_gains[i] ?? 0;
          return (
            <div key={hz} className="flex min-h-0 flex-col items-center gap-1.5">
              <span className="text-[10px] tabular-nums text-muted">{db === 0 ? "0" : db > 0 ? `+${db}` : db}</span>
              <Slider.Root
                orientation="vertical"
                min={-EQ_RANGE_DB}
                max={EQ_RANGE_DB}
                step={0.5}
                value={[db]}
                onValueChange={([v]) => setBand(i, v ?? 0)}
                className="group relative flex w-5 flex-1 touch-none select-none flex-col items-center"
                aria-label={bandName(hz)}
              >
                <Slider.Track className="relative w-1 grow rounded-full bg-white/15">
                  <span aria-hidden className="absolute inset-x-[-3px] top-1/2 h-px bg-white/30" />
                  {/* Filled from 0 dB to the band's value, up for a boost and down for a cut. */}
                  <span
                    aria-hidden
                    className="absolute inset-x-0 rounded-full bg-brand"
                    style={db >= 0 ? { bottom: "50%", height: `${(db / (2 * EQ_RANGE_DB)) * 100}%` } : { top: "50%", height: `${(-db / (2 * EQ_RANGE_DB)) * 100}%` }}
                  />
                </Slider.Track>
                <Slider.Thumb aria-label={bandName(hz)} aria-valuetext={dbText(db)} className="block size-3.5 rounded-full bg-fg shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
              </Slider.Root>
              <span className="text-[10px] font-medium text-muted">{bandLabel(hz)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
