import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, CircleDot, GripVertical } from "lucide-react";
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
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";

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
    <div ref={setNodeRef} style={style} className="space-y-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface p-3">
      <div className="flex items-center gap-2">
        <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing touch-none">
          <GripVertical className="h-4 w-4 text-chrome-ink-3" />
        </div>
        <span className="text-xs text-chrome-ink-3 truncate">
          {field.label !== "" ? field.label : `Field ${String(index + 1)}`}
        </span>
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => { onRemove(index); }}
          className="text-chrome-danger hover:text-chrome-danger h-8 w-8"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FieldRow label="Label">
          <Input
            value={field.label}
            onChange={(e) => { onUpdate(index, "label", e.target.value); }}
            placeholder="Field label"
          />
        </FieldRow>
        <FieldRow label="Type">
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
        </FieldRow>
      </div>

      <ChromeSwitchRow
        label="Required"
        checked={field.required}
        onChange={(v) => { onUpdate(index, "required", v); }}
      />

      {hasOptions && (
        <div className="space-y-2">
          <PanelFieldLabel>Options</PanelFieldLabel>
          <ChromeItemList
            items={field.options ?? []}
            getKey={(_, oi) => String(oi)}
            reorderable={false}
            onAdd={() => { onAddOption(index); }}
            addLabel="Add option"
            emptyLabel="No options yet."
            renderItem={(option, oi) => ({
              icon: <CircleDot />,
              label: option || `Option ${String(oi + 1)}`,
              onDelete: () => { onRemoveOption(index, oi); },
              name: (
                <Input
                  value={option}
                  onChange={(e) => { onUpdateOption(index, oi, e.target.value); }}
                  onPaste={(e) => { onOptionPaste(index, oi, e); }}
                  placeholder={`Option ${String(oi + 1)}`}
                  aria-label={`Option ${String(oi + 1)}`}
                  className="h-[26px] border-0 bg-transparent px-0 text-[13px] font-semibold text-chrome-ink shadow-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onAddOption(index);
                      // Focus the newly added input after render
                      setTimeout(() => {
                        const list = (e.target as HTMLElement).closest("ul");
                        if (list) {
                          const inputs = list.querySelectorAll("input");
                          const lastInput = inputs[inputs.length - 1] as HTMLInputElement | undefined;
                          lastInput?.focus();
                        }
                      }, 50);
                    }
                  }}
                />
              ),
              control: null,
            })}
          />
        </div>
      )}

      {field.type === "file" && (
        <FieldRow label="Accepted file types" help="Leave empty to accept all types">
          <Input
            value={field.acceptedFileTypes ?? ""}
            onChange={(e) => { onUpdate(index, "acceptedFileTypes", e.target.value); }}
            placeholder=".pdf,.doc,.jpg,.png"
          />
        </FieldRow>
      )}
    </div>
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
      <FieldRow label="Form title (optional)">
        <Input
          value={formTitle}
          onChange={(e) => { onContentChange({ formTitle: e.target.value }); }}
          placeholder="Contact Us"
        />
      </FieldRow>

      <FieldRow label="Description (optional)">
        <Textarea
          value={formDescription}
          onChange={(e) => { onContentChange({ formDescription: e.target.value }); }}
          placeholder="Fill out the form below..."
          rows={2}
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <div className="space-y-2">
        <PanelFieldLabel>Form fields</PanelFieldLabel>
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
        <Button variant="secondary" size="sm" onClick={addField}>
          <Plus className="h-4 w-4 mr-2" />
          Add Field
        </Button>
      </div>

      <FieldRow label="Submit button label">
        <Input
          value={submitLabel}
          onChange={(e) => { onContentChange({ submitLabel: e.target.value }); }}
          placeholder="Submit"
        />
      </FieldRow>

      <FieldRow label="Success message">
        <Textarea
          value={successMessage}
          onChange={(e) => { onContentChange({ successMessage: e.target.value }); }}
          placeholder="Thank you for your submission!"
          rows={2}
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow
        label="Notification email *"
        error={notificationEmail === "" ? "Required for form submissions to work" : undefined}
      >
        <Input
          type="email"
          value={notificationEmail}
          onChange={(e) => { onContentChange({ notificationEmail: e.target.value }); }}
          placeholder="notify@example.com"
          className={notificationEmail === "" ? "border-chrome-danger" : ""}
        />
      </FieldRow>

      {notificationEmail !== "" && (
        <FieldRow label="Email subject (optional)">
          <Input
            value={emailSubject}
            onChange={(e) => { onContentChange({ emailSubject: e.target.value }); }}
            placeholder="New Form Submission"
          />
        </FieldRow>
      )}

      <div className="space-y-4 pt-4 border-t border-chrome-line">
        <PanelFieldLabel>Spam protection</PanelFieldLabel>

        <ChromeSwitchRow
          label="Honeypot field"
          help="Hidden field that catches bots"
          checked={spamProtection.enableHoneypot !== false}
          onChange={(v) => { setSpam({ enableHoneypot: v }); }}
        />

        <ChromeSwitchRow
          label="Time-based check"
          help="Reject submissions that are too fast"
          checked={spamProtection.enableTimeCheck !== false}
          onChange={(v) => { setSpam({ enableTimeCheck: v }); }}
        />

        {spamProtection.enableTimeCheck !== false && (
          <FieldRow label="Minimum time (seconds)">
            <Input
              type="number"
              min={1}
              max={30}
              value={spamProtection.minimumTime ?? 3}
              onChange={(e) => { setSpam({ minimumTime: parseInt(e.target.value) || 3 }); }}
            />
          </FieldRow>
        )}

        <FieldRow label="Max submissions per hour" help="Limit submissions per visitor per hour">
          <Input
            type="number"
            min={1}
            max={100}
            value={spamProtection.maxSubmissionsPerHour ?? 5}
            onChange={(e) => { setSpam({ maxSubmissionsPerHour: parseInt(e.target.value) || 5 }); }}
          />
        </FieldRow>
      </div>
    </div>
  );
}
