// shots.js: the deterministic screenshot scenes behind ?shot=cover|encounter|
// return|end. Each one plays the real rules forward from a fresh seeded world
// with a simple autopilot (cheapest route to the next goal, fight through
// anything blocking the only way), so the frame is what a short game really
// looks like and the same seed always gives the same frame.
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import {
  adjacentEnemy, drinkPotion, endTurn, enemyAt, findPath, getAction,
  isWalkable, movePlayer, newGame, rest, waitTurn,
} from './world.js';
import { resolveWeakness } from './combat.js';

const SHOT_SEED = 7;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Keep the autopilot alive: a potion when hurt, a rest when safe and hurt. */
function stayAlive(state) {
  const p = state.player;
  if (p.hp <= 8 && p.potions > 0) {
    drinkPotion(state);
    return;
  }
  if (p.hp <= 6 && p.food > 0 && !adjacentEnemy(state)) rest(state);
}

/** The nearest enemy to the player, by Manhattan distance. */
function nearestEnemy(state) {
  let best = null;
  let bestDist = Infinity;
  for (const e of state.enemies) {
    const d = Math.abs(e.x - state.player.x) + Math.abs(e.y - state.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

/** Cheapest route to a tile next to `foe`, or null when none is open. */
function pathToFoe(state, foe) {
  let best = null;
  for (const [dx, dy] of DIRS) {
    const ax = foe.x + dx;
    const ay = foe.y + dy;
    if (!isWalkable(state, ax, ay, false)) continue;
    if (enemyAt(state, ax, ay)) continue;
    const path = findPath(state, state.player.x, state.player.y, ax, ay);
    if (path && (!best || path.length < best.length)) best = path;
  }
  return best;
}

/** Fight `foe` until it falls, the run ends, or `maxTurns` pass. */
function fightEnemy(state, foe, maxTurns) {
  for (let i = 0; i < maxTurns; i += 1) {
    if (state.phase !== 'play') return false;
    if (!state.enemies.includes(foe)) return true;
    stayAlive(state);
    if (state.phase !== 'play') return false;
    if (adjacentEnemy(state) === foe) {
      movePlayer(state, foe.x - state.player.x, foe.y - state.player.y);
      continue;
    }
    const path = pathToFoe(state, foe);
    if (!path || path.length === 0) {
      waitTurn(state);
      continue;
    }
    movePlayer(state, path[0][0], path[0][1]);
  }
  return !state.enemies.includes(foe);
}

/**
 * Walk to (tx, ty) by the cheapest route, fighting through anything that
 * blocks the only way. Returns true when the player arrives.
 */
function walkTo(state, tx, ty, maxSteps) {
  for (let i = 0; i < maxSteps; i += 1) {
    if (state.phase !== 'play') return false;
    if (state.player.x === tx && state.player.y === ty) return true;
    stayAlive(state);
    if (state.phase !== 'play') return false;
    const guard = enemyAt(state, tx, ty);
    if (guard) {
      fightEnemy(state, guard, 30);
      continue;
    }
    const path = findPath(state, state.player.x, state.player.y, tx, ty);
    if (!path || path.length === 0) {
      const foe = nearestEnemy(state);
      if (!foe) return false;
      fightEnemy(state, foe, 30);
      continue;
    }
    // A wraith or goat in the way is slipped past with its weakness, not
    // fought: the pilot saves its strength for the quest.
    const [sx, sy] = path[0];
    const blocker = enemyAt(state, state.player.x + sx, state.player.y + sy);
    if (blocker && (blocker.type === 'wraith' || blocker.type === 'goat')) {
      if (resolveWeakness(state, blocker)) {
        endTurn(state);
        continue;
      }
    }
    movePlayer(state, sx, sy);
  }
  return state.player.x === tx && state.player.y === ty;
}

/** Walk to the item of `kind` and take it with G. */
function fetchGear(state, kind) {
  const item = state.items.find((t) => t.kind === kind);
  if (!item) return false;
  if (!walkTo(state, item.x, item.y, 400)) return false;
  getAction(state);
  return state.player.gear[kind];
}

/** Play the whole quest through, then walk part of the way home. */
function playQuest(state) {
  const stone = state.items.find((t) => t.kind === 'stone');
  if (stone) {
    walkTo(state, stone.x, stone.y, 200);
    getAction(state);
  }
  fetchGear(state, 'cloak');
  fetchGear(state, 'rope');
  fetchGear(state, 'lantern');
  const m = state.quest.marker;
  if (state.quest.key === 'beast') {
    const beast = state.enemies.find((e) => e.type === 'beast');
    if (beast) fightEnemy(state, beast, 60);
  } else {
    walkTo(state, m.x, m.y, 400);
    getAction(state);
  }
  return state.quest.done;
}

/** Walk up to `steps` tiles toward (tx, ty) and stop, mid-journey. */
function walkPartway(state, tx, ty, steps) {
  for (let i = 0; i < steps; i += 1) {
    if (state.phase !== 'play') return;
    const path = findPath(state, state.player.x, state.player.y, tx, ty);
    if (!path || path.length === 0) return;
    movePlayer(state, path[0][0], path[0][1]);
  }
}

/**
 * Set a fresh world to the named scene and return the screen to draw over it.
 * Unknown names stage the cover.
 */
export function stageShot(name) {
  const state = newGame(SHOT_SEED);
  if (name === 'encounter') {
    // Walk up to the goat blocking the way and stop the moment it stands
    // beside the player, with the choice prompt on screen. The autopilot
    // never attacks here, so the foe stays alive; it stops for the goat
    // itself, not for any other foe met on the way (the bat in the dark
    // cave would otherwise end the walk early, unseen).
    state.phase = 'play';
    const foe = state.enemies.find((e) => e.type === 'goat');
    for (let round = 0; round < 8 && state.phase === 'play'; round += 1) {
      if (adjacentEnemy(state) === foe) break;
      stayAlive(state);
      if (state.phase !== 'play') break;
      const path = pathToFoe(state, foe);
      if (!path) break;
      for (const [dx, dy] of path) {
        if (state.phase !== 'play' || adjacentEnemy(state) === foe) break;
        stayAlive(state);
        if (state.phase !== 'play' || adjacentEnemy(state) === foe) break;
        movePlayer(state, dx, dy);
      }
    }
    state.phase = 'play';
    return { state, screen: SCREEN_PLAY };
  }
  if (name === 'return') {
    // Finish the quest, then walk part of the way home through the changed
    // pass: the banner, the blocked corridors and the shortcut all show.
    state.phase = 'play';
    if (playQuest(state)) {
      walkPartway(state, 6, 3, 8);
    }
    state.phase = 'play';
    return { state, screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    // Climb into the Frozen Stair with no Warm Cloak and wait for the cold
    // to end the run: the outcome screen is the shot. The player first
    // takes the lantern, so the dark and the bat do not end the run early;
    // the cold, unguarded by any cloak, is what kills.
    state.phase = 'play';
    fetchGear(state, 'lantern');
    const frozen = { x: 30, y: 4 };
    walkTo(state, frozen.x, frozen.y, 400);
    // The cold takes 1 HP a turn with no cloak, so waiting here ends the
    // run by the rules. If the way in left the player oddly healthy, keep
    // waiting: the outcome screen must show a real death.
    for (let i = 0; i < 300 && state.phase === 'play'; i += 1) waitTurn(state);
    return { state, screen: state.phase === 'over' ? SCREEN_OVER : SCREEN_PLAY };
  }
  // Cover: the title screen over the fresh map, quest panel beside it.
  state.phase = 'title';
  return { state, screen: SCREEN_TITLE };
}
