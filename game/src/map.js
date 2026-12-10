// The seeded mountain pass: nine connected regions in a single chain, one adventurer's walk
// from the Trailhead to the Summit. The pass is a 62x30 grid of ASCII: `#` rock, `.` open
// ground, `~` chasm water, `=` a locked gate, `<` the way back down. Each region is a room
// carved out of its third of the map; neighbouring regions in the chain are joined by a
// one-tile corridor, so the only way on is through every region in turn — and the gear the
// pass hides is found in the order it is needed: a rope before the chasm, a torch before
// the Dark Hollow, an iron key before the locked gate.
//
// The chain snakes across the 3x3 grid: 1 2 3 / 6 5 4 / 7 8 9. The seed picks exactly one
// quest — recover a relic, break a curse, or drive out a beast — and the clue on the
// signpost in Region 2 always names the true region the quest waits in.

import { createRandom } from './random.js';

export const COLS = 62;
export const ROWS = 30;

/** The nine regions, in chain order. Region 5 is dark; the chasm lies between 3 and 6. */
export const REGION_NAMES = [
  '',
  'The Trailhead',
  'Pine Steps',
  'Goat Track',
  'The Scree',
  'The Dark Hollow',
  'Chasm Crossing',
  'The Old Shrine',
  'The High Crags',
  'The Summit',
];

export const DARK_REGION = 5;
export const CHASM_LINK = '3-6';
export const GATE_LINK = '8-9';

const CONNECTIONS = [
  [1, 2], [2, 3], [3, 6], [6, 5], [5, 4], [4, 7], [7, 8], [8, 9],
];

/** One quest per seed: what it is, where it waits, and the true clue that points to it. */
export const QUESTS = [
  {
    type: 'relic',
    verb: 'Recover the relic',
    target: 'The Sunken Star',
    targetRegion: 8,
    glyph: '*',
    clue: 'The Sunken Star sleeps in Region 8, the High Crags, past the locked gate, guarded by wolves.',
  },
  {
    type: 'curse',
    verb: 'Break the curse',
    target: 'The Shrine of Still Snow',
    targetRegion: 7,
    glyph: '&',
    clue: 'The curse holds in Region 7, the Old Shrine. Strike the shrine itself to break it.',
  },
  {
    type: 'beast',
    verb: 'Drive out the beast',
    target: 'The Grey Beast',
    targetRegion: 9,
    glyph: 'B',
    clue: 'The Grey Beast dens in Region 9, the Summit. Bring a sword — and do not face it hurt.',
  },
];

/** What the pass hides, and the order the chain makes you find it in. */
const GEAR_SPOTS = [
  { kind: 'sword', region: 2, glyph: '/', label: 'Sword', hint: 'Your blows hit +2 harder.' },
  { kind: 'shield', region: 3, glyph: ')', label: 'Shield', hint: 'Enemy blows glance off you.' },
  { kind: 'rope', region: 3, glyph: '}', label: 'Rope', hint: 'You can cross the chasm now.' },
  { kind: 'torch', region: 6, glyph: '!', label: 'Torch', hint: 'The dark holds no fear — and wolves keep their distance.' },
  { kind: 'key', region: 7, glyph: 'k', label: 'Iron Key', hint: 'The locked gate will open.' },
];

const DRAUGHT_REGIONS = [3, 5, 8];

/** Which foes den in each region: the ordinary encounters of the climb. */
const DENIZENS = {
  2: [['goblin', 2]],
  3: [['goblin', 2]],
  4: [['wolf', 2]],
  5: [['serpent', 2]],
  6: [['goblin', 1], ['serpent', 1]],
  7: [['wolf', 1], ['goblin', 1]],
  8: [['wolf', 2]],
  9: [['goblin', 1]],
};

/** The grid column and row of a region's third of the map (the chain snakes). */
function regionBlock(n) {
  const row = Math.floor((n - 1) / 3);
  const col = row === 1 ? 2 - ((n - 1) % 3) : (n - 1) % 3;
  return { col, row };
}

/** Which region a tile belongs to, from its third of the map. */
export function regionOf(x, y) {
  const rx = Math.max(0, Math.min(2, Math.floor((x - 1) / 20)));
  const ry = Math.max(0, Math.min(2, Math.floor((y - 1) / 9)));
  const col = ry === 1 ? 2 - rx : rx;
  return ry * 3 + col + 1;
}

/**
 * Build the pass for `seed`: the grid, the rooms, the gear, the foes, the quest and its
 * clue. Everything the world needs to play is here; nothing here draws or listens.
 *
 * A layout is only kept when the shortest walk from the Trailhead to the Summit passes
 * through all nine regions in chain order: a corridor is allowed to run beside a room, but
 * never straight through one in a way that lets the climb skip a region (the Dark Hollow
 * included — the torch must be worth carrying). The quest itself always comes from `seed`,
 * so the panel's seed and the quest agree; only the layout is re-rolled until it qualifies.
 */
export function generatePass(seed) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const pass = buildPass(seed + attempt * 7919, seed);
    if (spineVisitsAll(pass)) return pass;
  }
  return buildPass(seed + 199 * 7919, seed);
}

/** The regions a shortest walk from the Trailhead to the Summit passes through, in order. */
function spineRegions(pass) {
  const grid = pass.grid;
  const walkable = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && grid[y][x] !== '#';
  const start = pass.playerStart;
  const goal = { x: pass.rooms[9].cx, y: pass.rooms[9].cy };
  const seen = new Set([`${start.x},${start.y}`]);
  const came = new Map();
  const queue = [[start.x, start.y]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    if (x === goal.x && y === goal.y) {
      const regions = [];
      let at = [x, y];
      while (at) {
        const region = regionOf(at[0], at[1]);
        if (regions[0] !== region) regions.unshift(region);
        at = came.get(`${at[0]},${at[1]}`);
      }
      return regions;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!walkable(nx, ny) || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      came.set(`${nx},${ny}`, [x, y]);
      queue.push([nx, ny]);
    }
  }
  return [];
}

/** True when the climb's spine crosses every region in chain order, none skipped. */
function spineVisitsAll(pass) {
  const order = [1, 2, 3, 6, 5, 4, 7, 8, 9];
  const spine = spineRegions(pass);
  let next = 0;
  for (const region of spine) {
    if (region === order[next]) next += 1;
    if (next === order.length) return true;
  }
  return false;
}

function buildPass(layoutSeed, questSeed) {
  const rnd = createRandom(layoutSeed);
  const grid = [];
  for (let y = 0; y < ROWS; y += 1) grid.push(new Array(COLS).fill('#'));

  // One room per region, carved out of its third of the map.
  const rooms = {};
  for (let n = 1; n <= 9; n += 1) {
    const { col, row } = regionBlock(n);
    const bx0 = 1 + col * 20;
    const by0 = 1 + row * 9;
    const w = 12 + Math.floor(rnd() * 5);
    const h = 5 + Math.floor(rnd() * 3);
    const x = bx0 + 1 + Math.floor(rnd() * 3);
    const y = by0 + 1 + Math.floor(rnd() * 2);
    const rw = Math.min(w, bx0 + 19 - x);
    const rh = Math.min(h, by0 + 8 - y);
    for (let yy = y; yy < y + rh; yy += 1) {
      for (let xx = x; xx < x + rw; xx += 1) grid[yy][xx] = '.';
    }
    rooms[n] = { x, y, w: rw, h: rh, cx: x + Math.floor(rw / 2), cy: y + Math.floor(rh / 2) };
  }

  // Corridors between neighbours in the chain, one tile wide, centre to centre — routed
  // through the gutters between the blocks, never straight through another room: a
  // corridor that cuts across a third room would let the climb skip a region.
  // The gutters: x = 21 and 41 between the columns, y = 10 and 19 between the rows.
  const links = {};
  function carveCorridor(a, b) {
    const tiles = [];
    const carve = (x, y) => {
      if (grid[y][x] === '#') {
        grid[y][x] = '.';
        tiles.push([x, y]);
      }
    };
    const colA = Math.floor((a.cx - 1) / 20);
    const rowA = Math.floor((a.cy - 1) / 9);
    const colB = Math.floor((b.cx - 1) / 20);
    const rowB = Math.floor((b.cy - 1) / 9);
    let x = a.cx;
    let y = a.cy;
    // First across the row gutter (a row that holds no room at all), then along it.
    if (rowA !== rowB) {
      const gy = rowA < rowB ? 10 + 9 * rowA : 10 + 9 * (rowA - 1);
      while (y !== gy) {
        y += Math.sign(gy - y);
        carve(x, y);
      }
    }
    if (colA !== colB) {
      while (x !== b.cx) {
        x += Math.sign(b.cx - x);
        carve(x, y);
      }
    }
    while (y !== b.cy) {
      y += Math.sign(b.cy - y);
      carve(x, y);
    }
    return tiles;
  }
  for (const [a, b] of CONNECTIONS) {
    links[`${a}-${b}`] = carveCorridor(rooms[a], rooms[b]);
  }

  // The chasm: three tiles of the 3-6 corridor run with water; only a rope gets you over.
  const chasmTiles = [];
  const chasmLink = links[CHASM_LINK];
  const chasmStart = Math.max(0, Math.floor(chasmLink.length / 2) - 1);
  for (let i = chasmStart; i < Math.min(chasmLink.length, chasmStart + 3); i += 1) {
    const [x, y] = chasmLink[i];
    grid[y][x] = '~';
    chasmTiles.push([x, y]);
  }

  // The locked gate: one tile of the 8-9 corridor; only the iron key opens it.
  let gateTile = null;
  const gateLink = links[GATE_LINK];
  if (gateLink.length > 0) {
    const [x, y] = gateLink[Math.floor(gateLink.length / 2)];
    grid[y][x] = '=';
    gateTile = [x, y];
  }

  const quest = QUESTS[questSeed % QUESTS.length];
  const occupied = new Set();
  const take = (key) => occupied.add(key);
  const freeFloor = (region) => {
    const room = rooms[region];
    for (let tries = 0; tries < 200; tries += 1) {
      const x = room.x + Math.floor(rnd() * room.w);
      const y = room.y + Math.floor(rnd() * room.h);
      if (grid[y][x] !== '.') continue;
      if (occupied.has(`${x},${y}`)) continue;
      take(`${x},${y}`);
      return { x, y };
    }
    return { x: room.cx, y: room.cy };
  };

  // The way back down, and the adventurer, start in the Trailhead.
  const exit = { x: rooms[1].x, y: rooms[1].y };
  grid[exit.y][exit.x] = '<';
  take(`${exit.x},${exit.y}`);
  const playerStart = { x: rooms[1].cx, y: rooms[1].cy };
  take(`${playerStart.x},${playerStart.y}`);

  // The signpost in Region 2, holding the true clue.
  const signpost = freeFloor(2);

  // Gear, in the order the chain makes you need it.
  const items = [];
  for (const gear of GEAR_SPOTS) {
    const spot = freeFloor(gear.region);
    items.push({ kind: gear.kind, glyph: gear.glyph, label: gear.label, hint: gear.hint, x: spot.x, y: spot.y, taken: false });
  }
  for (const region of DRAUGHT_REGIONS) {
    const spot = freeFloor(region);
    items.push({ kind: 'draught', glyph: '%', label: 'Draught', hint: 'Drunk the moment you lift it: +8 health.', x: spot.x, y: spot.y, taken: false });
  }

  // The quest's own mark: a relic to lift, a shrine to strike, a beast to drive out.
  let questMark = null;
  if (quest.type === 'relic') {
    const spot = freeFloor(quest.targetRegion);
    items.push({ kind: 'relic', glyph: '*', label: quest.target, hint: '', x: spot.x, y: spot.y, taken: false });
    questMark = { x: spot.x, y: spot.y };
  } else if (quest.type === 'curse') {
    const spot = freeFloor(quest.targetRegion);
    grid[spot.y][spot.x] = '&';
    take(`${spot.x},${spot.y}`);
    questMark = { x: spot.x, y: spot.y };
  }

  // The foes, denned by region; the beast waits at the Summit when it is the quest.
  const enemies = [];
  for (let n = 2; n <= 9; n += 1) {
    for (const [kind, count] of DENIZENS[n] ?? []) {
      for (let i = 0; i < count; i += 1) {
        const spot = freeFloor(n);
        enemies.push({ kind, x: spot.x, y: spot.y });
      }
    }
  }
  if (quest.type === 'beast') {
    const spot = freeFloor(9);
    enemies.push({ kind: 'beast', x: spot.x, y: spot.y });
    questMark = { x: spot.x, y: spot.y };
  } else if (quest.type === 'relic') {
    const spot = freeFloor(9);
    enemies.push({ kind: 'wolf', x: spot.x, y: spot.y });
  } else {
    const spot = freeFloor(9);
    enemies.push({ kind: 'serpent', x: spot.x, y: spot.y });
  }

  return {
    seed: questSeed,
    grid: grid.map((row) => row.join('')),
    rooms,
    links,
    chasmTiles,
    gateTile,
    quest,
    questMark,
    playerStart,
    exit,
    signpost,
    items,
    enemies,
  };
}
