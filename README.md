# Bucketline: Lakefire Patrol

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/zik31795-bot/bucketline-lakefire-patrol/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/zik31795-bot/bucketline-lakefire-patrol/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A chase-view water-bomber flight game. You fly a twin-float seaplane over a
pine-forest lake country: take off from the water, skim the lake to scoop a
belly tank full, drop it on the forest fires, and splash down on the buoy lane
before dark. Fires grow while you fly, cabins burn if you dawdle, and the
panel — altitude, speed, heading, throttle, tank, fuel, hull — is your life.

![Cover: mid-drop over the coast, fire ring ahead](screenshots/1-cover.jpg)

## The three patrols

1. **Dawn Cove** — two brush fires, calm air. Learn the scoop–drop loop.
2. **Crosswind Ridge** — dusk, a 9 kt crosswind, three fires, cabins in the smoke path.
3. **Midnight Squall** — night, 14 kt gusts, four fires lit like beacons.

## How to fly

| Input | Action |
|---|---|
| `W` / `S` or mouse wheel | Throttle up / down |
| `↑` / `↓` | Pitch (climb / descend) |
| `A` / `D` or `←` / `→` | Bank and turn |
| Hold mouse + move | Steer with the pointer |
| `F` (hold, low over the lake, 46–96 kt) | Scoop water into the tank |
| `SPACE` or click | Drop the tank on the fire |
| `P` / `H` / `M` / `R` | Pause / handbook / mute / restart |
| `1`–`3`, `Enter`, `Esc` | Pick patrol / fly again / patrol select |

Take off past 62 kt, stall below 55 kt (nose down, add power). Splash down
gentle and wings-level — hard arrivals bend the hull, hills and pine tops
bite. Floating by the dock refuels and patches you up. Score comes from
water on target, fires out, cabins standing, hull and fuel to spare, and a
buoy-lane splashdown; each patrol awards up to three stars.

## Screenshots

- `1-cover.jpg` — mid-drop over the coast, target ring and fire ahead, full HUD.
- `2-title.jpg` — title and patrol select over the lake country.
- `3-scoop.jpg` — skimming the lake at dusk, tank filling, spray flying.
- `4-victory.jpg` — fires out, splashdown settlement with stars.

## Run it

Static files, no build step, no network: serve `game/` with any static HTTP
server (or `node serve.ts`) and open it in desktop Chrome. Everything —
terrain, aircraft, instruments, sound — is procedural Canvas 2D and WebAudio
synthesis in `game/src/` (`main.js` flight model and missions, `render.js`
chase view and HUD, `levels.js` geography and patrols, `audio.js` synth).

Hand-in: `node main.ts` copies `game/` and `screenshots/` to `/output`
(`MAKEFUN_OUTPUT_DIR` outside the grader) and writes `dossier.json`.

MIT licensed. Original game, art, names and sounds.
