import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Upload, X, FileText, FileArchive, FileSpreadsheet, File } from "lucide-react";
import { supabase } from "@/lib/supabase/externalClient";
import { useToast } from "@/hooks/public/use-toast";

interface FileUploadProps {
  onUpload: (file: {
    url: string;
    name: string;
    fileName: string;
    fileSize: number;
    fileType: string;
  }) => void;
  /** Page ID for storage path organization */
  pageId?: string;
}

const ALLOWED_TYPES = [
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
];

const MAX_SIZE = 6 * 1024 * 1024; // 6MB

// eslint-disable-next-line react-refresh/only-export-components
export const getFileIcon = (fileType: string) => {
  if (fileType?.includes('pdf')) return FileText;
  if (fileType?.includes('zip') || fileType?.includes('compressed')) return FileArchive;
  if (fileType?.includes('sheet') || fileType?.includes('excel') || fileType?.includes('csv')) return FileSpreadsheet;
  return File;
};

// eslint-disable-next-line react-refresh/only-export-components
export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const FileUpload = ({ onUpload, pageId }: FileUploadProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const { toast } = useToast();

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast({
        title: "Invalid file type",
        description: "Please upload a PDF, ZIP, DOC, XLS, PPT, TXT, or CSV file.",
        variant: "destructive",
      });
      return;
    }

    if (file.size > MAX_SIZE) {
      toast({
        title: "File too large",
        description: "Maximum file size is 6MB.",
        variant: "destructive",
      });
      return;
    }

    setIsUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({
          title: "Authentication required",
          description: "Please sign in to upload files.",
          variant: "destructive",
        });
        return;
      }

      const fileExt = file.name.split('.').pop();
      const folder = pageId || user.id; // Use pageId if available, fallback to user.id
      const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('downloads')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('downloads')
        .getPublicUrl(fileName);

      onUpload({
        url: publicUrl,
        name: file.name.replace(/\.[^/.]+$/, ""), // Remove extension for display name
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
      });

      toast({
        title: "File uploaded",
        description: "Your file has been uploaded successfully.",
      });
    } catch (error) {
      console.error('Upload error:', error);
      toast({
        title: "Upload failed",
        description: "There was an error uploading your file.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleUrlSubmit = () => {
    if (!urlInput.trim()) return;
    
    const fileName = urlInput.split('/').pop() || 'file';
    onUpload({
      url: urlInput.trim(),
      name: fileName.replace(/\.[^/.]+$/, ""),
      fileName: fileName,
      fileSize: 0,
      fileType: 'application/octet-stream',
    });
    
    setUrlInput("");
    setShowUrlInput(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Label
          htmlFor="file-upload"
          className="flex-1 flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-primary hover:bg-primary/5 transition-colors"
        >
          <Upload className="h-4 w-4" />
          <span className="text-sm">{isUploading ? "Uploading..." : "Upload File"}</span>
          <input
            id="file-upload"
            type="file"
            accept=".pdf,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
            onChange={handleFileUpload}
            disabled={isUploading}
            className="hidden"
          />
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowUrlInput(!showUrlInput)}
          className="shrink-0"
        >
          URL
        </Button>
      </div>

      {showUrlInput && (
        <div className="flex gap-2">
          <Input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Enter file URL..."
            className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300"
          />
          <Button type="button" size="sm" onClick={handleUrlSubmit}>
            Add
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowUrlInput(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Supported: PDF, ZIP, DOC, XLS, PPT, TXT, CSV (max 6MB)
      </p>
    </div>
  );
};
