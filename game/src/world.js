// The game's rules and state, with no drawing and no browser in it: one keyboard turn at a
// time. The adventurer walks the seeded pass; bumping a foe strikes it; gear found on the
// way gates the dangers (a rope over the chasm, a torch in the Dark Hollow, an iron key at
// the locked gate); each seed sets one quest, and finishing it changes the pass behind you
// — a rockfall blocks the old way, a new crack opens, and fresh foes den in the regions you
// already crossed. Death ends the run, and the run reports its outcome.
//
// step() advances one turn and returns what happened as bit flags, so the caller can react
// without the world knowing about screens. routeTo() is the same pathfinding the autopilot
// behind the screenshots uses, so a staged scene is a real game played forward.

import { DARK_REGION, generatePass, regionOf } from './map.js';
import { DARK_SIGHT, DRAUGHT_HEAL, PLAYER_MAX_HP, STIR_RANGE } from './config.js';
import { createRandom, rollInt } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_QUEST = 4;
export const EVENT_CHANGED = 8;
export const EVENT_WIN = 16;
export const EVENT_PICKUP = 32;

/** What each foe is: its glyph, its health, the hurt it deals, how far it steps a turn. */
export const ENEMY_STATS = {
  goblin: { glyph: 'g', name: 'goblin', hp: 5, dmg: [1, 2], speed: 1 },
  wolf: { glyph: 'w', name: 'wolf', hp: 6, dmg: [2, 2], speed: 2 },
  serpent: { glyph: 's', name: 'serpent', hp: 7, dmg: [2, 3], speed: 1 },
  beast: { glyph: 'B', name: 'Grey Beast', hp: 14, dmg: [2, 4], speed: 1 },
};

const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

function key(x, y) {
  return `${x},${y}`;
}

export function createWorld(seed) {
  const random = createRandom(seed);
  const pass = generatePass(seed);
  const grid = pass.grid.map((row) => row.split(''));
  const state = {
    seed,
    pass,
    grid,
    player: { x: pass.playerStart.x, y: pass.playerStart.y, hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP },
    gear: { sword: false, shield: false, torch: false, rope: false, key: false },
    quest: pass.quest,
    clueFound: false,
    questDone: false,
    changed: false,
    region: 1,
    visited: new Set([1]),
    turns: 0,
    kills: 0,
    log: [],
    enemies: pass.enemies.map((e) => ({ ...e, hp: ENEMY_STATS[e.kind].hp, alive: true })),
    // The signpost is an item like any other: stepping on it reveals the true clue.
    items: [
      ...pass.items.map((item) => ({ ...item })),
      { kind: 'signpost', glyph: '?', label: 'Signpost', hint: '', x: pass.signpost.x, y: pass.signpost.y, taken: false },
    ],
    outcome: null,
    over: false,
    outnumberedWarned: false,
    narrowWarned: false,
  };

  function say(message) {
    state.log.push(message);
    if (state.log.length > 40) state.log.shift();
  }

  function tileAt(x, y) {
    if (x < 0 || y < 0 || x >= grid[0].length || y >= grid.length) return '#';
    return grid[y][x];
  }

  function enemyAt(x, y) {
    for (const foe of state.enemies) {
      if (foe.alive && foe.x === x && foe.y === y) return foe;
    }
    return null;
  }

  function itemAt(x, y) {
    for (const item of state.items) {
      if (!item.taken && item.x === x && item.y === y) return item;
    }
    return null;
  }

  /** Can the adventurer step onto this tile (gear-gated where the pass demands it)? */
  function canEnter(x, y) {
    const tile = tileAt(x, y);
    if (tile === '#') return false;
    if (tile === '&') return false;
    if (tile === '=' && !state.gear.key) {
      say('A locked gate bars the way. An iron key must open it.');
      return false;
    }
    if (tile === '~' && !state.gear.rope) {
      say('The chasm yawns below. You need a rope to cross.');
      return false;
    }
    return true;
  }

  /** Breadth-first steps from (sx, sy) to (tx, ty) over tiles the walker may enter. */
  function route(sx, sy, tx, ty, walker) {
    if (sx === tx && sy === ty) return [];
    const start = key(sx, sy);
    const came = new Map([[start, null]]);
    const queue = [[sx, sy]];
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        const k = key(nx, ny);
        if (came.has(k)) continue;
        if (nx === tx && ny === ty) {
          came.set(k, [x, y]);
          const path = [];
          let at = [nx, ny];
          while (at[0] !== sx || at[1] !== sy) {
            const prev = came.get(key(at[0], at[1]));
            path.unshift([at[0] - prev[0], at[1] - prev[1]]);
            at = prev;
          }
          return path;
        }
        if (!walkableFor(nx, ny, walker)) continue;
        came.set(k, [x, y]);
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  /** What a walker may step on: the player needs gear for gate and chasm; foes never cross either. */
  function walkableFor(x, y, walker) {
    const tile = tileAt(x, y);
    if (tile === '#') return false;
    if (tile === '&') return false;
    if (tile === '=') return walker === 'player' && state.gear.key;
    if (tile === '~') return walker === 'player' && state.gear.rope;
    if (walker === 'foe' && enemyAt(x, y)) return false;
    return true;
  }

  /** Steps from the player to a tile, treating foes as walls (they are fought, not walked through). */
  function routeTo(tx, ty) {
    const path = route(state.player.x, state.player.y, tx, ty, 'player');
    if (path === null) return null;
    return path;
  }

  /** The shortest route to any tile beside (tx, ty): how you close in to strike. */
  function routeAdjacentTo(tx, ty) {
    let best = null;
    for (const [dx, dy] of DIRS) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (enemyAt(nx, ny)) continue;
      const path = route(state.player.x, state.player.y, nx, ny, 'player');
      if (path === null) continue;
      if (best === null || path.length < best.length) best = path;
    }
    return best;
  }

  function finishQuest(how) {
    if (state.questDone) return;
    state.questDone = true;
    say(how);
    say('The quest is done. Now get back down to the Trailhead — the way out is the < in Region 1.');
    changeThePass();
  }

  /** The return journey: rockfall blocks the old way, a new crack opens, fresh foes den behind you. */
  function changeThePass() {
    if (state.changed) return;
    state.changed = true;
    // Fresh foes den in the regions already crossed.
    const dens = [2, 3, 4, 6, 7, 8];
    for (const region of dens) {
      const room = pass.rooms[region];
      for (let tries = 0; tries < 60; tries += 1) {
        const x = room.x + rollInt(random, room.w);
        const y = room.y + rollInt(random, room.h);
        if (tileAt(x, y) !== '.' || enemyAt(x, y) || (x === state.player.x && y === state.player.y)) continue;
        const kind = region === 4 || region === 7 ? 'wolf' : 'goblin';
        state.enemies.push({ kind, x, y, hp: ENEMY_STATS[kind].hp, alive: true });
        break;
      }
    }
    // Rockfall: four corridor tiles collapse into rock — but never one whose fall would
    // seal the way back down: each collapse is kept only while the exit stays reachable.
    const corridorTiles = [];
    for (const tiles of Object.values(pass.links)) corridorTiles.push(...tiles);
    for (let i = 0; i < 4 && corridorTiles.length > 0; i += 1) {
      const pick = corridorTiles.splice(rollInt(random, corridorTiles.length), 1)[0];
      const [x, y] = pick;
      if (tileAt(x, y) !== '.' || enemyAt(x, y) || (x === state.player.x && y === state.player.y)) continue;
      grid[y][x] = '#';
      if (route(state.player.x, state.player.y, pass.exit.x, pass.exit.y, 'player') === null) grid[y][x] = '.';
    }
    // A new crack opens: a shortcut from the Chasm Crossing straight to the Scree.
    let x = pass.rooms[6].cx;
    let y = pass.rooms[6].cy;
    const tx = pass.rooms[4].cx;
    const ty = pass.rooms[4].cy;
    while (x !== tx) {
      x += Math.sign(tx - x);
      if (tileAt(x, y) === '#') grid[y][x] = '.';
    }
    while (y !== ty) {
      y += Math.sign(ty - y);
      if (tileAt(x, y) === '#') grid[y][x] = '.';
    }
    say('THE MOUNTAIN GROANS — the pass has changed behind you! Rockfall blocks the old way; a new crack opens.');
  }

  function die(cause) {
    state.over = true;
    state.outcome = { won: false, cause, turns: state.turns, kills: state.kills, regions: state.visited.size };
    say(`You are slain by ${cause}. The mountain keeps you.`);
  }

  function win() {
    state.over = true;
    state.outcome = { won: true, cause: '', turns: state.turns, kills: state.kills, regions: state.visited.size };
    say('THE MOUNTAIN LETS YOU GO. You step out of the pass, quest done, alive.');
  }

  function strikeFoe(foe) {
    const bonus = state.gear.sword ? 2 : 0;
    const dmg = 1 + rollInt(random, 4) + bonus;
    foe.hp -= dmg;
    const name = ENEMY_STATS[foe.kind].name;
    if (foe.hp <= 0) {
      foe.alive = false;
      state.kills += 1;
      say(`You strike the ${name} for ${dmg}. It falls.`);
      if (foe.kind === 'beast') {
        finishQuest('THE GREY BEAST FALLS! The Summit is quiet again.');
        return EVENT_QUEST | EVENT_CHANGED;
      }
      return 0;
    }
    say(`You strike the ${name} for ${dmg}. It snarls (${foe.hp} left).`);
    return 0;
  }

  function takeItem(item) {
    item.taken = true;
    if (item.kind === 'draught') {
      const healed = Math.min(state.player.maxHp - state.player.hp, DRAUGHT_HEAL);
      state.player.hp += healed;
      say(healed > 0 ? `You lift a draught and drink it down. +${healed} health.` : 'You lift a draught and drink it down. You feel hale.');
      return EVENT_PICKUP;
    }
    if (item.kind === 'relic') {
      finishQuest('You lift the Sunken Star! It is cold, and heavier than it looks.');
      return EVENT_PICKUP | EVENT_QUEST | EVENT_CHANGED;
    }
    if (item.kind === 'signpost') {
      state.clueFound = true;
      say(`Signpost: "${state.quest.clue}"`);
      return EVENT_PICKUP;
    }
    state.gear[item.kind] = true;
    say(`You take the ${item.label}. ${item.hint}`);
    return EVENT_PICKUP;
  }

  function movePlayer(nx, ny) {
    state.player.x = nx;
    state.player.y = ny;
    const region = regionOf(nx, ny);
    if (region !== state.region) {
      state.region = region;
      state.visited.add(region);
      say(state.questDone
        ? `Region ${region} of 9 — ${regionName(region)}. The pass is changed here.`
        : `Region ${region} of 9 — ${regionName(region)}.`);
    }
    const item = itemAt(nx, ny);
    if (item) return takeItem(item);
    if (tileAt(nx, ny) === '<') {
      if (state.questDone) {
        win();
        return EVENT_WIN;
      }
      say('The way down is here — but your quest is unfinished.');
    }
    return 0;
  }

  function regionName(n) {
    const names = ['', 'The Trailhead', 'Pine Steps', 'Goat Track', 'The Scree', 'The Dark Hollow', 'Chasm Crossing', 'The Old Shrine', 'The High Crags', 'The Summit'];
    return names[n];
  }

  /** One foe's turn: strike if beside you, close in if it has your scent, else wander. */
  function foeTurn(foe) {
    const dx = state.player.x - foe.x;
    const dy = state.player.y - foe.y;
    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
      const stats = ENEMY_STATS[foe.kind];
      let dmg = stats.dmg[0] + rollInt(random, stats.dmg[1] - stats.dmg[0] + 1);
      if (state.gear.shield) dmg = Math.max(0, dmg - 1);
      if (dmg === 0) {
        say(`The ${stats.name} lunges — your shield turns it aside.`);
        return 0;
      }
      state.player.hp -= dmg;
      say(`The ${stats.name} hits you for ${dmg}. (${Math.max(0, state.player.hp)} health left.)`);
      if (state.player.hp <= 0) {
        die(`a ${stats.name}`);
        return EVENT_HIT | EVENT_OVER;
      }
      return EVENT_HIT;
    }
    const path = route(foe.x, foe.y, state.player.x, state.player.y, 'foe');
    const steps = ENEMY_STATS[foe.kind].speed;
    if (path !== null && path.length <= STIR_RANGE) {
      // Wolves fear torchlight: they keep their distance while you carry fire.
      if (foe.kind === 'wolf' && state.gear.torch && path.length <= 3) {
        for (const [mx, my] of DIRS) {
          const nx = foe.x + mx;
          const ny = foe.y + my;
          if (!walkableFor(nx, ny, 'foe')) continue;
          if (nx === state.player.x && ny === state.player.y) continue;
          const away = route(nx, ny, state.player.x, state.player.y, 'foe');
          if (away !== null && away.length > path.length) {
            foe.x = nx;
            foe.y = ny;
            return 0;
          }
        }
        return 0;
      }
      for (let s = 0; s < steps && s < path.length; s += 1) {
        const [mx, my] = path[s];
        const nx = foe.x + mx;
        const ny = foe.y + my;
        if (nx === state.player.x && ny === state.player.y) break;
        if (enemyAt(nx, ny)) break;
        foe.x = nx;
        foe.y = ny;
      }
      return 0;
    }
    // No scent: wander, sometimes.
    if (random() < 0.25) {
      const [mx, my] = DIRS[rollInt(random, DIRS.length)];
      const nx = foe.x + mx;
      const ny = foe.y + my;
      if (walkableFor(nx, ny, 'foe') && !(nx === state.player.x && ny === state.player.y)) {
        foe.x = nx;
        foe.y = ny;
      }
    }
    return 0;
  }

  function enemiesAct() {
    let events = 0;
    for (const foe of state.enemies) {
      if (!foe.alive || state.over) break;
      events |= foeTurn(foe);
    }
    if (!state.over) {
      let beside = 0;
      for (const foe of state.enemies) {
        if (foe.alive && Math.abs(foe.x - state.player.x) <= 1 && Math.abs(foe.y - state.player.y) <= 1) beside += 1;
      }
      if (beside >= 2 && !state.outnumberedWarned) {
        state.outnumberedWarned = true;
        say('Outnumbered! Fall back to a doorway — only one foe can reach you there.');
      } else if (beside < 2) {
        state.outnumberedWarned = false;
      }
    }
    return events;
  }

  /** Is the adventurer standing in one-tile-wide ground, where only one foe can reach them? */
  function inNarrow() {
    const { x, y } = state.player;
    const blocked = (tx, ty) => tileAt(tx, ty) === '#' || tileAt(tx, ty) === '~' || tileAt(tx, ty) === '=';
    return (blocked(x, y - 1) && blocked(x, y + 1)) || (blocked(x - 1, y) && blocked(x + 1, y));
  }

  function foeAdjacent() {
    for (const foe of state.enemies) {
      if (foe.alive && Math.abs(foe.x - state.player.x) <= 1 && Math.abs(foe.y - state.player.y) <= 1) return foe;
    }
    return null;
  }

  /**
   * One keyboard turn. (dx, dy) is a step, (0, 0) waits a turn. Bumping a foe strikes it;
   * bumping the shrine breaks the curse. Then every foe takes its turn.
   */
  function step(dx, dy) {
    if (state.over) return 0;
    let events = 0;
    if (dx === 0 && dy === 0) {
      say('You wait, listening to the mountain.');
    } else {
      const nx = state.player.x + dx;
      const ny = state.player.y + dy;
      const foe = enemyAt(nx, ny);
      if (foe) {
        events |= strikeFoe(foe);
      } else if (tileAt(nx, ny) === '&' && state.quest.type === 'curse' && !state.questDone) {
        finishQuest('You strike the Shrine of Still Snow — it cracks, and the cold lifts from the pass!');
        events |= EVENT_QUEST | EVENT_CHANGED;
      } else if (canEnter(nx, ny)) {
        events |= movePlayer(nx, ny);
        // A foe beside you on narrow ground is the pass's real choice: meet it here, one
        // at a time, or fall back to open ground where it can be circled.
        const beside = foeAdjacent();
        if (beside && inNarrow() && !state.narrowWarned) {
          state.narrowWarned = true;
          say(`A ${ENEMY_STATS[beside.kind].name} blocks the narrow way — only one foe can reach you here. Strike, or fall back.`);
        } else if (!beside) {
          state.narrowWarned = false;
        }
      }
    }
    state.turns += 1;
    if (!state.over) events |= enemiesAct();
    return events;
  }

  /** Whether a tile is lit for the adventurer: the Dark Hollow hides what no torch lights. */
  function tileVisible(x, y) {
    if (regionOf(x, y) !== DARK_REGION) return true;
    if (state.gear.torch) return true;
    return Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y)) <= DARK_SIGHT;
  }

  function reset() {
    const fresh = createWorld(seed);
    state.player.x = fresh.state.player.x;
    state.player.y = fresh.state.player.y;
    state.player.hp = PLAYER_MAX_HP;
    state.grid = fresh.state.grid;
    state.gear = fresh.state.gear;
    state.clueFound = false;
    state.questDone = false;
    state.changed = false;
    state.region = 1;
    state.visited = new Set([1]);
    state.turns = 0;
    state.kills = 0;
    state.log = fresh.state.log.slice();
    state.enemies = fresh.state.enemies;
    state.items = fresh.state.items;
    state.outcome = null;
    state.over = false;
    state.outnumberedWarned = false;
    state.narrowWarned = false;
  }

  say(`Seed ${seed}. Quest: ${state.quest.verb} — ${state.quest.target}. Find the signpost in Region 2 for the true clue.`);
  return { state, step, reset, routeTo, routeAdjacentTo, tileAt, tileVisible, enemyAt, itemAt };
}
