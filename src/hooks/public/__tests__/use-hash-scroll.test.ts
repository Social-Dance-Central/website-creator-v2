import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useHashScroll } from "@/hooks/public/use-hash-scroll";

// jsdom does not implement scrollTo or getBoundingClientRect; stub them out.
const scrollToMock = vi.fn();
const getBoundingClientRectMock = vi.fn(() => ({
  top: 100,
  left: 0,
  right: 0,
  bottom: 0,
  width: 0,
  height: 0,
  x: 0,
  y: 0,
  toJSON: () => ({}),
}));

beforeEach(() => {
  scrollToMock.mockClear();
  getBoundingClientRectMock.mockClear();
  window.scrollTo = scrollToMock;
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true, writable: true });
});

afterEach(() => {
  // Reset location hash so tests are isolated
  window.location.hash = "";
  vi.restoreAllMocks();
});

describe("useHashScroll", () => {
  it("does nothing when there is no hash in the URL", () => {
    window.location.hash = "";
    renderHook(() => { useHashScroll(true); });
    expect(scrollToMock).not.toHaveBeenCalled();
  });

  it("does nothing when ready=false even with a hash", () => {
    window.location.hash = "#section-about";
    const div = document.createElement("div");
    div.id = "section-about";
    div.getBoundingClientRect = getBoundingClientRectMock;
    document.body.appendChild(div);

    renderHook(() => { useHashScroll(false); });
    expect(scrollToMock).not.toHaveBeenCalled();

    document.body.removeChild(div);
  });

  it("calls window.scrollTo when a matching element exists for the hash", () => {
    window.location.hash = "#section-contact";
    const div = document.createElement("div");
    div.id = "section-contact";
    div.getBoundingClientRect = getBoundingClientRectMock;
    document.body.appendChild(div);

    renderHook(() => { useHashScroll(true); });
    expect(scrollToMock).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "instant" }),
    );

    document.body.removeChild(div);
  });

  it("does not call scrollTo when the hash element does not exist in the DOM", () => {
    window.location.hash = "#section-nonexistent";
    renderHook(() => { useHashScroll(true); });
    // scrollToTarget() checks for element existence; if not found it returns early
    expect(scrollToMock).not.toHaveBeenCalled();
  });

  it("uses a non-negative top value (clamps to 0 when element is near top)", () => {
    window.location.hash = "#section-top";
    // getBoundingClientRect.top = 10, scrollY = 0 → top = 10 - 64 = -54 → clamped to 0
    const div = document.createElement("div");
    div.id = "section-top";
    div.getBoundingClientRect = vi.fn(() => ({
      top: 10,
      left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    }));
    document.body.appendChild(div);

    renderHook(() => { useHashScroll(true); });
    expect(scrollToMock).toHaveBeenCalledWith(
      expect.objectContaining({ top: 0, behavior: "instant" }),
    );

    document.body.removeChild(div);
  });

  it("offsets the landing by the navbar's published --nav-offset height", () => {
    window.location.hash = "#section-tall";
    document.documentElement.style.setProperty("--nav-offset", "185px");
    const div = document.createElement("div");
    div.id = "section-tall";
    div.getBoundingClientRect = vi.fn(() => ({
      top: 500,
      left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    }));
    document.body.appendChild(div);

    renderHook(() => { useHashScroll(true); });
    expect(scrollToMock).toHaveBeenCalledWith(
      expect.objectContaining({ top: 315, behavior: "instant" }),
    );

    document.body.removeChild(div);
    document.documentElement.style.removeProperty("--nav-offset");
  });

  it("cleans up event listeners on unmount", () => {
    window.location.hash = "#section-cleanup";
    const removeEventListenerSpy = vi.spyOn(window, "removeEventListener");

    const div = document.createElement("div");
    div.id = "section-cleanup";
    div.getBoundingClientRect = getBoundingClientRectMock;
    document.body.appendChild(div);

    const { unmount } = renderHook(() => { useHashScroll(true); });
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalled();
    document.body.removeChild(div);
  });
});
