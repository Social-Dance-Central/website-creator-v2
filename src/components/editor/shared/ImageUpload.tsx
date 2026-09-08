/**
 * @file ImageUpload.tsx
 * @description Image upload/URL field — a thin wrapper over the shared `MediaUpload`
 * (`kind="image"`). The implementation (drop box, Upload|URL picker, preview, inline
 * error, drag-drop, resized-variant precompute) lives in `MediaUpload.tsx`.
 */

import { MediaUpload } from "./MediaUpload";

export interface ImageUploadProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

export function ImageUpload(props: ImageUploadProps) {
  return <MediaUpload kind="image" {...props} />;
}
