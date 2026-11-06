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
export type { RpcFullPage } from "@shared/page-adapter";

// ---------------------------------------------------------------------------
// Save-side DB serialization is single-sourced in @shared/save-full-page-payload,
// which the server collab projection (the only page writer) calls. The typed
// wrappers below are pure casts over the shared functions, so a test through them
// exercises exactly the shared code.
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Section DB → App (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

/** @internal typed test-side wrapper of the shared adapter (a pure cast; the app reads pages through rpcResponseToAppPage). */
export function dbSectionToApp(db: DbSection): Section {
  return sharedDbSectionToApp(db) as unknown as Section;
}

// ---------------------------------------------------------------------------
// Section App → DB (typed wrapper around the single-sourced shared serializer)
// ---------------------------------------------------------------------------

/** @internal typed test-side wrapper of the shared serializer (a pure cast; the projection serializes on the server). */
export function appSectionToDb(section: Section): DbSectionForSave {
  return sharedAppSectionToDb(section as unknown as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// RPC response → App Page (typed wrapper around the single-sourced shared adapter)
// ---------------------------------------------------------------------------

export function rpcResponseToAppPage(rpc: RpcFullPage): Page {
  // github_repo_name is read straight from the admin-guarded pages_v2 column by the
  // shared adapter (RpcPageRow.github_repo_name) — no client-side override needed.
  return sharedRpcResponseToAppPage(rpc) as unknown as Page;
}

// ---------------------------------------------------------------------------
// App Page → DB writes (typed wrapper around the single-sourced shared serializer
// in @shared/save-full-page-payload — same serializer the server collab projection
// uses, so the two can never fork; see that module's doc comment).
// ---------------------------------------------------------------------------

/** @internal typed test-side wrapper of the shared serializer (the save path serializes through the collab projection). */
export function appPageToDbWrites(appPage: Page): PageDbWrites {
  return sharedAppPageToDbWrites(appPage as unknown as Record<string, unknown>);
}
