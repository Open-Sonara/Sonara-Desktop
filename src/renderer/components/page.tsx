import { AlertTriangle, Pause, Pencil, Play, Shuffle, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { isOfflineError } from "@/lib/auth/auth-provider";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";
import { Button, EmptyState, IconButton, Skeleton } from "./ui";

/** The scrolling content of a page, with the usual padding. */
export function Page({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  return (
    <div className={cn("px-6 pb-12 pt-4", className)} aria-label={label}>
      {children}
    </div>
  );
}

/** A big header for an album, playlist, artist or Liked Songs: cover, kind, title, details. */
export function CollectionHeader({
  cover,
  kind,
  title,
  details,
  description,
  onEdit,
}: {
  cover: ReactNode;
  kind: string;
  title: string;
  details?: ReactNode;
  description?: string | null;
  /** The cover and title open "Edit details" (a playlist you may edit). */
  onEdit?: () => void;
}) {
  return (
    <header className="flex items-end gap-6 pb-6 pt-6">
      {onEdit ? (
        <button type="button" onClick={onEdit} aria-label="Edit details" className="group relative size-[clamp(140px,20vw,232px)] shrink-0 shadow-2xl shadow-black/50 [&>*:first-child]:size-full">
          {cover}
          <span aria-hidden className="absolute inset-0 grid place-items-center rounded-md bg-black/60 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
            <span className="grid justify-items-center gap-2">
              <Pencil className="size-10" />
              Choose picture
            </span>
          </span>
        </button>
      ) : (
        <div className="size-[clamp(140px,20vw,232px)] shrink-0 shadow-2xl shadow-black/50 [&>*]:size-full">{cover}</div>
      )}
      <div className="min-w-0 pb-1">
        <p className="text-[13px] font-medium">{kind}</p>
        <h1 className={cn("mt-1 line-clamp-2 break-words font-black tracking-tight", title.length > 30 ? "text-4xl" : "text-[clamp(2.5rem,6vw,5.5rem)] leading-[1.02]")}>
          {onEdit ? (
            <button type="button" onClick={onEdit} title="Edit details" className="cursor-pointer text-left">
              {title}
            </button>
          ) : (
            title
          )}
        </h1>
        {description && <p className="mt-3 line-clamp-2 text-sm text-muted">{description}</p>}
        {details && <div className="mt-3 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">{details}</div>}
      </div>
    </header>
  );
}

/** The row under a header: the big play button, shuffle, and whatever else the page offers. */
export function ActionRow({
  onPlay,
  onShuffle,
  playing,
  playLabel,
  disabled,
  children,
}: {
  onPlay: () => void;
  onShuffle?: () => void;
  playing?: boolean;
  playLabel: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 py-5">
      <button
        type="button"
        onClick={onPlay}
        disabled={disabled}
        aria-label={playing ? "Pause" : playLabel}
        className="grid size-14 place-items-center rounded-full bg-brand text-brand-fg shadow-lg shadow-black/40 transition-transform hover:scale-105 hover:bg-brand-hover disabled:opacity-50"
      >
        {playing ? <Pause className="size-6" fill="currentColor" aria-hidden /> : <Play className="size-6 translate-x-0.5" fill="currentColor" aria-hidden />}
      </button>
      {onShuffle && (
        <IconButton label="Shuffle play" size="lg" onClick={onShuffle} disabled={disabled}>
          <Shuffle className="size-6" aria-hidden />
        </IconButton>
      )}
      {children}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="px-6 pt-10" aria-busy="true">
      <div className="flex items-end gap-6">
        <Skeleton className="size-[200px]" />
        <div className="grid flex-1 gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <div className="mt-10 grid gap-3">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

/** A page that couldn't load: offline (with the way to downloads), or another problem with a retry. */
export function PageError({ error, onRetry, what }: { error: unknown; onRetry: () => void; what: string }) {
  if (isOfflineError(error)) {
    return (
      <EmptyState
        icon={<WifiOff />}
        title="You’re offline"
        description={`${what} can’t be loaded while your Sonara server is out of reach. Your downloads still play.`}
        action={
          <Button variant="primary" onClick={() => (window.location.hash = "#/downloads")}>
            Go to Downloads
          </Button>
        }
      />
    );
  }
  // A server error names its request, so it can be found in the server’s log.
  const reference = isApiError(error) && error.status >= 500 ? error.requestId : null;
  return (
    <EmptyState
      icon={<AlertTriangle />}
      title={`${what} couldn’t be loaded`}
      description={
        <>
          {errorMessage(error)}
          {reference && <span className="mt-2 block select-text font-mono text-xs text-muted">Reference: {reference}</span>}
        </>
      }
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}

export function Dot() {
  return <span aria-hidden>•</span>;
}
