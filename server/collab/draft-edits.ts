/**
 * @file server/collab/draft-edits.ts
 * @description `POST /api/draft-edits`: Claude's draft edits, applied to the page's live
 * collaboration document as one more co-editor. The Claude connector (server/web/mcp,
 * tool `edit_draft`) calls it with the signed-in person's own access token, so the
 * same gate as the editor's websocket and `/api/flush` decides (valid token → may edit
 * this page), and the edit counts as that person's.
 *
 * What it does, under the page's serializer:
 *   1. Resolve the room generation (hydrating a cold page) and the authoritative doc: the
 *      live in-memory room when someone has the editor open (they see the edits arrive),
 *      otherwise the durable binary.
 *   2. Apply the edits with `applyDraftEdits` (server/shared/draft-fields.ts): only the
 *      listed fields can be written, values are checked, one transaction.
 *   3. When something changed: persist the binary and project it into the draft rows, so
 *      the connector's next read and the editor's preview show the new text.
 *
 * Never publishes: the owner reviews the draft and presses Publish. The transaction origin
 * is {@link DRAFT_EDIT_ORIGIN}-shaped (not a server origin and not an admin connection), so
 * the admin-only field guard would revert an admin-only change even if one slipped past
 * the allow-list.
 */
import * as Y from "yjs";
import { getLogger } from "../shared/logger.js";
import {
  applyDraftEdits,
  listDraftFields,
  MAX_DRAFT_EDITS,
  MAX_DRAFT_EDITS_BODY_BYTES,
  type DraftEditInput,
  type DraftEditResult,
  type DraftField,
} from "../shared/draft-fields.js";
import { yDocToPage } from "../shared/page-ydoc.js";

/** HTTP path of the draft-edit endpoint (POST, JSON body `{ edits: [{ target, value }] }`). */
export const DRAFT_EDITS_PATH = "/api/draft-edits";
/** HTTP path that lists the fields Claude may change, read from the live draft (POST, empty body). */
export const DRAFT_FIELDS_PATH = "/api/draft-fields";

/** Largest accepted request body. 40 edits of a few thousand characters fit well within it. */
export const DRAFT_EDITS_MAX_BODY_BYTES = MAX_DRAFT_EDITS_BODY_BYTES;

/** The transaction origin of a draft edit: who asked, for logs and the admin-field guard. */
export function draftEditOrigin(userId: string): { source: "draft-edit"; userId: string } {
  return { source: "draft-edit", userId };
}

/**
 * The page's room is still loading: the edit cannot go in yet without the room later
 * storing an older state over it. Answered 409 `busy`; the caller retries in a moment.
 */
export class DraftDocBusyError extends Error {
  constructor() {
    super("collab room is loading");
    this.name = "DraftDocBusyError";
  }
}

/** A per-user budget decision (same shape as collab-server.ts RateLimitDecision; no import, no cycle). */
export interface DraftEditsBudget {
  allowed: boolean;
  retryAfterSeconds: number;
}

export type DraftEditsResult =
  | { ok: true; results: DraftEditResult[]; saved: boolean }
  | { ok: false; httpStatus: number; reason: string; retryAfterSeconds?: number };

/** Parse and shape-check the request body. Returns null for anything malformed. */
export function parseDraftEditsBody(body: unknown): DraftEditInput[] | null {
  if (typeof body !== "object" || body === null) return null;
  const edits = (body as { edits?: unknown }).edits;
  if (!Array.isArray(edits) || edits.length === 0 || edits.length > MAX_DRAFT_EDITS) return null;
  const parsed: DraftEditInput[] = [];
  for (const edit of edits) {
    if (typeof edit !== "object" || edit === null) return null;
    const { target, value } = edit as { target?: unknown; value?: unknown };
    if (typeof target !== "string" || typeof value !== "string" || target.length > 300) return null;
    parsed.push({ target, value });
  }
  return parsed;
}

export function makeDraftEditsHandler(deps: {
  authorizePage: (payload: { token: string; pageId: string }) => Promise<{ userId: string }>;
  resolveAuthorityEpoch: (pageId: string) => Promise<number>;
  getActiveAuthorityEpoch: (pageId: string) => Promise<number | null>;
  getDoc: (pageId: string, authorityEpoch: number) => Promise<Y.Doc | null>;
  persist: (pageId: string, update: Uint8Array, authorityEpoch: number) => Promise<void>;
  /** Project the doc into the draft rows; resolves true when they were written. */
  project: (pageId: string, doc: Y.Doc) => Promise<boolean>;
  serialize?: <T>(pageId: string, operation: () => Promise<T>) => Promise<T>;
  limitUser?: (userId: string) => DraftEditsBudget;
}) {
  const serialize = deps.serialize ?? (async <T>(_pageId: string, operation: () => Promise<T>) => operation());
  return async function applyEdits(input: {
    pageId: string;
    token: string;
    edits: DraftEditInput[];
  }): Promise<DraftEditsResult> {
    const log = getLogger();
    const { pageId, token, edits } = input;

    let userId: string;
    try {
      ({ userId } = await deps.authorizePage({ token, pageId }));
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }
    const decision = deps.limitUser?.(userId);
    if (decision && !decision.allowed) {
      return { ok: false, httpStatus: 429, reason: "rate-limited", retryAfterSeconds: decision.retryAfterSeconds };
    }

    try {
      const authorityEpoch = await deps.resolveAuthorityEpoch(pageId);
      return await serialize(pageId, async () => {
        if (await deps.getActiveAuthorityEpoch(pageId) !== authorityEpoch) {
          return { ok: false, httpStatus: 409, reason: "stale-generation" };
        }
        const doc = await deps.getDoc(pageId, authorityEpoch);
        if (!doc) return { ok: false, httpStatus: 500, reason: "no-document" };

        const results = applyDraftEdits(doc, edits, draftEditOrigin(userId));
        const changed = results.some((r) => r.ok && r.changed);
        let saved = false;
        const update = Y.encodeStateAsUpdate(doc);
        if (changed) await deps.persist(pageId, update, authorityEpoch);
        // Project even when nothing changed: a retry after a failed projection (the values
        // are already in the binary) must still bring the draft rows up to date.
        if (results.some((r) => r.ok)) {
          const snapshot = new Y.Doc();
          Y.applyUpdate(snapshot, update);
          saved = await deps.project(pageId, snapshot);
        }
        log.info(
          {
            pageId,
            userId,
            applied: results.filter((r) => r.ok && r.changed).map((r) => r.target),
            refused: results.filter((r) => !r.ok).length,
            saved,
          },
          "collab draft edits applied",
        );
        return { ok: true, results, saved };
      });
    } catch (err) {
      if (err instanceof DraftDocBusyError) return { ok: false, httpStatus: 409, reason: "busy" };
      log.error({ pageId, err }, "collab draft edits failed");
      return { ok: false, httpStatus: 500, reason: "draft-edit-failed" };
    }
  };
}

export type DraftFieldsResult =
  | { ok: true; fields: DraftField[] }
  | { ok: false; httpStatus: number; reason: string; retryAfterSeconds?: number };

/**
 * The read half: the fields Claude may change with their current values, from the same
 * authoritative doc the edits go to (live room or durable binary). Same gate and budget.
 */
export function makeDraftFieldsHandler(deps: {
  authorizePage: (payload: { token: string; pageId: string }) => Promise<{ userId: string }>;
  resolveAuthorityEpoch: (pageId: string) => Promise<number>;
  getDoc: (pageId: string, authorityEpoch: number) => Promise<Y.Doc | null>;
  limitUser?: (userId: string) => DraftEditsBudget;
}) {
  return async function readFields(input: { pageId: string; token: string }): Promise<DraftFieldsResult> {
    let userId: string;
    try {
      ({ userId } = await deps.authorizePage(input));
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }
    const decision = deps.limitUser?.(userId);
    if (decision && !decision.allowed) {
      return { ok: false, httpStatus: 429, reason: "rate-limited", retryAfterSeconds: decision.retryAfterSeconds };
    }
    try {
      const doc = await deps.getDoc(input.pageId, await deps.resolveAuthorityEpoch(input.pageId));
      if (!doc) return { ok: false, httpStatus: 500, reason: "no-document" };
      return { ok: true, fields: listDraftFields(yDocToPage(doc)) };
    } catch (err) {
      getLogger().error({ pageId: input.pageId, err }, "collab draft fields failed");
      return { ok: false, httpStatus: 500, reason: "draft-fields-failed" };
    }
  };
}

/** Read a request body up to `maxBytes`; null when it is larger or the stream fails. */
export function readBody(
  request: NodeJS.ReadableStream,
  maxBytes: number,
): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (value: string | null): void => {
      if (done) return;
      done = true;
      resolve(value);
    };
    request.on("data", (chunk: Buffer | string) => {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buffer.length;
      if (size > maxBytes) {
        finish(null);
        return;
      }
      chunks.push(buffer);
    });
    request.on("end", () => { finish(Buffer.concat(chunks).toString("utf8")); });
    request.on("error", () => { finish(null); });
  });
}
