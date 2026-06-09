import { useEffect, useRef } from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";

// SECURITY: scriptContent is executed as live <script> tags. Only authenticated
// site owners must be allowed to populate this field via the editor.

interface ScriptSectionProps {
  scriptContent?: string;
  alignment?: string;
  isHalfWidth?: boolean;
  isFullWidth?: boolean;
}

export default function ScriptSection({
  scriptContent,
  alignment = "center",
  isHalfWidth = false,
  isFullWidth = false,
}: ScriptSectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scriptContent || !containerRef.current) return;
    const containerEl = containerRef.current;

    containerEl.innerHTML = "";

    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = scriptContent;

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
  }, [scriptContent]);

  if (!scriptContent) {
    return <p className="text-muted-foreground">No script added yet</p>;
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
    ? "script-container w-full"
    : isOriginal
      ? `script-container ${isHalfWidth ? "w-full" : ""}`.trim()
      : "script-container max-w-4xl w-full";

  const nonScriptContent = scriptContent.replace(/<script[\s\S]*?<\/script>/gi, "");

  return (
    <div className={wrapperClass || ""}>
      <div ref={containerRef} className={containerClass} />
      {nonScriptContent.trim() && (
        <SafeHtml html={nonScriptContent} mode="permissive" />
      )}
    </div>
  );
}
