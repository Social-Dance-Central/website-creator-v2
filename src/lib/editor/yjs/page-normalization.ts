/** Typed client wrapper for the dependency-free shared page normalization. */
import { normalizePageForYDoc as normalizeSharedPage } from "@shared/page-normalization";
import type { Page } from "@/types";

export function normalizePageForYDoc(page: Page): Page {
  return normalizeSharedPage(page as Record<string, unknown>) as unknown as Page;
}
