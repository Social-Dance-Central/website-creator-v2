import { describe, expect, it } from "vitest";
import { EDITOR_TABS, editorTabsFor, isEditorTab, resolveEditorTab } from "../editor-tabs";

describe("editor tabs", () => {
  it("shows the Blog tab on websites and swaps it for Schedule in app mode", () => {
    expect(editorTabsFor(false)).toBe(EDITOR_TABS);
    expect(editorTabsFor(true).map((t) => t.value)).toEqual(["content", "pages", "sections", "schedule", "design", "analytics", "settings"]);
  });

  it("adds the Notifications tab right after Schedule while the plugin is on (app mode only)", () => {
    expect(editorTabsFor(true, true).map((t) => t.value)).toEqual(["content", "pages", "sections", "schedule", "notifications", "design", "analytics", "settings"]);
    expect(editorTabsFor(false, true)).toBe(EDITOR_TABS);
    expect(isEditorTab("notifications")).toBe(true);
  });

  it("maps a persisted tab onto a tab the site shows", () => {
    expect(resolveEditorTab("blog", true)).toBe("schedule");
    expect(resolveEditorTab("schedule", false)).toBe("blog");
    expect(resolveEditorTab("notifications", false)).toBe("blog");
    expect(resolveEditorTab("notifications", true, false)).toBe("schedule");
    expect(resolveEditorTab("notifications", true, true)).toBe("notifications");
    expect(resolveEditorTab("design", true, true)).toBe("design");
  });
});
