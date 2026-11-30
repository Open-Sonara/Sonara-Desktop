import { useMutation } from "@tanstack/react-query";
import { Check, Laptop, Loader2, Monitor, MonitorSpeaker, Smartphone, Speaker, Tablet, Tv, WifiOff, type LucideIcon } from "lucide-react";
import { Popover } from "radix-ui";
import { toast } from "sonner";
import { transferPlayback } from "@/components/connect/connect-bridge";
import { useRemoteDevice } from "@/components/connect/use-remote";
import { IconButton } from "@/components/ui";
import { OutputSelect } from "@/features/sound/output-select";
import { errorMessage } from "@/lib/api/errors";
import type { Device, DeviceType } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/utils/format";
import { useConnectStore } from "@/stores/connect-store";
import { usePlayerStore } from "@/stores/player-store";

const ICONS: Record<DeviceType, LucideIcon> = {
  browser: Laptop,
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
  tv: Tv,
  speaker: Speaker,
  other: MonitorSpeaker,
};

function linkMessage(status: string, problem: string | null): string | null {
  switch (status) {
    case "registering":
    case "connecting":
      return "Connecting to your other devices…";
    case "retrying":
      return "Reconnecting…";
    case "unavailable":
      return problem ?? "Sonara Connect isn’t available.";
    default:
      return null;
  }
}

function DeviceRow({
  device,
  title,
  subtitle,
  current,
  pending,
  onSelect,
}: {
  device: Pick<Device, "device_type" | "online"> | null;
  title: string;
  subtitle: string;
  current: boolean;
  pending: boolean;
  onSelect?: () => void;
}) {
  const Icon = device ? (ICONS[device.device_type] ?? MonitorSpeaker) : Monitor;
  return (
    <li>
      <button
        type="button"
        disabled={!onSelect || pending}
        onClick={onSelect}
        aria-current={current ? "true" : undefined}
        className={cn("flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left", onSelect ? "hover:bg-hover" : "cursor-default")}
      >
        <Icon className={cn("size-6 shrink-0", current ? "text-brand" : "text-muted")} aria-hidden />
        <span className="grid min-w-0 flex-1">
          <span className={cn("truncate font-medium", current && "text-brand")}>{title}</span>
          <span className="truncate text-xs text-muted">{subtitle}</span>
        </span>
        {pending ? <Loader2 className="size-4 animate-spin text-muted" aria-hidden /> : current ? <Check className="size-4 text-brand" aria-hidden /> : null}
      </button>
    </li>
  );
}

/** Sonara Connect: which device plays, and moving playback to another one. */
export function DevicesButton() {
  const status = useConnectStore((s) => s.status);
  const problem = useConnectStore((s) => s.problem);
  const devices = useConnectStore((s) => s.devices);
  const deviceId = useConnectStore((s) => s.deviceId);
  const localPlaying = usePlayerStore((s) => s.isPlaying);
  const remote = useRemoteDevice();
  const transfer = useMutation({
    mutationFn: (device: Device) => transferPlayback(device.id),
    onError: (error) => toast.error(errorMessage(error, "Couldn’t move playback to that device.")),
  });
  if (status === "off") return null;

  const self = devices.find((d) => d.id === deviceId) ?? null;
  const others = devices
    .filter((d) => d.id !== deviceId)
    .sort((a, b) => Number(b.online) - Number(a.online) || (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""));
  const message = linkMessage(status, problem);
  const connected = status === "connected";

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton label={remote ? `Playing on ${remote.name}` : "Connect to a device"} active={Boolean(remote)} size="sm">
          <MonitorSpeaker className="size-[18px]" aria-hidden />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" align="end" sideOffset={10} className="z-50 w-80 rounded-lg border border-line bg-raised p-2 text-sm shadow-menu">
          <p className="px-2.5 pb-1 pt-1.5 text-base font-bold">Connect to a device</p>
          {message && (
            <p className="px-2.5 pb-2 text-xs text-muted" role="status">
              {message}
            </p>
          )}
          <ul className="grid gap-0.5" aria-label="Your devices">
            <DeviceRow
              device={self ?? { device_type: "desktop", online: true }}
              title="This computer"
              subtitle={`${remote ? "Available" : localPlaying ? "Playing" : "Ready"}${self ? ` · ${self.name}` : ""}`}
              current={!remote}
              pending={transfer.isPending && transfer.variables?.id === deviceId}
              onSelect={remote && connected && self ? () => transfer.mutate(self) : undefined}
            />
            {!remote && (
              <li className="pb-1.5 pl-11 pr-2.5">
                <OutputSelect className="h-8 w-full text-[13px]" />
              </li>
            )}
            {others.map((d) => {
              const isActive = remote?.id === d.id;
              return (
                <DeviceRow
                  key={d.id}
                  device={d}
                  title={d.name}
                  subtitle={d.online ? (isActive ? "Playing" : "Available") : `Offline${d.last_active_at ? ` · seen ${formatRelativeTime(d.last_active_at)}` : ""}`}
                  current={isActive}
                  pending={transfer.isPending && transfer.variables?.id === d.id}
                  onSelect={d.online && connected && !isActive ? () => transfer.mutate(d) : undefined}
                />
              );
            })}
          </ul>
          {others.length === 0 && connected && (
            <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted">
              <WifiOff className="size-3.5" aria-hidden /> Open Sonara on another device to play there.
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
