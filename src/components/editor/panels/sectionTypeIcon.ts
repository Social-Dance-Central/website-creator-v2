/**
 * @file sectionTypeIcon.ts
 * @description Maps a section type value to its lucide icon component and label,
 * resolving against SECTION_TYPES. Falls back to FileText / the raw type.
 */

import {
  FileText,
  Star,
  HelpCircle,
  Tags,
  Quote,
  Newspaper,
  Timer,
  Image,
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
  SquareDashed,
  Files,
  type LucideIcon,
} from "lucide-react";
import { SECTION_TYPES, SECTION_TYPE } from "@/constants/section-types";

const ICON_MAP: Record<string, LucideIcon> = {
  FileText,
  Star,
  HelpCircle,
  Tags,
  Quote,
  Newspaper,
  Timer,
  Image,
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
  SquareDashed,
  Files,
};

export function getSectionTypeIcon(type: string): LucideIcon {
  // Metadata (page node) is intentionally absent from SECTION_TYPES, so resolve it here.
  if (type === SECTION_TYPE.METADATA) return Files;
  const config = SECTION_TYPES.find((s) => s.value === type);
  if (!config) return FileText;
  return ICON_MAP[config.icon] ?? FileText;
}

export function getSectionTypeLabel(type: string): string {
  if (type === SECTION_TYPE.METADATA) return "Page";
  return SECTION_TYPES.find((s) => s.value === type)?.label ?? type;
}
