// input.js: keyboard turns. One key press is one turn, so every move, rest
// and weakness is a decision the player can feel. The mapping is plain data,
// so the browser handler and any test can drive the same keys.
import { adjacentEnemy } from './world.js';
import { resolveWeakness } from './combat.js';
import {
  drinkPotion, endTurn, getAction, movePlayer, rest, useLantern, waitTurn,
} from './world.js';

export const MOVE_KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
};
// Uppercase letters are actions, not moves: W is a foe's weakness, A is
// attack, R rest, F lantern, G get, P potion, X wait. Lowercase moves.

/**
 * Handle one key while playing. Returns 'moved' when the key took a turn,
 * 'help' when the help overlay toggled, 'none' when the key did nothing.
 * `hooks` carries the two things input cannot do itself: showHelp and
 * restart, supplied by main.js.
 */
export function handleKey(state, key, hooks) {
  if (key === '?' || key === '/') {
    hooks.toggleHelp();
    return 'help';
  }
  if (hooks.helpOpen()) return 'none';
  if (state.phase === 'title') {
    state.phase = 'play';
    return 'moved';
  }
  if (state.phase === 'over') {
    if (key === 'r' || key === 'R') hooks.restart();
    return 'none';
  }
  if (MOVE_KEYS[key]) {
    const [dx, dy] = MOVE_KEYS[key];
    movePlayer(state, dx, dy);
    return 'moved';
  }
  const lower = key.toLowerCase();
  if (lower === 'g') {
    getAction(state);
    return 'moved';
  }
  if (lower === 'f') {
    useLantern(state);
    return 'moved';
  }
  if (lower === 'p') {
    drinkPotion(state);
    return 'moved';
  }
  if (lower === 'r') {
    rest(state);
    return 'moved';
  }
  if (lower === 'x') {
    waitTurn(state);
    return 'moved';
  }
  if (lower === 'a') {
    const foe = adjacentEnemy(state);
    if (foe) {
      movePlayer(state, foe.x - state.player.x, foe.y - state.player.y);
      return 'moved';
    }
    return 'none';
  }
  if (lower === 'w') {
    const foe = adjacentEnemy(state);
    if (foe) {
      if (resolveWeakness(state, foe)) {
        // The weakness took the turn: hazards and the other foes still act.
        endTurn(state);
        return 'moved';
      }
      return 'none';
    }
    return 'none';
  }
  return 'none';
}
