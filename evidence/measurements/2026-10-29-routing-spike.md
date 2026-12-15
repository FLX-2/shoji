<!-- Copied on 2026-12-15 from the spike's results file in the project's shared folder (spike/results/results.md). The spike's plan page was deleted on 2026-10-31. Edits: the owner's name and account details removed, file pointers updated. The numbers are unchanged. -->

# Shoji routing spike: results (2026-10-28, verdict 2026-10-29)

Repo FLX-2/Axon, 6 real commits replayed from their parent, 3 arms each, 18 runs.
Total spent: $3.54 of a $4.50 hard stop, smoke test included.

All 18 runs built and added no new type errors. Every reviewer approved on the first
pass, so no fix rounds ran.

| Task | Opus (medium) | Opus low | Routed | Routed saving | Opus-low saving |
|---|---|---|---|---|---|
| t1 scroll reset (small) | $0.128 | $0.126 | $0.096 | 25% | 1% |
| t2 folder icon (tiny) | $0.215 | $0.133 | $0.075 | 65% | 38% |
| t3 title bar buttons (tiny) | $0.152 | $0.085 | $0.047 | 69% | 44% |
| t4 progress bar (small) | $0.286 | $0.218 | $0.143 | 50% | 24% |
| t5 loading screen (medium) | $0.442 | $0.254 | $0.182 | 59% | 43% |
| t6 UI polish (medium) | $0.372 | $0.311 | $0.172 | 54% | 16% |
| **Total** | **$1.594** | **$1.126** | **$0.715** | **55%** | **29%** |

Routed is 37% cheaper than Opus low. In the routed arm, the Opus planner is 55-85% of the
cost; the Haiku scout and reviewer together cost under a cent per task.

## Pass bar
- At least 30% cheaper per accepted task: routed passes on 5 of 6 tasks and 55% overall (t1 misses at 25%). Opus low misses overall (29%).
- Same acceptance: pending the owner's blind review.
- No extra fixing time: pending the same review (fix minutes per candidate).

## Caveats
- The Haiku reviewer approved everything, as did the Opus reviewers. The review step was never tested against a bad diff.
- Small sample: 6 tasks, one run each. Costs are cents, so noise per task is large.

The run files (results.json, ledger.json, run.log, and a diff, transcript and result per task and arm) are in the project's shared folder under spike/results/, not in this repo.

## Blind review and verdict (2026-10-29)

The owner's merge verdicts (from the blind review page) and quality rankings (partly with ChatGPT's help), unblinded:

| Task | Verdict (all arms unless noted) | 1st | 2nd | 3rd |
|---|---|---|---|---|
| t1 scroll reset | merge as is | Opus low | Routed | Opus |
| t2 folder icon | small fix | Opus | Routed | Opus low |
| t3 title bar | merge as is | Opus low | Opus | Routed |
| t4 progress bar | small fix | Opus low | Routed | Opus |
| t5 loading screen | small fix | Opus low | Opus | Routed |
| t6 UI polish | small fix; Opus low rejected | Routed | Opus | Opus low |

| Arm | Accepted | Avg rank | Cost per accepted task | vs Opus |
|---|---|---|---|---|
| Opus (medium) | 6/6 | 2.17 | $0.266 | baseline |
| Opus low | 5/6 | 1.67 | $0.225 | -15% |
| Routed | 6/6 | 2.17 | $0.119 | -55% |

**Verdict: routing passes the bar.** 55% cheaper per accepted task, the same acceptance as full Opus on every task, and the same merge verdict on every task, so no sign of extra fixing (fix minutes were not recorded).
Opus low ranked best on quality but had the only rejection and saved just 15% per accepted task, so it misses the bar. It is still worth offering as a cheaper option in the Stack, not the default.
Limits: 6 tasks, one run each, rankings described as marginal.
