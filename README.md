<p align="center">
  <a href="https://shoji-app.vercel.app/"><img src=".github/media/banner.jpg" alt="The shoji wordmark behind the app's window, in red-orange light." width="100%"></a>
</p>

<h3 align="center">The right model for every step.</h3>

<p align="center">
  A free desktop app for building software with AI. You describe a change, and a small team of models plans it, builds it and checks it, each one chosen for its step.
</p>

<p align="center">
  <a href="#install"><b>Download</b></a>
  &nbsp;·&nbsp;
  <a href="https://shoji-app.vercel.app/">Website</a>
  &nbsp;·&nbsp;
  <a href="https://shoji-app.vercel.app/#film">Watch the film</a>
  &nbsp;·&nbsp;
  <a href="docs/guide.md">Guide</a>
</p>

<p align="center">
  <sub>macOS · Windows · Linux &nbsp;|&nbsp; Anthropic, OpenAI, ChatGPT, Gemini, OpenRouter, Ollama or LM Studio, and Claude Code or Codex on your plan &nbsp;|&nbsp; MIT license</sub>
</p>

<br>

## How it works

A change is a series of steps. Shoji gives each step the model that suits it. The strong model plans, where judgment matters. Faster, cheaper models read, build and review.

| Step | What it does | Model | Cost |
| --- | --- | --- | ---: |
| **Scout** | Finds the files that matter and sums them up. | Haiku 5.5 | $0.001 |
| **Plan** | Writes the steps the build follows. | Opus 5.5 | $0.071 |
| **Build** | Edits the code, runs your tests and fixes what they catch. | Sonnet 5.5 | $0.025 |
| **Review** | Reads the diff and says if it's ready. | Haiku 5.5 | $0.001 |
| **You** | Accept it. Nothing is committed until you do. | | **$0.098** |

<sub>One sample task: an annual billing toggle on a pricing page, on the models of October 2026. Shoji now starts with Opus 5.6 and Sonnet 5.6, at the same prices per token. Change any role's model in Stack.</sub>

In a test on six real tasks in October 2026, routing each step this way cost 55% less per accepted change than running every step on Opus 5.5, and all six were accepted, the same as Opus alone.

Not every message needs every step. A small edit takes a Quick change that skips the plan, and a question gets an answer that changes nothing. Pick Lead decides, and a lead on your Scout model calls only the steps a task needs. It can't skip the checks or the review.

## On the plan you already pay for

If you use Claude Code on a Claude plan, or Codex on a ChatGPT plan, Shoji finds it on your computer and lists its models in Stack. A step you give it runs in that program, unmodified and signed in by you, so it counts against your plan and not an API key. Shoji never sees the sign-in.

<img src="site/src/img/stack.webp" alt="Stack with On my Claude plan picked: every step runs in Claude Code, on Haiku, Opus and Sonnet." width="100%">

Or use a key from Anthropic, OpenAI, Google or OpenRouter, or run models free on your own computer, and mix them step by step. Partway through a thread, the menu beside Send hands the next run to another stack. The work, the plan and the branch stay.

## Every step in view

The conversation shows each step as it runs, with its model and its work. The code opens beside it the moment a file changes.

<img src="site/src/img/running.webp" alt="A thread mid-run: your threads in the sidebar, the steps in the middle, and the changed files with their diffs on the right." width="100%">

- **Code:** every changed file with its diff. Comment on a line, then send your notes as one request for changes.
- **Preview:** your dev server at 360, 768 or 1280 px, showing this thread's work. Write "run the dev server" and it starts here, with no model.
- **Terminal:** tests and commands as they run, beside your own shell in the thread's copy of the project.
- **Ask:** questions on the side, answered while a run works, that never steer it.

The message box stays open the whole time, and Shoji sends each message where it fits. The route shows beside Send before you send, and you can pick another.

- **Write while it works.** Enter tells the working step at its next turn, without stopping the run. Alt+Enter keeps the message until the run ends.
- **Ask a question.** Scout reads the code and answers in the thread, and nothing in the project changes.
- **Call a seat by name.** Start with `@scout`, `@plan`, `@build` or `@review`, and add `on opus` to run that seat on another model for that one message.
- **Note a plan's lines.** While a plan waits for you, write a note on any line, then have it planned again or build it as it is.
- **Go back.** Edit from here, on an earlier message, puts the files and the conversation back to before it, and sends your edit.
- **Say the next step.** "build it", "fix it" and "looks good, commit it" do what their buttons do.

## Point at it, and say what should change

Press Pick in Preview, click a part of your page and write what you want. Build gets the element with your words. When a change shows on a page, Review opens your app in a browser to look for itself, and tells you when it couldn't see the change.

<p align="center"><img src="site/src/img/pick.webp" alt="Preview with a button picked on a pricing page, and a box under it that says Make this button stand out." width="452"></p>

## Nothing is committed until you accept it

Each thread works on its own branch, in its own copy of your project, so your checkout stays as it was. Keep or revert file by file, then commit the rest under your own git name. Shoji never pushes on its own. When you're ready, Push and open PR takes you to the pull request. With GitHub's `gh` signed in, the thread then follows its checks and comments, and a fix or the merge waits for your press.

<img src="site/src/img/accept.webp" alt="Ready to accept: the checks pass, the review approved the change, a receipt sits under it, and the page shows before and after." width="100%">

## Every task leaves a receipt

The model behind each step and what it cost, set against running every step on one strong model. Export any month as CSV.

<img src="site/src/img/receipts.webp" alt="Receipts for a month: spend, savings against one model, cost per accepted task, and a receipt for one task." width="100%">

## Your stack, your call

Home says your route in a sentence, and opens onto the five steps, each with its model to change. Pick a preset there and new threads run on it, while your own stack stays as you saved it. Stack is where you change your own: each save is a version in `stack.lock`, so you can see what changed and when.

<img src="site/src/img/home.webp" alt="Home with the stack open under the message box: Scout on Haiku, Plan on Opus, Build on Sonnet, Check with your tests, Review on Haiku." width="100%">

Not sure how much model a task needs? Race it, or try a stack on work you've already accepted.

- **Race** runs one task on every setting from Draft up at once, and keeps the cheapest that passes its checks and review.
- **Test the stack** has each role's model answer one short message, so one that can't run says so before a task.
- **Trial** replays your latest accepted tasks on another stack, in scratch copies of your project, and tells you what changed.
- **Watching** compares each model's week with the four before, and names one that got slower, dearer or worse at its role.
- **New models** arrive with the model list, which updates once a day, so a new model needs no new release. You decide when to trial it.

<table>
  <tr>
    <td width="58%"><img src="site/src/img/race.webp" alt="A finished race: Draft won for $0.039, and Standard was stopped at $0.072."></td>
    <td width="42%"><img src="site/src/img/trial.webp" alt="A trial of Build on Haiku 5.5: five tasks replayed, with cost, checks and review against the first run."></td>
  </tr>
</table>

## Several threads at once, and a limit that holds

Every thread has its own branch and copy, so threads never step on each other. A role can run your project's checks at any time. Any other command, like installing a package, waits for you to allow it once, always for that project, or not at all. Settings can let commands run on their own, asking only before risky ones, or never.

<img src="site/src/img/agents.webp" alt="Agents: three threads running at once, one waiting for permission to run a command." width="100%">

<img src="site/src/img/price.webp" alt="A task typed on Home. Beside Send: $0.093 to $0.11, at most $0.50." width="100%">

Before you send, the box says what a task like it has cost you and the most it can. Each thread has a spending limit, and Shoji stops before any call that could pass it. A daily limit asks before a new thread could take the day past it.

## Several builders on one plan

When a plan has pieces that don't touch the same files, each gets its own builder and they work at the same time, side by side in the thread. The simple pieces go to the cheaper model. Then the checks run once and Review reads the whole change. Building the same plans both ways, several builders took 23% less time and cost 17% more ([how it was measured](evidence/measurements/several-builders-2026-12-28.md)).

## From the sofa, on your phone

Scan a code in Settings and your threads open in your phone's browser. Read a plan, answer when a step asks to run a command, see what changed, accept it, or start something new. Your computer serves the page itself and seals what's sent, so there's no account, no app to install and no server in between. It works on your home network, and from anywhere if you use Tailscale.

## Fits the way you already work

- **Commands and skills.** Reads the same files Claude Code does: your commands, your skills, `AGENTS.md` and `CLAUDE.md`.
- **MCP servers.** Paste a server's JSON. Tools that could change something wait for you, like commands.
- **Pages it can see.** Build opens your page in a headless browser at 360, 768 or 1280 px and checks what it shows.
- **A review that tries it.** Review uses the running app the way you would, and judges by what happens. For a Tauri app on Windows, it uses the app's own window.
- **Check the plan first.** Pause after the plan, then build it or ask for another.
- **Draft, Standard, Max.** Set what a task is worth. Draft moves steps down a model; Max puts Build on the plan model.
- **Attach anything.** Point at a file with @, or attach screenshots, PDFs and text.
- **Scheduled tasks.** Run a task every day, on weekdays or weekly, inside your daily limit.
- **Push and open PR.** Pushes the thread's branch with your own git sign-in, then opens the pull request page.

The [guide](docs/guide.md) covers each of these in detail.

## Dark, or light like paper

The light theme takes after the paper screens the app is named for. Look, in Settings, has 14 theme colours, each for dark and for light, an accent of your own, your own fonts, and a choice of width, corners and contrast. Every effect, motion and accent can be turned off there.

<table>
  <tr>
    <td width="50%"><img src="site/src/img/ready.webp" alt="Shoji in the dark theme."></td>
    <td width="50%"><img src="site/src/img/ready-paper.webp" alt="Shoji in the light theme."></td>
  </tr>
</table>

## Your data

Your code goes to the model, and nowhere else.

- **Your keys stay in the keychain.** Shoji sends each only to its own provider.
- **A model sees only what it needs.** Only the files a role reads or you attach go to the provider.
- **Private files are off limits.** No model Shoji calls can read `.env` files and keys, and Claude Code is told to keep out of them. Codex can't be told, so keep secrets out of a project you use it on. Add your own patterns in Settings.
- **No account, no server.** Receipts and run logs stay on your computer. Shoji sends no usage data.

Once a day Shoji downloads the list of models and their prices from this repository ([`catalog/v2/models.json`](catalog/v2/models.json)), and when it opens it asks this repository's releases whether a newer Shoji is out. Neither carries anything about you or your work, and you can turn each off in Settings. More in the [guide](docs/guide.md#your-data).

## Install

Pick the installer for your system. Each link downloads it straight away.

<!-- downloads: scripts/packages.mjs writes this table when a release is published -->
| System | Download |
| --- | --- |
| macOS 12 or later | [Apple silicon](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_aarch64.dmg) (M chips) · [Intel](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_x64.dmg) |
| Windows 10 or 11 | [Installer](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_x64-setup.exe) · [.msi](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_x64_en-US.msi) |
| Linux | [AppImage](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_amd64.AppImage) · [.deb](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji_1.0.1_amd64.deb) · [.rpm](https://github.com/FLX-2/shoji/releases/download/v1.0.1/Shoji-1.0.1-1.x86_64.rpm) |

This is Shoji 1.0.1. Every version is on the [releases page](https://github.com/FLX-2/shoji/releases).
<!-- /downloads -->

**The first time you open it:** the builds aren't signed yet, so your system asks once.

- **Mac:** open Shoji, and macOS says it can't check it. Open System Settings, then Privacy & Security, scroll down and choose Open Anyway. On macOS 14 or earlier, Control-clicking the app and choosing Open works too.
- **Windows:** if SmartScreen stops the installer, choose More info, then Run anyway.

Or install it with a package manager, from this repository:

```sh
# macOS, with Homebrew
brew tap flx-2/shoji https://github.com/FLX-2/shoji
brew install --cask flx-2/shoji/shoji

# Windows, with Scoop
scoop bucket add shoji https://github.com/FLX-2/shoji
scoop install shoji/shoji
```

The Homebrew cask clears the Mac's check for Shoji when it installs.

Shoji is free. You pay for the models your tasks use, with your own API key from Anthropic, OpenAI, Google or OpenRouter. You can also start without paying: if you have Claude Code on a Claude plan or Codex on a ChatGPT plan, Shoji runs them as seats in your stack, on that plan. Or sign in with ChatGPT Plus or Pro and run OpenAI's models on your plan, run models on your computer with [Ollama](https://ollama.com), LM Studio or llama.cpp, or use Gemini's free tier or OpenRouter's free models, which have daily limits. When one runs out partway, the thread offers to carry on with another provider you've connected. The first time Shoji opens, one Welcome page connects a provider, picks a starting stack and opens a project, or a practice project if you'd rather try it first. A project must be a git repo with at least one commit.

## Build from source

You need [Node 22](https://nodejs.org), [pnpm](https://pnpm.io), [Rust](https://rustup.rs) and [Bun](https://bun.sh), which compiles the agent runtime that the app bundles, plus the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system:

- **Mac:** the Xcode Command Line Tools (`xcode-select --install`).
- **Windows:** the Microsoft C++ Build Tools and WebView2, which Windows 10 and 11 already include.
- **Linux:** the Tauri system libraries, including `libwebkit2gtk-4.1-dev`, and `libdbus-1-dev` for the keychain.

```sh
git clone https://github.com/FLX-2/shoji.git
cd shoji
pnpm install
pnpm tauri dev
```

| Command | What it does |
| --- | --- |
| `pnpm tauri dev` | Runs the app with live reload |
| `pnpm test` | Runs the tests. They replay recorded model answers and never call a model |
| `pnpm typecheck` | Checks types |
| `pnpm tauri build` | Builds the installable app for this computer |

The agent runtime in `runtime/` also runs on its own, on any git project. See [the guide](docs/guide.md#the-agent-runtime-on-the-command-line).

## Status

Shoji 1.0 follows you to your phone: turn it on in Settings, point the camera at the code, and read, answer and accept from there. It shows two threads side by side, gives a large plan to several builders at once, and lets you pick its theme colour, accent, type and corners. 0.7 brought a new look: one sidebar, threads as tabs, and each step's model a press away on Home. It also runs Claude Code and Codex as steps in your stack, on the plan you already pay for, and adds Edit from here, Pick, Race, Ask on the side, permission modes, a price before you send, and pull requests followed after the push. 0.6 made the first run work: Test the stack has each model answer once, and Report a problem opens a bug report with the details filled in. 0.5 gave every thread one open box: write while a run works, let Shoji pick each message's route, call a seat by name, note the lines of a plan, or let a lead decide which steps a task needs. 0.4 runs on what you have: when a free tier or your ChatGPT plan runs out partway, a thread carries on with another provider you've connected; Ollama models get room for a coding step; LM Studio and llama.cpp join Ollama; Intel Macs get their own build; and Homebrew and Scoop can install it. 0.3 started at $0: Gemini's free tier, OpenRouter's free models and a Claude checks stack that builds on your computer and pays only for the review. Receipts says what free work would have cost on Claude, copies a receipt as an image, and puts it in the pull request. 0.2 added OpenAI, ChatGPT plans, OpenRouter and Ollama. Mac comes first, and Windows and Linux build from the same code on every change.

Found a bug or want something? Report a problem, in Settings under Data, opens a bug report with Shoji's version and the last error filled in, or [open an issue](https://github.com/FLX-2/shoji/issues/new/choose) yourself. To work on Shoji itself, read [CONTRIBUTING](CONTRIBUTING.md).

## License

[MIT](LICENSE). The screens in this README are the real app working on a sample project, so their numbers are sample data.
