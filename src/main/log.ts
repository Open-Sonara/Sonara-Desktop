import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_BYTES = 1024 * 1024;

export interface Logger {
  info(message: string, ...rest: unknown[]): void;
  warn(message: string, ...rest: unknown[]): void;
  error(message: string, ...rest: unknown[]): void;
  debug(message: string, ...rest: unknown[]): void;
}

function format(value: unknown): string {
  if (value instanceof Error) return value.stack ?? value.message;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * A small log file in the app's data folder (`logs/main.log`, about 1 MB, the previous one kept as `main.old.log`),
 * so update and connection problems can be looked at afterwards. Callers log what happened (server origins, error
 * codes), never page contents.
 */
export function createLogger(dir: string): Logger {
  const file = join(dir, "main.log");
  let ready = false;
  const write = (level: string, message: string, rest: unknown[]) => {
    const line = `${new Date().toISOString()} ${level} ${[message, ...rest].map(format).join(" ")}\n`;
    if (level === "ERROR") console.error(line.trimEnd());
    else console.log(line.trimEnd());
    try {
      if (!ready) {
        mkdirSync(dir, { recursive: true });
        ready = true;
      }
      try {
        if (statSync(file).size > MAX_BYTES) renameSync(file, join(dir, "main.old.log"));
      } catch {
        // No log yet.
      }
      appendFileSync(file, line, "utf8");
    } catch {
      // Logging must never break the app.
    }
  };
  return {
    info: (m, ...r) => write("INFO", m, r),
    warn: (m, ...r) => write("WARN", m, r),
    error: (m, ...r) => write("ERROR", m, r),
    debug: () => {},
  };
}
