import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Download, Loader2, Archive } from "lucide-react";
import { exportWebsiteToZip } from "@/lib/websiteExporter";
import { downloadSectionsAsJSON } from "@/lib/sectionJsonExporter";
import { downloadSectionsAsCSV } from "@/lib/csvSectionExporter";
import { toast } from "sonner";
import type { Page } from "@/types/page";

interface ExportBackupSectionProps {
  page: Page;
}

export function ExportBackupSection({ page }: ExportBackupSectionProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [progress, setProgress] = useState("");

  const handleFullExport = async () => {
    if (!page.id) {
      toast.error("Page must be saved before exporting");
      return;
    }

    setIsExporting(true);
    setProgress("Starting export...");

    const result = await exportWebsiteToZip({
      page,
      includeMedia,
      onProgress: setProgress
    });

    setIsExporting(false);
    setProgress("");

    if (result.success) {
      toast.success("Backup downloaded successfully!");
    } else {
      toast.error(result.error || "Export failed");
    }
  };

  const handleSectionsJSON = () => {
    if (!page.sections?.length) {
      toast.error("No sections to export");
      return;
    }
    downloadSectionsAsJSON(page.sections, `${page.title}-sections.json`);
    toast.success("Sections JSON downloaded");
  };

  const handleSectionsCSV = () => {
    if (!page.sections?.length) {
      toast.error("No sections to export");
      return;
    }
    downloadSectionsAsCSV(page.sections, `${page.title}-sections.csv`);
    toast.success("Sections CSV downloaded");
  };

  return (
    <Card className="p-4 space-y-4">
      <div className="space-y-4">
        {/* Full Backup */}
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Full Website Backup</h4>
          <p className="text-xs text-muted-foreground">
            Complete ZIP archive with page data, sections, blog posts, and media files.
          </p>
          
          <div className="flex items-center gap-2">
            <Checkbox
              id="includeMedia"
              checked={includeMedia}
              onCheckedChange={(checked) => setIncludeMedia(!!checked)}
              disabled={isExporting}
            />
            <Label htmlFor="includeMedia" className="text-sm cursor-pointer">
              Include media files
            </Label>
          </div>

          <Button
            onClick={handleFullExport}
            disabled={isExporting}
            className="w-full"
            variant="outline"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {progress || "Exporting..."}
              </>
            ) : (
              <>
                <Archive className="h-4 w-4 mr-2" />
                Download Full Backup (ZIP)
              </>
            )}
          </Button>
        </div>

        {/* Quick Exports */}
        <div className="border-t pt-4 space-y-3">
          <h4 className="text-sm font-medium">Quick Exports</h4>
          <p className="text-xs text-muted-foreground">
            Export sections only (no media files).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSectionsJSON}
              disabled={isExporting}
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSectionsCSV}
              disabled={isExporting}
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              CSV
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
