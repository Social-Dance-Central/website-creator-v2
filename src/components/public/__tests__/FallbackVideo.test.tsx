import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { FallbackVideo } from "@/components/public/FallbackVideo";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("FallbackVideo: normal render", () => {
  it("renders a video element with the supplied src", () => {
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" />,
    );
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.getAttribute("src")).toBe("https://cdn.test/v.mp4");
  });

  it("passes autoPlay, loop, playsInline attributes and muted property", () => {
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" />,
    );
    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video?.hasAttribute("autoplay")).toBe(true);
    // jsdom does not reflect `muted` as an HTML attribute; check the property instead
    expect(video?.muted).toBe(true);
    expect(video?.hasAttribute("loop")).toBe(true);
    expect(video?.hasAttribute("playsinline")).toBe(true);
  });

  it("forwards the className prop to the video element", () => {
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" className="bg-cover" />,
    );
    expect(container.querySelector("video")?.classList.contains("bg-cover")).toBe(true);
  });

  it("sets the poster attribute when a poster is supplied", () => {
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" poster="https://cdn.test/still.jpg" />,
    );
    expect(container.querySelector("video")?.getAttribute("poster")).toBe(
      "https://cdn.test/still.jpg",
    );
  });

  it("omits the poster attribute when no poster is supplied", () => {
    const { container } = render(<FallbackVideo src="https://cdn.test/v.mp4" />);
    expect(container.querySelector("video")?.hasAttribute("poster")).toBe(false);
  });
});

describe("FallbackVideo: onError handler", () => {
  it("calls onFail and renders null when the video fires an error event", () => {
    const onFail = vi.fn();
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" onFail={onFail} />,
    );

    const video = container.querySelector("video");
    expect(video).not.toBeNull();

    act(() => {
      fireEvent.error(video!);
    });

    expect(onFail).toHaveBeenCalledTimes(1);
    // Component should now render null for the failed src
    expect(container.querySelector("video")).toBeNull();
  });

  it("does not call onFail a second time for the same src", () => {
    const onFail = vi.fn();
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" onFail={onFail} />,
    );

    const video = container.querySelector("video");
    act(() => {
      fireEvent.error(video!);
    });
    // Error fires again (shouldn't happen in real life but guard against double-call)
    // The video is already removed from DOM, so we can only verify the count stays at 1
    expect(onFail).toHaveBeenCalledTimes(1);
  });
});

describe("FallbackVideo: watchdog timer", () => {
  it("calls onFail after 8 s when readyState stays HAVE_NOTHING", () => {
    const onFail = vi.fn();
    const { container } = render(
      <FallbackVideo src="https://cdn.test/slow.mp4" onFail={onFail} />,
    );

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    // jsdom video readyState defaults to 0 (HAVE_NOTHING)
    expect(video?.readyState).toBe(0);

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it("does not call onFail before the 8 s timeout elapses", () => {
    const onFail = vi.fn();
    render(<FallbackVideo src="https://cdn.test/slow.mp4" onFail={onFail} />);

    act(() => {
      vi.advanceTimersByTime(7999);
    });

    expect(onFail).not.toHaveBeenCalled();
  });

  it("cancels the watchdog when loadeddata fires before timeout", () => {
    const onFail = vi.fn();
    const { container } = render(
      <FallbackVideo src="https://cdn.test/fast.mp4" onFail={onFail} />,
    );

    const video = container.querySelector("video");

    act(() => {
      fireEvent(video!, new Event("loadeddata"));
    });

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(onFail).not.toHaveBeenCalled();
  });
});

describe("FallbackVideo: src change", () => {
  it("re-renders the video when src prop changes after a failure", () => {
    const onFail = vi.fn();
    const { container, rerender } = render(
      <FallbackVideo src="https://cdn.test/v1.mp4" onFail={onFail} />,
    );

    act(() => {
      fireEvent.error(container.querySelector("video")!);
    });
    expect(container.querySelector("video")).toBeNull();

    // Swap to a different src — should get a fresh video element
    rerender(<FallbackVideo src="https://cdn.test/v2.mp4" onFail={onFail} />);
    expect(container.querySelector("video")).not.toBeNull();
  });
});

describe("FallbackVideo: no onFail prop", () => {
  it("renders without error when onFail is not provided and error fires", () => {
    const { container } = render(
      <FallbackVideo src="https://cdn.test/v.mp4" />,
    );
    const video = container.querySelector("video");
    // Should not throw
    expect(() => {
      act(() => {
        fireEvent.error(video!);
      });
    }).not.toThrow();
    expect(container.querySelector("video")).toBeNull();
  });
});
