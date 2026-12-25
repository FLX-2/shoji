# Audit 1: navigation

What is audited: how a person gets from one place in Shoji to another, and back.
It covers Home, the threads in the sidebar and in tabs, a thread's side panel, Receipts, Stack, Agents, Settings and Search, at 1280x800, 960x600 and 1440x900.
Not audited: what each screen puts first, and doing a whole task.

These roles and lines were written on 2026-12-25, before anyone looked. They stay as they are for every round.

## where: Knowing where you are

Inspects: whether each place says which place it is, and which thread, project or page is on show, in the sidebar, the title bar and the page itself; whether those three ever disagree.
An 8 here: shown a picture of any place, with nothing before it, a person names the place and the thread or page on show within a couple of seconds. Exactly one thing is marked as current in the sidebar and in the tabs, or none where nothing there is on show, and it's always the right one. A thread's stage reads the same in its tab, its row and its page.
Go through: Home, a thread, a thread with the side panel open, two threads as tabs, a new thread not yet written, Receipts opened from the sidebar and from a thread, Stack, Agents, three pages of Settings.

## find: Getting to a thing you have in mind

Inspects: the way to one named thing, by pointer: a thread from last week, a thread in another project, one thread's receipt, a commit's changes, the setting for the daily limit, the setting that makes commands stop asking, which model reviews.
An 8 here: each of those is reached in three presses or fewer, or one search, without a wrong turn that has to be undone. Search finds a thing by the word a person would use for it, not only by its label. With 46 threads the list can still be narrowed or scanned to the right row.
Go through: all seven, from Home, with `--load some` and again with `--load many`. Write down the presses each took and any wrong turn.

## back: Going back, and finding things as you left them

Inspects: closing, going back and returning: Settings, Search, the side panel, menus, a tab, a receipt opened from a thread, the drawer on Home.
An 8 here: everything that opens has a visible way out, and Esc is one of them for anything laid over the page. Leaving a place returns the person to where they were. What was there is still there: words half written in a box, the thread on show, the side panel and its view, the place in a long list.
Go through: write half a message in a thread, go to Settings, Receipts, another thread and Home, and return each time. Close the middle, the last and the only tab. Open a receipt from a thread and get back to that thread.

## doors: One job for each place, one name for each thing

Inspects: what the places are for and what they're called: whether two places do the same job, whether one thing has two names, whether two ways in lead to different results, and whether anything important has no way in that can be seen.
An 8 here: each place can be described in one sentence that fits no other place. A thing or an action has the same name in the sidebar, the tabs, Search, the page's title, tips and Settings. Where there are two ways to the same place, both arrive at the same thing.
Go through: list every way in to a new thread, to Agents, to Receipts, to Stack, to Settings and to the threads that need the person. Compare names and where each leads.

## keys: Getting around without a pointer

Inspects: reaching every place and every control with the keyboard, the order Tab takes, where the focus goes after something opens or closes, whether it can be seen, and whether the shortcuts Settings lists do what they say.
An 8 here: every place and control named in this audit can be reached and used by keyboard alone. The focus is always visible, follows the order of the page, enters what opened and returns to what opened it. Every navigation shortcut listed in Settings under Shortcuts works, and the way to find that list is on the screen.
Go through: `tabs:` and `focus` on Home, a thread, the thread list, the side panel, Settings and Search; then each listed shortcut that moves the person somewhere.

## new: Guessing right the first time

Inspects: what a person who has never used Shoji would expect each navigation control to do, before pressing it, and what they get.
An 8 here: for every control that takes a person somewhere, the guess made from its word, icon and place is right, or a tip on hover puts it right. No control that has only an icon carries something a new person needs in their first hour without another way that has words. An empty place says what will appear there and offers the way to start.
Go through: with `--load none` and then `--load some`, write your guess for each control in the title bar, the sidebar and the side panel first. Then press each and compare.

## load: Holding up when there's a lot, or little room

Inspects: navigation with 46 threads, eight or more open tabs, long names, the 960x600 window, text at 125% (`--zoom 1.25`), and the sidebar hidden.
An 8 here: a person can still tell every open tab from the others and get to any of them, the thread on show is always in view in the tabs and in the list, nothing used to get around is cut off, covered or pushed out of the window, and hiding the sidebar has a visible way to undo it.
Go through: open eight threads as tabs at 1280x800 and at 960x600, then the same with the side panel open, then with `--zoom 1.25`.
