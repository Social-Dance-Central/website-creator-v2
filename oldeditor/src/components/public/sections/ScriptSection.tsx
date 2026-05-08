import { useEffect, useRef } from "react";

interface ScriptSectionProps {
  scriptContent?: string;
  alignment?: "none" | "left" | "center" | "right";
  isHalfWidth?: boolean;
}

export const ScriptSection = ({ scriptContent, alignment = "center", isHalfWidth = false }: ScriptSectionProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scriptContent || !containerRef.current) return;

    // Clear previous content
    containerRef.current.innerHTML = "";

    // Parse and execute scripts
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = scriptContent;

    // Extract scripts and re-add them to execute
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
    const nonScriptContent = scriptContent.replace(/<script[\s\S]*?<\/script>/gi, "");
    if (nonScriptContent.trim()) {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = nonScriptContent;
      containerRef.current?.appendChild(wrapper);
    }
  }, [scriptContent]);

  if (!scriptContent) {
    return <p className="text-muted-foreground">No script added yet</p>;
  }

  // Compute alignment classes - "none"/undefined means original layout (no flex alignment)
  const isOriginal = alignment === "none" || !alignment;
  const alignmentClass = alignment === "left" 
    ? "justify-start" 
    : alignment === "right" 
      ? "justify-end" 
      : "justify-center";

  // Half-width cards need overflow constraints
  const overflowClass = isHalfWidth ? "overflow-hidden w-full" : "";

  // Single render path: containerRef element never unmounts, only wrapper classes change
  const wrapperClass = isOriginal 
    ? overflowClass 
    : `flex ${alignmentClass} ${overflowClass}`.trim();
  const containerClass = isOriginal 
    ? `script-container ${isHalfWidth ? "w-full" : ""}`.trim()
    : `script-container max-w-4xl w-full`.trim();

  return (
    <div className={wrapperClass || ""}>
      <div ref={containerRef} className={containerClass} />
    </div>
  );
};
