/**
 * Upload a file to R2 via presigned URL, falling back to Supabase Storage.
 */

interface R2UploadResult {
  publicUrl: string;
  key: string;
}

export async function uploadToR2(
  file: File,
  pageId: string,
  label: string,
  token: string,
): Promise<R2UploadResult> {
  // Generate a safe filename: {label}_{timestamp}_{hash}.{ext}
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const hash = Math.random().toString(36).slice(2, 10);
  const filename = `${label}_${Date.now()}_${hash}.${ext}`;

  // Get presigned URL from server
  const res = await fetch('/api/upload-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({ pageId, filename, contentType: file.type }),
  });

  if (!res.ok) {
    throw new Error(`Failed to get upload URL: ${res.statusText}`);
  }

  const { uploadUrl, publicUrl, key } = await res.json();

  // Upload directly to R2
  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type },
  });

  if (!uploadRes.ok) {
    throw new Error(`Upload to R2 failed: ${uploadRes.statusText}`);
  }

  return { publicUrl, key };
}

/**
 * Check if R2 is available (env var set).
 */
export function isR2Enabled(): boolean {
  return !!(import.meta.env.VITE_R2_PUBLIC_URL);
}
