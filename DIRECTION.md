# Direction: Shoji

One page. What this product looks, sounds and feels like, and why. Written when a direction is locked. Every thread that touches a screen reads it first.
Locked: 2026-10-28, with rules added from the shipped app through 2026-12-10. Design system page: [Zone](https://claude.ai/artifact/SLqCMkNxsJ3gPiBLvZ2rSx). Screens: [Shoji board](https://claude.ai/artifact/QmS9N3LtJjXorvwgz7LE6D). Tokens: `src/styles/tokens.css`.

This direction was found before the kit's finding-a-direction method existed: from references and over rounds the owner reacted to in their own words, but on pages and a clickable prototype rather than a design canvas. The pages for rounds 1 to 5 were deleted on 2026-10-31, so `evidence/options/` holds no pictures of them.

Open (2026-12-15): the owner said a redesign is possible if it makes Shoji the best harness. Nothing is reopened until the owner picks that, and then it goes through finding-a-direction.

## The idea

A shoji screen in a darkroom: frosted paper panels with the work glowing through, and one red safelight that only ever means running or spending.

## What it is built from

- The shoji, the translucent paper screen that divides a room and softens the light behind it. Taken: frosted surfaces where you read, and clear glass over the main stage.
- The photographer's Zone System, a tonal scale from zone 0 (black) to zone X (paper white). Taken: every surface and word is a step on one grey scale, `--z0` to `--z10`.
- The darkroom safelight. Taken: one red, `--safe`, for work running and money being spent.
- Terax (terax.app), the owner's reference in round 3. Taken: near-black with a quiet field moving behind the glass. Its flowing lines were softened because they were "too defined".
- The harnesses people already use, such as Claude Code and Cursor. Taken: the familiar layout of rail, sidebar, thread, composer and side pane, because the early structure studies were unfamiliar.
- Antigravity. Taken: calmer, larger reading text and simple labels (its philosophy, not a copy), and Code, Preview and Terminal in one pane beside the conversation.
- Shibui's logos, from an earlier naming round. Taken: the mark's construction, two panels and a seal.

## What it refuses

- Glows, rainbow or blue radial gradients, glass everywhere and hand-drawn marks. They read as "very AI", without visual intention.
- Tiny tracked monospace capitals for labels, which the owner found "flashy" and "AI". Mono is only for code, paths and commands.
- Red for anything but running or spending, and outcome colours on surfaces. Green and the softer red mark how something came out, on small marks and short words only.
- Heavy rounding and pills. Corners stay small: 3 to 5 px on controls, 6 px on small cards, 8 px on panels, circles only for status dots and avatars.
- Stray numbers, placeholders, filler copy and decorative data. Every element earns its place, and detail moves one step away instead of being cut ("simplify" is the wrong word).
- A background that distracts, and any effect that can't be turned off in Settings.
- Numbered step marks.

## Voice

Says what happened, then stops. No hype, no emoji, no apologies. Wording names the decision that's left.

- Headline: "The right model for every step."
- Status: "Ready to accept. The checks pass and the review approved the change."
- Buttons: Accept, Build it, Keep going, Fix it.
- Errors: "Stopped at $0.45: the next call could pass the $0.50 limit." "Shoji couldn't run npm run lint: its program isn't on this computer."

## Extending it

- Start on the board, or update it in the same pull request. A new token or shared component updates Zone too.
- Structure is bento: panes, groups and figures meet on hairlines with square joins. What you touch is lifted: a choice sits in a 5 px tray (`.seg`) and the pick rises as a 3 px `--z3` tile. White fill is only for the one button that moves the work on.
- One reading column. One focal point per screen. Numbers only where a decision is made, and money always shown against something.
- Colours only from tokens, with faint lines and fills in `rgba(var(--ink-rgb), a)`, so Dark (the darkroom) and Light (paper) both turn over.
- Motion uses the duration and easing tokens and follows four rules: it follows reading order, only a change of state moves (the running light is the one loop), numbers move once, and warnings never animate. Full, Reduced and Off are in Settings.

## How it was found

The full record is in DECISIONS.md under 2026-10-28 and the entries after it.

- Round 1 (2026-10-28): four directions, Umbra, Aperture, Yield and Kiln. Kept Umbra's premium monochrome. Umbra's flat hierarchy ("everything gets lost"), Aperture ("very AI") and Yield ("muddy") were thrown out.
- Round 2: three monochrome variations, Zone, Calibre and Folio. Zone kept.
- Round 3: a material lab after Terax. Kept frosted glass, matte, a white field and a safelight splash. Brushed, carbon, heavy glass and the ion splash thrown out.
- Round 4: moving field studies. Code current, then Dot tide, then Flux. The frosted panels were too opaque to see the field.
- Round 5: structure studies. Kept the hairline grid frame, bento overview and viewfinder focus. Unfamiliar layouts thrown out.
- Rounds 6 to 15: a clickable [prototype](https://claude.ai/artifact/4xpofkiwcNHjjhAjh6qfF9), now retired. Solid chrome around a glass main area, no hand-drawn marks, the Intent pass with Code current at frost 23 as the default, a roomier thread, three kinds of place, signals and motion, setup and the title bar.
- In the shipped app (2026-10-29 to 10-31): calmer and larger text with plain labels, bento with lifted controls, outcome colours, the side pane, the Light theme, and Zone and the board replacing the prototype.
- 2026-12-10: a motion and polish council over six rounds (5.1 to 7.57 of 10) and an overseer (7.61).
