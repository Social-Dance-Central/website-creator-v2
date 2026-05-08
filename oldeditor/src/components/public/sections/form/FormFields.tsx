import { format } from "date-fns";
import { CalendarIcon, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/public/utils";

interface FormField {
  id: string;
  label: string;
  type: "text" | "email" | "phone" | "textarea" | "select" | "date" | "checkbox" | "file";
  required: boolean;
  options?: string[];
  acceptedFileTypes?: string;
}

interface FormFieldsProps {
  fields: FormField[];
  formData: Record<string, unknown>;
  setFormData: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  errors: Record<string, string>;
  fileNames: Record<string, string>;
  handleFileChange: (fieldId: string, file: File | null, acceptedTypes?: string) => void;
}

export const FormFields = ({
  fields,
  formData,
  setFormData,
  errors,
  fileNames,
  handleFileChange,
}: FormFieldsProps) => {
  const renderField = (field: FormField) => {
    const value = formData[field.id];
    const error = errors[field.id];

    switch (field.type) {
      case "textarea":
        return (
          <Textarea
            value={(value as string) || ""}
            onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
            placeholder={field.label}
            rows={4}
            className={cn("shadow-sm bg-card text-foreground placeholder:text-muted-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors", error && "border-destructive")}
          />
        );

      case "select":
        return (
          <Select value={(value as string) || ""} onValueChange={(v) => setFormData({ ...formData, [field.id]: v })}>
            <SelectTrigger className={cn("h-11 shadow-sm bg-card text-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors", error && "border-destructive")}>
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {(field.options || []).filter(o => o.trim()).map((option) => (
                <SelectItem key={option} value={option} className="py-2.5">
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case "date":
        return (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "w-full justify-start text-left font-normal bg-card text-foreground border-border hover:bg-muted hover:border-border transition-colors",
                  !value && "text-muted-foreground",
                  error && "border-destructive"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {value ? format(value as Date, "PPP") : <span>Pick a date</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={value as Date | undefined}
                onSelect={(date) => setFormData({ ...formData, [field.id]: date })}
                initialFocus
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        );

      case "checkbox": {
        const checkedOptions = Array.isArray(value) ? value as string[] : [];
        return (
          <div>
            {(field.options || []).filter(o => o.trim()).length > 0 ? (
              <div className="rounded-lg border border-border bg-muted p-3 space-y-2">
                {(field.options || []).filter(o => o.trim()).map((option) => {
                  const isChecked = checkedOptions.includes(option);
                  return (
                    <label
                      key={option}
                      htmlFor={`${field.id}-${option}`}
                      className={cn(
                        "flex items-center gap-3 bg-card border rounded-md px-3 py-2.5 cursor-pointer transition-all",
                        isChecked
                          ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
                          : "border-border hover:border-primary/30 hover:bg-primary/5"
                      )}
                    >
                      <Checkbox
                        id={`${field.id}-${option}`}
                        checked={isChecked}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setFormData({ ...formData, [field.id]: [...checkedOptions, option] });
                          } else {
                            setFormData({ ...formData, [field.id]: checkedOptions.filter((o) => o !== option) });
                          }
                        }}
                        className="border-border bg-card data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                      />
                      <span className="text-sm leading-none text-foreground">
                        {option}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <Checkbox
                  id={field.id}
                  checked={!!value}
                  onCheckedChange={(checked) => setFormData({ ...formData, [field.id]: checked })}
                  className="border-border bg-card data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                />
                <label htmlFor={field.id} className="text-sm leading-none text-foreground cursor-pointer">
                  {field.label}
                </label>
              </div>
            )}
          </div>
        );
      }

      case "file":
        return (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                type="file"
                accept={field.acceptedFileTypes || undefined}
                onChange={(e) => handleFileChange(field.id, e.target.files?.[0] || null, field.acceptedFileTypes)}
                className={cn("hidden", error && "border-destructive")}
                id={`file-${field.id}`}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full bg-card text-foreground border-border hover:bg-muted hover:border-border transition-colors"
                onClick={() => document.getElementById(`file-${field.id}`)?.click()}
              >
                <Upload className="h-4 w-4 mr-2" />
                {fileNames[field.id] || "Choose file"}
              </Button>
              {fileNames[field.id] && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleFileChange(field.id, null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {field.acceptedFileTypes && (
              <p className="text-xs text-muted-foreground">Accepted: {field.acceptedFileTypes}</p>
            )}
          </div>
        );

      default:
        return (
          <Input
            type={field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text"}
            value={(value as string) || ""}
            onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
            placeholder={field.label}
            className={cn("h-11 shadow-sm bg-card text-foreground placeholder:text-muted-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors", error && "border-destructive")}
          />
        );
    }
  };

  return (
    <>
      {fields.map((field) => (
        <div key={field.id} className="space-y-2">
          {field.type !== "checkbox" && (
            <Label className="text-foreground">
              {field.label}
              {field.required && <span className="text-destructive ml-1">*</span>}
            </Label>
          )}
          {field.type === "checkbox" && field.options && field.options.length > 0 && (
            <Label className="text-foreground">
              {field.label}
              {field.required && <span className="text-destructive ml-1">*</span>}
            </Label>
          )}
          {renderField(field)}
          {errors[field.id] && (
            <p className="text-sm text-destructive">{errors[field.id]}</p>
          )}
        </div>
      ))}
    </>
  );
};
