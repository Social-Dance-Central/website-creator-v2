import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import type { FaqItem } from "@/types";

interface InfoSectionProps {
  /** Normalized by `toFaqItems` at the SectionRenderer boundary. */
  items?: FaqItem[];
}

export default function InfoSection({ items: validItems = [] }: InfoSectionProps) {
  if (!validItems.length) {
    return <p className="text-muted-foreground">No information items added yet</p>;
  }

  const defaultIndex = validItems.findIndex((item) => item.openByDefault === true);
  const defaultValue = defaultIndex >= 0 ? [`item-${String(defaultIndex)}`] : [];

  return (
    // `defaultValue` is uncontrolled (applied only at mount). Keying on it forces
    // a remount when the chosen default changes so the live editor preview reflects
    // the toggle, while keeping the accordion interactive on the published page.
    // `hiddenUntilFound` keeps closed answers in the HTML. Without it they are absent from
    // the prerendered page, so crawlers that run no script never read them; it also lets
    // the browser's find-in-page open the matching answer.
    <Accordion
      key={defaultValue[0] ?? "none"}
      defaultValue={defaultValue}
      hiddenUntilFound
      className="w-full gap-4"
    >
      {validItems.map((item, index) => (
        <AccordionItem
          key={index}
          value={`item-${String(index)}`}
          className="border border-border/50 rounded-lg overflow-hidden"
        >
          <AccordionTrigger className="px-4 py-3 bg-muted/30 rounded-none border-transparent hover:no-underline">
            <SafeHtml
              html={parseSimpleMarkdown(item.title)}
              className="font-semibold text-sm"
            />
          </AccordionTrigger>
          {/* `h-auto`: the wrapper's default height is the panel's measured height, which is
              stale in a panel that stays mounted and makes the opening slide stop short. */}
          <AccordionContent className="h-auto px-4 pb-3">
            <SafeHtml
              html={item.content}
              mode="permissive"
              className="rich-text prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current text-muted-foreground [&_a]:text-[color:var(--link-color)] [&_a]:underline [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_li]:mb-1 [&_blockquote]:border-l-4 [&_blockquote]:border-[color:var(--primary-color)] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:my-3 [&_hr]:my-4 [&_hr]:border-[color:var(--border-color)]"
            />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
