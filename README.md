<div align="center">

<img src="icon-192.png" width="112" alt="">

# Nightcap

Blackjack with a robot dealer

[![Tests](https://github.com/Evirtual/nightcap/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/Evirtual/nightcap/actions/workflows/deploy.yml) [![Version](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2FEvirtual%2Fnightcap%2Fmain%2Fapp%2Fandroid%2Fapp%2Fbuild.gradle&search=versionName%20%22(%5B%5E%22%5D%2B)%22&replace=%241&label=version&color=2b5fa8)](https://github.com/Evirtual/nightcap/commits/main) [![Play](https://img.shields.io/badge/play-in%20your%20browser-e0b450)](https://nightcap.edgarasneverdauskas.com/) [![Android](https://img.shields.io/badge/android-test%20app-3a9a5b)](https://github.com/Evirtual/nightcap/releases/latest)

[**Play**](https://nightcap.edgarasneverdauskas.com/) · [How it was made](https://articles.edgarasneverdauskas.com/arcade-nightcap/) · [More games](https://arcade.edgarasneverdauskas.com/)

</div>

Get closer to 21 than the dealer without going over. Win five rounds in a row, and the full moon pays a bonus.

Play credit only: no real money, nothing to buy and nothing to cash out. No ads. It works offline, and your progress stays on your device.

## Rules

<table>
<tr><th width="200">Rule</th><th width="640">At this table</th></tr>
<tr><td>Blackjack</td><td>Pays 3 to 2</td></tr>
<tr><td>Dealer</td><td>Stands on all 17s</td></tr>
<tr><td>Insurance</td><td>Pays 2 to 1</td></tr>
<tr><td>Cards</td><td>Six decks, shuffled when about three quarters are used</td></tr>
<tr><td>Full moon</td><td>Five wins in a row pay 5 times the smallest bet among them</td></tr>
</table>

## How to play

- Tap chips to bet, then **Deal**.
- **Hit**, **Stand**, **Double** or **Split**.
- You start with 5,000.00 in credit. The Menu can set it back to that at any time between rounds.
- The Menu also has the colours of the table and the cards.

## For developers

Plain HTML, CSS and JavaScript, with no build step.

```
npm install
npm run serve    # play it here
npm test         # rules, payouts
npm run test:ui  # in a browser
```

How it works inside, and how the tests and releases run: [DETAILS.md](DETAILS.md)
