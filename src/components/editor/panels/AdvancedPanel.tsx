/**
 * @file AdvancedPanel.tsx
 * @description Advanced tab panel (admin-only): full-page v1 import, GitHub,
 * Cookie consent, Media, Export placeholder.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { GitBranch, Download, Cookie, ImageIcon, Upload, Loader2, Check, X } from "lucide-react";
import { MediaMigrationSection } from "./MediaMigrationSection";
import { convertV1FullPage, type FullPageImportResult } from "@/lib/v1-page-import";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface AdvancedPanelProps {
  page: Page;
  updatePage: (updates: Partial<Page>) => void;
  storeApi: EditorStoreApi;
}

export function AdvancedPanel({ page, updatePage, storeApi }: AdvancedPanelProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ fileName: string; result: FullPageImportResult } | null>(
    null,
  );

  // Debounced GitHub repo-existence check (green ✓ / red ✗), mirroring v1.
  const repoName = page.github_repo_name ?? "";
  const [repoStatus, setRepoStatus] = useState<"idle" | "checking" | "exists" | "missing">("idle");

  useEffect(() => {
    const name = repoName.trim();
    if (!name) {
      setRepoStatus("idle");
      return;
    }
    setRepoStatus("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await getSupabaseClient().auth.getSession();
          const token = data.session?.access_token;
          const res = await fetch("/api/v1/check-repo", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ repoName: name }),
          });
          if (cancelled) return;
          if (!res.ok) {
            setRepoStatus("idle");
            return;
          }
          const body = (await res.json()) as { exists?: boolean };
          setRepoStatus(body.exists ? "exists" : "missing");
        } catch {
          if (!cancelled) setRepoStatus("idle");
        }
      })();
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [repoName]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    // Reset so the same file can be re-selected later.
    if (importInputRef.current) importInputRef.current.value = "";
    if (!file) return;
    void file
      .text()
      .then((text) => {
        const result = convertV1FullPage(text);
        setPending({ fileName: file.name, result });
      })
      .catch((err: unknown) => {
        toast.error(`Import failed: ${err instanceof Error ? err.message : "Unknown error"}`);
      });
  };

  const applyImport = (): void => {
    if (!pending) return;
    const { result } = pending;
    updatePage(result.updates);
    toast.success(
      `Imported full page — ${String(result.sectionCount)} section${result.sectionCount !== 1 ? "s" : ""}. Review and Save.`,
    );
    if (result.warnings.length > 0) {
      toast.warning(`${String(result.warnings.length)} field(s) skipped: ${result.warnings.join(", ")}`);
    }
    setPending(null);
  };

  return (
    <div className="space-y-2">
      <Accordion multiple defaultValue={["import"]} className="space-y-2">

        {/* Full page import (v1) */}
        <AccordionItem value="import" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-muted-foreground" />
              Import Full Page (v1)
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Import a complete v1 page export (the whole page object, incl. hero,
              theme, colors, typography and sections). This <strong>overwrites this
              page&apos;s settings and replaces all its sections</strong> — its URL
              slug is kept. Review and Save afterwards.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => { importInputRef.current?.click(); }}
              aria-label="Choose a v1 page file to import"
            >
              <Upload className="h-4 w-4 mr-2" />
              Choose v1 page file…
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportFile}
            />
          </AccordionContent>
        </AccordionItem>

        {/* GitHub */}
        <AccordionItem value="github" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-muted-foreground" />
              GitHub
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="github-repo">Repository Name</Label>
              <div className="relative">
                <Input
                  id="github-repo"
                  value={page.github_repo_name ?? ""}
                  onChange={(e) => { updatePage({ github_repo_name: e.target.value.trim() }); }}
                  placeholder="my-dance-website"
                  className="pr-8"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2" aria-hidden="true">
                  {repoStatus === "checking" && (
                    <Loader2 className="h-3.5 w-3.5 text-muted-foreground animate-spin" />
                  )}
                  {repoStatus === "exists" && <Check className="h-3.5 w-3.5 text-green-500" />}
                  {repoStatus === "missing" && <X className="h-3.5 w-3.5 text-destructive" />}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {repoStatus === "missing"
                  ? "Repository not found under the connected GitHub account — create it on GitHub first (it isn't created automatically)."
                  : "The GitHub repository where your site will be published"}
              </p>
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Cookie Consent */}
        <AccordionItem value="cookie" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Cookie className="h-4 w-4 text-muted-foreground" />
              Cookie Consent
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-sm">Enable Cookie Banner</Label>
                <p className="text-xs text-muted-foreground">
                  Show a cookie consent notice to visitors
                </p>
              </div>
              <Switch
                checked={page.cookie_consent_enabled !== false}
                onCheckedChange={(checked) => {
                  updatePage({ cookie_consent_enabled: checked });
                }}
              />
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Media */}
        <AccordionItem value="media" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-muted-foreground" />
              Media
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <MediaMigrationSection page={page} storeApi={storeApi} />
          </AccordionContent>
        </AccordionItem>

        {/* Export */}
        <AccordionItem value="export" className="border rounded-lg px-3">
          <AccordionTrigger className="text-sm font-medium py-3 hover:no-underline">
            <span className="flex items-center gap-2">
              <Download className="h-4 w-4 text-muted-foreground" />
              Export
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="rounded-lg border border-dashed p-4 text-center">
              <p className="text-sm text-muted-foreground">Export functionality coming in Phase 9</p>
            </div>
          </AccordionContent>
        </AccordionItem>

      </Accordion>

      {/* Destructive-import confirmation */}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => { if (!open) setPending(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Overwrite this page with the imported file?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? `"${pending.fileName}" will overwrite this page's settings, hero, theme and typography, and replace all ${String(pending.result.sectionCount)} section(s). The page URL slug is kept. You can undo section changes with Ctrl+Z; nothing is saved until you click Save.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={applyImport}>Import &amp; overwrite</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
