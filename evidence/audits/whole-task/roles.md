# Audit 3: one whole task, from start to finish

What is audited: taking one change from an idea to a pull request in Shoji, and what happens when it doesn't go to plan.
It covers opening the app, writing the task, waiting, reading the plan, answering an ask, watching the build, judging the work, asking for a change, accepting, pushing, and the ways it goes wrong.
Not audited: Stack, Receipts and Settings, beyond what the task needs of them.

These roles and lines were written on 2026-12-25, before anyone looked. They stay as they are for every round.

One word was changed before round one: the quality the money role names is now called Standard in the app, not Balanced. What it inspects and its 8 are the same.

## start: From opening it to sending the task

Inspects: setup, the first Home, and Home with work in it: whether a person knows what to write, which project it goes to, which models will take it, what it may cost and what will happen on Send.
An 8 here: a new person gets from first opening to a sent task without outside help, and can say before pressing Send which project it touches, roughly what it will cost at most, and whether anything will change without their say. A person who has been here before does it in one line and Enter.
Go through: `--load new`, `--load none`, `--load some`; a full task, a one-word fix, a question; the box's two menus; the drawer.

## wait: While it works

Inspects: the time between Send and the next thing asked of the person: what is happening, how far it has got, whether it's alive, and what can be done in the meantime.
An 8 here: at any moment of a run a person can say which step is working, what it's doing now, what has been done and what it has cost, in one look. Nothing on the screen looks finished when it isn't, or stuck when it's working. They can leave, do something else, and be told when they're needed.
Go through: the annual toggle task at `--pace 1`, a picture every two seconds from Send to the plan and from Build it to the end; leave to Home and to another thread halfway.

## judge: Having what it takes to decide

Inspects: the three decisions: the plan, the ask to run a command, and accepting the work. Whether the person has what they need to decide, there and then, and knows what each answer will do.
An 8 here: at each of the three, a person can say what they're agreeing to, what will happen if they say no, and whether it can be undone, without leaving the thread for more than the side panel. What the checks and the review found can be trusted and looked into. The way from "Ready to accept" to the changes themselves is plain.
Go through: the plan, with a change to it; the ask, answered each way; the ready thread, its code and its preview; Accept and commit; Push and open PR.

## wrong: When it doesn't go to plan

Inspects: threads that failed, need work, or stopped at the limit; stopping a run by hand; sending the wrong thing; changing one's mind after accepting; an answer where a change was wanted.
An 8 here: each says what happened in one sentence a person can act on, what became of the work, and offers the most useful way on first. What was written is never lost. Every action that throws something away can be undone or asks first.
Go through: the three threads in those states, Stop in the middle of a build, a change asked for on a ready thread, Edit from here on an earlier message, Discard in the thread's menu, Revert on a file.

## money: Staying in charge of the money

Inspects: what a run may cost before it starts, what it has cost while it runs, what stops it, and what each button that spends says about it.
An 8 here: a person is never surprised by a charge. Before anything that spends, the most it can take is on the screen or one press away. Each figure says what it is and what it's compared with, and the figures agree with each other wherever they appear. What happens at the limit is clear before and when it's reached.
Go through: Home before Send at Draft, Standard and Max; a run in progress; the three figures of a finished thread against its receipt and today's total; the thread stopped at its limit; the buttons that add to it.

## words: What it says, and when

Inspects: every sentence, label, button and tip met along the task: whether it's plain, true, in the same words as the last time, and in the product's voice (says what happened, then stops).
An 8 here: a person who builds software but has never seen Shoji understands every label and sentence on the way, from the words around it or a tip. A button says what it will do, and what then appears uses the same words. Nothing is hype, filler or an apology, and nothing claims more than happened.
Go through: `text` at every stage of the task and of the three threads that went wrong; every item of the box's menus, the thread's menu and the side panel's tabs.

## reach: For every person, on every setting

Inspects: doing the whole task by keyboard alone, at 125% and 200% text (`--zoom 1.25`, `--zoom 2`), at 960x600, in Light, and with reduced motion (`--motion reduced`).
An 8 here: the task can be done from the first word to the pull request without a pointer. The focus is always visible and is where the next move is, or one or two presses from it. Nothing needed for the task is cut off or covered at 125% or at 960x600, and at 200% everything can still be reached. With reduced motion every change of state still shows. What appears by itself is told to a screen reader.
Go through: the annual toggle task by `key:` and `type:` steps only, then the same at each setting, with `focus` after every step.
