import { useEffect, useRef } from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";

// SECURITY: shortcodeContent is executed as live <script> tags. Only authenticated
// site owners must be allowed to populate this field via the editor.

interface ShortcodeSectionProps {
  shortcodeContent?: string;
  alignment?: string;
  isHalfWidth?: boolean;
  isFullWidth?: boolean;
}

export default function ShortcodeSection({
  shortcodeContent,
  alignment = "center",
  isHalfWidth = false,
  isFullWidth = false,
}: ShortcodeSectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shortcodeContent || !containerRef.current) return;
    const containerEl = containerRef.current;

    containerEl.innerHTML = "";

    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = shortcodeContent;

    const appendedScripts: HTMLScriptElement[] = [];
    const scripts = tempDiv.querySelectorAll("script");
    scripts.forEach((oldScript) => {
      const newScript = document.createElement("script");
      Array.from(oldScript.attributes).forEach((attr) => {
        newScript.setAttribute(attr.name, attr.value);
      });
      newScript.textContent = oldScript.textContent;
      containerEl.appendChild(newScript);
      appendedScripts.push(newScript);
    });

    return () => {
      appendedScripts.forEach((s) => { s.remove(); });
      containerEl.innerHTML = "";
    };
  }, [shortcodeContent]);

  if (!shortcodeContent) {
    return <p className="text-muted-foreground">No shortcode added yet</p>;
  }

  const isOriginal = alignment === "none" || !alignment;
  const alignmentClass =
    alignment === "left"
      ? "justify-start"
      : alignment === "right"
        ? "justify-end"
        : "justify-center";

  const overflowClass = isHalfWidth ? "overflow-hidden w-full" : "";

  const wrapperClass = isOriginal || isFullWidth
    ? overflowClass
    : `flex ${alignmentClass} ${overflowClass}`.trim();
  const containerClass = isFullWidth
    ? "shortcode-container w-full"
    : isOriginal
      ? `shortcode-container ${isHalfWidth ? "w-full" : ""}`.trim()
      : "shortcode-container max-w-4xl";

  const nonScriptContent = shortcodeContent.replace(/<script[\s\S]*?<\/script>/gi, "");

  return (
    <div className={wrapperClass || ""}>
      <div ref={containerRef} className={containerClass} />
      {nonScriptContent.trim() && (
        <SafeHtml html={nonScriptContent} mode="permissive" />
      )}
    </div>
  );
}
