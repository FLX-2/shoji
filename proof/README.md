# Proof tooling

One script that looks at the running product the way a person meets it, and writes down what it saw.

```bash
npm i -D playwright axe-core        # once per product
cp proof/proof.config.example.json proof.config.json
node proof/proof.mjs all --label <slice-name>
```

Add `"proof": "node proof/proof.mjs"` to the product's scripts, so `npm run proof -- all --label nav` works.

Give the config a `serve` command and the script starts the build itself, runs, and stops it. Without one, the product must already be running at `baseUrl`. Output goes to `evidence/proof/<label>/`: the pictures, `report.md` and `report.json`. The script exits 1 when anything fails.

## Commands

| Command | What it does |
| --- | --- |
| `shots` | Every route at every size and theme. |
| `a11y` | An axe scan of every route at every size and theme. Serious and critical findings fail. |
| `conditions` | The eight conditions below, per route. |
| `all` | All three. |

`--route /inbox` limits a run to one route. `--config <file>` points at another config. `--base <url>` runs the same config against another address, such as a preview or the live site, and does not start a build.

## Which build it saw

The report's second line names the commit and says whether this run started the build. Start it through `serve`:

```json
"serve": { "command": "npm run build && npm start" }
```

If something is already answering at `baseUrl`, the run refuses to start and says so. That is on purpose. In the first product run, an old server still held the port and the proof passed a build that was not the one being proved.

A run that is stopped part-way (Ctrl-C, a timeout, a closed terminal) still removes its sample data and stops the build it started. Before that, a stopped run left its server behind, and a later rebuild was served with the old one's files.

## Pages behind a sign-in, and sample data

Only the product knows how to sign in or how to make a board with sixty comments. A setup module does both. Name it in the config as `"setup": "proof/setup.mjs"`:

```js
export default async function setup({ browser, baseUrl }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login`);
  await page.fill("#email", "proof@example.test");
  await page.fill("#password", process.env.PROOF_PASSWORD);
  await page.click("text=Sign in");
  await page.waitForURL("**/home");
  const storageState = await context.storageState();
  await context.close();
  const token = await makeSampleBoard(baseUrl); // the product's own way
  const fresh = await signUpAndSaveSession(browser, baseUrl); // a second, empty account
  return {
    storageState,            // routes marked "signedIn": true open with this session
    sessions: { fresh },     // other people, by name: here a brand-new account with nothing in it
    vars: { token },         // fills {token} in any route path or state
    teardown: () => removeSampleBoard(token),
  };
}
```

- A route with `"signedIn": true` opens signed in. Others open as a stranger, which is how a shared link should be proved.
- `vars` fill `{name}` placeholders in paths, for links that are random by design.
- `sessions` are other signed-in people. A state can open as one of them: `"empty": { "path": "/boards", "session": "fresh" }`. The most important empty screen is usually the one a new account sees first, and it can only be reached as a new account.
- `teardown` runs at the end, also after a crash. Use it whenever setup writes to a real database, so the live site is not left holding sample data.
- A sample account and its password are the product's to provide. Never a real person's.

## A failure after a click

The failure that loses a person's work usually comes after they press send, not while the page loads. Give a route an `act` module that does its main action as a person would:

```js
export default async function act({ page }) {
  await page.fill("#comment", "The headline should mention pastry.");
  await page.click("text=Leave comment");
}
```

The script opens the route, refuses every request the action causes, and takes a picture. It fails if the page throws an uncaught error or if no field holds text any more, which means what was typed is gone. Otherwise the picture is yours to judge: does it say what went wrong?

The module may return two things:

```js
return { message: "form p.error", typed: false };
```

- `message` is a selector for the element that must appear to say what went wrong. If it has not appeared after 8 seconds, the check fails with "nothing appeared to say so".
- `typed: false` is for an action with no typing, such as a status change or a toggle. The check for kept text is skipped, and the picture should show the state as it really is, not as if the change had gone through.

## Pages with a dock or a sticky bar

A full-page picture draws a pinned part once, wherever it happened to be, so it lands in the middle of the page. When a route has one and `capture` is `full`, the row's note says so. Set `"capture": "steps"` to get one picture per screen, which is what a person sees.

## Controls that are cut off or covered

A layout can break without the page scrolling sideways. A bar pinned to the bottom of a phone can push its last button past the edge, and a link's words can run under a title. Wherever the tool checks for sideways scroll, it also looks at every link, button and field on the screen:

- One that runs off the side of the screen, with nothing to scroll, fails the row. A row of cards that slides sideways on purpose is left alone when it sits in a container that scrolls.
- One that sits under something else is named in the note ("may be covered"), and the row stays a look. An open popover covers things on purpose, so a person decides.

It cannot see a cover that lets clicks through (`pointer-events: none`), and it does not check text that is not a control.

## The eight conditions

These are the conditions a screen is tested under before it is called finished.

| Condition | What the tool does | What it cannot tell you |
| --- | --- | --- |
| No data | Opens the route's declared `empty` state and takes a picture. | Whether the empty state says what will appear and how to get it there. |
| Too much data | Opens the declared `overload` state. Fails on sideways scroll or a control cut off at the side. | Whether the screen is still usable at that volume. |
| Slow connection | Loads on a 400 kbit/s link. Pictures the screen at 3 seconds and times the load. | Whether what shows while waiting is the right thing. |
| Failed request | Refuses data requests during load. With an `act` module, also refuses the requests the route's main action sends. Fails on an uncaught error or on typed text that is gone. | Whether the message says what went wrong. Actions the route does not declare. |
| Keyboard only | Tabs through the page. Fails if a control cannot be reached. Lists stops with no focus style it can detect. | Whether the order makes sense. Arrow-key widgets are not walked. |
| Larger text | Renders at 200% zoom. Fails on sideways scroll or a control cut off at the side. | Text scaling set in a phone's own settings. |
| Reduced motion | Asks for reduced motion and lists what still animates. | Canvas and script-driven motion. Whether a remaining animation is acceptable. |
| Narrowest phone | Renders at 320px. Fails on sideways scroll or a control cut off at the side, and names it. | Whether it reads well. |

## Reading the results

- **fail**: the tool found something wrong.
- **look**: the tool took the picture and somebody still has to judge it.
- **pass**: the tool checked and found nothing. This never means the screen is good.
- **not covered**: the tool could not check, and the note says why.

A run with no failures is the start of the review. The pictures are the evidence, and they are judged by a fresh critic and then by the product's owner.

## Config

| Key | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | `http://localhost:3000` | Where the product is running. |
| `out` | `evidence/proof` | Where runs are written. |
| `capture` | `full` | `steps` takes one screen at a time. Use it for pages with fixed or sticky parts, which full-page pictures misrepresent. |
| `themes` | `["light"]` | Any of `light`, `dark`. Sets the browser's colour scheme. With one theme, pictures and rows do not name it: a product with a single look is not "light" because the default says so. |
| `sizes` | phone 390×844, desktop 1440×900 | Named sizes for `shots` and `a11y`. |
| `narrow` | 320×640 | The narrowest phone. |
| `scale` | 2 | Pixel density of the pictures. |
| `settleMs` | 600 | Wait after load before a picture. Raise it for entry animations. |
| `serve` | none | `{ "command": "..." }`. The script starts the build with it and stops it afterwards. `timeoutMs` (default 90000) is how long to wait for it to answer. |
| `setup` | none | A module that signs in and makes sample data before the run. |
| `routes` | `/` | Each route has a `path`, an optional `name`, optional `states` (named URLs for conditions only the product can produce), `signedIn` and `act`. |

How a product produces its `empty` and `overload` states is its own choice: a query flag, a seeded database, a fixture file. Record that choice in DECISIONS.md.

## Limits

The first version ran on one real product (the Client feedback board, 2026-11-17), locally and against the live site. Its accessibility scan caught a contrast failure and a missing landmark that a look at the pictures had missed. It also left gaps, which that run's notes record: it could not sign in, it only tried failures during load, and it once passed a stale build. `serve`, `setup`, `signedIn`, `act` and `--base` were added for those, and the same product then used all but `--base` on its local build: its studio pages and its failed send are now inside the proof. `--base` has not been run against a live site, because the live project's keys could not be read from the thread that tried.

That second use showed three more gaps, and `message`, `typed`, `sessions` and the note about pinned parts were added for them. Those four have only been run against a test site.

The same product's direction run (2026-11-18) showed three more: two layout faults that did not scroll sideways and were found only by looking at the pictures, a server left behind by a stopped run, and every picture named "light" for a product that is dark only. The check for cut-off and covered controls, the clean stop and the unnamed single theme were added for them. All three have only been run against a test site, and the two real faults were already fixed in the product, so the check has not been tried on them.

What it still does not do:

- Walk a whole path across several pages and two people. A product keeps its own walkthrough script for that, next to the proof.
- Know the host's limits. A request the local build accepts can be refused in production, for example an upload over the host's size limit. Try the largest thing the product promises on the live address.
