/**
 * @file collab-provider.test.ts
 * @description Unit coverage for the pure C3c provider factory. The
 * `@hocuspocus/provider` module is mocked so these run with NO websocket server:
 * they pin URL resolution, the token/name/document wiring, the sync-state
 * surface (getter + callbacks), and teardown.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as Y from "yjs";

// ── Mock the provider so construction records config instead of opening a socket.
interface MockProviderInstance {
  configuration: Record<string, unknown>;
  synced: boolean;
  destroy: ReturnType<typeof vi.fn>;
  setAwarenessField: ReturnType<typeof vi.fn>;
}
const { instances } = vi.hoisted(() => ({ instances: [] as MockProviderInstance[] }));

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    configuration: Record<string, unknown>;
    synced = false;
    destroy = vi.fn();
    setAwarenessField = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.configuration = config;
      instances.push(this);
    }
  }
  return { HocuspocusProvider };
});

import {
  createCollabProvider as createRawCollabProvider,
  fetchCollabSession,
  parseSyncHealthMessage,
  parseDraftDirtyMessage,
  resolveCollabUrl,
  resolveCollabHttpUrl,
  DEFAULT_COLLAB_URL,
  COLLAB_YDOC_SCHEMA_VERSION,
  COLLAB_AUTHORITY_REVOKED_CLOSE_CODE,
  COLLAB_AUTHORITY_REVOKED_REASON,
  isAuthorityRevokedClose,
} from "@/lib/editor/yjs/collab-provider";
import { colorForUserId } from "@/lib/editor/yjs/presence";

function createCollabProvider(
  options: Omit<Parameters<typeof createRawCollabProvider>[0], "authorityEpoch">,
) {
  return createRawCollabProvider({ ...options, authorityEpoch: 7 });
}

beforeEach(() => {
  instances.length = 0;
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveCollabUrl", () => {
  it("falls back to the local-dev default when nothing is configured", () => {
    expect(resolveCollabUrl()).toBe(DEFAULT_COLLAB_URL);
  });

  it("prefers an explicit override over the env var", () => {
    vi.stubEnv("VITE_COLLAB_URL", "wss://env.example.com");
    expect(resolveCollabUrl("wss://explicit.example.com")).toBe("wss://explicit.example.com");
  });

  it("uses VITE_COLLAB_URL when set and no explicit override is given", () => {
    vi.stubEnv("VITE_COLLAB_URL", "wss://env.example.com");
    expect(resolveCollabUrl()).toBe("wss://env.example.com");
  });

  it("treats a blank/whitespace env var as unset", () => {
    vi.stubEnv("VITE_COLLAB_URL", "   ");
    expect(resolveCollabUrl()).toBe(DEFAULT_COLLAB_URL);
  });
});

describe("resolveCollabHttpUrl", () => {
  it("derives http from the local-dev ws default", () => {
    expect(resolveCollabHttpUrl()).toBe("http://localhost:1234");
  });

  it("maps wss:// to https:// (the C4b flush endpoint shares the ws host)", () => {
    vi.stubEnv("VITE_COLLAB_URL", "wss://collab.example.com");
    expect(resolveCollabHttpUrl()).toBe("https://collab.example.com");
  });

  it("maps ws:// to http:// and trims a trailing slash", () => {
    expect(resolveCollabHttpUrl("ws://collab.local:9000/")).toBe("http://collab.local:9000");
  });
});

describe("fetchCollabSession", () => {
  it("opens the authenticated HTTP session and validates its authority generation", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        authorityEpoch: 9,
        schemaVersion: COLLAB_YDOC_SCHEMA_VERSION,
        draftDirty: false,
      }),
    });

    await expect(fetchCollabSession({
      pageId: "page id",
      token: async () => "fresh-token",
      url: "wss://collab.example.com",
      fetchImpl,
    })).resolves.toEqual({
      authorityEpoch: 9,
      schemaVersion: COLLAB_YDOC_SCHEMA_VERSION,
      draftDirty: false,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://collab.example.com/api/session?pageId=page%20id",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer fresh-token" },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("rejects an invalid or failed session response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ authorityEpoch: 0, schemaVersion: COLLAB_YDOC_SCHEMA_VERSION }),
    });
    await expect(fetchCollabSession({ pageId: "p", token: "t", fetchImpl }))
      .rejects.toThrow("invalid generation");
  });

  it("rejects a server with an incompatible or absent Y.Doc schema", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ authorityEpoch: 9, schemaVersion: 4 }),
    });
    await expect(fetchCollabSession({ pageId: "p", token: "t", fetchImpl }))
      .rejects.toThrow("incompatible");

    fetchImpl.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ authorityEpoch: 9 }),
    });
    await expect(fetchCollabSession({ pageId: "p", token: "t", fetchImpl }))
      .rejects.toThrow("incompatible");
  });

  it("surfaces a temporary bootstrap outage separately from authorization failure", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(fetchCollabSession({ pageId: "p", token: "t", fetchImpl }))
      .rejects.toThrow("temporarily unavailable");
  });

  it("times out a session bootstrap that never responds", async () => {
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const reason = init.signal?.reason;
          reject(reason instanceof Error ? reason : new Error(String(reason)));
        });
      }));

    await expect(fetchCollabSession({
      pageId: "p",
      token: "t",
      fetchImpl,
      timeoutMs: 1,
    })).rejects.toThrow("did not respond");
  });

  it("times out when the async token provider never responds", async () => {
    const fetchImpl = vi.fn();

    await expect(fetchCollabSession({
      pageId: "p",
      token: () => new Promise<string>(() => undefined),
      fetchImpl,
      timeoutMs: 1,
    })).rejects.toThrow("did not respond");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("createCollabProvider", () => {
  it("constructs the provider with the room name, doc, token, and resolved url", () => {
    const doc = new Y.Doc();
    const token = async () => "tok-123";
    createCollabProvider({ pageId: "page-uuid", doc, token, url: "wss://collab.example.com" });

    expect(instances).toHaveLength(1);
    const cfg = instances[0]!.configuration;
    expect(cfg.name).toBe(`page-uuid:7:v${String(COLLAB_YDOC_SCHEMA_VERSION)}`);
    expect(cfg.document).toBe(doc);
    expect(cfg.token).toBe(token);
    expect(cfg.url).toBe("wss://collab.example.com");
  });

  it("surfaces the sync flag from the underlying provider", () => {
    const doc = new Y.Doc();
    const handle = createCollabProvider({ pageId: "p", doc, token: "t" });
    expect(handle.synced).toBe(false);
    instances[0]!.synced = true;
    expect(handle.synced).toBe(true);
  });

  it("forwards lifecycle callbacks through unwrapped payloads", () => {
    const onSynced = vi.fn();
    const onStatus = vi.fn();
    const onUnsyncedChanges = vi.fn();
    const onAuthenticationFailed = vi.fn();
    const onClose = vi.fn();
    const doc = new Y.Doc();
    createCollabProvider({
      pageId: "p",
      doc,
      token: "t",
      onSynced,
      onStatus,
      onUnsyncedChanges,
      onAuthenticationFailed,
      onClose,
    });

    const cfg = instances[0]!.configuration as {
      onSynced: (d: { state: boolean }) => void;
      onStatus: (d: { status: string }) => void;
      onUnsyncedChanges: (d: { number: number }) => void;
      onAuthenticationFailed: (d: { reason: string }) => void;
      onClose: (d: { event: { code?: number; reason: string } }) => void;
    };
    cfg.onSynced({ state: true });
    cfg.onStatus({ status: "connected" });
    cfg.onUnsyncedChanges({ number: 2 });
    cfg.onAuthenticationFailed({ reason: "denied" });
    cfg.onClose({ event: { code: 4403, reason: "Authorization revoked" } });

    expect(onSynced).toHaveBeenCalledWith(true);
    expect(onStatus).toHaveBeenCalledWith("connected");
    expect(onUnsyncedChanges).toHaveBeenCalledWith(2);
    expect(onAuthenticationFailed).toHaveBeenCalledWith("denied");
    expect(onClose).toHaveBeenCalledWith("Authorization revoked", 4403);
  });

  it("destroy() delegates to the provider", () => {
    const doc = new Y.Doc();
    const handle = createCollabProvider({ pageId: "p", doc, token: "t" });
    handle.destroy();
    expect(instances[0]!.destroy).toHaveBeenCalledTimes(1);
  });

  describe("presence (C4d)", () => {
    it("writes the local awareness identity once when a user is provided", () => {
      const doc = new Y.Doc();
      createCollabProvider({
        pageId: "p",
        doc,
        token: "t",
        user: { id: "user-1", email: "jane@example.com" },
      });

      expect(instances[0]!.setAwarenessField).toHaveBeenCalledTimes(1);
      expect(instances[0]!.setAwarenessField).toHaveBeenCalledWith("user", {
        id: "user-1",
        name: "jane",
        color: colorForUserId("user-1"),
      });
    });

    it("skips the awareness write when no user is provided", () => {
      const doc = new Y.Doc();
      createCollabProvider({ pageId: "p", doc, token: "t" });
      expect(instances[0]!.setAwarenessField).not.toHaveBeenCalled();
    });

    it("prefers a metadata name over the email local-part", () => {
      const doc = new Y.Doc();
      createCollabProvider({
        pageId: "p",
        doc,
        token: "t",
        user: { id: "user-1", email: "jane@example.com", name: "Jane Doe" },
      });
      expect(instances[0]!.setAwarenessField).toHaveBeenCalledWith(
        "user",
        expect.objectContaining({ name: "Jane Doe" }),
      );
    });

    it("forwards onPresenceChange with the local client excluded", () => {
      const doc = new Y.Doc();
      const onPresenceChange = vi.fn();
      createCollabProvider({ pageId: "p", doc, token: "t", onPresenceChange });

      const cfg = instances[0]!.configuration as {
        onAwarenessChange: (d: { states: unknown[] }) => void;
      };
      cfg.onAwarenessChange({
        states: [
          { clientId: doc.clientID, user: { id: "self", name: "Me", color: "#000000" } },
          { clientId: doc.clientID + 1, user: { id: "peer", name: "Peer", color: "#111111" } },
        ],
      });

      expect(onPresenceChange).toHaveBeenCalledWith([
        { clientId: doc.clientID + 1, id: "peer", name: "Peer", color: "#111111" },
      ]);
    });

    it("is a no-op when onPresenceChange is not provided", () => {
      const doc = new Y.Doc();
      createCollabProvider({ pageId: "p", doc, token: "t" });
      const cfg = instances[0]!.configuration as {
        onAwarenessChange: (d: { states: unknown[] }) => void;
      };
      expect(() => { cfg.onAwarenessChange({ states: [] }); }).not.toThrow();
    });
  });

  describe("server durability health (C4e)", () => {
    it("forwards a parsed sync-health signal from onStateless to onSyncHealth", () => {
      const doc = new Y.Doc();
      const onSyncHealth = vi.fn();
      createCollabProvider({ pageId: "p", doc, token: "t", onSyncHealth });

      const cfg = instances[0]!.configuration as {
        onStateless: (d: { payload: string }) => void;
      };
      cfg.onStateless({
        payload: JSON.stringify({
          type: "sync-health",
          ok: false,
          reason: "save-failed",
          durableStateVector: "AQID",
        }),
      });

      expect(onSyncHealth).toHaveBeenCalledWith({
        ok: false,
        reason: "save-failed",
        durableStateVector: "AQID",
      });
    });

    it("ignores non-sync-health stateless traffic", () => {
      const doc = new Y.Doc();
      const onSyncHealth = vi.fn();
      createCollabProvider({ pageId: "p", doc, token: "t", onSyncHealth });

      const cfg = instances[0]!.configuration as {
        onStateless: (d: { payload: string }) => void;
      };
      cfg.onStateless({ payload: JSON.stringify({ type: "something-else", foo: 1 }) });
      cfg.onStateless({ payload: "not json" });

      expect(onSyncHealth).not.toHaveBeenCalled();
    });
  });

  describe("draft-dirty (Phase 1)", () => {
    it("routes a draft-dirty message from onStateless to onDraftDirty, not onSyncHealth", () => {
      const doc = new Y.Doc();
      const onSyncHealth = vi.fn();
      const onDraftDirty = vi.fn();
      createCollabProvider({ pageId: "p", doc, token: "t", onSyncHealth, onDraftDirty });

      const cfg = instances[0]!.configuration as {
        onStateless: (d: { payload: string }) => void;
      };
      cfg.onStateless({ payload: JSON.stringify({ type: "draft-dirty", dirty: true }) });
      cfg.onStateless({ payload: JSON.stringify({ type: "draft-dirty", dirty: false }) });

      expect(onDraftDirty).toHaveBeenNthCalledWith(1, true);
      expect(onDraftDirty).toHaveBeenNthCalledWith(2, false);
      expect(onSyncHealth).not.toHaveBeenCalled();
    });
  });
});

describe("parseSyncHealthMessage", () => {
  it("parses a well-formed ok:true message", () => {
    expect(parseSyncHealthMessage(JSON.stringify({ type: "sync-health", ok: true }))).toEqual({
      ok: true,
      reason: undefined,
      durableStateVector: undefined,
    });
  });

  it("parses a failing message with a reason", () => {
    expect(
      parseSyncHealthMessage(JSON.stringify({ type: "sync-health", ok: false, reason: "persist-failed" })),
    ).toEqual({ ok: false, reason: "persist-failed", durableStateVector: undefined });
  });

  it("parses the durable state vector when present", () => {
    expect(parseSyncHealthMessage(JSON.stringify({
      type: "sync-health",
      ok: true,
      durableStateVector: "AQID",
    }))).toEqual({ ok: true, reason: undefined, durableStateVector: "AQID" });
  });

  it("returns null for a different message type", () => {
    expect(parseSyncHealthMessage(JSON.stringify({ type: "presence", ok: true }))).toBeNull();
  });

  it("returns null when ok is not a boolean", () => {
    expect(parseSyncHealthMessage(JSON.stringify({ type: "sync-health", ok: "yes" }))).toBeNull();
  });

  it("returns null for malformed JSON (never throws)", () => {
    expect(parseSyncHealthMessage("{not json")).toBeNull();
  });
});

describe("parseDraftDirtyMessage", () => {
  it("parses dirty:true and dirty:false", () => {
    expect(parseDraftDirtyMessage(JSON.stringify({ type: "draft-dirty", dirty: true }))).toBe(true);
    expect(parseDraftDirtyMessage(JSON.stringify({ type: "draft-dirty", dirty: false }))).toBe(false);
  });

  it("returns null for a different type, a non-boolean dirty, or malformed JSON", () => {
    expect(parseDraftDirtyMessage(JSON.stringify({ type: "sync-health", ok: true }))).toBeNull();
    expect(parseDraftDirtyMessage(JSON.stringify({ type: "draft-dirty", dirty: "yes" }))).toBeNull();
    expect(parseDraftDirtyMessage("{not json")).toBeNull();
  });
});

describe("isAuthorityRevokedClose", () => {
  it("matches on the authority-revoked close code", () => {
    expect(isAuthorityRevokedClose("", COLLAB_AUTHORITY_REVOKED_CLOSE_CODE)).toBe(true);
  });

  it("matches on the authority-revoked reason string alone", () => {
    expect(isAuthorityRevokedClose(COLLAB_AUTHORITY_REVOKED_REASON)).toBe(true);
  });

  it("ignores unrelated closes (network drop, forced reconnect)", () => {
    expect(isAuthorityRevokedClose("", 1006)).toBe(false);
    expect(isAuthorityRevokedClose("forced", 4408)).toBe(false);
    expect(isAuthorityRevokedClose("")).toBe(false);
  });
});
