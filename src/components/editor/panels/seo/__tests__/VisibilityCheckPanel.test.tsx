/**
 * VisibilityCheckPanel tests: the editor's own findings, the prompt that is copied, reading an
 * answer back, the computed result, and applying proposed changes. The fixtures are a made-up
 * dance school and a made-up answer (src/lib/editor/seo/__tests__/fixtures.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { toast } from "sonner";
import { VisibilityCheckPanel } from "../VisibilityCheckPanel";
import { useVisibilityReport } from "@/hooks/editor/use-visibility-report";
import { loadStoredQueries, loadStoredReport, storeReport } from "@/lib/editor/seo/visibility-storage";
import { asAnswer, makeReport, makeSitePage } from "@/lib/editor/seo/__tests__/fixtures";
import type { StoredCheck } from "@/lib/editor/seo/visibility-connector";
import type { StoredProposal } from "@/lib/editor/seo/search-setup";
import type * as SearchSetupModule from "@/lib/editor/seo/search-setup";
import type * as DraftEditsModule from "@/lib/editor/seo/draft-edits";
import type { DraftEdit } from "@/lib/editor/seo/draft-edits";
import { useAuthStore } from "@/store/auth-store";
import { ANSWER_POLL_MS } from "@/hooks/editor/use-visibility-connector";
import { PROPOSAL_POLL_MS } from "@/hooks/editor/use-search-setup-proposal";
import type { Page } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// The Claude connector's server calls: nothing is stored unless a test says so.
const { fetchVisibilityCheck, requestVisibilityCheck, isConnectorAvailable } = vi.hoisted(() => ({
  fetchVisibilityCheck: vi.fn<(pageId: string) => Promise<StoredCheck | null>>(),
  requestVisibilityCheck: vi.fn<(pageId: string, site: string, prompt: string, requestId: string) => Promise<void>>(),
  isConnectorAvailable: vi.fn<() => Promise<boolean>>(),
}));
vi.mock("@/lib/editor/seo/visibility-connector", () => ({
  fetchVisibilityCheck,
  requestVisibilityCheck,
  isConnectorAvailable,
  connectorUrl: () => "https://editor.example/mcp",
}));

// The search setup proposal Claude stores: none unless a test says so.
const { fetchSearchSetupProposal, removeSearchSetupProposal } = vi.hoisted(() => ({
  fetchSearchSetupProposal: vi.fn<(pageId: string) => Promise<StoredProposal | null>>(),
  removeSearchSetupProposal: vi.fn<(pageId: string, proposedAt: string) => Promise<boolean>>(),
}));
vi.mock("@/lib/editor/seo/search-setup", async (importOriginal) => ({
  ...(await importOriginal<typeof SearchSetupModule>()),
  fetchSearchSetupProposal,
  removeSearchSetupProposal,
}));

// Claude's draft edits (connector edit_draft): none unless a test says so.
const { fetchDraftEdits, markDraftEditUndone } = vi.hoisted(() => ({
  fetchDraftEdits: vi.fn<(pageId: string) => Promise<DraftEdit[]>>(async () => []),
  markDraftEditUndone: vi.fn<(id: string, userId: string) => Promise<void>>(async () => undefined),
}));
vi.mock("@/lib/editor/seo/draft-edits", async (importOriginal) => ({
  ...(await importOriginal<typeof DraftEditsModule>()),
  fetchDraftEdits,
  markDraftEditUndone,
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

function renderPanel(page: Page = makeSitePage()) {
  const updatePage = vi.fn();
  const updateSection = vi.fn();
  const onChecked = vi.fn();
  const restoreDraftFields = vi.fn((edits: { target: string; value: string; expected?: string }[]) => edits.map(() => true));
  const { unmount } = render(<VisibilityCheckPanel page={page} updatePage={updatePage} updateSection={updateSection} restoreDraftFields={restoreDraftFields} onChecked={onChecked} />);
  return { updatePage, updateSection, onChecked, restoreDraftFields, unmount };
}

function readAnswer(text: string) {
  fireEvent.change(screen.getByLabelText("Claude's answer"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Read the answer" }));
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  fetchVisibilityCheck.mockResolvedValue(null);
  requestVisibilityCheck.mockResolvedValue(undefined);
  isConnectorAvailable.mockResolvedValue(true);
  fetchSearchSetupProposal.mockResolvedValue(null);
  removeSearchSetupProposal.mockResolvedValue(true);
});

describe("VisibilityCheckPanel — what the editor checks", () => {
  it("lists what is not met, with what to do, and how many checks passed", () => {
    renderPanel();
    expect(screen.getByText("The home page title names the business")).toBeInTheDocument();
    expect(screen.getByText("The home page headline is also its title tag: put the business name in it")).toBeInTheDocument();
    expect(screen.getByText("2 pages have fewer than 120 words")).toBeInTheDocument();
    expect(screen.getByText("1 image has no alt text")).toBeInTheDocument();
    expect(screen.queryByText("The site address is set")).not.toBeInTheDocument();
    expect(screen.getByText("7 of 11 checks passed.")).toBeInTheDocument();
  });

  it("shows no list when everything passes", () => {
    const page = makeSitePage({ title: "Estudio Ritmo" });
    page.sections = [];
    renderPanel(page);
    expect(screen.queryByText("The home page title names the business")).not.toBeInTheDocument();
  });
});

describe("VisibilityCheckPanel — the prompt", () => {
  it("suggests the searches and says what they cost", () => {
    renderPanel();
    expect(screen.getByLabelText("Searches")).toHaveValue(
      "Estudio Ritmo Valencia\nclases de salsa Valencia\nclases de bachata Valencia\nacademia de baile Valencia",
    );
    expect(screen.getByText(/^5 searches and 1 page read: about 4 cents of Seltz credit\./)).toBeInTheDocument();
    // Google (20 results) and ChatGPT for each of the 4 searches: 3.2 cents, rounded up.
    expect(screen.getByText(/Google and ChatGPT for all 4 searches: about 4 cents of DataForSEO credit in total\./)).toBeInTheDocument();
  });

  it("asks Google and ChatGPT from the site language's country, or the one the owner picks", () => {
    renderPanel();
    expect(screen.getByLabelText("Country for the searches")).toHaveTextContent("Spain");
    const prompt = () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy the prompt for Claude" }));
      return writeText.mock.calls.at(-1)?.[0] ?? "";
    };
    expect(prompt()).toContain("- Country for the searches: Spain (ES)");
    // A choice made earlier for this page is kept in this browser.
    localStorage.setItem("editor:visibility:page-1:country", "GB");
    cleanup();
    renderPanel();
    expect(screen.getByLabelText("Country for the searches")).toHaveTextContent("United Kingdom");
    expect(prompt()).toContain("- Country for the searches: United Kingdom (GB)");
  });

  it("shows Google, the AI Overview, ChatGPT and Claude for each search when the answer has them", () => {
    renderPanel();
    const report = makeReport();
    report.queries = [{
      query: "clases de salsa Valencia",
      results: ["https://otraescuela.example/"],
      about_us: [],
      google: { results: ["https://otraescuela.example/", "https://www.estudioritmo.example/clases"], ai_overview: { shown: false, cited: [] } },
      chat_gpt: { answered: true, cited: ["https://www.estudioritmo.example/"] },
      claude: { answered: true, cited: ["https://bailes.example/"] },
    }];
    readAnswer(asAnswer(report));
    expect(screen.getByText("Google: position 2")).toBeInTheDocument();
    const rows = (source: string) => screen.getByText(source).closest("li")?.textContent;
    expect(rows("Google AI Overview")).toBe("Google AI Overviewnot shown");
    expect(rows("ChatGPT")).toBe("ChatGPTcites you");
    expect(rows("Claude")).toBe("Claudedoes not cite you");
    expect(rows("AI agents' index (Seltz)")).toBe("AI agents' index (Seltz)not in the first 1");
    expect(screen.getByText("Google ranking")).toBeInTheDocument();
    expect(screen.getByText("Cited by AI answers")).toBeInTheDocument();
  });

  it("names where Google was searched from, and shows an AI row even without Google results", () => {
    renderPanel();
    const report = makeReport({ google_location: "Valencia,Valencian Community,Spain" });
    report.queries = [{ query: "clases de salsa Valencia", results: [], about_us: [], claude: { answered: true, cited: ["https://www.estudioritmo.example/"] } }];
    readAnswer(asAnswer(report));
    expect(screen.getByText("Google was searched from Valencia,Valencian Community,Spain.")).toBeInTheDocument();
    expect(screen.getByText("Claude").closest("li")?.textContent).toBe("Claudecites you");
  });

  it("says Google returned no results instead of 'not in the first 0'", () => {
    renderPanel();
    const report = makeReport();
    report.queries = [{ query: "clases de salsa Valencia", results: [], about_us: [], google: { results: [] } }];
    readAnswer(asAnswer(report));
    expect(screen.getByText("Google: no results")).toBeInTheDocument();
    expect(screen.queryByText(/not in the first 0/)).not.toBeInTheDocument();
  });

  it("copies a prompt that names the calls for the searches listed", async () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("Searches"), { target: { value: "clases de salsa Valencia\nclases de kizomba" } });
    expect(screen.getByText(/^3 searches and 1 page read: about 3 cents/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt for Claude" }));
    await act(async () => { await Promise.resolve(); });

    expect(writeText).toHaveBeenCalledTimes(1);
    const prompt = writeText.mock.calls[0]?.[0] ?? "";
    expect(prompt).toContain("3 `search` calls and 1 `fetch` call with 1 URL");
    expect(prompt).toContain("   1. clases de salsa Valencia\n   2. clases de kizomba");
    // Only the two searches typed: no third line, and none of the suggested ones.
    expect(prompt).not.toContain("   3. ");
    expect(prompt).not.toContain("academia de baile Valencia");
    expect(toast.success).toHaveBeenCalledWith("Prompt copied. Paste it into Claude.");
  });

  it("keeps an edited list for this page, and forgets it when the suggested list is typed back", () => {
    renderPanel();
    const box = screen.getByLabelText("Searches");
    fireEvent.change(box, { target: { value: "clases de kizomba" } });
    expect(loadStoredQueries("page-1")).toBe("clases de kizomba");

    fireEvent.change(box, {
      target: { value: "Estudio Ritmo Valencia\nclases de salsa Valencia\nclases de bachata Valencia\nacademia de baile Valencia" },
    });
    expect(loadStoredQueries("page-1")).toBeNull();
  });

  it("names a search too long for an answer, and runs nothing until it is shortened", async () => {
    renderPanel();
    await act(async () => { await Promise.resolve(); });
    const long = "salsa ".repeat(60).trim();
    fireEvent.change(screen.getByLabelText("Searches"), { target: { value: `Estudio Ritmo Valencia\n${long}` } });
    expect(screen.getByText("Line 2 is longer than 300 characters. Shorten it to run the check.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the prompt for Claude" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send to Claude" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Searches"), { target: { value: "Estudio Ritmo Valencia\nclases de salsa Valencia" } });
    expect(screen.queryByText(/is longer than 300 characters/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the prompt for Claude" })).toBeEnabled();
  });

  it("lets the list be emptied, and then cannot copy", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("Searches"), { target: { value: "" } });
    expect(screen.getByLabelText("Searches")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Copy the prompt for Claude" })).toBeDisabled();
  });

  it("says the clipboard failed instead of pretending", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt for Claude" }));
    await act(async () => { await Promise.resolve(); });
    expect(toast.error).toHaveBeenCalledWith("Couldn't copy to the clipboard");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("asks for the site address before anything can be copied", () => {
    renderPanel(makeSitePage({ canonical_url: undefined }));
    expect(screen.getByText(/^Set the site address first/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the prompt for Claude" })).toBeDisabled();
  });
});

describe("VisibilityCheckPanel — through the Claude connector", () => {
  const SITE = "https://www.estudioritmo.example";
  const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

  it("sends the check for Claude to pick up and says what to tell Claude", async () => {
    fetchVisibilityCheck.mockResolvedValue(null);
    renderPanel();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Send to Claude" }));
    await settle();

    expect(requestVisibilityCheck).toHaveBeenCalledTimes(1);
    const [pageId, site, prompt] = requestVisibilityCheck.mock.calls[0] ?? [];
    expect([pageId, site]).toEqual(["page-1", SITE]);
    // The connector variant of the same prompt: Claude hands the answer in itself.
    expect(prompt).toContain("5 `search` calls and 1 `fetch` call with 1 URL");
    expect(prompt).toContain('Call the `submit_visibility_report` tool with `page_id` "page-1"');
    // The id stored with the check is the one Claude is told to hand back.
    const checkId = requestVisibilityCheck.mock.calls[0]?.[3] ?? "";
    expect(checkId).toMatch(/^[0-9a-f-]{36}$/);
    expect(prompt).toContain(`\`check_id\` "${checkId}"`);

    // Storing a check does not start Claude: the panel says so and hands over the sentence.
    expect(screen.getByText("Now ask Claude to run it")).toBeInTheDocument();
    expect(screen.getByText("Run the visibility check for estudioritmo.example")).toBeInTheDocument();
    const sentence = encodeURIComponent("Run the visibility check for estudioritmo.example");
    // The desktop app first (where the person's connectors are), the browser as the fallback.
    const app = screen.getByRole("link", { name: "Open in the Claude app" });
    expect(app).toHaveAttribute("href", `claude://claude.ai/new?q=${sentence}`);
    expect(app).not.toHaveAttribute("target");
    const web = screen.getByRole("link", { name: "No Claude app? Open claude.ai in the browser" });
    expect(web).toHaveAttribute("href", `https://claude.ai/new?q=${sentence}`);
    expect(web).toHaveAttribute("target", "_blank");
    fireEvent.click(app);
    expect(writeText).toHaveBeenLastCalledWith("Run the visibility check for estudioritmo.example");
    fireEvent.click(screen.getByRole("button", { name: "Copy the sentence" }));
    expect(writeText).toHaveBeenLastCalledWith("Run the visibility check for estudioritmo.example");
    expect(screen.getByRole("button", { name: "Send to Claude" })).toBeDisabled();
  });

  it("says Claude is running the check once Claude has picked it up", async () => {
    fetchVisibilityCheck.mockResolvedValue({
      requestedAt: "2026-12-07T09:00:00Z", answeredAt: null, report: null, waiting: true, pickedUpAt: "2026-12-07T09:02:00Z",
    });
    renderPanel();
    await settle();
    expect(screen.getByText("Claude is running the check")).toBeInTheDocument();
    expect(screen.getByText(/^Claude picked it up at /)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in the Claude app" })).not.toBeInTheDocument();
  });

  it("shows Claude's answer by itself when it arrives", async () => {
    vi.useFakeTimers();
    try {
      renderPanel();
      await settle();
      fireEvent.click(screen.getByRole("button", { name: "Send to Claude" }));
      await settle();
      expect(screen.queryByText("Result")).not.toBeInTheDocument();

      fetchVisibilityCheck.mockResolvedValue({
        requestedAt: "2026-12-07T09:00:00Z", answeredAt: "2026-12-07T09:04:00Z", report: makeReport(), waiting: false, pickedUpAt: null,
      });
      await act(async () => { await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS); });

      expect(screen.getByText("Result")).toBeInTheDocument();
      expect(screen.getByText("48")).toBeInTheDocument();
      expect(screen.queryByText("Now ask Claude to run it")).not.toBeInTheDocument();
      expect(toast.success).toHaveBeenCalledWith("Claude's result has arrived.");
      expect(loadStoredReport("page-1")).toEqual(makeReport());
    } finally {
      vi.useRealTimers();
    }
  });

  it("picks up an answer that arrived while the editor was closed", async () => {
    fetchVisibilityCheck.mockResolvedValue({
      requestedAt: "2026-12-07T09:00:00Z", answeredAt: "2026-12-07T09:04:00Z", report: makeReport(), waiting: false, pickedUpAt: null,
    });
    renderPanel();
    await settle();
    expect(screen.getByText("Result")).toBeInTheDocument();
    expect(screen.queryByText("Now ask Claude to run it")).not.toBeInTheDocument();
  });

  it("says so when the check could not be sent", async () => {
    requestVisibilityCheck.mockRejectedValue(new Error("offline"));
    renderPanel();
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Send to Claude" }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("The check could not be sent. Try again.");
    expect(screen.queryByText("Now ask Claude to run it")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to Claude" })).toBeEnabled();
  });

  it("stops waiting on request and lets the check be sent again", async () => {
    fetchVisibilityCheck.mockResolvedValue({ requestedAt: "2026-12-07T09:00:00Z", answeredAt: null, report: null, waiting: true, pickedUpAt: null });
    renderPanel();
    await settle();
    // A check from an earlier visit is still open: the panel resumes waiting for it.
    expect(screen.getByText("Now ask Claude to run it")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
    expect(screen.queryByText("Now ask Claude to run it")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to Claude" })).toBeEnabled();
  });

  it("offers only copy and paste where the editor does not serve the connector", async () => {
    isConnectorAvailable.mockResolvedValue(false);
    renderPanel();
    await settle();
    expect(screen.queryByRole("button", { name: "Send to Claude" })).not.toBeInTheDocument();
    expect(screen.queryByText(/add a custom connector/)).not.toBeInTheDocument();
    expect(screen.queryByText("Or by copy and paste")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the prompt for Claude" })).toBeEnabled();
  });

  it("cannot send before the site has an address, and tells where to add the connector", async () => {
    renderPanel(makeSitePage({ canonical_url: undefined }));
    await settle();
    expect(screen.getByRole("button", { name: "Send to Claude" })).toBeDisabled();
    expect(screen.getByText("First time? In Claude, add a custom connector with this address: https://editor.example/mcp")).toBeInTheDocument();
  });
});

describe("VisibilityCheckPanel — reading the answer", () => {
  it("cannot read an empty box", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Read the answer" })).toBeDisabled();
  });

  it("explains text that holds no result, and shows none", () => {
    renderPanel();
    readAnswer("No he podido buscar.");
    expect(screen.getByText(/^There is no result block in this text\./)).toBeInTheDocument();
    expect(screen.queryByText("Result")).not.toBeInTheDocument();
    expect(loadStoredReport("page-1")).toBeNull();
  });

  it("names the fields of a result in the wrong shape", () => {
    renderPanel();
    readAnswer(JSON.stringify({ ...makeReport(), queries: "none" }));
    expect(screen.getByText(/^This is not a visibility result: queries: /)).toBeInTheDocument();
  });

  it("clears the error once the text changes", () => {
    renderPanel();
    readAnswer("nada");
    fireEvent.change(screen.getByLabelText("Claude's answer"), { target: { value: "nada más" } });
    expect(screen.queryByText(/^There is no result block/)).not.toBeInTheDocument();
  });

  it("shows the computed result and keeps it for this page", () => {
    renderPanel();
    readAnswer(asAnswer(makeReport()));

    expect(screen.getByText("48")).toBeInTheDocument();
    expect(screen.getByText("In the index")).toBeInTheDocument();
    expect(screen.getByText("5/10")).toBeInTheDocument();
    expect(screen.getByText(/^Checked 2026-12-06 in the Seltz index\./)).toBeInTheDocument();
    expect(screen.getByText("La escuela aparece por su nombre, pero no por lo que enseña.")).toBeInTheDocument();

    expect(screen.getByText("Position 2")).toBeInTheDocument();
    expect(screen.getByText("Not in the first 3")).toBeInTheDocument();
    expect(screen.getByText("Other sites about you: directorio.example (3)")).toBeInTheDocument();
    expect(screen.getByText("otraescuela.example")).toBeInTheDocument();
    expect(screen.getAllByText("2 results, best position 1")).toHaveLength(1);
    expect(screen.getByText("1 result, position 2")).toBeInTheDocument();
    expect(screen.getByText("precios")).toBeInTheDocument();
    expect(screen.getByText(/crawlers that collect text to train AI models \(GPTBot, ClaudeBot\)/)).toBeInTheDocument();

    expect(screen.getByLabelText("Claude's answer")).toHaveValue("");
    expect(loadStoredReport("page-1")).toEqual(makeReport());
  });

  it("warns when none of the site's pages are in the index", () => {
    renderPanel();
    readAnswer(asAnswer(makeReport({ index: { results: [] } })));
    expect(screen.getByText(/^None of the site's pages are in this index\./)).toBeInTheDocument();
  });

  it("says so when the home page could not be loaded, and only then", () => {
    renderPanel();
    readAnswer(asAnswer(makeReport()));
    expect(screen.queryByText(/^The home page could not be loaded during the check\./)).not.toBeInTheDocument();
    readAnswer(asAnswer(makeReport({ agent_view: { fetched: false, words: 0, missing: [] } })));
    expect(screen.getByText("The home page could not be loaded during the check. Make sure the site is published and can be reached.")).toBeInTheDocument();
  });

  it("raises blocked search and answer crawlers as a fault", () => {
    renderPanel();
    readAnswer(asAnswer(makeReport({ crawlers: { checked: true, blocked: ["OAI-SearchBot"] } })));
    expect(screen.getByText("The site's robots.txt blocks search and answer crawlers")).toBeInTheDocument();
    expect(screen.getByText(/^OAI-SearchBot: /)).toBeInTheDocument();
  });

  it("removes the result when asked", () => {
    storeReport("page-1", makeReport());
    renderPanel();
    expect(screen.getByText("Result")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove this result" }));
    expect(screen.queryByText("Result")).not.toBeInTheDocument();
    expect(loadStoredReport("page-1")).toBeNull();
  });

  it("tells the tab the date of the page's answer, and when there is none", () => {
    const { onChecked } = renderPanel();
    expect(onChecked).toHaveBeenLastCalledWith(null);
    readAnswer(asAnswer(makeReport()));
    expect(onChecked).toHaveBeenLastCalledWith("2026-12-06");
    fireEvent.click(screen.getByRole("button", { name: "Remove this result" }));
    expect(onChecked).toHaveBeenLastCalledWith(null);
  });
});

describe("VisibilityCheckPanel — proposed changes", () => {
  it("shows the current text, the proposed text and the reason, and applies on request", () => {
    storeReport("page-1", makeReport());
    const { updatePage, updateSection } = renderPanel();

    expect(screen.getByText("Home page headline")).toBeInTheDocument();
    expect(screen.getByText("Clases de salsa y bachata en Valencia")).toHaveClass("line-through");
    expect(screen.getByText("Estudio Ritmo: clases de salsa y bachata en Valencia")).toBeInTheDocument();
    expect(screen.getByText("El título no nombra la escuela.")).toBeInTheDocument();
    expect(screen.getByText("Heading of “Quiénes somos”")).toBeInTheDocument();

    const [applyHeadline, applyHeading] = screen.getAllByRole("button", { name: "Apply" });
    fireEvent.click(applyHeadline as HTMLElement);
    expect(updatePage).toHaveBeenCalledWith({ title: "Estudio Ritmo: clases de salsa y bachata en Valencia" });
    fireEvent.click(applyHeading as HTMLElement);
    expect(updateSection).toHaveBeenCalledWith("s-about", { label: "La escuela" });
    expect(toast.success).toHaveBeenCalledWith("Change applied. Save and publish to put it on the site.");
  });

  it("marks a change the page already carries as applied", () => {
    storeReport("page-1", makeReport());
    renderPanel(makeSitePage({ title: "Estudio Ritmo: clases de salsa y bachata en Valencia" }));
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Apply" })).toHaveLength(1);
  });

  it("keeps advice it cannot carry out as a step to do by hand", () => {
    storeReport("page-1", makeReport());
    renderPanel();
    expect(screen.getByText("Completar la ficha en el directorio")).toBeInTheDocument();
    expect(screen.getByText("To do by hand")).toBeInTheDocument();
  });

  it("says why a change cannot be applied, and offers no button for it", () => {
    storeReport(
      "page-1",
      makeReport({
        changes: [
          { target: "page.seo_description", value: "a".repeat(161), reason: "" },
          { target: "page.custom_css", value: "body{}", reason: "" },
          { target: "section:gone.label", value: "x", reason: "" },
        ],
      }),
    );
    renderPanel();
    expect(screen.getByText("Its text is over the 160 character limit")).toBeInTheDocument();
    expect(screen.getByText("It names a field the editor does not change this way")).toBeInTheDocument();
    expect(screen.getByText("Its section is no longer on the page")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
  });

  it("will not apply an answer that was made for another site", () => {
    storeReport("page-1", makeReport({ site: "https://otraescuela.example" }));
    const { updatePage } = renderPanel();
    expect(screen.getByRole("alert")).toHaveTextContent("This answer is for another site (https://otraescuela.example)");
    for (const button of screen.getAllByRole("button", { name: "Apply" })) expect(button).toBeDisabled();
    expect(updatePage).not.toHaveBeenCalled();
  });

  it("says so when the answer proposes nothing", () => {
    storeReport("page-1", makeReport({ changes: [] }));
    renderPanel();
    expect(screen.getByText("The answer proposes no changes.")).toBeInTheDocument();
  });
});

describe("VisibilityCheckPanel — search setup", () => {
  const proposal = (overrides: Partial<StoredProposal["proposal"]> = {}): StoredProposal => ({
    proposedAt: "2026-12-09T10:00:00Z",
    proposal: {
      schema: "sdc-search-setup/1",
      seo_title: { value: "Estudio Ritmo", reason: "Es el nombre del negocio." },
      seo_keywords: { value: "clases de bachata Valencia, salsa para principiantes Valencia", reason: "Más formas de buscar." },
      summary: "El nombre del sitio debe ser el del negocio.",
      ...overrides,
    },
  });

  it("shows the fields the searches come from and what is wrong with them", async () => {
    const page = makeSitePage({ focus_keyword: "clases de salsa Estudio Ritmo", seo_keywords: "" });
    renderPanel(page);
    expect(screen.getByText("Search setup")).toBeInTheDocument();
    expect(screen.getByText("Estudio Ritmo · Clases de baile en Valencia")).toBeInTheDocument();
    expect(screen.getByText("clases de salsa Estudio Ritmo")).toBeInTheDocument();
    expect(screen.getByText("(empty)")).toBeInTheDocument();
    expect(screen.getByText(/The focus keyword contains the business name/)).toBeInTheDocument();
    expect(screen.getByText(/There are no other search phrases/)).toBeInTheDocument();
    expect(screen.getByText(/The site name is not the business name/)).toBeInTheDocument();
    expect(await screen.findByText("Review the search setup for estudioritmo.example")).toBeInTheDocument();
  });

  it("names a site without an address or slug by its id, so the sentence always names a website", async () => {
    const page = makeSitePage({ canonical_url: "", slug: "" });
    renderPanel(page);
    expect(await screen.findByText(`Review the search setup for ${page.id}`)).toBeInTheDocument();
  });

  it("asks Claude for the review only where the editor serves the connector", async () => {
    isConnectorAvailable.mockResolvedValue(false);
    renderPanel();
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText("Ask Claude to review it, for free")).not.toBeInTheDocument();
  });

  it("shows Claude's proposal with an Apply button per field", async () => {
    fetchSearchSetupProposal.mockResolvedValue(proposal());
    const { updatePage } = renderPanel();
    expect(await screen.findByText("Claude's proposal")).toBeInTheDocument();
    expect(screen.getByText("El nombre del sitio debe ser el del negocio.")).toBeInTheDocument();
    expect(screen.getByText("Más formas de buscar.")).toBeInTheDocument();
    const applyButtons = screen.getAllByRole("button", { name: "Apply" });
    expect(applyButtons).toHaveLength(2);
    fireEvent.click(applyButtons[0]!);
    expect(updatePage).toHaveBeenCalledWith({ seo_title: "Estudio Ritmo" });
    fireEvent.click(applyButtons[1]!);
    expect(updatePage).toHaveBeenCalledWith({ seo_keywords: "clases de bachata Valencia, salsa para principiantes Valencia" });
  });

  it("reads the proposal again when the person comes back to the editor, and removes it on request", async () => {
    renderPanel();
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText("Claude's proposal")).not.toBeInTheDocument();
    fetchSearchSetupProposal.mockResolvedValue(proposal({ seo_title: undefined, seo_keywords: undefined }));
    await act(async () => { window.dispatchEvent(new Event("focus")); await Promise.resolve(); });
    expect(await screen.findByText("Claude found nothing to change.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove this proposal" }));
    expect(removeSearchSetupProposal).toHaveBeenCalledWith(makeSitePage().id, "2026-12-09T10:00:00Z");
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText("Claude's proposal")).not.toBeInTheDocument();
  });

  it("shows a newer proposal instead of removing it when the one on screen was replaced", async () => {
    fetchSearchSetupProposal.mockResolvedValue(proposal());
    renderPanel();
    expect(await screen.findByText("Claude's proposal")).toBeInTheDocument();
    removeSearchSetupProposal.mockResolvedValue(false);
    fetchSearchSetupProposal.mockResolvedValue({ ...proposal({ summary: "Una propuesta más nueva." }), proposedAt: "2026-12-09T11:00:00Z" });
    fireEvent.click(screen.getByRole("button", { name: "Remove this proposal" }));
    expect(await screen.findByText("Una propuesta más nueva.")).toBeInTheDocument();
  });

  it("says when a hand-edited search list overrides the setup, and goes back to it on request", () => {
    renderPanel();
    expect(screen.queryByText("You edited this list by hand")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Searches"), { target: { value: "clases de kizomba" } });
    expect(screen.getByText("You edited this list by hand")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use the searches from the search setup" }));
    expect(screen.getByLabelText("Searches")).toHaveValue(
      "Estudio Ritmo Valencia\nclases de salsa Valencia\nclases de bachata Valencia\nacademia de baile Valencia",
    );
    expect(screen.queryByText("You edited this list by hand")).not.toBeInTheDocument();
  });

  it("looks for the proposal every few seconds once the sentence is copied", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderPanel();
      fireEvent.click(await screen.findByRole("button", { name: "Copy the review sentence" }));
      expect(writeText).toHaveBeenCalledWith("Review the search setup for estudioritmo.example");
      expect(screen.getByText("Waiting for Claude's proposal…")).toBeInTheDocument();
      fetchSearchSetupProposal.mockResolvedValue(proposal());
      await act(async () => { await vi.advanceTimersByTimeAsync(PROPOSAL_POLL_MS); });
      expect(screen.getByText("Claude's proposal")).toBeInTheDocument();
      expect(screen.queryByText("Waiting for Claude's proposal…")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useVisibilityReport", () => {
  it("follows the page: another page never shows this page's answer", () => {
    storeReport("page-b", makeReport({ summary: "B" }));
    const { result, rerender } = renderHook(({ id }) => useVisibilityReport(id), { initialProps: { id: "page-a" } });
    expect(result.current[0]).toBeNull();

    act(() => { result.current[1](makeReport({ summary: "A" })); });
    expect(result.current[0]?.summary).toBe("A");

    rerender({ id: "page-b" });
    expect(result.current[0]?.summary).toBe("B");

    rerender({ id: "page-a" });
    expect(result.current[0]?.summary).toBe("A");
  });

  it("drops a stored answer that is no longer a valid result", () => {
    localStorage.setItem("editor:visibility:page-a:report", JSON.stringify({ schema: "sdc-visibility/0" }));
    const { result } = renderHook(() => useVisibilityReport("page-a"));
    expect(result.current[0]).toBeNull();
  });
});

describe("Changed by Claude", () => {
  const edit = (overrides: Partial<DraftEdit> = {}): DraftEdit => ({
    id: "e1",
    batchId: "b1",
    target: "page.seo_description",
    before: "Old description",
    after: "Salsa classes in a made-up town.",
    reason: "Clearer descriptions",
    editedAt: "2026-12-09T10:00:00Z",
    undoneAt: null,
    ...overrides,
  });

  beforeEach(() => {
    fetchDraftEdits.mockReset().mockResolvedValue([]);
    markDraftEditUndone.mockReset().mockResolvedValue(undefined);
    useAuthStore.setState({ user: { id: "user-1" } } as never);
  });

  it("shows nothing until Claude has changed something", async () => {
    renderPanel();
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText("Changed by Claude")).toBeNull();
  });

  it("lists each change with the old and new text and undoes it through the editor", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    const { restoreDraftFields } = renderPanel({ ...makeSitePage(), seo_description: "Salsa classes in a made-up town." });
    expect(await screen.findByText("Changed by Claude")).toBeTruthy();
    expect(screen.getByText("Claude's changes reach the website when you publish")).toBeTruthy();
    expect(screen.getByText("Clearer descriptions")).toBeTruthy();
    expect(screen.getByText("Old description")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    // The old value goes back only if the field still holds Claude's text at that moment.
    expect(restoreDraftFields).toHaveBeenCalledWith([
      { target: "page.seo_description", value: "Old description", expected: "Salsa classes in a made-up town." },
    ]);
    await act(async () => { await Promise.resolve(); });
    expect(markDraftEditUndone).toHaveBeenCalledWith("e1", "user-1");
  });

  it("shows an undone change as undone, and offers Undo again if the editor's own Undo brought it back", async () => {
    fetchDraftEdits.mockResolvedValue([edit({ undoneAt: "2026-12-09T11:00:00Z" })]);
    const { unmount } = renderPanel({ ...makeSitePage(), seo_description: "Old description" });
    expect(await screen.findByText("Undone")).toBeTruthy();
    unmount();
    renderPanel({ ...makeSitePage(), seo_description: "Salsa classes in a made-up town." });
    expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("never undoes a field someone changed again since", async () => {
    fetchDraftEdits.mockResolvedValue([edit()]);
    const { restoreDraftFields } = renderPanel({ ...makeSitePage(), seo_description: "Typed by hand afterwards" });
    expect(await screen.findByText("Changed again since, so it cannot be undone from here.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(restoreDraftFields).not.toHaveBeenCalled();
  });

  it("names section fields by their section", async () => {
    const page = makeSitePage();
    const section = (page.sections ?? [])[0];
    if (!section) throw new Error("fixture has no section");
    fetchDraftEdits.mockResolvedValue([edit({ target: `section:${section.id}.label`, before: "Old", after: section.label })]);
    renderPanel(page);
    expect(await screen.findByText(`${section.label}: heading`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear this list" })).toBeNull();
  });
});
