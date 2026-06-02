import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, X, GripVertical } from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type FieldType = "text" | "email" | "phone" | "textarea" | "select" | "date" | "checkbox" | "file";

interface FormField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  acceptedFileTypes?: string;
}

interface SpamProtection {
  enableHoneypot?: boolean;
  enableTimeCheck?: boolean;
  minimumTime?: number;
  maxSubmissionsPerHour?: number;
}

interface FormEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

interface SortableFieldProps {
  field: FormField;
  index: number;
  onUpdate: <K extends keyof FormField>(index: number, key: K, value: FormField[K]) => void;
  onRemove: (index: number) => void;
  onAddOption: (index: number) => void;
  onUpdateOption: (fi: number, oi: number, value: string) => void;
  onRemoveOption: (fi: number, oi: number) => void;
  onOptionPaste: (fi: number, oi: number, e: React.ClipboardEvent<HTMLInputElement>) => void;
}

function SortableField({ field, index, onUpdate, onRemove, onAddOption, onUpdateOption, onRemoveOption, onOptionPaste }: SortableFieldProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const hasOptions = field.type === "select" || field.type === "checkbox";

  return (
    <Card ref={setNodeRef} style={style} className="p-3 space-y-3">
      <div className="flex items-center gap-2">
        <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing touch-none">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </div>
        <span className="text-xs text-muted-foreground truncate">
          {field.label !== "" ? field.label : `Field ${String(index + 1)}`}
        </span>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <Switch
            checked={field.required}
            onCheckedChange={(v) => { onUpdate(index, "required", v); }}
          />
          <Label className="text-xs">Required</Label>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => { onRemove(index); }}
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
            onChange={(e) => { onUpdate(index, "label", e.target.value); }}
            placeholder="Field label"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Type</Label>
          <Select value={field.type} onValueChange={(v) => { onUpdate(index, "type", v as FieldType); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="text">Text</SelectItem>
              <SelectItem value="email">Email</SelectItem>
              <SelectItem value="phone">Phone</SelectItem>
              <SelectItem value="textarea">Long Text</SelectItem>
              <SelectItem value="select">Dropdown</SelectItem>
              <SelectItem value="date">Date Picker</SelectItem>
              <SelectItem value="checkbox">Checkbox</SelectItem>
              <SelectItem value="file">File Upload</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {hasOptions && (
        <div className="space-y-2">
          <Label className="text-xs">Options</Label>
          {(field.options ?? []).map((option, oi) => (
            <div key={oi} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-4 text-right shrink-0">{oi + 1}</span>
              <Input
                value={option}
                onChange={(e) => { onUpdateOption(index, oi, e.target.value); }}
                onPaste={(e) => { onOptionPaste(index, oi, e); }}
                placeholder={`Option ${String(oi + 1)}`}
                className="h-8 text-sm"
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onAddOption(index);
                    // Focus the newly added input after render
                    setTimeout(() => {
                      const card = (e.target as HTMLElement).closest(".space-y-2");
                      if (card) {
                        const inputs = card.querySelectorAll("input");
                        const lastInput = inputs[inputs.length - 1] as HTMLInputElement | undefined;
                        lastInput?.focus();
                      }
                    }, 50);
                  }
                }}
              />
              <Button variant="ghost" size="icon" onClick={() => { onRemoveOption(index, oi); }} className="h-6 w-6 shrink-0">
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => { onAddOption(index); }}>
            <Plus className="h-3 w-3 mr-1" />
            Add Option
          </Button>
        </div>
      )}

      {field.type === "file" && (
        <div className="space-y-1">
          <Label className="text-xs">Accepted File Types</Label>
          <Input
            value={field.acceptedFileTypes ?? ""}
            onChange={(e) => { onUpdate(index, "acceptedFileTypes", e.target.value); }}
            placeholder=".pdf,.doc,.jpg,.png"
          />
          <p className="text-xs text-muted-foreground">Leave empty to accept all types</p>
        </div>
      )}
    </Card>
  );
}

export default function FormEditor({ content, onContentChange }: FormEditorProps) {
  const fields = Array.isArray(content.fields) ? (content.fields as FormField[]) : [];
  const formTitle = typeof content.formTitle === "string" ? content.formTitle : "";
  const formDescription = typeof content.formDescription === "string" ? content.formDescription : "";
  const submitLabel = typeof content.submitLabel === "string" ? content.submitLabel : "Submit";
  const successMessage = typeof content.successMessage === "string" ? content.successMessage : "Thank you! Your submission has been received.";
  const notificationEmail = typeof content.notificationEmail === "string" ? content.notificationEmail : "";
  const emailSubject = typeof content.emailSubject === "string" ? content.emailSubject : "";
  const spamProtection: SpamProtection = typeof content.spamProtection === "object" && content.spamProtection !== null
    ? (content.spamProtection as SpamProtection)
    : { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const setFields = (updated: FormField[]) => { onContentChange({ fields: updated }); };

  const addField = () => {
    setFields([...fields, { id: `field_${String(Date.now())}`, label: "", type: "text", required: false }]);
  };

  const updateField = <K extends keyof FormField>(index: number, key: K, value: FormField[K]) => {
    setFields(fields.map((f, i) => (i === index ? { ...f, [key]: value } : f)));
  };

  const removeField = (index: number) => { setFields(fields.filter((_, i) => i !== index)); };

  const addOption = (fi: number) => {
    setFields(fields.map((f, i) => (i === fi ? { ...f, options: [...(f.options ?? []), ""] } : f)));
  };

  const updateOption = (fi: number, oi: number, value: string) => {
    setFields(fields.map((f, i) => {
      if (i !== fi) return f;
      const options = [...(f.options ?? [])];
      options[oi] = value;
      return { ...f, options };
    }));
  };

  const removeOption = (fi: number, oi: number) => {
    setFields(fields.map((f, i) =>
      i === fi ? { ...f, options: (f.options ?? []).filter((_, idx) => idx !== oi) } : f,
    ));
  };

  const handleOptionPaste = (fi: number, oi: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      // Single-line paste: apply manually to avoid browser double-event issues
      e.preventDefault();
      const input = e.target as HTMLInputElement;
      const before = input.value.slice(0, input.selectionStart ?? 0);
      const after = input.value.slice(input.selectionEnd ?? 0);
      updateOption(fi, oi, before + (lines[0] ?? text) + after);
      return;
    }

    // Multi-line paste: each line becomes a separate option
    e.preventDefault();
    setFields(fields.map((f, i) => {
      if (i !== fi) return f;
      const currentOptions = [...(f.options ?? [])];
      currentOptions.splice(oi, 1, ...lines);
      return { ...f, options: currentOptions };
    }));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = fields.findIndex((f) => f.id === active.id);
      const newIndex = fields.findIndex((f) => f.id === over.id);
      setFields(arrayMove(fields, oldIndex, newIndex));
    }
  };

  const setSpam = (updates: Partial<SpamProtection>) => {
    onContentChange({ spamProtection: { ...spamProtection, ...updates } });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Form Title (optional)</Label>
        <Input
          value={formTitle}
          onChange={(e) => { onContentChange({ formTitle: e.target.value }); }}
          placeholder="Contact Us"
        />
      </div>

      <div className="space-y-2">
        <Label>Description (optional)</Label>
        <Textarea
          value={formDescription}
          onChange={(e) => { onContentChange({ formDescription: e.target.value }); }}
          placeholder="Fill out the form below..."
          rows={2}
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </div>

      <div className="space-y-2">
        <Label>Form Fields</Label>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {fields.map((field, index) => (
                <SortableField
                  key={field.id}
                  field={field}
                  index={index}
                  onUpdate={updateField}
                  onRemove={removeField}
                  onAddOption={addOption}
                  onUpdateOption={updateOption}
                  onRemoveOption={removeOption}
                  onOptionPaste={handleOptionPaste}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
        <Button variant="outline" onClick={addField} className="w-full">
          <Plus className="h-4 w-4 mr-2" />
          Add Field
        </Button>
      </div>

      <div className="space-y-2">
        <Label>Submit Button Label</Label>
        <Input
          value={submitLabel}
          onChange={(e) => { onContentChange({ submitLabel: e.target.value }); }}
          placeholder="Submit"
        />
      </div>

      <div className="space-y-2">
        <Label>Success Message</Label>
        <Textarea
          value={successMessage}
          onChange={(e) => { onContentChange({ successMessage: e.target.value }); }}
          placeholder="Thank you for your submission!"
          rows={2}
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </div>

      <div className="space-y-2">
        <Label>
          Notification Email <span className="text-destructive">*</span>
        </Label>
        <Input
          type="email"
          value={notificationEmail}
          onChange={(e) => { onContentChange({ notificationEmail: e.target.value }); }}
          placeholder="notify@example.com"
          className={notificationEmail === "" ? "border-destructive/50" : ""}
        />
        {notificationEmail === "" && (
          <p className="text-xs text-destructive">Required for form submissions to work</p>
        )}
      </div>

      {notificationEmail !== "" && (
        <div className="space-y-2">
          <Label>Email Subject (optional)</Label>
          <Input
            value={emailSubject}
            onChange={(e) => { onContentChange({ emailSubject: e.target.value }); }}
            placeholder="New Form Submission"
          />
        </div>
      )}

      <div className="space-y-4 pt-4 border-t">
        <Label className="text-base font-semibold">Spam Protection</Label>

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Honeypot Field</Label>
            <p className="text-xs text-muted-foreground">Hidden field that catches bots</p>
          </div>
          <Switch
            checked={spamProtection.enableHoneypot !== false}
            onCheckedChange={(v) => { setSpam({ enableHoneypot: v }); }}
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Time-based Check</Label>
            <p className="text-xs text-muted-foreground">Reject submissions that are too fast</p>
          </div>
          <Switch
            checked={spamProtection.enableTimeCheck !== false}
            onCheckedChange={(v) => { setSpam({ enableTimeCheck: v }); }}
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
              onChange={(e) => { setSpam({ minimumTime: parseInt(e.target.value) || 3 }); }}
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
            onChange={(e) => { setSpam({ maxSubmissionsPerHour: parseInt(e.target.value) || 5 }); }}
          />
          <p className="text-xs text-muted-foreground">Limit submissions per visitor per hour</p>
        </div>
      </div>
    </div>
  );
}
