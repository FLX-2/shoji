import fs from "node:fs";
import path from "node:path";

/** Files that decide what a page shows. */
const DRAWS = /\.(css|scss|sass|less|styl|html?|jsx|tsx|vue|svelte|astro)$/i;
/** The ones of those that only test or document a component. */
const ASIDE = /(^|\/)(__tests__|__mocks__|tests?|e2e)\/|\.(test|spec|stories)\.\w+$/i;

/** The files a diff changes, as they're named after it. */
const changedFiles = (diff: string) => [...diff.matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((m) => m[1]);

/** Where a framework that names its pages by their files keeps them, and which part of the name is the address. */
const ROUTES: { needs: string; page: RegExp }[] = [
  { needs: "next", page: /^(?:src\/)?app\/(?:(.*)\/)?page\.[jt]sx?$/ },
  { needs: "next", page: /^(?:src\/)?pages\/(?!_|api\/)(.*?)(?:\/?index)?\.[jt]sx?$/ },
  { needs: "nuxt", page: /^(?:app\/)?pages\/(.*?)(?:\/?index)?\.vue$/ },
  { needs: "astro", page: /^src\/pages\/(.*?)(?:\/?index)?\.(?:astro|html)$/ },
  { needs: "@sveltejs/kit", page: /^src\/routes\/(?:(.*)\/)?\+page\.svelte$/ },
];

function manifest(root: string): { scripts: Record<string, string>; packages: Record<string, string> } {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return { scripts: pkg.scripts ?? {}, packages: { ...pkg.dependencies, ...pkg.devDependencies } };
  } catch {
    return { scripts: {}, packages: {} };
  }
}

/**
 * The pages worth opening to see a change Build didn't look at itself: the ones whose own files it changed, where
 * the framework names pages by their files, or the front page. Empty when nothing in it changes what a page shows.
 */
export function pagesFor(root: string, diff: string): string[] {
  const files = changedFiles(diff).filter((file) => DRAWS.test(file) && !ASIDE.test(file));
  if (!files.length) return [];
  const { packages } = manifest(root);
  const own = files.flatMap((file) =>
    ROUTES.filter((r) => r.needs in packages).flatMap((r) => {
      const found = file.match(r.page);
      if (!found) return [];
      // A group such as (shop) isn't part of the address, and [slug] can't be opened without knowing one.
      const parts = (found[1] ?? "").split("/").filter((part) => part && !/^\(.*\)$/.test(part));
      return parts.some((part) => /[[\]@]/.test(part)) ? [] : [`/${parts.join("/")}`];
    }),
  );
  return own.length ? [...new Set(own)] : ["/"];
}

/** Whether the dev command names a script the project has. A command of another kind is taken at its word. */
export function canServe(root: string, command: string): boolean {
  const script = command.trim().match(/^(?:npm run|pnpm(?: run)?|yarn(?: run)?|bun run) ([\w:.-]+)$/)?.[1];
  return !script || script in manifest(root).scripts;
}

/** What a desktop app is built with, when the project is one. Its page in a browser lacks what the app gives it. */
export function desktopApp(root: string): "Tauri" | "Electron" | undefined {
  if (["tauri.conf.json", "tauri.conf.json5", "Tauri.toml"].some((f) => fs.existsSync(path.join(root, "src-tauri", f))))
    return "Tauri";
  return "electron" in manifest(root).packages ? "Electron" : undefined;
}
