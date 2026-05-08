import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { FileUpload, getFileIcon, formatFileSize } from "@/components/editor/FileUpload";
import { DownloadFile } from "@/types/page";

interface DownloadsEditorProps {
  files?: DownloadFile[];
  onChange: (files: DownloadFile[]) => void;
  /** Page ID for storage path organization */
  pageId?: string;
}

export const DownloadsEditor = ({ files = [], onChange, pageId }: DownloadsEditorProps) => {
  const handleAddFile = (file: {
    url: string;
    name: string;
    fileName: string;
    fileSize: number;
    fileType: string;
  }) => {
    onChange([...files, { ...file, description: "" }]);
  };

  const handleUpdateFile = (index: number, updates: Partial<DownloadFile>) => {
    const updated = [...files];
    updated[index] = { ...updated[index], ...updates };
    onChange(updated);
  };

  const handleRemoveFile = (index: number) => {
    onChange(files.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <Label className="text-sm font-medium">Downloadable Files</Label>
      
      {files.length > 0 && (
        <div className="space-y-3">
          {files.map((file, index) => {
            const IconComponent = getFileIcon(file.fileType || '');
            return (
              <div
                key={index}
                className="p-3 border rounded-lg bg-muted/30 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded shrink-0">
                    <IconComponent className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{file.fileName}</p>
                    {file.fileSize > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {formatFileSize(file.fileSize)}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 h-8 w-8"
                    onClick={() => handleRemoveFile(index)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="space-y-2">
                  <Input
                    value={file.name}
                    onChange={(e) => handleUpdateFile(index, { name: e.target.value })}
                    placeholder="Display name"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 text-sm"
                  />
                  <Textarea
                    value={file.description || ""}
                    onChange={(e) => handleUpdateFile(index, { description: e.target.value })}
                    placeholder="Optional description..."
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 text-sm min-h-[60px]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <FileUpload onUpload={handleAddFile} pageId={pageId} />
    </div>
  );
};
