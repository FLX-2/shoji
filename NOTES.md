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

## 2026-12-16: Hand a thread to another stack at any time (0.7, item 10)

Repeated: nothing in this thread.
Generic: nothing; the chip and menu reuse the route chip's.
Missed: the render caught a bug the tests didn't: a menu opened from the message box dropped its first pick when the box had been written in, because going to the menu, drawn outside the box, closed the box and the pick landed while it opened again. It hit the route menu too. Fixed in the box, with a test that fails without the fix. Also, a thread's tier choice was never kept in the ledger, so a reopened thread lost it; both choices are kept now.
Too much: nothing.
Asked for: nothing; the item came from the rivals sweep.

## 2026-12-15: Move Shoji onto the Product Kit

Repeated: nothing in this thread.
Generic: nothing on screen changed.
Missed:
- The kit starts from an idea. Shoji joined it at 0.6, seven weeks and about 125 pull requests in, so the brief, direction and ledger were written after the fact from the project's notes, pull requests and pages. Its entries carry the date of each call, not the date they were written.
- The pages for design rounds 1 to 5 and the spike's plan were deleted on 2026-10-31. The direction's early rounds rest on notes, with no pictures in `evidence/options/`. The spike's results file survived in the project's shared folder and is copied to `evidence/measurements/`.
- The proof script assumes a product served at a URL. Shoji is a desktop app whose screens render in a page only with a fake bridge, so `proof/` is copied but not wired: no config, no `proof` script, no Playwright or axe-core dependency added.
Too much: nothing yet.
Asked for: the owner asked whether the project could be moved onto the kit at all. The kit has no path for a product that already exists.
