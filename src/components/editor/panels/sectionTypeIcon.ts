/**
 * @file sectionTypeIcon.ts
 * @description Maps a section type value to its lucide icon component and label,
 * resolving against SECTION_TYPES.
 *
 * ICON_MAP is compile-time exhaustive: its keys are typed as `SectionIconName`,
 * derived from the literal `icon` strings in SECTION_TYPES. Adding a section type
 * whose icon is not mapped here is a TYPE ERROR, not a silent FileText fallback
 * (which is how the `hero` section shipped with the wrong icon).
 */

import {
  FileText,
  Star,
  HelpCircle,
  Tags,
  Quote,
  Newspaper,
  Timer,
  Frame,
  Video,
  Download,
  Link2,
  MousePointerClick,
  Sparkles,
  MapPin,
  ListChecks,
  DollarSign,
  Mail,
  Ticket,
  Code,
  Terminal,
  Brackets,
  Presentation,
  SquareDashed,
  CalendarDays,
  Shield,
  LayoutList,
  ShoppingBag,
  Sparkle,
  Music,
  Vote,
  ClipboardList,
  GalleryHorizontal,
  CalendarClock,
  // section-scaffold:icon-import
  Files,
  type LucideIcon,
} from "lucide-react";
import { SECTION_TYPES, SECTION_TYPE } from "@/constants/section-types";
import { i18nextEditor } from "@/i18n/i18n";

/** Every `icon` string declared by SECTION_TYPES. */
export type SectionIconName = (typeof SECTION_TYPES)[number]["icon"];

const ICON_MAP = {
  FileText,
  Star,
  HelpCircle,
  Tags,
  Quote,
  Newspaper,
  Timer,
  Frame,
  Video,
  Download,
  Link2,
  MousePointerClick,
  Sparkles,
  MapPin,
  ListChecks,
  DollarSign,
  Mail,
  Ticket,
  Code,
  Terminal,
  Brackets,
  Presentation,
  SquareDashed,
  CalendarDays,
  Shield,
  LayoutList,
  ShoppingBag,
  Sparkle,
  Music,
  Vote,
  ClipboardList,
  GalleryHorizontal,
  CalendarClock,
  // section-scaffold:icon-entry
} satisfies Record<SectionIconName, LucideIcon>;

export function getSectionTypeIcon(type: string): LucideIcon {
  // Metadata (page node) is intentionally absent from SECTION_TYPES, so resolve it here.
  if (type === SECTION_TYPE.METADATA) return Files;
  const config = SECTION_TYPES.find((s) => s.value === type);
  // Only genuinely unknown type strings fall back — every SECTION_TYPES icon is mapped.
  if (!config) return FileText;
  return ICON_MAP[config.icon];
}

export function getSectionTypeLabel(type: string): string {
  if (type === SECTION_TYPE.METADATA) return i18nextEditor.t("Page");
  const label = SECTION_TYPES.find((s) => s.value === type)?.label;
  return label ? i18nextEditor.t(label) : type;
}
