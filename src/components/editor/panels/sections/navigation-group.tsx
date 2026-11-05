/**
 * @file navigation-group.tsx
 * @description Builds DetailView's "Navigation" PanelGroup (page-assignment radio
 * list). Returned as a plain `<PanelGroup>` element for the same reason as
 * `content-group.tsx` (see its header comment). Only rendered by the caller when
 * `!isEmpty`.
 */
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { i18nextEditor } from "@/i18n/i18n";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";
import { NavigationAssign, navSummary } from "./NavigationAssign";

export function buildNavigationGroup(section: Section, page: Page, storeApi: EditorStoreApi) {
  return (
    <PanelGroup id="navigation-group" key="navigation" title={i18nextEditor.t("Navigation")} summary={navSummary(section, page)}>
      <NavigationAssign section={section} page={page} storeApi={storeApi} />
    </PanelGroup>
  );
}
