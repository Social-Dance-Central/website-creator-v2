/**
 * @file use-full-page-transfer.ts
 * @description Full-page v1/v2 JSON export + import for AdvancedPanel's "Import"
 * group: export the whole current page (settings, hero, theme, sections) + blog
 * posts, or stage an imported file for confirmed, destructive apply.
 */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { pluralize } from "@/lib/editor/format";
import { saveBlogPost } from "@/lib/supabase/queries";
import {
  exportFullPageToJson,
  convertFullPage,
  type FullPageImportResult,
} from "@/lib/full-page-transfer";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

export function useFullPageTransfer(
  page: Page,
  updatePage: (updates: Partial<Page>) => void,
  storeApi: EditorStoreApi,
) {
  const { t } = useTranslation("editor");
  const importInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ fileName: string; result: FullPageImportResult } | null>(
    null,
  );

  // Export the whole current page (settings, hero, theme, sections) + blog posts
  // as a v2-native JSON file. Reads the live store so the newest edits are included.
  const handleExportFullPage = (): void => {
    const state = storeApi.getState();
    const current = state.page ?? page;
    const json = exportFullPageToJson(current, state.blogPosts);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `page-${current.slug || current.id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    // Reset so the same file can be re-selected later.
    if (importInputRef.current) importInputRef.current.value = "";
    if (!file) return;
    void file
      .text()
      .then((text) => {
        const result = convertFullPage(text);
        setPending({ fileName: file.name, result });
      })
      .catch((err: unknown) => {
        toast.error(
          t("Import failed: {{message}}", {
            message: err instanceof Error ? err.message : t("Unknown error"),
          }),
        );
      });
  };

  const applyImport = (): void => {
    if (!pending) return;
    const { result } = pending;
    updatePage(result.updates);
    toast.success(
      t("Imported full page — {{sections}}. Review and Save.", {
        sections: pluralize(result.sectionCount, "section"),
      }),
    );
    if (result.warnings.length > 0) {
      toast.warning(
        t("{{count}} field(s) skipped: {{fields}}", {
          count: result.warnings.length,
          fields: result.warnings.join(", "),
        }),
      );
    }
    // Blog posts persist independently of the page (they don't ride save_full_page),
    // so bind them to this page id and upsert immediately (same-slug posts overwrite).
    if (result.blogPosts.length > 0) {
      const posts = result.blogPosts.map((p) => ({ ...p, page_id: page.id }));
      storeApi.getState().setBlogPosts(posts);
      // saveBlogPost resolves `false` on failure (it never rejects), so the
      // outcome has to be read off the results — a bare `.catch` would never
      // run and "Imported 0 blog posts." would toast as a success.
      void Promise.all(posts.map((p) => saveBlogPost(p))).then(
        (results) => {
          const ok = results.filter(Boolean).length;
          const failed = results.length - ok;
          if (ok > 0) {
            toast.success(t("Imported {{posts}}.", { posts: pluralize(ok, "blog post") }));
          }
          if (failed > 0) {
            toast.error(t("{{posts}} failed to import.", { posts: pluralize(failed, "blog post") }), {
              description: t("See the browser console for the reason."),
            });
          }
        },
        (err: unknown) => {
          toast.error(err instanceof Error ? err.message : t("Some blog posts failed to import."));
        },
      );
    }
    setPending(null);
  };

  return {
    importInputRef,
    pending,
    setPending,
    handleExportFullPage,
    handleImportFile,
    applyImport,
  };
}
