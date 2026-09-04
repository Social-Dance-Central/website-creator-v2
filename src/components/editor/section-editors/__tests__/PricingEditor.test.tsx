/**
 * PricingEditor tests.
 *
 * PricingEditor uses RichTextEditor (tiptap) for feature descriptions.
 * We mock it to avoid jsdom incompatibilities.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PricingEditor from "../PricingEditor";

// Mock RichTextEditor — tiptap is brittle in jsdom.
vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({
    content,
    onChange,
    placeholder,
  }: {
    content: string;
    onChange: (v: string) => void;
    placeholder?: string;
  }) => (
    <textarea
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => {
        onChange(e.target.value);
      }}
      placeholder={placeholder}
    />
  ),
}));

const SAMPLE_TIER = {
  name: "Pro Plan",
  price: 99,
  currency: "$",
  period: "month",
  features: ["Feature A", "Feature B"],
  ctaLabel: "Get Pro",
  highlighted: false,
};

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <PricingEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

describe("PricingEditor", () => {
  describe("rendering", () => {
    it("shows the Add Pricing Tier button when there are no tiers", () => {
      setup();
      expect(screen.getByRole("button", { name: /Add Pricing Tier/i })).toBeInTheDocument();
    });

    it("renders existing tiers with their names", () => {
      setup({ tiers: [SAMPLE_TIER] });
      expect(screen.getByDisplayValue("Pro Plan")).toBeInTheDocument();
    });

    it("renders the tier number label", () => {
      setup({ tiers: [SAMPLE_TIER] });
      expect(screen.getByText("Tier 1")).toBeInTheDocument();
    });

    it("renders feature editors for each feature", () => {
      setup({ tiers: [SAMPLE_TIER] });
      const editors = screen.getAllByTestId("rich-text-editor");
      expect(editors).toHaveLength(2);
    });

    it("renders two tiers when two are present", () => {
      setup({ tiers: [SAMPLE_TIER, { ...SAMPLE_TIER, name: "Basic Plan" }] });
      expect(screen.getByText("Tier 1")).toBeInTheDocument();
      expect(screen.getByText("Tier 2")).toBeInTheDocument();
    });
  });

  describe("columns per row", () => {
    it("renders the Columns per row select", () => {
      setup({ tiers: [] });
      expect(screen.getByText("Columns per row")).toBeInTheDocument();
    });

    it("calls onContentChange with pricingColumns when a value is selected", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ tiers: [SAMPLE_TIER] });
      // The Columns per row select is the first combobox (rendered before the tiers).
      const combobox = screen.getAllByRole("combobox")[0]!;
      await user.click(combobox);
      await user.click(await screen.findByRole("option", { name: "4" }));
      expect(onContentChange).toHaveBeenCalledWith({ pricingColumns: 4 });
    });
  });

  describe("adding tiers", () => {
    it("calls onContentChange with a new default tier when Add Pricing Tier is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ tiers: [] });
      await user.click(screen.getByRole("button", { name: /Add Pricing Tier/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          tiers: expect.arrayContaining([
            expect.objectContaining({ name: "New Plan", price: 0, ctaLabel: "Get Started" }),
          ]),
        }),
      );
    });
  });

  describe("removing tiers", () => {
    it("removes a tier when the trash button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ tiers: [SAMPLE_TIER] });
      // Trash button has destructive styling
      const trashButton = screen.getAllByRole("button").find((b) =>
        b.className.includes("destructive"),
      );
      await user.click(trashButton!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ tiers: [] }),
      );
    });
  });

  describe("tier editing", () => {
    it("calls onContentChange with updated plan name when typed", async () => {
      const user = userEvent.setup();
      // Start with empty name so we control the exact value typed
      const { onContentChange } = setup({ tiers: [{ ...SAMPLE_TIER, name: "" }] });
      const nameInput = screen.getByPlaceholderText("Pro Plan");
      await user.type(nameInput, "Enterprise");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        tiers: { name: string }[];
      };
      expect(lastCall.tiers[0]!.name).toContain("e"); // last char of "Enterprise"
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          tiers: expect.arrayContaining([expect.objectContaining({ name: expect.stringContaining("E") })]),
        }),
      );
    });

    it("calls onContentChange with updated CTA label when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ tiers: [{ ...SAMPLE_TIER, ctaLabel: "" }] });
      const ctaInput = screen.getByPlaceholderText("e.g., Register Now");
      await user.type(ctaInput, "Buy Now");
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        tiers: { ctaLabel: string }[];
      };
      expect(lastCall.tiers[0]!.ctaLabel).toContain("w"); // last char of "Buy Now"
    });

    it("toggles the Featured switch and calls onContentChange", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        tiers: [{ ...SAMPLE_TIER, highlighted: false }],
      });
      const featuredSwitch = screen.getByRole("switch");
      await user.click(featuredSwitch);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        tiers: { highlighted: boolean }[];
      };
      expect(lastCall.tiers[0]!.highlighted).toBe(true);
    });
  });

  describe("feature management", () => {
    it("adds a feature when Add Feature is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ tiers: [{ ...SAMPLE_TIER, features: [] }] });
      await user.click(screen.getByRole("button", { name: /Add Feature/i }));
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        tiers: { features: string[] }[];
      };
      expect(lastCall.tiers[0]!.features).toHaveLength(1);
    });

    it("removes a feature when its X button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        tiers: [{ ...SAMPLE_TIER, features: ["Keep", "Remove"] }],
      });
      // X buttons for features have class h-6 w-6
      const xButtons = screen.getAllByRole("button").filter((b) =>
        b.className.includes("h-6 w-6"),
      );
      await user.click(xButtons[0]!);
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as {
        tiers: { features: string[] }[];
      };
      expect(lastCall.tiers[0]!.features).toHaveLength(1);
    });
  });
});
