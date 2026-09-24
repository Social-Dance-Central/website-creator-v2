import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { i18nextEditor } from "@/i18n/i18n";

// A favicon is displayed as a small SQUARE (browsers/Google render it at ~16–64px).
// A non-square source gets distorted or cropped — the #1 cause of a "broken" favicon
// (e.g. a wide logo squashed into an illegible smear). We measure the uploaded image
// client-side and nudge the user toward a proper square icon.
const SQUARE_TOLERANCE = 0.1; // within 10% of 1:1 counts as square
const MIN_SIDE = 48; // below this, icons look soft on high-DPI screens
const MAX_REASONABLE = 1024; // above this is wasteful for an icon

export type FaviconAssessment =
  | { level: "ok"; message: string }
  | { level: "info"; message: string }
  | { level: "warning"; message: string };

/** Pure classification of a raster favicon's pixel dimensions (unit-testable). */
export function assessFavicon(width: number, height: number): FaviconAssessment {
  const ratio = width / height;
  if (ratio > 1 + SQUARE_TOLERANCE || ratio < 1 - SQUARE_TOLERANCE) {
    return {
      level: "warning",
      message: i18nextEditor.t(
        "This favicon is {{width}}×{{height}} — not square. Browsers and Google show favicons as a small square (16–64px), so a non-square image is distorted or cropped. Upload a square image (e.g. 512×512).",
        { width, height },
      ),
    };
  }
  const side = Math.min(width, height);
  if (side < MIN_SIDE) {
    return {
      level: "info",
      message: i18nextEditor.t(
        "This favicon is {{width}}×{{height}} — a little small. Use 48×48px or larger (square) to stay crisp on high-resolution screens.",
        { width, height },
      ),
    };
  }
  if (side > MAX_REASONABLE) {
    return {
      level: "info",
      message: i18nextEditor.t(
        "This favicon is {{width}}×{{height}} — larger than needed. A square 512×512 (or smaller) is plenty.",
        { width, height },
      ),
    };
  }
  return {
    level: "ok",
    message: i18nextEditor.t("Favicon looks good — {{width}}×{{height}}, square.", { width, height }),
  };
}

function isSvg(url: string): boolean {
  return /\.svg(?:[?#]|$)/i.test(url) || url.startsWith("data:image/svg");
}

type State =
  | { kind: "idle" }
  | { kind: "measuring" }
  | { kind: "svg" }
  | { kind: "error" }
  | { kind: "assessed"; assessment: FaviconAssessment };

/**
 * Renders under the Favicon upload field: a live square/size check with a static
 * recommendation fallback. Measures the image via `new Image()` (naturalWidth needs
 * no CORS), so it works for remote R2/media URLs.
 */
export function FaviconDimensionHint({ url }: { url: string }) {
  const { t } = useTranslation("editor");
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    const trimmed = url.trim();
    if (!trimmed) {
      setState({ kind: "idle" });
      return;
    }
    if (isSvg(trimmed)) {
      setState({ kind: "svg" });
      return;
    }
    let cancelled = false;
    setState({ kind: "measuring" });
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) {
        setState({ kind: "error" });
        return;
      }
      setState({ kind: "assessed", assessment: assessFavicon(w, h) });
    };
    img.onerror = () => {
      if (!cancelled) setState({ kind: "error" });
    };
    img.src = trimmed;
    return () => {
      cancelled = true;
    };
  }, [url]);

  // Non-square is a real problem → amber alert (matches the canonical-URL warning style).
  if (state.kind === "assessed" && state.assessment.level === "warning") {
    return (
      <div
        role="alert"
        className="-mt-3 flex items-start gap-2 rounded-md border border-chrome-warn bg-chrome-warn-bg p-3 text-xs text-chrome-warn"
      >
        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-chrome-warn" />
        <span>{state.assessment.message}</span>
      </div>
    );
  }

  let text = t("Recommended: a square image, at least 48×48px (e.g. 512×512).");
  if (state.kind === "svg") text = t("SVG favicon — scales cleanly to any size.");
  else if (state.kind === "assessed") text = state.assessment.message;

  return <p className="-mt-3 text-xs text-chrome-ink-3">{text}</p>;
}
