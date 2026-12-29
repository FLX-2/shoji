# Claude Code's rules on Windows, 2026-12-29

One Build step with the real Claude Code 2.1.358, installed with npm on GitHub's Windows machine and started through its `claude.cmd`, against a stand-in model that asks for four things. It called no model. Allowed: `npm test` and `node -e "console.log(1+(2*3))"`. Private: `.env`.

| Asked for | 1.0.0, rules as arguments | 1.0.1, rules in a file | 1.0.1, from a folder with a space |
| --- | --- | --- | --- |
| The step | stopped: `unknown option '-e'` | finished | finished |
| The allowed `node -e` | never reached | ran | ran |
| `npm test` | never reached | ran | ran |
| Another `node -e`, not allowed | never reached | refused | refused |
| Reading `.env` | never reached | refused | refused |

On Linux 1.0.0 finished the step, but refused the allowed `node -e`, because its brackets were taken out of the rule. 1.0.1 ran it.

Run: https://github.com/FLX-2/shoji/actions/runs/52486184600. The workflow and script were temporary and are in the pull request's first commit. Not checked: a Claude plan.
