import { Columns3, X } from "lucide-react";
import { IconButton } from "@/components/ui";
import { showLyricsInMiddle } from "@/features/lyrics/lyrics-place";
import { LyricsView } from "@/features/lyrics/lyrics-view";
import { QueueView } from "@/features/queue/queue-view";
import { VideoStage } from "@/features/video/video-stage";
import { cn } from "@/lib/utils";
import { useUiStore, type RightPanelTab } from "@/stores/ui-store";

const TABS: { value: Extract<RightPanelTab, "queue" | "lyrics" | "video">; label: string }[] = [
  { value: "queue", label: "Queue" },
  { value: "lyrics", label: "Lyrics" },
  { value: "video", label: "Video" },
];

/** The panel on the right: the queue, the lyrics or the video. */
export function RightPanel() {
  const tab = useUiStore((s) => s.rightPanelTab);
  const open = useUiStore((s) => s.openRightPanel);
  const close = useUiStore((s) => s.closeRightPanel);
  const shown = TABS.some((t) => t.value === tab) ? tab : "queue";
  return (
    <aside className="flex min-h-0 w-[min(380px,32vw)] shrink-0 flex-col rounded-panel bg-panel" aria-label="Side panel">
      <div className="flex items-center gap-1 px-3 pb-1 pt-2.5">
        <div role="tablist" aria-label="Show" className="flex flex-1 gap-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={shown === t.value}
              onClick={() => open(t.value)}
              className={cn("h-8 rounded-full px-3 text-[13px] font-semibold", shown === t.value ? "bg-fg text-panel" : "text-muted hover:bg-hover hover:text-fg")}
            >
              {t.label}
            </button>
          ))}
        </div>
        {shown === "lyrics" && (
          <IconButton label="Show lyrics in the middle" tooltip="Show in the middle" size="sm" onClick={showLyricsInMiddle}>
            <Columns3 className="size-4" aria-hidden />
          </IconButton>
        )}
        <IconButton label="Close the side panel" tooltip="Close" size="sm" onClick={close}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
        {shown === "queue" && <QueueView />}
        {shown === "lyrics" && <LyricsView />}
        {shown === "video" && <VideoStage />}
      </div>
    </aside>
  );
}
