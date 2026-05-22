/**
 * @file server/shared/types.ts
 * @description Shared types for the webapp generator pipeline
 */

/** In-memory file (text/small files) */
export interface InMemoryFile {
  path: string;
  content: string;
  encoding: "utf8" | "base64";
}

/** Disk-backed file (media/large files stored in /tmp) */
export interface DiskFile {
  path: string;
  diskPath: string;
  encoding: "binary";
  size: number;
}

/** Union type — text files stay in memory, media files live on disk */
export type OutputFile = InMemoryFile | DiskFile;

/** Type guard to distinguish disk-backed files from in-memory files */
export function isDiskFile(file: OutputFile): file is DiskFile {
  return "diskPath" in file;
}

/** Mapping of a media URL to its local filename and paths */
export interface MediaMapping {
  originalUrl: string;
  filename: string;
  localPath: string;
  /** Supabase transform URL for downloading a thumbnail version */
  thumbnailDownloadUrl?: string;
  /** Local path for the thumbnail (e.g. /media/t/filename.jpg) */
  thumbnailLocalPath?: string;
  /** Gallery image: downloads both thumbnail and full-size locally */
  galleryImage?: boolean;
}

export interface GenerateWebappInput {
  pageData: Record<string, unknown>;
  blogData?: Array<Record<string, unknown>>;
  mediaBaseUrl?: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  siteConfig?: {
    canonicalUrl?: string;
    favicon?: string;
    ogImage?: string;
  };
}

export interface GenerateWebappOutput {
  success: boolean;
  files: InMemoryFile[];
  mediaFiles: DiskFile[];
  errors?: string[];
}
