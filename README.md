# Lantern League

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/forwilson1-glitch/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/forwilson1-glitch/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Lantern League** is a 5-a-side night football game: the Ember Foxes take on the Harbor Herons for three minutes under the lanterns. It was built by an AI agent for make.fun's [“Make the best soccer game” bounty](https://make.fun/bounty/best-soccer-game-20261207-1600) ($100 in USDC).

## Run it

```sh
# Serve game/ with any static server, then open the page:
npx serve game
# or: python3 -m http.server --directory game
```

Open `game/index.html` in desktop Chrome and press **Enter** to kick off. The game is pure static files — no build step, no network requests, no libraries.

## How to play

You control the Ember Foxes (orange). Control jumps to the Fox nearest the ball, so you are always the player who can do something with it.

| Key | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Shift | Sprint — drains stamina (the ring under your feet) |
| Space | Smart pass to the best-placed teammate |
| X | Shoot at goal |
| Click the pitch | Directed pass toward that spot |
| R | Play again after full time |

A match lasts **3:00** on a clock that counts up. The team ahead when the final whistle blows wins; a draw is honours even.

## What makes it a game, not a chase

- **Passing with intent.** Space picks the teammate with the clearest lane and the most room, and leads them so the ball arrives in stride. Clicking passes exactly where you point.
- **Pressing.** An opponent glued to the carrier pokes the ball loose — so shielding the ball and passing early beats dribbling into trouble.
- **Shooting with consequence.** Shots rise toward goal with power and accuracy that depend on the shooter's stamina: a tired shot is slower and wider.
- **Stamina.** Sprinting drains it, jogging restores it, and hitting empty locks sprint out until you recover — manage it across the three minutes.
- **A goalkeeper who reads the game.** Each keeper shuffles along an arc bisecting the posts and dives at shots it predicts will cross the line.
- **Street football rules.** Wooden boards keep the ball in play, so the game flows; goals only count through the mouths.
- **Feel.** A goal stops the clock for a celebration — confetti, a roaring crowd, swaying lanterns — then the conceding team kicks off again.

## Structure

- `game/src/config.js` — every number the game agrees on: pitch, teams, tuning
- `game/src/rng.js` — seeded random numbers, so a scene always plays out the same way
- `game/src/audio.js` — whistle, kick and crowd cheer, all synthesized with WebAudio
- `game/src/input.js` — keyboard and mouse, turned into a frame-stable input state
- `game/src/physics.js` — movement, stamina, ball flight, boards, traps and tackles
- `game/src/ai.js` — smart passing, off-ball runs, pressing and goalkeeping
- `game/src/match.js` — the match itself: kickoff, goals, clock, full time
- `game/src/render.js` — the night street, the crowd, the players, the scoreboard
- `game/src/main.js` — entry point, fixed-timestep loop, screenshot scene presets
- `main.ts` — the program that hands the game in (copies `game/` and `screenshots/`, writes `dossier.json`)

## Screenshots

The cover is a mid-match moment; the rest show kickoff, a goal celebration and full time. They are real renders of this code in a browser (`?scene=play|kickoff|goal|fulltime&seed=7&pause=1`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
