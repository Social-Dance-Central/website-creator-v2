import { useEffect, useRef } from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { useAuthorScriptsPolicy } from "@/components/public/AuthorScriptsContext";
import { InertAuthorScript } from "./InertAuthorScript";

// SECURITY: scriptContent is executed as live <script> tags ON THE EXPORTED SITE
// ONLY (its generated App opts in with RUN_AUTHOR_SCRIPTS). Everywhere else (the
// editor preview and the editor-hosted routes, which share the editor's origin
// and session) the policy is inert: no script element is ever created and the
// block shows InertAuthorScript instead (re-audit R3-H1).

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
  const policy = useAuthorScriptsPolicy();
  const runScripts = policy.run;

  useEffect(() => {
    if (!runScripts || !scriptContent || !containerRef.current) return;
    const containerEl = containerRef.current;

    containerEl.innerHTML = "";

    const tempDiv = new DOMParser().parseFromString(scriptContent, "text/html");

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
  }, [scriptContent, runScripts]);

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

  const block = (
    <div className={wrapperClass || ""}>
      {/* Always empty unless scripts run; hidden so it cannot take the row and
          push the markup aside in the inert (editor) rendering. */}
      <div ref={containerRef} className={policy.run ? containerClass : `${containerClass} hidden`} />
      {nonScriptContent.trim() && (
        <SafeHtml html={nonScriptContent} mode="embed" />
      )}
    </div>
  );

  // Inert (editor) rendering: the note sits full width ABOVE the block, so the
  // aligned flex wrapper only ever lays out the author's markup.
  if (!policy.run && /<script\b/i.test(scriptContent)) {
    return (
      <div className="space-y-4">
        <InertAuthorScript code={scriptContent} labels={policy.labels} />
        {block}
      </div>
    );
  }
  return block;
}
