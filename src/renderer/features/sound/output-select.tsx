import { useEffect, useState } from "react";
import { canChooseOutput, listAudioOutputs, useOutputDevice, type AudioOutput } from "@/lib/player/output-device";
import { Select } from "./equalizer";

/** The computer's audio outputs, kept current as devices are plugged in and out. */
export function useAudioOutputs(): AudioOutput[] {
  const [outputs, setOutputs] = useState<AudioOutput[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      void listAudioOutputs().then((list) => {
        if (alive) setOutputs(list);
      });
    };
    load();
    navigator.mediaDevices?.addEventListener?.("devicechange", load);
    return () => {
      alive = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", load);
    };
  }, []);
  return outputs;
}

/** Which speakers this computer plays on. Nothing when the outputs can't be listed. */
export function OutputSelect({ className }: { className?: string }) {
  const outputs = useAudioOutputs();
  const deviceId = useOutputDevice((s) => s.deviceId);
  const label = useOutputDevice((s) => s.label);
  const setDevice = useOutputDevice((s) => s.setDevice);
  if (!canChooseOutput() || outputs.length === 0) return null;
  const unplugged = deviceId !== null && !outputs.some((o) => o.id === deviceId);
  const options = [
    { value: "", label: "System default" },
    ...outputs.map((o) => ({ value: o.id, label: o.label })),
    ...(unplugged ? [{ value: deviceId, label: `${label ?? "The chosen output"} (not connected)` }] : []),
  ];
  return <Select label="Speakers" value={deviceId ?? ""} onChange={(value) => setDevice(outputs.find((o) => o.id === value) ?? null)} options={options} className={className} />;
}
