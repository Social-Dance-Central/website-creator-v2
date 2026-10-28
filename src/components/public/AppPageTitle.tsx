/**
 * @file AppPageTitle.tsx
 * @description Visible page title (+ optional subtitle) for sub-pages (Pages →
 * page → Page title; on by default in app mode, opt-in for websites) — the page
 * node's label, as the page's canonical <h1>. Heading font, caps, and an optional
 * neon glow (same group → Title glow) tinted with the theme glow colour. Reads the
 * theme CSS variables set by PageChrome. Export-safe.
 */

import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";

interface AppPageTitleProps {
  title: string;
  subtitle?: string;
  glow?: boolean;
}

const GLOW_SHADOW =
  "0 0 6px color-mix(in srgb, var(--glow-color) 60%, transparent), " +
  "0 0 18px color-mix(in srgb, var(--glow-color) 35%, transparent)";

export function AppPageTitle({ title, subtitle, glow = false }: AppPageTitleProps) {
  return (
    <div data-app-page-title className="mx-auto max-w-md px-6 pb-2 pt-10 text-center">
      <SafeHtml
        as="h1"
        html={parseSimpleMarkdown(title)}
        className="text-3xl font-black uppercase leading-tight tracking-wider md:text-4xl"
        style={{
          fontFamily: "var(--font-heading)",
          color: "var(--heading-color)",
          ...(glow ? { textShadow: GLOW_SHADOW } : {}),
        }}
      />
      {subtitle?.trim() && (
        <p className="mt-3 text-base" style={{ color: "var(--muted-foreground)" }}>
          {subtitle}
        </p>
      )}
    </div>
  );
}
