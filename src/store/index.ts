/**
 * @file index.ts
 * @description Barrel for the editor's state layer. Re-exports the per-mount
 * document store factory (`createEditorStore`) plus the three app-wide zustand
 * singletons: UI/tab state, auth/session, and the chrome (editor shell) theme.
 *
 * Consumers import from "@/store" rather than the individual modules, so this
 * file is the one place that fixes what counts as shared editor state.
 */

export { createEditorStore } from "@/store/editor-store-runtime";
export type {
  EditorState,
  EditorActions,
  EditorStore,
  EditorStoreApi,
  PageUpdate,
  UpdatePage,
} from "./editor-store";
export { useUIStore } from "./ui-store";
export type { UIState, UIActions, UIStore } from "./ui-store";
export { useAuthStore } from "./auth-store";
export type { AuthState, AuthActions, AuthStore } from "./auth-store";
export { useChromeThemeStore } from "./chrome-theme";
export type { ChromeTheme, ChromeThemeState, ChromeThemeActions, ChromeThemeStore } from "./chrome-theme";
