# Shoji

A Tauri 2 desktop app: a React and TypeScript front end in `src/`, the Rust shell in `src-tauri/`, and the agent runtime in `runtime/`. The runtime is TypeScript compiled with Bun, and runs the plan, build, check and review loop.

Keep this file short. It holds commands and standing conventions. The reasons behind decisions go in `DECISIONS.md`, not here.

## Read first

- `BRIEF.md`: the bet, what is in and out, what this product owns.
- `DECISIONS.md`: what was compared, chosen and rejected, and the owner's taste notes. Search it before proposing options.
- `DIRECTION.md`: what the product looks, sounds and feels like, and why. Read it before touching a screen.
- `src/styles/tokens.css`: the look, as values. The source of truth. The Zone design system page mirrors it.

## Commands

- `pnpm test`, `pnpm typecheck` and `pnpm build` must pass before every push. CI runs them, then builds the app on macOS, Windows and Linux.
- `pnpm tauri dev` runs the app. It needs Bun, which compiles the runtime into the sidecar the app bundles (`pnpm sidecar`). On Linux it also needs `libwebkit2gtk-4.1-dev` and `libdbus-1-dev`.
- `pnpm runtime --repo <path> --task "…" --stack haiku --cap 0.05` runs the runtime live on a git project.
- `pnpm review-check` asks the review seat to judge diffs with planted bugs and clean controls (`runtime/eval/`). It calls a model, so run it on Haiku with a cap and keep its results in `runtime/eval/results/`.
- `pnpm estimate-check` compares Receipts' one-model estimate with the routing spike's real Opus runs (`src/receipts/fixtures/spike.json`). It calls no model.
- The Installed app workflow (`scripts/installed/`) installs the built app on Windows and a Mac, does a real task in it with recorded answers, and updates an older release to it. Run it before a release. It calls no model.
- `site/` is the launch website, a static page with no dependencies. `node site/build.mjs` builds it into `site/dist`, and Vercel deploys it from `site/` when `main` changes it (see `site/README.md`).
- Runtime tests use `ScriptedProvider` in `runtime/test/helpers.ts` to answer as each role. They never call a model.
- `proof/` is the Product Kit's proof script. It is not wired to Shoji yet: the app's screens only render in a page with a fake bridge, and no config or `proof` script exists. Until it is, prove a screen from screenshots of the app and say what wasn't checked.

## Working on it

- Choices of taste or product go to the owner as options side by side, with a recommendation. Nothing merges or ships without the owner's word.
- Judge anything visual from screenshots, never from reading the code.
- Numbers in copy, release notes and pull requests are measured or left empty.
- A pull request that chooses something over something else adds an entry to `DECISIONS.md`.
- Each pull request adds an entry to `NOTES.md`: what was repeated, what came out generic, what the tooling missed, what the owner had to ask for.
- Pictures that back a decision or a claim go under `evidence/` (see `evidence/README.md`).

## Design

- The visual reference is the [Shoji board](https://claude.ai/artifact/QmS9N3LtJjXorvwgz7LE6D), drawn with the [Zone design system](https://claude.ai/artifact/SLqCMkNxsJ3gPiBLvZ2rSx). The old prototype is retired. Until every screen carries the 2026-12 revamp, the [revamp canvas](https://claude.ai/artifact/CdFr3HRPaMXwdgZGuAR8pv) shows the locked look (`DIRECTION.md`), and the board catches up slice by slice. A UI change starts on the board, or updates it in the same PR. A change to the tokens or a shared component updates Zone too.
- The Zone tokens live in `src/styles/tokens.css`. Use those variables and don't add new colours. The accents a person can pick are in `src/look/accent.ts`.
- Zone has two themes, Dark (the darkroom) and Light (paper), set on `<html data-theme>`. Every colour must come from a token so both turn over: draw faint lines and fills in `rgba(var(--ink-rgb), a)`, never in literal white or black.
- Red (`--safe`) only means running or spending. Inside the app the mark is drawn without its red seal.
- Green (`--good`) and a softer red (`--bad`) only mark how something came out: passed or failed, added or removed. Use them on small marks and short words, never on surfaces. The Windows Close button's hover red is the system's own.
- Motion uses the duration and easing tokens. Every effect must be able to be turned off in Settings.
- Every element must earn its place. Don't add stray numbers, placeholders or controls that do nothing yet.
- Keep corners small and rounding light.
- Structure is bento: panes, groups and figures meet on hairlines with square joins. Controls are lifted: a choice sits in a 5px tray (`.seg`) and the pick rises as a 3px `--z3` tile, like the thread's Conversation and Code switch. Switches and toggled chips use the same tile. The pick in a menu is a lifted row (`--here`), and a tick there only means on or off. Accent fill (`--accent`, ink unless the person picks another) is only for the button that moves the work on.

## Models and money

- The default stack: Opus 5.6 plans, Sonnet 5.6 builds, Haiku 5.5 scouts and reviews.
- The maintainer's API key has a small budget. Tests must replay recorded responses, never call a model. Live development runs use Haiku 5.5 only, with a hard spending cap.
- In cloud sessions the key is `SHOJI_API_KEY`. Never print it.

## Never

- Push a `v*` tag or publish a release. The owner does.
- Build automatic background trials or anything else that spends while the person is away.
- Sign in with a Claude or Gemini subscription. Those providers take API keys only. Running the person's own, unmodified Claude Code or Codex, which they signed in to themselves, is allowed (`DECISIONS.md`, 2026-12-16).
