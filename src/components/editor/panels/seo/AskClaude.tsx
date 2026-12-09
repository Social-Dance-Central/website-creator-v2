/**
 * @file AskClaude.tsx
 * @description The one button that hands a job to the owner's Claude (owner decision 2026-12-09:
 * one sentence, no settings): it opens the Claude app with the sentence typed in, then says what to
 * do there. Claude does the job through the editor's connector (server/web/mcp). Shared by the two
 * groups of the Analytics tab that Claude can work on: "Search & AI visibility" and "SEO score &
 * preview".
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { cn } from "@/lib/utils";

interface AskClaudeProps {
  /** What the person says to Claude; it names the site. */
  sentence: string;
  /** What to expect, before pressing. */
  note: string;
  /** What happens next, once Claude is open. */
  next: string;
  /** Something else is the next step in this group, so this button steps back. */
  quiet?: boolean;
}

export function AskClaude({ sentence, note, next, quiet = false }: AskClaudeProps) {
  const { t } = useTranslation("editor");
  const [opened, setOpened] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(sentence).then(
      () => { toast.success(t("Copied. Paste it into Claude.")); },
      () => { toast.error(t("Could not copy. Select the sentence and copy it by hand.")); },
    );
  };
  // Opening Claude also copies the sentence, in case Claude does not fill it in.
  const open = () => {
    setOpened(true);
    void navigator.clipboard.writeText(sentence).catch(() => undefined);
  };
  return (
    <>
      {/* The desktop app's documented deep link: it opens a new chat with the sentence typed in. */}
      <a
        href={`claude://claude.ai/new?q=${encodeURIComponent(sentence)}`}
        className={cn(buttonVariants({ size: "sm", variant: quiet ? "secondary" : "default" }), "w-full")}
        onClick={open}
      >
        <Sparkles className="mr-2 h-4 w-4" aria-hidden />
        {t("Improve with Claude")}
      </a>
      {opened ? (
        <PanelCallout tone="info" role="status" lead={t("Press Enter in Claude to start")}>
          <p>{next}</p>
          <p className="rounded-md border border-chrome-line bg-chrome-surface-2 px-2 py-1.5 font-medium">{sentence}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button type="button" size="sm" variant="secondary" onClick={copy}>
              <Copy className="mr-2 h-4 w-4" aria-hidden />
              {t("Copy the sentence")}
            </Button>
            <a
              href={`https://claude.ai/new?q=${encodeURIComponent(sentence)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
              onClick={open}
            >
              {t("Use claude.ai instead")}
            </a>
          </div>
        </PanelCallout>
      ) : (
        <PanelNote>{note}</PanelNote>
      )}
    </>
  );
}
