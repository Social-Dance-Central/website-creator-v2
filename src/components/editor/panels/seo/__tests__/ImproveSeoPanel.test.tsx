/**
 * ImproveSeoPanel tests: one button to start, the run followed by itself, one list of changes with
 * one Publish, the result in plain words, and the details to read. The website, the
 * answer and the changes are made up (src/lib/editor/seo/__tests__/fixtures.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import { ImproveSeoPanel } from "../ImproveSeoPanel";
import { storeReport } from "@/lib/editor/seo/visibility-storage";
import { makeReport, makeSitePage } from "@/lib/editor/seo/__tests__/fixtures";
import type { StoredCheck } from "@/lib/editor/seo/visibility-connector";
import type * as DraftEditsModule from "@/lib/editor/seo/draft-edits";
import type { DraftEdit } from "@/lib/editor/seo/draft-edits";
import { activeUndoGesture } from "@/lib/editor/undo-gesture";
import { useAuthStore } from "@/store/auth-store";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { fetchVisibilityCheck, fetchDraftEdits, fetchLastPublishedAt, markDraftEditUndone } = vi.hoisted(() => ({
  fetchVisibilityCheck: vi.fn<(pageId: string) => Promise<StoredCheck | null>>(),
  fetchDraftEdits: vi.fn<(pageId: string) => Promise<DraftEdit[]>>(),
  fetchLastPublishedAt: vi.fn<(pageId: string) => Promise<string | null>>(),
  markDraftEditUndone: vi.fn<(id: string, userId: string) => Promise<void>>(),
}));
vi.mock("@/lib/editor/seo/visibility-connector", () => ({
  fetchVisibilityCheck,
  connectorUrl: () => "https://editor.example/mcp",
}));
vi.mock("@/lib/editor/seo/draft-edits", async (importOriginal) => ({
  ...(await importOriginal<typeof DraftEditsModule>()),
  fetchDraftEdits,
  fetchLastPublishedAt,
  markDraftEditUndone,
}));

const SENTENCE = "Improve the SEO of estudioritmo.example";
const NEW_TEXT = "Clases de salsa en Valencia para empezar de cero.";
const writeText = vi.fn<(text: string) => Promise<void>>();

const edit = (overrides: Partial<DraftEdit> = {}): DraftEdit => ({
  id: "e1",
  batchId: "b1",
  target: "page.seo_description",
  before: "Old description",
  after: NEW_TEXT,
  reason: "Descripciones más claras",
  editedAt: "2026-12-09T10:00:00Z",
  undoneAt: null,
  ...overrides,
});

/** The panel, once its first reads are in. */
async function renderPanel(page: Page = makeSitePage(), isPublishing = false) {
  const props = {
    updatePage: vi.fn(),
    restoreDraftFields: vi.fn((edits: { target: string; value: string; expected?: string }[]) => edits.map(() => true)),
    onPublish: vi.fn(),
    onChecked: vi.fn(),
  };
  render(<ImproveSeoPanel page={page} isPublishing={isPublishing} {...props} />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return props;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  fetchVisibilityCheck.mockResolvedValue(null);
  fetchDraftEdits.mockResolvedValue([]);
  fetchLastPublishedAt.mockResolvedValue(null);
  markDraftEditUndone.mockResolvedValue(undefined);
  useAuthStore.setState({ user: { id: "user-1" } } as never);
});

describe("ImproveSeoPanel — starting", () => {
  it("shows one thing to press and nothing to set up", async () => {
    await renderPanel();
    expect(screen.getByRole("link", { name: "Improve with Claude" })).toHaveAttribute("href", `claude://claude.ai/new?q=${encodeURIComponent(SENTENCE)}`);
    expect(screen.queryByRole("button", { name: "Publish these changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More options" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("says what to do in Claude after pressing it, with the sentence copied too", async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole("link", { name: "Improve with Claude" }));
    expect(writeText).toHaveBeenCalledWith(SENTENCE);
    expect(screen.getByText("Press Enter in Claude to start")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use claude.ai instead" })).toHaveAttribute("href", `https://claude.ai/new?q=${encodeURIComponent(SENTENCE)}`);
    fireEvent.click(screen.getByRole("button", { name: "Copy the sentence" }));
    await act(async () => { await Promise.resolve(); });
    expect(toast.success).toHaveBeenCalledWith("Copied. Paste it into Claude.");
  });

  it("asks for the site's address first", async () => {
    await renderPanel(makeSitePage({ canonical_url: undefined }));
    expect(screen.getByText(/^Set the site address first/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Improve with Claude" })).not.toBeInTheDocument();
  });

  it("tells a first-timer how to connect Claude", async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "First time? Connect Claude once" }));
    expect(screen.getByText("https://editor.example/mcp")).toBeInTheDocument();
    expect(screen.getByText(/Always allow/)).toBeInTheDocument();
  });

});

describe("ImproveSeoPanel — while Claude works", () => {
  const running = (pickedUpAt: string): StoredCheck => ({ requestedAt: pickedUpAt, answeredAt: null, report: null, waiting: true, pickedUpAt });

  it("says so by itself, without a button to press", async () => {
    fetchVisibilityCheck.mockResolvedValue(running(new Date().toISOString()));
    await renderPanel();
    expect(screen.getByText("Claude is working on it")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Improve with Claude" })).not.toBeInTheDocument();
  });

  it("offers to start again when Claude never finished", async () => {
    fetchVisibilityCheck.mockResolvedValue(running("2026-12-01T09:00:00Z"));
    await renderPanel();
    expect(screen.getByText(/^Claude started but did not finish\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Improve with Claude" })).toBeInTheDocument();
  });
});

describe("ImproveSeoPanel — reviewing", () => {
  it("lists every change once, with one Publish button", async () => {
    fetchDraftEdits.mockResolvedValue([edit(), edit({ id: "e2", target: "section:s-about.label", before: "Nosotros", after: "Quiénes somos" })]);
    const { onPublish } = await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    expect(screen.getByText("Review the changes")).toBeInTheDocument();
    expect(screen.getByText(NEW_TEXT)).toBeInTheDocument();
    expect(screen.getByText("Before: Old description")).toBeInTheDocument();
    expect(screen.getByText("Quiénes somos: heading")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Publish these changes" }));
    expect(onPublish).toHaveBeenCalledTimes(1);
  });

  it("undoes one change through the editor, only over Claude's own text", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    const { restoreDraftFields } = await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    fireEvent.click(screen.getByRole("button", { name: "Undo: Meta description" }));
    await act(async () => { await Promise.resolve(); });
    expect(restoreDraftFields).toHaveBeenCalledWith([{ target: "page.seo_description", value: "Old description", expected: NEW_TEXT }]);
    expect(markDraftEditUndone).toHaveBeenCalledWith("e1", "user-1");
  });

  it("says when a change could not be undone", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    useAuthStore.setState({ user: null } as never);
    await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    fireEvent.click(screen.getByRole("button", { name: "Undo: Meta description" }));
    await act(async () => { await Promise.resolve(); });
    expect(toast.error).toHaveBeenCalledWith("This change could not be undone. Change the field by hand.");
  });

  it("never offers Undo over a field changed by hand since, and has nothing to publish when all is undone", async () => {
    fetchDraftEdits.mockResolvedValue([edit({ undoneAt: "2026-12-09T11:00:00Z" })]);
    await renderPanel(makeSitePage({ seo_description: "Old description" }));
    expect(screen.getByText("Undone")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish these changes" })).not.toBeInTheDocument();
  });

  it("offers Publish again when the editor's own Undo brought an undone text back", async () => {
    fetchDraftEdits.mockResolvedValue([edit({ undoneAt: "2026-12-09T11:00:00Z" })]);
    await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Undo/ })).toBeInTheDocument();
  });

  it("notes a field the person changed by hand since", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    await renderPanel(makeSitePage({ seo_description: "Typed by hand afterwards" }));
    expect(screen.getByText("You changed it since")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
  });

  it("moves changes that are online out of the review", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    fetchLastPublishedAt.mockResolvedValue("2026-12-09T10:30:00Z");
    await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    expect(screen.queryByText("Review the changes")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish these changes" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Earlier changes by Claude/ }));
    expect(screen.getByRole("button", { name: "Undo: Meta description" })).toBeInTheDocument();
  });

  it("holds Publish from the moment a result arrives until the list shows that run's changes", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    await renderPanel(makeSitePage({ seo_description: NEW_TEXT }));
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeEnabled();

    // A run started in Claude has finished; its changes are still on their way to this list.
    const now = new Date().toISOString();
    fetchVisibilityCheck.mockResolvedValue({ requestedAt: now, answeredAt: now, report: makeReport({ changes: [] }), waiting: false, pickedUpAt: now });
    let arrive: (edits: DraftEdit[]) => void = () => undefined;
    fetchDraftEdits.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
    await act(async () => { window.dispatchEvent(new Event("focus")); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(toast.success).toHaveBeenCalledWith("Claude's result has arrived.");
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeDisabled();

    await act(async () => {
      arrive([edit(), edit({ id: "e2", target: "section:s-about.label", before: "Nosotros", after: "Quiénes somos" })]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByText("Quiénes somos: heading")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeEnabled();
  });

  it("cannot be published twice at once", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    await renderPanel(makeSitePage({ seo_description: NEW_TEXT }), true);
    expect(screen.getByRole("button", { name: "Publishing…" })).toBeDisabled();
  });

  it("writes every change an answer only suggests with one button, then offers Publish", async () => {
    storeReport("page-1", makeReport());
    const { updatePage } = await renderPanel();
    expect(screen.getByText("Suggested changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply all" }));
    expect(updatePage).toHaveBeenCalledWith({ home_seo_title: "Estudio Ritmo: clases de salsa y bachata en Valencia" });
    expect(updatePage).toHaveBeenCalledWith({ og_title: "La escuela de salsa de Valencia" });
    // A visible heading an older answer proposed is never offered.
    expect(screen.queryByText("La escuela")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeInTheDocument();

    // Reopening the group keeps the button, until the website has been published.
    cleanup();
    await renderPanel();
    expect(screen.getByRole("button", { name: "Publish these changes" })).toBeInTheDocument();
    cleanup();
    fetchLastPublishedAt.mockResolvedValue(new Date(Date.now() + 1000).toISOString());
    await renderPanel();
    expect(screen.queryByRole("button", { name: "Publish these changes" })).not.toBeInTheDocument();
  });

  it("writes all suggestions as one step of the editor's Undo", async () => {
    storeReport("page-1", makeReport());
    const { updatePage } = await renderPanel();
    const gestures: (object | null)[] = [];
    updatePage.mockImplementation(() => { gestures.push(activeUndoGesture()); });
    fireEvent.click(screen.getByRole("button", { name: "Apply all" }));
    expect(gestures).toHaveLength(2);
    expect(gestures[0]).not.toBeNull();
    expect(gestures[1]).toBe(gestures[0]);
  });

  it("suggests nothing from an answer about another site", async () => {
    storeReport("page-1", makeReport({ site: "https://otraescuela.example" }));
    await renderPanel();
    expect(screen.queryByText("Suggested changes")).not.toBeInTheDocument();
    expect(screen.queryByText("How people find you")).not.toBeInTheDocument();
  });
});

describe("ImproveSeoPanel — the result", () => {
  it("says in plain words where the site is found, and what only the owner can add", async () => {
    const site = "https://www.estudioritmo.example/";
    storeReport("page-1", makeReport({
      queries: [
        { query: "clases de salsa Valencia", google: { results: ["https://otraescuela.example/", site] }, chat_gpt: { answered: true, cited: [site] }, claude: { answered: false, cited: [] } },
        { query: "clases de bachata Valencia", google: { results: ["https://otraescuela.example/"] }, chat_gpt: { answered: true, cited: [] } },
      ],
    }));
    const { onChecked } = await renderPanel();
    expect(onChecked).toHaveBeenLastCalledWith("2026-12-06");
    expect(screen.getByText("On Google's first page").closest("div")).toHaveTextContent("1 of 2 searches");
    expect(screen.getByText("In ChatGPT's answers").closest("div")).toHaveTextContent("1 of 2 searches");
    expect(screen.queryByText("In Claude's answers")).not.toBeInTheDocument();
    expect(screen.getByText("Google: position 2 · ChatGPT: yes · Claude: no answer")).toBeInTheDocument();
    expect(screen.getByText("Google: not found · ChatGPT: no")).toBeInTheDocument();
    const mine = screen.getByText("Only you can add this").parentElement as HTMLElement;
    expect(within(mine).getByText("Completar la ficha en el directorio")).toBeInTheDocument();
  });

  it("keeps the score, who ranks above the website and the page checks under Details", async () => {
    storeReport("page-1", makeReport({ google_location: "Valencia,Spain" }));
    await renderPanel();
    expect(screen.queryByText("Visibility score")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Details/ }));
    expect(screen.getByText("Visibility score")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("Google was searched from Valencia,Spain.")).toBeInTheDocument();
    expect(screen.getByText("otraescuela.example").closest("li")).toHaveTextContent("2 results, best position 1");
    expect(screen.getByText("precios")).toBeInTheDocument();
    expect(screen.getByText("2 pages have fewer than 120 words")).toBeInTheDocument();
  });

  it("checks the pages before there is any result, and shows no score then", async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^Details/ }));
    expect(screen.getByText("Checks on your pages")).toBeInTheDocument();
    expect(screen.queryByText("Visibility score")).not.toBeInTheDocument();
    expect(screen.queryByText("Who shows up for these searches")).not.toBeInTheDocument();
  });
});
