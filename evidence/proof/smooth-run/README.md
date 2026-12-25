# Running a task, smoothly (2026-12-25)

Sample data throughout. `app-*` are the real Linux app on a small practice project with every step on Haiku 5.5. The rest are the app's own screens in a page with a fake bridge.

- `tests-live-*`: Terminal opens beside the conversation while the tests run, and prints as they print.
- `ask-*`: a command that still asks, with Stop asking on it.
- `failed-before-*`: a test that failed before the work and fails the same way after.
- `tabs-hover`: the open tab, and one under the pointer.
- `app-question-answered`: "perftect. what can i run on my compuetr to test this?" answered as a question on a thread that was ready to accept. The typing mistakes are part of the check.
- `app-run-the-tests`: "try the testing once more" runs the tests and calls no model.

In the first of those two, the run log's heading sits under its output. That was fixed afterwards, and `failed-before-*` shows it fixed.

## Windows and links inside a project's packages

Run on GitHub's Windows runner with a temporary workflow, [run 51736324982](https://github.com/FLX-2/shoji/actions/runs/51736324982). A program built around `src-tauri/src/redirection.rs` was started by a parent with Windows' Redirection Guard on, as an installer starts the app at the end:

```
pid 9368 guard 1 opened-again true
pid 9752 guard 0 opened-again false
```

The first copy inherits the guard and opens itself again through Explorer. The second is free of it and does not open a third. Shoji's own installer was not run.
