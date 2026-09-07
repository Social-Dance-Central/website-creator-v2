/**
 * ContentPanel accessibility tests.
 *
 * ContentPanel is split into four flat body components (see ContentPanel.test.tsx
 * header for why). This a11y pass scans the two heaviest ones — HeroMainFields
 * (FieldRow, DatePair, ColorPickerPopover, ToggleChip display chips, a Select)
 * and HeroEffectsFields (range sliders, a Switch, a conditional Select) — as
 * representative swept panels for §10 rules 1/3/5/10.
 *
 * RichTextEditor is mocked (heavy tiptap mount, already covered by its own
 * a11y test) but ColorPickerPopover/DatePair/ToggleChip are real so their
 * wiring inside a real panel is exercised too.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "vitest-axe";
import "vitest-axe/extend-expect";
import { HeroMainFields, HeroMediaFields } from "../ContentPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ content, onChange }: { content: string; onChange: (v: string) => void }) => (
    <textarea
      aria-label="Tagline"
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => { onChange(e.target.value); }}
    />
  ),
}));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/components/editor/shared/VideoUpload", () => ({
  VideoUpload: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({
    heading: "#111827",
    text: "#374151",
    primary: "#3B82F6",
    gradientEnd: "#8B5CF6",
  }),
}));

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Event",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function renderBody(Body: (props: { page: Page; storeApi: EditorStoreApi }) => React.ReactNode, page: Page) {
  const storeApi = { getState: () => ({ updatePage: vi.fn() }) } as unknown as EditorStoreApi;
  return render(
    <EditorLanguageProvider>
      <Body page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );
}

describe("ContentPanel accessibility", () => {
  it("HeroMainFields has no axe violations", async () => {
    const { container } = renderBody(HeroMainFields, makePage());
    expect(await axe(container)).toHaveNoViolations();
  });

  it("HeroMainFields has no axe violations with dates + alt text populated", async () => {
    const { container } = renderBody(
      HeroMainFields,
      makePage({
        start_date: "2026-09-01T00:00:00.000Z",
        end_date: "2026-09-05T00:00:00.000Z",
        hero_image_alt: "Dancers on stage",
      }),
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("HeroMediaFields (effects merged) has no axe violations", async () => {
    const { container } = renderBody(HeroMediaFields, makePage());
    expect(await axe(container)).toHaveNoViolations();
  });

  it("HeroMediaFields (effects merged) has no axe violations with the shadow switch off", async () => {
    const { container } = renderBody(HeroMediaFields, makePage({ hero_shadow_enabled: false }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
