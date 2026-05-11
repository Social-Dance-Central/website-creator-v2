import { Download, FileText, FileArchive, FileSpreadsheet, File } from "lucide-react";

interface DownloadFileItem {
  url: string;
  fileName?: string;
  name?: string;
  description?: string;
  fileType?: string;
  fileSize?: number;
}

interface DownloadsSectionProps {
  files?: unknown[];
}

function toDownloadFile(item: unknown): DownloadFileItem | null {
  if (typeof item !== "object" || item === null) return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.url !== "string") return null;
  return {
    url: obj.url,
    fileName: typeof obj.fileName === "string" ? obj.fileName : undefined,
    name: typeof obj.name === "string" ? obj.name : undefined,
    description: typeof obj.description === "string" ? obj.description : undefined,
    fileType: typeof obj.fileType === "string" ? obj.fileType : undefined,
    fileSize: typeof obj.fileSize === "number" ? obj.fileSize : undefined,
  };
}

function getFileIcon(fileType?: string) {
  if (!fileType) return File;
  if (fileType.includes("pdf")) return FileText;
  if (fileType.includes("zip") || fileType.includes("compressed")) return FileArchive;
  if (
    fileType.includes("sheet") ||
    fileType.includes("excel") ||
    fileType.includes("csv")
  )
    return FileSpreadsheet;
  return File;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes === 0) return "";
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DownloadsSection({ files = [] }: DownloadsSectionProps) {
  const items = files.map(toDownloadFile).filter((x): x is DownloadFileItem => x !== null);

  if (!items.length) {
    return (
      <p className="text-muted-foreground text-center py-8">No files available for download.</p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((file, index) => {
        const IconComponent = getFileIcon(file.fileType);
        const fileSize = formatFileSize(file.fileSize);
        const displayName = file.name ?? file.fileName ?? file.url.split("/").pop() ?? "Download";

        return (
          <a
            key={`${file.url}-${String(index)}`}
            href={file.url}
            download={displayName}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-4 p-4 rounded-xl border border-border/50 bg-card/50 hover:bg-card hover:border-primary/30 hover:shadow-md transition-all group"
          >
            <div className="p-3 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors shrink-0">
              <IconComponent className="h-6 w-6 text-primary" />
            </div>

            <div className="flex-1 min-w-0">
              <p className="font-medium text-foreground group-hover:text-primary transition-colors truncate">
                {file.name ?? file.fileName}
              </p>
              {file.description && (
                <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">
                  {file.description}
                </p>
              )}
              {fileSize && (
                <p className="text-xs text-muted-foreground/70 mt-1">{fileSize}</p>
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
}
