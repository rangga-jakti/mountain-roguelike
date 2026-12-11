// combat.js: the mountain's inhabitants, their weaknesses, and how they move.
// Every ordinary encounter offers a real tactical choice, shown in the panel:
// the weakness is not a flavour line, it changes how the fight ends.
import { die, enemyAt, enterRegion, isWalkable, log } from './world.js';

export const ENEMY_TYPES = {
  bat: {
    name: 'cave bat', symbol: 'b', hp: 4, dmg: [1, 2],
    weakness: 'Fears light: raise the lantern (F) to scare it off without a fight.',
    weaknessKey: 'F',
  },
  goat: {
    name: 'mountain goat', symbol: 'g', hp: 6, dmg: [2, 3],
    weakness: 'Charges in a straight line: sidestep (W) and it crashes past you.',
    weaknessKey: 'W',
  },
  wraith: {
    name: 'rock wraith', symbol: 'w', hp: 8, dmg: [2, 3],
    weakness: 'Slow as stone: step aside (W) and let it shamble past.',
    weaknessKey: 'W',
  },
  beast: {
    name: 'Stone Beast', symbol: 'B', hp: 12, dmg: [3, 4],
    weakness: 'No weakness: it guards the den. Fight it, or lure it from the door.',
    weaknessKey: null,
  },
};

/** The choices the panel offers against `foe`, each with its key and its cost. */
export function encounterOptions(state, foe) {
  const def = ENEMY_TYPES[foe.type];
  const options = [
    { key: 'A', label: `Attack the ${def.name} (2-4 damage)` },
    { key: 'X', label: 'Wait and let it act' },
  ];
  if (foe.type === 'bat') {
    options.splice(1, 0, {
      key: 'F',
      label: state.player.gear.lantern
        ? 'Raise the lantern: the bat fears light and flees'
        : 'Raise the lantern: you have none, so this fails',
    });
  } else if (foe.type === 'goat') {
    options.splice(1, 0, { key: 'W', label: 'Sidestep: the goat charges past you in a straight line' });
  } else if (foe.type === 'wraith') {
    options.splice(1, 0, { key: 'W', label: 'Step aside: the slow wraith shambles past you' });
  }
  return options;
}

/**
 * Step aside from `foe`: the player dodges one tile to the side, and the foe
 * rushes `steps` tiles forward through the tile the player just left. A goat
 * that runs out of room crashes into the rock for 2 damage. Returns a line
 * for the log, or null when there is no room to dodge.
 */
function stepAside(state, foe, steps, crash) {
  const p = state.player;
  const def = ENEMY_TYPES[foe.type];
  const dx = Math.sign(p.x - foe.x);
  const dy = Math.sign(p.y - foe.y);
  const stepX = dx !== 0 ? dx : 0;
  const stepY = dx !== 0 ? 0 : dy;
  // The two tiles to the side, perpendicular to the foe's line of approach.
  const sides = [[-stepY, stepX], [stepY, -stepX]];
  for (const [sx, sy] of sides) {
    const px = p.x + sx;
    const py = p.y + sy;
    if (!isWalkable(state, px, py, false) || enemyAt(state, px, py)) continue;
    p.x = px;
    p.y = py;
    enterRegion(state);
    let moved = 0;
    let crashed = false;
    for (let i = 0; i < steps; i += 1) {
      const nx = foe.x + stepX;
      const ny = foe.y + stepY;
      if (!isWalkable(state, nx, ny, false) || enemyAt(state, nx, ny)) {
        crashed = true;
        break;
      }
      foe.x = nx;
      foe.y = ny;
      moved += 1;
    }
    if (moved === 0) {
      // No room even for the first step: undo the dodge.
      p.x -= sx;
      p.y -= sy;
      continue;
    }
    foe.acted = true;
    if (crash && crashed) {
      foe.hp -= 2;
      if (foe.hp <= 0) {
        state.enemies = state.enemies.filter((e) => e !== foe);
        state.kills += 1;
        return `You sidestep. The ${def.name} charges past and crashes into the rock! It falls, stunned by its own charge.`;
      }
      return `You sidestep. The ${def.name} charges past and crashes into the rock! (-2 HP)`;
    }
    if (foe.type === 'goat') return 'You sidestep. The goat charges past you in a straight line.';
    return 'You step aside. The rock wraith shambles slowly past you.';
  }
  return null;
}

/**
 * W (or F for the bat): use the foe's weakness. Returns true when the move
 * took a turn. A goat that charges past into a wall crashes and is hurt.
 */
export function resolveWeakness(state, foe) {
  const p = state.player;
  const def = ENEMY_TYPES[foe.type];
  if (foe.type === 'bat') {
    if (!p.gear.lantern) {
      log(state, 'You have no lantern. The bat is not afraid of you.');
      return false;
    }
    foe.scared = 5;
    log(state, 'You raise the lantern. The cave bat shrieks and flees the light.');
    return true;
  }
  if (foe.type === 'goat' || foe.type === 'wraith') {
    const line = stepAside(state, foe, 2, foe.type === 'goat');
    if (line === null) {
      log(state, 'No room to step aside: the foe has you cornered.');
      return false;
    }
    log(state, line);
    return true;
  }
  log(state, `The ${def.name} has no weakness to use.`);
  return false;
}

/** One greedy step toward (tx, ty) that stays on walkable ground, or null. */
function stepToward(state, e, tx, ty, flyer) {
  const options = [];
  const dx = Math.sign(tx - e.x);
  const dy = Math.sign(ty - e.y);
  if (dx !== 0) options.push([dx, 0]);
  if (dy !== 0) options.push([0, dy]);
  if (dx !== 0) options.push([0, dy === 0 ? 1 : dy]);
  if (dy !== 0) options.push([dx === 0 ? 1 : dx, 0]);
  for (const [sx, sy] of options) {
    const nx = e.x + sx;
    const ny = e.y + sy;
    if (!isWalkable(state, nx, ny, flyer)) continue;
    if (enemyAt(state, nx, ny)) continue;
    if (nx === state.player.x && ny === state.player.y) continue;
    return [sx, sy];
  }
  return null;
}

/** One step away from the player, for a scared bat. */
function stepAway(state, e) {
  const p = state.player;
  const options = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let best = null;
  let bestDist = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
  for (const [sx, sy] of options) {
    const nx = e.x + sx;
    const ny = e.y + sy;
    if (!isWalkable(state, nx, ny, true)) continue;
    if (enemyAt(state, nx, ny)) continue;
    if (nx === p.x && ny === p.y) continue;
    const d = Math.abs(nx - p.x) + Math.abs(ny - p.y);
    if (d > bestDist) {
      bestDist = d;
      best = [sx, sy];
    }
  }
  return best;
}

/** Every enemy takes its turn after the player acts. */
export function enemyTurn(state) {
  const p = state.player;
  for (const e of state.enemies.slice()) {
    if (state.phase !== 'play') return;
    if (e.acted) {
      e.acted = false;
      continue;
    }
    if (e.scared > 0) {
      e.scared -= 1;
      const away = stepAway(state, e);
      if (away) {
        e.x += away[0];
        e.y += away[1];
      }
      continue;
    }
    const dist = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
    const def = ENEMY_TYPES[e.type];
    if (dist === 1) {
      const dmg = state.rng.int(def.dmg[0], def.dmg[1]);
      p.hp -= dmg;
      log(state, `The ${def.name} hits you for ${dmg}. (${Math.max(0, p.hp)}/${p.maxHp} HP)`);
      if (p.hp <= 0) {
        die(state, `slain by a ${def.name}`);
        return;
      }
      continue;
    }
    if (e.type === 'wraith') {
      // Slow as stone: it moves only every other turn.
      e.slowTick = !e.slowTick;
      if (!e.slowTick || dist > 5) continue;
    } else if (dist > 6) {
      continue;
    }
    if (e.type === 'goat' && (e.x === p.x || e.y === p.y)) {
      // A clear straight line: the goat charges two tiles at you.
      const dx = Math.sign(p.x - e.x);
      const dy = Math.sign(p.y - e.y);
      for (let i = 0; i < 2; i += 1) {
        const nx = e.x + dx;
        const ny = e.y + dy;
        if (!isWalkable(state, nx, ny, false) || enemyAt(state, nx, ny)) break;
        if (nx === p.x && ny === p.y) break;
        e.x = nx;
        e.y = ny;
      }
      if (Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1) {
        const dmg = state.rng.int(def.dmg[0], def.dmg[1]);
        p.hp -= dmg;
        log(state, `The mountain goat charges into you for ${dmg}. (${Math.max(0, p.hp)}/${p.maxHp} HP)`);
        if (p.hp <= 0) {
          die(state, 'trampled by a mountain goat');
          return;
        }
      } else {
        log(state, 'The mountain goat paws the ground, lining up a charge.');
      }
      continue;
    }
    const step = stepToward(state, e, p.x, p.y, e.type === 'bat');
    if (step) {
      e.x += step[0];
      e.y += step[1];
    }
  }
}
