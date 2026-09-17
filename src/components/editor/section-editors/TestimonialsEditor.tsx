import { Input } from "@/components/ui/input";
import { Quote, Star } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { FieldRow } from "@/components/editor/shared/FieldRow";

interface Testimonial {
  id?: string;
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

interface TestimonialsEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function TestimonialsEditor({ pageId, content, onContentChange }: TestimonialsEditorProps) {
  const testimonials: Testimonial[] = Array.isArray(content.testimonials)
    ? (content.testimonials as Testimonial[])
    : [];

  const save = (updated: Testimonial[]) => { onContentChange({ testimonials: updated }); };

  const addTestimonial = () => { save([...testimonials, { id: crypto.randomUUID(), quote: "", authorName: "" }]); };

  const updateTestimonial = <K extends keyof Testimonial>(index: number, field: K, value: Testimonial[K]) => {
    const existing = testimonials[index];
    if (!existing) return;
    const updated = [...testimonials];
    updated[index] = { ...existing, [field]: value };
    save(updated);
  };

  const removeTestimonial = (index: number) => { save(testimonials.filter((_, i) => i !== index)); };

  const reorder = (from: number, to: number) => {
    const updated = [...testimonials];
    const [moved] = updated.splice(from, 1);
    if (moved) updated.splice(to, 0, moved);
    save(updated);
  };

  return (
    <ChromeItemList
      items={testimonials}
      getKey={(testimonial, i) => testimonial.id ?? String(i)}
      onReorder={reorder}
      onAdd={addTestimonial}
      addLabel="Add testimonial"
      emptyLabel="No testimonials yet"
      renderItem={(testimonial, index) => ({
        icon: <Quote />,
        label: testimonial.authorName || `Testimonial ${String(index + 1)}`,
        onDelete: () => { removeTestimonial(index); },
        name: (
          <InlineTitleInput
            value={testimonial.authorName}
            onChange={(e) => { updateTestimonial(index, "authorName", e.target.value); }}
            placeholder="Author name"
            aria-label={`Testimonial ${String(index + 1)} author name`}
          />
        ),
        control: (
          <div className="space-y-3">
            <FieldRow label="Quote">
              <RichTextEditor
                content={testimonial.quote}
                onChange={(v) => { updateTestimonial(index, "quote", v); }}
                minHeight="100px"
                pageId={pageId}
              />
            </FieldRow>

            <FieldRow label="Title / role">
              <Input
                value={testimonial.authorTitle ?? ""}
                onChange={(e) => { updateTestimonial(index, "authorTitle", e.target.value); }}
                placeholder="Dance Instructor"
              />
            </FieldRow>

            <FieldRow label="Rating" help="Click a star to set, click it again to clear">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${String(star)} star${star === 1 ? "" : "s"}`}
                    onClick={() => { updateTestimonial(index, "rating", testimonial.rating === star ? undefined : star); }}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star className={`h-5 w-5 ${testimonial.rating !== undefined && star <= testimonial.rating ? "fill-yellow-400 text-yellow-400" : "text-chrome-ink-3"}`} />
                  </button>
                ))}
              </div>
            </FieldRow>

            <ImageUpload
              label="Author photo"
              value={testimonial.authorImage ?? ""}
              onChange={(url) => { updateTestimonial(index, "authorImage", url); }}
              pageId={pageId}
            />
          </div>
        ),
      })}
    />
  );
}
