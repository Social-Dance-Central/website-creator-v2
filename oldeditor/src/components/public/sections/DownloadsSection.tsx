import { Download, FileText, FileArchive, FileSpreadsheet, File } from "lucide-react";
import { DownloadFile } from "@/types/page";

interface DownloadsSectionProps {
  files?: DownloadFile[];
}

const getFileIcon = (fileType: string) => {
  if (fileType?.includes('pdf')) return FileText;
  if (fileType?.includes('zip') || fileType?.includes('compressed')) return FileArchive;
  if (fileType?.includes('sheet') || fileType?.includes('excel') || fileType?.includes('csv')) return FileSpreadsheet;
  return File;
};

const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes === 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const DownloadsSection = ({ files = [] }: DownloadsSectionProps) => {
  if (!files || files.length === 0) {
    return (
      <p className="text-muted-foreground text-center py-8">
        No files available for download.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {files.map((file, index) => {
        const IconComponent = getFileIcon(file.fileType || '');
        const fileSize = formatFileSize(file.fileSize || 0);
        
        return (
          <a
            key={index}
            href={file.url}
            download={file.fileName}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-4 p-4 rounded-xl border border-border/50 bg-card/50 hover:bg-card hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="p-3 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors shrink-0">
              <IconComponent className="h-6 w-6 text-primary" />
            </div>
            
            <div className="flex-1 min-w-0">
              <p className="font-medium text-foreground group-hover:text-primary transition-colors truncate">
                {file.name || file.fileName}
              </p>
              {file.description && (
                <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">
                  {file.description}
                </p>
              )}
              {fileSize && (
                <p className="text-xs text-muted-foreground/70 mt-1">
                  {fileSize}
                </p>
              )}
            </div>

            <div className="p-2 rounded-lg bg-primary/10 group-hover:bg-primary group-hover:text-primary-foreground transition-all shrink-0">
              <Download className="h-5 w-5" />
            </div>
          </a>
        );
      })}
    </div>
  );
};
