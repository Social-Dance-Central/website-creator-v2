import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface InfoItem {
  title: string;
  content: string;
}

interface InfoSectionProps {
  items?: InfoItem[];
}

export const InfoSection = ({ items = [] }: InfoSectionProps) => {
  if (!items.length) {
    return <p className="text-muted-foreground">No information items added yet</p>;
  }

  return (
    <Accordion type="single" collapsible className="w-full space-y-2">
      {items.map((item, index) => (
        <AccordionItem key={index} value={`item-${index}`} className="border rounded-lg px-4">
          <AccordionTrigger className="text-left font-semibold hover:no-underline">
            {item.title}
          </AccordionTrigger>
          <AccordionContent className="pt-2">
            <div 
              className="prose prose-sm max-w-none prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current text-muted-foreground [&_a]:text-[color:var(--link-color)] [&_a]:underline [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_li]:mb-1 [&_blockquote]:border-l-4 [&_blockquote]:border-[color:var(--primary-color)] [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:my-3 [&_hr]:my-4 [&_hr]:border-[color:var(--border-color)]"
              dangerouslySetInnerHTML={{ __html: item.content }}
            />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
};
