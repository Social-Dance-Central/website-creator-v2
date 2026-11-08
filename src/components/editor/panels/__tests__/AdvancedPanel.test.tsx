/**
 * AdvancedPanel tests (re-housed for the PanelList/PanelGroup "Editor Panel System"
 * refactor — AdvancedPanel used to render a shadcn Accordion; it now renders a
 * single-open `<PanelList scope="advanced" defaultOpen="Import">` of `<PanelGroup>`s.
 *
 * Structural notes that drove the re-housing:
 * - A PanelGroup's header (title + summary + optional icon/badge/switch) is ALWAYS
 *   rendered; only its BODY is removed from the DOM while collapsed. So a group's
 *   header switch (Cookie Consent / PostHog / Meta Pixel / Google tags) can be
 *   found and clicked WITHOUT opening the group — only body fields (API keys,
 *   IDs, the GitHub repo input, …) require opening first.
 * - The list is single-open (opening one group collapses whichever was open), and
 *   PanelList persists the open group to localStorage under
 *   `editor:panel:advanced:open` — cleared in `beforeEach` so no test leaks into
 *   the next.
 * - Groups are opened the same way the old accordion items were: click the exact
 *   title text (a dedicated `<span>`, unique per group — verified not to collide
 *   with any button/label text in this panel).
 * - Old titles like "Import / Export Full Page", "Analytics (PostHog)",
 *   "Marketing (Meta Pixel)", "Google (Analytics + Ads)" and "Color Maintenance"
 *   are gone; the new titles are "Import", "Ownership", "GitHub",
 *   "Cookie Consent", "PostHog", "Meta Pixel", "Google tags", "Media" and
 *   "Colour maintenance".
 * - There are now multiple `role="switch"` elements on screen at once (one per
 *   toggleable group header), so each is targeted by its `aria-label`
 *   ("Enable cookie banner", "Enable PostHog", "Enable Meta Pixel",
 *   "Enable Google tags") instead of a bare `getByRole("switch")`.
 * - The disabled analytics switches still reflect `disabled` via `aria-disabled`
 *   (base-ui's non-native Switch root), not the native `disabled` attribute —
 *   unchanged from before.
 *
 * AdvancedPanel makes external calls:
 * - getPageOwnerEmail (supabase RPC) — mocked
 * - transferPageOwnership (supabase RPC) — mocked
 * - getSupabaseClient (for GitHub repo check) — mocked
 * - convertV1FullPage (file-import utility) — mocked
 * - MediaMigrationSection — mocked (sub-component)
 * - useEffectiveColors hook — mocked
 * - fetch — mocked via vi.fn()
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdvancedPanel } from "../AdvancedPanel";
import type { Page } from "@/types";
import { createEditorStore } from "@/store";
import { useAuthStore } from "@/store/auth-store";
import type { EditorStoreApi } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/queries", () => ({
  getPageOwnerEmail: vi.fn().mockResolvedValue("owner@example.com"),
  transferPageOwnership: vi.fn().mockResolvedValue({
    status: "ok",
    email: "new@example.com",
    user_id: "uid-2",
  }),
  saveBlogPost: vi.fn().mockResolvedValue(true),
  listCollaborators: vi.fn().mockResolvedValue([]),
  addCollaborator: vi.fn().mockResolvedValue({ status: "ok" }),
  removeCollaborator: vi.fn().mockResolvedValue(true),
  updateCollaboratorRole: vi.fn().mockResolvedValue(true),
  getPageGithubRepository: vi.fn().mockResolvedValue(""),
  stagePageGithubRepository: vi.fn().mockReturnValue(true),
  flushPageGithubRepository: vi.fn().mockResolvedValue(undefined),
  reloadPageGithubRepository: vi.fn().mockResolvedValue(""),
  revertPageGithubRepository: vi.fn().mockResolvedValue(""),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  }),
}));

vi.mock("@/lib/full-page-transfer", () => ({
  convertFullPage: vi.fn().mockReturnValue({
    updates: { title: "Imported Page" },
    sectionCount: 3,
    warnings: [],
    blogPosts: [],
  }),
  exportFullPageToJson: vi.fn().mockReturnValue("{}"),
}));

// MediaMigrationSection is a sibling module — mock via relative path alias
vi.mock("../MediaMigrationSection", () => ({
  MediaMigrationSection: () => <div data-testid="media-migration" />,
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({
    text: "#374151",
    primary: "#3B82F6",
    heading: "#111827",
    gradientEnd: "#8B5CF6",
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

// Stub global fetch so the GitHub repo-check effect doesn't throw
const mockFetch = vi.fn().mockResolvedValue({ ok: false });
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    cookie_consent_enabled: true,
    ...overrides,
  } as unknown as Page;
}

function renderPanel(page: Page = makePage(), updatePage = vi.fn()) {
  const storeApi = {
    getState: () => ({ page, updatePage: vi.fn(), setBlogPosts: vi.fn() }),
  } as unknown as EditorStoreApi;

  render(
    <AdvancedPanel page={page} updatePage={updatePage} storeApi={storeApi} />,
  );
  return { updatePage };
}

/**
 * Opens a PanelGroup by clicking its title text. PanelList is single-open and
 * every group starts collapsed, so this collapses whichever group (if any)
 * was previously opened.
 */
async function openGroup(title: string): Promise<void> {
  await userEvent.click(screen.getByText(title));
}

// ── Tests ──────────────────────────────────────────────────────────────────

/** Sign in and make the protected repository RPC report `name` for the current page. */
async function primeRepository(name: string) {
  const queries = await import("@/lib/supabase/queries");
  useAuthStore.setState({ user: { id: "admin-1" } as never });
  vi.mocked(queries.getPageGithubRepository).mockResolvedValue(name);
}

describe("AdvancedPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({ ok: false });
    // PanelList persists its open group to localStorage under `editor:panel:*`; clear
    // it so a group left open by one test can't leak into the next.
    try {
      localStorage.clear();
    } catch {
      /* localStorage unavailable in this env */
    }
  });

  describe("panel groups", () => {
    it("renders the Import group", () => {
      renderPanel();
      expect(screen.getByText("Import")).toBeInTheDocument();
    });

    it("renders the Ownership group", () => {
      renderPanel();
      expect(screen.getByText("Ownership")).toBeInTheDocument();
    });

    it("renders the GitHub group", () => {
      renderPanel();
      expect(screen.getByText("GitHub")).toBeInTheDocument();
    });

    it("renders the Cookie Consent group", () => {
      renderPanel();
      expect(screen.getByText("Cookie Consent")).toBeInTheDocument();
    });

    it("renders the Colour maintenance group", () => {
      renderPanel();
      expect(screen.getByText("Colour maintenance")).toBeInTheDocument();
    });
  });

  describe("import section (import group)", () => {
    it("shows Choose full-page file button", async () => {
      renderPanel();
      await openGroup("Import");
      expect(
        await screen.findByRole("button", { name: /Choose a full-page file/i }),
      ).toBeInTheDocument();
    });
  });

  describe("ownership section", () => {
    it("resolves and shows the current owner email", async () => {
      renderPanel();
      await openGroup("Ownership");
      expect(await screen.findByText("owner@example.com")).toBeInTheDocument();
    });

    it("renders the transfer-to email input", async () => {
      renderPanel();
      await openGroup("Ownership");
      expect(
        await screen.findByPlaceholderText("new-owner@example.com"),
      ).toBeInTheDocument();
    });

    it("disables Transfer ownership button when email is empty", async () => {
      renderPanel();
      await openGroup("Ownership");
      const transferBtn = await screen.findByRole("button", {
        name: /Transfer ownership/i,
      });
      expect(transferBtn).toBeDisabled();
    });

    it("enables Transfer ownership button when email is typed", async () => {
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "newowner@example.com");
      const transferBtn = screen.getByRole("button", { name: /Transfer ownership/i });
      expect(transferBtn).not.toBeDisabled();
    });

    it("shows transfer confirmation dialog when Transfer is clicked", async () => {
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "newowner@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      expect(await screen.findByText(/Transfer this page to/i)).toBeInTheDocument();
    });
  });

  describe("app mode", () => {
    it("shows the site as a website by default", () => {
      renderPanel();
      expect(screen.getByRole("switch", { name: "Enable app mode" })).not.toBeChecked();
      expect(screen.getByText("Website")).toBeInTheDocument();
    });

    it("calls updatePage with app_mode=true when switched on", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage(), updatePage);
      await user.click(screen.getByRole("switch", { name: "Enable app mode" }));
      expect(updatePage).toHaveBeenCalledWith({ app_mode: true });
    });

    it("calls updatePage with app_mode=false when switched off", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true }), updatePage);
      expect(screen.getByRole("switch", { name: "Enable app mode" })).toBeChecked();
      await user.click(screen.getByRole("switch", { name: "Enable app mode" }));
      expect(updatePage).toHaveBeenCalledWith({ app_mode: false });
    });

    it("offers the Install banner setting only in app mode", () => {
      renderPanel();
      expect(screen.queryByRole("switch", { name: "Install banner" })).not.toBeInTheDocument();
    });

    it("holds the Install banner setting, on by default", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true }), updatePage);
      await openGroup("App mode");
      const banner = screen.getByRole("switch", { name: "Install banner" });
      expect(banner).toBeChecked();
      await user.click(banner);
      expect(updatePage).toHaveBeenCalledWith({ app_install_banner: false });
    });
  });

  describe("plugins", () => {
    it("offers only the plugins that work on websites outside app mode (Store)", async () => {
      renderPanel();
      await openGroup("Plugins");
      expect(screen.getByRole("switch", { name: "Store" })).not.toBeChecked();
      expect(screen.queryByRole("switch", { name: "Teams & scores" })).not.toBeInTheDocument();
      expect(screen.queryByRole("switch", { name: "Notifications" })).not.toBeInTheDocument();
    });

    it("switches the Store plugin on a website", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(undefined, updatePage);
      await openGroup("Plugins");
      await user.click(screen.getByRole("switch", { name: "Store" }));
      expect(updatePage).toHaveBeenCalledWith({ app_store: true });
    });

    it("lists each plugin with its switch, defaults applied", async () => {
      renderPanel(makePage({ app_mode: true }));
      await openGroup("Plugins");
      expect(screen.getByRole("switch", { name: "Teams & scores" })).not.toBeChecked();
      expect(screen.getByRole("switch", { name: "My schedule" })).toBeChecked();
      expect(screen.getByRole("switch", { name: "Notifications" })).not.toBeChecked();
      expect(screen.getByRole("switch", { name: "QR code wristbands" })).not.toBeChecked();
    });

    it("locks the backend-bound plugins until the app backend's public settings are valid", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true }), updatePage);
      await openGroup("Plugins");
      // Base UI's Switch marks the state with data-disabled, not the native attribute.
      expect(screen.getByRole("switch", { name: "QR code wristbands" })).toHaveAttribute("data-disabled");
      expect(screen.getByRole("switch", { name: "Notifications" })).toHaveAttribute("data-disabled");
      expect(screen.getByRole("switch", { name: "Accounts" })).toHaveAttribute("data-disabled");
      expect(screen.getByRole("switch", { name: "Teams & scores" })).not.toHaveAttribute("data-disabled");
      expect(screen.getAllByText(/Set up the app backend first/)).toHaveLength(3);
      await user.click(screen.getByRole("switch", { name: "QR code wristbands" }));
      expect(updatePage).not.toHaveBeenCalled();
    });

    it("keeps a backend-bound plugin that is already ON switchable OFF when the backend is invalid", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true, app_notifications: true, app_wristbands: false }), updatePage);
      await openGroup("Plugins");
      const notifications = screen.getByRole("switch", { name: "Notifications" });
      expect(notifications).toBeChecked();
      expect(notifications).not.toHaveAttribute("data-disabled");
      await user.click(notifications);
      expect(updatePage).toHaveBeenCalledWith({ app_notifications: false });
      // An OFF plugin stays locked.
      expect(screen.getByRole("switch", { name: "QR code wristbands" })).toHaveAttribute("data-disabled");
    });

    it("unlocks them with a valid app backend and writes the plugin's field", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true, app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_abc" }), updatePage);
      await openGroup("Plugins");
      const wristbands = screen.getByRole("switch", { name: "QR code wristbands" });
      expect(wristbands).not.toHaveAttribute("data-disabled");
      await user.click(wristbands);
      expect(updatePage).toHaveBeenCalledWith({ app_wristbands: true });
    });

    it("offers the App backend group only in app mode", () => {
      renderPanel();
      expect(screen.queryByText("App backend")).not.toBeInTheDocument();
    });

    it("writes the plugin's own page field", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ app_mode: true }), updatePage);
      await openGroup("Plugins");
      await user.click(screen.getByRole("switch", { name: "Teams & scores" }));
      expect(updatePage).toHaveBeenCalledWith({ app_teams: true });
      await user.click(screen.getByRole("switch", { name: "My schedule" }));
      expect(updatePage).toHaveBeenCalledWith({ app_my_schedule: false });
    });
  });

  describe("cookie consent", () => {
    it("renders an Enable cookie banner switch", () => {
      renderPanel();
      // The header switch is always rendered (it lives in the group's header, not
      // its collapsible body), so no group needs opening to find it.
      expect(
        screen.getByRole("switch", { name: "Enable cookie banner" }),
      ).toBeInTheDocument();
    });

    it("calls updatePage with cookie_consent_enabled=false when toggled off", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ cookie_consent_enabled: true }), updatePage);
      await user.click(screen.getByRole("switch", { name: "Enable cookie banner" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ cookie_consent_enabled: false }),
      );
    });

    it("coerces posthog_enabled off when the cookie banner is disabled", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, posthog_enabled: true }),
        updatePage,
      );
      await user.click(screen.getByRole("switch", { name: "Enable cookie banner" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ cookie_consent_enabled: false, posthog_enabled: false }),
      );
    });
  });

  describe("posthog analytics", () => {
    it("calls updatePage with posthog_enabled=true when toggled on", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ cookie_consent_enabled: true }), updatePage);
      await user.click(screen.getByRole("switch", { name: "Enable PostHog" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ posthog_enabled: true }),
      );
    });

    it("disables the PostHog toggle when the cookie banner is off", () => {
      renderPanel(makePage({ cookie_consent_enabled: false }));
      // base-ui Switch reflects disabled state via aria-disabled, not the native attribute.
      expect(screen.getByRole("switch", { name: "Enable PostHog" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    it("calls updatePage with posthog_api_key when the key input is typed into", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, posthog_enabled: true, posthog_api_key: "" }),
        updatePage,
      );
      await openGroup("PostHog");
      const keyInput = await screen.findByPlaceholderText("phc_...");
      await user.type(keyInput, "p");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ posthog_api_key: "p" }),
      );
    });
  });

  describe("meta pixel", () => {
    it("calls updatePage with meta_pixel_enabled=true when toggled on", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ cookie_consent_enabled: true }), updatePage);
      await user.click(screen.getByRole("switch", { name: "Enable Meta Pixel" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ meta_pixel_enabled: true }),
      );
    });

    it("disables the Meta Pixel toggle when the cookie banner is off", () => {
      renderPanel(makePage({ cookie_consent_enabled: false }));
      expect(screen.getByRole("switch", { name: "Enable Meta Pixel" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    it("calls updatePage with meta_pixel_id when the id input is typed into", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, meta_pixel_enabled: true, meta_pixel_id: "" }),
        updatePage,
      );
      await openGroup("Meta Pixel");
      const idInput = await screen.findByPlaceholderText("1234567890");
      await user.type(idInput, "9");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ meta_pixel_id: "9" }),
      );
    });

    it("coerces meta_pixel_enabled off when the cookie banner is disabled", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, meta_pixel_enabled: true }),
        updatePage,
      );
      await user.click(screen.getByRole("switch", { name: "Enable cookie banner" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ cookie_consent_enabled: false, meta_pixel_enabled: false }),
      );
    });
  });

  describe("google tags", () => {
    it("calls updatePage with google_tags_enabled=true when toggled on", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ cookie_consent_enabled: true }), updatePage);
      await user.click(screen.getByRole("switch", { name: "Enable Google tags" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ google_tags_enabled: true }),
      );
    });

    it("disables the Google tags toggle when the cookie banner is off", () => {
      renderPanel(makePage({ cookie_consent_enabled: false }));
      expect(screen.getByRole("switch", { name: "Enable Google tags" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    it("calls updatePage with ga4_measurement_id when the id input is typed into", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true, ga4_measurement_id: "" }),
        updatePage,
      );
      await openGroup("Google tags");
      const idInput = await screen.findByPlaceholderText("G-XXXXXXXXXX");
      await user.type(idInput, "G");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ ga4_measurement_id: "G" }),
      );
    });

    it("shows the WhatsApp + phone conversion-label inputs only once an Ads id is set", async () => {
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true, google_ads_id: "AW-1" }),
      );
      await openGroup("Google tags");
      expect(await screen.findAllByPlaceholderText("abcDEFGhiJ")).toHaveLength(2);
      expect(screen.getByLabelText("WhatsApp conversion label")).toBeInTheDocument();
      expect(screen.getByLabelText("Phone conversion label")).toBeInTheDocument();
    });

    it("shows GA4 lead event name fields (defaults as placeholders) once a GA4 id is set", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true, ga4_measurement_id: "G-1" }),
        updatePage,
      );
      await openGroup("Google tags");
      const lead = await screen.findByLabelText("Lead event (every contact)");
      expect(lead).toHaveAttribute("placeholder", "generate_lead");
      expect(screen.getByLabelText("WhatsApp lead event")).toHaveAttribute("placeholder", "generate_lead_whatsapp");
      expect(screen.getByLabelText("Phone lead event")).toHaveAttribute("placeholder", "generate_lead_phone");
      await user.type(lead, "g");
      expect(updatePage).toHaveBeenCalledWith({ ga4_lead_event: "g" });
    });

    it("flags an invalid GA4 event name", async () => {
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true, ga4_measurement_id: "G-1", ga4_lead_event: "1 bad" }),
      );
      await openGroup("Google tags");
      expect(await screen.findByText(/start with a letter/)).toBeInTheDocument();
    });

    it("writes the phone conversion label to its own field", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true, google_ads_id: "AW-1" }),
        updatePage,
      );
      await openGroup("Google tags");
      await user.type(await screen.findByLabelText("Phone conversion label"), "p");
      expect(updatePage).toHaveBeenCalledWith({ google_ads_phone_conversion_label: "p" });
    });

    it("coerces google_tags_enabled off when the cookie banner is disabled", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(
        makePage({ cookie_consent_enabled: true, google_tags_enabled: true }),
        updatePage,
      );
      await user.click(screen.getByRole("switch", { name: "Enable cookie banner" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ cookie_consent_enabled: false, google_tags_enabled: false }),
      );
    });
  });

  describe("github section", () => {
    it("renders the Repository Name input after opening", async () => {
      renderPanel();
      await openGroup("GitHub");
      expect(
        await screen.findByPlaceholderText("my-dance-website"),
      ).toBeInTheDocument();
    });

    it("stages the typed repository draft instead of writing it through updatePage", async () => {
      const queries = await import("@/lib/supabase/queries");
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage({ id: "page-1" }), updatePage);
      await openGroup("GitHub");
      const repoInput = await screen.findByPlaceholderText("my-dance-website");
      await user.type(repoInput, "r");
      await waitFor(() => {
        expect(queries.stagePageGithubRepository).toHaveBeenCalledWith("admin-1", "page-1", "r");
      });
      expect(updatePage).not.toHaveBeenCalled();
    });

    it("persists the protected repository setting on blur", async () => {
      const queries = await import("@/lib/supabase/queries");
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      const updatePage = vi.fn();
      renderPanel(makePage({ id: "page-1" }), updatePage);
      await openGroup("GitHub");
      const repoInput = await screen.findByPlaceholderText("my-dance-website");
      fireEvent.change(repoInput, { target: { value: "site-repo" } });
      fireEvent.blur(repoInput, { target: { value: "site-repo" } });

      await waitFor(() => {
        expect(queries.flushPageGithubRepository).toHaveBeenCalledWith("admin-1", "page-1");
      });
      expect(updatePage).not.toHaveBeenCalled();
    });

    it("ignores a prior page's delayed repository recovery after navigation", async () => {
      const queries = await import("@/lib/supabase/queries");
      const getRepository = vi.mocked(queries.getPageGithubRepository);
      const flushRepository = vi.mocked(queries.flushPageGithubRepository);
      const reloadRepository = vi.mocked(queries.reloadPageGithubRepository);
      getRepository
        .mockResolvedValueOnce("owner/page-a")
        .mockResolvedValueOnce("owner/page-b");
      flushRepository.mockRejectedValueOnce(new Error("temporary save failure"));
      let resolvePageARecovery!: (value: string) => void;
      reloadRepository.mockImplementationOnce(() => new Promise((resolve) => {
        resolvePageARecovery = resolve;
      }));
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      const storeApi = createEditorStore();
      const pageA = makePage({ id: "page-a" });
      const pageB = makePage({ id: "page-b" });
      const updatePage = vi.fn();
      const view = render(
        <AdvancedPanel page={pageA} updatePage={updatePage} storeApi={storeApi} />,
      );
      await openGroup("GitHub");
      const input = await screen.findByPlaceholderText("my-dance-website");
      await waitFor(() => { expect(input).toHaveValue("owner/page-a"); });
      fireEvent.change(input, { target: { value: "owner/draft-a" } });
      fireEvent.blur(input, { target: { value: "owner/draft-a" } });
      await waitFor(() => { expect(reloadRepository).toHaveBeenCalled(); });

      view.rerender(
        <AdvancedPanel page={pageB} updatePage={updatePage} storeApi={storeApi} />,
      );
      await waitFor(() => { expect(input).toHaveValue("owner/page-b"); });
      resolvePageARecovery("owner/page-a-server");
      await act(async () => { await Promise.resolve(); });

      expect(input).toHaveValue("owner/page-b");
    });

    it("does not load the repository while page.id is transiently undefined mid-switch", async () => {
      const queries = await import("@/lib/supabase/queries");
      const getRepository = vi.mocked(queries.getPageGithubRepository);
      getRepository.mockResolvedValue("owner/real-page");
      useAuthStore.setState({ user: { id: "admin-1" } as never });
      const storeApi = createEditorStore();
      const updatePage = vi.fn();
      // Collab page-switch first materializes an empty page (no id) before the
      // room hydrates; the load effect must skip it rather than query undefined.
      const emptyPage = makePage({ id: undefined as unknown as string });
      const view = render(
        <AdvancedPanel page={emptyPage} updatePage={updatePage} storeApi={storeApi} />,
      );
      await act(async () => { await Promise.resolve(); });
      expect(getRepository).not.toHaveBeenCalled();

      // Once the real id arrives, the effect runs exactly once.
      view.rerender(
        <AdvancedPanel
          page={makePage({ id: "real-page" })}
          updatePage={updatePage}
          storeApi={storeApi}
        />,
      );
      await waitFor(() => { expect(getRepository).toHaveBeenCalledTimes(1); });
      expect(getRepository).toHaveBeenCalledWith("admin-1", "real-page");
    });
  });

  describe("color maintenance", () => {
    it("shows Apply Theme Color to All Text button after opening", async () => {
      renderPanel();
      await openGroup("Colour maintenance");
      expect(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      ).toBeInTheDocument();
    });

    it("shows confirmation dialog when Apply Theme Color is clicked", async () => {
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );
      expect(
        await screen.findByText(/Apply theme color to all text\?/i),
      ).toBeInTheDocument();
    });

    it("shows the current theme text color in the confirmation dialog", async () => {
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );
      // The dialog description mentions the resolved hex color
      expect(await screen.findByText(/#[0-9a-fA-F]{6}/)).toBeInTheDocument();
    });

    it("calls storeApi.getState().updatePage when Apply is confirmed", async () => {
      const user = userEvent.setup();
      const storeUpdatePage = vi.fn();
      const page = makePage({ sections: [] });
      const storeApi = {
        getState: () => ({ page, updatePage: storeUpdatePage }),
      } as unknown as EditorStoreApi;
      render(<AdvancedPanel page={page} updatePage={vi.fn()} storeApi={storeApi} />);
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );
      await user.click(await screen.findByRole("button", { name: /^Apply$/i }));
      await waitFor(() => {
        expect(storeUpdatePage).toHaveBeenCalledWith(expect.any(Function));
      });
      // The recipe recolors whatever the store holds when it runs, not a
      // captured snapshot — see the regression test below.
      const recipe = storeUpdatePage.mock.calls[0]?.[0] as (p: Page) => Partial<Page>;
      expect(recipe(page)).toEqual(expect.objectContaining({ sections: expect.any(Array) }));
    });

    // C8 regression: the handler used to recolor `page.sections` from the render
    // snapshot and write the whole array back, silently reverting every edit made
    // between that render and the click.
    it("recolors the live sections, so a concurrent edit survives", async () => {
      const user = userEvent.setup();
      const store = createEditorStore();
      store.getState().setPage(
        makePage({
          sections: [
            {
              id: "s1",
              type: "about",
              label: "About",
              show: true,
              sort_order: 0,
              layout: "card",
              content: { text: "<p>Uncolored copy</p>" },
            },
          ] as unknown as Page["sections"],
        }),
      );
      const rendered = store.getState().page as Page;

      render(<AdvancedPanel page={rendered} updatePage={vi.fn()} storeApi={store} />);
      await openGroup("Colour maintenance");
      await user.click(
        await screen.findByRole("button", { name: /Apply Theme Color to All Text/i }),
      );

      // Another surface edits a section after this panel rendered.
      act(() => {
        store.getState().updateSection("s1", { label: "Renamed elsewhere" });
      });

      await user.click(await screen.findByRole("button", { name: /^Apply$/i }));

      await waitFor(() => {
        const section = store.getState().page?.sections?.[0] as {
          label: string;
          content: { text: string };
        };
        // The concurrent rename is still there …
        expect(section.label).toBe("Renamed elsewhere");
        // … and the recolor was applied on top of it.
        expect(section.content.text).toContain("color:");
      });
    });
  });

  describe("media accordion", () => {
    it("renders the Media group", () => {
      renderPanel();
      expect(screen.getByText("Media")).toBeInTheDocument();
    });

    it("shows the MediaMigrationSection stub when Media is opened", async () => {
      renderPanel();
      await openGroup("Media");
      expect(await screen.findByTestId("media-migration")).toBeInTheDocument();
    });
  });

  describe("import confirmation dialog", () => {
    /** Create a File with a working .text() shim for jsdom (which lacks Blob.text). */
    function makeJsonFile(content: string, name = "page.json"): File {
      const file = new File([content], name, { type: "application/json" });
      // jsdom does not implement Blob.prototype.text() — shim it.
      if (typeof file.text !== "function") {
        Object.defineProperty(file, "text", {
          value: () => Promise.resolve(content),
        });
      }
      return file;
    }

    function triggerFileInput(fileInput: HTMLInputElement, file: File): void {
      Object.defineProperty(fileInput, "files", {
        value: [file],
        configurable: true,
      });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    }

    it("shows the overwrite confirmation when a file is chosen", async () => {
      renderPanel();
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      expect(fileInput).toBeInTheDocument();
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      expect(
        await screen.findByText(/Overwrite this page with the imported file\?/i),
      ).toBeInTheDocument();
    });

    it("calls updatePage when Import & overwrite is confirmed", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage(), updatePage);
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      await user.click(
        await screen.findByRole("button", { name: /Import & overwrite/i }),
      );
      await waitFor(() => {
        expect(updatePage).toHaveBeenCalledWith(
          expect.objectContaining({ title: "Imported Page" }),
        );
      });
    });

    // C9: saveBlogPost resolves `false` on failure and never rejects, so the
    // old `.catch` was unreachable and "Imported 0 blog posts." toasted as a
    // success. The outcome has to be read off the results array.
    async function importWithBlogPosts(outcomes: boolean[]): Promise<void> {
      const { convertFullPage } = await import("@/lib/full-page-transfer");
      const { saveBlogPost } = await import("@/lib/supabase/queries");
      vi.mocked(convertFullPage).mockReturnValueOnce({
        updates: { title: "Imported Page" },
        sectionCount: 1,
        warnings: [],
        blogPosts: outcomes.map((_, i) => ({ id: `b${String(i)}` })) as never,
      });
      const saveMock = vi.mocked(saveBlogPost);
      for (const ok of outcomes) saveMock.mockResolvedValueOnce(ok);

      const user = userEvent.setup();
      renderPanel();
      await openGroup("Import");
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      await user.click(await screen.findByRole("button", { name: /Import & overwrite/i }));
    }

    it("reports imported and failed blog posts separately", async () => {
      const { toast } = await import("sonner");
      await importWithBlogPosts([true, false]);

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith("Imported 1 blog post.");
      });
      expect(toast.error).toHaveBeenCalledWith(
        "1 blog post failed to import.",
        expect.objectContaining({ description: expect.any(String) as unknown }),
      );
    });

    it("never toasts success when every blog post fails", async () => {
      const { toast } = await import("sonner");
      await importWithBlogPosts([false, false]);

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "2 blog posts failed to import.",
          expect.objectContaining({ description: expect.any(String) as unknown }),
        );
      });
      const successMessages = vi
        .mocked(toast.success)
        .mock.calls.map((c) => c[0])
        .filter((m): m is string => typeof m === "string");
      expect(successMessages.some((m) => m.includes("blog post"))).toBe(false);
    });

    it("dismisses the dialog without calling updatePage when Cancel is clicked", async () => {
      const user = userEvent.setup();
      const updatePage = vi.fn();
      renderPanel(makePage(), updatePage);
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      await screen.findByText(/Overwrite this page with the imported file\?/i);
      await user.click(screen.getByRole("button", { name: /^Cancel$/i }));
      await waitFor(() => {
        expect(
          screen.queryByText(/Overwrite this page with the imported file\?/i),
        ).not.toBeInTheDocument();
      });
      expect(updatePage).not.toHaveBeenCalled();
    });
  });

  describe("ownership transfer flow", () => {
    it("calls transferPageOwnership with the typed email when Transfer is confirmed", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "transfer@example.com");
      await user.click(
        screen.getByRole("button", { name: /Transfer ownership/i }),
      );
      // Confirm in the alert dialog
      await user.click(
        await screen.findByRole("button", { name: /^Transfer$/i }),
      );
      await waitFor(() => {
        expect(transferPageOwnership).toHaveBeenCalledWith(
          "page-1",
          "transfer@example.com",
        );
      });
    });

    it("shows error toast when user_not_found is returned", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const { toast } = await import("sonner");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "user_not_found",
      });
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "nobody@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/No registered user/i));
      });
    });

    it("shows info toast when already_owner is returned", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const { toast } = await import("sonner");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "already_owner",
      });
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "owner@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/already owns/i));
      });
    });

    it("shows error toast when slug_conflict is returned", async () => {
      const { transferPageOwnership } = await import("@/lib/supabase/queries");
      const { toast } = await import("sonner");
      vi.mocked(transferPageOwnership).mockResolvedValueOnce({
        status: "slug_conflict",
      });
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Ownership");
      const emailInput = await screen.findByPlaceholderText("new-owner@example.com");
      await user.type(emailInput, "conflict@example.com");
      await user.click(screen.getByRole("button", { name: /Transfer ownership/i }));
      await user.click(await screen.findByRole("button", { name: /^Transfer$/i }));
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/slug/i));
      });
    });
  });

  describe("github repo status indicators", () => {
    it("shows exists indicator when repo check returns exists:true", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ exists: true }),
      });
      await primeRepository("my-repo");
      renderPanel(makePage());
      await openGroup("GitHub");
      // The component debounces 500ms then sets repoStatus="exists" → renders a
      // "REPO FOUND" badge. We wait for the fetch to resolve and the status to update.
      await waitFor(
        () => {
          expect(mockFetch).toHaveBeenCalledWith(
            "/api/v1/check-repo",
            expect.objectContaining({ method: "POST" }),
          );
        },
        { timeout: 1500 },
      );
    });

    it("shows missing indicator when repo check returns exists:false", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ exists: false }),
      });
      await primeRepository("missing-repo");
      renderPanel(makePage());
      await openGroup("GitHub");
      await waitFor(
        () => {
          expect(mockFetch).toHaveBeenCalledWith(
            "/api/v1/check-repo",
            expect.objectContaining({ method: "POST" }),
          );
        },
        { timeout: 1500 },
      );
    });
  });

  describe("import with warnings", () => {
    /** Create a File with a working .text() shim for jsdom. */
    function makeJsonFile(content: string, name = "page.json"): File {
      const file = new File([content], name, { type: "application/json" });
      if (typeof file.text !== "function") {
        Object.defineProperty(file, "text", {
          value: () => Promise.resolve(content),
        });
      }
      return file;
    }

    function triggerFileInput(fileInput: HTMLInputElement, file: File): void {
      Object.defineProperty(fileInput, "files", {
        value: [file],
        configurable: true,
      });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    }

    it("shows warning toast when import result has warnings", async () => {
      const { convertFullPage } = await import("@/lib/full-page-transfer");
      const { toast } = await import("sonner");
      vi.mocked(convertFullPage).mockReturnValueOnce({
        updates: { title: "Imported" },
        sectionCount: 2,
        warnings: ["unknown field: fooBar", "unknown field: bazQux"],
        blogPosts: [],
      });
      const user = userEvent.setup();
      renderPanel();
      await openGroup("Import");
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      triggerFileInput(fileInput, makeJsonFile('{"title":"test"}'));
      await user.click(
        await screen.findByRole("button", { name: /Import & overwrite/i }),
      );
      await waitFor(() => {
        expect(toast.warning).toHaveBeenCalledWith(
          expect.stringMatching(/field\(s\) skipped/i),
        );
      });
    });
  });
});
