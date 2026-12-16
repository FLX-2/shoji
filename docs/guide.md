# Shoji guide

Everything Shoji does, in detail. For a quick look, start with the [README](../README.md). The [website](https://shoji-app.vercel.app/) answers common questions.

- [First run](#first-run)
- [What each part does](#what-each-part-does)
- [Threads and git](#threads-and-git)
- [Your data](#your-data)
- [The agent runtime on the command line](#the-agent-runtime-on-the-command-line)

## First run

The first time Shoji opens, one Welcome page connects a provider, picks a starting stack and opens a project. You can start without paying: Claude Code or Codex on the plan you already have, your ChatGPT plan, Ollama, OpenRouter's free models and Gemini's free tier each carry setup through by themselves. Use a practice project opens a small sample project with three failing tests and offers fixing them as your first task, so you can see a whole thread before you point Shoji at your own code. Once a provider is connected, Test the stack has each model answer one short message, so a model your key can't run, or a free allowance that's already used up, says so before your first task and not partway through it. Besides the projects Shoji already knows, it offers git projects you worked on in Claude Code or Codex, found from the folder each of their sessions ran in. Nothing else is read from them. The look is in Settings. The project must be a git repo with at least one commit, and git needs your `user.name` and `user.email` set so Shoji can commit under your name.

Connect any of these in Settings, under Models and keys:

- **Claude Code and Codex.** If you already use Claude Code on a Claude plan, or Codex on a ChatGPT plan, Shoji finds them on this computer and lists their models in Stack, in families of their own. A seat on one runs that agent's own program, unmodified, in the thread's copy of the project: Shoji hands it the step and shows each file it reads or edits and each command it runs. It signs in on its own, so Shoji never sees how, and the work counts against your plan's usage, not a key. Scout, Plan and Review run read-only (Claude Code's plan mode, Codex's read-only sandbox). Build edits without asking; in Claude Code it may run only the project's checks and the commands you allowed, and in Codex it runs commands inside Codex's own sandbox. Claude Code is told to keep out of your private files; Codex has no such setting, so keep secrets out of a project you seat Codex on. Lead decides needs a model Shoji calls itself, so with Scout on an agent a task takes every step instead. Google doesn't allow Gemini CLI's sign-in to be used from other apps, so Gemini runs on a key. Settings, under Models and keys, says which agents Shoji found, with Look again for after you install one.
- **Anthropic.** Paste an API key. Shoji's default stack runs on Anthropic's models. A Max or Ultra plan comes with monthly API credit for a Console organization you link to it, which pays for a key there.
- **ChatGPT.** With ChatGPT Plus or Pro, Continue with ChatGPT signs you in in the browser, and OpenAI's models run on your plan with no API key and no API bill. If the plan's limit is reached, the thread stops and says so; Shoji never switches to paid use by itself. Manage usage opens your ChatGPT settings.
- **OpenAI.** Paste an API key to run OpenAI's models at API prices.
- **OpenRouter.** Connect OpenRouter signs you in on OpenRouter's site and hands Shoji a key, billed to your OpenRouter credit. Stack then lists its models that can use tools, at OpenRouter's prices. Some are free, and OpenRouter limits how many requests they take a day, fewer until you've bought some credit.
- **Gemini.** Paste a key from [Google AI Studio](https://aistudio.google.com/apikey) and say whether it's on the free tier or paid. On the free tier, steps cost nothing, Google allows each model 20 requests a day, which is about two small tasks, and Google may use what Shoji sends to improve its models, so keep it to code you're happy to share. On a paid key Shoji lists the models it can price, at Google's API prices. A per-minute limit is waited out once. When the day's limit is reached, the thread stops and says when it opens again, at midnight in California.
- **Ollama.** Install [Ollama](https://ollama.com) and pull a model that can use tools. Shoji finds it on this computer, at `OLLAMA_HOST` if you set it. It's free, and your code stays on this computer. Shoji gives each step 64K tokens of context, or what the model was made for if that's less, since Ollama's own default can be 4K, and lists only models made for at least 16K. A step that still doesn't fit stops and says so.
- **LM Studio and llama.cpp.** Start LM Studio's server, or llama.cpp's `llama-server`, with a model loaded. Shoji looks for LM Studio on port 1234 and llama-server on 8080, or at the address in `SHOJI_LOCAL_URL`, and lists the models loaded there. These servers set a model's context when they load it, so load it with 32K or more.

Stack lists a provider's models only once it's connected, and its presets include a ready stack for each: On my Claude plan (every step in Claude Code), On my ChatGPT plan with Codex, On my ChatGPT plan, OpenAI, On this computer, On my local server, Free on OpenRouter and Gemini. With Ollama and an Anthropic key, Claude checks plans, builds and scouts on your computer and has Haiku review the work, so the only step you pay for is the check. When you start Shoji from a shell, it also uses `SHOJI_API_KEY` or `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` and `GEMINI_API_KEY`.

A new install starts with a daily limit of $1. Change it in Settings, under Spending.

## What each part does

**Home.** Describe a task. Type @ to point at one of the project's files, and Plan reads it in full. Attach screenshots, PDFs or text files with the clip, or paste an image. Pick how much the task is worth: Draft moves Build and Review down one model, Max puts Build on the Plan model, and Balanced follows your stack. Once you've finished a few tasks, Home shows what a task usually costs at that setting.

Shoji reads what you write and picks its route, shown on a chip in the box before you send. A task takes the Full task: Scout, Plan, Build, the checks and Review. A small edit said plainly, such as a rename or a typo, takes a Quick change, which skips Scout and Plan. A question takes an Answer: Scout reads the code and replies, and nothing changes. Click the chip to pick another route. Reading a message calls no model, so it costs nothing.

Lead decides is a fourth route, which Shoji never picks for you. A lead on your Scout model runs the task and calls only the seats it needs, so a small change can skip Scout and Plan. Whatever it builds is still checked and reviewed before the thread ends, and the receipt shows the lead on a line of its own.

**Threads.** Scout reads the code, Plan writes the steps, Build makes the change and Review judges it. Plan, Build and Review follow the project's own `AGENTS.md` and `CLAUDE.md` when it has them, and Plan also reads the `SHOJI.md` notes that setup can write. With Check the plan first on, the thread pauses after the plan so you can build it or ask for another. While the plan waits, the mark beside any of its lines takes a note. With notes, the next steps become Plan again with your notes and Build it as it is, and the notes go to Plan with whatever you write in the box. Every thread you start is listed beside the one on show, with where it got to and what it cost. Open any of them to read it again, or carry it on. Each thread has three views:

- **Conversation:** each step with its model, its work and what it cost.
- **Code:** every file the thread changed, with its diff. Click a line's number to comment on it, then send your comments to Build as one request for changes. Edit opens a changed file to fix something small by hand; Ctrl+S (Cmd+S) saves and Escape cancels.
- **Preview:** your project's dev server at 360, 768 or 1280 px. Start dev server runs the project's dev command (guessed from its package manager, such as `pnpm dev`, and remembered per project) in the thread's own copy, so the preview shows that thread's work, and Preview uses the address the server prints. Each server gets a free `PORT`, so several threads can preview at once. Stop server, or quitting Shoji, stops it and everything it started. You can also point Preview at a server you run yourself; that address is remembered per project and starts at `http://localhost:5173`. Once a thread's work can take changes, **Pick** lets you click any part of the page, write what should change, and Send to Build: Build gets the page, the element's selector, its text, size, main styles and markup, and the React component that drew it when the page says. While picking, the page loads through a small proxy on this computer that adds the picker; nothing leaves your computer. Esc stops picking.
- **Terminal:** your own shell (your login shell on macOS and Linux, PowerShell on Windows) in the thread's copy of the project. It keeps running while you look at the other views, and ends when the thread is committed or Shoji quits.

**The message box.** A thread's box is open at every stage, and each message takes the route its words suggest, shown on the chip before you send:

- **Change:** Build, the checks and Review, on top of the thread's work.
- **Answer:** the Scout model reads the code and answers in the conversation, and nothing in the project changes.
- **Rethink the plan:** Plan writes the plan again from what you write, and waits for you.
- **Review again:** the checks and Review look at the work again.

While a run works, Enter hands what you write to the step that's working, which reads it at its next turn without stopping. Alt+Enter keeps the message until the run ends, then sends it. A tray over the box shows what is waiting, with × to take a message back.

Start a message with `@scout`, `@plan`, `@build` or `@review` to hand it to that seat, whatever its words suggest. Add `on opus`, or the name of any model you've connected, to run the seat on that model for that one message, as in `@review on opus: is the migration safe?`. Typing @ lists the seats with their models, after the project's files.

The next steps, such as Build it, Fix it, Accept and commit, and Push and open PR, sit in the box as chips. A short message such as "build it", "keep going", "fix it", "looks good, commit it" or "push it" does what its chip does.

Three switches in Settings, under How threads run, change this. Pick the route for me, turned off, leaves the route to you. Enter steers a running step, turned off, swaps the two keys, so Enter keeps a message for after the run. Next steps in the box, turned off, puts the next steps back as buttons under the conversation.

A role can run the project's checks at any time. Any other command, such as installing a package, waits for you to allow it once, always for that project, or not at all.

**MCP servers.** Add servers in Settings, under Tools, by pasting the JSON from a server's README (`{"mcpServers": {…}}`, with a `command` or a `url`). Each run starts them in the thread's copy of the project. Scout gets the tools that only look; Build gets them all. A tool that could change something waits for you, like a command. A server that can't be reached is named in the conversation, and the run goes on without it.

**Looking at pages.** Build can start the project's dev server in its copy and open a page in a headless browser at 360, 768 or 1280 px. It sees a screenshot, the page's title and any errors in its console, so it can check a change to what a page shows. It uses the dev command Preview uses, and Chrome, Edge, Chromium or Brave from this computer (or the browser `SHOJI_BROWSER` names), with a profile of its own that's deleted after. The server and the browser stop when the run ends. Turn it off in Settings, under Tools.

**Look review.** When Build looked at pages, Review sees each page before the change and after it, at 360 and 1280 px, and scores the look out of 10. A look under 8 goes back to Build within the usual fix rounds, and the review's line in the thread gives the score. Each page adds four small screenshots to the review. Turn it off in Settings, under Tools, with Let Review judge the look.

**Commands and skills.** Shoji reads the same files Claude Code does. Type / at the start of a task or a request to pick one of the project's commands (`.claude/commands/*.md`) or your own (`~/.claude/commands`). The command's text becomes the task, with what you type after it in place of `$ARGUMENTS`, or `$1`, `$2` and on. Skills (`.claude/skills/<name>/SKILL.md`, and your own in `~/.claude/skills`) are listed for Scout and Build by name and description, and a role reads one in full when the task calls for it. Commands and skills you keep out of git still reach a thread's copy of the project. Shoji doesn't run the `!` shell lines some commands hold.

**Scheduled tasks.** Turn on Repeat under the task box to run a task by itself every day, on weekdays or once a week at a set time, in the open project. Threads lists your scheduled tasks above your threads, where you can pause or remove one. A scheduled task runs while Shoji is open; a time missed while it was closed runs once when it next opens. It never pauses after the plan, and it's skipped, and says why, when it could take the day past your daily limit, since nobody may be there to say yes.

**Receipts.** What each thread cost, step by step, against running everything on one strong model. Work that charged nothing, on your computer, a plan or a free tier, is compared with what Claude's Balanced stack would have charged for the same tokens. Copy as image puts a receipt on the clipboard as a picture, drawn on your computer, with the task's title, the project's folder name, each step's model and cost, the total and the estimate. It holds no code and no account. You can export a month as CSV.

**Stack.** Which model and effort takes each role, saved to `stack.lock` with its history. Test the stack asks each role's model for one short answer and marks the role answered, with how long it took, or can't run, with why. Roles that share a model and effort share one call, it costs under a cent on paid models, and it shows in Receipts as a Stack test. A trial replays your latest accepted tasks on another stack, in scratch copies of your project, and reports what changed. Watching compares this week with the four weeks before, and names a model that got slower, more expensive or worse at its role.

**Limits.** Each thread has a spending limit, and the runtime stops before any call that could take it past. A daily limit asks before a thread or trial could take the day past it.

**When a free limit runs out.** If your ChatGPT plan, the plan behind Claude Code or Codex, Gemini's free tier or OpenRouter's free models run out partway through a thread, it stops, keeps its work, and says when the limit lifts if the provider says. Carry on with offers up to two other providers you've connected, ones that cost nothing first, and moves only the steps that were on the one that ran out. Pick up where it stopped tries the same provider again later. Shoji never moves work to another provider by itself.

## Threads and git

Each thread gets its own branch and its own copy of the project, so several threads can run at once while your own checkout stays as it is. When you start a task, Shoji makes a git worktree on a new branch named after it, such as `shoji/add-a-faq`, in Shoji's data folder. If that name is taken, it adds `-2`, `-3` and so on. The copy starts from your project's last commit, so changes you haven't committed stay out of it. It links to your installed packages (`node_modules`, `.venv`, `venv`, `vendor`) rather than installing them again, and gets a copy of your `.env` files. The project must be a git repo with at least one commit. When you request changes, the thread carries on in the same copy.

Code lists every file the thread changed, with its diff. Keep keeps a file's changes and stages it in git. Revert puts the file back as it was at the last commit, or deletes it if the thread created it. Shoji asks before it reverts. Both buttons are unavailable while a run is going.

Revert anything you don't want. Accept and commit then commits the rest as one commit on the thread's branch, using your own git name and email, so `user.name` and `user.email` must be set. The message is the task, followed by a `Shoji-Models:` line, and a `Shoji-Cost:` line when Settings › Data › Cost in commits and pull requests is on. The thread's copy is then put away, so you can check the branch out in your project. The thread stays open: ask for another change and it carries on on the same branch, and that work waits to be committed again.

Before each turn starts, Shoji keeps a checkpoint of the thread's copy: a git commit that no branch points at, under `refs/shoji/checkpoints/`. Hover over one of your messages after the first and choose Edit from here: its words come back into the box, and sending them puts the copy's files back as they were before that turn, takes that turn and the later ones out of the conversation, and sends what you wrote instead. Files git ignores, such as packages, are left alone. What the rewound turns spent stays in Receipts and still counts against the thread's limit. A thread can't be rewound past a commit, and turns from before this version have no checkpoint.

Shoji never pushes on its own. Once a thread is committed, Push and open PR pushes its branch to the project's `origin` (or its only remote) with your own git sign-in, then opens the page for a pull request on GitHub, GitLab or Bitbucket. On GitHub and GitLab the description starts with what changed, in the builder's words, and the files it changed, then one short line: Made with Shoji. Change it before you open the pull request. The cost stays in the app: to add what the thread cost, on which models, and Review's verdict to that line, and a `Shoji-Cost:` line to each commit, turn on Cost in commits and pull requests in Settings, under Data. If git would need to ask for a password, the push stops and says so; sign in to your git host in a terminal once, then press it again. Merging is up to you.
Shoji never pushes on its own. Once a thread is committed, Push and open PR pushes its branch to the project's `origin` (or its only remote) with your own git sign-in, then opens the page for a pull request on GitHub, GitLab or Bitbucket. On GitHub and GitLab the description starts with what changed, in the builder's words, and the files it changed, then one short line: Made with Shoji. Change it before you open the pull request. The cost stays in the app: to add what the thread cost, on which models, and Review's verdict to that line, and a `Shoji-Cost:` line to each commit, turn on Cost in commits and pull requests in Settings, under Data. If git would need to ask for a password, the push stops and says so; sign in to your git host in a terminal once, then press it again.

With GitHub's command line, `gh`, installed and signed in (`gh auth login`), Push and open PR opens the pull request itself, and the thread follows it: its checks, and what people write on it (bots' comments are left out). When a check fails or someone comments, the line under the work says so, a notification tells you if Shoji is in the background, and Fix it hands the failed check's log and the comments to Build in the same thread, inside its limit. Shoji never starts a fix on its own, since a fix spends. Commit and push sends the fix to the same pull request, and once its checks pass, Merge merges it (a squash where the project allows one). Without `gh`, Push works as before and merging is up to you.

## Your data

- Your API keys stay in the system keychain. Shoji sends each only to its own provider. A ChatGPT sign-in is kept in a file only your user can read, and signing out revokes it.
- Your code goes only to the model provider, and only what a role reads or you attach. Free tiers can come with other terms: Google may use what a free-tier Gemini key sends to improve its models, and a free model on OpenRouter follows its own provider's policy.
- **Private files** never go at all. By default those are env files and keys: `.env`, `.env.*` (but not `.env.example`), `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*` and `.npmrc`. No role can read, change, list or search them, and the reviewer's diff leaves them out. Edit the list in Settings, under Data, with patterns as in `.gitignore`.
- MCP servers get only what a role sends their tools. Shoji passes a server the environment a program needs plus what you set in its `env`, never your API key. The JSON you paste, tokens included, stays on this computer.
- Receipts and run logs stay on your computer. There is no Shoji server, and Shoji sends no usage data.
- Report a problem, in Settings under Data, in setup and under a run that failed, opens a bug report on GitHub in your browser with Shoji's version, your system, which providers are connected and the last error filled in. It holds no keys, code, tasks or account names, you can read and change it first, and nothing is sent until you submit it there.
- Once a day Shoji downloads the list of models and their prices from this repository, [`catalog/v2/models.json`](../catalog/v2/models.json), so a new model or price needs no new release. The download carries nothing about you or your work. Turn it off in Settings, under Data.
- When Shoji opens, it asks this repository's [releases](https://github.com/FLX-2/shoji/releases) whether a newer Shoji is out. If one is, a note at the foot of the window offers Restart to update, once nothing is running. The update is checked against Shoji's signing key before it installs. The check carries nothing about you or your work. Turn it off in Settings, under Data.

## The agent runtime on the command line

The loop that plans, builds and checks a change lives in `runtime/`. The app runs it as a separate program, so a crashed run never takes the window down. You can also run it on any git project from the command line, with an Anthropic API key in `SHOJI_API_KEY` or `ANTHROPIC_API_KEY`. For other providers, `--stack-json` names each role's model, as `openai/…` or `ollama/…`, with OpenAI's key in `OPENAI_API_KEY`; Ollama needs none.

```sh
pnpm runtime --repo ../my-project --task "Add a dark mode toggle" --cap 0.50
```

`--stack haiku` runs every step on Haiku 5.5, which costs a fraction of a cent per task. `--help` lists every option, including `--attach`, `--allow` and `--private`. The runtime stops before any call that could take the thread past its `--cap`.
