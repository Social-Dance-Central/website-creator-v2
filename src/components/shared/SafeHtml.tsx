import { sanitizeStrict, sanitizePermissive } from "@/lib/sanitize";

interface SafeHtmlProps {
  html: string;
  mode?: "strict" | "permissive";
  className?: string;
}

export function SafeHtml({ html, mode = "strict", className }: SafeHtmlProps) {
  const clean = mode === "strict" ? sanitizeStrict(html) : sanitizePermissive(html);
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}
