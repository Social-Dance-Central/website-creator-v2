/**
 * @file editor-tabs.ts
 * @description The editor sidebar's tab registry — the single list of tab
 * value/label pairs, plus the `EditorTab` union derived from it. Consumed by
 * EditorSidebar (which renders the strip) and by the UI store (which types the
 * persisted `activeTab`), so the two can never drift apart.
 */

/** Tabs every editor user sees, in strip order. */
export const EDITOR_TABS = [
  { value: "content", label: "Personalise" },
  { value: "pages", label: "Pages" },
  { value: "sections", label: "Sections" },
  { value: "blog", label: "Blog" },
  { value: "design", label: "Branding" },
  { value: "analytics", label: "Analytics" },
  { value: "settings", label: "Settings" },
] as const;

/**
 * The admin-only tab. Rendered after a divider rather than inside
 * {@link EDITOR_TABS}, but it is still a legal `activeTab` value — a
 * non-admin landing on it simply sees no panel.
 */
export const EDITOR_ADMIN_TAB = { value: "advanced", label: "Admin" } as const;

/** Every value the sidebar can select, admin tab included. */
export type EditorTab =
  | (typeof EDITOR_TABS)[number]["value"]
  | typeof EDITOR_ADMIN_TAB.value;

const EDITOR_TAB_VALUES = new Set<string>([
  ...EDITOR_TABS.map((t) => t.value),
  EDITOR_ADMIN_TAB.value,
]);

/** Narrow an untyped tab value (persisted state, base-ui callbacks) to a known tab. */
export function isEditorTab(value: unknown): value is EditorTab {
  return typeof value === "string" && EDITOR_TAB_VALUES.has(value);
}
