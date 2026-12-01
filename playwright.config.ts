import { defineConfig } from "@playwright/test";

// Runs the built app (dist/) with Playwright's Electron support; `pnpm e2e` builds first.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // On CI, failures also become annotations on the run (readable without signing in to GitHub).
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
});
