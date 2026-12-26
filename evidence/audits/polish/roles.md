# Audit 4: the whole app's polish

What is audited: how well finished Shoji is everywhere, how easily it's understood, and how little work it asks of the person.
It covers every place: setup, Home, a thread in every state (plan ready, running, asking, ready, needs work, failed, stopped, committed), the side panel's four views, Receipts, Stack, Agents, every page of Settings, Search, menus and dialogs. Sizes: 1280x800, 960x600, 1440x900 and 2560x1440, in both themes.
Not audited: whether the settled choices were right, and the quality of the models' work.

These roles and lines were written on 2026-12-26, before anyone looked. They stay as they are for every round.

## craft: Drawing, spacing and type

Inspects: alignment, spacing, sizes, line lengths, cut-off text, optical balance, icon weight, borders and corners, on every place in the dark theme at 1280x800 and 2560x1440.
An 8 here: laid over a ruler, things that should line up do, and one kind of gap has one size. No heading, name or figure is cut when there's room for it. Nothing looks left over, crowded or marooned in an empty page. At least one picture of each place would stand beside Linear or Raycast without looking unfinished.
Go through: every place once at 1280x800, then Home, a ready thread with and without its side panel, Receipts, Stack, Agents and two pages of Settings at 2560x1440. Zoom into your pictures (crop and enlarge them) before you say something is or isn't aligned.

## system: One thing, one way

Inspects: whether the same thing looks, behaves and is named the same everywhere: buttons and their ranks, trays, switches, fields, menus, tables, headings, empty pages, state marks, money, dates, hover, focus and disabled looks.
An 8 here: a person who has learned a control in one place is right about it in every other. There's one look per rank of button, one way to show a pick, one page header, one empty page, one way to write an amount and a date, and each state has the same word and mark wherever it's shown.
Go through: every place, collecting each kind of control into a list with where you saw it, and compare. Hover, focus (key:Tab) and disabled included.

## ease: Understanding it without being told

Inspects: whether a person who builds software and has never seen Shoji knows what each place is for, what each control will do before pressing it, and what to do next.
An 8 here: on every place they can say what it's for and what they'd press next. No word needs Shoji's own dictionary to be understood, and where one can't be avoided it's explained where it stands. No icon without words leaves them guessing. Nothing they press surprises them. Starting for the first time, they know which way in is quickest for them.
Go through: setup (`--load new`), an empty app (`--load none`), one whole task, then Receipts, Stack (a trial included), Agents, every page of Settings, and the box's menus. For each control write what you'd expect before you press it, then press it.

## effort: How little it takes

Inspects: presses, typing, pointer travel, scrolling and waiting in the everyday jobs, by pointer and by keyboard.
An 8 here: every job below takes no more presses than it has real decisions, plus one to get there. Whatever the person needs to decide is on the screen where they decide it, without scrolling or opening something else. Common jobs can be done from the keyboard, and the app says how where it's of use. Nothing asks twice.
Go through, counting presses and scrolls, at 1280x800: (1) start a task in the other project; (2) approve a plan; (3) answer a command ask; (4) see what changed and accept it; (5) move through all the changed files of a change; (6) accept, push and open a pull request; (7) get through three threads that need you, one after another; (8) change which model builds; (9) raise the daily limit; (10) find what last week cost and which thread cost the most; (11) ask a question without changing anything; (12) throw a thread away. Do it again from the keyboard for 1 to 7.

## states: Every state, every size

Inspects: what the app looks like when things aren't ordinary: nothing yet, a great many, long names, long messages, a failure, a stop, a limit reached, waiting, a small window, larger text, a narrow side panel, and Light.
An 8 here: each is drawn on purpose. Nothing overlaps, overflows, jumps or is cut so that it can't be understood; the thing to do next stays on the screen at 960x600 and at `--zoom 1.25`; Light reads as well as dark, with nothing too faint to read.
Go through: `--load none`, `--load many`, a task of 400 words, a task with one 60-letter word, the failed, stopped and needs-work threads, seven tabs open, every place at 960x600, Home, a thread, Receipts and Stack at `--zoom 1.25` and `--zoom 2`, and every place once in Light.

## words: What it says

Inspects: every label, sentence, heading, placeholder, tooltip, empty page, error and confirmation.
An 8 here: each says what happens in the fewest plain words, once, where it's needed. Two things that differ have names that differ. No sentence has to be read twice. A button names what it does. An error says what happened and what to press. Settings can be skimmed by their first few words. The voice is the direction's: says what happened, then stops.
Go through: the words of every place (the `text` step prints them), the tooltips (hover), the dialogs (discard, accept, schedule, daily limit), and a whole task's messages.

## motion: Response and movement

Inspects: what happens in the first moments after a press, how things arrive, leave and hand over, whether anything jumps, and whether movement helps the eye follow. Use `burst:` right after a press.
An 8 here: every press shows it was felt at once. What opens grows from what opened it. Moving between places doesn't flash, shift or leave the eye hunting. Layout holds still while things arrive, a running thread included. Only a change of state moves. With `--motion reduced` nothing slides.
Go through: Home's drawer and menus, opening a thread, opening and closing the side panel, switching its views and files, Search, Settings and back, switching threads and tabs, a whole run from Send to Accept, a dialog, a toast, and the same again with `--motion reduced`.
