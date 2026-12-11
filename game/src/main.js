// main.js: bootstrap and game loop. It reads ?seed= (default 20261212) and
// ?shot=cover|encounter|return|end, builds the world, and keeps the two
// <pre> panes (map and side panel) in step with the state after every key.
import { newGame } from './world.js';
import { handleKey } from './input.js';
import { stageShot } from './shots.js';
import {
  SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE,
  renderHelp, renderMap, renderOutcome, renderPanel, renderTitle,
} from './render.js';

const DEFAULT_SEED = 20261212;

const mapEl = document.getElementById('map');
const panelEl = document.getElementById('panel');
const seedEl = document.getElementById('seed-line');

let state = null;
let helpOpen = false;
let shot = null;

function draw() {
  if (!state) return;
  let mapLines;
  if (helpOpen) {
    mapLines = renderHelp();
  } else if (shot === 'cover' && state.phase === 'title') {
    // The cover shows the title over the fresh map, quest panel beside it.
    mapLines = renderTitle(state).slice(0, 12).concat(renderMap(state));
  } else if (state.phase === 'title') {
    mapLines = renderTitle(state);
  } else if (state.phase === 'over') {
    mapLines = renderOutcome(state);
  } else {
    mapLines = renderMap(state);
  }
  mapEl.textContent = mapLines.join('\n');
  panelEl.textContent = renderPanel(state).join('\n');
  seedEl.textContent = `Seed ${state.seed} - ${state.quest.title}`;
}

function start(seed) {
  const params = new URLSearchParams(window.location.search);
  shot = params.get('shot');
  if (shot) {
    const staged = stageShot(shot);
    state = staged.state;
    state.phase = staged.screen === SCREEN_TITLE ? 'title' : staged.screen === SCREEN_OVER ? 'over' : 'play';
  } else {
    state = newGame(seed);
  }
  helpOpen = false;
  window.MOUNTAIN = { state };
  draw();
}

function restart() {
  const nextSeed = (state.seed + 1) % 100000000;
  state = newGame(nextSeed);
  state.phase = 'play';
  helpOpen = false;
  window.MOUNTAIN = { state };
  draw();
}

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

document.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
    event.preventDefault();
  }
  handleKey(state, event.key, {
    toggleHelp: () => {
      helpOpen = !helpOpen;
      draw();
    },
    helpOpen: () => helpOpen,
    restart,
  });
  draw();
});

start(seed);
