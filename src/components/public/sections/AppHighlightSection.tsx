/**
 * @file AppHighlightSection.tsx
 * @description Highlight section placed on a sub-page: the same logo or switched-on
 * buttons as under the points on the app's home (AppHighlight). The home page's
 * Highlight section is drawn by PublicLanding under the scoreboard instead. App
 * mode only. Export-safe.
 */
import { AppHighlight } from "@/components/public/AppHighlight";
import { readHighlight } from "@/lib/public/app-highlight";
import type { Section } from "@/types";

interface AppHighlightSectionProps {
  content: Record<string, unknown>;
  sections?: Section[];
}

export default function AppHighlightSection({ content, sections }: AppHighlightSectionProps) {
  return <AppHighlight highlight={readHighlight(content)} sections={sections} className="px-0" />;
}
