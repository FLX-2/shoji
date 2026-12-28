/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { configDefaults } from "vitest/config";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import { readFileSync } from "node:fs";
const host = process.env.TAURI_DEV_HOST;
const version: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },

  // The app's window, and the page it serves to the person's phone (src/phone).
  build: { rollupOptions: { input: ["index.html", "phone.html"] } },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },

  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    // The practice project's tests fail on purpose, for a first task to fix. They're Node's, not Shoji's.
    exclude: [...configDefaults.exclude, "src-tauri/practice/**"],
    // Trial and runtime tests clone repositories and run checks as real processes. Windows runners can
    // take several seconds over them, and a macOS runner took over 20 while a headless browser started
    // beside them for the first time, with nothing wrong either time.
    testTimeout: 60_000,
  },
}));
