# Lantern Drift — Mist Harbor Kart Cup

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Trojians/lantern-drift/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Trojians/lantern-drift/reward.svg)
![license](https://img.shields.io/badge/license-MIT-blue)
![offline](https://img.shields.io/badge/offline-static%20files-success)

Entered in [Make the best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600) on make.fun.

Eight karts, three laps around a lantern-lit harbor at dusk. You start
sixth on the grid against Mina, Bodhi, Pippa, Old Ren, Suki, Marco and
Wren. Drift the bends to charge a boost, grab a glowing lantern box,
and cross the checkered finish line first.

![Lap 2 on the harbor straight: chasing Mina and Bodhi past the finish line, lantern boxes ahead](screenshots/1-cover.jpg)

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server. The game is plain static
files (HTML + ES modules on a 2D canvas): no build step, no libraries,
no assets, no network requests. All art and sound are generated in
code — dusk over the harbor, lantern glow, skid marks and boost flames,
plus a synthesised WebAudio engine, countdown, fireworks and a quiet
pentatonic harbor tune.

## The race

- **Grid start with countdown lights.** Hold W and launch on "GO!" for
  a starting boost; you begin 6th of 8, so there is a race to win.
- **Drift boosts.** Hold SHIFT through a bend, watch the meter fill,
  release for a burst of speed.
- **Lantern-box items.** 🚀 Firework homes on the kart ahead, 🛢 ink
  slick spins whoever touches it, 🫧 bubble shield blocks one hit,
  ⚡ boost, and the rare ⭐ lantern star — fast and untouchable. Items
  are weighted by position: leaders defend, tail-enders get fireworks.
- **Rivals with habits.** Each AI racer has its own pace and lane
  preference, eases off for sharp bends, drifts, picks up and uses
  items, and rubber-bands gently so the pack stays honest. Friendly
  and Spicy difficulties.
- **Full race HUD.** Position, lap counter, standings, race clock,
  best lap, speedometer, item slot, drift meter and a live minimap —
  then a results table with times and best laps. Best lap and best
  finish persist locally.

## Controls

| Input | Action |
|---|---|
| W / ↑ | Accelerate (hold at "GO!" for a launch boost) |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| SHIFT | Drift while steering — release for a boost |
| SPACE / E / double-click | Use item |
| Mouse hold + move | Accelerate and steer |
| P / R / M / H | Pause / restart / mute / help |

Grass and harbor mud slow you down, kerbs scrape you along the wall,
and kart-to-kart bumps swap momentum — the racing line is on the
asphalt, and the lantern boxes sit just off it.

## Layout

- `game/` - the playable game (`index.html` + `src/*.js`: `track.js`
  the sampled Mist Harbor circuit, `main.js` race simulation, AI,
  items, rendering and HUD, `audio.js` the synthesised sound)
- `screenshots/` - real renders of the game (1280x800)
- `main.ts` - Node 22 program that hands the entry in (copies `game/`
  and `screenshots/` to `/output` and writes `dossier.json`)
- `vendor/makefun-game.ts` - vendored make.fun dossier library, unchanged
- `serve.ts` - tiny local static server for play-testing

MIT licensed. An original game: its own idea, art, sounds and names.
