# Does using the app help Review? (2026-12-26)

Haiku 5.5 on the Review step, live, on small web projects made for this, each run started from "Review again" with the change already made. "Before" is 0.7.1's Review, which sees the pages before and after. "Now" can also use the app.

| The change | Runs each | Before | Now |
| --- | --- | --- | --- |
| Eight changes, three right and five wrong, where the fault can be read in the diff | 3 | right 24 of 24 | right 24 of 24 |
| Four wrong changes where the fault sits in code the diff doesn't show | 5 | approved 8 of 20 | approved 0 of 20 |

The four faults the diff doesn't show:

- a button whose colour is fixed elsewhere, so the new accent never reaches it: before approved 0 of 5
- a list whose own style overrides `hidden`, so filtering hides nothing: before approved 0 of 5
- a list that's redrawn from an array when focus moves, so an added item vanishes: before approved 4 of 5
- a layer that lies over the new button, so pressing it does nothing: before approved 4 of 5

The first wording of the prompt approved 1 of 20 of these, after stopping halfway through a dialog. The wording was changed to say "to the end", and all 20 were run again; those are the numbers above. The three right changes were approved 9 of 9 with it.

**On Claude Code.** A seat there has no tools of Shoji's, so it writes what it wants done and is asked again. Run with Haiku on a key through the same prompts, not through Claude Code itself: the four faults were approved 0 of 12, and two right changes were approved 5 of 6. The sixth got a look of 7 out of 10, which sends a change back. In a first try 5 of 12 reviews judged the code without trying anything, so one that approves without having seen the change is now told to try it first.

**Cost.** Mean of the 44 runs: $0.0011 a review now, $0.0006 before. The most one cost was $0.0021. These projects are tiny; a real one has a larger diff and pictures of the same size.

**A real Windows window.** On GitHub's Windows machine, with a small Tauri app that allows only one copy of itself: its window was opened with an installed copy running, seen, and its button pressed, also when minimised, moved off the screen, or never shown. Under its own name it was refused by the running copy, as expected.

Shoji's own code (`runtime/src/desktop.ts`) then did the whole of it there: built and opened the app in 15.5 s with its libraries already built, pressed the button and read it as on, pressed it again and read it as off, and closed in 0.7 s. The installed copy kept running, no process or data was left, and its Cargo.toml was as before. A script chose the steps, not a model.

GitHub's machine runs everything as administrator, where WebView2 takes the connection setting only from a machine policy, so that run set one. A separate run as an ordinary user opened the port with the setting Shoji uses and no policy.

Not measured: larger projects, other models, how often it helps on real changes, and a model using a real desktop window.
