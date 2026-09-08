/**
 * @file VideoUpload.tsx
 * @description Video upload/URL field — a thin wrapper over the shared `MediaUpload`
 * (`kind="video"`). The implementation (drop box, Upload|URL picker, preview, inline
 * error, drag-drop) lives in `MediaUpload.tsx`.
 */

import { MediaUpload } from "./MediaUpload";

export interface VideoUploadProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

export function VideoUpload(props: VideoUploadProps) {
  return <MediaUpload kind="video" {...props} />;
}
