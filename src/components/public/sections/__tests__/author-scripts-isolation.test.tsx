/**
 * Author-script isolation (re-audit 2026-11-02, R3-H1).
 *
 * Page-author JavaScript (Script and Shortcode blocks) may run ONLY on the
 * exported site, whose generated App provides RUN_AUTHOR_SCRIPTS. Everywhere
 * else (the editor preview, a same-origin iframe the editor portals into, and
 * the editor-hosted routes) the components must not create a single <script>
 * element: the code would run with the editor's origin, session and stored
 * organizer tokens of whoever opens the page.
 *
 * jsdom does not execute injected scripts, so "never executes" is asserted at the
 * only place execution can start: no <script> node is ever inserted into the
 * document (not even briefly), and none is left in it.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ReactElement } from "react";
import ScriptSection from "@/components/public/sections/ScriptSection";
import ShortcodeSection from "@/components/public/sections/ShortcodeSection";
import HtmlBlockSection from "@/components/public/sections/HtmlBlockSection";
import {
  AuthorScriptsProvider,
  RUN_AUTHOR_SCRIPTS,
  type AuthorScriptsPolicy,
} from "@/components/public/AuthorScriptsContext";

const CODE =
  '<script data-widget="1">window.__r3h1 = "ran"; localStorage.setItem("stolen", "1");</script>' +
  '<p class="embed-text">Widget</p>';

const PREVIEW_POLICY: AuthorScriptsPolicy = {
  run: false,
  labels: {
    title: "Pausado",
    description: "Se ejecuta en el sitio publicado.",
    showSandbox: "Probar en sandbox",
    hideSandbox: "Ocultar sandbox",
    sandboxNote: "Aislado del editor.",
    sandboxFrameTitle: "Vista aislada",
  },
};

/**
 * Record every <script> node ever inserted into the document, even one that is
 * removed again before the assertion (a browser runs it on insertion). Returns
 * a reader that flushes pending records and stops watching.
 */
function watchScriptInsertions(): () => string[] {
  // A Set of nodes: records are read after the fact, so an ancestor's insertion
  // record already "contains" a script appended to it later.
  const inserted = new Set<Element>();
  const collect = (records: MutationRecord[]) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.nodeName === "SCRIPT") inserted.add(node);
        node.querySelectorAll("script").forEach((s) => inserted.add(s));
      });
    }
  };
  const observer = new MutationObserver(collect);
  observer.observe(document, { childList: true, subtree: true });
  return () => {
    collect(observer.takeRecords());
    observer.disconnect();
    return Array.from(inserted, (s) => s.textContent);
  };
}

function withPolicy(policy: AuthorScriptsPolicy | null, el: ReactElement): ReactElement {
  return policy ? <AuthorScriptsProvider value={policy}>{el}</AuthorScriptsProvider> : el;
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { __r3h1?: string }).__r3h1;
  localStorage.removeItem("stolen");
});

const BLOCKS = [
  ["ScriptSection", (code: string) => <ScriptSection scriptContent={code} />],
  ["ShortcodeSection", (code: string) => <ShortcodeSection shortcodeContent={code} />],
] as const;

describe.each(BLOCKS)("%s — author scripts outside the exported site", (_name, block) => {
  it.each([
    ["no provider (editor-hosted routes, fail closed)", null],
    ["the editor preview policy", PREVIEW_POLICY],
  ])("never creates or runs a script with %s", (_label, policy) => {
    const scriptsInserted = watchScriptInsertions();
    const { container } = render(withPolicy(policy, block(CODE)));

    expect(scriptsInserted()).toEqual([]);
    expect(document.querySelectorAll("script")).toHaveLength(0);
    expect(container.querySelector("iframe")).toBeNull();
    expect((window as { __r3h1?: string }).__r3h1).toBeUndefined();
    expect(localStorage.getItem("stolen")).toBeNull();
  });

  it("shows a labelled placeholder and still renders the sanitized markup", () => {
    const { container } = render(withPolicy(PREVIEW_POLICY, block(CODE)));
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Pausado");
    expect(note).toHaveTextContent("Se ejecuta en el sitio publicado.");
    expect(container.querySelector(".embed-text")?.textContent).toBe("Widget");
  });

  it("stacks the note above the markup, which keeps the block's alignment", () => {
    const { container } = render(withPolicy(PREVIEW_POLICY, block(CODE)));
    const outer = container.firstElementChild;
    const [note, aligned] = Array.from(outer?.children ?? []);
    // Note first, outside the aligned flex row (never side by side with the markup).
    expect(note?.getAttribute("role")).toBe("note");
    expect(aligned?.className).toContain("justify-center");
    expect(aligned?.contains(note ?? null)).toBe(false);
    expect(aligned?.querySelector(".embed-text")?.textContent).toBe("Widget");
    // The always-empty script container cannot take the row and push the markup aside.
    expect(aligned?.firstElementChild?.className).toContain("hidden");
  });

  it("falls back to the English copy when no labels are provided", () => {
    render(block(CODE));
    expect(screen.getByRole("note")).toHaveTextContent("They run on the published site.");
  });

  it("shows no placeholder when the block has no script at all", () => {
    render(withPolicy(PREVIEW_POLICY, block('<p class="embed-text">Static</p>')));
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("runs the code only inside an opaque-origin sandbox frame on request", () => {
    const scriptsInserted = watchScriptInsertions();
    render(withPolicy(PREVIEW_POLICY, block(CODE)));

    fireEvent.click(screen.getByRole("button", { name: "Probar en sandbox" }));

    const frame = screen.getByTitle("Vista aislada");
    expect(frame.tagName).toBe("IFRAME");
    // Exactly allow-scripts: no allow-same-origin (the frame would share the
    // editor's origin and could remove its own sandbox), no popups/top navigation.
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("srcdoc")).toContain('window.__r3h1 = "ran"');
    // The editor document itself still holds no script and created none.
    expect(scriptsInserted()).toEqual([]);
    expect(document.querySelectorAll("script")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Ocultar sandbox" }));
    expect(screen.queryByTitle("Vista aislada")).toBeNull();
  });

  it("keeps a sandbox-toggle click from reaching the section's click handler", () => {
    const onSectionClick = vi.fn();
    render(
      <div onClick={onSectionClick}>{withPolicy(PREVIEW_POLICY, block(CODE))}</div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Probar en sandbox" }));
    expect(onSectionClick).not.toHaveBeenCalled();
  });
});

describe.each(BLOCKS)("%s — exported site (RUN_AUTHOR_SCRIPTS) is unchanged", (_name, block) => {
  it("injects the author's script with its attributes and no placeholder", () => {
    const scriptsInserted = watchScriptInsertions();
    const { container, unmount } = render(withPolicy(RUN_AUTHOR_SCRIPTS, block(CODE)));
    // Positive control for the watcher used by the inert tests above.
    expect(scriptsInserted()).toEqual(['window.__r3h1 = "ran"; localStorage.setItem("stolen", "1");']);
    const scripts = container.querySelectorAll("script");
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute("data-widget")).toBe("1");
    expect(scripts[0]?.textContent).toContain('window.__r3h1 = "ran"');
    expect(screen.queryByRole("note")).toBeNull();
    expect(container.querySelector(".embed-text")?.textContent).toBe("Widget");
    // Same structure as before: the aligned wrapper is the root and the script
    // container is not hidden.
    expect(container.firstElementChild?.className).toContain("justify-center");
    expect(scripts[0]?.parentElement?.className).not.toContain("hidden");

    unmount();
    expect(document.querySelectorAll("script")).toHaveLength(0);
  });
});

describe("HtmlBlockSection — no author code in any context", () => {
  const HOSTILE =
    '<img class="probe" src="x" onerror="window.__r3h1 = \'ran\'">' +
    '<script>window.__r3h1 = "ran"</script>' +
    '<svg><animate onbegin="window.__r3h1 = 1" /></svg>' +
    '<a class="probe-link" href="javascript:window.__r3h1=1">x</a>' +
    '<iframe src="https://example.com/embed" srcdoc="<script>parent.__r3h1=1</script>"></iframe>';

  it.each([
    ["the editor preview", PREVIEW_POLICY],
    ["the exported site", RUN_AUTHOR_SCRIPTS],
  ])("strips scripts and inline handlers in %s", (_label, policy) => {
    const scriptsInserted = watchScriptInsertions();
    const { container } = render(withPolicy(policy, <HtmlBlockSection htmlContent={HOSTILE} />));

    expect(scriptsInserted()).toEqual([]);
    expect(document.querySelectorAll("script")).toHaveLength(0);
    const img = container.querySelector("img.probe");
    expect(img).not.toBeNull();
    expect(img?.hasAttribute("onerror")).toBe(false);
    expect(container.querySelector("[onbegin]")).toBeNull();
    expect(container.querySelector("a.probe-link")?.getAttribute("href") ?? "").not.toMatch(/javascript:/i);
    // A srcdoc iframe without a sandbox would be same-origin with the editor.
    expect(container.querySelector("iframe")?.hasAttribute("srcdoc")).toBe(false);
    expect((window as { __r3h1?: string }).__r3h1).toBeUndefined();
  });

  it("keeps the shadow-root path (embed with <style>) free of scripts and handlers", () => {
    const { container } = render(
      withPolicy(PREVIEW_POLICY, <HtmlBlockSection htmlContent={`<style>p{color:red}</style>${HOSTILE}`} />),
    );
    const root = container.querySelector(".html-block-content")?.shadowRoot;
    expect(root).toBeTruthy();
    expect(root?.querySelectorAll("script")).toHaveLength(0);
    expect(root?.querySelector("img.probe")?.hasAttribute("onerror")).toBe(false);
    expect(root?.querySelector("iframe")?.hasAttribute("srcdoc")).toBe(false);
  });
});
