/**
 * @file undo-gesture.ts
 * @description One undo step for one interaction of a continuous control. A native colour picker
 * fires a change for every pointer move, and each change is a store edit: without grouping, picking
 * one colour fills the whole undo history. The control wraps every change of one interaction in
 * `gesture.run(...)`; the editor store (`src/store/editor-store.yjs.ts`) reads `activeUndoGesture()`
 * when an edit starts and keeps consecutive edits of the same gesture in a single undo step.
 *
 * The scope is the call stack of `run`, so it only covers store edits made synchronously inside it
 * (every editor `onChange` handler writes synchronously). It needs no provider: a control stays a
 * plain `value` / `onChange` component and works unchanged without a store. Editor-only.
 */

/** One interaction of one control (see `createUndoGesture`). */
export interface UndoGesture {
  /** Run `edit`: the store edits it makes join the undo step of this interaction. */
  run: (edit: () => void) => void;
  /** The interaction is over (picker dismissed, pointer released, focus left): the next `run` starts a new undo step. */
  end: () => void;
}

/** The key of the gesture whose `run` is on the call stack. Keys are compared by identity. */
let active: object | null = null;

/** The gesture the current call stack belongs to, or null. Read by the editor store before each local edit. */
export function activeUndoGesture(): object | null {
  return active;
}

/**
 * Create the gesture of one control. Any other edit (another control, undo, redo) also ends the
 * step, so a missed `end()` can only merge two back-to-back interactions of this same control.
 */
export function createUndoGesture(): UndoGesture {
  let key: object = {};
  return {
    run: (edit) => {
      const outer = active;
      active = key;
      try {
        edit();
      } finally {
        active = outer;
      }
    },
    end: () => {
      key = {};
    },
  };
}
