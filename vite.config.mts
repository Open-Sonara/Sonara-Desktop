import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL("./src/renderer", import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

// The player: a React app served from sonara-app://app/ (see src/main/app-protocol.ts).
export default defineConfig({
  root,
  base: "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": root } },
  define: {
    // The web modules the player shares read the client version from Next.js's environment.
    "process.env.NEXT_PUBLIC_SONARA_WEB_VERSION": JSON.stringify(version),
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production"),
  },
  build: {
    outDir: fileURLToPath(new URL("./dist/renderer", import.meta.url)),
    emptyOutDir: true,
    target: "chrome140",
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      onwarn(warning, warn) {
        // Shared web modules start with "use client" (a Next.js directive); it means nothing here.
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
});
