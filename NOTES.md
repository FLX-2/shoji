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

## 2026-12-30: Every menu highlights its pick

Repeated: the highlight. It was picked for one menu, and the others needed a question of their own.
Generic: nothing.
Missed: a taste note about one menu was a note about all of them, and the first pictures showed only the one. In the build, the open threads that wait for the person dimmed with the rest, and the line around the row picked by key was lost on the pick itself. Only pictures showed either.
Too much: nothing.
Asked for: before and after pictures of each menu.

## 2026-12-29: Shoji 1.0.2

Repeated: raising the version in four files by hand, as for every release.
Generic: nothing.
Missed: the website said a pick is saved to `stack.lock`, which stopped being true with the last two changes. It now says so of your own stack only. The Installed app check never opened the stack menu, where all of this release's changes are; on Windows it now picks a preset, goes back, and checks that `stack.lock` didn't change. A test of the project menu's times failed when it ran at midnight.
Too much: nothing.
Asked for: a build to try before the release.

## 2026-12-29: The stack menu, round 2

Repeated: the menu. It was picked from pictures and turned down a few hours later in the installed app.
Generic: nothing.
Missed: the first round's picture showed the empty column on the right, and the critique didn't name it. A second button in one row had made every other row leave room for it. In the build, the highlight had no colour at first, because menus stand outside the app's own box and its colour was set there; the tests passed, and only a picture showed it.
Too much: nothing.
Asked for: the pencil by the name, and a highlight in place of the tick.

## 2026-12-29: The stack menu, Run trial, and two labels less

Repeated: Run trial's place. It was made a filled button the day before and left at the end of a card that was mostly empty.
Generic: nothing.
Missed: the owner found all four by using the app. "in Claude Code" was given a line of its own on 2026-12-25, and three days later each model got its provider's mark. Nobody asked then whether the words were still needed. A row in a menu with a second button pushed the menu past its widest and gave it a scroll bar, seen only in a picture.
Too much: nothing.
Asked for: a pencil by your stack, a better place for Run trial, and less said twice.

## 2026-12-29: Presets stop changing the person's stack

Repeated: nothing.
Generic: nothing.
Missed: a pick on Home wrote a version of the person's own stack. It was chosen on purpose, with the reason that History could undo it, and a test held it in place. No audit asked what History looks like after a week of switching, and every walk started from an empty stack.lock. The owner found 26 versions after saving a couple. A history needs checking with a week of use in it.
Too much: nothing.
Asked for: that only Stack changes the stack.

## 2026-12-29: Claude Code builds on Windows when npm installed it

Repeated: nothing.
Generic: nothing.
Missed: Build on Claude Code stopped with "unknown option '-e'". The owner met it hours after 1.0 went out, on the one path the release notes said nobody had tried: a real task on a Claude plan in the installed app. A comment in the code said every argument was a fixed word that needed no quoting, and it stopped being true the day the person's own commands went in as arguments. An allowed command with brackets in it was refused on every system too, without a word. The Installed app check also failed on 1.0.1, because it expected what's new again after a point release; it now expects it once per minor release.
Too much: nothing.
Asked for: nothing. The error was the owner's own find.

## 2026-12-28: Accept waits its turn

Repeated: nothing.
Generic: nothing.
Missed: Accept, pressed about a second after the app opened, met Shoji's own reading of the changes and failed with "Another git command is busy in this project." The same walk had passed on the last installers, so it was luck both ways. The Installed app check found it on Windows, on its last run before the release. The runtime had the quieter half: a diff that met the lock left new files out of what Review reads, and nothing said so. No test had two git commands at once.
Too much: nothing.
Asked for: nothing.

## 2026-12-28: The website shows Shoji 1.0

Repeated: nothing.
Generic: nothing.
Missed: the first draft of the page had the new sections, while its older screens and its sample task still named the 5.5 models. Found by looking at the whole page with the new film in it. The capture rig drew broken icons at first, because the app had gained a stylesheet that the rig didn't load; only the pictures showed it.
Too much: Look was photographed twice, since its page was redrawn on the day of the release.
Asked for: nothing.

## 2026-12-28: Settings, Look picks a theme colour

Repeated: nothing.
Generic: nothing.
Missed: the small pictures of the app had shipped with Home's drawer 19px too high, because the real drawer's margin reached into them. Seen only once they were drawn larger. The accents, and the pictures before them, had never answered to the arrow keys: a real key press in the page found it, after the tests had passed. The page that screens are captured from lacked one of the app's stylesheets, so the running mark showed as a black block there and not in the app.
Too much: nothing.
Asked for: taking the sample off the top of Look. It had gone in the same day, with pictures of the app right under it.

## 2026-12-28: The website says Review uses the running app

Repeated: nothing.
Generic: nothing.
Missed: nothing. The line was held back until 0.7.2 was published, so the page never offered something the download didn't have.
Too much: three timed checks for the release found nothing. Waiting for the owner's word would have done.
Asked for: nothing.

## 2026-12-28: Shoji 1.0, its number and its checks

Repeated: nothing.
Generic: nothing.
Missed: the note an updated app shows once had no words for the new version, and no check says so. Found by searching for the old number. The first Mac walk passed on a window that showed nothing, because its words could still be read. The walk had read the window while it opened, which left it blank, in 0.7.2 as well, so it now waits and looks at each picture. It also read the menus, and that alone could keep a just-updated app from answering for minutes: a sample of the app showed macOS looking up what can share, and Shoji itself idle. Not known: whether VoiceOver, on from the start, does the same. The walk also showed buttons naming a price on models that charge nothing, which the price tests had only covered beside Send.
Too much: nothing.
Asked for: the number, picked from two. One tap on the card was a slip, and the owner had to say so in words, since a card can't be answered twice.

## 2026-12-28: Mac builds that don't wait for each other

Repeated: re-running cancelled Mac jobs by hand, all day.
Generic: nothing.
Missed: none of the big release's three pull requests was built on an Apple silicon Mac before it merged, and each said so.
Too much: nothing.
Asked for: nothing.

## 2026-12-28: The big release, third part: several builders on one plan

Repeated: nothing.
Generic: nothing. The panes are the ones drawn for the options page, less a "Step 1" in each foot that told the reader nothing.
Missed:
- Every test passed while a builder that needed nothing wrote "NEEDS: none" and cost an extra step. Only paid runs write what a model writes.
- A planner told when not to split explained in the plan that it hadn't. Found in the real app, on the first plan.
- The last audit left eight small faults and nobody owned them. Seven are fixed here: a merged thread says Merged, Push names the branch it pushes, a change picked in Preview shows your words without the markup, a race leaves out a quality that would run the same models, the box's menu says Route as Settings does, two tabs keep their names, and the conversation fades where it meets the receipt.
- Stopping a run ends it with no last event, so three parts cut off halfway wore ticks. A picture of the stopped state showed it.
- A long file path ran out under the edge of its pane. Every picture had used short names; the film's session found it with a real one.
Too much: nothing.
Asked for: several builders, picked from four options.

## 2026-12-28: The big release, second part: Shoji on the person's phone

Repeated: nothing.
Generic: nothing. The phone wears the tokens, type and marks of the app, and the look the person picked.
Missed:
- The page passed every check against a stand-in computer, and the real app then said "This computer isn't on a network". The address was guessed from the way out to the internet, which a VPN would have broken for many people too. Only running it for real showed it.
- A press on a thread the app hadn't read yet was refused. A test that pressed first and looked later found it.
Too much: the thread's own page worked out how it stood while drawing it. The phone needed the same answers, so that moved to `src/thread/standing.ts` first.
Asked for: the phone, picked from four options.

## 2026-12-28: The big release, first part: 5.6, two threads side by side, Look, marks and Run trial

Repeated: nothing.
Generic: nothing.
Missed:
- Opus 5.6, Sonnet 5.6 and Fable 5.2 were out and Shoji didn't list them. Nothing in the repository notices a new model: it was found by looking for something else.
- Holding the panel's slide at its first frame showed a second fault beside the one the audit named: the conversation read through the closing panel, which is slightly clear.
- Three audits passed over the Look page and the Run trial button. Auditors scored tasks and screens as they stood, and nobody asked whether a page had kept up with the app around it.
Too much: moving the default models touched 14 test files that name the default instead of reading it.
Asked for: provider icons in Settings, a Run trial button that looks like one, and a fuller Look page with an accent.

## 2026-12-26: The 0.7 film and today's screens on the website and README

Repeated: nothing.
Generic: nothing.
Missed:
- One day after the website's screens were taken, the audits had renamed a quality and changed the thread, Receipts and Agents, so the pictures were behind the app again. The sidebar changed once more while that was being checked. Taking them again took a few minutes each time, because the harness was kept.
- The film's own poster frame put words where the page's Play button sits. The page uses an earlier frame.
- The film's first cut said Review can't click yet, which the next release makes untrue. A film shouldn't state a limit that is about to go.
Too much: nothing.
Asked for: nothing.

## 2026-12-26: Two-line sidebar rows, failed threads under Needs you, and 0.7.2

Repeated: nothing.
Generic: nothing.
Missed:
- The picture the owner picked from had marks of two sizes, so the words beside them didn't line up, and the row's ⋯ sat where the three-line row had it. Both showed once it was built for real and looked at. An option drawn with a few lines of CSS is close, not finished.
- Another thread's Mac build failed because the port Shoji gave a dev server was taken before the server got to it. Shoji now starts the server once more on another port. A person could have met it in Preview, and it looked like a test that fails now and then.
Too much: nothing.
Asked for: nothing.

## 2026-12-26: A double press does one thing

Repeated: nothing.
Generic: nothing.
Missed: a second quick press on Accept and commit pushed the branch and opened a pull request, and one on Send stopped the run just sent. The box had guarded the opposite swap, Stop to Send, since an earlier audit, and nobody asked where else one button takes another's place. The tests press each button once.
Too much: nothing.
Asked for: nothing.

## 2026-12-26: An audit of the whole app's polish

Repeated: the owner asked for an audit "once more", this time of the complete app. The three before it were narrow and none looked at every place.
Generic: nothing.
Missed:
- "The whole app's polish" is wider than the kit's one aspect. Each auditor had more places than it could look at, and round three found faults that were there in round one: a second quick press on Accept and commit also pushes, and "Lead decides" is never explained.
- "100% better" can't be measured. Presses, cut names and jumps can, so those were counted before anything changed.
- The script that counts cut names also counted words kept for screen readers, and showed a small window getting worse when it hadn't. It was found only by asking why.
- Most everyday jobs already took as few presses as they can. What was left was reading, scrolling and lost typing, which a press count alone doesn't show.
Too much: seven auditors opening browsers at once share one machine, and the slowest took over eleven minutes.
Asked for: nothing.

## 2026-12-26: Review uses the running app

Repeated: nothing.
Generic: nothing.
Missed:
- The first eight test changes had faults a reader could find in the diff, and the old Review got all of them right, so they proved nothing. Faults that sit outside the diff showed the difference.
- GitHub's Windows machines run everything as administrator, where WebView2 ignores the setting that opens its connection. The first test failed for that reason and looked like the idea didn't work.
- `tauri dev` rewrites a project's Cargo.toml as it starts. Seen only because an ordinary user wasn't allowed to and the tool said so. Shoji now puts the file back, or it would have joined the thread's change.
- Tauri has cargo print in colour even when nobody's reading, so Shoji never saw the app start, and one it couldn't connect to would have been waited on for 15 minutes. The stand-in for Tauri's tool printed plain text and hid it.
- The list of controls Review never presses was checked for the pointer only. Tab and Enter went round it.
- A list inside its own label was read out with every choice in its name. A test of a real page caught it.
- In a narrow pane the line saying what Review did was cut to three letters. Only the screenshot showed it. It has a row of its own now.
Too much: nothing.
Asked for: the owner had asked for this on 2026-12-25; it waited for 0.7.1.

## 2026-12-25: Three audits until every auditor gives 8: navigation, hierarchy, one whole task

Repeated: the owner had to say that a merge doesn't need asking about once its checks pass.
Generic: nothing.
Missed:
- No earlier proof did a whole task by keyboard, so nobody had seen that Push stood four or five presses back from the box.
- Accepting said nothing about whether it can be undone, and there was no way back. It took five rounds for an auditor to weigh that above everything else.
- Several names meant two things (Balanced was a quality and a stack), and several things had two names (Accepted and Committed, Read and Scout). Each screen looked right alone.
- Three faults the auditors reported were the recording's, not the app's. A rig that stands in for the runtime has to be checked as closely as the app.
- At 200% in Settings, a row's words are squeezed into one narrow column. That was so before, and still is.
Too much: twenty-two rounds. The kit stops at three, and most of the gain came in the first three of each audit. The same version was given 7.5, 6.5 and 8.5 by different auditors of one role, so the last half point is within what chance does.
Asked for: the audits themselves.

## 2026-12-25: 0.7.0 on a plan: long names fit, and nothing is priced that isn't charged

Repeated: nothing.
Generic: nothing.
Missed:
- Home's drawer and Stack were only ever drawn on the Anthropic stack, whose names are the shortest. "Haiku 5.5 in Claude Code", 0.7's own headline, ran over the next pane at every size from 960 to 2560 px, and it shipped. It was found while taking 0.7's screens for the website. Draw a screen with the longest names it can hold.
- With plans connected, Stack's row of presets pushed the whole screen wider than its column at 1280 px, and the efforts already ran off at 960 px on the plain stack.
- A few saved versions squeezed stack.lock's box flat. Every rig had an empty history.
- A finished run's one-line summary was 797 px wide in a 720 px column, because it said "in Claude Code" at every step. The film of 0.7 showed it.
- Home put a price on tasks that run on a plan. A plan's models keep their list prices so Receipts can compare, and the guess before Send used them as if they were charged. Its tests only ever used stacks on a key.
- The panes' opening animation held its last frame, which let the next pane draw over an open list of models. Only opening the list showed it.
Too much: nothing.
Asked for: nothing.

## 2026-12-25: The website and README show 0.7

Repeated: nothing.
Generic: the website still had small tracked capitals in monospace and gradient headings, which the owner had already called "AI" and the revamp had thrown out of the app.
Missed:
- The release shipped with the website and README still showing the old look. Nothing in the release steps asks for new screens.
- Taking the screens found two layouts that no proof had covered at 1280 px: with "On my Claude plan", Home's open steps run their model names over each other, and Stack squeezes each step's description into a narrow column. Both are in 0.7.0. The plan's proof was taken at 1440, before the revamp.
- The page said private files never go to any model. Codex has no setting for that, and only the guide said so.
Too much: nothing.
Asked for: the owner had to ask for the release's material.

## 2026-12-25: Review sees the running app, or says it didn't

Repeated: nothing in this thread.
Generic: nothing.
Missed:
- Review only saw a page if Build had chosen to open one, so a visual change could be approved from the code with nobody told.
- A Review step on Claude Code or Codex was told "the screenshots above show the pages" while the pictures were dropped on the way. Found by reading how a seat's message is built. Claude Code now gets them; Codex says it has none.
- The first wording put the warning at the end of a five-sentence paragraph, where it read as detail. Only the picture showed it. It's now a line of its own.
- A browser asks for a favicon by itself, once and at no fixed moment, so a project without one showed a "new" error after a change that had none. A test of two real servers caught it.
- A thread that began with a question and then changed something led with Try again, which throws the work away, ahead of Accept and commit. The screen counted work only when a plan came first. Every test started from a task; walking the whole stack in the real app caught it. Carrying on with another provider had the same fault.
- "Pick up where it stopped" never told Build which request had stopped. In a thread that began with a question, Build answered that question again. Naming the request got the work done in 1 of 4 runs on Haiku, and telling Build to go by the last request rather than the task got it done in 11 of 11. Pressing the button in the real app caught it.
- Review sent back a follow-up that took something out again, because the diff covers the whole thread and never showed the removal. That was 3 of 5 runs on Haiku before Review was told so and 1 of 6 after, and it still sent back 4 of 4 where the removal hadn't been done. It isn't told so once the thread has committed, when the diff does show a removal.
- The green Evil mode, cut down to a small project, was sent back by the review before this change too, three times out of three. So this change isn't proof that Review now catches that mistake in a project as large as the owner's.
Too much: nothing.
Asked for: the owner had to ask for Review to look at the running app at all.

## 2026-12-25: Declutter: scroll bars, Settings and the message box

Repeated: the owner had asked for calm, with every element earning its place, since October. The message box still grew by a chip with nearly every 0.7 feature.
Generic: the scroll bars were the system's own.
Missed:
- Playwright hides scroll bars in its screenshots, so no picture taken for the revamp showed them. Pass `ignoreDefaultArgs: ["--hide-scrollbars"]` to see what Windows draws.
- Every sweep had few threads, so the sidebar never scrolled. Seed enough that it does.
- Nobody asked how each 0.7 chip looked beside the others. Each was judged in its own pull request.
- The time field's clock was invisible in Light, since the field was told to draw itself dark. Seen only because this looked at the schedule row in both themes.
- The new scroll bar takes 12px, which pushed a long conversation 6px out of line with the receipt and the box. The rig's threads were too short to scroll; the walk in the real app caught it.
Too much: nothing.
Asked for: a way out of Settings, icons there, and a lighter message box.

## 2026-12-25: Follow-ups that know what came before

Repeated: nothing.
Generic: nothing.
Missed:
- Every follow-up in the test suite made sense on its own, so none showed that a follow-up couldn't see the message before it. Reading the log of the owner's own run did.
- Clear old data finds a run's files by a fixed list of names. A new file beside the log would have been left behind for good, and only reading that list showed it.
Too much: nothing.
Asked for: nothing in words. The owner's follow-ups pointed back at errors Shoji had just shown.

## 2026-12-25: Make running a task feel smooth

Repeated: the owner raised the title bar's open tab twice before a fix reached a build.
Generic: nothing.
Missed:
- Every earlier check ran on Linux, on projects whose tests passed, on an app started from a terminal. The owner installed on Windows and let the installer open the app, and no test or walk covers what a program inherits from its installer.
- The walk before this one never asked a plain question with typing mistakes in it, or followed up on finished work, which is how the owner used it first.
- The render rig's short outputs hid that the run log's heading sat under its own text. The real app's long test output showed it.
- Every scripted test suite printed plain text. Vitest prints colours even when told not to, so Shoji read no failing test names from it and took every new failure for an old one. Reading the log of the owner's second run found it.
- No walk ever asked a thread to run the app. Build answered with its own server's address, which was dead once the run ended, and the owner was the first to click it.
- The before and after pictures were only tried on projects whose dev server takes any free port. The owner's always uses one port, so the second server never started.
- The strip that clipped the open tab was in the renders of the shell slice, and nobody looked at its edges.
Too much: nothing.
Asked for: tests to show themselves in the side panel while they run.

## 2026-12-25: Walk the finished 0.7 in the real app, and set its version

Repeated: nothing in this thread.
Generic: nothing.
Missed:
- 649 tests passed while the thread last on show couldn't be opened from the sidebar on Home, Receipts, Stack or Agents. The list ignored a press on the current thread, which was right while it only showed beside a thread, and wrong once the revamp put it on every page. Only using the app found it.
- The revamp's screens were judged one at a time at 1440 and up, with one project. At 1280, the size the app opens at, and with two projects, Receipts' figures overlapped and Preview's address field vanished once a dev server ran.
- A previewed page that sets no background was black on black. The render rig's page had its own background, so it never showed.
- Merging eleven branches with both sides kept left the guide with four paragraphs twice, and two entries here without their heading's text.
- DIRECTION.md gives the thread column 640 and Home's box 680 at 1280. The app draws both at 720. Left as it is for the owner to say which is right.
- The board and the README's screens still show Receipts and Preview as they were.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: The revamp's tidy: the rail's leftovers go

Repeated: nothing.
Generic: nothing.
Missed: the shell slice stopped rendering the rail but left its component, its order list, its motion rules, the tray code that only the rail used, and the room the pane's tabs kept for a button that sat over them; typecheck and tests can't see dead CSS or an unused file.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: The revamp's Settings › Look

Repeated: nothing.
Generic: nothing came out generic; the pictures are drawn from the tokens, so they turn over with the theme rather than being images.
Missed: the lock and the shell slice took the field away but left its three settings in Look; nothing flagged settings that no longer change anything.
Too much: nothing.
Asked for: the owner had to point out that Look no longer fit, and asked for the theme pictures.

## 2026-12-16: The revamp's Home: projects in the project chip

Repeated: nothing.
Generic: a project's state in a menu first rode in the shortcut slot, which sets words in mono at key-cap size; menus got a words note in the sans instead.
Missed: the locked canvas never drew Home's Projects column, so the question only surfaced while building the shell; it went to the owner as a card.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: The revamp's thread: header in the title bar, folded route and receipt

Repeated: nothing.
Generic: nothing.
Missed: folding every finished turn, as drawn, hid the edited files (which open Code), the pages compared before and after, and a failed run's cross; tests caught all three, the renders didn't, since the rig's threads all pass. The canvas showed "Worked for", which nothing records.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: The revamp's Home: the stack drawer

Repeated: nothing.
Generic: nothing. The panes use the canvas's icons and touch on hairlines, as the owner asked in round 3.
Missed: the drawer's model lists inherited the pane rules (`.panes li`) until they were narrowed to `.panes > li`; seen in the render of an open list, not in tests. The box's chips wrapped at the old 680px width once the drawer sat under it, so the box widened to the lock's width.
Too much: nothing.
Asked for: nothing. Home's project list is still there, which the canvas never drew; left for the owner.

## 2026-12-16: The revamp's shell: one sidebar, threads as tabs

Repeated: nothing.
Generic: nothing. The tabs carry the same marks as the canvas (a red dot only while running).
Missed: a new class name, `.st`, collided with the thread steps' `.st` and drew their rail line through every sidebar row. Seen in the first render, not in tests. The sidebar's row rules also reached Home's project list, which shares `.tlist`, until they were scoped to `.side`.
Too much: about forty tests clicked the rail's Threads button to see the list, and each needed changing once the list was always there.
Asked for: nothing.

## 2026-12-16: Lock Shoji's revamped look

Repeated: the owner had to ask again for the stack choice to be on Home. Round 3's takes had dropped it.
Generic: round 1's directions drew on rival harnesses, as the owner asked, and A came out close to T3 Code. The shoji callback came back only when the owner asked for "the shoji concept" in round 2.
Missed: the boards showed a 1280×800 window filling the canvas, so the owner read the scale as too large. A render at the owner's real screen size, next to a screenshot of an app they use, settled it in one message. Light contrast failures (faint text and outcome words on the lifted grey, and red on paper) were found only once the lock was measured.
Too much: nothing.
Asked for: a check at real screen size beside an app the owner knows. The method should offer it at the lock.

## 2026-12-16: The first press on a resting box's chip was dropped on Windows and Linux

Repeated: nothing.
Generic: nothing.
Missed: the tests fired focus on the text only, as macOS does. Windows and Linux give a pressed button the focus, which opened the box and started the double-click guard, so that same press was dropped. Found in the real app under Xvfb, where Accept and commit took two presses.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: Ask on the side (0.7, item 11)

Repeated: nothing.
Generic: nothing. The side chat went in the side panel as a fourth tab, where Shoji already keeps what sits beside the conversation, rather than in a new surface.
Missed: the plan a question reads came only from finished runs, so a question during a run saw no plan. The new test caught it; an aside now reads the plan Plan has just written.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: Hand a thread to another stack at any time (0.7, item 10)

Repeated: nothing in this thread.
Generic: nothing; the chip and menu reuse the route chip's.
Missed: the render caught a bug the tests didn't: a menu opened from the message box dropped its first pick when the box had been written in, because going to the menu, drawn outside the box, closed the box and the pick landed while it opened again. It hit the route menu too. Fixed in the box, with a test that fails without the fix. Also, a thread's tier choice was never kept in the ledger, so a reopened thread lost it; both choices are kept now.
Too much: nothing.
Asked for: nothing; the item came from the rivals sweep.

## 2026-12-16: Context bar and clearing for long steps (0.7, item 8)

Repeated: nothing in this thread.
Generic: the first bar measured against the model's whole window, 1M tokens, so a real Haiku step showed a sliver at 6%. Measuring against the point where Shoji acts (90K for Haiku) made the bar say something.
Missed: the obvious build, trimming old results in Shoji's own copy of the conversation, would have broken the thinking check on Anthropic's current models; the API skill's notes on preserved thinking caught it before any code was written. Nothing in the repo's tests would have.
Too much: nothing.
Asked for: nothing; the item came from the rivals sweep.

## 2026-12-16: See what a send will likely cost, and the most it can, before pressing Send

Repeated: nothing in this thread.
Generic: the first tooltip said "what your last 6 cost", which doesn't say 6 of what; the render's text showed it.
Missed: the render rig's sample tasks all cost about the same, so Home showed "about" rather than a range; the range is proved in tests, not on screen.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: Let steps run commands without asking, at the level the person picks

Repeated: nothing in this thread.
Generic: the rivals' four-mode menu would have come over unchanged; two of its modes mean nothing when every thread has its own copy, which only reading Shoji's own runtime showed.
Missed: nothing the render caught that the tests didn't.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: Run one task on several tiers and keep the cheapest that passes

Repeated: nothing in this thread.
Generic: nothing.
Missed: the tests passed while a stopped entrant told the person "You stopped this thread", though Shoji had stopped it. Only the render showed it; the thread now says Shoji stopped it and why. The render also showed two threads with the same title side by side in the list, so the list now names each raced thread's tier.
Too much: the render rig's fake ledger already held threads 1 to 6, so the race's new threads took the same ids and read the wrong threads; the rig now offsets them.
Asked for: nothing.

## 2026-12-16: Click part of the previewed page and send it to Build

Repeated: nothing in this thread.
Generic: the first picked-element label was the bare tag ("button"), which says nothing on a page with twenty buttons. It now names the component, or else the element's words ("button “Choose Team”"), found from the render.
Missed: unit tests passed while the picked element's outline vanished the moment it was picked, so the person couldn't see what they were writing about. Only the render showed it; the picker now holds the outline until Send or Cancel.
Too much: nothing.
Asked for: nothing.

## 2026-12-16: Rewind and checkpoints, and watch the pull request after Push

Repeated: nothing.
Generic: nothing.
Missed:
- The render rig showed none of the new links. The cause was the rig, not the app: the old Vite server was still running because its process name didn't match the stop command, and served files from another branch. The rig's notes now name the process to stop.
- Dropping rewound turns would have lowered what the thread counts as spent, letting it spend past its limit. Writing the money test first caught it; the rewound cost is now kept on the thread.
- A link added under a message pushed the conversation down by the column's gap; only a screenshot showed it. It now takes no room.
- The approved plan said "a failed check becomes a fix"; the repository's own Never list rules out spending while the person is away. Reading `CLAUDE.md` after the Product Kit merged caught it before building, so the fix waits for a press.
- Recorded GitHub answers showed two things no doc example did: a superseded run comes back "cancelled", which isn't a failure, and Vercel posts a comment on every pull request, which isn't an ask.
- The render rig's old Vite server kept serving files from another branch; it had to be stopped and started again after the branch switch.

## 2026-12-16: Plans as seats (Claude Code and Codex in the Stack)

Repeated: nothing in this thread.
Generic: nothing.
Missed:
- Every unit test passed while the app could not start: the front end imported a runtime file that pulls in Node's process module. Only rendering the screens caught it. A test now keeps that file out of `src/`.
- A seat on Claude Code read "Haiku 5.5", the same as Haiku on a key. Only the screenshot of the Stack showed it. Seats now name the agent.
- An outside article put a "$20/$100/$200 Agent SDK credit" on the plans; the providers' own pages said otherwise. Terms are checked at the source now.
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
