import { RichTextContent } from "@/components/shared/RichTextContent";

interface AboutSectionProps {
  content?: string;
}

export default function AboutSection({ content }: AboutSectionProps) {
  const displayContent = content ?? "<p>No content available</p>";

  return <RichTextContent html={displayContent} />;
}
