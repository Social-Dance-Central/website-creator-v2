import { describe, expect, it } from "vitest";
import { EDITOR_TABS, editorTabsFor, isEditorTab, resolveEditorTab } from "../editor-tabs";

describe("editor tabs", () => {
  it("shows the Blog tab on websites and swaps it for Schedule + Notifications in app mode", () => {
    expect(editorTabsFor(false)).toBe(EDITOR_TABS);
    expect(editorTabsFor(true).map((t) => t.value)).toEqual(["content", "pages", "sections", "schedule", "notifications", "design", "analytics", "settings"]);
    expect(isEditorTab("notifications")).toBe(true);
  });

  it("maps a persisted tab onto a tab the site shows", () => {
    expect(resolveEditorTab("blog", true)).toBe("schedule");
    expect(resolveEditorTab("schedule", false)).toBe("blog");
    expect(resolveEditorTab("notifications", false)).toBe("content");
    expect(resolveEditorTab("notifications", true)).toBe("notifications");
    expect(resolveEditorTab("design", true)).toBe("design");
  });
});
