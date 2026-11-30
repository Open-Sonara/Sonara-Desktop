import { cn } from "@/lib/utils";

/** The Sonara mark: a dot and two open rings (from the web app's icon). */
export function SonaraMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden focusable="false" className={cn("text-brand", className)}>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6">
        <circle cx="16" cy="16" r="3.2" fill="currentColor" stroke="none" />
        <path d="M24 16A8 8 0 1 1 12 9.07" />
        <path d="M27.26 22.5A13 13 0 1 1 16 3" strokeOpacity="0.5" />
      </g>
    </svg>
  );
}
