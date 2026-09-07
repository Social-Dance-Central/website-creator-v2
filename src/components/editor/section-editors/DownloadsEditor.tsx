import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { X, Plus, Loader2, Link as LinkIcon } from "lucide-react";
import { uploadFile, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";

// Explicit image MIME types (not `image/*`) so the picker filter matches the
// server-side ALLOWED_FILE_TYPES set — otherwise e.g. .heic/.tiff would pass the
// picker but be rejected at upload.
const FILE_UPLOAD_ACCEPT =
  "image/jpeg,image/png,image/gif,image/webp,image/svg+xml,video/mp4,video/webm,audio/mpeg,audio/wav,.pdf,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv";

interface DownloadFile {
  name: string;
  url: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  description?: string;
}

interface DownloadsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i] ?? "B"}`;
}

export default function DownloadsEditor({ sectionId, content, onContentChange }: DownloadsEditorProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [urlName, setUrlName] = useState("");

  const files: DownloadFile[] = Array.isArray(content.files) ? (content.files as DownloadFile[]) : [];

  const save = (updated: DownloadFile[]) => { onContentChange({ files: updated }); };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setUploadError(null);
    try {
      const path = `pages/${sectionId}/downloads`;
      const result = await uploadFile(file, path);
      save([...files, {
        name: file.name,
        url: result.url,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
        description: "",
      }]);
    } catch (error) {
      // Technical detail stays in the console; the user sees the friendly text.
      logger.error("File upload failed", { error });
      setUploadError(uploadErrorMessage(error, "We couldn't upload your file. Please try again."));
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleUrlAdd = () => {
    const url = urlInput.trim();
    if (!url) return;
    const name = urlName.trim() || (url.split("/").pop() ?? "File");
    save([...files, { name, url, fileName: name, fileSize: 0, fileType: "", description: "" }]);
    setUrlInput("");
    setUrlName("");
  };

  const updateFile = (index: number, updates: Partial<DownloadFile>) => {
    const updated = files.map((f, i) => (i === index ? { ...f, ...updates } : f));
    save(updated);
  };

  const removeFile = (index: number) => { save(files.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-4">
      <Label className="text-sm font-medium">Downloadable Files</Label>

      {files.length > 0 && (
        <div className="space-y-3">
          {files.map((file, index) => (
            <div key={index} className="p-3 border rounded-lg bg-muted/30 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{file.fileName}</p>
                  {file.fileSize > 0 && (
                    <p className="text-xs text-muted-foreground">{formatFileSize(file.fileSize)}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 h-8 w-8"
                  onClick={() => { removeFile(index); }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="space-y-2">
                <Input
                  value={file.name}
                  onChange={(e) => { updateFile(index, { name: e.target.value }); }}
                  placeholder="Display name"
                  className="text-sm"
                />
                <Textarea
                  value={file.description ?? ""}
                  onChange={(e) => { updateFile(index, { description: e.target.value }); }}
                  placeholder="Optional description..."
                  className="text-sm min-h-[60px]"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <Tabs defaultValue="upload" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="upload">Upload File</TabsTrigger>
          <TabsTrigger value="url">Add by URL</TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="space-y-2">
          <div className="flex items-center gap-2">
            <Input
              type="file"
              accept={FILE_UPLOAD_ACCEPT}
              onChange={(e) => { void handleFileUpload(e); }}
              disabled={isUploading}
              className="flex-1"
            />
            {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
          <p className="text-xs text-muted-foreground">PDF, ZIP, audio, video, images accepted</p>
          {uploadError && (
            <p role="alert" className="text-xs text-destructive">
              {uploadError}
            </p>
          )}
        </TabsContent>

        <TabsContent value="url" className="space-y-2">
          <Input
            value={urlName}
            onChange={(e) => { setUrlName(e.target.value); }}
            placeholder="File name (optional)"
            className="text-sm"
          />
          <div className="flex gap-2">
            <Input
              type="url"
              value={urlInput}
              onChange={(e) => { setUrlInput(e.target.value); }}
              placeholder="https://example.com/file.pdf"
              className="flex-1"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleUrlAdd(); } }}
            />
            <Button type="button" onClick={handleUrlAdd} variant="secondary" size="icon">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <LinkIcon className="h-3 w-3" />
            Link to an external file URL
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
