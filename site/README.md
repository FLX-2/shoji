# Shoji website

A static one-page site: `src/index.html` (page, styles and script in one file), `src/img/` (screens of the real app), `src/film/` (the release film and its poster).

## Build

```
node build.mjs
```

writes `dist/index.html` and copies the images and film next to it. No dependencies. `node build.mjs --preview` also writes `dist/artifact.html`, the same page as a fragment for the private Claude preview.

## Hosting

The site is live at https://shoji-app.vercel.app/ (the Vercel project `shoji-app`). Vercel serves it from this folder. `vercel.json` sets it up, so the project needs only its Root Directory set to `site`:

- Build: `node build.mjs`, no install step, and `dist/` is what's served.
- `skip-build.sh` is the Ignored Build Step. A push that changes nothing in `site/` doesn't redeploy it.
- Images and the film are cached for a day.

The film is about 26 MB and only loads when someone presses play. Vercel's free plan includes 100 GB of transfer a month, which is about 3,800 plays. If the launch goes past that, link the film from YouTube.

## The name and links

Every Download button leads to the download section, where each system's links download its installer straight from the GitHub release named by `release` in `site.json`, with no stop on GitHub's page. The Packages workflow (`scripts/packages.mjs`) sets `release` when a release is published, and that change to `site/` redeploys the site. Below the links, the first-open steps for unsigned builds sit in plain sight. `site.json` holds every word that changes: `name`, `word` (the lowercase wordmark), `tagline`, `url`, `github`, `download` (the releases page, for every other file), `release` and `youtube` (the YouTube channel, linked from the footer). A rename is one edit here, then a rebuild.

Link previews (LinkedIn, X, Slack, iMessage) need absolute addresses, so the build writes the site's own address into the canonical link, `og:url` and `og:image`. On Vercel it is the project's production domain (`VERCEL_PROJECT_PRODUCTION_URL`), which becomes the custom domain once one is added. Elsewhere it is `SITE_URL` if set, then `url` in `site.json`, which holds the live address.

## Link card and icons

- `src/img/share.jpg`, 1200 × 627 JPG (LinkedIn doesn't reliably read WebP): the hero's wordmark, window and light, rendered from the built page by `capture/share.cjs` with `dist/` served on port 5300. Re-render it after a rename.
- `src/img/icon.svg` (the mark with its seal) is the tab icon; `src/img/apple-touch-icon.png` is the app icon at 180 px.

## Screens and film

The repo's README shows these screens too, straight from this folder, so keep their names. Its banner (`.github/media/banner.jpg`, 2560 × 1280) and the GitHub social preview (`.github/media/social-preview.jpg`, 1280 × 640) are the same render as the link card, made with `share.cjs` at `W=1280 H=640` (and `DPR=2` for the banner), then saved as JPG.

The screens are the real app, captured at 1280 × 800 and 2× (Trial at 960 × 800, Agents at 1440 × 800) from a harness that runs its front end on a virtual clock, with scripted runs that call no model. It is kept with the films, outside this repo. They show the app's look and its name, so recapture them when either changes, and swap the film.

| File | What it shows |
| --- | --- |
| `ready.webp`, `ready-paper.webp` | A finished task on Code, in Dark and Light. The hero, the link card and the README's banner use the first |
| `running.webp` | Build running the tests |
| `accept.webp` (crop) | The same finished task, on Before and after |
| `pick.webp` (crop) | Preview with a button picked |
| `receipts.webp`, `receipt.webp` (crop) | A month of receipts, and the open one, which the page lifts over it |
| `home.webp`, `price.webp` (crops) | Home with its steps open, and with a task typed and priced |
| `stack.webp` (crop) | Stack with On my Claude plan picked |
| `race.webp`, `trial.webp` (crops) | A race that Draft won, and a trial's briefing |
| `beside.webp` | Two threads side by side, one building in three parts |
| `parts.webp` (crop) | The same build, a pane for each part |
| `phone-list.webp`, `phone-ready.webp` | The page on a phone, at 390 × 760 |
| `look.webp` (crop) | Settings, Look, with every theme colour open, Pine and Gold leaf picked |
| `agents.webp` (crop) | Three threads at once, one asking for a command |
| `limit.webp` (crop) | The daily limit's question |

On a phone, a wide screen with the class `crop` shows only the part its section is about, so its words can be read.

The page uses the app's Dark tokens, Geist and Geist Mono. Hanken Grotesk is only for the lockup and the hero's wordmark, as in the app. When `src/styles/tokens.css` changes, change the page's `:root` too.

The film is the web copy of the 1.0 release film, 2:19 at 1920 × 1080. The poster is its title alone, so the Play button covers nothing. When you swap it, change its length and the words above it on the page.
