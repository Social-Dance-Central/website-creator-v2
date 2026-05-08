import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Plus, Trash2, Star } from "lucide-react";
import { ImageUpload } from "../ImageUpload";
import { RichTextEditor } from "../RichTextEditor";

interface Testimonial {
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

interface TestimonialsEditorProps {
  testimonials?: Testimonial[];
  onChange: (testimonials: Testimonial[]) => void;
  /** Page ID for storage path organization */
  pageId?: string;
  themeTextColor?: string;
  themeBackground?: string;
  themeCardBackground?: string;
}

export const TestimonialsEditor = ({ testimonials = [], onChange, pageId, themeTextColor, themeBackground, themeCardBackground }: TestimonialsEditorProps) => {
  const addTestimonial = () => {
    onChange([...testimonials, { quote: "", authorName: "" }]);
  };

  const updateTestimonial = <K extends keyof Testimonial>(index: number, field: K, value: Testimonial[K]) => {
    const updated = [...testimonials];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const removeTestimonial = (index: number) => {
    onChange(testimonials.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      {testimonials.map((testimonial, index) => (
        <Card key={index} className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Testimonial {index + 1}</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => removeTestimonial(index)}
              className="text-destructive hover:text-destructive h-8 w-8"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          <div className="space-y-2">
            <Label>Quote</Label>
            <RichTextEditor
              content={testimonial.quote}
              onChange={(value) => updateTestimonial(index, "quote", value)}
              minHeight="100px"
              pageId={pageId}
              themeTextColor={themeTextColor}
              themeBackground={themeBackground}
              themeCardBackground={themeCardBackground}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Author Name</Label>
              <Input
                value={testimonial.authorName}
                onChange={(e) => updateTestimonial(index, "authorName", e.target.value)}
                placeholder="John Doe"
              />
            </div>
            <div className="space-y-2">
              <Label>Title/Role (optional)</Label>
              <Input
                value={testimonial.authorTitle || ""}
                onChange={(e) => updateTestimonial(index, "authorTitle", e.target.value)}
                placeholder="Dance Instructor"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Rating (optional)</Label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => {
                    const newRating = testimonial.rating === star ? undefined : star;
                    updateTestimonial(index, "rating", newRating);
                  }}
                  className="p-1 hover:scale-110 transition-transform"
                >
                  <Star
                    className={`h-5 w-5 ${
                      testimonial.rating && star <= testimonial.rating
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-muted-foreground"
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Click a star to set rating, click again to remove</p>
          </div>

          <ImageUpload
            label="Author Photo (optional)"
            value={testimonial.authorImage || ""}
            onChange={(url) => updateTestimonial(index, "authorImage", url)}
            pageId={pageId}
          />
        </Card>
      ))}

      <Button variant="outline" onClick={addTestimonial} className="w-full">
        <Plus className="h-4 w-4 mr-2" />
        Add Testimonial
      </Button>
    </div>
  );
};
