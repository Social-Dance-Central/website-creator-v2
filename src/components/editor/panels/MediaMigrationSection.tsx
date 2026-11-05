/**
 * @file MediaMigrationSection.tsx
 * @description Admin-only tool to move a page's externally-hosted media into
 * Cloudflare R2 and rewrite every URL in the page to the new R2 location.
 *
 * Flow: scan the serialized page for third-party asset URLs (Supabase, CDNs,
 * copied-from sites — see `scanExternalMediaUrls`) → POST them to
 * `/api/v1/migrate-media-to-r2` (server downloads + re-uploads to R2) → apply
 * the returned `originalUrl → r2Url` mapping by string-replacing across the page
 * JSON, replace the page in the store (dirty), then persist via `savePage()`.
 *
 * Requires R2 to be configured server-side; the endpoint returns
 * `{ configured: false }` otherwise, which surfaces a toast here.
 *
 * Also provides a "Fix media links" repair: re-points this page's R2 media
 * objects (key `pages/<id>/media/...`) to the server's current public base
 * (read from /health/diagnostics). Heals references left on a wrong/stale base — e.g. when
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
import { scanExternalMediaUrls } from "@/lib/media/external-media-urls";
import { useTranslation } from "react-i18next";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface MediaMigrationSectionProps {
  page: Page;
  storeApi: EditorStoreApi;
}

/**
 * The server downloads every file and re-uploads it to R2 in one request, so a big page
 * legitimately takes minutes: generous, but bounded (a stalled request must not leave the
 * button spinning forever).
 */
const MIGRATE_MEDIA_TIMEOUT_MS = 5 * 60_000;
/** The diagnostics read is one small JSON response. */
const DIAGNOSTICS_TIMEOUT_MS = 15_000;

/** `AbortSignal.timeout()` aborts with a `TimeoutError` DOMException. */
function isTimeoutError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { name?: unknown }).name === "TimeoutError";
}

interface MigrateResponse {
  configured: boolean;
  urlMapping?: Record<string, string>;
  errors?: string[];
  migrated?: number;
}

export function MediaMigrationSection({ page, storeApi }: MediaMigrationSectionProps) {
  const { t } = useTranslation("editor");
  const { savePage } = usePageCrud(storeApi);
  const [urls, setUrls] = useState<string[]>(() => scanExternalMediaUrls(page).urls);
  const [isMigrating, setIsMigrating] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);

  const rescan = useCallback(() => {
    const current = storeApi.getState().page ?? page;
    setUrls(scanExternalMediaUrls(current).urls);
  }, [storeApi, page]);

  const handleMigrate = useCallback(async () => {
    if (urls.length === 0 || isMigrating) return;

    setIsMigrating(true);
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        toast.error(t("You must be signed in to migrate media"));
        return;
      }

      const res = await fetch("/api/v1/migrate-media-to-r2", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pageId: page.id, urls }),
        signal: AbortSignal.timeout(MIGRATE_MEDIA_TIMEOUT_MS),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${String(res.status)}`);
      }

      const result = (await res.json()) as MigrateResponse;

      if (!result.configured) {
        toast.error(t("R2 is not configured — set the R2 env vars first"));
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

        // replacePage, not setPage: this is an edit, not a load. setPage resets
        // saveStatus to "clean", which would leave a failed save below looking
        // saved while the rewritten URLs exist only in memory.
        storeApi.getState().replacePage(next);
        await savePage();
      }

      if (errorCount > 0) {
        toast.warning(
          firstError
            ? t("Migrated {{migrated}} file(s) to R2, {{errorCount}} failed — {{firstError}}", {
                migrated,
                errorCount,
                firstError,
              })
            : t("Migrated {{migrated}} file(s) to R2, {{errorCount}} failed", { migrated, errorCount }),
          { description: t("See the browser console for all failures.") },
        );
      } else if (migrated > 0) {
        toast.success(t("Migrated {{migrated}} file(s) to R2", { migrated }));
      } else {
        toast.info(t("No media was migrated"));
      }

      rescan();
    } catch (err) {
      const message = isTimeoutError(err)
        ? t("Migration timed out after {{minutes}} minutes. Some files may already have been copied: run it again.", {
            minutes: MIGRATE_MEDIA_TIMEOUT_MS / 60_000,
          })
        : err instanceof Error ? err.message : t("Migration failed");
      toast.error(message);
    } finally {
      setIsMigrating(false);
    }
  }, [urls, isMigrating, page, storeApi, savePage, rescan, t]);

  const handleRepair = useCallback(async () => {
    if (isMigrating || isRepairing) return;

    setIsRepairing(true);
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        toast.error(t("You must be signed in to repair media links"));
        return;
      }

      // The canonical public base for migrated media (non-secret) is reported
      // by the admin-only diagnostics endpoint as r2Media.publicUrl.
      const res = await fetch("/api/v1/health/diagnostics", {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(DIAGNOSTICS_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
      const health = (await res.json()) as { r2Media?: { publicUrl?: string } };
      const base = (health.r2Media?.publicUrl ?? "").replace(/\/+$/, "");
      if (!/^https?:\/\//.test(base)) {
        toast.error(
          t("Server R2 public URL isn't a valid URL — set R2_MEDIA_BUCKET_PUBLIC_URL first"),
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
        toast.info(t("No media links needed fixing"));
        return;
      }

      // See the migration path above: replacePage keeps the document dirty until
      // the save actually lands.
      storeApi.getState().replacePage(JSON.parse(fixed) as Page);
      await savePage();
      toast.success(t("Re-pointed {{count}} media link(s) to {{base}}", { count, base }));
      rescan();
    } catch (err) {
      toast.error(
        isTimeoutError(err)
          ? t("The server did not answer in time. Try again.")
          : err instanceof Error ? err.message : t("Repair failed"),
      );
    } finally {
      setIsRepairing(false);
    }
  }, [isMigrating, isRepairing, page, storeApi, savePage, rescan, t]);

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CloudUpload className="h-4 w-4 text-chrome-ink-3" />
          {t("Media Migration")}
        </CardTitle>
        <CardDescription>
          {t("Move this page's third-party media (Supabase, external CDNs, copied-from sites) into Cloudflare R2 and rewrite its URLs, so the page never depends on outside hosts. Requires R2 to be configured on the server.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-chrome-ink-3">
            {urls.length > 0
              ? t("{{count}} external media file(s) found", { count: urls.length })
              : t("No external media found")}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={rescan}
            disabled={isMigrating}
          >
            <RefreshCw className="h-4 w-4 mr-1.5" />
            {t("Scan")}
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
              {t("Migrating…")}
            </>
          ) : (
            <>
              <CloudUpload className="h-4 w-4 mr-2" />
              {t("Migrate to R2")}
            </>
          )}
        </Button>

        <div className="space-y-1.5 border-t pt-3">
          <p className="text-xs text-chrome-ink-3">
            {t("Already-migrated images broken? Re-point this page's R2 media links to the current public URL (the files stay put).")}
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
                {t("Fixing…")}
              </>
            ) : (
              <>
                <Wrench className="h-4 w-4 mr-2" />
                {t("Fix media links")}
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
