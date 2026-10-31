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

/**
 * App-mode only: replaces the Blog tab (same strip position). App-mode sites are
 * festival-style phone apps whose content is a schedule, not a blog.
 */
export const EDITOR_SCHEDULE_TAB = { value: "schedule", label: "Schedule" } as const;

/**
 * App mode with the Notifications plugin on: the organizer's announcement panel
 * (compose, send, history), right after the Schedule tab.
 */
export const EDITOR_NOTIFICATIONS_TAB = { value: "notifications", label: "Notifications" } as const;

/** Every value the sidebar can select, admin and app-mode tabs included. */
export type EditorTab =
  | (typeof EDITOR_TABS)[number]["value"]
  | typeof EDITOR_ADMIN_TAB.value
  | typeof EDITOR_SCHEDULE_TAB.value
  | typeof EDITOR_NOTIFICATIONS_TAB.value;

const EDITOR_TAB_VALUES = new Set<string>([
  ...EDITOR_TABS.map((t) => t.value),
  EDITOR_ADMIN_TAB.value,
  EDITOR_SCHEDULE_TAB.value,
  EDITOR_NOTIFICATIONS_TAB.value,
]);

/** Narrow an untyped tab value (persisted state, base-ui callbacks) to a known tab. */
export function isEditorTab(value: unknown): value is EditorTab {
  return typeof value === "string" && EDITOR_TAB_VALUES.has(value);
}

/**
 * The strip's tabs for a site: in app mode the Blog tab becomes the Schedule tab,
 * followed by the Notifications tab while that plugin is on.
 */
export function editorTabsFor(appMode: boolean, notifications = false): readonly { value: EditorTab; label: string }[] {
  if (!appMode) return EDITOR_TABS;
  const tabs: { value: EditorTab; label: string }[] = [];
  for (const tab of EDITOR_TABS) {
    if (tab.value !== "blog") {
      tabs.push(tab);
      continue;
    }
    tabs.push(EDITOR_SCHEDULE_TAB);
    if (notifications) tabs.push(EDITOR_NOTIFICATIONS_TAB);
  }
  return tabs;
}

/**
 * Map a (possibly persisted) active tab onto the tabs this site actually shows,
 * so switching app mode or the Notifications plugin on/off never leaves the
 * sidebar on a hidden tab.
 */
export function resolveEditorTab(tab: EditorTab, appMode: boolean, notifications = false): EditorTab {
  if (appMode && tab === "blog") return EDITOR_SCHEDULE_TAB.value;
  if (!appMode && (tab === EDITOR_SCHEDULE_TAB.value || tab === EDITOR_NOTIFICATIONS_TAB.value)) return "blog";
  if (appMode && !notifications && tab === EDITOR_NOTIFICATIONS_TAB.value) return EDITOR_SCHEDULE_TAB.value;
  return tab;
}
