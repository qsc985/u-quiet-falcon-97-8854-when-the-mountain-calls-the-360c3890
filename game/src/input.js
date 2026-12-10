// Keyboard input for a turn-based game. Each press of a move key queues exactly one step,
// so one keypress is one turn and holding a key walks on, step by step. One-shot presses
// (start, restart, pause) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const MOVES = new Map([
  ['ArrowLeft', [-1, 0]], ['KeyH', [-1, 0]], ['KeyA', [-1, 0]],
  ['ArrowRight', [1, 0]], ['KeyL', [1, 0]], ['KeyD', [1, 0]],
  ['ArrowUp', [0, -1]], ['KeyK', [0, -1]], ['KeyW', [0, -1]],
  ['ArrowDown', [0, 1]], ['KeyJ', [0, 1]], ['KeyS', [0, 1]],
]);
const WAIT = new Set(['Period', 'Space']);
const CONFIRM = new Set(['Enter', 'NumpadEnter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput() {
  const moves = [];
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    const step = MOVES.get(event.code);
    if (step) {
      moves.push(step);
    } else if (WAIT.has(event.code)) {
      moves.push([0, 0]);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else {
      return;
    }
    event.preventDefault();
  });
  // A key released while the tab is hidden never sends keyup: drop the queue on blur.
  window.addEventListener('blur', () => {
    moves.length = 0;
  });

  return {
    /** The next queued step ([dx, dy], or [0, 0] to wait), or null when no key was pressed. */
    takeMove() {
      return moves.length > 0 ? moves.shift() : null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
