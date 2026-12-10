// The screenshot scenes behind ?shot=start|play|return|end. Each one plays the real rules
// forward from a fresh world, steered by the same breadth-first pathfinding a player would
// use — walk to the signpost, take the gear, close in and strike — so the frame is what a
// short game really looks like, and the same seed always gives the same frame.
//
//   start  — the climb begins: the clue found, sword in hand, Region 2.
//   play   — an ordinary encounter: a goblin fought and felled, a wolf closing in at a
//             doorway, where only one foe can reach the adventurer at a time.
//   return — the quest done and the pass changed: rockfall, fresh foes, a new crack open,
//             on the way back down to the Trailhead.
//   end    — the run's end: the quest done and the way down reached, outcome reported.

import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const MAX_TURNS = 6000;

/** Walk the route to (tx, ty), fighting anything that steps into the way, until there. */
function walkTo(world, tx, ty) {
  const state = world.state;
  for (let i = 0; i < MAX_TURNS && !state.over; i += 1) {
    if (state.player.x === tx && state.player.y === ty) return true;
    if (state.player.hp <= 8) {
      const draught = nearestItem(world, 'draught');
      if (draught && walkTo(world, draught.x, draught.y)) continue;
    }
    const path = world.routeTo(tx, ty);
    if (path === null || path.length === 0) return false;
    const [dx, dy] = path[0];
    world.step(dx, dy);
  }
  return state.player.x === tx && state.player.y === ty;
}

/** Step beside a foe and strike it until it falls. */
function fightFoe(world, foe) {
  const state = world.state;
  for (let i = 0; i < 200 && foe.alive && !state.over; i += 1) {
    const adjacent = Math.abs(foe.x - state.player.x) <= 1 && Math.abs(foe.y - state.player.y) <= 1;
    if (adjacent) {
      world.step(foe.x - state.player.x, foe.y - state.player.y);
      continue;
    }
    const path = world.routeAdjacentTo(foe.x, foe.y);
    if (path === null || path.length === 0) return false;
    const [dx, dy] = path[0];
    world.step(dx, dy);
  }
  return !foe.alive;
}

/** Move beside a foe and stop there, without striking: the encounter, held at its choice. */
function closeWith(world, foe) {
  const state = world.state;
  for (let i = 0; i < MAX_TURNS && !state.over; i += 1) {
    const adjacent = Math.abs(foe.x - state.player.x) <= 1 && Math.abs(foe.y - state.player.y) <= 1;
    if (adjacent) return true;
    const path = world.routeAdjacentTo(foe.x, foe.y);
    if (path === null || path.length === 0) return false;
    const [dx, dy] = path[0];
    world.step(dx, dy);
  }
  return false;
}

function nearestItem(world, kind) {
  const state = world.state;
  let best = null;
  let bestLen = Infinity;
  for (const item of state.items) {
    if (item.taken || item.kind !== kind) continue;
    const path = world.routeTo(item.x, item.y);
    if (path !== null && path.length < bestLen) {
      best = item;
      bestLen = path.length;
    }
  }
  return best;
}

function nearestEnemy(world, kind) {
  const state = world.state;
  let best = null;
  let bestLen = Infinity;
  for (const foe of state.enemies) {
    if (!foe.alive) continue;
    if (kind && foe.kind !== kind) continue;
    const path = world.routeAdjacentTo(foe.x, foe.y);
    if (path !== null && path.length < bestLen) {
      best = foe;
      bestLen = path.length;
    }
  }
  return best;
}

function itemPos(world, kind) {
  const item = world.state.items.find((entry) => entry.kind === kind && !entry.taken);
  return item ? { x: item.x, y: item.y } : null;
}

/** Play the climb through to the quest's end: clue, gear in order, then the quest itself. */
function completeQuest(world) {
  const state = world.state;
  const signpost = state.pass.signpost;
  walkTo(world, signpost.x, signpost.y);
  for (const kind of ['sword', 'shield', 'rope', 'torch', 'key']) {
    if (state.over) return;
    const spot = itemPos(world, kind);
    if (spot) walkTo(world, spot.x, spot.y);
  }
  if (state.over) return;
  if (state.quest.type === 'relic') {
    const spot = itemPos(world, 'relic');
    if (spot) walkTo(world, spot.x, spot.y);
  } else if (state.quest.type === 'curse') {
    const mark = state.pass.questMark;
    closeWith(world, { x: mark.x, y: mark.y, alive: true });
    const adjacent = Math.abs(mark.x - state.player.x) <= 1 && Math.abs(mark.y - state.player.y) <= 1;
    if (!state.over && adjacent) world.step(mark.x - state.player.x, mark.y - state.player.y);
  } else {
    const beast = state.enemies.find((foe) => foe.kind === 'beast' && foe.alive);
    if (beast) fightFoe(world, beast);
  }
}

/**
 * Set `world` to the named scene (start, play, return or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'play') {
    const signpost = state.pass.signpost;
    walkTo(world, signpost.x, signpost.y);
    for (const kind of ['sword', 'shield', 'rope']) {
      const spot = itemPos(world, kind);
      if (spot) walkTo(world, spot.x, spot.y);
    }
    const goblin = nearestEnemy(world, 'goblin');
    if (goblin) fightFoe(world, goblin);
    const wolf = nearestEnemy(world, 'wolf');
    if (wolf) closeWith(world, wolf);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'return') {
    completeQuest(world);
    // Walk back toward the way down a good way into the changed pass, then stop and look:
    // the panel's RETURN banner, fresh foes and rockfall all show on the one map.
    for (let i = 0; i < 25 && !state.over; i += 1) {
      const path = world.routeTo(state.pass.exit.x, state.pass.exit.y);
      if (path === null || path.length === 0) break;
      const [dx, dy] = path[0];
      world.step(dx, dy);
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    completeQuest(world);
    if (!state.over) {
      walkTo(world, state.pass.exit.x, state.pass.exit.y);
    }
    return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY, best: state.turns };
  }
  // start: the cover. Clue found, sword in hand, standing in Region 2.
  const signpost = state.pass.signpost;
  walkTo(world, signpost.x, signpost.y);
  const sword = itemPos(world, 'sword');
  if (sword) walkTo(world, sword.x, sword.y);
  return { screen: SCREEN_PLAY, best: 0 };
}
