/**
 * @file MediaMigrationSection.tsx
 * @description Admin-only tool to move a page's Supabase-hosted media into
 * Cloudflare R2 and rewrite every URL in the page to the new R2 location.
 *
 * Flow: scan the serialized page for Supabase Storage public URLs → POST them
 * to `/api/v1/migrate-media-to-r2` (server downloads + re-uploads to R2) → apply
 * the returned `originalUrl → r2Url` mapping by string-replacing across the page
 * JSON, set the page (clean), then persist via `savePage()`.
 *
 * Requires R2 to be configured server-side; the endpoint returns
 * `{ configured: false }` otherwise, which surfaces a toast here.
 *
 * Also provides a "Fix media links" repair: re-points this page's R2 media
 * objects (key `pages/<id>/media/...`) to the server's current public base
 * (read from /health). Heals references left on a wrong/stale base — e.g. when
 * a migration ran while R2_MEDIA_BUCKET_PUBLIC_URL was misconfigured. The R2
 * objects already exist; only the URL prefix in the page is rewritten.
 */

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSupabaseClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import { usePageCrud } from "@/hooks/editor/use-page-crud";
import { toast } from "sonner";
import { CloudUpload, Loader2, RefreshCw, Wrench } from "lucide-react";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface MediaMigrationSectionProps {
  page: Page;
  storeApi: EditorStoreApi;
}

interface MigrateResponse {
  configured: boolean;
  urlMapping?: Record<string, string>;
  errors?: string[];
  migrated?: number;
}

/**
 * Matches Supabase Storage public object URLs (`/storage/v1/object/public/`).
 * Backslashes are excluded from the URL character classes: a real URL never
 * contains a raw `\`, and a stray trailing backslash in the page data would
 * otherwise be captured and make the server-side fetch fail with HTTP 400.
 */
const SUPABASE_STORAGE_PATTERN =
  /https:\/\/[^"'\s\\]+\.supabase\.co\/storage\/v1\/object\/public\/[^"'\s\\]+/g;

/**
 * Collect the unique set of Supabase Storage public URLs referenced anywhere in
 * the page, by scanning its JSON serialization.
 */
function scanSupabaseUrls(page: Page): string[] {
  const serialized = JSON.stringify(page);
  const matches = serialized.match(SUPABASE_STORAGE_PATTERN) ?? [];
  return [...new Set(matches)];
}

export function MediaMigrationSection({ page, storeApi }: MediaMigrationSectionProps) {
  const { savePage } = usePageCrud(storeApi);
  const [urls, setUrls] = useState<string[]>(() => scanSupabaseUrls(page));
  const [isMigrating, setIsMigrating] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);

  const rescan = useCallback(() => {
    const current = storeApi.getState().page ?? page;
    setUrls(scanSupabaseUrls(current));
  }, [storeApi, page]);

  const handleMigrate = useCallback(async () => {
    if (urls.length === 0 || isMigrating) return;

    setIsMigrating(true);
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        toast.error("You must be signed in to migrate media");
        return;
      }

      const res = await fetch("/api/v1/migrate-media-to-r2", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pageId: page.id, urls }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }

      const result = (await res.json()) as MigrateResponse;

      if (!result.configured) {
        toast.error("R2 is not configured — set the R2 env vars first");
        return;
      }

      const urlMapping = result.urlMapping ?? {};
      const migrated = result.migrated ?? Object.keys(urlMapping).length;
      const errorCount = result.errors?.length ?? 0;

      // Per-file failures carry the actual reason (NoSuchBucket, AccessDenied,
      // HTTP 403, …). Log them all; surface the first in the toast below.
      if (errorCount > 0) {
        logger.error("R2 migration: some files failed", { errors: result.errors });
      }
      const firstError = result.errors?.[0];

      if (migrated > 0) {
        // Apply the mapping across the whole serialized page so every reference
        // (hero, sections, gallery, etc.) is rewritten consistently.
        const current = storeApi.getState().page ?? page;
        let serialized = JSON.stringify(current);
        for (const [from, to] of Object.entries(urlMapping)) {
          serialized = serialized.split(from).join(to);
        }
        const next = JSON.parse(serialized) as Page;

        storeApi.getState().setPage(next);
        await savePage();
      }

      if (errorCount > 0) {
        toast.warning(
          `Migrated ${String(migrated)} file(s) to R2, ${String(errorCount)} failed${firstError ? ` — ${firstError}` : ""}`,
          { description: "See the browser console for all failures." },
        );
      } else if (migrated > 0) {
        toast.success(`Migrated ${String(migrated)} file(s) to R2`);
      } else {
        toast.info("No media was migrated");
      }

      rescan();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Migration failed";
      toast.error(message);
    } finally {
      setIsMigrating(false);
    }
  }, [urls, isMigrating, page, storeApi, savePage, rescan]);

  const handleRepair = useCallback(async () => {
    if (isMigrating || isRepairing) return;

    setIsRepairing(true);
    try {
      // The canonical public base for migrated media (non-secret) is reported
      // by the web /health endpoint as r2Media.publicUrl.
      const res = await fetch("/api/v1/health");
      if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
      const health = (await res.json()) as { r2Media?: { publicUrl?: string } };
      const base = (health.r2Media?.publicUrl ?? "").replace(/\/+$/, "");
      if (!/^https?:\/\//.test(base)) {
        toast.error(
          "Server R2 public URL isn't a valid URL — set R2_MEDIA_BUCKET_PUBLIC_URL first",
        );
        return;
      }

      // Re-point every reference to this page's R2 media objects (key
      // `pages/<id>/media/<file>`) to the current base, replacing whatever
      // wrong/empty/stale prefix currently precedes the key. Idempotent.
      const current = storeApi.getState().page ?? page;
      const escId = current.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // eslint-disable-next-line security/detect-non-literal-regexp -- pattern is built from a regex-escaped page UUID, not user input
      const keyRe = new RegExp(
        `[^"'\\s\\\\]*(pages/${escId}/media/[^"'\\s\\\\]+)`,
        "g",
      );
      let count = 0;
      const fixed = JSON.stringify(current).replace(keyRe, (match: string, key: string) => {
        const next = `${base}/${key}`;
        if (next !== match) count++;
        return next;
      });

      if (count === 0) {
        toast.info("No media links needed fixing");
        return;
      }

      storeApi.getState().setPage(JSON.parse(fixed) as Page);
      await savePage();
      toast.success(`Re-pointed ${String(count)} media link(s) to ${base}`);
      rescan();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Repair failed");
    } finally {
      setIsRepairing(false);
    }
  }, [isMigrating, isRepairing, page, storeApi, savePage, rescan]);

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CloudUpload className="h-4 w-4 text-muted-foreground" />
          Media Migration
        </CardTitle>
        <CardDescription>
          Move this page&apos;s Supabase-hosted media into Cloudflare R2 and
          rewrite its URLs for faster CDN delivery. Requires R2 to be configured
          on the server.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {urls.length > 0
              ? `${String(urls.length)} media file(s) on Supabase`
              : "No Supabase-hosted media found"}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={rescan}
            disabled={isMigrating}
          >
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Scan
          </Button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void handleMigrate();
          }}
          disabled={isMigrating || isRepairing || urls.length === 0}
        >
          {isMigrating ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Migrating…
            </>
          ) : (
            <>
              <CloudUpload className="h-4 w-4 mr-2" />
              Migrate to R2
            </>
          )}
        </Button>

        <div className="space-y-1.5 border-t pt-3">
          <p className="text-xs text-muted-foreground">
            Already-migrated images broken? Re-point this page&apos;s R2 media
            links to the current public URL (the files stay put).
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              void handleRepair();
            }}
            disabled={isMigrating || isRepairing}
          >
            {isRepairing ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Fixing…
              </>
            ) : (
              <>
                <Wrench className="h-4 w-4 mr-2" />
                Fix media links
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
