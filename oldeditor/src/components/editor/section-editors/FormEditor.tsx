import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, GripVertical, X, Type, Mail, Phone, AlignLeft, ChevronDown, CalendarDays, ListChecks, Upload } from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface FormField {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "textarea" | "select" | "date" | "checkbox" | "file";
  required: boolean;
  options?: string[];
  acceptedFileTypes?: string;
}

interface SpamProtectionSettings {
  enableHoneypot?: boolean;
  enableTimeCheck?: boolean;
  minimumTime?: number;
  maxSubmissionsPerHour?: number;
}

interface FormEditorProps {
  formTitle?: string;
  formDescription?: string;
  fields?: FormField[];
  submitLabel?: string;
  successMessage?: string;
  notificationEmail?: string;
  emailSubject?: string;
  spamProtection?: SpamProtectionSettings;
  onChange: (field: string, value: unknown) => void;
}

const fieldTypeIcons: Record<FormField["type"], React.ReactNode> = {
  text: <Type className="h-3.5 w-3.5" />,
  email: <Mail className="h-3.5 w-3.5" />,
  phone: <Phone className="h-3.5 w-3.5" />,
  textarea: <AlignLeft className="h-3.5 w-3.5" />,
  select: <ChevronDown className="h-3.5 w-3.5" />,
  date: <CalendarDays className="h-3.5 w-3.5" />,
  checkbox: <ListChecks className="h-3.5 w-3.5" />,
  file: <Upload className="h-3.5 w-3.5" />,
};

interface SortableFieldProps {
  field: FormField;
  index: number;
  updateField: <K extends keyof FormField>(index: number, key: K, value: FormField[K]) => void;
  removeField: (index: number) => void;
  addOption: (index: number) => void;
  updateOption: (fieldIndex: number, optionIndex: number, value: string) => void;
  removeOption: (fieldIndex: number, optionIndex: number) => void;
  handleOptionPaste: (fieldIndex: number, optionIndex: number, e: React.ClipboardEvent<HTMLInputElement>) => void;
}

const SortableField = ({ field, index, updateField, removeField, addOption, updateOption, removeOption, handleOptionPaste }: SortableFieldProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const hasOptions = field.type === "select" || field.type === "checkbox";
  const headerLabel = field.label || `Field ${index + 1}`;

  return (
    <Card ref={setNodeRef} style={style} className="p-3 space-y-3">
      <div className="flex items-center gap-2">
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </div>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {fieldTypeIcons[field.type]}
          {headerLabel}
        </span>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <Switch
            checked={field.required}
            onCheckedChange={(checked) => updateField(index, "required", checked)}
          />
          <Label className="text-xs">Required</Label>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => removeField(index)}
          className="text-destructive hover:text-destructive h-8 w-8"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Label</Label>
          <Input
            value={field.label}
            onChange={(e) => updateField(index, "label", e.target.value)}
            placeholder="Field label"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Type</Label>
          <Select value={field.type} onValueChange={(v) => updateField(index, "type", v as FormField["type"])}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text"><span className="flex items-center gap-2"><Type className="h-3.5 w-3.5" /> Text</span></SelectItem>
              <SelectItem value="email"><span className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" /> Email</span></SelectItem>
              <SelectItem value="phone"><span className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" /> Phone</span></SelectItem>
              <SelectItem value="textarea"><span className="flex items-center gap-2"><AlignLeft className="h-3.5 w-3.5" /> Long Text</span></SelectItem>
              <SelectItem value="select"><span className="flex items-center gap-2"><ChevronDown className="h-3.5 w-3.5" /> Dropdown</span></SelectItem>
              <SelectItem value="date"><span className="flex items-center gap-2"><CalendarDays className="h-3.5 w-3.5" /> Date Picker</span></SelectItem>
              <SelectItem value="checkbox"><span className="flex items-center gap-2"><ListChecks className="h-3.5 w-3.5" /> Checkbox</span></SelectItem>
              <SelectItem value="file"><span className="flex items-center gap-2"><Upload className="h-3.5 w-3.5" /> File Upload</span></SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {hasOptions && (
        <div className="space-y-2">
          <Label className="text-xs">Options</Label>
          {(field.options || []).map((option, oIndex) => (
            <div key={oIndex} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-4 text-right shrink-0">{oIndex + 1}</span>
              <Input
                value={option}
                onChange={(e) => updateOption(index, oIndex, e.target.value)}
                onPaste={(e) => handleOptionPaste(index, oIndex, e)}
                placeholder={`Option ${oIndex + 1}`}
                className="h-8 text-sm"
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addOption(index);
                    // Focus new input after render
                    setTimeout(() => {
                      const card = (e.target as HTMLElement).closest("[class*='space-y-2']");
                      if (card) {
                        const inputs = card.querySelectorAll("input");
                        const lastInput = inputs[inputs.length - 1];
                        lastInput?.focus();
                      }
                    }, 50);
                  }
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removeOption(index, oIndex)}
                className="h-6 w-6 shrink-0"
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => addOption(index)}>
            <Plus className="h-3 w-3 mr-1" />
            Add Option
          </Button>
        </div>
      )}

      {field.type === "file" && (
        <div className="space-y-1">
          <Label className="text-xs">Accepted File Types</Label>
          <Input
            value={field.acceptedFileTypes || ""}
            onChange={(e) => updateField(index, "acceptedFileTypes", e.target.value)}
            placeholder=".pdf,.doc,.docx,.jpg,.png"
          />
          <p className="text-xs text-muted-foreground">Leave empty to accept all file types</p>
        </div>
      )}
    </Card>
  );
};

export const FormEditor = ({
  formTitle = "",
  formDescription = "",
  fields = [],
  submitLabel = "Submit",
  successMessage = "Thank you! Your submission has been received.",
  notificationEmail = "",
  emailSubject = "",
  spamProtection = { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
  onChange,
}: FormEditorProps) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  const addField = () => {
    const newField: FormField = {
      id: `field_${Date.now()}`,
      label: "",
      type: "text",
      required: false,
    };
    onChange("fields", [...fields, newField]);
  };

  const updateField = <K extends keyof FormField>(index: number, key: K, value: FormField[K]) => {
    const updated = [...fields];
    updated[index] = { ...updated[index], [key]: value };
    onChange("fields", updated);
  };

  const removeField = (index: number) => {
    onChange("fields", fields.filter((_, i) => i !== index));
  };

  const addOption = (fieldIndex: number) => {
    const updated = [...fields];
    const currentOptions = updated[fieldIndex].options || [];
    updated[fieldIndex] = { ...updated[fieldIndex], options: [...currentOptions, ""] };
    onChange("fields", updated);
  };

  const updateOption = (fieldIndex: number, optionIndex: number, value: string) => {
    const updated = [...fields];
    const currentOptions = [...(updated[fieldIndex].options || [])];
    currentOptions[optionIndex] = value;
    updated[fieldIndex] = { ...updated[fieldIndex], options: currentOptions };
    onChange("fields", updated);
  };

  const removeOption = (fieldIndex: number, optionIndex: number) => {
    const updated = [...fields];
    const currentOptions = (updated[fieldIndex].options || []).filter((_, i) => i !== optionIndex);
    updated[fieldIndex] = { ...updated[fieldIndex], options: currentOptions };
    onChange("fields", updated);
  };

  const handleOptionPaste = (fieldIndex: number, optionIndex: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      // Single-line paste: prevent default and apply manually to avoid
      // browser double-event issues with controlled inputs
      e.preventDefault();
      const input = e.target as HTMLInputElement;
      const before = (input.value || "").slice(0, input.selectionStart ?? 0);
      const after = (input.value || "").slice(input.selectionEnd ?? 0);
      updateOption(fieldIndex, optionIndex, before + (lines[0] || text) + after);
      return;
    }

    // Multi-line paste: each line becomes a separate option
    e.preventDefault();
    const updated = [...fields];
    const currentOptions = [...(updated[fieldIndex].options || [])];
    // Replace current option with first line, insert remaining after it
    currentOptions.splice(optionIndex, 1, ...lines);
    updated[fieldIndex] = { ...updated[fieldIndex], options: currentOptions };
    onChange("fields", updated);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = fields.findIndex((f) => f.id === active.id);
      const newIndex = fields.findIndex((f) => f.id === over.id);
      onChange("fields", arrayMove(fields, oldIndex, newIndex));
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Form Title (optional)</Label>
        <Input
          value={formTitle}
          onChange={(e) => onChange("formTitle", e.target.value)}
          placeholder="Contact Us"
        />
      </div>

      <div className="space-y-2">
        <Label>Description (optional)</Label>
        <Textarea
          value={formDescription}
          onChange={(e) => onChange("formDescription", e.target.value)}
          placeholder="Fill out the form below and we'll get back to you..."
          rows={2}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </div>

      <div className="space-y-2">
        <Label>Form Fields</Label>
        <div className="space-y-3">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
              {fields.map((field, index) => (
                <SortableField
                  key={field.id}
                  field={field}
                  index={index}
                  updateField={updateField}
                  removeField={removeField}
                  addOption={addOption}
                  updateOption={updateOption}
                  removeOption={removeOption}
                  handleOptionPaste={handleOptionPaste}
                />
              ))}
            </SortableContext>
          </DndContext>

          <Button variant="outline" onClick={addField} className="w-full">
            <Plus className="h-4 w-4 mr-2" />
            Add Field
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Submit Button Label</Label>
          <Input
            value={submitLabel}
            onChange={(e) => onChange("submitLabel", e.target.value)}
            placeholder="Submit"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label>Success Message</Label>
        <Textarea
          value={successMessage}
          onChange={(e) => onChange("successMessage", e.target.value)}
          placeholder="Thank you for your submission!"
          rows={2}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </div>

      <div className="space-y-2">
        <Label>
          Notification Email <span className="text-destructive">*</span>
        </Label>
        <Input
          type="email"
          value={notificationEmail}
          onChange={(e) => onChange("notificationEmail", e.target.value)}
          placeholder="notify@example.com"
          className={!notificationEmail ? "border-destructive/50" : ""}
        />
        {!notificationEmail && (
          <p className="text-xs text-destructive">
            Notification email is required for form submissions
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Receive an email notification when someone submits the form
        </p>
      </div>

      {notificationEmail && (
        <div className="space-y-2">
          <Label>Email Subject (optional)</Label>
          <Input
            value={emailSubject}
            onChange={(e) => onChange("emailSubject", e.target.value)}
            placeholder="New Form Submission"
          />
          <p className="text-xs text-muted-foreground">
            Custom subject line for notification emails
          </p>
        </div>
      )}

      {/* Spam Protection Section */}
      <div className="space-y-4 pt-4 border-t">
        <Label className="text-base font-semibold">Spam Protection</Label>
        
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Honeypot Field</Label>
            <p className="text-xs text-muted-foreground">Hidden field that catches bots</p>
          </div>
          <Switch
            checked={spamProtection.enableHoneypot !== false}
            onCheckedChange={(checked) => onChange("spamProtection", { ...spamProtection, enableHoneypot: checked })}
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Time-based Check</Label>
            <p className="text-xs text-muted-foreground">Reject submissions that are too fast</p>
          </div>
          <Switch
            checked={spamProtection.enableTimeCheck !== false}
            onCheckedChange={(checked) => onChange("spamProtection", { ...spamProtection, enableTimeCheck: checked })}
          />
        </div>

        {spamProtection.enableTimeCheck !== false && (
          <div className="space-y-2">
            <Label className="text-sm">Minimum Time (seconds)</Label>
            <Input
              type="number"
              min={1}
              max={30}
              value={spamProtection.minimumTime ?? 3}
              onChange={(e) => onChange("spamProtection", { ...spamProtection, minimumTime: parseInt(e.target.value) || 3 })}
            />
          </div>
        )}

        <div className="space-y-2">
          <Label className="text-sm">Max Submissions per Hour</Label>
          <Input
            type="number"
            min={1}
            max={100}
            value={spamProtection.maxSubmissionsPerHour ?? 5}
            onChange={(e) => onChange("spamProtection", { ...spamProtection, maxSubmissionsPerHour: parseInt(e.target.value) || 5 })}
          />
          <p className="text-xs text-muted-foreground">
            Limit submissions per visitor per hour
          </p>
        </div>
      </div>
    </div>
  );
};
