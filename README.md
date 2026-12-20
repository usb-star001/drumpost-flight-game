# DRUMPOST — your cargo is your fuel

![bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/usb-star001/drumpost-flight-game/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/usb-star001/drumpost-flight-game/reward.svg)

**[▶ Play DRUMPOST in your browser](https://usb-star001.github.io/drumpost-flight-game/)**

[![DRUMPOST cover — dusk over Sable Delta, ring 7 ahead, five drums on the rack and a tank-low call to make](screenshots/1-cover.jpg)](https://usb-star001.github.io/drumpost-flight-game/)

Every drum on your rack is cargo you were paid to deliver — and the only
fuel you can reach in flight. Burn a drum and you climb now, lighter and
faster, but land with less pay. Carry them all and you keep the money,
until the tank runs dry over the ridge and you glide in short. Thread the
rings inside their speed band to siphon fuel back. Watch the storm front
eat the valley from the east: it closes the destination strip on a timer,
and then your call is land now or divert for half pay. Damage is not a
number — a bent flap rolls you when the flaps come out, a sick engine
caps your power, a dead radio takes the divert warning away.

## The season

- **72 sorties** — 12 valleys × 6 sortie kinds (drum delivery, ring run,
  lighthouse relief, storm divert, survey pass, night beacon)
- **12 valleys**, each with its own terrain, keeper, wind and weather
- **5 aircraft** with different racks, tanks, speeds and handling
- **36 refits** across 6 systems (engine, tank, rack, airframe, radio,
  gear) bought with sortie pay
- **24 storm fronts** that close strips on a visible timer
- **18 damage parts**, each with a handling effect you can feel
- **40 feats** and a season log; every landing graded A–F on touchdown
  speed, sink rate, centreline and stopping distance

## How to fly

Keyboard + mouse, offline, no network. Open `game/index.html` or the
play link above.

| Input | Does |
|---|---|
| W / S or ↑ / ↓ | nose up / down (screen-relative) |
| A / D or ← / → | bank left / right |
| Shift / Ctrl or R / F | throttle up / down |
| 1 / 2 | answer a live call (burn drums, divert…) |
| C | camera: chase → cockpit → wing |
| Mouse | look around (hold and drag) |
| P / Esc | pause |

Controls are screen-relative at every heading: W always climbs toward
the top of the screen, A always banks toward the left edge. The headless
playtest (`tests/playtest.mjs`) asserts this at four headings in two
cameras using the renderer's own projection, flies a full delivery to
the debrief screen, and dives powerless to the lost screen.

## Screenshots

| | |
|---|---|
| ![Cockpit final at Gannet Coast](screenshots/2-cockpit.jpg) | ![Storm divert call over Halvard Ridge](screenshots/3-storm.jpg) |
| ![Night beacon final at Lantern Isles](screenshots/4-night.jpg) | ![Dusk delivery over Sable Delta](screenshots/1-cover.jpg) |

## Source layout

One clear job per file under `game/src/`:

- `config.js` — view, flight and season constants, sortie kinds, palette
- `random.js` — seeded PRNG and value noise (deterministic valleys)
- `terrain.js` — the 12 valleys, heightfield, strips, features, scatter
- `aircraft.js` — the 5 airframes, 18 damage parts, the flight model
- `courses.js` — 72 courses, rings with siphon bands, fronts, refits, feats
- `camera.js` — heading/right/up basis and the projection everything uses
- `input.js` — screen-relative stick derived from the camera basis
- `missions.js` — sortie state machine, decisions, grading, autopilot
- `render.js` — software 3D: sky, terrain, strips, rings, aircraft, fronts
- `instruments.js` — HUD, gauges, chart, decision panel, radio
- `audio.js` — procedural WebAudio engine, wind and alerts
- `shots.js` — the four screenshot scenes (`?shot=cover|cockpit|storm|night`)
- `main.js` — screens, loop, pause, season map and refit shop

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the kit's `buildDossier`.

## Verify it yourself

```sh
node tests/playtest.mjs          # headless: controls, win/lose paths, dossier
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node serve.ts                    # then open http://localhost:8080
```

MIT licensed. Built for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261220-1200).
