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

## 2026-12-16: Run one task on several tiers and keep the cheapest that passes

Repeated: nothing in this thread.
Generic: nothing.
Missed: the tests passed while a stopped entrant told the person "You stopped this thread", though Shoji had stopped it. Only the render showed it; the thread now says Shoji stopped it and why. The render also showed two threads with the same title side by side in the list, so the list now names each raced thread's tier.
Too much: the render rig's fake ledger already held threads 1 to 6, so the race's new threads took the same ids and read the wrong threads; the rig now offsets them.
Asked for: nothing.

## 2026-12-15: Move Shoji onto the Product Kit

Repeated: nothing in this thread.
Generic: nothing on screen changed.
Missed:
- The kit starts from an idea. Shoji joined it at 0.6, seven weeks and about 125 pull requests in, so the brief, direction and ledger were written after the fact from the project's notes, pull requests and pages. Its entries carry the date of each call, not the date they were written.
- The pages for design rounds 1 to 5 and the spike's plan were deleted on 2026-10-31. The direction's early rounds rest on notes, with no pictures in `evidence/options/`. The spike's results file survived in the project's shared folder and is copied to `evidence/measurements/`.
- The proof script assumes a product served at a URL. Shoji is a desktop app whose screens render in a page only with a fake bridge, so `proof/` is copied but not wired: no config, no `proof` script, no Playwright or axe-core dependency added.
Too much: nothing yet.
Asked for: the owner asked whether the project could be moved onto the kit at all. The kit has no path for a product that already exists.
