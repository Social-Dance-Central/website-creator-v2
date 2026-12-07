/**
 * @file use-undo-gesture.ts
 * @description `useInputUndoGesture`: the React side of `@/lib/editor/undo-gesture` for a native
 * `<input>` that changes continuously, so one visit to a colour picker is one undo step instead
 * of one per pointer move. Editor-only.
 */

import { useCallback, useRef, useState, type RefCallback } from "react";
import { createUndoGesture, type UndoGesture } from "@/lib/editor/undo-gesture";

/** Native events after which the next change of an input belongs to a new interaction. */
const INPUT_GESTURE_END_EVENTS = ["change", "blur"] as const;

/**
 * The undo gesture of a native `<input>` that changes continuously: `type="color"`, or a text box
 * that writes on every keystroke. Pass `inputRef` to the input and wrap its changes in
 * `gesture.run`. The gesture ends when the browser reports the value as committed (the native
 * `change` event: colour picker dismissed, Enter in a text box), and when the input loses focus
 * or unmounts. React cannot report the first: its `onChange` is the native `input` event, one per
 * pointer move, so the listeners go on the element itself.
 */
export function useInputUndoGesture(): { gesture: UndoGesture; inputRef: RefCallback<HTMLInputElement> } {
  const [gesture] = useState(createUndoGesture);
  const attached = useRef<HTMLInputElement | null>(null);
  const inputRef = useCallback(
    (input: HTMLInputElement | null) => {
      for (const type of INPUT_GESTURE_END_EVENTS) {
        attached.current?.removeEventListener(type, gesture.end);
        input?.addEventListener(type, gesture.end);
      }
      attached.current = input;
      if (!input) gesture.end();
    },
    [gesture],
  );
  return { gesture, inputRef };
}
