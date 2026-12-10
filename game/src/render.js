// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The map is drawn one ASCII glyph per
// cell in a monospace face; the panel on the right names the seed, the region (1 to 9), the
// quest, the clue and the gear; the log along the bottom tells the run's story; the credits
// line says the art is original ASCII with no external assets.

import { FIELD, LOG, MAP, PALETTE, PANEL, FONT } from './config.js';
import { ENEMY_STATS } from './world.js';
import { REGION_NAMES } from './map.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLORS = {
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  '~': PALETTE.cyan,
  '=': PALETTE.gold,
  '<': PALETTE.green,
  '&': PALETTE.magenta,
};

const ITEM_COLORS = {
  '/': PALETTE.text,
  ')': PALETTE.text,
  '!': PALETTE.gold,
  '}': PALETTE.cyan,
  k: PALETTE.gold,
  '%': PALETTE.green,
  '*': PALETTE.gold,
  '?': PALETTE.cyan,
};

const FOE_COLORS = {
  goblin: PALETTE.green,
  wolf: '#e08a4b',
  serpent: PALETTE.magenta,
  beast: PALETTE.red,
};

/** An original ASCII mountain, drawn for the title screen. */
const MOUNTAIN = [
  '                /\\',
  '               /  \\        /\\',
  '              /    \\      /  \\      /\\',
  '             /      \\    /    \\    /  \\',
  '            /   /\\   \\  /      \\  /    \\',
  '           /   /  \\   \\/   /\\   \\/      \\',
  '          /   /    \\      /  \\      /\\   \\',
  '         /   /      \\    /    \\    /  \\   \\',
  '  _______/___/________\\__/______\\__/____\\___\\_______',
];

function wrapText(value, width) {
  const words = value.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length > 0 && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function font(size, bold) {
    const k = `${bold ? 'bold ' : ''}${size}`;
    if (!fonts.has(k)) fonts.set(k, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    return fonts.get(k);
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = font(size, bold);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawTopBar(state) {
    text('WHEN THE MOUNTAIN CALLS', 16, 30, 20, PALETTE.title, 'left', true);
    text(`SEED ${state.seed}   ·   AN ASCII ROGUELIKE`, FIELD.width - 16, 30, 16, PALETTE.muted, 'right');
  }

  function glyphColor(state, x, y) {
    const tile = state.grid[y][x];
    return TILE_COLORS[tile] ?? PALETTE.floor;
  }

  function drawMap(world) {
    const state = world.state;
    context.fillStyle = '#10131a';
    context.fillRect(MAP.x - 4, MAP.y - 4, MAP.cols * MAP.tile + 8, MAP.rows * MAP.tile + 8);
    context.font = font(MAP.tile, true);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let y = 0; y < MAP.rows; y += 1) {
      for (let x = 0; x < MAP.cols; x += 1) {
        if (!world.tileVisible(x, y)) continue;
        const tile = state.grid[y][x];
        context.fillStyle = glyphColor(state, x, y);
        context.fillText(tile, MAP.x + x * MAP.tile + MAP.tile / 2, MAP.y + y * MAP.tile + MAP.tile / 2 + 1);
      }
    }
    for (const item of state.items) {
      if (item.taken || !world.tileVisible(item.x, item.y)) continue;
      context.fillStyle = ITEM_COLORS[item.glyph] ?? PALETTE.gold;
      context.fillText(item.glyph, MAP.x + item.x * MAP.tile + MAP.tile / 2, MAP.y + item.y * MAP.tile + MAP.tile / 2 + 1);
    }
    for (const foe of state.enemies) {
      if (!foe.alive || !world.tileVisible(foe.x, foe.y)) continue;
      context.fillStyle = FOE_COLORS[foe.kind] ?? PALETTE.red;
      context.fillText(ENEMY_STATS[foe.kind].glyph, MAP.x + foe.x * MAP.tile + MAP.tile / 2, MAP.y + foe.y * MAP.tile + MAP.tile / 2 + 1);
    }
    const p = state.player;
    context.fillStyle = PALETTE.player;
    context.fillText('@', MAP.x + p.x * MAP.tile + MAP.tile / 2, MAP.y + p.y * MAP.tile + MAP.tile / 2 + 1);
  }

  function panelLines(state) {
    const lines = [];
    const gear = Object.entries(state.gear)
      .filter(([, has]) => has)
      .map(([kind]) => kind[0].toUpperCase() + kind.slice(1));
    lines.push({ label: 'SEED', value: String(state.seed), color: PALETTE.text });
    lines.push({ label: 'REGION', value: `${state.region} of 9 — ${REGION_NAMES[state.region]}`, color: PALETTE.text });
    lines.push({ label: 'QUEST', value: `${state.quest.verb}: ${state.quest.target}${state.questDone ? ' — DONE' : ''}`, color: state.questDone ? PALETTE.green : PALETTE.gold });
    lines.push({
      label: 'CLUE',
      value: state.clueFound ? state.quest.clue : 'Not yet found — seek the signpost (?) in Region 2.',
      color: state.clueFound ? PALETTE.text : PALETTE.muted,
    });
    lines.push({ label: 'GEAR', value: gear.length > 0 ? gear.join(' · ') : 'None yet — the pass provides.', color: PALETTE.text });
    const hp = state.player.hp;
    const bar = '#'.repeat(Math.max(0, Math.round((hp / state.player.maxHp) * 12))).padEnd(12, '-');
    lines.push({ label: 'HEALTH', value: `${hp}/${state.player.maxHp} [${bar}]`, color: hp <= 6 ? PALETTE.red : PALETTE.text });
    lines.push({ label: 'TURNS', value: `${state.turns}  ·  Foes slain ${state.kills}  ·  Regions seen ${state.visited.size}/9`, color: PALETTE.text });
    if (state.questDone && !state.over) {
      lines.push({ label: 'RETURN', value: 'THE PASS HAS CHANGED — get back to the Trailhead (<)!', color: PALETTE.red });
    }
    return lines;
  }

  function drawPanel(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.width, PANEL.height);
    let y = PANEL.y + 26;
    for (const section of panelLines(state)) {
      text(section.label, PANEL.x + 12, y, 12, PALETTE.muted, 'left', true);
      y += 16;
      for (const line of wrapText(section.value, 27)) {
        text(line, PANEL.x + 12, y, 13, section.color, 'left');
        y += 17;
      }
      y += 10;
    }
  }

  function drawLog(state) {
    const lines = state.log.slice(-LOG.lines);
    let y = LOG.y + 18;
    for (const line of lines) {
      const hot = line.startsWith('THE ') || line.startsWith('You are slain') || line.startsWith('You lift the Sunken');
      text(line, LOG.x, y, 15, hot ? PALETTE.gold : PALETTE.muted, 'left');
      y += 20;
    }
    text('Move: arrows / HJKL / WASD   ·   Wait: . or Space   ·   Pause: P', LOG.x, LOG.y + 112, 13, PALETTE.dim, 'left');
    text('ASCII art original — no external assets', FIELD.width - 16, LOG.y + 112, 13, PALETTE.dim, 'right');
  }

  function drawTitle(state) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    let y = 120;
    for (const line of MOUNTAIN) {
      text(line, FIELD.width / 2, y, 20, PALETTE.wall, 'center', true);
      y += 22;
    }
    text('WHEN THE MOUNTAIN CALLS', FIELD.width / 2, 360, 44, PALETTE.title, 'center', true);
    text('An ASCII roguelike — nine regions, one adventurer, one quest', FIELD.width / 2, 396, 18, PALETTE.text, 'center');
    text(`Seed ${state.seed} — Quest: ${state.quest.verb}: ${state.quest.target}`, FIELD.width / 2, 428, 18, PALETTE.gold, 'center');
    text('Find the signpost in Region 2 for the true clue. Gear gates the dangers.', FIELD.width / 2, 456, 16, PALETTE.muted, 'center');
    text('Press Enter to climb   ·   Arrows / HJKL / WASD to move   ·   . to wait', FIELD.width / 2, 510, 18, PALETTE.text, 'center');
    text('ASCII art original — no external assets', FIELD.width / 2, 560, 14, PALETTE.dim, 'center');
  }

  function drawOverlayPanel(title, lines, prompt, color) {
    const width = 640;
    const height = 120 + lines.length * 30 + 60;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(13, 15, 20, 0.82)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x + 0.5, y + 0.5, width, height);
    text(title, FIELD.width / 2, y + 62, 34, color, 'center', true);
    let ly = y + 108;
    for (const line of lines) {
      text(line, FIELD.width / 2, ly, 19, PALETTE.text, 'center');
      ly += 30;
    }
    text(prompt, FIELD.width / 2, y + height - 30, 18, PALETTE.gold, 'center');
  }

  /** Paint one frame: the map and panel, then a screen's overlay where one applies. */
  function draw(world, screen, best) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTitle(state);
      return;
    }
    drawTopBar(state);
    drawMap(world);
    drawPanel(state);
    drawLog(state);
    if (screen === SCREEN_PAUSED) {
      drawOverlayPanel('PAUSED', ['The mountain waits for you.'], 'Press P to climb on', PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      const o = state.outcome;
      const won = o && o.won;
      const lines = won
        ? [
            `Quest done: ${state.quest.verb} — ${state.quest.target}.`,
            `Turns ${o.turns}  ·  Foes slain ${o.kills}  ·  Regions seen ${o.regions}/9.`,
            ...(best > 0 ? [`Fastest escape: ${best} turns.`] : []),
          ]
        : [
            `Slain by ${o ? o.cause : 'the mountain'} in Region ${state.region} — ${REGION_NAMES[state.region]}.`,
            `Quest: ${state.quest.verb} — ${state.questDone ? 'done, but the way down was never reached' : 'unfinished'}.`,
            `Turns ${o ? o.turns : state.turns}  ·  Foes slain ${o ? o.kills : state.kills}  ·  Regions seen ${o ? o.regions : state.visited.size}/9.`,
          ];
      drawOverlayPanel(
        won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU',
        lines,
        'Press Enter to climb again',
        won ? PALETTE.green : PALETTE.red,
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
