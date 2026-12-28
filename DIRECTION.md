# Direction: Shoji

One page. What this product looks, sounds and feels like, and why. Written when a direction is locked. Every thread that touches a screen reads it first.
Locked: 2026-12-16, over four revamp rounds (it replaces the 2026-10-28 darkroom direction). Rounds: [revamp canvas](https://claude.ai/artifact/CdFr3HRPaMXwdgZGuAR8pv). Design system page: [Zone](https://claude.ai/artifact/SLqCMkNxsJ3gPiBLvZ2rSx). Screens: [Shoji board](https://claude.ai/artifact/QmS9N3LtJjXorvwgz7LE6D). Tokens: `src/styles/tokens.css`.

## The idea

A quiet control room for agents: one sidebar of what needs you, open threads as tabs, the route drawn as stations while it runs and folded into a receipt when it's done. The shoji stays in the mark, and in the paper panes that slide out from under Home's box to show each step's model.

## What it is built from

- T3 Code, the owner's favourite harness UI. Taken: one sidebar, no rail, a roomy composer, quiet type and the diff in a side pane.
- The route and receipt study (revamp round 1, C). Taken: the steps as stations with their models while a thread runs, and a three-figure receipt when it's done (Spent, Limit, Opus for every step).
- The workbench study (round 1, D). Taken: open threads as tabs in the title bar, beside the branch and the pane switch.
- The shoji screen, which divides a room with panes that touch. Taken: Home's five steps as touching paper panes, each with an icon at its top left, in a drawer joined to the box's lower edge.
- Claude's own desktop app, measured on a 2560×1440 screen at 100%. Taken: text sizes that match it, and a column that grows with the window.
- Kept from the darkroom direction: the two-panel mark and its lockup, red meaning only running or spending, outcome colours only on small marks, Dark and Light, and every effect being able to be turned off.

## What it refuses

- The rail of section icons. Home, Receipts, Stack and Agents sit at the top of the sidebar.
- Separate tabs for Conversation, Code, Preview and Terminal. Tabs are for open threads only.
- Threads as sliding screens: "not intuitive".
- Home's steps spread across the page in a row, and lattice lines inside the panes: "hard to get behind", "confusing grid lines".
- Warm blacks and a moving field behind glass. The ground is flat and neutral.
- Hanken Grotesk anywhere but the lockup. The app is set in Geist and Geist Mono.
- Glows, gradients, hand-drawn marks, tracked monospace capitals, heavy rounding and pills.
- Stray numbers, placeholders and filler. A number shows where a decision is made, and money is always shown against something.

## Look

- Surfaces, darkest to lightest: ground, chrome (sidebar and title bar), raised (box, cards, your messages) and lifted (the pick in a tray). Panes meet on hairlines with square joins.
- Type: Geist. Display 30 / 500 for Home's one line, reading 15, body 14, interface 13.5, labels 12.5, meta 12, keys 11.5. Geist Mono only for code, paths, branches and commands. The text matches Claude desktop's size at 100%.
- Width: at 1280 the sidebar is 252, the column 640, the side pane 452 and Home's box 680. In bigger windows each grows to a cap (296, 860, 640 and 800). When the window is narrow or the text is enlarged, the side pane opens over the conversation.
- Two threads stand side by side from 1200 up, each half of the page, on one shared hairline, each with a head of its own.
- Corners: 0 on panes, 3 on the lifted tile, 5 on controls, 8 on the box, cards and menus. The scroll bar is the one pill: 4px, faint, with no track and no arrows.
- Colour: one ink in each theme. Red (`--safe`) only means running or spending, and is darker on paper so it reads. Green and the softer red only mark how something came out. The accent fill is only for the button that moves the work on; it is ink (white in the dark, black on paper) until the person picks another in Look. Providers' marks are drawn in ink, never in their brands' colours.

## Voice

Says what happened, then stops. No hype, no emoji, no apologies. Wording names the decision that's left.

- Headline: "The right model for every step."
- Home's stack bar: "Opus plans, Sonnet builds, Haiku reads and reviews." "Show steps."
- Status: "Ready to accept." "Worked for 2m 14s." Buttons: "Keep going", "Accept and commit".
- Errors: "Stopped at $0.45: the next call could pass the $0.50 limit."

## Motion

- Quick 140 ms for feedback and menus, base 220 ms for arrivals, a 40 ms stagger between parts, and the 2.4 s breathe for the one running light. Menus grow from the control that opened them.
- Home's drawer opens by sliding its panes down from under the box, the way a shoji panel slides along its track. The steps of a running thread arrive one station at a time, then fold into one line when it's done.
- The side panel slides its whole width from the window's edge and back, and the conversation glides beside it. A thread's row glides to its new group in the sidebar.
- Only a change of state moves, numbers move once, and warnings never animate. Full, Reduced and Off are in Settings.
- A second thread slides in from its own edge, and back out over it, on the side panel's clock.

## Extending it

- Start on the board, or update it in the same pull request. A new token or shared component updates Zone too.
- Ask where it belongs: the sidebar (what needs you), a tab (an open thread), the column (what happened), the side pane (what changed), or a drawer (detail one press away). Don't make a new kind of place. A new way to send a message goes in the box's one menu, or under Home's +, never beside them as a chip. There is one sidebar at a time: Settings' list stands in for the app's, with Back at its top.
- One reading column and one focal point per screen. Detail moves one step away, into a fold or a drawer, instead of being cut.
- Colours only from tokens, with faint lines and fills in `rgba(var(--ink-rgb), a)`, so Dark and Light both turn over. Check new pairs reach 4.5:1 (marks 3:1) in both themes.

## How it was found

The full record is in DECISIONS.md under 2026-12-16. Pictures of every round, losers included, are in `evidence/options/revamp-2026-12/`.

- Round 1: four directions, A Quiet control, B Sliding screens, C Route and receipt, D Workbench. Kept A's base, C's route and D's tabs. B was thrown out.
- Round 2: 2.1 (tabs over the main area, the route after the answer) and 2.2 (tabs in the title bar, stations while running, folded with a receipt when done). Kept 2.2. Its Home row of steps was thrown out.
- Round 3: five Home takes. Kept 3.1's sentence, and 3.2's touching panes without the lattice, with icons. The stack choice had to be on Home: a bar that opens, and the drawer joined to the box won ("C all the way").
- Round 4: the lock, with tokens, components, the mark, contrast, larger text and a 320 px phone. Text size was confirmed at real size beside Claude desktop, and widened for big windows.

The darkroom direction it replaces (2026-10-28 to 2026-12-15) is recorded in DECISIONS.md and in git history.
