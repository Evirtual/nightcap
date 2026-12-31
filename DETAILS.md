# Nightcap: the details

How the game works inside. The short version is in the [README](README.md).

## Rules

**Moon meter:** each round you finish ahead lights a moon; a loss clears it, a push leaves it.
Five in a row is a full moon and pays 5x the smallest bet in that streak. Simulated over
200,000 rounds of basic strategy: about 12 full moons per 1,000 rounds, and the game returns
about +5.7% instead of -0.45% without it (an estimate).

- 6-deck shoe, reshuffled at a cut card about 75% of the way through
- Dealer stands on all 17s (soft 17 too)
- Dealer checks for Blackjack with an Ace or 10-value card up
- Blackjack pays 3:2
- Insurance offered against an Ace: costs half the bet, pays 2:1
- Double on any first two cards, also after a split
- Split same-value pairs up to 4 hands; split Aces get one card each and can't be split again
- 21 after a split is not Blackjack
- Table limit 1 to 10,000 per bet, never more than your credit

Keys: Space or Enter deal, H hit, S stand, D double, P split, Y/N insurance, M sound.

The Menu (top left) has four table themes (Midnight, Emerald, Ruby, Graphite), four card backs (Lattice,
Stripes, Dots, Moon), five card colours (Purple, Green, Blue, Red, Grey), your results this visit, the sound switch and
the rules. The three looks are saved with your credit.

A hand in progress is saved with the shoe, so a reload carries on instead of losing the stake.

## Files

- `index.html` (page), `css/app.css`, `js/engine.js` (the shoe, hand values and every move; no DOM), `js/app.js` (screen and controls).
- `app/`: an Android app made from these same files, offered in the Menu on the website as a test build (see `app/README.md`)
- `sw.js`, `precache.json`, `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png`: offline cache and install.
- `sounds/`: Kenney CC0 clips (licence files included). The ordinary win chime is generated in `js/app.js` (`winChime`).
- `css/fit.css`: narrow, short, sideways and very big screens; `tests/layout-audit.js` measures every screen of the game at 27 window sizes (`tests/ui.html?only=screen` runs just those).
- `og-image.jpg`: the picture a shared link shows, drawn from `tools/og.html` by `node tools/og.mjs`.
- `npm run serve`: local static server (from arcade-kit). `tools/icons.html` draws the icons.

## Tests

```
npm test
```

Runs the engine tests with `node:test`, including a 200,000-round basic-strategy simulation that has to land
near the expected house edge (about -0.4%).

UI tests run in a browser: `npm run serve`, then open http://127.0.0.1:5190/tests/ui.html. They play the real
app in a frame through a `?test`-only hook with a stacked shoe, and check the layout at 27 window sizes, and one to four hands at ten (`?all` takes 37, three of them with the phone's own bars on screen). Your saved credit is put back afterwards.

Shared tooling comes from [arcade-kit](https://github.com/Evirtual/arcade-kit), a dev dependency pinned to a release tag (`npm install` fetches it). The local server, the offline file list and the UI test runner run from the package, and the test-and-deploy pipeline is its reusable workflow. `sw.js` and `js/version.js` are copied in by `npm run kit`; do not edit them here, CI fails if they differ from the pinned kit. To move to a newer kit: `npx arcade-kit bump vX.Y.Z` (see the kit's README).

Deploys: every push to main runs the engine tests and the UI tests in headless Chromium on GitHub Actions. Only if they all pass is the commit published to GitHub Pages. The deploy stamps the commit id into `sw.js` (so installed copies update) and writes `version.json`, shown at the bottom of the Menu. There is nothing to bump by hand. After adding or removing a sound, image, script or stylesheet, run `npm run precache` to refresh `precache.json`, the offline file list; CI fails if it is out of date.
