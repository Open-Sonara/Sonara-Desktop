import { defineConfig } from "@playwright/test";

// The README's screenshots (tests/screenshots); `pnpm screenshots` builds first. Not part of `pnpm e2e`.
export default defineConfig({
  testDir: "tests/screenshots",
  timeout: 240_000,
  workers: 1,
  reporter: "list",
});
