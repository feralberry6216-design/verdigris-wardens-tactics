# Verdigris Wardens

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/feralberry6216-design/verdigris-wardens-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/feralberry6216-design/verdigris-wardens-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A turn-based tactics game in the browser: five wardens defend a clockwork
garden against the rust-creatures gnawing its roots. Three missions, one
very large mite.

![Mid-battle in the Dawn Conservatory](screenshots/1-cover-battle.jpg)

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no network requests, no external assets — all art is drawn
on canvas and all sound is WebAudio synthesis.

## How it plays

- **Initiative order**: every unit acts one at a time; the strip up top
  shows who is next. On a warden's turn they may move and take one action,
  in either order — or dash for +3 move, or undo the move before acting.
- **Five classes**: Warden (Shieldwall), Lancer (reach-2 Skewer), Arbalist
  (Pinning Bolt), Tinker (Mend), Zephyr (flying Gust that shoves foes into
  walls).
- **Terrain matters**: fern beds give cover, brass terraces are high
  ground, sunwells heal, oil slicks and root tangles slow you, irrigation
  channels need wings or a bridge, hedge walls block shots.
- **Honest forecasts**: click a foe to see hit %, damage, critical chance,
  every modifier named (cover, high ground, flanking, rooted), kill
  chance, and the counterattack you would eat. Click again to strike.
- **Enemy AI** scores every reachable square × target by expected damage,
  kill security, focus on the wounded, cover, and how much return fire the
  square invites. The Rust Matriarch bursts poison spores over crowds.
- **Campaign**: clear three glasshouses, pick a squad-wide upgrade between
  missions, earn a star rating at the end.
- **Controls**: mouse, or arrows + Enter, 1 attack, 2 ability, Space wait,
  Tab cycles targets, U undo, H help, M mute.

## Layout

- `game/` — the static game (`index.html`, `src/data.js` design data,
  `src/engine.js` pure tactics engine, `src/render.js` canvas art,
  `src/ui.js` DOM chrome, `src/audio.js` synth, `src/main.js` flow)
- `main.ts` — hands the game in (copies `game/` + `screenshots/`, writes
  `dossier.json` via `vendor/makefun-game.ts`)
- `test.mjs` — headless engine checks plus auto-play simulations proving
  every mission terminates and is winnable
- `take-shots.mjs` — renders the `?shot=` scenes in headless Chromium
- `screenshots/` — four real 1280×800 renders of the game

## Verify

```sh
node test.mjs
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built for the make.fun turn-based tactics bounty.
