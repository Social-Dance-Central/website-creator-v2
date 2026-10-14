/**
 * @file layout-pickers.tsx
 * @description The three visual grid pickers inside DetailView's "Type & layout"
 * group body: layout (card/2-up/3-up/4-up/full-width), spacing-to-next-section,
 * and full-width side margins. Plain children of a PanelGroup — not PanelList
 * children — so ordinary component extraction is safe here (see
 * `content-group.tsx`'s header comment for why PanelGroup itself must stay a
 * direct, unwrapped PanelList child).
 */
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import type { Section, SectionLayout } from "@/types";
import { LAYOUT_DEFS, SPACING_DEFS, INSET_DEFS } from "./detail-defs";

export function LayoutPicker({
  section,
  allowedLayouts,
  upSection,
}: {
  section: Section;
  allowedLayouts: readonly SectionLayout[];
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <div>
      <PanelFieldLabel>{t("Layout")}</PanelFieldLabel>
      <div className="grid grid-cols-5 gap-1.5">
        {/* i18n: lo.label is a dynamic option label from ./detail-defs LAYOUT_DEFS
            (Card, 2 Cards, 3 Cards, 4 Cards, Full) — see the Phase 2 report. */}
        {LAYOUT_DEFS.map((lo) => {
          const on = section.layout === lo.value;
          const enabled = allowedLayouts.includes(lo.value) || on;
          return (
            <button
              key={lo.value}
              disabled={!enabled}
              onClick={() => { upSection({ layout: lo.value }); }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                on
                  ? "border-chrome-accent bg-chrome-accent-bg"
                  : "border-chrome-line hover:border-chrome-accent/60",
                !enabled && "cursor-not-allowed opacity-35 hover:border-chrome-line",
              )}
              title={t(lo.label)}
            >
              <span className="flex h-3.5 items-end gap-[2px]">
                {lo.bars.map((w, i) => (
                  <span
                    key={i}
                    className={cn("h-3.5 rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")}
                    style={{ width: w }}
                  />
                ))}
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-[9.5px] font-semibold",
                  on ? "text-chrome-accent" : "text-chrome-ink-3",
                )}
              >
                {t(lo.label)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SpacingPicker({
  section,
  upSection,
}: {
  section: Section;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <div>
      <PanelFieldLabel>{t("Spacing to next section")}</PanelFieldLabel>
      <div className="grid grid-cols-3 gap-1.5">
        {/* i18n: sp.label is a dynamic option label from ./detail-defs SPACING_DEFS
            (Minimal, Default, Large) — see the Phase 2 report. */}
        {SPACING_DEFS.map((sp) => {
          const on = (section.spacing_to_next ?? "default") === sp.value;
          return (
            <button
              key={sp.value}
              onClick={() => {
                upSection({ spacing_to_next: sp.value === "default" ? undefined : sp.value });
              }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                on
                  ? "border-chrome-accent bg-chrome-accent-bg"
                  : "border-chrome-line hover:border-chrome-accent/60",
              )}
              title={t(sp.label)}
            >
              <span className="flex h-3.5 w-6 flex-col justify-center" style={{ gap: sp.gap }}>
                <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")} />
                <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")} />
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-[9.5px] font-semibold",
                  on ? "text-chrome-accent" : "text-chrome-ink-3",
                )}
              >
                {t(sp.label)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[10.5px] leading-tight text-chrome-ink-3">
        {t("Minimal: full-width sections touch, cards keep a small gap. Large adds a big gap.")}
      </p>
    </div>
  );
}

export function InsetPicker({
  section,
  upSection,
}: {
  section: Section;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  const { t } = useTranslation("editor");
  return (
    <div>
      <PanelFieldLabel>{t("Side margins")}</PanelFieldLabel>
      <div className="grid grid-cols-3 gap-1.5">
        {/* i18n: io.label is a dynamic option label from ./detail-defs INSET_DEFS
            (None, Small, Large) — see the Phase 2 report. */}
        {INSET_DEFS.map((io) => {
          const on = (section.full_width_inset ?? "small") === io.value;
          return (
            <button
              key={io.value}
              onClick={() => {
                // Store the value explicitly (incl. "none") — absence now means the
                // "small" default, so edge-to-edge must be an explicit "none".
                upSection({ full_width_inset: io.value });
              }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                on
                  ? "border-chrome-accent bg-chrome-accent-bg"
                  : "border-chrome-line hover:border-chrome-accent/60",
              )}
              title={t(io.label)}
            >
              <span className="flex h-3.5 w-6 items-center justify-center">
                <span
                  className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")}
                  style={{ width: 24 - io.pad * 2 }}
                />
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-[9.5px] font-semibold",
                  on ? "text-chrome-accent" : "text-chrome-ink-3",
                )}
              >
                {t(io.label)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[10.5px] leading-tight text-chrome-ink-3">
        {t("Keeps full-width content off the screen edges. Large stays wider than a card.")}
      </p>
    </div>
  );
}
