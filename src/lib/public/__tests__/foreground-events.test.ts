import { afterEach, describe, expect, it, vi } from "vitest";
import { listenForeground } from "../foreground-events";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  Reflect.deleteProperty(document, "visibilityState");
});

describe("listenForeground", () => {
  it("calls onVisible when the page becomes visible and onHidden when it is hidden", () => {
    const onVisible = vi.fn();
    const onHidden = vi.fn();
    const stop = listenForeground({ onVisible, onHidden });
    setVisibility("hidden");
    expect(onHidden).toHaveBeenCalledTimes(1);
    expect(onVisible).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(onVisible).toHaveBeenCalledTimes(1);
    stop();
  });

  it("ignores the hidden state without an onHidden handler", () => {
    const onVisible = vi.fn();
    const stop = listenForeground({ onVisible });
    setVisibility("hidden");
    expect(onVisible).not.toHaveBeenCalled();
    stop();
  });

  it("reports the device coming back online only when asked", () => {
    const onOnline = vi.fn();
    const stop = listenForeground({ onVisible: vi.fn(), onOnline });
    window.dispatchEvent(new Event("online"));
    expect(onOnline).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops listening once unsubscribed", () => {
    const onVisible = vi.fn();
    const onOnline = vi.fn();
    const stop = listenForeground({ onVisible, onOnline });
    stop();
    setVisibility("visible");
    window.dispatchEvent(new Event("online"));
    expect(onVisible).not.toHaveBeenCalled();
    expect(onOnline).not.toHaveBeenCalled();
  });
});
