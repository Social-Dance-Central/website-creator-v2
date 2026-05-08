import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2 } from "lucide-react";

interface DetailItem {
  title: string;
  description: string;
}

interface DetailsEditorProps {
  danceStyles?: string[];
  instructors?: string[];
  djs?: string[];
  dressCode?: string;
  customDetails?: DetailItem[];
  onChange: (field: string, value: unknown) => void;
}

export const DetailsEditor = ({
  danceStyles = [],
  instructors = [],
  djs = [],
  dressCode = "",
  customDetails = [],
  onChange,
}: DetailsEditorProps) => {
  const addItem = (field: string) => {
    const current = field === "customDetails" ? customDetails : (field === "danceStyles" ? danceStyles : field === "instructors" ? instructors : djs);
    if (field === "customDetails") {
      onChange(field, [...current, { title: "", description: "" }]);
    } else {
      onChange(field, [...current, ""]);
    }
  };

  const updateItem = (field: string, index: number, value: unknown) => {
    const current: unknown[] = field === "customDetails" ? [...customDetails] : field === "danceStyles" ? [...danceStyles] : field === "instructors" ? [...instructors] : [...djs];
    current[index] = value;
    onChange(field, current);
  };

  const removeItem = (field: string, index: number) => {
    const current = field === "customDetails" ? customDetails : field === "danceStyles" ? danceStyles : field === "instructors" ? instructors : djs;
    onChange(field, current.filter((_, i: number) => i !== index));
  };

  return (
    <div className="space-y-6">
      {/* Dance Styles */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Dance Styles</Label>
          <Button onClick={() => addItem("danceStyles")} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Add Style
          </Button>
        </div>
        {danceStyles.map((style, index) => (
          <div key={index} className="flex gap-2">
            <Input
              value={style}
              onChange={(e) => updateItem("danceStyles", index, e.target.value)}
              placeholder="e.g., Salsa"
            />
            <Button variant="ghost" size="icon" onClick={() => removeItem("danceStyles", index)} className="text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      {/* Instructors */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Instructors</Label>
          <Button onClick={() => addItem("instructors")} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Add Instructor
          </Button>
        </div>
        {instructors.map((instructor, index) => (
          <div key={index} className="flex gap-2">
            <Input
              value={instructor}
              onChange={(e) => updateItem("instructors", index, e.target.value)}
              placeholder="Instructor name"
            />
            <Button variant="ghost" size="icon" onClick={() => removeItem("instructors", index)} className="text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      {/* DJs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>DJs</Label>
          <Button onClick={() => addItem("djs")} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Add DJ
          </Button>
        </div>
        {djs.map((dj, index) => (
          <div key={index} className="flex gap-2">
            <Input
              value={dj}
              onChange={(e) => updateItem("djs", index, e.target.value)}
              placeholder="DJ name"
            />
            <Button variant="ghost" size="icon" onClick={() => removeItem("djs", index)} className="text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      {/* Dress Code */}
      <div className="space-y-2">
        <Label htmlFor="dress-code">Dress Code</Label>
        <Input
          id="dress-code"
          value={dressCode}
          onChange={(e) => onChange("dressCode", e.target.value)}
          placeholder="e.g., Smart casual"
        />
      </div>

      {/* Custom Details */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Custom Details</Label>
          <Button onClick={() => addItem("customDetails")} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-2" />
            Add Detail
          </Button>
        </div>
        {customDetails.map((detail, index) => (
          <div key={index} className="space-y-2 p-3 border rounded-lg">
            <div className="flex gap-2">
              <Input
                value={detail.title}
                onChange={(e) => updateItem("customDetails", index, { ...detail, title: e.target.value })}
                placeholder="Detail title"
              />
              <Button variant="ghost" size="icon" onClick={() => removeItem("customDetails", index)} className="text-destructive">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <Textarea
              value={detail.description}
              onChange={(e) => updateItem("customDetails", index, { ...detail, description: e.target.value })}
              placeholder="Detail description"
              rows={2}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
