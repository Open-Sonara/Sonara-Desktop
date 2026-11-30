import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "./ui";

/** "Search in this list": a search button that opens a box (also Ctrl+F); Esc clears and closes it. */
export function ListFilter({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const [open, setOpen] = useState(value !== "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setOpen(true);
        window.setTimeout(() => input.current?.select(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <IconButton label={label} tooltip={`${label} (Ctrl+F)`} className="ml-auto" onClick={() => setOpen(true)}>
        <Search className="size-5" aria-hidden />
      </IconButton>
    );
  }
  const close = () => {
    onChange("");
    setOpen(false);
  };
  return (
    <div className="ml-auto flex h-9 w-64 items-center gap-2 rounded-md bg-white/[0.07] px-2.5 focus-within:ring-2 focus-within:ring-white/30">
      <Search className="size-4 shrink-0 text-muted" aria-hidden />
      <input
        ref={input}
        type="text"
        role="searchbox"
        value={value}
        placeholder={label}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
        onBlur={() => {
          if (!value) setOpen(false);
        }}
        className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
      />
      {value && (
        <button type="button" aria-label="Clear" onMouseDown={(e) => e.preventDefault()} onClick={close} className="grid size-6 place-items-center rounded-full text-muted hover:text-fg">
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
