import { ExportBackupSection } from "../ExportBackupSection";
import { DangerZoneSection } from "../DangerZoneSection";
import { MediaMigrationSection } from "../MediaMigrationSection";
import { Archive, AlertTriangle, CloudUpload } from "lucide-react";
import type { Page } from "@/types/page";

interface AdvancedSettingsEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

export const AdvancedSettingsEditor = ({ page, setPage }: AdvancedSettingsEditorProps) => {
  return (
    <div className="space-y-6">
      {/* Export & Backup */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <Archive className="h-5 w-5" />
          Export & Backup
        </h3>
        <ExportBackupSection page={page} />
      </div>

      {/* Media Storage */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2">
          <CloudUpload className="h-5 w-5" />
          Media Storage
        </h3>
        <MediaMigrationSection page={page} setPage={setPage} />
      </div>

      {/* Danger Zone */}
      <div>
        <h3 className="font-heading font-semibold text-lg mb-4 flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          Danger Zone
        </h3>
        <DangerZoneSection page={page} setPage={setPage} />
      </div>
    </div>
  );
};
