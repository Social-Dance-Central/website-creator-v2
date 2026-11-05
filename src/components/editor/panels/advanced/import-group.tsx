/**
 * @file import-group.tsx
 * @description Builds AdvancedPanel's "Import" PanelGroup (full-page JSON
 * download/upload). Returned as a plain `<PanelGroup>` element — NOT wrapped in
 * another component — because <PanelList> shallowly inspects each direct child's
 * `props.title`/`props.summary` for its search index and rendering; a wrapper
 * component would be filtered out (see PanelList.tsx `groups` memo).
 */
import { Button } from "@/components/ui/button";
import { Upload, Download } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { i18nextEditor } from "@/i18n/i18n";
import type { useFullPageTransfer } from "./use-full-page-transfer";

export function buildImportGroup({
  importInputRef,
  handleExportFullPage,
  handleImportFile,
}: Pick<
  ReturnType<typeof useFullPageTransfer>,
  "importInputRef" | "handleExportFullPage" | "handleImportFile"
>) {
  return (
    <PanelGroup id="import-group" key="import" title={i18nextEditor.t("Import")} summary={i18nextEditor.t("Full-page import")} icon={Upload}>
      <div className="space-y-2">
        <p className="text-xs text-chrome-ink-3">
          {i18nextEditor.t(
            "Download this whole page (hero, theme, colors, typography, sections and blog posts) as a JSON file — useful for backups or reproducing a real page in a local editor.",
          )}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleExportFullPage}
          aria-label={i18nextEditor.t("Download this page as JSON")}
        >
          <Download className="h-4 w-4 mr-2" />
          {i18nextEditor.t("Download full-page JSON")}
        </Button>
      </div>
      <div className="space-y-2 border-t border-chrome-line pt-3">
        <p className="text-xs text-chrome-ink-3">
          {i18nextEditor.t(
            "Import a full-page JSON export. This overwrites this page's settings and replaces all its sections — its URL slug is kept. Blog posts in the file are added to this page (posts with the same slug are overwritten). Review and Save afterwards.",
          )}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => { importInputRef.current?.click(); }}
          aria-label={i18nextEditor.t("Choose a full-page file to import")}
        >
          <Upload className="h-4 w-4 mr-2" />
          {i18nextEditor.t("Choose full-page file…")}
        </Button>
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportFile}
        />
      </div>
    </PanelGroup>
  );
}
