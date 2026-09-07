import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Plus, Trash2, Star } from "lucide-react";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { FieldRow } from "@/components/editor/shared/FieldRow";

interface Testimonial {
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

interface TestimonialsEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function TestimonialsEditor({ sectionId, content, onContentChange }: TestimonialsEditorProps) {
  const testimonials: Testimonial[] = Array.isArray(content.testimonials)
    ? (content.testimonials as Testimonial[])
    : [];

  const save = (updated: Testimonial[]) => { onContentChange({ testimonials: updated }); };

  const addTestimonial = () => { save([...testimonials, { quote: "", authorName: "" }]); };

  const updateTestimonial = <K extends keyof Testimonial>(index: number, field: K, value: Testimonial[K]) => {
    const existing = testimonials[index];
    if (!existing) return;
    const updated = [...testimonials];
    updated[index] = { ...existing, [field]: value };
    save(updated);
  };

  const removeTestimonial = (index: number) => { save(testimonials.filter((_, i) => i !== index)); };

  return (
    <div className="space-y-4">
      {testimonials.map((testimonial, index) => (
        <Card key={index} className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Testimonial {index + 1}</span>
            <Button variant="ghost" size="icon" onClick={() => { removeTestimonial(index); }} className="text-chrome-danger hover:bg-chrome-danger-bg h-8 w-8">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          <FieldRow label="Quote">
            <RichTextEditor
              content={testimonial.quote}
              onChange={(v) => { updateTestimonial(index, "quote", v); }}
              minHeight="100px"
            />
          </FieldRow>

          <div className="grid grid-cols-2 gap-3">
            <FieldRow label="Author Name">
              <Input
                value={testimonial.authorName}
                onChange={(e) => { updateTestimonial(index, "authorName", e.target.value); }}
                placeholder="John Doe"
              />
            </FieldRow>
            <FieldRow label="Title/Role">
              <Input
                value={testimonial.authorTitle ?? ""}
                onChange={(e) => { updateTestimonial(index, "authorTitle", e.target.value); }}
                placeholder="Dance Instructor"
              />
            </FieldRow>
          </div>

          <div className="space-y-2">
            <Label>Rating (optional)</Label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => { updateTestimonial(index, "rating", testimonial.rating === star ? undefined : star); }}
                  className="p-1 hover:scale-110 transition-transform"
                >
                  <Star className={`h-5 w-5 ${testimonial.rating !== undefined && star <= testimonial.rating ? "fill-yellow-400 text-yellow-400" : "text-chrome-ink-3"}`} />
                </button>
              ))}
            </div>
            <p className="text-xs text-chrome-ink-3">Click a star to set rating, click again to remove</p>
          </div>

          <ImageUpload
            label="Author Photo (optional)"
            value={testimonial.authorImage ?? ""}
            onChange={(url) => { updateTestimonial(index, "authorImage", url); }}
            pageId={sectionId}
          />
        </Card>
      ))}

      <Button variant="outline" onClick={addTestimonial} className="w-full">
        <Plus className="h-4 w-4 mr-2" />Add Testimonial
      </Button>
    </div>
  );
}
