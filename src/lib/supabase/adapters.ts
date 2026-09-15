import type { Section } from "@/types";
import type { Page } from "@/types";
import {
  dbSectionToApp as sharedDbSectionToApp,
  rpcResponseToAppPage as sharedRpcResponseToAppPage,
} from "@shared/page-adapter";
import type { DbSection, RpcFullPage } from "@shared/page-adapter";
import {
  appSectionToDb as sharedAppSectionToDb,
  appPageToDbWrites as sharedAppPageToDbWrites,
} from "@shared/save-full-page-payload";
import type { DbSectionForSave, PageDbWrites } from "@shared/save-full-page-payload";

// Re-export the DB-side interfaces so existing editor importers keep working.
// The implementation + types are single-sourced in server/shared/page-adapter.ts.
export type {
  DbSection,
  RpcPageRow,
  RpcSettingsRow,
  RpcSectionEntry,
  RpcTranslationRow,
  RpcBlogPost,
  RpcFullPage,
} from "@shared/page-adapter";

// ---------------------------------------------------------------------------
// Save-side DB types — single-sourced in @shared/save-full-page-payload (so the
// server collab projection and the client save share ONE serializer). Re-exported
// here so existing editor importers keep resolving them from this module.
// ---------------------------------------------------------------------------

export type { DbSectionForSave, PageDbWrites };

// ---------------------------------------------------------------------------
// Section DB → App (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

export function dbSectionToApp(db: DbSection): Section {
  return sharedDbSectionToApp(db) as unknown as Section;
}

// ---------------------------------------------------------------------------
// Section App → DB (typed wrapper around the single-sourced shared serializer)
// ---------------------------------------------------------------------------

export function appSectionToDb(section: Section): DbSectionForSave {
  return sharedAppSectionToDb(section as unknown as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// RPC response → App Page (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

export function rpcResponseToAppPage(rpc: RpcFullPage): Page {
  const page = sharedRpcResponseToAppPage(rpc) as unknown as Page;
  // github_repo_name now lives on the pages_v2 column (admin-guarded). Prefer it
  // when present; the shared adapter otherwise falls back to the settings jsonb
  // value (legacy data written before the column existed).
  const columnRepoName = (rpc.page as unknown as { github_repo_name?: string | null })
    .github_repo_name;
  if (columnRepoName != null) {
    page.github_repo_name = columnRepoName;
  }
  return page;
}

// ---------------------------------------------------------------------------
// App Page → DB writes (typed wrapper around the single-sourced shared serializer
// in @shared/save-full-page-payload — same serializer the server collab projection
// uses, so the two can never fork; see that module's doc comment).
// ---------------------------------------------------------------------------

export function appPageToDbWrites(appPage: Page): PageDbWrites {
  return sharedAppPageToDbWrites(appPage as unknown as Record<string, unknown>);
}
