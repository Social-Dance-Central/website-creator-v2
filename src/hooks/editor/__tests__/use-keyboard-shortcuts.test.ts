/**
 * useKeyboardShortcuts tests.
 *
 * The hook attaches a keydown listener to window. We fire synthetic keyboard
 * events and verify that the correct store methods are invoked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useKeyboardShortcuts } from "../use-keyboard-shortcuts";
import { useUIStore } from "@/store/ui-store";
import type { EditorStoreApi } from "@/store/editor-store";

// ── Helpers ────────────────────────────────────────────────────────────────

function makeStore(overrides: {
  undo?: () => void;
  redo?: () => void;
} = {}): EditorStoreApi {
  const undo = overrides.undo ?? vi.fn();
  const redo = overrides.redo ?? vi.fn();
  return {
    temporal: {
      getState: () => ({ undo, redo, pastStates: [], futureStates: [] }),
      subscribe: vi.fn(() => vi.fn()),
    },
    getState: vi.fn(() => ({ page: null })),
    subscribe: vi.fn(() => vi.fn()),
  } as unknown as EditorStoreApi;
}

function fireKey(key: string, options: KeyboardEventInit = {}) {
  window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...options }));
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("useKeyboardShortcuts", () => {
  beforeEach(() => {
    // Reset full-screen preview state before each test
    useUIStore.setState({ isFullScreenPreview: false });
  });

  describe("Ctrl/Cmd+S — retired explicit save", () => {
    it("swallows the browser's Save dialog for Ctrl+S and Cmd+S", () => {
      const store = makeStore();
      renderHook(() => { useKeyboardShortcuts(store); });
      for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
        const event = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true, ...init });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      }
    });

    it("leaves a bare S keypress alone", () => {
      const store = makeStore();
      renderHook(() => { useKeyboardShortcuts(store); });
      const event = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });

    it("still swallows Ctrl+S when it targets an <input>", () => {
      const store = makeStore();
      renderHook(() => { useKeyboardShortcuts(store); });
      const input = document.createElement("input");
      document.body.appendChild(input);
      const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      input.remove();
    });
  });

  describe("Ctrl/Cmd+Z — undo", () => {
    it("calls store.temporal undo when Ctrl+Z is pressed", () => {
      const undo = vi.fn();
      const store = makeStore({ undo });
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("z", { ctrlKey: true });
      expect(undo).toHaveBeenCalledOnce();
    });

    it("does not call undo when Ctrl+Shift+Z is pressed", () => {
      const undo = vi.fn();
      const store = makeStore({ undo });
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("z", { ctrlKey: true, shiftKey: true });
      expect(undo).not.toHaveBeenCalled();
    });

    it("does not call undo when the event target is an <input>", () => {
      const undo = vi.fn();
      const store = makeStore({ undo });
      renderHook(() => { useKeyboardShortcuts(store); });
      const input = document.createElement("input");
      document.body.appendChild(input);
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
      expect(undo).not.toHaveBeenCalled();
      input.remove();
    });

    it("does not call undo when the event target is a <textarea>", () => {
      const undo = vi.fn();
      const store = makeStore({ undo });
      renderHook(() => { useKeyboardShortcuts(store); });
      const textarea = document.createElement("textarea");
      document.body.appendChild(textarea);
      textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
      expect(undo).not.toHaveBeenCalled();
      textarea.remove();
    });
  });

  describe("Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y — redo", () => {
    it("calls redo when Ctrl+Shift+Z is pressed", () => {
      const redo = vi.fn();
      const store = makeStore({ redo });
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("z", { ctrlKey: true, shiftKey: true });
      expect(redo).toHaveBeenCalledOnce();
    });

    it("calls redo when Ctrl+Y is pressed", () => {
      const redo = vi.fn();
      const store = makeStore({ redo });
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("y", { ctrlKey: true });
      expect(redo).toHaveBeenCalledOnce();
    });

  });

  describe("Escape — exit fullscreen preview", () => {
    it("calls toggleFullScreenPreview when Escape is pressed and preview is fullscreen", () => {
      useUIStore.setState({ isFullScreenPreview: true });
      const store = makeStore();
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("Escape");
      expect(useUIStore.getState().isFullScreenPreview).toBe(false);
    });

    it("does not toggle fullscreen when Escape is pressed and preview is not fullscreen", () => {
      useUIStore.setState({ isFullScreenPreview: false });
      const store = makeStore();
      renderHook(() => { useKeyboardShortcuts(store); });
      fireKey("Escape");
      expect(useUIStore.getState().isFullScreenPreview).toBe(false);
    });
  });

  describe("cleanup", () => {
    it("removes the keydown listener when the hook unmounts", () => {
      const undo = vi.fn();
      const store = makeStore({ undo });
      const { unmount } = renderHook(() => {
        useKeyboardShortcuts(store);
      });
      unmount();
      fireKey("z", { ctrlKey: true });
      expect(undo).not.toHaveBeenCalled();
    });
  });
});
