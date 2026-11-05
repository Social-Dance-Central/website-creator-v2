import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDraftField } from "../use-draft-field";

describe("useDraftField", () => {
  it("starts from the saved value", () => {
    const { result } = renderHook(() => useDraftField("https://a.example", vi.fn()));
    expect(result.current.draft).toBe("https://a.example");
  });

  it("follows a page value written elsewhere (another editor, undo)", () => {
    const { result, rerender } = renderHook(({ saved }) => useDraftField(saved, vi.fn()), {
      initialProps: { saved: "one" },
    });
    rerender({ saved: "two" });
    expect(result.current.draft).toBe("two");
  });

  it("does not rewrite the draft when the page echoes this field's own commit", () => {
    const write = vi.fn();
    const { result, rerender } = renderHook(({ saved }) => useDraftField(saved, write), {
      initialProps: { saved: "" },
    });
    // The user types "https://x.example/" (trailing slash); the page keeps the normalised origin.
    act(() => {
      result.current.setDraft("https://x.example/");
      result.current.commit("https://x.example");
    });
    expect(write).toHaveBeenCalledWith("https://x.example");
    rerender({ saved: "https://x.example" });
    expect(result.current.draft).toBe("https://x.example/");
  });

  it("follows an external change that follows one of its own commits", () => {
    const { result, rerender } = renderHook(({ saved }) => useDraftField(saved, vi.fn()), {
      initialProps: { saved: "" },
    });
    act(() => { result.current.commit("mine"); });
    rerender({ saved: "mine" });
    rerender({ saved: "theirs" });
    expect(result.current.draft).toBe("theirs");
  });
});
