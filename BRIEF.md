# Brief: Shoji

One page. If it grows past one page, something belongs in DECISIONS.md or in the code.
Last changed: 2026-12-25

## The problem

People who build software with AI agents run every step of a change on one model: reading the code, planning, editing, checking and reviewing. A strong model plans well, but it charges the same rate for the easy steps, and most harnesses don't show where the money went. How we know: the owner builds tools this way and made Shoji for that work, and in the routing spike (2026-10-29) the easy steps cost under a cent a task on Haiku while the planner on Opus was 55 to 85% of a routed task's cost.

## Who it is for

- Builders and design engineers who use AI as a harness for real projects, pay for the models themselves, and want to keep control of the result and the spend. They are in the middle of a change to a project they care about.
- People who want to start at $0: a free Gemini key, free models on OpenRouter, or local models through Ollama or LM Studio.
- People who already pay for ChatGPT Plus or Pro, and can run OpenAI models on that plan.

## The bet

If Shoji does everything the leading AI coding harnesses do and gives each step of a change the model that suits it, then builders will choose it over those harnesses, because they get the same accepted work in one place for less money. (Restated by the owner on 2026-12-15. The first bet, that routing keeps quality at a lower cost, is the assumption below.)

## The riskiest assumption

That routing each step to a cheaper model where it fits does not cost quality. If it meant more rejected changes, Shoji would be one more harness with a worse default.

Cheapest test: the routing spike. Six real commits replayed three ways (Opus 5.5 for every step, Opus 5.5 at low effort, routed), $3.54 in all, reviewed blind by the owner.
Result: passed on 2026-10-29. Routed was accepted on 6 of 6 tasks, the same as Opus alone, at $0.119 per accepted task against $0.266 (55% less). Six tasks on one repo, one run each, fix minutes not recorded. See `evidence/measurements/2026-10-29-routing-spike.md`.

Open: with routing tested, the restated bet now also rests on builders switching to Shoji at all. The owner has not named this as the riskiest assumption, and no test for it has been chosen.

## How we will know

| Measure | Now | Target | Read on |
| --- | --- | --- | --- |
| Cost per accepted change, routed, against the same tasks on one strong model | 55% lower (spike, six tasks) | at least 30% lower | 2026-10-29 |
| Changes accepted, routed against one strong model | 6 of 6 against 6 of 6 (spike) | no fewer | 2026-10-29 |
| The same two numbers from real use, read from Receipts | | | |
| Installer downloads of the latest release (v0.6.0) | 31 (may include in-app updates on Windows) | | 2026-12-15 |
| GitHub stars | 0 | | 2026-12-15 |

Leave a cell empty until it is measured. Never fill one with an estimate.

## In (the thinnest first version)

The first version was the MVP spec's v1 (accepted 2026-10-28): setup, Home, a thread that plans, builds, checks and reviews a change for the person to accept, Receipts, Stack with manual trials, and Settings. It shipped as v0.1.0 on 2026-11-03, after the release bar asked for parity with the bigger harnesses. Since then:

- 0.2 More models (2026-11-10): OpenAI, Sign in with ChatGPT, OpenRouter, Ollama.
- 0.3 Start at $0 (2026-11-12): free and local presets, Gemini key, a practice project, receipts in pull requests.
- 0.4 Runs on what you have (2026-11-24): carry on when a free limit runs out, LM Studio, Intel Macs, Homebrew and Scoop.
- 0.5 Say anything (2026-11-25): a message box open in every state, routed messages, seats by name, Lead decides.
- 0.6 Works the first time (2026-12-02): test the stack before the first task, report a problem.
- 0.7 (2026-12-25): the first wave of what rivals have, eleven items led by Claude Code and Codex as steps on the person's own plan, and the new look.
- 0.8 (merged, not released yet): Shoji on the person's phone, two threads side by side, several builders on one plan, and a fuller Look page.

## Out

- Automatic trials, adoption or model research in the background: every spend starts with the person (2026-10-31).
- Signing in with a Claude or Gemini subscription: their terms forbid it in third-party apps (checked 2026-11-10). Those two take API keys.
- Code signing, for now (2026-10-30).
- Charging for Shoji. It is free, with room for paid features later (2026-11-01).
- Sending anything anywhere except to the model provider, apart from downloading the model list (2026-10-30).
- Out of the first release: cloud and SSH sessions, phone, computer use and design mode (plan of 2026-10-30). Open again since the 2026-12-15 restatement, until the competitor analysis says which return.

## What this product owns

- The route: each step of a change (scout, plan, build, check, review) and the model that ran it, in view while it runs.
- The receipt: every call's cost, set against what one strong model would have cost for the same work.
- The stack: the person's own choice of model per step, kept in versions and tried on their own accepted tasks before they adopt it.
- The material: a shoji screen in a darkroom. Frosted panels with the work glowing through, and one red light that means running or spending.
- The person paying their own way: their own keys, free tiers, local models and a daily limit.
