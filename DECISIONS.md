# Decisions

The ledger for this product. Newest first. Every thread reads it before working and adds to it through its pull request.

An entry is written when something was chosen over something else: a direction, a layout, a stack, a cut. It records what was looked at, not only what won, so nobody rebuilds a rejected option later.

Rules:

- Add entries. Do not rewrite old ones. To reverse a decision, write a new entry that names the one it replaces.
- "Rejected" keeps the user's own words where there are any.
- A number is measured or it is left out.
- Before proposing options for anything, search this file for the same question.

## Format

```

## YYYY-MM-DD: <the decision, as a sentence>

Area: <brand | layout | interaction | content | architecture | data | scope | release>
Compared: <what was built or laid out side by side, and where: canvas link, `?v=` switch, spike branch>
Chosen: <which, and the reason>
Rejected: <each other option, and why it lost>
Evidence: <screenshots, a measurement, a test result, with paths under evidence/>
Follow-up: <what this commits us to, or what to check later. Omit if none.>
```

## Taste notes

What the user likes and dislikes for this product, in their words. These belong to this product only. Add a line when a pick or a rejection says something general about how this product should look or feel.

Likes:

- A premium monochrome base with strong hierarchy, and distinction from deliberate, referenced choices: material, tone, type.
- Frosted glass that visibly shows the background, a matte base, a white field and one safelight splash.
- Solid chrome (title bar, rail, sidebars) around a clearer main area.
- The blend of bento square edges with softer rounded controls, like the thread's Conversation and Code switch.
- A layout that looks familiar for an AI harness: sidebar, thread, composer, preview and terminal.
- Clean, modern, premium. Calm, with room to read.
- Everything intentional and equally intuitive: feature-rich, but the user always knows where to look.
- Customization: every effect, motion and accent can be turned off.
- The workspace window on the identity page: solid title bar, small centred lockup, a running dot on the right.
- An action looks like one: "not noticeable" and "kind of tucked right under" was the owner's word on a small outlined Run trial (2026-12-28).
- Settings pages that keep pace with the app: Look "stayed the same" while everything around it grew, and wanted "some love" and "customizability" (2026-12-28).
- Nothing said twice: with the themes drawn as small pictures of the app, a sample above them was "a little extraneous" (2026-12-28).
- Motion that is slow and smooth. The owner liked the motion after the 2026-12-10 council on the Mac build.
- For the 2026-12 revamp, T3 Code's UI is the owner's favourite reference.
- Revamp round 1 (2026-12-16), direction A "Quiet control" (one sidebar grouped by what needs the person, no rail, roomy composer, diff in a side pane): "A's base is solid." The way forward is "A's base, some inspirations from C, and an integration of D's tab feature somehow. But everything should remain pretty close to A." C is "Route and receipt" (the route as a line of steps with their models, a receipt beside the work); D's tab feature is open threads as tabs.
- "Keep Shoji's logo the same": the two-panel mark does not change in the revamp.
- Revamp round 2 (2026-12-16): "Love 2.2" (tabs in the title bar; while a thread runs its steps stand down the page, folded to one line and a small receipt when done). On its Home, the five steps spread across under the box: "hard to get behind the horizontal step distribution look... I don't think we should completely scrap it though, maybe just try different iterations? Maybe try to incorporate the shoji concept into some."
- Revamp round 3 (2026-12-16), Home's steps: "keep 3.1" (the steps as one sentence, each model a pick). Also wants to keep working on 3.2 (a shoji screen of five panes): drop "the confusing grid lines within the boxes, but maintain the touching grid boxes themselves"; the spacing is fine; add an icon at the top left of each.
- Revamp, Home's stack picker (2026-12-16): Home must show the stack (preset) choice. Of three places for it with 3.2: "although I love how 3.2b looks" (the stack as a sixth pane), 3.2a (a header row over the panes) "gives room for it to be a bar by default with an expand option that drops down the stack details when clicked."
- Of three versions of that bar (one that says the route in words, one that shows the steps as small cells, one joined to the message box's lower edge that opens like a drawer): "C all the way", the drawer.
- Revamp lock, scale (2026-12-16): seen at real size on a 2560x1440 screen beside Claude's own app, the lock's text size is right ("Perfect"); the boards only looked large because they show a 1280x800 window. "If anything, Shoji looks a bit narrow": the column, the Home box, the sidebar and the side pane should grow in big windows.

Dislikes:

- Empty space left down one side of a list for something only one row has, and ticks at its far right: "What if it was just highlighted" (2026-12-29).
- A label that looks like a button: "The label shouldn't look just like the button" (2026-12-29).
- "Everything gets lost": flat hierarchy.
- Anything "very AI": glows, spectral gradients, glass everywhere, flashy text.
- A "muddy" middle between two directions.
- A background field that is too defined, or that distracts.
- Hand-drawn or grease-pencil marks.
- Tiny monospace uppercase labels: "flashy", "AI".
- Circled numbers on steps.
- A thread that is too compact or overwhelming.
- "Just a lot of visual clutter" (2026-12-25): a message box with "a ridiculous amount of buttons and options. That should be heavily reduced", scroll bars that look "out of place", and a tab outlined only on its left and right.
- Separate tabs for Conversation, Code, Preview and Terminal: unintuitive.
- A staged, button-driven flow that feels rigid next to other harnesses.
- Settings that read as "muddy".
- Much rounding.
- The word "simplify" for this work, because it suggests cutting features.
- Stray numbers, filler, and anything placed only to look good.
- Revamp round 1, direction B "Sliding screens" (threads as panels sliding on one track, with vertical title spines): "not intuitive".

---

Entries dated before 2026-12-15 were written on 2026-12-15 from the project's history: the owner's dated decisions kept in project notes, the pull requests, and the pages linked. The date is when the owner made the call. Where the record holds no reason or no rejected option, the entry says so. Pages marked "deleted" were removed at the owner's request on 2026-10-31.

## 2026-12-30: Every menu highlights its pick, and a tick is only for what's on or off

Area: layout
Compared: a tick against the stack menu's highlighted row, before and after, in both themes, for the six other lists that hold one of a few: how a message is sent, projects in the sidebar, on Home and in Receipts, the models, and the open threads. In `evidence/proof/menu-picks/`.
Chosen: the highlight everywhere, the owner's pick and the recommendation: "Sure, but show me those changes before and after through visualizations", then "Yes, in 1.0.2" on the card. One release would otherwise show a pick in two ways. "Check the plan first" and the race keep their tick, because each is on or off by itself. The row under the pointer is fainter than the pick, and only the arrow keys draw a line around a row.
Rejected: keeping the ticks in these menus, and shipping the highlight a release later.
Evidence: `evidence/proof/menu-picks/`, `src/home/projects.test.tsx`, `src/stack/tier.test.tsx`, `src/thread/handoff.test.tsx`.

## 2026-12-29: The pencil stands by your stack's name, and the pick is a highlighted row

Area: layout
Compared: (1) the pencil right after the name, (2) the pencil in place of the "builds" note, (3) the notes moved beside the names with the pencil on the right edge, (4) your stack with its pencil and the presets as two switches on the bar, from the round before, tightened. In all four the pick is a highlighted row and the ticks are gone. Built in the app and drawn side by side in both themes, in `evidence/options/stack-menu-round-2/`.
Chosen: (1), the owner's pick and the recommendation. The notes line up on the right edge again, and the pencil is by the name it edits whichever stack is on. It replaces where the pencil sat in the entry below, "Your stack stands apart in the menu", which the owner turned down after using it: "I don't love how it just creates all that empty space on the right".
Rejected: (2), which says nothing about what your stack builds with while a preset is on. (3), whose notes no longer line up. (4), which cuts the bar's sentence in a 960 px window.
Evidence: `evidence/proof/stack-menu-round-2/`, `src/home/drawer.test.tsx`.
Follow-up: the app's other menus follow it, in the entry above.

## 2026-12-29: Your stack stands apart in the menu, and Run trial sits under the stack it tries

Area: layout
Compared: for the stack menu, (1) your stack on top with a pencil and the presets under their own name, (2) the same with every step of your stack said in its row and a labelled Edit, (3) your stack and the presets as two switches on the bar. For Run trial, (1) one row under the four steps, (2) one strip with the two settings and the button, (3) the old card with its button on the left. All six built in the app and drawn side by side, in `evidence/options/stack-menu-2026-12-29/`.
Chosen: (1) and (1), the owner's picks and the recommendations. The menu is the owner's own idea: Edit in Stack was a row of its own under the presets, "a little extraneous". A trial tests the stack right above it, so its settings are now one sentence there, and the Trial heading and its card are gone. This replaces where the button sat in the entry of 2026-12-28, "Run trial is the trial's filled button"; it is still filled, named Run trial, and has no price on it.
Also: the "Worth a trial" label is off the new model's notice, because it looked like the button at the other end and "is explaining too much". In Home's steps, "in Claude Code" is off each model: the mark says it, the bar says "Runs on Claude Code", and hovering names it in full. The owner left that one open. It replaces the second line of 2026-12-25, "A model's name takes another line", for Home only. Stack still says it in words, where there's room.
Rejected: the menu's (2), which says again what the bar says right over it. Its (3), which cuts the bar's sentence at 1280 px. Run trial's (2) and (3), which keep a section of their own and most of its empty space: "so much blank empty space".
Evidence: `evidence/proof/stack-cleanup/`, `src/home/drawer.test.tsx`, `src/stack/trial.test.tsx`, `src/stack/worth.test.tsx`.

## 2026-12-29: Picking a preset never changes the person's own stack

Area: interaction
Compared: a pick on Home saving a new stack.lock version, as it did, against a pick kept apart from the stack, which only a save on Stack changes.
Chosen: kept apart. The owner found version 26 on Stack after saving "a couple versions": "Nothing should change your stack other than you manually going to stack and then hitting, save." This replaces the entry of 2026-12-16, "Home's drawer changes the stack at once". New threads run on the pick until another is made, also after a restart, so someone on their Claude plan is never moved back to a paid key unasked. "Your stack" is always the menu's first item. A step's model changed in the drawer is a pick too, called "Your stack, edited", and Edit in Stack brings it along to be saved. Saving on Stack ends the pick, since what was just saved is what the person means to run. Stack says what threads start on while a pick is on. Setup still saves the stack chosen there.
Rejected: a pick that lasts for one thread, which would undo itself without a word. Clearing the old versions out of stack.lock: the file is the person's history. Versions from before this that are only a preset, or only a return to the same stack, are left out of the list instead, and the file keeps them. A step changed on Home before this can't be told from a save on Stack, so those stay, and so do presets built from what a provider lists, such as On this computer.
Evidence: `evidence/proof/preset-picks/`, `src/home/drawer.test.tsx`, `src/stack/pick.test.ts`.

## 2026-12-29: Claude Code gets its rules in a file, not as arguments

Area: runtime
Compared: quoting each rule for Windows' shell; starting the program behind npm's `claude.cmd` directly; or handing Claude Code its rules in a settings file (`--settings`).
Chosen: the settings file. The rules hold the person's own commands, with quotes, brackets, line breaks and `&`, and npm's shim reads its line twice, so no command text goes on it any more. The file is the person's alone, in the system's temporary folder, and goes when the step ends. The rules themselves are the same.
Rejected: quoting, which must survive two readings by the shell and can't carry a line break. Going round the shim, whose contents npm may change.
Evidence: a Windows test in `runtime/test/agentCli.test.ts` with a shim in a folder whose name has a space; `evidence/measurements/claude-code-rules-2026-12-29.md`, the real Claude Code on Windows before and after.

## 2026-12-28: A git command waits for another one, up to five seconds

Area: runtime
Compared: running a git command again while another holds the project's index; or one queue in the app for every git command; or views that read changes without touching the index.
Chosen: running it again, every 50 ms for up to five seconds, in the app and in the runtime. A git that can't take the lock has changed nothing, so a second try is safe. It also covers what a queue in the app can't see: the runtime, the person's terminal and their editor. After five seconds the person still gets the same answer, with what to do about a lock left behind.
Rejected: the queue, for that reason. Views that leave the index alone, which would need another way to show new files and to hold what Keep accepted.
Evidence: tests in `src-tauri/src/lib.rs` and `runtime/test/git.test.ts` that fail without it; the Installed app check's failed Windows update on 4f43525.

## 2026-12-28: Look's themes are colours, under a sun and moon switch, and its sample goes

Area: look
Compared: where the theme colours past the first few open, in a mock-up on the app's own code: a drop down in the page, or a panel over it. The layout itself was the owner's: a sun and moon switch at the top right of Theme, the small pictures of the app as theme colours drawn in that switch's mode, a few in view, and a tile of the same size at the far right for more.
Chosen: the drop down, the owner's pick ("Do the recommended"). The colours stay beside Accent and Contrast, and each pick shows on the whole app with nothing over it. The switch has three places, light, dark and match system. Fourteen colours, and one pick holds for dark and light. Four are in view, and one picked from the rest takes the last place in the row. The owner also took out the sample thread at the top: "a little extraneous given that our themes already display a simplified preview".
Rejected: the panel, which covers part of what it changes. A separate Shade row, whose shades are now theme colours: a shade picked before carries over to the colour nearest it. A colour picked for dark and another for light, which would need a second choice for a small gain.
Evidence: `evidence/options/theme-colours-2026-12/`, `evidence/proof/theme-colours/`. A test reads every colour from `tokens.css` and holds its faint and outcome words to 4.5:1 and its running mark to 3:1, on every surface, in both themes.
Follow-up: this replaces the four shades, the sample and "Rejected: tinted surfaces" in "Look gets an accent, shades, type, width, corners and contrast" (2026-12-28), and the three pictures for Dark, Light and Match system in "Settings › Look picks a theme from small pictures of the app" (2026-12-16). The set of 14 and their names were seen in the mock-up, but not picked one by one. It goes into 1.0 rather than after it, on the owner's word: "I want this in 1.0".

## 2026-12-28: The big release is Shoji 1.0, once three checks pass

Area: release
Compared: 1.0, held until a real task had been done in the installed app on Windows and on a Mac and an update from 0.7.2 had been tried; or 0.8, out as soon as it's built.
Chosen: 1.0. A new look, the phone and several builders are the moment to say it, and it can be said once. A check that fails means a fault to fix, not another number. The checks are `scripts/installed/check.mjs`, run by the Installed app workflow, so every later release can have them too.
Rejected: 0.8, which reads as one more update after 0.7. It was tapped on the card by mistake and taken back within minutes.
Evidence: the Installed app runs on this pull request.

## 2026-12-28: The Intel Mac app is built on an Intel Mac

Area: release
Compared: building it on the same Apple silicon runners as the other Mac app, as before; or on GitHub's `macos-26-intel` runners. Both use macOS 26, so the app is built against the same system.
Chosen: `macos-26-intel`, in CI and in a release. The two Mac builds no longer queue for the same machines. On 2026-12-28 GitHub cancelled job after job for want of an Apple silicon runner, and 0.7.2's Intel installer took seven tries.
Rejected: dropping a Mac build from pull requests, since a Mac fault would then show only at release time.
Evidence: CI on this pull request.

## 2026-12-28: Small words and edges: a merged thread says Merged, and the box's menu says Route

Area: content, interaction
Compared: each fault as it stood in 0.7.2 and after, in the running front end over a recorded back end. No options were drawn: each had one plain answer.
Chosen: a thread whose pull request merged says Merged, in the list and the title bar. The box's menu heads its routes "Route", the word Settings already uses. A change picked in Preview shows the person's words and the element as a chip, while Build still gets the markup. A race leaves out a quality that would run the same models as a higher one. Push and open PR names its branch and remote on hover. With two tabs in a window under 1360px, the branch keeps its mark and gives its name's room to the tabs. The conversation fades at its foot as it does at its top.
Rejected: "Send as", which named the same choice a second way. Keeping "Committed" after a merge, which was true and no longer the news.
Evidence: tests in `src/thread/pull.test.tsx`, `design.test.tsx`, `race.test.tsx` and `handoff.test.tsx`.
Follow-up: pressing the daily limit still opens Receipts, where it can't be changed. Its tooltip says where it can.

## 2026-12-28: A plan can go to several builders, in one copy of the project

Area: architecture
Compared: how several builders share the work. A copy of the project and a branch for each, merged at the end; or one copy where each has its own files. Who splits it: the person, a lead model, or the planner. And whether it's on from the start, by building the same three plans both ways.
Chosen: the planner ends a large plan with its parts, two to four, each with files of its own, and they're built at once in the thread's one copy. Shoji refuses a write to another builder's file, whatever the model tries. Builders run no commands, since a check would judge a neighbour's half-written file: the checks run once, after the last part, and Review reads the whole change. What one part still needs in another's file goes to one more builder at the end. A part the planner calls light goes to Scout's model when that costs less. The thread's limit holds across all of them: a call that wouldn't fit beside the calls already out waits for one to come back. The person sees the parts under the plan before building, and can ask for a split or against one in the box. On by default, with a switch in Settings.
Rejected: a copy each, since merging needs either no overlap, which own files already give, or a model to settle conflicts, which costs more. A lead that hands out work as it goes, since each turn of it is another call and the plan already knows the pieces. Splitting for Claude Code and Codex: they use their own tools, so Shoji couldn't keep one off another's files. For a model on this computer or a free tier: both are shared, so more builders wouldn't be faster.
Evidence: `evidence/measurements/several-builders-2026-12-28.md`: 23% less time and 17% more cost over five pairs of builds, all passing. `evidence/proof/several-builders/`.
Follow-up: on by default is the owner's to confirm, since it trades a little money for time. Not tried: a large project, and a plan whose shared names turn out wrong.

## 2026-12-28: The phone's page is served by the computer itself, and what it says is sealed

Area: architecture
Compared: how a phone reaches the threads: a server of Shoji's in between with an account, a native phone app, or a page the desktop app serves on the home network. And how that page is kept private without HTTPS, which a computer at home can't have in a way a phone trusts: nothing, a password, or sealing every message with a key the code on screen carries.
Chosen: the computer serves the page, and seals. There is still no account and no server of Shoji's. The key sits after the "#" in the link, which a browser never sends, and both ends seal each message with it (XChaCha20-Poly1305, from the audited `@noble/ciphers`). The Rust side only carries sealed messages; the window opens them and does what its own buttons do, so a limit, a permission or a daily limit holds the same from either place. A press names the opening of the app it was written for and is taken once, so one caught and sent again does nothing. Allow names its command, so it can't allow another that came up since. The door is shut until it's turned on, and only callers on the home network or Tailscale are let in.
Rejected: a server in between, which would cost money to run and hold people's code. A native app, which needs two stores and two more builds. A web app manifest: its start address would drop the key, so a page kept on the home screen would forget its computer. Notifications to the phone: a page without HTTPS can't have them.
Evidence: `evidence/proof/phone/`. In the real Linux app, a browser read the code off the screen, and a task on Haiku was planned, built, reviewed, accepted and committed from the page for $0.0019.
Follow-up: the seal keeps out someone who listens on the network, not someone who can change the page on its way to the phone, as on a network a stranger runs. Tailscale closes that too. Not tried yet: a real iPhone or Android phone, Tailscale, the firewall's question on Windows and macOS, and a minimised window on either.

## 2026-12-28: The big release carries the phone, two threads side by side and several builders

Area: scope
Compared: four additions drawn at real size on one page: Shoji on the person's phone, two threads side by side, one plan built by several builders at once, and a stack that suggests cheaper models from the person's own receipts.
Chosen: the first three, by the owner: "love all these. lets do every. single. one. except the 'thriftiest'". With them, "updating it accordingly to have the latest models".
Rejected: the stack that learns from receipts.
Evidence: `evidence/options/big-release-2026-12/`.
Follow-up: several builders needs a paid test before it ships. The owner's pick covers up to $3 of tests in all.

## 2026-12-28: The default stack moves to Opus 5.6 and Sonnet 5.6

Area: scope
Compared: adding Opus 5.6, Sonnet 5.6 and Fable 5.2 to the list only, against also moving the default to 5.6. The 5.6 models cost the same per token as 5.5. One small task, a discount function with tests, ran live three times: on 5.5 it cost $0.0568, on 5.6 $0.0444, and with Fable 5.2 planning and Opus 5.6 building $0.1073. Every run passed its checks and was approved by the review.
Chosen: the list and the default, on the owner's word. A stack someone saved stays as they saved it. Threads from before stack.lock are still compared against the 5.5 models they ran on, and receipts call that stack "Balanced, on the 5.5 models".
Rejected: dropping 5.5, which saved stacks and old receipts name.
Evidence: `evidence/proof/models-5-6/`; prices from platform.claude.com, read 2026-12-28.
Follow-up: three runs of one task show that it works, not that it is better. The routing spike hasn't been repeated on 5.6, so its 55% stays a figure about 5.5. Opus 5.6 and Fable 5.2 need an organization that keeps data for 30 days (`docs/guide.md`).

## 2026-12-28: Two threads stand on one shared edge

Area: layout
Compared: how to put a second thread on the page (drag its tab, a menu item, a key), and where its controls go: the title bar for the side the person is at, or a head on each side.
Chosen: all three ways in, since a drag alone can't be done from the keyboard. A head on each side, so nothing in the title bar changes meaning as the focus moves. The side panel lies over its own side's conversation. Two is the most, and below 1200 px one has the page.
Rejected: a split of three or more, which leaves columns too narrow to read. Dragging the shared edge, until someone asks: the halves match the mark's two panels.
Evidence: `evidence/proof/side-by-side/`.
Follow-up: none.

## 2026-12-28: Look gets an accent, shades, type, width, corners and contrast

Area: brand
Compared: what an accent may colour. Only the button that moves the work on; that and the marks of a pick and of the keyboard's place; or surfaces as well.
Chosen: the second, asked for by the owner: "Let's give the accent color too... Let's add some customizability into Shoji." Six pigments beside Ink, each mixed for the dark and for paper at one lightness, and any colour of the person's own, moved only as far as its words and lines need to reach 4.5:1. What was called Accent is now Running light, and keeps its one meaning. Each theme has four shades, held to the same contrast. A sample of a thread stands on top, since Settings shows no running step or code of its own.
Rejected: tinted surfaces, which fight the running light and the outcome colours. A red or a green accent among those offered. Ready-made themes that set everything at once: the parts are few enough to pick.
Evidence: `evidence/proof/look/`.
Follow-up: the owner hasn't seen the set of accents and shades yet.

## 2026-12-28: Providers show their own marks, in ink

Area: brand
Compared: each provider's mark in its brand's colours, against one ink.
Chosen: one ink, in Settings beside each connection and in Stack beside each model. The owner asked for the icons "so immediately what jumps to you is these other AI providers' icons". Claude's orange beside the running light would read as something running.
Rejected: brand colours. The marks on every step of a thread, which already names its model.
Evidence: `evidence/proof/provider-marks/`.
Follow-up: Anthropic's and OpenAI's brand pages ask for permission to use their logos. They are used here only to name whose models are connected, the way other coding apps do. If either objects, the marks go.

## 2026-12-28: Run trial is the trial's filled button, with no price on it

Area: interaction
Compared: a small outlined button in the section's corner that said "Run trial, up to $0.50", against a filled one at the end of what the trial is set to.
Chosen: the filled one, labelled Run trial. The owner: "I wouldn't include the up to 50 cents... it should be more of an actionable button". The limit is the field right above it.
Rejected: the price on the button. This departs from "a button that spends says how much there too" for this button only.
Evidence: `evidence/proof/run-trial/`.
Follow-up: none.

## 2026-12-26: A sidebar row is two lines, and what didn't finish waits under Needs you

Area: layout
Compared: two choices the audit of the whole app's polish left to the owner, each drawn side by side in the running app. The row: three lines (project and state, name, branch and time) against two (name, then state and project). Failed and stopped threads: under Settled as before, under Needs you, or in a group of their own, "Didn't finish".
Chosen: two lines, and under Needs you, both picked by the owner. In a 1280x800 window with 46 threads, 8 whole rows are on show where 5 were; at 1920x1080 it is 13 where 8 were. The branch and when it last worked moved to the row's tooltip.
Failed and stopped threads count wherever "needs you" is counted: Agents shows them as cards, a project's note counts them, and Ctrl+Shift+A stops at them. Archiving or discarding one puts it away.
Rejected: a third line for the branch, which the title bar shows once the thread is open. A group of their own, which adds a heading for something the person has to act on anyway.
Evidence: `evidence/options/sidebar-2026-12-26/`; `evidence/proof/sidebar-rows/`; the [board](https://claude.ai/artifact/QmS9N3LtJjXorvwgz7LE6D).
Follow-up: none.

## 2026-12-26: What the audit of the whole app's polish changed

Area: interaction
Compared: 0.7.1 against the version after each round's fixes, as A and B, by seven new auditors a round who weren't told which was newer. Three rounds, the kit's limit. The lines each role scores against were written before round one and didn't change.
Chosen: the last version. All seven auditors prefer it to 0.7.1. Four of seven give it 8, and three give 7 or 7.5, so it did not pass. What a person will notice, all of it the auditors' faults answered by Claude inside the locked look and not picked by the owner, and all of it easy to change back:
- Reading a change. Long lines of code wrap, which Settings can turn off. Keep goes on to the next file. Ctrl+2 lands on the first changed file.
- Receipts. The month's chart has each week's cost under it, and pressing a week shows its threads. Started and Cost can be sorted. Costs and the receipt's total are shown to a tenth of a cent. Below a 1360 px window the projects are a menu in the header, and in small windows the receipt stands under the list.
- One mark for each state, the tabs' own, wherever a thread's state is written: the sidebar, Agents, Receipts, Search and the receipt.
- Big windows. Stack, Agents and Settings stand in the middle, as Home and a thread do.
- Movement. The side panel slides its whole width in and out, and the conversation glides with it. A thread glides to its new place in the sidebar when its state changes. All of it follows the motion setting.
- Words. The thread's receipt says Limit where it said At most, which the locked look had. Agents says "Read the change", because "Review and accept" only opened the thread. A button that spends says how much there too. Stack says when a change isn't saved yet. All three permissions are explained before one is picked.
- Questions before something is lost put Cancel first and hold the focus there.
- Setup takes an OpenAI key, and says which way in is quickest.
Rejected: calling 7.5 a pass, or a fourth round: the owner asked for an audit, and the kit stops at three. Changing anything after the last look, since no auditor would have seen it. "At most" in the receipt: beside finished work it read as an estimate.
Evidence: `evidence/audits/polish/` (roles, three rounds, measurements, before and after), `evidence/options/sidebar-2026-12-26/`.
Follow-up: the first fault to repair was a second quick press on Accept and commit, which landed on Push and open PR and opened a pull request; it is repaired. The rest is in `round-3.md`. The two choices left to the owner are picked, in the entry above.

## 2026-12-26: Review uses the app, and opens a desktop app's own window where Windows lets it

Area: interaction
Compared: Review as it was in 0.7.1 against one that can press, type and open things, live on Haiku 5.5 over twelve small changes. For how the thread shows it: a list of what was done with a picture for each, reasoned from the before and after row, not built beside another. For a Tauri window on Windows: under its own name, under a name of Shoji's, and never shown on screen.
Chosen: Review uses the app, up to ten things in a review. Where the fault sat in code the diff doesn't show, the old one approved 8 of 20 and the new one none of 20. What it did is a step in the thread, "Review tried it in the app", and a third view in Preview, Tried. A fix that Review asks for after trying it goes back to Build even when no page at rest showed the change. Links out of the app, file pickers, and controls named for paying, uninstalling or starting with the computer are refused in code, not left to the model.
A Tauri app on Windows opens in its own window under an identifier of Shoji's, so an installed copy can stay open and its data isn't touched. It runs the app's own code on the person's computer, so Shoji asks first, as for any command: "Always allow" settles it for the project, and Auto doesn't ask. The owner picked asking over opening it unasked and over opening it only on request.
Rejected: opening the desktop app under its own name, which its running copy refuses. Hiding the window: it works, but it means rewriting the project's window settings, and the person asked to see the app. Video of the session: no model on the Review step reads it, and a picture for each thing done says which one failed.
Evidence: `evidence/measurements/review-uses-the-app-2026-12-26.md`; `evidence/proof/review-uses/`; `runtime/test/use.test.ts`; `src/thread/compare.test.tsx`.
Follow-up: Electron can be connected to the same way on every system, and isn't built. The webviews Tauri uses on macOS and Linux can't. Windows shuts the connection for an app run as administrator (WebView2 150 and later), and the thread says so.

## 2026-12-25: What the three audits changed, and the names they settled

Area: interaction
Compared: each round's version against the one before it, as A and B, by new auditors who weren't told which was newer. Navigation took seven rounds, hierarchy nine, and one whole task six. The lines each role scores against were written before round one and didn't change.
Chosen: the last version of each, where every auditor gave 8 or higher. What a person will notice, all of it the auditors' faults answered by Claude and not picked by the owner, and all of it easy to change back:
- Names. The quality is Standard, because Balanced is also the name of a stack; Home names stacks as Stack does. Receipts says Committed where it said Accepted. The first step is Scout everywhere. The page of running threads is Agents everywhere.
- Finding the way. A lifted fill marks the page or thread on show. The sidebar's button sits in the title bar. Ctrl+Tab goes to the next tab and Alt+arrows to the next thread. Settings says its name at the foot of the sidebar, and the day's spend beside it opens Receipts. In small windows Receipts' projects fold into a menu.
- What comes first. White is for what needs the person and grey for what's settled, so a committed thread's tick is grey. Green stays on "passed". The outcome is one bold sentence at the end of the thread, over its receipt and its buttons.
- Money before the press. Every button that spends says how much more it may. Any press that could pass the daily limit asks first, and a yes covers that amount for the day.
- Asks. A command ask says why Build wants it, what it adds and what a no means. In the box, a plain yes allows it, a question goes to the side panel, and anything else is a no with its reason.
- Taking it back. "Undo the commit" takes back the last commit and keeps the work, until the branch is pushed. Cancel asks before it drops an edit to a file.
Rejected: an average, which hides a low score behind a high one. Stopping at three rounds, the kit's rule: the owner asked for rounds until the app passes. Hierarchy's round eight had tripped the kit's other stop, when only two of six preferred the newer version; its changes came back in round nine with that round's faults fixed (`round-8.md`). Undoing a commit after a push, which would rewrite what others may have.
Evidence: `evidence/audits/navigation/`, `evidence/audits/hierarchy/`, `evidence/audits/whole-task/` (roles, every round's scores, before and after); `evidence/proof/audit-0.7/`.
Follow-up: the auditors are models that saw the app's front end over recorded answers, so an 8 is theirs, not what people think of it. What they still found is in each last round's table. The website says "Draft, Balanced, Max" until its next update.

## 2026-12-25: A model's name takes another line rather than being cut

Area: layout
Compared: on Home's step panes, a long name ending in an ellipsis against one that takes another line. Reasoned from the names, not built side by side.
Chosen: another line. "in Claude Code" moves down whole and a little quieter, so the model still leads. On Stack the presets and efforts wrap inside their trays, and in the smallest window the effort goes under the model. This was a repair the owner didn't pick, and can be changed.
Rejected: the ellipsis. At 1280 px it would cut the part that says a step runs on the person's own plan, and two OpenRouter models can differ only at the end of their names.
A finished run's summary stays one line, as the locked look has it, so there the agent is named once, "all in Claude Code", when every step ran in it. Where only some did, each says so, and the line can still end in an ellipsis in a small window; it opens onto the steps.
Evidence: `evidence/proof/long-names/`, `src/home/drawer.test.tsx`, `src/thread/redo.test.tsx`.

## 2026-12-25: A stack that charges no API key says "No API charge", not an amount

Area: content
Compared: for a task whose steps all run on a plan, a free tier or this computer, beside Send: "about $0.00 · at most $0.50", "On your Claude plan", and "No API charge". The second was drawn on Home, the first only reasoned.
Chosen: "No API charge". It answers what the figure there answers, and is true of every such stack. Where some steps are on a key, the range counts only those. This was a repair the owner didn't pick, and can be changed.
Rejected: the zero range, since a limit nothing can reach says nothing. "On your Claude plan", which sat right above the drawer's own "On my Claude plan" and said it twice.
Evidence: `evidence/proof/long-names/home-price-plan-light.jpg`, `src/stack/price.test.tsx`.

## 2026-12-25: The website takes the app's type and blacks, and keeps its light

Area: brand
Compared: the website as launched (Hanken Grotesk, DM Mono, warm blacks, tracked capitals, gradient headings) against the same page on the revamp's tokens. Same layout, before and after in `evidence/proof/site-0.7/`.
Chosen: the app's Dark tokens, with Geist and Geist Mono, neutral blacks and plain labels, so the page and the screens on it are one product. Hanken Grotesk stays for the lockup and the hero's wordmark. The safelight ribbons, the tilted window and the horizon stay, since the owner chose them for the site.
Rejected: only swapping the screens, which leaves a warm page around a neutral app and keeps the capitals DIRECTION.md refuses. A new layout, which nobody asked for.
Evidence: `evidence/proof/site-0.7/`.
Follow-up: the film on the page still shows the look before 0.7. Swap it once the 0.7 film is approved.

## 2026-12-25: Review opens the app itself, and says when it couldn't see the change

Area: interaction
Compared: three sizes for 0.7, as options without pictures: (1) Review opens the app on a visual change and says when it couldn't see it; (2) that, and Review clicks and types in web apps; (3) that, and Review opens real desktop apps.
Chosen: (1), the owner's pick and the recommendation. Review had scored a look 8 out of 10 from a "Loading apps 0%" screen and approved a feature it never saw. Now it says whether it can see the change before it may score the look, and pages that come out exactly as they were count as not seen whatever it says. An approval without seeing it is still Ready to accept, with "Review didn't see it running", the reason, and "Try it yourself before you accept" on the next line.
Rejected: (2) and (3) for 0.7, as features that need testing of their own. Sending unseen work back to Build, which would spend fix rounds on something Build can't fix.
Evidence: `evidence/proof/review-sees/`; `runtime/test/look.test.ts`, `runtime/test/compare.test.ts`, `src/thread/compare.test.tsx`.
Follow-up: (2) and (3) come after 0.7. The owner's aim is that Review looks at the running app and confirms whether a change works. On Windows, a Tauri window is WebView2, which can be driven over the same protocol as the browser Shoji uses; not tried yet.

## 2026-12-25: The message box has one menu, and what's next sits under the receipt

Area: interaction
Compared: three lighter boxes against today's, live on [a page](https://claude.ai/artifact/J4ht9XD2e8P4Hcwz23btzR) in both themes, in a thread and on Home: (A) one menu, where a few quiet words beside Send open the quality, the route and who runs it, and what's next moves up under the receipt; (B) a drawer under the box, like Home's; (C) quiet until you write, where the box rests as one line with what's next at its end.
Chosen: (A), the owner's pick. (C) was recommended. The box had grown to eight things to press in a finished thread, which the owner called "a ridiculous amount of buttons and options". It now holds the text, the words and Send. Home adds a + for what a task sometimes needs (attach, schedule, check the plan, race) and the project. Nothing was taken away except the switch "Next steps in the box", which this answers. Each quality now says which model would build.
Rejected: (B) puts a bar on every thread that most messages never need. (C) hides the quality until the person writes, and the box grows as they do. Showing Check the plan first in the box: it's on by default, so it would never leave.
Evidence: evidence/options/declutter-2026-12/; evidence/proof/declutter/; `src/thread/handoff.test.tsx`; `src/home/homeRoute.test.tsx`.
Follow-up: this replaces the chip that named who runs a thread (2026-12-16) and Home's route, race and plan chips. The reason for picking (A) over (C) wasn't given.

## 2026-12-25: Settings takes the sidebar's place, with Back at its top, and scroll bars are a pill

Area: layout
Compared: two ways to open and close Settings, on [a page](https://claude.ai/artifact/J4ht9XD2e8P4Hcwz23btzR): (1) its list stands in for the app's sidebar, with Back at the top; (2) its list stands beside the sidebar, as before, with a cross at the right of the page.
Chosen: (1), built on the recommendation while the owner looks; not confirmed yet. The owner said Settings is "not very clear how to close", with "not really any icons" and no clear hierarchy. Back, Esc, Ctrl+comma or the same gear returns to what was on show before. Every page has an icon, long pages are split into named groups, and "How threads run" is a page of its own rather than the end of the list of keys. The scroll bar's shape is the owner's: "just a simple vertical rounded pill". Windows drew its own bar, with arrows, wherever the standard scrollbar properties were set or nothing was, so they're gone and a test keeps them out.
Rejected: (2) keeps the threads in view, but leaves two sidebars side by side, which is part of what read as clutter. An icon on every row, which would have added some thirty marks to a screen that needed fewer.
Evidence: evidence/options/declutter-2026-12/; evidence/proof/declutter/; `src/settings/settings.test.tsx`; `src/styles/polish.test.tsx`.
Follow-up: from Settings, the threads and Receipts are now one press further, behind Back. The open tabs stay in the title bar.

## 2026-12-25: A follow-up is given the last few messages and the last check output, not the whole thread

Area: architecture
Compared: follow-ups with and without the conversation, live on Haiku 5.5, in three cases: "do the second one" after an answer that listed two ideas, "what does that error mean" after a failed check, and an unrelated change after an earlier ask had been made and taken back.
Chosen: the latest six messages, up to 1,500 characters each, for questions, changes and new plans. Questions and changes also get the last check output, up to 3,000 characters from each of three failing checks. Review gets the messages only, since it has fresh check results of its own. The prompt says that earlier asks have been dealt with.
Rejected: the whole conversation, because every follow-up would cost more as a thread grows. A summary written by a model, because it would add a call before each follow-up. Neither was built.
Evidence: `evidence/measurements/follow-ups-2026-12-25.md`, `evidence/proof/smooth-run/follow-up-remembers.jpg`.
Follow-up: a thing said more than six messages ago is not passed on, apart from the task and the plan.

## 2026-12-25: The open tab in the title bar is a lifted tile, and a tab under the pointer fills

Area: look
Compared: three takes on the open tab, drawn in the app in both themes: (1) a lifted tile, the same as every other pick in the app; (2) joined to the page below it; (3) an underline.
Chosen: (1), the owner's pick and the recommendation. The strip had been cutting off the tile's top and bottom edges, so only its left and right lines showed. A tab under the pointer now fills as a rectangle.
Rejected: the old look ("they're like black, but they have an outline only on the left and right. It just doesn't look good"), and a hover that "just highlights the text". (2) and (3) were not picked; no reason given.
Evidence: `evidence/options/tabs-2026-12/options.png`, `evidence/proof/smooth-run/tabs-hover.jpg`.

## 2026-12-25: Asked to run the app, Shoji starts its server in Preview and leaves it up

Area: interaction
Compared: nothing side by side. The owner asked a thread to run the dev server and was given an address that was dead by the time they read it, because the only server Build had was its own, which stops with the run.
Chosen: the app owns the server the person asked for. A message that only asks to run or open the app starts it in Preview with no model. When Build works it out from other words, it asks the app, which starts the server once the run has ended. Later runs look at that server and don't start a second one. Build's own server stays private to the run, and Build is told never to give out its address.
Rejected: leaving Build's own server running after the run, because nothing in the app would show it or stop it. Starting the person's server during the run, because a project with a fixed port can't serve twice.
Evidence: `evidence/proof/smooth-run/dev-server-stays-up.jpg`, from the real Linux app on a project that always uses port 1421; `runtime/test/preview.test.ts`, `src/thread/preview.test.tsx`, `src/thread/route.test.ts`.
Follow-up: on Claude Code or Codex, Build can't ask the app, so it's told to say what to write instead.

## 2026-12-25: Tests and builds never ask, other commands still do by default, and the ask itself can stop the asking

Area: interaction
Compared: Auto by default for new installs, against keeping Ask. Either way, commands that only test, build, lint or type check the project run without asking.
Chosen: keep Ask by default, the owner's pick. The ask gains Stop asking, which switches the setting to Auto from there on, the run that's going included, and says where to change it back. This narrows the 2026-12-16 entry on permission modes: its Ask mode asked before every command that wasn't one of the project's checks.
Rejected: Auto by default. The owner had said "it literally requests permission to run every single command. There should be a change for this", which the unasked tests and Stop asking answer without letting a new install run anything else unasked.
Evidence: `evidence/proof/smooth-run/ask-dark.jpg`; `runtime/test/testing.test.ts`, `src/thread/smooth.test.tsx`.
Follow-up: which commands only test is a list of patterns, and a project's test script can do anything. It runs in the thread's copy, as the checks always have.

## 2026-12-25: What Shoji runs shows live in Terminal, which opens by itself

Area: layout
Compared: nothing side by side. The owner asked for tests to pop up "in our little preview window where our terminal stuff is".
Chosen: Terminal holds two views, What Shoji ran and Your shell. The side panel opens there once a command has taken 700 ms, and goes to Code when files change, until the person picks a view themselves. A check that failed before the work says so.
Rejected: running Shoji's commands inside the person's own shell, where the two would type over each other. A fifth tab in the panel.
Evidence: `evidence/proof/smooth-run/tests-live-dark.jpg`, `evidence/proof/smooth-run/failed-before-dark.jpg`.

## 2026-12-25: A question is answered and nothing else, and "run the tests" runs only the tests

Area: interaction
Compared: a model that sorts each message, against patterns on the words with a way out in the run.
Chosen: patterns, which cost nothing, plus a safety net: when a question still goes out as a change, the step that reads it answers it and the run ends. A message that only asks for the tests runs the project's checks with no model. Neither changes where the thread stands, so work that was ready to accept stays ready. Checks that failed before the work are reported and left alone.
Rejected: a model call per message, which would cost time and money on every send.
Evidence: `evidence/proof/smooth-run/app-question-answered.jpg`, `evidence/proof/smooth-run/app-run-the-tests.jpg`; `src/thread/asks.test.ts`, `src/thread/route.test.ts`, `runtime/test/live.test.ts`.

## 2026-12-25: A check that doesn't name what fails is said to be uncompared, not old

Area: interaction
Compared: nothing side by side. Three ways to treat a check that failed before the work and after it without naming its failures: old (as it was), new, or unknown.
Chosen: unknown. The result, the review and the summary line say Shoji can't tell whether the change broke anything more there. It doesn't hold the thread back or spend a fix round.
Rejected: calling it old, which let a thread break a test and finish "Ready to accept" with no word of it. Calling it new, which spent fix rounds on failures the thread didn't cause.
Evidence: `runtime/test/live.test.ts`, "what a check says about old failures".

## 2026-12-25: On Windows, Shoji opens itself again when the installer left it under Redirection Guard

Area: architecture
Compared: opening again through Explorer, against copying or reinstalling a project's packages into each thread's copy.
Chosen: opening again. Windows' Redirection Guard refuses to follow links made by ordinary programs, a program started by the installer inherits it, and a thread's copy reaches the project's packages through such a link. So tests failed in the owner's first session after installing. Shoji now checks for the guard at the start and opens itself once more through Explorer, which is free of it; a note on disk stops it from repeating.
Rejected: a full copy of the packages for every thread, which is slow and takes the disk space again each time.
Evidence: `evidence/proof/smooth-run/README.md`, measured on a Windows runner.
Follow-up: not yet tried with Shoji's own installer on a real Windows machine. Installing a package in a thread's copy still writes through the link into the project's own packages.

## 2026-12-25: In a small window, Receipts gives up the table's Project column and stacks its four figures in two rows

Area: layout
Compared: nothing side by side. The live walk of 0.7 found that at 1280, the size Shoji opens at, the app's new sidebar left Receipts' table about 370 px between the project list and the receipt, so its figures ran into each other and every column was cut short.
Chosen: the smallest repair, made without the owner's pick: the project list and the receipt narrow a little, the figures go two by two, and the Project column goes, since the list beside it and the receipt both name the project. Larger windows are unchanged.
Rejected: nothing yet. Folding Receipts' projects into a menu, as Home's were, would give the room back at every size, and is the owner's to choose.
Evidence: `evidence/proof/walk-0.7/receipts-before.jpg` and `receipts-after.jpg`.

## 2026-12-16: Settings › Look picks a theme from small pictures of the app, and the field, frost and transparency settings go

Area: look
Compared: the owner asked for Look to match the revamp, and for the theme picker as plain pictures of the layout in each theme's colours, which reads as more premium to the owner than a row of words. Today's Look had a three-word tray for Theme, then Background (Code current, Dot tide, None), Main area frost and Reduce transparency.
Chosen: three square pictures (Dark, Light, Match system split corner to corner), each the new layout in miniature: title bar with a lifted tab, sidebar, and Home's line, box and drawer, drawn in that theme's own tokens by setting `data-theme` on the picture. The pick gets a ring. Background, Main area frost and Reduce transparency go, with the field code and the saved settings, because the locked look has a flat ground (DIRECTION.md refuses "a moving field behind glass"), so none of the three changed anything a person could see. That removal was the builder's call under the lock, not the owner's pick, and can be put back.
Rejected: keeping the three rows with nothing behind them; pictures of the whole window, which turn to noise at thumbnail size.
Evidence: `evidence/proof/revamp-look/`.

## 2026-12-16: Home's Projects column goes; the box's project chip switches, adds and removes projects

Area: layout
Compared: three options, on a decision card: fold the list into the project chip, keep the Projects column beside the box, or group the sidebar's threads under each project. The locked canvas never drew the column, and the sidebar already filters threads by project.
Chosen: fold it into the chip (the owner's pick, recommended). The chip's menu lists every project with how it stands in words ("2 running", "1 needs you", or when it was last used), the open one ticked, then Open another folder, Show in folder and Remove from the list. Removing asks which project on a second page of the same menu and offers Undo; the open project can't be removed. The sidebar's "All projects" filter says the same words beside each project.
Rejected: keeping the column, which repeated the sidebar's filter and pushed the box off centre; grouping the sidebar by project, which would split Needs you across projects.
Evidence: `evidence/proof/revamp-projects/`.

## 2026-12-16: A thread's header moves into the title bar, and a finished turn folds to its route with a receipt under it

Area: layout
Compared: the locked canvas's thread (no header row; tabs, branch and panel toggle in the title bar; "Worked for" over a folded route; Spent, At most and one model in three cells) against today's header row with the title, actions and stage.
Chosen: the canvas, with three calls made in building it. The stage (the step and model at work, or how the thread came out) sits in the title bar beside the branch, because the canvas had no place for the words while a run works and the tabs only carry a mark. The branch opens the thread's actions. The latest turn stays unfolded when it failed, stopped or the review asked for fixes, so where it went wrong stays in view; every other finished turn folds. "At most" is the thread's limit.
Rejected: "Worked for 2m 14s" over the route, since the run's wall time isn't recorded; the receipt's "about $x less than Opus alone" sentence, which the three cells now say; folding a failed latest turn as the canvas drew it, which hid the failed step's cross and the review's notes.
Evidence: `evidence/proof/revamp-thread/`.
Follow-up: the steps still to come while a run works (the canvas's hollow stations) need the route's step list in the run's events; not built.

## 2026-12-16: Home's drawer changes the stack at once; Stack keeps the careful edit

Area: interaction
Compared: a model picked in Home's drawer saving straight away as a new stack.lock version, against it waiting for a "Save as version" press like Stack.
Chosen: saving at once. The drawer is the quick way to change one step before a thread starts, the stack menu's presets already save on a pick, and every change is a version Stack's history can go back to. Effort stays on Stack, so the drawer holds only the model. The bar names a preset when the stack is one, else "Your stack", and "Your stack" goes back to the last version that was no preset.
Rejected: a save button inside the drawer, which would put a second confirm on Home for a change that can be undone from History.
Evidence: `evidence/proof/revamp-home/`, `src/home/drawer.test.tsx`.

## 2026-12-16: The status bar goes; today's spend sits at the sidebar's foot and the branch in the title bar

Area: layout
Compared: the locked canvas (no status bar, no rail) against keeping the status bar as a setting.
Chosen: no status bar, as drawn in every round the owner reacted to. Today's spend moves to the sidebar's foot, the thread's branch to the title bar, and the running state to the tabs' marks and a screen-reader status. The sidebar's rows drop each thread's cost (it stays in the thread and in Receipts) and show its branch instead, as drawn. Groups read Needs you, Working, Settled. A field chosen before the flat ground is set to none once; Look still offers the fields.
Rejected: keeping "Status bar" as a switch in Settings, which would have kept a second home for the same numbers.
Evidence: `evidence/proof/revamp-shell/`.

## 2026-12-16: Shoji's look is "quiet control": one sidebar, threads as tabs, the route as stations, and Home's steps in a drawer of shoji panes

Area: brand
Compared: four revamp rounds on the [revamp canvas](https://claude.ai/artifact/CdFr3HRPaMXwdgZGuAR8pv). Round 1 had four directions (A Quiet control, B Sliding screens, C Route and receipt, D Workbench), shown next to the rivals' screens and Shoji as it was. Round 2 had two versions of A with C and D (2.1, 2.2). Round 3 had five Home takes (3.1 sentence, 3.2 shoji screen, 3.3 sliding doors, 3.4 panel behind the box, 3.5 beside the box), then 3.2 again, then three places for the stack choice and three versions of its bar. Round 4 was the lock: tokens in both themes, components, the mark, and contrast, larger text and phone checks, then the scale at real size.
Chosen: A's base, close to A, with C's route and D's tabs as 2.2. Home is the 3.1 sentence in a bar joined to the box, which opens as a drawer of touching panes (3.2 without lattice, with icons): "C all the way". Neutral blacks, Geist, Light fixed for contrast, and widths that grow in big windows. Text size stays as drawn, matched to Claude desktop at 100%. The owner said "yes. lock it in".
Rejected: B, "don't like B's sliding screens - not intuitive". 2.1, which put tabs over the main area. Home's row of five steps: "hard to get behind the horizontal step distribution look". The lattice inside 3.2's panes: "the confusing grid lines within the boxes". 3.3, 3.4 and 3.5 were not kept. Of the stack choice: 3.2b as a sixth pane ("although I love how 3.2b looks"), 3.2c as a chip in the box, and the bar versions that say the route in words or show the steps as cells. One step smaller (90%) lost to keeping the size.
Evidence: `evidence/options/revamp-2026-12/round-1` to `round-4`, with the scale comparison in `round-4/scale-*`. The tokens before and after in the app are in `evidence/proof/revamp-tokens/`. Contrast was measured from the tokens: every text pair is 4.5:1 or more in both themes, and the red on paper is 4.0:1 at the least, for marks.
Follow-up: carry the look into every screen as slices with proof (shell and sidebar, tabs, Home drawer, thread stations and receipt, side pane, the rest). Update Zone and the board. Not checked: a real screen reader, Windows text scaling in the app, and T3 Code's own motion (its video could not be opened from the cloud).

## 2026-12-16: Side chat is an Ask tab in the side panel, answered by Scout, and kept out of the run

Area: interaction
Compared: three places for a question that never touches the run: a fourth side panel tab, a drawer over the conversation, and a marked turn inside the conversation. Not built side by side; reasoned from what each would show.
Chosen: an Ask tab beside Code, Preview and Terminal. Scout's model answers with the tools that only look, the same path as a question in the conversation, but the run is kept in the ledger as an aside: it can go while the work runs, it never joins the conversation, the thread's status or its limit, and the run never reads it. One aside at a time per thread, each allowed up to $0.25 of what's left of the thread's limit.
Rejected: a drawer, which covers the conversation the person is watching. A turn in the conversation, which is what Answer already does and which the next run would read back.
Evidence: evidence/proof/side-chat/.
Follow-up: while a run works, an aside spends beside it, so a thread can end up to one aside past its limit. The daily limit counts it once the ledger has it.

## 2026-12-16: A thread can be handed to another stack at any time, from a chip beside its tier

Area: interaction
Compared: (1) as before: a thread moved to another provider only when a free tier or plan ran out, or one message at a time with "@build on …"; (2) a model picker per seat in the box, as rivals have one model picker; (3) one chip that names who runs the thread and hands it to the person's own stack or a preset their connections allow.
Chosen: (3). Shoji runs a stack, not one model, so the choice is between stacks, named as the presets already are in Stack and in the limit's "Carry on with". The chip shows only when there's somewhere else to go, so a person with only Anthropic sees the box as before. The tier stays beside it and brings the thread back to the person's own stack. The pick is kept in the ledger, so a reopened thread keeps it, which the tier choice didn't do before either.
Rejected: (1) leaves the person stuck on a provider until it fails. (2) puts four pickers in a box that already holds a route chip and a tier, and a single seat is already covered by "@seat on model" and "Do this step again on".
Evidence: evidence/proof/handoff/ (before, menu, after, both themes); `src/thread/handoff.test.tsx`.
Follow-up: the plan seats from #127 (Claude Code, Codex) will show here as presets once both are merged.

## 2026-12-16: A long step clears its old tool results, on the provider's side where it can, rather than being summarised

Area: architecture
Compared: four ways to keep a long step's context in check: (1) nothing, as before, so each call pays for every file read so far and a local model's step fails once it outgrows its window; (2) Shoji trimming old tool results in the conversation it sends; (3) Anthropic's context editing (`clear_tool_uses_20250919`), which clears old tool results on Anthropic's side; (4) compaction, which has a model summarise the conversation.
Chosen: (3) for Anthropic and (2) for every other provider, in a copy it sends, with the cleared part only ever growing so the prompt stays cached. Anthropic's current models check that a conversation sent back is unchanged before reading their earlier thinking; a prompt Shoji trimmed itself would fail that check, and one cleared on Anthropic's side doesn't. The point is set for money first: under Haiku 5.5's higher price past 100K tokens, and otherwise at three quarters of the model's window, where clearing is about fitting, not price, since every clearing makes the cache be written again. The latest three results stay whole.
Rejected: (1), because it is how a step on Ollama hit "This step outgrew" and how a long Haiku step crossed into the dearer price. (4), because it spends a model call to save tokens and loses detail; Shoji's threads already start each run from the plan and notes, not the transcript, so the long part is always one step's tool loop.
Evidence: evidence/proof/context/ (a working step with its context and a clearing line, both themes); `runtime/test/context.test.ts`; `src/thread/context.test.tsx`; one live Haiku 5.5 call with a low trigger cleared 4 of 5 results, 5,304 tokens, and the model said it could read them again.
Follow-up: Ollama's point uses the 64K Shoji gives a model, not a smaller window a model reports. Other providers' windows aren't listed, so their steps aren't cleared.

## 2026-12-16: The price before Send is a range from the person's own runs, plus the most the limit allows

Area: content
Compared: three things to show beside Send: (1) the one number Home already showed, the median of recent tasks; (2) a range, the middle half of the person's past tasks most like this one by their words, falling back to recent ones; (3) a model's guess at the task's size.
Chosen: (2), followed by the most the thread's limit allows, which is always known and needs no history. A single number reads as a promise the next task won't keep; the middle half says how much tasks vary. Alike tasks are picked by shared words, at no cost; a quick change is read from quick changes, once there are enough. In a thread, a request for changes, a new plan, a review or a question is priced from past runs of that kind, up to what's left of the limit.
Rejected: (1), for the reason above. (3) would spend money to say what something costs.
Evidence: evidence/proof/price/ (Home and a thread, both themes); `src/stack/price.test.tsx`; `src/stack/tier.test.tsx`.
Follow-up: matching by words is rough; a task worded unlike the past falls back to recent ones, and the tooltip says which was used.

## 2026-12-16: Permission is three modes in Settings, Ask, Auto and Full access, and Auto asks before risky commands

Area: interaction
Compared: the rivals' four modes (supervised, auto-edits, auto, full), against what Shoji's threads can actually do. Every thread already works in its own copy of the project, so file edits never needed asking, which makes "supervised" and "auto-edits" the same thing here.
Chosen: three modes. Ask, the default and what Shoji did before. Auto: commands run, except ones a fixed list of patterns marks as reaching past the copy or hard to undo (sudo, deleting folders, git push or history rewrites, publishing, deploying, piping a download into a shell, ssh, system folders, reading secrets, scheduling), and MCP tools that change things still ask. Full access: nothing asks. One setting in Settings, under Tools and commands, carried on every run; the ask card says why Auto still asked.
Rejected: a per-edit "supervised" mode, which would ask about changes the person already reviews in Code before accepting. A per-thread picker in the composer, which would add a fifth control to Home's box for a choice most people make once. A model that judges each command, which would cost a call per command and could be talked round by the code it reads.
Evidence: evidence/proof/permissions/ (Settings at Auto and Full access, an Auto ask for git push, both themes); `runtime/test/risk.test.ts`, `runtime/test/ask.test.ts`, `src/settings/permission.test.tsx`.
Follow-up: the risky list is patterns on the command's words, so a command can slip past it (a script that pushes, an alias). The Settings text says Full access can reach past the copy; Auto's list should grow from what people report.

## 2026-12-16: Race for price runs every tier from Draft up to the one chosen, and stops entrants that can't win

Area: interaction
Compared: three ways to pick what a race runs: (1) a fixed pair, Draft against Balanced; (2) the person picks two or three stacks from a list; (3) every tier from Draft up to the one chosen in Home's Quality switch.
Chosen: (3). The tier the person already picks becomes the ceiling, so the race needs one chip and no new picker: at Balanced it races Draft and Balanced, at Max all three, and at Draft there's nothing cheaper to race, so no chip. Entrants run the full route without pausing after the plan, so they finish on equal terms. A race is decided once an entrant passes and every one still running has already spent more; Shoji stops those, since they can't win. The result is kept in the person's settings, with each tier's cost, so Receipts and the next race's hint read it.
Rejected: (1) ignores the switch the person already uses to say what a task is worth. (2) adds a picker for a choice the tiers already make, and a stack list Home doesn't have.
Evidence: evidence/proof/race/ (Home with Race on, running, decided, the winner, its receipt, both themes); `src/thread/race.test.tsx`.
Follow-up: the result lives in the app's settings, not the ledger, so it isn't in the CSV export and doesn't move to another computer. "Learns from it" is a hint on the chip for now; picking the tier automatically from past races is left for later.

## 2026-12-16: Design mode picks elements through a local proxy, not a second webview

Area: architecture
Compared: three ways to let a click on the previewed page reach Shoji, tried against a real Vite dev server: (1) script the iframe from Shoji's window, (2) show the page in a Tauri child webview with an injected script, (3) a proxy on 127.0.0.1 that adds a small picker script to the dev server's HTML and passes everything else through, websockets included.
Chosen: (3). The page stays in the iframe Preview already has, at every width, and the picker talks to Shoji with `postMessage`. The live test picked a button in Shoji's own rail, named the React component that drew it, and Vite's hot reload kept working through the proxy. The proxy only fronts `http://localhost` or `127.0.0.1`, binds 127.0.0.1 only, and runs only once the person presses Pick.
Rejected: (1) the dev server is another origin, so the browser forbids it. (2) child webviews are still marked unstable in Tauri 2, cover the app's own UI, and don't follow Preview's widths or scale.
Evidence: evidence/proof/design/ (Pick, picking, picked and sent, both themes); `src/thread/design.test.tsx`; proxy tests in `src-tauri/src/proxy.rs`.
Follow-up: a crop of the picked element isn't sent yet, and Preview has no tabs; both were in the 0.7 item's text and are left for later. HTTPS dev servers aren't proxied, so Pick is off for them.

## 2026-12-16: Rewind is "Edit from here" on a message, backed by a git checkpoint at each turn

Area: interaction
Compared: where rewinding lives and what it keeps. (1) A list of checkpoints in the thread's menu, as Claude Code's /rewind does. (2) "Edit from here" on each of the person's messages, as T3 Code and Claude's apps do, which undoes nothing until the edit is sent. (3) Copying the whole project at each turn, against a git commit of its tracked and new files.
Chosen: (2) with git commits. The person edits what they said where they said it, and Cancel leaves everything as it was. A checkpoint is a commit under `refs/shoji/checkpoints/`, written through an index of its own, so the branch, the history and the person's staged files don't move. Rewound turns leave the conversation but their calls stay in the ledger, so Receipts and the thread's limit still count what they spent.
Rejected: (1), a second place to look for the same thing. (3), slow on large projects and heavy on disk. Rewinding past a commit, which would rewrite the branch's history.
Evidence: `src-tauri/src/checkpoint.rs`'s test puts back a changed, a deleted and a new file and leaves ignored packages alone; screens in `evidence/proof/rewind/`.
Follow-up: there's no undo of a rewind itself. The first message (the task) can't be edited from here.

## 2026-12-16: Code shows four views of a thread's changes, and only the uncommitted one can be changed

Area: interaction
Compared: (1) one view, what isn't committed, as before; (2) a choice in Code between what isn't committed, the last turn, the whole branch and one commit, as rivals offer; (3) the same choice with each view able to keep and revert files.
Chosen: (2). The last turn is read from the checkpoint Rewind takes when a run starts, so this stacks on Rewind; the branch is read from where git says it was made, so later work on the project's own branch doesn't show; a commit is picked from a menu of the branch's commits. Keep, Revert and Edit only appear on what isn't committed, which is the only work they act on. The choice only shows once a thread has a turn with a checkpoint or a commit, so a first run's Code looks as before. Once the copy is put away after a commit, the branch and its commits are still read from the project.
Rejected: (1), because after a few turns or a commit the person can't see what one turn did. (3), because keeping or reverting a file in a past commit isn't a change to the work in front of them and would read as one.
Evidence: evidence/proof/diffs/ (each view, both themes); `src/code/scopes.test.tsx`; `src-tauri/src/scopes.rs` and ledger tests.
Follow-up: "Last turn" means the last turn that built (a task, changes or a build), so a question in between doesn't empty it.

## 2026-12-16: After Push, Shoji follows the pull request, and a fix or a merge waits for the person's press

Area: interaction
Compared: three ways to act on a failed check or a reviewer's comment: (1) fix it at once and push, as Claude's own desktop app and Orca do; (2) fix it at once and wait for the person to push; (3) say so in the thread and with a notification, and fix it when the person presses Fix it. Two ways to reach GitHub: a token Shoji keeps, or the person's own `gh`.
Chosen: (3), through `gh`. `CLAUDE.md` rules out anything that spends while the person is away, and a fix spends, so the thread follows the pull request (reads only) and the person starts each fix. Commit and push sends the fix to the same pull request in one press, and Merge waits for passing checks. `gh` keeps Shoji free of another secret and reads the same project the person's git does.
Rejected: (1) and (2), which spend unattended. A Shoji-held GitHub token, which is one more secret to keep for something `gh` already does.
Evidence: `src-tauri/src/pr.rs` read the real PR #127 live (its checks, Vercel's bot comment left out) and a real failed job's log; screens in `evidence/proof/watch-pr/`.
Follow-up: the comments themselves aren't shown in the thread yet, only counted; the pull request's page opens from its number. GitLab and Bitbucket aren't followed.

## 2026-12-16: A step can run on the person's own Claude Code or Codex, on the plan they already pay for

Area: architecture
Compared: three ways to put a subscription to work, checked against each provider's terms on 2026-12-16. (1) Shoji signs in to the subscription itself. (2) Shoji runs the person's own, unmodified Claude Code or Codex, signed in by them, and reads its output. (3) The same for Gemini CLI.
Chosen: (2), as Stack seats named "Claude Code" and "Codex", with presets "On my Claude plan" and "On my ChatGPT plan with Codex". Anthropic's legal page allows "an end user signing in to the unmodified Claude Code binary with their own Claude subscription" where another product runs it, so long as the product never pays for or passes on the usage and doesn't use the Claude Code name as its own feature's name. OpenAI allows Codex on a ChatGPT sign-in on the person's computer. This replaces, for these two programs only, the rejection in the 2026-11-10 entry: Shoji still never signs in to a Claude or Gemini subscription itself.
Rejected: (1), which both providers' terms forbid in third-party apps. (3), because Google says other software using Gemini CLI's sign-in breaks its terms; Gemini stays on an API key.
Evidence: the rival sweep doc (https://claude.ai/artifact/ESLF2iZdMdwbkoQ23oAbvA); code.claude.com/docs/en/legal-and-compliance; the real Claude Code 2.1.348 and Codex 0.178.0 run signed out with Shoji's flags; a whole task run end to end against a stand-in Claude Code (#127).
Follow-up: the first real signed-in run is on the owner's Max plan. Watch Anthropic's page for changes to this allowance.

## 2026-12-15: Shoji 0.7 is Wave 1 of the rival sweep, all eleven items

Area: scope
Compared: three scopes for 0.7 from the rival sweep (https://claude.ai/artifact/ESLF2iZdMdwbkoQ23oAbvA): A, all of Wave 1; B, the money items first; C, the phone view first.
Chosen: A, on a decision card: plans as seats, watch the PR after Push, rewind, a browser pane with Design mode, race for price, permission modes, price before you send, a context bar with compaction, diff scopes, switching model mid-thread, and a side chat. One pull request each, nothing merged without the owner's word.
Rejected: B and C, which ship less of what the rivals have. The phone view, a `shoji` command, an MCP server and the rest are Wave 2 (0.8). Cloud agents, share links and image generation are skipped.
Evidence: the sweep doc's 46-row gap matrix.

## 2026-12-15: Shoji is to be the all-in-one harness, with every feature its rivals have, at a lower price

Area: scope
Compared: nothing side by side. The owner restated the positioning in the project chat.
Chosen: "the harness to rule them all": every feature of T3 Code and the other leading harnesses, with the emphasis on saving money, intuitive, polished and tested. "Shoji is the all in one, one for all." A redesign, polish, more design or motion, and new or changed features are all open to get there.
Rejected: being one option among several, which exist only because no one harness does it all.
Evidence: none yet. The competitor analysis runs in its own thread and will add its own entry.
Follow-up: BRIEF.md's bet is restated from this. The rivals named besides T3 Code ("Orca", "Rex", "the goad/ram one") are open until the analysis identifies them. The "out of the first release" list of 2026-10-30 is open again.

## 2026-12-10: Motion and polish are judged by a council of five reviewers, then one overseer

Area: interaction
Compared: six council rounds on the app's real screens, stills and slowed motion strips in both themes. Five independent reviewers scored seven sections each round, then conferred. [Council page](https://claude.ai/artifact/LsKFfkLrhcGfHf8sbh3tHE).
Chosen: the owner's rules: rounds until the average reaches 7.5 of 10, no more than six or seven rounds, then one overseer on Fable 5.2 at high effort. The average went from 5.1 to 7.57 by round 6, and the overseer gave 7.61. Merged as #125 on the owner's word.
Rejected: the items each round voted "later" or "no" are on the council page.
Evidence: the council page. The scores are model judgements, not use.
Follow-up: on main, not released. The overseer's next moves: shared left edges in the conversation and Code pane, money columns, toast rescue. Board artboards other than Agents and Settings hold older captures.

## 2026-12-02: 0.6 is "Works the first time", and a `shoji` terminal command leads the next release

Area: scope
Compared: four directions: works the first time, a `shoji` terminal command, after the push (watching pull request checks and review comments), and a public, repeatable benchmark behind the 55% claim.
Chosen: works the first time as a small release, with the terminal command as the next headline. The owner: "lets go with your recommended". Built in #124: test the stack before the first task, and report a problem.
Rejected: after the push and the public benchmark were not picked for now. No reason recorded.
Evidence: a first-run walk of the real app on a free Gemini key, which found and fixed four faults before merging. Not walked: macOS and Windows builds, OpenRouter, Ollama, LM Studio, ChatGPT sign-in.

## 2026-11-26: The cost stays in the app, out of commits and pull requests

Area: content
Compared: 0.5.1, which put the cost in commits and at the foot of pull request bodies, against none.
Chosen: commits drop the cost trailer by default and pull request bodies end with "Made with Shoji". The setting "Cost in commits and pull requests" turns it back on. #122.
Rejected: cost in commits and pull requests by default. The owner wants it only in the app.

## 2026-11-25: Download links go straight to the installers

Area: content
Compared: the site sending people to GitHub's release page, whose notes sent them back to the site, against direct links to each installer.
Chosen: direct links on the site and in the README, with "All downloads" leading to GitHub. Release notes point to the installers under Assets, never to the site. #120.
Rejected: the loop between site and GitHub, which the first outside user ran into.

## 2026-11-25: "Lead decides" is a route the person picks, never the default

Area: architecture
Compared: a spike on six tasks run on free models and repriced to Anthropic over five: fixed routing 56% cheaper than Opus alone, a lead on a Haiku-class model 55%, a lead on an Opus-class model 47%. [Verdict](https://claude.ai/artifact/SAZfNkiqGYCmmaXLiVebsS).
Chosen: a lead on the Scout model calls the seats as tools, only when the person picks the route. Check and review always run. Built in #115.
Rejected: a lead as the default, which risks the routing saving. A lead on an Opus-class model, which saved least.
Follow-up: not yet run live on a paid model.

## 2026-11-24: The message box stays open in every state ("Say anything")

Area: interaction
Compared: six directions in a [doc with mockups](https://claude.ai/artifact/U5JPDmgpZMV6f8eXG775Fv): open doors, one box that routes, seats on call, a conductor, a living plan, mode chips.
Chosen: open doors, one box that routes and seats on call as one release, then the conductor after a spike, then the living plan. The owner: "the 3, then the spike, then so on". Enter steers the working step and Alt+Enter queues. A big task from Home starts at once. Work continues in the same thread after a commit. #115.
Rejected: mode chips, which put buttons back in the box. The staged, button-driven flow, which the owner found rigid next to T3 Code, Codex, Claude Code, Antigravity and Cursor.
Follow-up: routing a message uses word rules and a chip the person can flip, with no model call and no per-route estimate.

## 2026-11-24: 0.4 is "Runs on what you have"

Area: scope
Compared: runs on what you have, easy to get (Intel Macs, Homebrew and Scoop), finish the loop after a push, and Shoji as an MCP server.
Chosen: runs on what you have, with Intel Macs, Homebrew and Scoop. When a free limit runs out, Shoji asks each time rather than switching by itself. Show HN held until after 0.4. #114.
Rejected: finish the loop and the MCP server, for later.

## 2026-11-12: 0.3 is "Start at $0"

Area: scope
Compared: start at $0, receipts that travel, finish the loop after a push, and easy to get and trust.
Chosen: start at $0: free and local presets, a Gemini key with a warning that its free tier trains Google's models, a practice project and a $1 daily limit to start. Plus the receipt in pull request bodies and sharing a receipt as an image. #99.
Rejected: the rest, for later. A first "Draft" task on Haiku was dropped while building, as a poor first task.

## 2026-11-10: More providers, by API key, local models and Sign in with ChatGPT

Area: architecture
Compared: each provider's rules for signing in with a subscription from a third-party app, checked 2026-11-10. [Plan](https://claude.ai/artifact/VTh9Eprvmyo9KZ7S8fuGKq).
Chosen: a provider layer, then Ollama, Sign in with ChatGPT and OpenAI keys, OpenRouter, and later a Gemini key. Released as 0.2 (#93, #95 to #98).
Rejected: signing in with a Claude or Gemini subscription, which their terms forbid in third-party apps.
Replaces: 2026-10-29, "Anthropic only for now".

## 2026-11-10: From the T3 Code comparison, build Look review, one Welcome page and a council pass on Shoji's own screens

Area: scope
Compared: eight ranked picks from a [teardown of T3 Code](https://claude.ai/artifact/91bVkhNsHGgRJ7HGFLcubU).
Chosen: picks 1 to 3. The owner: "go with your picks". #94.
Rejected: none. Picks 4 to 8 waited; the receipt in pull requests and the package managers later shipped in 0.3 and 0.4. Phone and remote: not now.

## 2026-11-02: Keep the name Shoji

Area: brand
Compared: Shoji against Kumiko, Kumiwaku, Ranmado, Hikite, Tategu and a coined word, after a desk [trademark search](https://claude.ai/artifact/3KKEZXmseT4PrEcjCE17g9) on 2026-11-01: high risk to register, medium risk to use.
Chosen: Shoji.
Rejected: the other names. No reason is recorded per name. Kumiko's main domains were taken.
Follow-up: no trademark filing. Reopen only if a real conflict arrives, such as a cease-and-desist.

## 2026-11-01: Shoji is free, with room for paid features later

Area: scope
Compared: not recorded as options. On 2026-10-28 the owner said it would most likely be free and must be useful to the owner too.
Chosen: free. Terax, the nearest rival then, is free and open source too, so Shoji competes on what it does, not on price.
Rejected: charging now.

## 2026-10-31: The Update idea stays manual: Watch, Trial, Adopt

Area: scope
Compared: automatic background trials and recommendations, against the manual pieces already built: Watching in Stack, trials only on Run trial under a cap, saved stack versions, and a downloaded model list.
Chosen: manual, "even when model support expands". Free nudges are fine, since they spend nothing: the "Worth a trial" strip and a New tag (the owner: "Sure"). #68.
Rejected: automatic, "probably not a great idea". Background trials would spend while the person is away.

## 2026-10-31: Zone and the Shoji board replace the prototype as the visual reference

Area: brand
Compared: the shipped app against the prototype. The owner liked some of the drift, the bento square edges with softer rounded controls, but not the inconsistency.
Chosen: the [Zone design system](https://claude.ai/artifact/SLqCMkNxsJ3gPiBLvZ2rSx), written from the code, and the [Shoji board](https://claude.ai/artifact/QmS9N3LtJjXorvwgz7LE6D) of the shipped screens. A UI change starts on the board or updates it in the same pull request. #66.
Rejected: the prototype as the reference. It is retired.

## 2026-10-31: Code, Preview and Terminal open in one side pane beside the conversation

Area: layout
Compared: separate Conversation, Code, Preview and Terminal tabs, against one pane beside the conversation.
Chosen: one side pane toggled from the thread's top right, which opens by itself on a file edit or a page look, and a message box that is always there with Stop inside it. #64, #67.
Rejected: separate tabs, which the owner found unintuitive.

## 2026-10-31: A Light theme (paper) beside the dark default

Area: brand
Compared: item M7 on the [UX audit](https://claude.ai/artifact/Wf57ugQtfzWERmbE3ydKci).
Chosen: Light added, Dark stays the default, and faint lines come from `--ink-rgb` so both themes turn over. The owner: "go ahead". #83.
Rejected: none recorded.

## 2026-10-31: Threads run in their own git worktrees, several at once

Area: architecture
Compared: the options on a decision card. The others are not recorded.
Chosen: "Worktrees, several at once". #43.

## 2026-10-30: No release until Shoji competes and is polished on all fronts

Area: release
Compared: an early beta from v1, against waiting.
Chosen: release when "all main features, styling, and everything should be polished and finished on all fronts". "It should be competition upon release." No code signing yet. Shoji may download an updated model list (names and prices), a download only that sends no usage data. No `v*` tag without the owner.
Rejected: an early, thin beta release.
Follow-up: v0.1.0 was published on 2026-11-03.

## 2026-10-30: Bento structure with lifted controls, outcome colours and plain labels

Area: brand
Compared: the prototype's tiny monospace labels and numbered step marks, against what the shipped app had moved to.
Chosen: bento sectioning on hairlines with lightly rounded, lifted controls (#27). Green and a softer red mark outcomes on small marks and short words, and the Windows Close button keeps the system's red (#26). Steps are marked by a check, the running light or an open ring. Labels are plain sentence-case type at about 12 px (#10, #21).
Rejected: circled numbers on steps. 9.5 px monospace uppercase labels, "flashy" and "AI".

## 2026-10-29: Checking the plan first is optional and on by default

Area: interaction
Compared: the options on a decision card, after a first-time tester wanted to approve the plan before building.
Chosen: "Optional, on by default": a "Check the plan first" switch beside Start, remembered in Settings. #25.

## 2026-10-29: Receipts' savings estimate stands as conservative

Area: data
Compared: the one-model estimate against the spike's real Opus runs: 49.6% saving estimated, 55.2% measured, 11% under. #16.
Chosen: accept it as conservative. Don't calibrate it unless the owner asks.

## 2026-10-29: Calmer thread, and "Ready to accept"

Area: content
Compared: the first build's thread against the owner's notes after the M1 gate.
Chosen: "Ready to accept", the approval wording the owner suggested. Larger text, more spacing and simple labels, after Antigravity's philosophy without copying it. #10.
Rejected: "Ready for review", redundant once the automated review has approved. Small conversation text and monospace labels that read as "AI".

## 2026-10-29: Anthropic only for now

Area: architecture
Compared: Anthropic only, against more providers before the beta.
Chosen: "Anthropic only for now", and "we plan to add extensive model compatibility later on". Code keeps a provider seam.
Replaced by: 2026-11-10, more providers.

## 2026-10-29: Routing passes: Opus 5.5 plans, Sonnet 5.5 builds, Haiku 5.5 scouts and reviews

Area: architecture
Compared: three arms on six real commits of a Tauri and React repo: Opus 5.5 for every role, Opus 5.5 at low effort, and routed. The owner reviewed the diffs blind.
Chosen: routed as the default stack. Accepted on 6 of 6, the same as Opus alone, at $0.119 per accepted task against $0.266 (55% less).
Rejected: Opus at low effort as the default. It was accepted on 5 of 6 and was 15% cheaper per accepted task, though it ranked best on quality. It suits an optional Stack setting.
Evidence: `evidence/measurements/2026-10-29-routing-spike.md`, `src/receipts/fixtures/spike.json`.
Follow-up: six tasks, one run each. Fix minutes were not recorded. The review seat was later checked against planted bugs (`pnpm review-check`).

## 2026-10-28: Spike first, macOS first, Tauri, open source

Area: architecture
Compared: the open decisions in the [MVP spec](https://claude.ai/artifact/Qrk8jDyXhC1QbVmTV7fsd5).
Chosen: all five recommendations. The routing spike gates the build. macOS first, with Windows from day one. Tauri 2 and React. Open source under MIT. Claude builds it.
Rejected: Electron. No reason recorded beyond the spec's recommendation.

## 2026-10-28: The line is "The right model for every step."

Area: brand
Compared: "Build with AI. Keep what you accept." against the new line.
Chosen: "The right model for every step." The owner: "Go ahead". The long form adds "and every step in view".
Rejected: the old line. In feedback the owner shared, it felt unnatural and missed what sets Shoji apart.

## 2026-10-28: The name is Shoji, and the mark is two sliding panels with a red seal

Area: brand
Compared: about thirty names over three rounds, listed on the [identity page](https://claude.ai/artifact/1QwVkZ7q2JC7fsH9EAPtvB), and logo options A, B and C.
Chosen: Shoji, the translucent paper screen. Logo C: two grey panels overlapping, the overlap one tone deeper, and a small red seal on the front panel. Zone stays the name of the design system. Inside the app the mark is drawn without its seal, so red keeps one meaning.
Rejected: Safelight (too close to Safelite auto glass), Darkslide (unappealing), Zone (generic, and an AI coding tool called Zone exists). Taken in AI or dev tools: Latent, Fixer, Jig, Kiln, Sumi, Fresnel, Vesper, Zonal, Andon, Yugen, Yohaku. Set aside: Lampblack, Kerf, Stillroom, Groundglass, Gaffer, Teinei, Kodawari, Urushi, Kanso, Lagom. Logo A (one panel and a seal) and B (the seal after the word).
Follow-up: never add lattice lines, colour the panels, or move the seal.

## 2026-10-28: The look is Zone: a matte, monochrome darkroom with one red light, in a familiar harness layout

Area: brand
Compared: five rounds of directions, materials, moving fields and structures (pages deleted), then a clickable [prototype](https://claude.ai/artifact/4xpofkiwcNHjjhAjh6qfF9) over ten more rounds. DIRECTION.md lists each round.
Chosen: Zone. Frosted glass, matte, a white field, a safelight splash. Solid title bar, rail and sidebars, frosted surfaces where you read, clear glass over the main stage. A hairline grid frame with bento. Code current at main frost 23 as the default field, the owner's own settings. Light rounding.
Rejected: Umbra ("everything gets lost"), Aperture ("very AI", lacking visual intention and soul), Yield ("muddy"), Kiln (no comment). Calibre and Folio in round 2. Brushed and carbon materials, heavy glass and the ion splash in round 3. Unfamiliar structures in round 5.
Follow-up: every effect, motion and accent gets a Settings control and can be turned off.
