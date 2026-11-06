// @vitest-environment jsdom
/**
 * SSG hydration-parity gate (companion to ssg-prerender.test.tsx).
 *
 * The exported site is prerendered at build time (`src/entry-server.tsx` →
 * react-dom/static `prerender()`) and then hydrated by the shipped SPA. A section whose
 * FIRST client render differs from its prerendered markup makes React throw the whole
 * root away and re-render it on the client — the published page flashes, loses its SSG
 * benefit, and (in React 19) logs a hydration error. Nothing else in the suite catches
 * that: `ssg-prerender.test.tsx` only proves the server pass renders.
 *
 * So this walks the real round-trip on the kitchen-sink page (every section type at
 * once): prerender() → document.body.innerHTML → hydrateRoot(), under a console.error
 * spy, and asserts React reported no mismatch and the DOM survived hydration (React
 * replaces the container's children on a mismatch, so identity of a prerendered node is
 * the second, independent signal).
 *
 * ENVIRONMENT NOTE. The prerender pass runs in the same bare jsdom the export sees (no
 * matchMedia / IntersectionObserver), exactly like ssg-prerender.test.tsx; the browser
 * globals a real client has are installed only AFTER it, so a section that renders one
 * thing without matchMedia and another with it shows up here as a mismatch instead of
 * being masked. Lazy section chunks are already resolved by the prerender pass (the same
 * `React.lazy` objects are reused), so hydration renders them synchronously.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { prerender } from "react-dom/static";
import { hydrateRoot } from "react-dom/client";
import { act } from "react";
import { StaticRouter, MemoryRouter } from "react-router";
import type { ReactElement } from "react";
import type { Page } from "@/types";
import { PublicLanding } from "@/components/public/PublicLanding";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import { APP_PAGE_SLUG, buildAppSubPage, buildKitchenSinkPage } from "@/test/fixtures/all-sections-page";

/** Render an element exactly as the export does: prerender() → read the web stream. */
async function prerenderToHtml(el: ReactElement): Promise<string> {
  const { prelude } = await prerender(el);
  return await new Response(prelude as unknown as BodyInit).text();
}

/**
 * Reset React's context stack after a prerender.
 *
 * `react-dom/static` (Fizz) and `react-dom/client` (Fiber) push context values into the
 * SAME `_currentValue` slot on a context object, and Fizz leaves the last task's values
 * in place when the stream ends — so after prerendering under a `<StaticRouter>`, the
 * client renderer still sees a router in context and `<MemoryRouter>` aborts with
 * "You cannot render a <Router> inside another <Router>". Prerendering a provider-free
 * tree makes Fizz switch back to its root context snapshot, popping the leftovers.
 */
async function unwindPrerenderContexts(): Promise<void> {
  await prerenderToHtml(<div />);
}

/**
 * Run the inline scripts React streamed into the markup, in document order.
 *
 * `prerender()` can finish a Suspense boundary AFTER the shell, in which case it emits
 * the late content in a hidden div plus a `$RC(...)` script that swaps it into place. A
 * browser loading the exported .html runs those while parsing, so hydration sees the
 * completed DOM; assigning to `innerHTML` leaves them inert. Executing them here is what
 * makes the container match what the published page actually hydrates against.
 */
function runStreamedScripts(container: HTMLElement): void {
  for (const script of Array.from(container.querySelectorAll("script"))) {
    const code = script.textContent;
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    if (code) new Function(code)();
  }
}

/** The browser globals the published page has but the prerender environment does not. */
function installClientGlobals(): void {
  if (!("IntersectionObserver" in globalThis)) {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      writable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    });
  }
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  }
}

/**
 * The one dev warning this round-trip provokes that a real browser never sees: doing the
 * server pass and the client pass in ONE process makes both renderers touch the same
 * context objects, and React dev-warns about that per context. It says nothing about
 * hydration parity, which is what this test is for.
 */
const IGNORED_DEV_WARNINGS = /Detected multiple renderers concurrently rendering/;

afterEach(() => {
  document.body.innerHTML = "";
});

/**
 * The real round-trip: prerender `server` → body HTML → hydrate `client` against it,
 * asserting React reported no mismatch and adopted the prerendered DOM.
 */
async function expectCleanHydration(server: ReactElement, client: ReactElement, minNodes: number): Promise<void> {
  const html = await prerenderToHtml(server);

  await unwindPrerenderContexts();

  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  runStreamedScripts(container);
  // Sanity: there is real prerendered markup to hydrate, and we hold a node from it.
  const prerenderedNodeCount = container.querySelectorAll("*").length;
  expect(prerenderedNodeCount).toBeGreaterThan(minNodes);
  const firstPrerenderedNode = container.firstElementChild;

  installClientGlobals();
  const errors: unknown[][] = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });

  // React 19 reports a hydration mismatch through `onRecoverableError` (the default
  // implementation forwards it to `window.reportError`, NOT to console.error), and
  // separately console.error's the offending markup diff in dev. Collect both.
  const recovered: Error[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  // Post-mount state updates (an app page's header-slot claim) inside act() need the
  // act environment flag (Testing Library sets it; this file renders without it).
  const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previousActEnv = actEnv.IS_REACT_ACT_ENVIRONMENT;
  actEnv.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => {
      root = hydrateRoot(container, client, {
        onRecoverableError: (error) => {
          recovered.push(error instanceof Error ? error : new Error(String(error)));
        },
      });
    });
    // Flush any post-hydration effects (recoverable errors are reported async).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  } finally {
    errorSpy.mockRestore();
    actEnv.IS_REACT_ACT_ENVIRONMENT = previousActEnv;
  }

  expect(recovered.map((error) => error.message).join("\n")).toBe("");
  const reported = errors
    .map((args) => String(args[0]))
    .filter((msg) => !IGNORED_DEV_WARNINGS.test(msg));
  expect(reported.join("\n")).toBe("");
  // React discards and re-creates the container's children on a failed hydration, so
  // the original prerendered node still being attached proves the markup was adopted.
  expect(firstPrerenderedNode?.isConnected).toBe(true);
  expect(container.querySelectorAll("*").length).toBeGreaterThan(minNodes);

  await act(async () => {
    root?.unmount();
  });
}

describe("SSG hydration: the prerendered page hydrates without a mismatch", () => {
  it("hydrates the kitchen-sink page with no hydration errors", async () => {
    const page = buildKitchenSinkPage();
    await expectCleanHydration(
      <StaticRouter location="/">
        <PublicLanding page={page} />
      </StaticRouter>,
      <MemoryRouter initialEntries={["/"]}>
        <PublicLanding page={page} />
      </MemoryRouter>,
      50,
    );
  });

  // App-only types render nothing on a regular site (the kitchen-sink home); they are
  // hydrated where they do render: an app-mode sub-page.
  it("hydrates an app-mode sub-page with every app-only section type", async () => {
    const page = buildAppSubPage();
    await expectCleanHydration(
      <StaticRouter location={`/${APP_PAGE_SLUG}`}>
        <SectionPagePreview page={page} slug={APP_PAGE_SLUG} />
      </StaticRouter>,
      <MemoryRouter initialEntries={[`/${APP_PAGE_SLUG}`]}>
        <SectionPagePreview page={page} slug={APP_PAGE_SLUG} />
      </MemoryRouter>,
      10,
    );
  });

  // The app-only chrome (install banner, bell, account button) is its own lazy chunk. The
  // prerender awaits it, so its markup is in the HTML; on the client React keeps that HTML
  // until the chunk resolves and then adopts it, with no mismatch.
  it("hydrates an app-mode home with the lazy bell and account button prerendered", async () => {
    const page = {
      ...buildAppSubPage(),
      // No page nodes: the home menu's CtaButton dev-warns once about a native button, unrelated to hydration.
      sections: [],
      app_notifications: true,
      app_accounts: true,
      app_footer_style: "full",
      app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
      app_backend_anon_key: "sb_publishable_abc",
      app_push_public_key: "B" + "A".repeat(86),
    } as Page;
    const html = await prerenderToHtml(
      <StaticRouter location="/">
        <PublicLanding page={page} />
      </StaticRouter>,
    );
    expect(html).toContain("data-notification-bell");
    expect(html).toContain("data-account-button");
    await unwindPrerenderContexts();
    await expectCleanHydration(
      <StaticRouter location="/">
        <PublicLanding page={page} />
      </StaticRouter>,
      <MemoryRouter initialEntries={["/"]}>
        <PublicLanding page={page} />
      </MemoryRouter>,
      10,
    );
  });
});
