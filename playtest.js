// playtest.js: rule and keyboard checks for the mountain game. Run with:
//   node --experimental-vm-modules playtest.js  (plain node works: ES modules)
// Exits non-zero on the first failure, prints the count on success.
import {
  MAP_W, MAP_H, REGIONS, newGame, regionAt, tileAt, isWalkable, movePlayer,
  getAction, useLantern, rest, drinkPotion, waitTurn, findPath, die,
  triggerReturnChange, adjacentEnemy, enemyAt, enterRegion, endTurn,
} from './game/src/world.js';
import { ENEMY_TYPES, enemyTurn, resolveWeakness, encounterOptions } from './game/src/combat.js';
import { renderMap, renderMapHtml, renderPanel, renderTitle, renderOutcome, renderHelp, PANEL_WIDTH } from './game/src/render.js';
import { handleKey, MOVE_KEYS } from './game/src/input.js';
import { stageShot } from './game/src/shots.js';

let n = 0;
function ok(cond, label) {
  n += 1;
  if (!cond) {
    console.error(`FAIL #${n}: ${label}`);
    process.exit(1);
  }
}
function eq(a, b, label) { ok(a === b, `${label} (got ${a}, want ${b})`); }

// ---- generation ----
const s7 = newGame(7);
eq(MAP_W, 40, 'map width');
eq(MAP_H, 22, 'map height');
eq(s7.quest.key, 'relic', 'seed 7 quest is relic');
eq(s7.quest.target, 8, 'relic target is region 9');
eq(s7.quest.targetName, 'Summit Door', 'relic target name');
ok(s7.clue.text.includes('Summit Door'), 'clue names the target region');
eq(s7.player.x, 7, 'player starts at Pine Gate centre x');
eq(s7.player.y, 4, 'player starts at Pine Gate centre y');
eq(s7.player.hp, 20, 'player starts at 20 HP');
eq(s7.items.filter((t) => t.kind === 'stone').length, 1, 'one inscribed stone');
for (const k of ['cloak', 'rope', 'lantern']) {
  eq(s7.items.filter((t) => t.kind === k).length, 1, `one ${k} in the pass`);
}
ok(s7.enemies.length >= 5, 'at least five foes');
ok(s7.enemies.every((e) => tileAt(s7, e.x, e.y) !== '#'), 'no foe in a wall');
const s7b = newGame(7);
eq(JSON.stringify(s7.grid), JSON.stringify(s7b.grid), 'same seed builds the same mountain');
// Every region reachable from the start on foot.
{
  const seen = new Set(['7,4']);
  const q = [[7, 4]];
  while (q.length > 0) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (tileAt(s7, nx, ny) === '#' || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      q.push([nx, ny]);
    }
  }
  for (let i = 0; i < 9; i += 1) {
    const cx = 1 + (i % 3) * 13 + 6, cy = 1 + Math.floor(i / 3) * 7 + 3;
    ok(seen.has(`${cx},${cy}`), `region ${i + 1} reachable`);
  }
}
// The chasm blocks without a rope.
{
  const chasm = s7.grid.flat().filter((t) => t === '^').length;
  ok(chasm >= 8, 'chasm band exists');
  const st = newGame(7);
  st.phase = 'play';
  st.enemies = [];
  // The chasm band crosses region 5 at y 11, x 15 to 24: stand just above it.
  st.player.x = 20; st.player.y = 10;
  ok(!isWalkable(st, 20, 11, false), 'chasm not walkable without rope');
  st.player.gear.rope = true;
  ok(isWalkable(st, 20, 11, false), 'chasm walkable with rope');
}
// ---- hazards ----
{
  const st = newGame(7);
  st.phase = 'play';
  st.enemies = [];
  st.player.x = 30; st.player.y = 4; // Frozen Stair
  eq(regionAt(30, 4), 2, 'frozen tile is region 3');
  const hp = st.player.hp;
  waitTurn(st);
  eq(st.player.hp, hp - 1, 'cold bites without a cloak');
  st.player.gear.cloak = true;
  waitTurn(st);
  eq(st.player.hp, hp - 1, 'no cold damage with a cloak');
}
{
  const st = newGame(7);
  st.phase = 'play';
  st.enemies = [];
  st.player.x = 7; st.player.y = 11; // Lantern Cave
  eq(regionAt(7, 11), 3, 'dark tile is region 4');
  const hp = st.player.hp;
  waitTurn(st); waitTurn(st);
  eq(st.player.hp, hp - 1, 'dark stumbles every second step without a lantern');
}
// ---- actions ----
{
  const st = newGame(7);
  st.phase = 'play';
  const cloak = st.items.find((t) => t.kind === 'cloak');
  st.player.x = cloak.x; st.player.y = cloak.y;
  ok(getAction(st), 'G takes the cloak');
  ok(st.player.gear.cloak, 'cloak is worn');
  eq(st.items.filter((t) => t.kind === 'cloak').length, 0, 'cloak leaves the floor');
  const stone = st.items.find((t) => t.kind === 'stone');
  st.player.x = stone.x; st.player.y = stone.y;
  ok(getAction(st), 'G reads the stone');
  ok(st.clue.read, 'clue is read');
  eq(getAction(st), false, 'G with nothing here fails');
}
{
  const st = newGame(7);
  st.phase = 'play';
  st.player.food = 0;
  eq(rest(st), false, 'rest without food fails');
  st.player.food = 2; st.player.hp = 10;
  ok(rest(st), 'rest eats and heals');
  eq(st.player.hp, 13, 'rest heals 3');
  eq(st.player.food, 1, 'rest eats 1 food');
  st.player.potions = 0;
  eq(drinkPotion(st), false, 'potion without potions fails');
  st.player.potions = 1; st.player.hp = 10;
  ok(drinkPotion(st), 'potion drinks');
  eq(st.player.hp, 16, 'potion heals 6');
  const t = st.turns;
  ok(waitTurn(st), 'wait takes a turn');
  eq(st.turns, t + 1, 'wait advances the turn counter');
  eq(useLantern(st), false, 'lantern without a lantern fails');
  st.player.gear.lantern = true;
  ok(useLantern(st), 'lantern raises with a lantern');
}
// ---- combat and weaknesses ----
{
  const st = newGame(7);
  st.phase = 'play';
  const foe = st.enemies.find((e) => e.type === 'goat');
  st.player.x = foe.x + 1; st.player.y = foe.y;
  const hp = foe.hp;
  movePlayer(st, -1, 0);
  ok(foe.hp < hp, 'bump attacks the foe');
}
{
  const st = newGame(7);
  st.phase = 'play';
  // The room goat (Wind Shelf, region 8) has open floor to sidestep into;
  // the corridor goat has solid rock on both sides, so it cannot be dodged.
  const foe = st.enemies.find((e) => e.type === 'goat' && regionAt(e.x, e.y) === 7);
  ok(foe, 'a goat waits in the Wind Shelf');
  st.player.x = foe.x + 1; st.player.y = foe.y;
  const px = st.player.x;
  ok(resolveWeakness(st, foe), 'goat weakness works');
  ok(st.player.x !== px || st.player.y !== foe.y, 'sidestep moves the player');
  const bat = st.enemies.find((e) => e.type === 'bat');
  st.player.x = bat.x + 1; st.player.y = bat.y;
  eq(resolveWeakness(st, bat), false, 'bat weakness needs a lantern');
  st.player.gear.lantern = true;
  ok(resolveWeakness(st, bat), 'bat weakness works with a lantern');
  eq(bat.scared, 5, 'bat is scared for 5 turns');
  const foe2 = st.enemies.find((e) => e.type === 'wraith' && regionAt(e.x, e.y) === 4);
  ok(foe2, 'a wraith waits in the Chasm Crossing');
  st.player.x = foe2.x + 1; st.player.y = foe2.y;
  ok(resolveWeakness(st, foe2), 'wraith weakness works');
}
{
  const st = newGame(7);
  st.phase = 'play';
  const foe = st.enemies.find((e) => e.type === 'goat');
  st.player.x = foe.x + 1; st.player.y = foe.y;
  const opts = encounterOptions(st, foe);
  ok(opts.some((o) => o.key === 'W'), 'goat encounter offers W');
  ok(opts.some((o) => o.key === 'A'), 'encounter offers A');
  eq(ENEMY_TYPES.bat.hp, 4, 'bat has 4 HP');
  eq(ENEMY_TYPES.beast.hp, 12, 'beast has 12 HP');
}
// ---- death, win, return change ----
{
  const st = newGame(7);
  st.phase = 'play';
  die(st, 'test death');
  eq(st.phase, 'over', 'death ends the run');
  eq(st.outcome, 'dead', 'death outcome');
  eq(st.cause, 'test death', 'death cause recorded');
}
{
  const st = newGame(7);
  st.phase = 'play';
  st.quest.done = true;
  st.player.region = 0;
  endTurn(st);
  eq(st.phase, 'over', 'coming home with the quest done wins');
  eq(st.outcome, 'victory', 'victory outcome');
}
{
  const st = newGame(7);
  const before = st.enemies.length;
  triggerReturnChange(st);
  ok(st.changed, 'return change flags the pass changed');
  eq(st.grid.flat().filter((t) => t === 'X').length > 0, true, 'avalanche rubble exists');
  ok(st.enemies.length === before + 2, 'two fresh foes move in');
  ok(st.changedText.includes('THE PASS HAS CHANGED'), 'change banner text');
  triggerReturnChange(st);
  eq(st.enemies.length, before + 2, 'return change fires once');
}
// ---- pathfinding ----
{
  const st = newGame(7);
  st.phase = 'play';
  const path = findPath(st, 7, 4, 33, 4);
  ok(Array.isArray(path) && path.length > 0, 'a route exists across the pass');
  let x = 7, y = 4;
  for (const [dx, dy] of path) { x += dx; y += dy; }
  eq(`${x},${y}`, '33,4', 'the route arrives');
  eq(findPath(st, 7, 4, 0, 0), null, 'no route into solid rock');
}
// ---- rendering ----
{
  const st = newGame(7);
  const map = renderMap(st);
  eq(map.length, 22, 'map is 22 lines');
  ok(map.join('').includes('@'), 'map shows the adventurer');
  ok(map.join('').includes('*'), 'map shows the quest marker');
  const panel = renderPanel(st);
  ok(panel.join('\n').includes('Seed 7'), 'panel shows the seed');
  ok(panel.join('\n').includes('Region 1/9'), 'panel shows the region');
  ok(panel.join('\n').includes('Recover the Sun Relic'), 'panel shows the quest');
  ok(panel.join('\n').includes('Clue: unread'), 'panel shows the unread clue');
  ok(panel.join('\n').includes('Gear: none yet'), 'panel shows empty gear');
  ok(panel.every((l) => l.length <= PANEL_WIDTH), 'no panel line runs past 52 chars');
  ok(renderTitle(st).join('\n').includes('PASSFALL'), 'title screen');
  ok(panel.join('\n').includes('40x22 ASCII roguelike - 9 regions'), 'panel shows the map inventory');
  ok(panel.join('\n').includes('10 corridors - 3 quests - 3 gear gates'), 'panel shows the quest inventory');
  ok(panel.join('\n').includes('4 foe types - 6 foes'), 'panel shows the foe inventory');
  const mapHtml = renderMapHtml(st);
  ok(mapHtml.includes('<span class="hero">@</span>'), 'coloured map marks the adventurer');
  ok(mapHtml.includes('<span class="foe">g</span>'), 'coloured map marks a foe');
  triggerReturnChange(st);
  ok(renderMapHtml(st).includes('<span class="rubble">X</span>'), 'coloured map marks avalanche rubble');
  ok(renderHelp().join('\n').includes('HOW TO PLAY'), 'help screen');
  const dead = newGame(7);
  die(dead, 'a test');
  ok(renderOutcome(dead).join('\n').includes('You died: a test.'), 'death outcome screen');
  const won = newGame(7);
  won.phase = 'over'; won.outcome = 'victory'; won.quest.done = true;
  ok(renderOutcome(won).join('\n').includes('alive'), 'victory outcome screen');
}
// ---- screenshot scenes ----
{
  const cover = stageShot('cover');
  eq(cover.screen, 'title', 'cover stages the title');
  eq(cover.state.seed, 7, 'cover uses seed 7');
  const enc = stageShot('encounter');
  eq(enc.screen, 'play', 'encounter stages play');
  const foe = adjacentEnemy(enc.state);
  ok(foe && foe.type === 'goat', 'encounter stops beside the goat');
  ok(renderPanel(enc.state).join('\n').includes('ENCOUNTER'), 'encounter panel shows the choice');
  const ret = stageShot('return');
  eq(ret.screen, 'play', 'return stages play');
  ok(ret.state.changed, 'return shows the changed pass');
  ok(ret.state.quest.done, 'return finished the quest');
  const end = stageShot('end');
  eq(end.screen, 'over', 'end stages the outcome');
  eq(end.state.outcome, 'dead', 'end is a real death');
  ok(end.state.cause.includes('Frozen Stair'), 'end death is the cold');
}
// ---- keyboard ----
{
  const st = newGame(7);
  st.phase = 'play';
  const hooks = { toggleHelp: () => {}, helpOpen: () => false, restart: () => {} };
  const x0 = st.player.x;
  eq(handleKey(st, 'ArrowRight', hooks), 'moved', 'arrow key moves');
  ok(st.player.x === x0 + 1 || st.turns > 0, 'arrow step or blocked fight took a turn');
  const st2 = newGame(7);
  st2.phase = 'play';
  eq(handleKey(st2, 'd', hooks), 'moved', 'WASD moves');
  eq(handleKey(st2, 'k', hooks), 'moved', 'hjkl moves');
  eq(handleKey(st2, 'x', hooks), 'moved', 'X waits');
  eq(handleKey(st2, 'r', hooks), 'moved', 'R rests');
  eq(handleKey(st2, 'p', hooks), 'moved', 'P drinks');
  eq(handleKey(st2, 'z', hooks), 'none', 'unknown key does nothing');
  let help = false;
  const hooks2 = { toggleHelp: () => { help = !help; }, helpOpen: () => help, restart: () => {} };
  eq(handleKey(st2, '?', hooks2), 'help', '? toggles help');
  eq(handleKey(st2, 'd', hooks2), 'none', 'keys do nothing while help is open');
  const st3 = newGame(7);
  eq(handleKey(st3, ' ', hooks), 'moved', 'any key starts from the title');
  eq(st3.phase, 'play', 'title key begins play');
  const st4 = newGame(7);
  st4.phase = 'over';
  let restarted = false;
  const hooks4 = { toggleHelp: () => {}, helpOpen: () => false, restart: () => { restarted = true; } };
  handleKey(st4, 'r', hooks4);
  ok(restarted, 'R restarts after death');
  const st5 = newGame(7);
  st5.phase = 'play';
  const foe = st5.enemies.find((e) => e.type === 'goat' && regionAt(e.x, e.y) === 7);
  st5.player.x = foe.x + 1; st5.player.y = foe.y;
  eq(handleKey(st5, 'A', hooks), 'moved', 'A attacks the adjacent foe');
  eq(handleKey(st5, 'W', hooks), 'moved', 'W uses the weakness');
}

console.log(`all ${n} checks passed`);
