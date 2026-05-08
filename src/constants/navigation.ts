export const NAV_MODE = {
  MENU: "menu",
  SUBMENU: "submenu",
  PAGE: "page",
  HIDDEN: "hidden",
} as const;

export type NavModeValue = (typeof NAV_MODE)[keyof typeof NAV_MODE];

export const NAV_MODES: Array<{ value: NavModeValue; label: string; description: string }> = [
  { value: "menu", label: "Menu", description: "Visible in main navigation" },
  { value: "submenu", label: "Submenu", description: "Nested under a parent section" },
  { value: "page", label: "Page", description: "Rendered as a separate page" },
  { value: "hidden", label: "Hidden", description: "Not visible in navigation" },
];
