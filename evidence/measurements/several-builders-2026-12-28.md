# Does a plan build faster with several builders? (2026-12-28)

Three tasks on a small Node project made for this, each with three or four modules, a command for each, tests and a README. Each task was planned once, on Opus 5.6, with the planner allowed to split it. The same approved plan was then built both ways, live, on the default stack: Sonnet 5.6 builds, Haiku 5.5 reviews. "Several" gave the plan's parts to three builders at the same time, with a part marked light on Haiku. Time and cost run from the start of Build to the end of Review, and leave the plan out.

| Task | One builder | Several |
| --- | --- | --- |
| Reports: CSV, summary, invoice | 48.7 s, $0.120 | 44.0 s, $0.165 |
| Reports, again | 48.8 s, $0.101 | 30.5 s, $0.119 |
| Emails: template, HTML to text, emails | 65.9 s, $0.150 | 51.3 s, $0.134 |
| Emails, again | 70.0 s, $0.137 | 50.6 s, $0.137 |
| Back office: stock, discounts, customers, page | 97.0 s, $0.222 | 79.4 s, $0.296 |
| All five | 330.4 s, $0.729 | 255.8 s, $0.852 |

Several builders took 23% less time and cost 17% more. All ten builds passed the project's checks the first time, were approved by Review the first time, and passed a set of tests written before the runs that no builder saw (9, 8 and 10 of them). So the test shows no difference in quality, and is too small to rule one out.

Why it isn't three times as fast: each builder reads the project for itself, the largest part sets the pace, and the review is the same length either way. Why it costs more: that reading is paid for three times. Parts on Haiku gave most of it back on the emails task.

The first run of Reports with several builders cost more because a builder that needed nothing wrote "NEEDS: none", and Shoji sent one more builder to see to it. That is fixed; the run is left in the numbers.

The planner left a one-line task (a command that counts orders) to one builder.

In the real app on Linux, with Haiku on every step, "Split it between several builders" sent to a finished plan gave a plan in four parts. The four built it at once, one fix followed the checks and one the review, and the thread was ready for $0.029 in all.

Cost of the test: $2.07 for the plans and builds. Not measured: larger projects, other providers, tasks where the plan's signatures turn out wrong, and Claude Code or Codex, which always get the whole plan.
