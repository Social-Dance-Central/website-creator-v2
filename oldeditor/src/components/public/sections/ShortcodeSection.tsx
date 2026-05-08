import { useEffect, useRef } from "react";

interface ShortcodeSectionProps {
  shortcodeContent?: string;
  alignment?: "none" | "left" | "center" | "right";
  isHalfWidth?: boolean;
}

export const ShortcodeSection = ({ shortcodeContent, alignment = "center", isHalfWidth = false }: ShortcodeSectionProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shortcodeContent || !containerRef.current) return;
    containerRef.current.innerHTML = "";

    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = shortcodeContent;

    // Execute any script tags
    const scripts = tempDiv.querySelectorAll("script");
    scripts.forEach((oldScript) => {
      const newScript = document.createElement("script");
      Array.from(oldScript.attributes).forEach((attr) => {
        newScript.setAttribute(attr.name, attr.value);
      });
      newScript.textContent = oldScript.textContent;
      containerRef.current?.appendChild(newScript);
    });

    // Add non-script content
    const nonScriptContent = shortcodeContent.replace(/<script[\s\S]*?<\/script>/gi, "");
    if (nonScriptContent.trim()) {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = nonScriptContent;
      containerRef.current?.appendChild(wrapper);
    }
  }, [shortcodeContent]);

  if (!shortcodeContent) {
    return <p className="text-muted-foreground">No shortcode added yet</p>;
  }

  // Compute alignment classes - "none" means no flex alignment (original layout)
  const isOriginal = alignment === "none" || !alignment;
  const alignmentClass = alignment === "left" 
    ? "justify-start" 
    : alignment === "right" 
      ? "justify-end" 
      : "justify-center";

  // Half-width cards need overflow constraints
  const overflowClass = isHalfWidth ? "overflow-hidden w-full" : "";

  // Single render path: containerRef element never unmounts
  const wrapperClass = isOriginal 
    ? overflowClass 
    : `flex ${alignmentClass} ${overflowClass}`.trim();
  const containerClass = isOriginal
    ? `shortcode-container ${isHalfWidth ? "w-full" : ""}`.trim()
    : "shortcode-container max-w-4xl";

  return (
    <div className={wrapperClass || ""}>
      <div ref={containerRef} className={containerClass} />
    </div>
  );
};
