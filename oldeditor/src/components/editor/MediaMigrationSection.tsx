import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/lib/supabase/externalClient";
import { isR2Enabled } from "@/lib/r2Upload";
import { toast } from "sonner";
import { CloudUpload, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import type { Page } from "@/types/page";

interface MediaMigrationSectionProps {
  page: Page;
  setPage: (page: Page) => void;
}

/** Pattern to match Supabase Storage public URLs */
const SUPABASE_STORAGE_PATTERN = /https:\/\/[^"'\s]+\.supabase\.co\/storage\/v1\/object\/public\/[^"'\s]+/g;

/**
 * Recursively find all Supabase Storage URLs in an object.
 */
function findSupabaseUrls(obj: unknown, urls: Set<string>): void {
  if (typeof obj === "string") {
    const matches = obj.match(SUPABASE_STORAGE_PATTERN);
    if (matches) {
      for (const url of matches) urls.add(url);
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) findSupabaseUrls(item, urls);
  } else if (obj && typeof obj === "object") {
    for (const value of Object.values(obj)) findSupabaseUrls(value, urls);
  }
}

/**
 * Recursively replace URLs in an object.
 */
function replaceUrls(obj: unknown, mapping: Record<string, string>): unknown {
  if (typeof obj === "string") {
    let result = obj;
    for (const [oldUrl, newUrl] of Object.entries(mapping)) {
      result = result.split(oldUrl).join(newUrl);
    }
    return result;
  } else if (Array.isArray(obj)) {
    return obj.map(item => replaceUrls(item, mapping));
  } else if (obj && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = replaceUrls(value, mapping);
    }
    return result;
  }
  return obj;
}

/**
 * Extract a clean filename from a Supabase URL.
 */
function urlToFilename(url: string): string {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split("/");
    const filename = pathParts[pathParts.length - 1] || "file";
    const clean = filename.replace(/[^a-zA-Z0-9._-]/g, "_").toLowerCase();
    const hash = Math.abs(
      url.split("").reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 0)
    ).toString(16).slice(0, 8);
    const ext = clean.includes(".") ? clean.substring(clean.lastIndexOf(".")) : ".jpg";
    const name = clean.includes(".") ? clean.substring(0, clean.lastIndexOf(".")) : clean;
    return `migrated_${name}_${hash}${ext}`;
  } catch {
    return `migrated_${Date.now()}.jpg`;
  }
}

export const MediaMigrationSection = ({ page, setPage }: MediaMigrationSectionProps) => {
  const [isMigrating, setIsMigrating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ migrated: number; errors: number } | null>(null);

  const r2Available = isR2Enabled();

  // Find all Supabase URLs in the current page data
  const supabaseUrls = new Set<string>();
  findSupabaseUrls(page, supabaseUrls);
  const urlCount = supabaseUrls.size;

  const handleMigrate = async () => {
    if (urlCount === 0) {
      toast.info("No Supabase images found to migrate");
      return;
    }

    setIsMigrating(true);
    setProgress(0);
    setResult(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("You must be logged in");
        return;
      }

      // Prepare the list of URLs to migrate
      const imageUrls = [...supabaseUrls].map(url => ({
        originalUrl: url,
        filename: urlToFilename(url),
      }));

      setProgress(10);

      // Call migration endpoint
      const res = await fetch("/api/migrate-media-to-r2", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ pageId: page.id, imageUrls }),
      });

      setProgress(60);

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Migration failed");
      }

      const data = await res.json();
      const urlMapping: Record<string, string> = data.urlMapping || {};

      // Replace URLs in page data
      if (Object.keys(urlMapping).length > 0) {
        const updatedPage = replaceUrls(page, urlMapping) as Page;

        setProgress(80);

        // Save updated page data to Supabase
        const { error: updateError } = await supabase
          .from("pages")
          .update({
            ...updatedPage,
            updated_at: new Date().toISOString(),
          })
          .eq("id", page.id);

        if (updateError) {
          throw new Error(`Failed to save updated page: ${updateError.message}`);
        }

        // Update local state
        setPage(updatedPage);
      }

      setProgress(100);
      setResult({ migrated: data.migrated, errors: data.errors?.length || 0 });

      if (data.migrated > 0) {
        toast.success(`Migrated ${data.migrated} image(s) to R2`);
      }
      if (data.errors?.length > 0) {
        toast.warning(`${data.errors.length} image(s) failed to migrate`);
        console.warn("[migration] Errors:", data.errors);
      }
    } catch (err) {
      console.error("[migration] Error:", err);
      toast.error(err instanceof Error ? err.message : "Migration failed");
      setResult(null);
    } finally {
      setIsMigrating(false);
    }
  };

  if (!r2Available) {
    return null; // Don't show section if R2 isn't configured
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-medium text-sm">Migrate Media to R2</h4>
          <p className="text-xs text-muted-foreground mt-1">
            {urlCount > 0
              ? `Found ${urlCount} image(s) on Supabase Storage. Migrate them to Cloudflare R2 for faster CDN delivery and free egress.`
              : "All images are already on R2 or no images found."}
          </p>
        </div>
        {result && !isMigrating && (
          <div className="flex items-center gap-1 text-xs">
            {result.errors === 0 ? (
              <CheckCircle2 className="h-4 w-4 text-green-500" />
            ) : (
              <AlertCircle className="h-4 w-4 text-yellow-500" />
            )}
            <span>{result.migrated} migrated</span>
          </div>
        )}
      </div>

      {isMigrating && (
        <Progress value={progress} className="h-2" />
      )}

      <Button
        variant="outline"
        size="sm"
        onClick={handleMigrate}
        disabled={isMigrating || urlCount === 0}
      >
        {isMigrating ? (
          <>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Migrating...
          </>
        ) : (
          <>
            <CloudUpload className="h-4 w-4 mr-2" />
            {urlCount > 0 ? `Migrate ${urlCount} Image(s)` : "No Images to Migrate"}
          </>
        )}
      </Button>
    </Card>
  );
};
