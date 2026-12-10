// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// The map is a 62x30 ASCII grid at 16 px a cell; the panel on the right names the seed, the
// region, the quest, the clue and the gear, and the log along the bottom tells the run's story.

export const FIELD = { width: 1280, height: 720 };

/** The ASCII map: 62 columns by 30 rows, one 16 px cell each, at (16, 52). */
export const MAP = { cols: 62, rows: 30, tile: 16, x: 16, y: 52 };

/** The side panel: seed, region, quest, clue, gear, health, turns. */
export const PANEL = { x: 1024, y: 52, width: 240, height: 480 };

/** The message log along the bottom, newest line last. */
export const LOG = { x: 16, y: 544, width: 1248, lines: 4 };

export const PLAYER_MAX_HP = 24;

/** A draught drunk the moment it is lifted heals this much. */
export const DRAUGHT_HEAL = 8;

/** How far the eye reaches in the Dark Hollow without a torch. */
export const DARK_SIGHT = 4;

/** Enemies only stir when the adventurer is this close (BFS steps). */
export const STIR_RANGE = 9;

export const PALETTE = {
  backdrop: '#0d0f14',
  panel: '#161a23',
  panelEdge: '#2c3342',
  text: '#e8e4d8',
  muted: '#8b93a3',
  dim: '#4a5160',
  gold: '#f2c94c',
  red: '#e5534b',
  green: '#7bc47f',
  cyan: '#6fc3df',
  magenta: '#d484e0',
  player: '#ffd75e',
  wall: '#5a6272',
  floor: '#3a4152',
  title: '#f2c94c',
};

export const FONT = '"Courier New", Courier, monospace';

/** Where the best run's score is kept between visits (this browser only). */
export const BEST_KEY = 'mountain-calls.best';
