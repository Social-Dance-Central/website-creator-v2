import "@testing-library/jest-dom/vitest";

// base-ui Switch (and other pointer-aware components) call `new PointerEvent()`
// internally when handling clicks. jsdom doesn't provide PointerEvent, so we
// shim it so Switch tests don't throw "PointerEvent is not defined".
// Guard on MouseEvent too: node-environment tests (// @vitest-environment node)
// run this setup file but have no DOM globals — skip the shim there.
if (typeof globalThis.MouseEvent !== "undefined" && typeof globalThis.PointerEvent === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).PointerEvent = class PointerEvent extends MouseEvent {
    public pointerId: number;
    public pointerType: string;
    constructor(type: string, init?: PointerEventInit) {
      super(type, init);
      this.pointerId = init?.pointerId ?? 0;
      this.pointerType = init?.pointerType ?? "mouse";
    }
  };
}
