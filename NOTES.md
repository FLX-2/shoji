# Field notes: Shoji

Running notes from this product, newest first. A thread adds an entry in the same pull request as its work. Keep it to what happened. When the product ships or pauses, the three to five lines that matter go to the product kit's NOTES.md.

```
## YYYY-MM-DD: <the outcome this thread worked on>

Repeated: <where the owner or a thread had to say something twice>
Generic: <where output looked like it could belong to any product, and what fixed it>
Missed: <what the proof tooling or a method did not catch, and how it was found>
Too much: <a step or a file that cost more than it returned>
Asked for: <what the owner had to ask for that the kit should have offered>
```

---

## 2026-12-16: Rewind and checkpoints

Repeated: nothing.
Generic: nothing.
Missed:
- The render rig showed none of the new links. The cause was the rig, not the app: the old Vite server was still running because its process name didn't match the stop command, and served files from another branch. The rig's notes now name the process to stop.
- Dropping rewound turns would have lowered what the thread counts as spent, letting it spend past its limit. Writing the money test first caught it; the rewound cost is now kept on the thread.
- A link added under a message pushed the conversation down by the column's gap; only a screenshot showed it. It now takes no room.
Too much: nothing.
Asked for: nothing.

---

## 2026-12-16: Diff scopes in Code (0.7, item 9)

Repeated: nothing in this thread.
Generic: nothing came out generic; the bar reuses Preview's toolbar and the seg tray.
Missed: a thread's copy is put away after a commit, so a view that read only the copy would have shown nothing for the case it exists for. Found while reading how threads are committed, before the render; the views fall back to the project, where the branch is.
Too much: nothing.
Asked for: nothing; the item came from the rivals sweep. It builds on Rewind's checkpoints, so this pull request stacks on that one.

## 2026-12-15: Move Shoji onto the Product Kit

Repeated: nothing in this thread.
Generic: nothing on screen changed.
Missed:
- The kit starts from an idea. Shoji joined it at 0.6, seven weeks and about 125 pull requests in, so the brief, direction and ledger were written after the fact from the project's notes, pull requests and pages. Its entries carry the date of each call, not the date they were written.
- The pages for design rounds 1 to 5 and the spike's plan were deleted on 2026-10-31. The direction's early rounds rest on notes, with no pictures in `evidence/options/`. The spike's results file survived in the project's shared folder and is copied to `evidence/measurements/`.
- The proof script assumes a product served at a URL. Shoji is a desktop app whose screens render in a page only with a fake bridge, so `proof/` is copied but not wired: no config, no `proof` script, no Playwright or axe-core dependency added.
Too much: nothing yet.
Asked for: the owner asked whether the project could be moved onto the kit at all. The kit has no path for a product that already exists.
