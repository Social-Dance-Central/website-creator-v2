import { SafeHtml } from "@/components/shared/SafeHtml";

interface AboutSectionProps {
  content?: string;
}

export default function AboutSection({ content }: AboutSectionProps) {
  const displayContent = content ?? "<p>No content available</p>";

  return (
    <div className="prose prose-lg max-w-none prose-headings:text-[color:var(--text-color)] prose-p:text-[color:var(--text-color)] prose-strong:text-inherit prose-em:text-inherit prose-li:text-[color:var(--text-color)] prose-blockquote:text-[color:var(--text-color)] prose-blockquote:border-[color:var(--primary-color)]">
      <SafeHtml
        html={displayContent}
        mode="permissive"
        className="rich-text [&_a]:text-[color:var(--link-color)] [&_a]:underline [&_a]:break-words [&_h1]:text-2xl [&_h1]:sm:text-3xl [&_h1]:font-bold [&_h1]:mb-4 [&_h1]:text-[color:var(--heading-color)] [&_h2]:text-xl [&_h2]:sm:text-2xl [&_h2]:font-semibold [&_h2]:mb-3 [&_h2]:text-[color:var(--heading-color)] [&_h3]:text-lg [&_h3]:sm:text-xl [&_h3]:font-medium [&_h3]:mb-2 [&_h3]:text-[color:var(--heading-color)] [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_li]:mb-1 [&_blockquote]:border-l-4 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:my-4 [&_hr]:my-6 [&_hr]:border-[color:var(--border-color)] [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:inline [&_img]:align-middle break-words"
      />
    </div>
  );
}
