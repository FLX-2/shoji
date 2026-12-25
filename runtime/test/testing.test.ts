// @vitest-environment node
import { describe, expect, it } from "vitest";
import { onlyTests, withoutTrim } from "../src/testing";

const installed = (tool: string) => ["vitest", "tsc", "eslint", "vite"].includes(tool);
const free = (command: string) => onlyTests(command, installed);

describe("commands that only test or build", () => {
  it("run without asking, however they're written", () => {
    for (const command of [
      "npm test",
      "npm run test -- src/settings.test.ts",
      "npm run test:unit",
      "pnpm typecheck",
      "pnpm -C web test",
      "yarn build",
      "npx vitest run src/a.test.ts",
      "npx tsc --noEmit",
      "npx --no-install eslint src",
      "pnpm exec vitest run -t \"adds a row\"",
      "cargo test",
      "cargo check --manifest-path src-tauri/Cargo.toml",
      "cd src-tauri && cargo test",
      "cd src-tauri && cargo clippy 2>&1 | grep warning",
      "CI=1 npm test 2>&1 | tail -n 40",
      "npm test > nul".replace(" > nul", " 2>nul"),
      "go test ./...",
      "python -m pytest tests",
      "node --test",
      "node --version",
      "git status --short",
      "git diff --stat",
      "where cargo",
    ])
      expect(free(command), command).toBe(true);
  });

  it("ask when the words do more, or leave it in doubt", () => {
    for (const command of [
      "",
      "npm install",
      "npm ci && npm test",
      "npm run deploy",
      "npm run build:release",
      "npm publish",
      "npx cowsay hi",
      // Not installed, so npx would download it.
      "npx jest",
      "pnpm dlx vitest",
      "node scripts/patch.js",
      "node -e \"require('fs')\"",
      "cargo run",
      "cargo install ripgrep",
      "cargo publish",
      "cd .. && npm test",
      "cd C:\\Windows && npm test",
      "cd ~/other && npm test",
      "npm --prefix ../other test",
      "npm test > out.txt",
      "npm test & del src",
      "npm test; rm -rf src",
      "npm test && git push",
      "npm test $(cat .env)",
      "npm test `whoami`",
      "npm test | sh",
      "npm test | grep -r KEY",
      "git status | grep KEY .env",
      "echo %SECRET%",
      "cat .env",
      "git diff",
      "git checkout -- package-lock.json",
      "npm test\nrm -rf src",
    ])
      expect(free(command), command).toBe(false);
  });

  it("are run without a trailing head or tail, which hides a failure and isn't there on Windows", () => {
    expect(withoutTrim("npm test 2>&1 | tail -50")).toBe("npm test");
    expect(withoutTrim("cargo test | head -n 20")).toBe("cargo test");
    expect(withoutTrim("npm test | grep fail")).toBe("npm test | grep fail");
    expect(withoutTrim("cat a.txt | tail -5 && npm test")).toBe("cat a.txt | tail -5 && npm test");
  });
});
