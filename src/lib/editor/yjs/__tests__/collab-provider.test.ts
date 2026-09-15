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
}
const { instances } = vi.hoisted(() => ({ instances: [] as MockProviderInstance[] }));

vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    configuration: Record<string, unknown>;
    synced = false;
    destroy = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.configuration = config;
      instances.push(this);
    }
  }
  return { HocuspocusProvider };
});

import {
  createCollabProvider,
  resolveCollabUrl,
  resolveCollabHttpUrl,
  DEFAULT_COLLAB_URL,
} from "@/lib/editor/yjs/collab-provider";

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

describe("createCollabProvider", () => {
  it("constructs the provider with the room name, doc, token, and resolved url", () => {
    const doc = new Y.Doc();
    const token = async () => "tok-123";
    createCollabProvider({ pageId: "page-uuid", doc, token, url: "wss://collab.example.com" });

    expect(instances).toHaveLength(1);
    const cfg = instances[0]!.configuration;
    expect(cfg.name).toBe("page-uuid");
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

  it("forwards onSynced / onStatus / onAuthenticationFailed through unwrapped payloads", () => {
    const onSynced = vi.fn();
    const onStatus = vi.fn();
    const onAuthenticationFailed = vi.fn();
    const doc = new Y.Doc();
    createCollabProvider({
      pageId: "p",
      doc,
      token: "t",
      onSynced,
      onStatus,
      onAuthenticationFailed,
    });

    const cfg = instances[0]!.configuration as {
      onSynced: (d: { state: boolean }) => void;
      onStatus: (d: { status: string }) => void;
      onAuthenticationFailed: (d: { reason: string }) => void;
    };
    cfg.onSynced({ state: true });
    cfg.onStatus({ status: "connected" });
    cfg.onAuthenticationFailed({ reason: "denied" });

    expect(onSynced).toHaveBeenCalledWith(true);
    expect(onStatus).toHaveBeenCalledWith("connected");
    expect(onAuthenticationFailed).toHaveBeenCalledWith("denied");
  });

  it("destroy() delegates to the provider", () => {
    const doc = new Y.Doc();
    const handle = createCollabProvider({ pageId: "p", doc, token: "t" });
    handle.destroy();
    expect(instances[0]!.destroy).toHaveBeenCalledTimes(1);
  });
});
