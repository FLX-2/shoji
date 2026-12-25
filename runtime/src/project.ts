import fs from "node:fs";
import path from "node:path";
import type { FolderCheck } from "./pipeline";

/** Scripts that check a project, in the order they run: the quick ones first. The first name a project has of
 *  each row is the one that runs. */
const CHECKS = [["typecheck", "type-check", "check-types", "tsc"], ["lint"], ["test"]];

/** What `npm init` writes when there are no tests, which always fails. */
const NO_TESTS = /no test specified/;

/** A build that only compiles, rather than one that packages an app or sends it anywhere. */
const COMPILES = /\b(tsc|vue-tsc|vite build|next build|astro build|webpack|rollup|esbuild)\b/;
const PACKAGES = /tauri|electron|deploy|publish|release|upload/;

/** The project's own scripts, run with whichever package manager its lockfile names. A project with none that
 *  check it is built instead, when its build only compiles. */
export function defaultChecks(root: string): string[] {
  const pkgFile = path.join(root, "package.json");
  if (!fs.existsSync(pkgFile)) return [];
  const scripts: Record<string, string> = JSON.parse(fs.readFileSync(pkgFile, "utf8")).scripts ?? {};
  const pm = fs.existsSync(path.join(root, "pnpm-lock.yaml"))
    ? "pnpm"
    : fs.existsSync(path.join(root, "yarn.lock"))
      ? "yarn"
      : fs.existsSync(path.join(root, "bun.lock"))
        ? "bun"
        : "npm";
  const named = CHECKS.flatMap((names) => names.find((s) => s in scripts && !NO_TESTS.test(scripts[s])) ?? []);
  const build = scripts.build ?? "";
  if (!named.length && COMPILES.test(build) && !PACKAGES.test(build)) named.push("build");
  return named.map((s) => `${pm} run ${s}`);
}

/** The project's Rust, tested only when a thread changes it. A Tauri app keeps it in src-tauri. */
export function folderChecks(root: string): FolderCheck[] {
  if (fs.existsSync(path.join(root, "Cargo.toml"))) return [{ folder: ".", command: "cargo test" }];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^[\w.-]+$/.test(e.name) && e.name !== "node_modules" && e.name !== "target")
    .filter((e) => fs.existsSync(path.join(root, e.name, "Cargo.toml")))
    .map((e) => ({ folder: e.name, command: `cargo test --manifest-path ${e.name}/Cargo.toml` }));
}
