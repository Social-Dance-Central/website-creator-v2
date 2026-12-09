/**
 * Analytics tab → Visitors: the panel's states (loading, empty, numbers) and the
 * SEOPanel header switch that turns counting off for the next Publish.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { queryClient } from "@/lib/query-client";
import { shapeVisitStats } from "@/lib/editor/visit-stats";
import { VisitorStatsPanel } from "../VisitorStatsPanel";
import { SEOPanel } from "../../SEOPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type * as VisitStatsModule from "@/lib/editor/visit-stats";

const { fetchSpy } = vi.hoisted(() => ({ fetchSpy: vi.fn() }));
vi.mock("@/lib/editor/visit-stats", async (importOriginal) => ({
  ...(await importOriginal<typeof VisitStatsModule>()),
  fetchVisitStats: fetchSpy,
}));
vi.mock("@/components/editor/panels/seo/SEOScorePanel", () => ({
  SEOScorePanel: () => <div />,
}));

const page = { id: "page-1", owner_id: "owner-1", title: "Site", sections: [] } as unknown as Page;

describe("VisitorStatsPanel", () => {
  beforeEach(() => {
    queryClient.clear();
    localStorage.clear();
    fetchSpy.mockReset();
  });

  it("shows the headline numbers and the top countries", async () => {
    fetchSpy.mockResolvedValue(shapeVisitStats({
      days: [{ day: new Date().toISOString().slice(0, 10), views: 42, visitors: 17 }],
      visits: 20,
      top: {
        country: [{ value: "ES", views: 30, visitors: 12 }, { value: "", views: 2, visitors: 1 }],
        referrer: [{ value: "instagram.com", views: 9, visitors: 8 }],
        device: [{ value: "mobile", views: 40, visitors: 15 }],
      },
    }, 30));
    render(<VisitorStatsPanel page={page} />);

    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
    expect(screen.getByText("2.1")).toBeInTheDocument();
    expect(screen.getByText("🇪🇸 Spain")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByText("instagram.com")).toBeInTheDocument();
    expect(screen.getByText("Mobile")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith("page-1", 30);
  });

  it("asks for another range", async () => {
    fetchSpy.mockResolvedValue(shapeVisitStats({}, 30));
    render(<VisitorStatsPanel page={page} />);
    await userEvent.setup().click(screen.getByRole("radio", { name: "7 days" }));
    expect(fetchSpy).toHaveBeenCalledWith("page-1", 7);
  });

  it("explains an empty period", async () => {
    fetchSpy.mockResolvedValue(shapeVisitStats({}, 30));
    render(<VisitorStatsPanel page={page} />);
    expect(await screen.findByText(/No visits in this period yet/)).toBeInTheDocument();
  });

  it("is switched off from the Visitors group header", async () => {
    fetchSpy.mockResolvedValue(shapeVisitStats({}, 30));
    const updatePage = vi.fn();
    render(
      <EditorLanguageProvider>
        <SEOPanel page={page} updatePage={updatePage} updateSection={vi.fn()} restoreDraftFields={vi.fn(() => [])} onPublish={vi.fn()} isPublishing={false} />
      </EditorLanguageProvider>,
    );
    await userEvent.setup().click(screen.getByRole("switch", { name: "Count visitors on the published site" }));
    expect(updatePage).toHaveBeenCalledWith({ visit_stats_enabled: false });
  });
});
