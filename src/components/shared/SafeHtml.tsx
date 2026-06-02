import type { CSSProperties } from "react";
import { sanitizeStrict, sanitizePermissive } from "@/lib/sanitize";

interface SafeHtmlProps {
  html: string;
  mode?: "strict" | "permissive";
  className?: string;
  style?: CSSProperties;
}

export function SafeHtml({ html, mode = "strict", className, style }: SafeHtmlProps) {
  const clean = mode === "strict" ? sanitizeStrict(html) : sanitizePermissive(html);
  return <div className={className} style={style} dangerouslySetInnerHTML={{ __html: clean }} />;
}
