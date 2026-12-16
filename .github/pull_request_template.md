<!-- Written for a slice. For a pull request that changes no screen (a brief, a decision, a copy of files), keep the first section, "Decisions" and "Checks", and delete the rest. -->

## What a person can do now

<One sentence, as something a user does. This is the slice's check.>

## How it was proved

<How the check was done in the running product, and where: local build or the live URL.>

| Screen | Phone | Desktop |
| --- | --- | --- |
| <name> | <screenshot> | <screenshot> |

<For more than a handful of pictures, link the folder under `evidence/proof/` and show only the two or three that matter.>

## The eight conditions

| Condition | Result | Note |
| --- | --- | --- |
| No data | | |
| Too much data | | |
| Slow connection | | |
| Failed request | | |
| Keyboard only | | |
| Larger text | | |
| Reduced motion | | |
| Narrowest phone | | |

Result is one of: pass, fixed, not applicable (say why), not covered (say why).

## Try by hand

<What only a person can judge here: motion, timing, how an interaction feels. Say where to click.>

## Not covered

<What this pull request does not prove. Leave nothing out to look finished.>

## In plain words

<For ground that is new to the product or the owner: what was built, why this way, and what to watch. Ten lines at most. Omit for routine changes.>

## Decisions

<Entries added to DECISIONS.md in this pull request, or "none".>

## Checks

- [ ] `pnpm test`, `pnpm typecheck` and `pnpm build` pass
- [ ] Tests replay recorded answers and never call a model
- [ ] A UI change uses the Zone tokens, works in both themes, and starts on the board or updates it
- [ ] An entry in `NOTES.md`
