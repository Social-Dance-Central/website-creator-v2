/**
 * The standalone /podium page builds the podium from the page's Schedule teams and the
 * baked points (live totals overlay only inside an exported app), and hands them to the
 * full-screen PodiumReveal. Here it renders the stage with the teams ranked by points.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PublicPodium } from "../PublicPodium";
import type { Page } from "@/types";

const page = {
  default_language: "en",
  sections: [
    {
      type: "schedule",
      sort_order: 0,
      content: {
        teams: [
          { id: "a", name: "Alpha", points: 10 },
          { id: "b", name: "Beta", points: 30 },
          { id: "c", name: "Gamma", points: 20 },
        ],
      },
    },
  ],
} as unknown as Partial<Page>;

describe("PublicPodium", () => {
  it("renders the full-screen podium with the teams' points", () => {
    render(<PublicPodium page={page} />);
    expect(screen.getByTestId("podium-reveal")).toBeInTheDocument();
    // 1st place by points is Beta (30), in the rank-1 slot. The points count up only
    // once the place is revealed, so we assert the ranking by the team name here.
    const winner = document.querySelector('[data-rank="1"]');
    expect(winner?.textContent).toContain("Beta");
  });

  it("falls back to the app's hero image when no dedicated podium background is set", () => {
    render(<PublicPodium page={{ ...page, hero_image: "https://cdn.example/bg.jpg" } as unknown as Partial<Page>} />);
    expect(document.querySelector('img[src="https://cdn.example/bg.jpg"]')).toBeInTheDocument();
  });

  it("prefers the dedicated podium background over the hero image", () => {
    render(
      <PublicPodium
        page={{ ...page, app_podium_background: "https://cdn.example/podium.jpg", hero_image: "https://cdn.example/bg.jpg" } as unknown as Partial<Page>}
      />,
    );
    expect(document.querySelector('img[src="https://cdn.example/podium.jpg"]')).toBeInTheDocument();
    expect(document.querySelector('img[src="https://cdn.example/bg.jpg"]')).not.toBeInTheDocument();
  });
});
