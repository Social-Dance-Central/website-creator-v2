// @vitest-environment node
/**
 * The exported site's top-level ErrorBoundary (generateAppTsx in scaffold.ts), RUN: its class is cut
 * out of the generated App.tsx, compiled and mounted (React DOM in a JSDOM window) around a child
 * that throws. A chunk-load error renders nothing while the guarded reload is in flight; when the
 * guard refuses the reload (one already happened in the last 10 s, or sessionStorage is unreadable)
 * the page must not stay blank: the localized error screen with its Refresh button shows (wave 9.6).
 * Node environment because scaffold.ts reads its template files relative to its own URL and esbuild
 * refuses to run under the jsdom environment; the DOM is a JSDOM window installed per test.
 */
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import React, { type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t as uiString } from "@/lib/public/ui-strings";
import { generateAppTsx } from "../../../server/worker/templates/scaffold.ts";

type Boundary = ComponentType<{ children: ReactNode }>;

/** The generated ErrorBoundary (with isChunkLoadError and the stale-chunk guard it calls), compiled. */
function exportedErrorBoundary(): Boundary {
  const tsx = generateAppTsx({}, false);
  const start = tsx.indexOf("function isChunkLoadError(");
  const end = tsx.indexOf("// App is router-agnostic");
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const js = transformSync(tsx.slice(start, end), { loader: "tsx", jsx: "transform" }).code;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates the generated template under test
  return new Function("React", "uiString", `${js}\nreturn ErrorBoundary;`)(React, uiString) as Boundary;
}

function ChunkFails(): ReactNode {
  throw new TypeError("Failed to fetch dynamically imported module: https://fest.example/assets/Schedule-abc123.js");
}

function AppBug(): ReactNode {
  throw new Error("boom");
}

let dom: JSDOM;
let reload: ReturnType<typeof vi.fn>;
let unmount: (() => void) | undefined;

beforeEach(() => {
  dom = new JSDOM('<!doctype html><html lang="es"><body><div id="root"></div></body></html>', { url: "https://fest.example/" });
  reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("sessionStorage", dom.window.sessionStorage);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  dom.window.close();
});

/** Mount `node` into the JSDOM page and return its root element. */
async function mount(node: ReactNode): Promise<HTMLElement> {
  const { createRoot } = await import("react-dom/client");
  const container = dom.window.document.getElementById("root") as HTMLElement;
  const root = createRoot(container, { onCaughtError: () => undefined });
  await React.act(async () => { root.render(node); });
  unmount = () => { React.act(() => { root.unmount(); }); };
  return container;
}

describe("exported ErrorBoundary", () => {
  it("renders nothing while the stale-chunk reload it started is in flight", async () => {
    const ErrorBoundary = exportedErrorBoundary();
    const root = await mount(<ErrorBoundary><ChunkFails /></ErrorBoundary>);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(root.innerHTML).toBe("");
  });

  it("shows the localized error screen with Refresh when the 10 s cooldown suppresses the reload", async () => {
    dom.window.sessionStorage.setItem("sdc_chunk_reload_at", String(Date.now()));
    const ErrorBoundary = exportedErrorBoundary();
    const root = await mount(<ErrorBoundary><ChunkFails /></ErrorBoundary>);
    expect(reload).not.toHaveBeenCalled();
    expect(root.querySelector("h1")?.textContent).toBe("Algo ha ido mal");
    const refresh = root.querySelector("button");
    expect(refresh?.textContent).toBe("Actualizar");
    refresh?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("shows the error screen when sessionStorage cannot be read (the guard fails closed)", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("SecurityError"); }, setItem: () => undefined });
    const ErrorBoundary = exportedErrorBoundary();
    const root = await mount(<ErrorBoundary><ChunkFails /></ErrorBoundary>);
    expect(reload).not.toHaveBeenCalled();
    expect(root.querySelector("button")?.textContent).toBe("Actualizar");
  });

  it("shows the error screen for a genuine app error, never the raw message", async () => {
    const ErrorBoundary = exportedErrorBoundary();
    const root = await mount(<ErrorBoundary><AppBug /></ErrorBoundary>);
    expect(reload).not.toHaveBeenCalled();
    expect(root.querySelector("h1")?.textContent).toBe("Algo ha ido mal");
    expect(root.textContent).not.toContain("boom");
  });
});
