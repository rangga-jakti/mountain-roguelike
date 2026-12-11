// world.js: generation of the seeded mountain pass plus the turn rules that move
// the adventurer through it. No DOM here: the state is plain data, so a headless
// playtest (or the screenshot autopilot) can drive it with the same functions
// the browser game uses.
import { RNG } from './random.js';
import { ENEMY_TYPES, enemyTurn } from './combat.js';

export const MAP_W = 40;
export const MAP_H = 22;

// The nine regions, row-major, numbered 1 to 9 for the player. Each room is
// 12 wide and 6 tall, set in a 3 by 3 grid with one wall column/row between.
export const REGIONS = [
  { name: 'Pine Gate', danger: null },
  { name: 'Goat Trail', danger: null },
  { name: 'Frozen Stair', danger: 'frozen' },
  { name: 'Lantern Cave', danger: 'dark' },
  { name: 'Chasm Crossing', danger: 'chasm' },
  { name: 'Old Shrine', danger: null },
  { name: 'Beast Den', danger: null },
  { name: 'Wind Shelf', danger: null },
  { name: 'Summit Door', danger: null },
];

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    target: 8,
    clue: "The Sun Relic waits beyond the Summit Door, region 9.",
    doneText: 'You lift the Sun Relic. Warm light runs down the pass.',
  },
  curse: {
    title: 'Break the Frost Curse',
    target: 5,
    clue: 'The Frost Curse breaks only at the Old Shrine, region 6.',
    doneText: 'You speak the thaw-word. The Frost Curse breaks at the Old Shrine.',
  },
  beast: {
    title: 'Drive out the Stone Beast',
    target: 6,
    clue: 'The Stone Beast nests in the Beast Den, region 7.',
    doneText: 'The Stone Beast is driven out. The Beast Den is quiet.',
  },
};

// Gear found in the pass. Each gates one danger: the cloak the frozen stair,
// the rope the chasm, the lantern the dark cave.
export const GEAR = {
  cloak: { name: 'Warm Cloak', symbol: 'C', region: 1, text: 'a Warm Cloak, thick wool against the cold' },
  rope: { name: 'Rope', symbol: 'R', region: 2, text: 'a coiled Rope, long enough to cross a chasm' },
  lantern: { name: 'Lantern', symbol: 'L', region: 5, text: 'a brass Lantern, its flame steady in the dark' },
};

function roomRect(index) {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return { x0: 1 + col * 13, y0: 1 + row * 7, w: 12, h: 6 };
}

function roomCentre(index) {
  const r = roomRect(index);
  return { x: r.x0 + Math.floor(r.w / 2), y: r.y0 + Math.floor(r.h / 2) };
}

/** Build a fresh seeded game state. */
export function newGame(seed) {
  const rng = new RNG(seed);
  const grid = [];
  for (let y = 0; y < MAP_H; y += 1) grid.push(new Array(MAP_W).fill('#'));

  const corridors = [];
  const carve = (x, y, ch) => {
    grid[y][x] = ch;
  };

  // Carve the nine rooms.
  for (let i = 0; i < 9; i += 1) {
    const r = roomRect(i);
    for (let y = r.y0; y < r.y0 + r.h; y += 1) {
      for (let x = r.x0; x < r.x0 + r.w; x += 1) carve(x, y, '.');
    }
  }

  // Candidate links between neighbouring regions; a shuffled spanning tree
  // (8 links) plus two extra links so the pass has loops, never a dead maze.
  const edges = [];
  for (let i = 0; i < 9; i += 1) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    if (col < 2) edges.push([i, i + 1]);
    if (row < 2) edges.push([i, i + 3]);
  }
  const parent = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const linkTiles = (a, b) => {
    const tiles = [];
    const ca = roomCentre(a);
    const cb = roomCentre(b);
    if (ca.y === cb.y) {
      const x0 = Math.min(ca.x, cb.x);
      const x1 = Math.max(ca.x, cb.x);
      for (let x = x0; x <= x1; x += 1) tiles.push([x, ca.y]);
    } else {
      const y0 = Math.min(ca.y, cb.y);
      const y1 = Math.max(ca.y, cb.y);
      for (let y = y0; y <= y1; y += 1) tiles.push([ca.x, y]);
    }
    return tiles;
  };
  const carveCorridor = (a, b) => {
    const tiles = linkTiles(a, b);
    for (const [x, y] of tiles) {
      if (grid[y][x] === '#') carve(x, y, '+');
    }
    corridors.push({ a, b, tiles, blocked: false });
  };
  for (const [a, b] of rng.shuffle(edges)) {
    if (find(a) !== find(b)) {
      parent[find(a)] = find(b);
      carveCorridor(a, b);
    }
  }
  const rest = edges.filter(([a, b]) => !corridors.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a)));
  for (const [a, b] of rng.shuffle(rest).slice(0, 2)) carveCorridor(a, b);

  // The chasm: a band of '^' across the Chasm Crossing (region 5). It is only
  // crossable with the rope, so the room is a wall of air until you have one.
  const chasm = roomRect(4);
  for (let x = chasm.x0 + 1; x < chasm.x0 + chasm.w - 1; x += 1) carve(x, chasm.y0 + 3, '^');

  const state = {
    seed,
    rng,
    grid,
    corridors,
    player: {
      x: 0, y: 0, hp: 20, maxHp: 20, potions: 3, food: 5,
      gear: { cloak: false, rope: false, lantern: false },
      region: 0,
    },
    enemies: [],
    items: [],
    quest: null,
    clue: { read: false, text: '' },
    turns: 0,
    log: [],
    phase: 'title',
    changed: false,
    changedText: '',
    visited: [0],
    outcome: null,
    cause: '',
    kills: 0,
    darkSteps: 0,
  };

  // The adventurer starts in Pine Gate, region 1.
  const start = roomCentre(0);
  state.player.x = start.x;
  state.player.y = start.y;

  // One quest per seed.
  const questKey = rng.pick(['relic', 'curse', 'beast']);
  const quest = QUESTS[questKey];
  const marker = roomCentre(quest.target);
  state.quest = {
    key: questKey,
    title: quest.title,
    target: quest.target,
    targetName: REGIONS[quest.target].name,
    marker: { x: marker.x, y: marker.y },
    done: false,
    doneText: quest.doneText,
  };
  state.clue.text = `The stone reads: "${quest.clue}"`;

  // The inscribed stone stands in region 2 (Goat Trail) and names the quest
  // target region in plain words. Gear lies where the brief puts it.
  const placeInRegion = (region, taken) => {
    const r = roomRect(region);
    for (let tries = 0; tries < 40; tries += 1) {
      const x = rng.int(r.x0 + 1, r.x0 + r.w - 2);
      const y = rng.int(r.y0 + 1, r.y0 + r.h - 2);
      if (grid[y][x] !== '.') continue;
      if (x === state.player.x && y === state.player.y) continue;
      if (taken.some((t) => t.x === x && t.y === y)) continue;
      if (x === marker.x && y === marker.y) continue;
      return { x, y };
    }
    return { x: r.x0 + 1, y: r.y0 + 1 };
  };
  const taken = [];
  const stoneAt = placeInRegion(1, taken);
  taken.push(stoneAt);
  state.items.push({ x: stoneAt.x, y: stoneAt.y, kind: 'stone', symbol: 'T', name: 'Inscribed Stone' });
  for (const key of ['cloak', 'rope', 'lantern']) {
    const g = GEAR[key];
    const at = placeInRegion(g.region, taken);
    taken.push(at);
    state.items.push({ x: at.x, y: at.y, kind: key, symbol: g.symbol, name: g.name });
  }

  // Enemies. Two of them stand in corridors, blocking the way through; the
  // rest wait in their regions. The Stone Beast only appears for its quest.
  // A corridor that this seed did not carve holds no foe: the foe waits in
  // its region instead, never on the player's start tile or in a wall.
  const spawn = (type, x, y) => {
    const def = ENEMY_TYPES[type];
    state.enemies.push({ type, x, y, hp: def.hp, maxHp: def.hp, scared: 0, acted: false, slowTick: false });
    taken.push({ x, y });
  };
  const doorTile = (a, b) => {
    const c = corridors.find((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a));
    if (!c) return null;
    const mid = c.tiles[Math.floor(c.tiles.length / 2)];
    return { x: mid[0], y: mid[1] };
  };
  const goatDoor = doorTile(0, 1);
  if (goatDoor) spawn('goat', goatDoor.x, goatDoor.y);
  else {
    const at = placeInRegion(1, taken);
    spawn('goat', at.x, at.y);
  }
  const wraithDoor = doorTile(1, 2);
  if (wraithDoor) spawn('wraith', wraithDoor.x, wraithDoor.y);
  else {
    const at = placeInRegion(2, taken);
    spawn('wraith', at.x, at.y);
  }
  const batAt = placeInRegion(3, taken);
  spawn('bat', batAt.x, batAt.y);
  const wraithAt = placeInRegion(4, taken);
  spawn('wraith', wraithAt.x, wraithAt.y);
  const goatAt = placeInRegion(7, taken);
  spawn('goat', goatAt.x, goatAt.y);
  if (questKey === 'beast') {
    spawn('beast', marker.x, marker.y);
  } else {
    const denAt = placeInRegion(6, taken);
    spawn('wraith', denAt.x, denAt.y);
  }

  state.log.push('You stand at Pine Gate. The mountain calls.');
  state.log.push(`Quest: ${state.quest.title}. Find the inscribed stone.`);
  return state;
}

// ---- map helpers ----

export function inBounds(x, y) {
  return x >= 0 && x < MAP_W && y >= 0 && y < MAP_H;
}

export function tileAt(state, x, y) {
  return inBounds(x, y) ? state.grid[y][x] : '#';
}

/** The region index whose room contains (x, y), or -1 for corridors and walls. */
export function regionAt(x, y) {
  for (let i = 0; i < 9; i += 1) {
    const r = roomRect(i);
    if (x >= r.x0 && x < r.x0 + r.w && y >= r.y0 && y < r.y0 + r.h) return i;
  }
  return -1;
}

export function enemyAt(state, x, y) {
  return state.enemies.find((e) => e.x === x && e.y === y) || null;
}

export function itemAt(state, x, y) {
  return state.items.find((t) => t.x === x && t.y === y) || null;
}

/** Whether a creature may step on (x, y). The rope opens the chasm; bats fly. */
export function isWalkable(state, x, y, flyer) {
  if (!inBounds(x, y)) return false;
  const t = tileAt(state, x, y);
  if (t === '#' || t === 'X') return false;
  if (t === '^' && !flyer && !state.player.gear.rope) return false;
  return true;
}

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 8) state.log.shift();
}

/** The enemy next to the player, if any: the encounter the panel shows. */
export function adjacentEnemy(state) {
  const p = state.player;
  for (const e of state.enemies) {
    if (Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1) return e;
  }
  return null;
}

/** The danger of the region the player stands in, if any. */
export function currentDanger(state) {
  const r = regionAt(state.player.x, state.player.y);
  return r === -1 ? null : REGIONS[r].danger;
}

function hazardStep(state) {
  const danger = currentDanger(state);
  const p = state.player;
  if (danger === 'frozen' && !p.gear.cloak) {
    p.hp -= 1;
    log(state, 'The cold of the Frozen Stair bites you. (-1 HP)');
    if (p.hp <= 0) return die(state, 'frozen on the Frozen Stair without a Warm Cloak');
  }
  if (danger === 'dark' && !p.gear.lantern) {
    state.darkSteps += 1;
    if (state.darkSteps % 2 === 0) {
      p.hp -= 1;
      log(state, 'You stumble in the dark of the Lantern Cave. (-1 HP)');
      if (p.hp <= 0) return die(state, 'lost in the dark of the Lantern Cave without a Lantern');
    }
  }
  return false;
}

export function die(state, cause) {
  state.phase = 'over';
  state.outcome = 'dead';
  state.cause = cause;
  log(state, `You died: ${cause}.`);
  return true;
}

function win(state) {
  state.phase = 'over';
  state.outcome = 'victory';
  log(state, 'You return to Pine Gate alive. The mountain lets you go.');
  return true;
}

// ---- the return journey: the pass changes behind the player ----

function regionsConnected(state, blocked) {
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length > 0) {
    const n = stack.pop();
    for (const c of state.corridors) {
      if (blocked.has(c) || c.blocked) continue;
      const other = c.a === n ? c.b : c.b === n ? c.a : -1;
      if (other !== -1 && !seen.has(other)) {
        seen.add(other);
        stack.push(other);
      }
    }
  }
  return seen.size === 9;
}

export function triggerReturnChange(state) {
  if (state.changed) return;
  state.changed = true;
  // An avalanche blocks two corridors, but never ones whose loss would cut a
  // region off from the way home: the pass must stay crossable.
  const order = state.rng.shuffle(state.corridors.slice());
  const blocked = new Set();
  for (const c of order) {
    if (blocked.size >= 2) break;
    const trial = new Set(blocked);
    trial.add(c);
    if (regionsConnected(state, trial)) blocked.add(c);
  }
  for (const c of blocked) {
    c.blocked = true;
    for (const [x, y] of c.tiles) {
      if (state.grid[y][x] === '+') state.grid[y][x] = 'X';
    }
  }
  // A rockfall opens a new shortcut: a tunnel from the Frozen Stair down
  // through to the Beast Den, cut straight through the rock. It clears
  // rubble where it crosses a blocked corridor, so the new way is open.
  const from = roomCentre(2);
  const to = roomCentre(6);
  let x = from.x;
  let y = from.y;
  while (x !== to.x) {
    if (state.grid[y][x] === '#' || state.grid[y][x] === 'X') state.grid[y][x] = '+';
    x += Math.sign(to.x - x);
  }
  while (y !== to.y) {
    if (state.grid[y][x] === '#' || state.grid[y][x] === 'X') state.grid[y][x] = '+';
    y += Math.sign(to.y - y);
  }
  // Fresh trouble moves into the changed pass.
  const spawnSpot = (region) => {
    const r = roomRect(region);
    for (let tries = 0; tries < 30; tries += 1) {
      const sx = state.rng.int(r.x0 + 1, r.x0 + r.w - 2);
      const sy = state.rng.int(r.y0 + 1, r.y0 + r.h - 2);
      if (state.grid[sy][sx] !== '.') continue;
      if (enemyAt(state, sx, sy) || (sx === state.player.x && sy === state.player.y)) continue;
      return { x: sx, y: sy };
    }
    return { x: r.x0 + 1, y: r.y0 + 1 };
  };
  const fresh = state.rng.shuffle(['bat', 'wraith', 'goat']).slice(0, 2);
  fresh.forEach((type, i) => {
    const at = spawnSpot([3, 4][i]);
    const def = ENEMY_TYPES[type];
    state.enemies.push({ type, x: at.x, y: at.y, hp: def.hp, maxHp: def.hp, scared: 0, acted: false, slowTick: false });
  });
  state.changedText = 'THE PASS HAS CHANGED: an avalanche blocks two corridors, a rockfall opened a shortcut, and new things stir in the dark.';
  log(state, state.changedText);
}

// ---- player actions: each costs one turn unless it says otherwise ----

export function endTurn(state) {
  state.turns += 1;
  if (hazardStep(state)) return;
  enemyTurn(state);
  if (state.player.hp <= 0 && state.phase !== 'over') die(state, 'your wounds overcame you');
  // Coming home with the quest done ends the run in victory.
  if (state.phase === 'play' && state.quest.done && state.player.region === 0) win(state);
}

export function enterRegion(state) {
  const r = regionAt(state.player.x, state.player.y);
  if (r !== -1 && r !== state.player.region) {
    state.player.region = r;
    if (!state.visited.includes(r)) {
      state.visited.push(r);
      log(state, `You enter ${REGIONS[r].name} (region ${r + 1} of 9).`);
    }
  }
}

/** One step. Returns true when the step (or the fight it started) took a turn. */
export function movePlayer(state, dx, dy) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  const nx = p.x + dx;
  const ny = p.y + dy;
  const foe = enemyAt(state, nx, ny);
  if (foe) {
    attack(state, foe);
    endTurn(state);
    return true;
  }
  if (!inBounds(nx, ny) || tileAt(state, nx, ny) === '#') {
    log(state, 'Solid rock. No way through.');
    return false;
  }
  if (tileAt(state, nx, ny) === 'X') {
    log(state, 'Rubble from the avalanche blocks the corridor.');
    return false;
  }
  if (tileAt(state, nx, ny) === '^' && !p.gear.rope) {
    log(state, 'The chasm yawns below. You need a Rope to cross.');
    return false;
  }
  p.x = nx;
  p.y = ny;
  enterRegion(state);
  const here = itemAt(state, nx, ny);
  if (here && here.kind === 'stone' && !state.clue.read) log(state, 'An inscribed stone stands here. Press G to read it.');
  if (here && GEAR[here.kind]) log(state, `Here lies ${GEAR[here.kind].text}. Press G to take it.`);
  if (nx === state.quest.marker.x && ny === state.quest.marker.y && !state.quest.done && state.quest.key !== 'beast') {
    log(state, 'The quest waits here. Press G.');
  }
  endTurn(state);
  return true;
}

/** The player's attack on an adjacent enemy (a bump, or the A key). */
export function attack(state, foe) {
  const def = ENEMY_TYPES[foe.type];
  const dmg = state.rng.int(2, 4);
  foe.hp -= dmg;
  log(state, `You strike the ${def.name} for ${dmg}. (${Math.max(0, foe.hp)}/${foe.maxHp} HP)`);
  if (foe.hp <= 0) {
    state.enemies = state.enemies.filter((e) => e !== foe);
    state.kills += 1;
    log(state, `The ${def.name} falls.`);
    if (foe.type === 'beast' && state.quest.key === 'beast' && !state.quest.done) {
      state.quest.done = true;
      log(state, state.quest.doneText);
      triggerReturnChange(state);
    }
  }
}

/** G: take gear, read the stone, or finish the quest at its marker. */
export function getAction(state) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  const here = itemAt(state, p.x, p.y);
  if (here && GEAR[here.kind]) {
    p.gear[here.kind] = true;
    state.items = state.items.filter((t) => t !== here);
    log(state, `You take ${GEAR[here.kind].text}.`);
    endTurn(state);
    return true;
  }
  // The stone can be read from beside it as well as from its own tile.
  const stone = state.items.find((t) => t.kind === 'stone');
  if (stone && Math.abs(stone.x - p.x) + Math.abs(stone.y - p.y) <= 1 && !state.clue.read) {
    state.clue.read = true;
    log(state, state.clue.text);
    endTurn(state);
    return true;
  }
  const m = state.quest.marker;
  if (!state.quest.done && state.quest.key !== 'beast' && Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 1) {
    state.quest.done = true;
    log(state, state.quest.doneText);
    triggerReturnChange(state);
    endTurn(state);
    return true;
  }
  log(state, 'Nothing here to take.');
  return false;
}

/** F: raise the lantern. A cave bat that fears light is scared off. */
export function useLantern(state) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  if (!p.gear.lantern) {
    log(state, 'You have no lantern to raise.');
    return false;
  }
  const foe = adjacentEnemy(state);
  if (foe && foe.type === 'bat') {
    foe.scared = 5;
    log(state, 'You raise the lantern. The cave bat shrieks and flees the light.');
    endTurn(state);
    return true;
  }
  log(state, 'You raise the lantern. Its light steadies you; nothing stirs.');
  endTurn(state);
  return true;
}

/** R: rest a turn, eating food to recover. */
export function rest(state) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  if (p.food <= 0) {
    log(state, 'You have no food left to rest on.');
    return false;
  }
  p.food -= 1;
  p.hp = Math.min(p.maxHp, p.hp + 3);
  log(state, `You rest and eat. (+3 HP, food ${p.food} left)`);
  endTurn(state);
  return true;
}

/** P: drink a potion. */
export function drinkPotion(state) {
  if (state.phase !== 'play') return false;
  const p = state.player;
  if (p.potions <= 0) {
    log(state, 'You have no potions left.');
    return false;
  }
  p.potions -= 1;
  p.hp = Math.min(p.maxHp, p.hp + 6);
  log(state, `You drink a potion. (+6 HP, ${p.potions} left)`);
  endTurn(state);
  return true;
}

/** X: wait one turn in place (lets a slow foe pass). */
export function waitTurn(state) {
  if (state.phase !== 'play') return false;
  log(state, 'You wait, still as stone.');
  endTurn(state);
  return true;
}

// ---- pathfinding for the screenshot autopilot (and any later AI) ----

/**
 * Cheapest route from (sx, sy) to (tx, ty) as a list of [dx, dy] steps.
 * Danger regions cost extra without the gear that tames them, so the pilot
 * walks around the cold and the dark instead of through them. Returns null
 * when no route exists.
 */
export function findPath(state, sx, sy, tx, ty) {
  const key = (x, y) => `${x},${y}`;
  const cost = new Map([[key(sx, sy), 0]]);
  const came = new Map();
  const open = [[0, sx, sy]];
  const dangerCost = (x, y) => {
    const r = regionAt(x, y);
    if (r === -1) return 1;
    const d = REGIONS[r].danger;
    if (d === 'frozen' && !state.player.gear.cloak) return 6;
    if (d === 'dark' && !state.player.gear.lantern) return 6;
    return 1;
  };
  while (open.length > 0) {
    open.sort((a, b) => a[0] - b[0]);
    const [c, x, y] = open.shift();
    if (x === tx && y === ty) {
      const steps = [];
      let cur = key(tx, ty);
      while (cur !== key(sx, sy)) {
        const [px, py] = came.get(cur);
        steps.unshift([Number(cur.split(',')[0]) - px, Number(cur.split(',')[1]) - py]);
        cur = key(px, py);
      }
      return steps;
    }
    if (c > (cost.get(key(x, y)) ?? Infinity)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!isWalkable(state, nx, ny, false)) continue;
      // A foe in the way is not a wall: it costs a fight to pass, so the
      // pilot would rather fight one goat than walk the long dark way round.
      const foeCost = enemyAt(state, nx, ny) ? 50 : 0;
      const nc = c + dangerCost(nx, ny) + foeCost;
      if (nc < (cost.get(key(nx, ny)) ?? Infinity)) {
        cost.set(key(nx, ny), nc);
        came.set(key(nx, ny), [x, y]);
        open.push([nc, nx, ny]);
      }
    }
  }
  return null;
}
