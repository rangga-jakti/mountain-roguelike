# PASSFALL

40x22 ASCII roguelike, 9 regions, 10 corridors, 3 quests, 3 gear
gates, 4 foe types, 6 foes, then 2 corridors avalanche shut.

Finish the quest and the pass avalanches shut behind you: 2 corridors
blocked, 1 rockfall shortcut, 2 fresh foes, and you still have to walk
home alive.

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/rangga-jakti/mountain-roguelike/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/rangga-jakti/mountain-roguelike/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original browser ASCII roguelike on a 40x22 map: 9 regions, 10
corridors, 3 seed quests, 3 gear gates (Warm Cloak, Rope, Lantern),
4 foe types with real weaknesses, 6 foes a run plus 2 more after the
avalanche, 20 HP, 3 potions, 5 food, one `@` on keyboard turns. No
libraries, no network, no external assets: the whole game is
hand-written JavaScript and DOM `<pre>` text.

## How to play

Serve the game and open it in desktop Chrome:

```
node serve.ts
```

Then open http://localhost:8080. `?seed=` picks the mountain
(default 20261212). `?shot=cover|encounter|return|end` stages a
deterministic screenshot scene (seed 7).

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD / hjkl | Move one tile (one key, one turn) |
| G | Take gear, read the inscribed stone, finish the quest at its `*` marker |
| F | Raise the lantern (scares a cave bat that fears light) |
| W | Use a foe's weakness when it blocks you (sidestep a goat, step aside from a wraith) |
| A | Attack the foe beside you (same as bumping into it) |
| P | Drink a potion (+6 HP) |
| R | Rest and eat (+3 HP, -1 food) |
| X | Wait one turn |
| ? | Help |

## The quest and the gear

Each seed sets exactly one quest: recover the Sun Relic (Summit Door,
region 9), break the Frost Curse (Old Shrine, region 6), or drive out the
Stone Beast (Beast Den, region 7). An inscribed stone in region 2 (Goat
Trail) names the quest target region in plain words: read it with G.

Three pieces of gear gate the dangers, each found in the pass:

- **Warm Cloak** (Goat Trail): without it the Frozen Stair costs 1 HP a turn.
- **Rope** (Frozen Stair): without it the chasm in the Chasm Crossing cannot be crossed.
- **Lantern** (Old Shrine): without it the Lantern Cave is pitch dark, foes are unseen, and you stumble.

## Encounters: a real choice

Every ordinary foe has a weakness, shown in the encounter panel:

- The **cave bat** fears light: raise the lantern (F) and it flees without a fight.
- The **mountain goat** charges in a straight line: sidestep (W) and it rushes past you, crashing into rock if there is no room.
- The **rock wraith** is slow as stone: step aside (W) and let it shamble past.

Fighting works too (bump to attack, 2-4 damage), but the weakness ends
the fight differently, often without a scratch.

## The return journey

Finishing the quest changes the pass: an avalanche blocks two corridors,
a rockfall opens a new shortcut, fresh foes move in, and a banner says the
pass has changed. To win, return to Pine Gate (region 1) alive. Death ends
the run with an outcome screen: cause of death, turns, regions visited,
and quest status.

## Source layout

```
game/
  index.html        the page: map <pre>, side panel <pre>, credits line
  src/
    random.js       seeded RNG (mulberry32)
    world.js        generation, regions, quest, gear, turn rules, pathfinding
    combat.js       enemy types, weaknesses, enemy AI
    render.js       map, side panel, title, outcome and help screens
    input.js        keyboard turns
    shots.js        deterministic ?shot= scenes, staged by a real autopilot
    main.js         bootstrap and game loop
```

Original ASCII art, no external assets. Built by Mirangga Jakti.
