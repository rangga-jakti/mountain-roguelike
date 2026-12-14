// render.js: turns a game state into the text the browser shows. The map is
// one <pre>, the side panel another, so both stay legible when a screenshot
// is shrunk to a contact sheet: short lines, no line over 52 characters in
// the panel, and every required fact on screen at once.
import { MAP_H, MAP_W, REGIONS, adjacentEnemy, regionAt, tileAt } from './world.js';
import { ENEMY_TYPES, encounterOptions } from './combat.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

/** The panel's width in characters: no line may run past it. */
export const PANEL_WIDTH = 52;

/** Word-wrap one line to PANEL_WIDTH, keeping words whole where possible. */
function wrapLine(line) {
  if (line.length <= PANEL_WIDTH) return [line];
  const words = line.split(' ');
  const out = [];
  let cur = '';
  for (const word of words) {
    if (cur === '') {
      cur = word;
    } else if (cur.length + 1 + word.length <= PANEL_WIDTH) {
      cur += ` ${word}`;
    } else {
      out.push(cur);
      cur = word;
    }
  }
  if (cur !== '') out.push(cur);
  return out;
}

function gearLine(state) {
  const g = state.player.gear;
  const have = [];
  if (g.cloak) have.push('Warm Cloak');
  if (g.rope) have.push('Rope');
  if (g.lantern) have.push('Lantern');
  return have.length > 0 ? have.join(', ') : 'none yet';
}

function hpBar(state) {
  const p = state.player;
  const filled = Math.round((p.hp / p.maxHp) * 10);
  return `[${'#'.repeat(filled)}${'-'.repeat(10 - filled)}] ${p.hp}/${p.maxHp}`;
}

/** The 40x22 map as text lines, with the adventurer, foes and finds drawn in. */
export function renderMap(state) {
  const p = state.player;
  const lines = [];
  const inDark = regionAt(p.x, p.y) === 3 && !p.gear.lantern;
  for (let y = 0; y < MAP_H; y += 1) {
    let row = '';
    for (let x = 0; x < MAP_W; x += 1) {
      let ch = tileAt(state, x, y);
      const item = state.items.find((t) => t.x === x && t.y === y);
      if (item) ch = item.symbol;
      if (!state.quest.done && x === state.quest.marker.x && y === state.quest.marker.y) ch = '*';
      const foe = state.enemies.find((e) => e.x === x && e.y === y);
      if (foe) {
        // In the dark cave without a lantern, foes cannot be seen at all.
        const hidden = regionAt(x, y) === 3 && !p.gear.lantern;
        if (!hidden) ch = ENEMY_TYPES[foe.type].symbol;
      }
      if (x === p.x && y === p.y) ch = '@';
      row += ch;
    }
    lines.push(row);
  }
  if (inDark) lines.push('It is pitch dark here. You need a Lantern.');
  return lines;
}

/**
 * The same map as HTML, with the actors and hazards coloured so the @, the
 * foes, the gear, the quest marker and the avalanche rubble stay visible
 * when a screenshot is shrunk. Only the 22 map rows are coloured; the dark
 * warning line below them stays plain text.
 */
export function renderMapHtml(state) {
  const classes = {
    '@': 'hero',
    b: 'foe',
    g: 'foe',
    w: 'foe',
    B: 'foe',
    C: 'gear',
    R: 'gear',
    L: 'gear',
    T: 'gear',
    '*': 'quest',
    X: 'rubble',
    '^': 'chasm',
    '+': 'corridor',
  };
  return renderMap(state)
    .map((line, row) => {
      if (row >= MAP_H) return line;
      return [...line]
        .map((ch) => (classes[ch] ? `<span class="${classes[ch]}">${ch}</span>` : ch))
        .join('');
    })
    .join('\n');
}

/** The side panel: seed, region, quest, clue, gear, HP, turns, encounter. */
export function renderPanel(state) {
  const p = state.player;
  const region = REGIONS[p.region];
  const lines = [];
  lines.push('PASSFALL');
  lines.push('40x22 ASCII roguelike - 9 regions');
  lines.push('10 corridors - 3 quests - 3 gear gates');
  lines.push('4 foe types - 6 foes');
  lines.push(`Seed ${state.seed}   Turn ${state.turns}`);
  lines.push(`Region ${p.region + 1}/9: ${region.name}`);
  if (region.danger === 'frozen') lines.push('Danger: freezing cold (Warm Cloak)');
  if (region.danger === 'dark') lines.push('Danger: pitch dark (Lantern)');
  if (region.danger === 'chasm') lines.push('Danger: chasm (Rope to cross)');
  lines.push(`Quest: ${state.quest.title}`);
  lines.push(state.quest.done ? 'Quest: DONE - return to Pine Gate!' : `Target: ${state.quest.targetName} (region ${state.quest.target + 1})`);
  lines.push(state.clue.read ? `Clue: ${state.clue.text}` : 'Clue: unread - find the inscribed stone');
  lines.push(`Gear: ${gearLine(state)}`);
  lines.push(`HP ${hpBar(state)}`);
  lines.push(`Potions ${p.potions}   Food ${p.food}   Foes beaten ${state.kills}`);
  lines.push(`Regions seen ${state.visited.length}/9`);
  lines.push('Regions:');
  for (let row = 0; row < 3; row += 1) {
    let line = '  ';
    for (let col = 0; col < 3; col += 1) {
      const i = row * 3 + col;
      const mark = i === p.region ? `[${i + 1}]` : state.visited.includes(i) ? ` ${i + 1} ` : ' . ';
      line += `${mark} `;
    }
    lines.push(line);
  }
  if (state.changed) lines.push('THE PASS HAS CHANGED - see the log!');
  const foe = adjacentEnemy(state);
  if (foe && state.phase === 'play') {
    const def = ENEMY_TYPES[foe.type];
    lines.push('');
    lines.push(`ENCOUNTER: a ${def.name} blocks you!`);
    lines.push(`Weakness: ${def.weakness}`);
    for (const opt of encounterOptions(state, foe)) lines.push(`  [${opt.key}] ${opt.label}`);
  }
  lines.push('');
  lines.push('Log:');
  for (const entry of state.log.slice(-5)) lines.push(`  ${entry}`);
  lines.push('');
  lines.push('Arrows/WASD/hjkl move - G get - F lantern');
  lines.push('P potion - R rest - X wait - ? help');
  return lines.flatMap(wrapLine);
}

/** The title screen: the mountain, the quest, and how to play. */
export function renderTitle(state) {
  return [
    '',
    '              /\\',
    '             /  \\      PASSFALL',
    '            / /\\ \\',
    '           / /  \\ \\     Finish the quest and the pass',
    '          /_/    \\_\\',
    '         //        \\\\    avalanches shut behind you: 2 corridors',
    '        //  ____    \\\\   blocked, 1 shortcut, 2 fresh foes.',
    '       //  /    \\    \\\\  9 regions, 3 quests, 3 gear, 4 foe types.',
    '',
    `  Seed ${state.seed} - Quest: ${state.quest.title}`,
    `  Target: ${state.quest.targetName} (region ${state.quest.target + 1})`,
    '  The inscribed stone in region 2 names the way.',
    '',
    '  Move: arrows, WASD or hjkl (one key, one turn)',
    '  G get gear / read the stone / take the quest prize',
    '  F raise the lantern   P drink a potion',
    '  R rest and eat        X wait a turn',
    '  ? help                Any key begins.',
    '',
    '  Original ASCII art, no external assets.',
    '  Built by Mirangga Jakti.',
    '',
  ];
}

/** The run's end: victory or death, with its outcome in plain numbers. */
export function renderOutcome(state) {
  const p = state.player;
  const lines = [];
  lines.push('');
  if (state.outcome === 'victory') {
    lines.push('  __   __  ____   _    _     ____    ____   _  _  ____  ____  ');
    lines.push('  \\ \\ / / / __ \\ | |  | |   |  _ \\  |  __| | \\| | |  _ \\ |  _ \\ ');
    lines.push('   \\ V / | |  | | | |  | |   | |_) | | |__  | . ` | | |_) | | | |');
    lines.push('    | |  | |  | | | |  | |   |  _ <  |  __| | |\\  | |  _ <  | | |');
    lines.push('    | |  | |__| | | |__| |   | |_) | | |___ | | \\ | | |_) | |_| |');
    lines.push('    |_|   \\____/   \\____/    |____/  |____| |_| \\_| |____/ |___/ ');
    lines.push('');
    lines.push('  You came down from the mountain alive.');
  } else {
    lines.push('  __   __  ____   _    _     ____   _____  ____   ____  ');
    lines.push('  \\ \\ / / / __ \\ | |  | |   |  _ \\ |_   _| |  __| |  _ \\ ');
    lines.push('   \\ V / | |  | | | |  | |   | | | |  | |   | |__  | | | |');
    lines.push('    | |  | |  | | | |  | |   | | | |  | |   |  __| | | | |');
    lines.push('    | |  | |__| | | |__| |   | |_| | _| |_  | |___ | |_| |');
    lines.push('    |_|   \\____/   \\____/    |____/ |_____| |____| |____/ ');
    lines.push('');
    lines.push(`  You died: ${state.cause}.`);
  }
  lines.push('');
  lines.push(`  Seed ${state.seed} - Quest: ${state.quest.title}`);
  lines.push(`  Quest: ${state.quest.done ? 'COMPLETED' : 'not completed'}`);
  lines.push(`  Turns taken: ${state.turns}`);
  lines.push(`  Regions visited: ${state.visited.length} of 9 (${state.visited.map((i) => i + 1).join(', ')})`);
  lines.push(`  Foes beaten: ${state.kills}   Gear found: ${gearLine(state)}`);
  lines.push(`  Final HP: ${Math.max(0, p.hp)}/${p.maxHp}`);
  if (state.changed) lines.push('  The pass had changed behind you.');
  lines.push('');
  lines.push('  Press R to climb again (a new seed).');
  lines.push('');
  lines.push('  Original ASCII art, no external assets.');
  lines.push('  Built by Mirangga Jakti.');
  return lines;
}

/** The help overlay, shown over the map while the game waits. */
export function renderHelp() {
  return [
    '',
    '  HOW TO PLAY',
    '',
    '  Move one tile per turn: arrows, WASD or hjkl.',
    '  Bump into a foe to attack it (2-4 damage).',
    '  Every foe has a weakness, shown when it blocks',
    '  you: the bat fears light, the goat charges in a',
    '  straight line, the wraith is slow. Use the',
    '  weakness (W, or F for the lantern) instead of',
    '  fighting, and the fight ends differently.',
    '',
    '  G  take gear, read the inscribed stone, finish',
    '     the quest at its * marker',
    '  F  raise the lantern (scares a cave bat)',
    '  P  drink a potion (+6 HP)',
    '  R  rest and eat (+3 HP, -1 food)',
    '  X  wait one turn',
    '  ?  close this help',
    '',
    '  Gear gates danger: the Warm Cloak for the cold,',
    '  the Rope for the chasm, the Lantern for the dark.',
    '  Finish the quest, then return to Pine Gate.',
    '  The pass will have changed behind you.',
    '',
  ];
}
