import { useState, useRef, useEffect, useId } from "react";
import { Loader2, CheckCircle, Upload, X, CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t as uiString, tf as uiStringf } from "@/lib/public/ui-strings";
import { track } from "@/lib/public/analytics";
import { timeoutSignal } from "@/lib/public/timeout-signal";
import { DEFAULT_SPAM_PROTECTION } from "@/lib/public/section-items";
import type { FormField, SpamProtection } from "@/types";

/** How long the submit request may take before the visitor is told it timed out. */
const FORM_SUBMIT_TIMEOUT_MS = 20_000;

interface FormSectionProps {
  formTitle?: string;
  formDescription?: string;
  /** Normalized by `toFormFields` at the SectionRenderer boundary. */
  fields?: FormField[];
  submitLabel?: string;
  successMessage?: string;
  /**
   * Label of the button that returns to the form after a successful send.
   * Empty/undefined falls back to a built-in translation in the page language.
   */
  resetLabel?: string;
  // Notification recipient/subject and page title are resolved server-side
  // by pageId/sectionId at submit time — never passed to (or used by) this
  // client component.
  pageId?: string;
  sectionId?: string;
  spamProtection?: SpamProtection;
}

function cls(...classes: (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export default function FormSection({
  formTitle,
  formDescription,
  fields: normalizedFields = [],
  submitLabel = "Submit",
  successMessage = "Thank you! Your submission has been received.",
  resetLabel,
  pageId,
  sectionId,
  spamProtection = DEFAULT_SPAM_PROTECTION,
}: FormSectionProps) {
  const previewDoc = usePreviewDocument();
  const lang = usePublicLanguageCode();
  const resetButtonLabel = resetLabel?.trim() || uiString("formSubmitAnother", lang);

  // Unique prefix so label/control ids stay distinct when the same form
  // (or multiple forms sharing field ids) renders more than once per page.
  const uid = useId();
  const fieldElementId = (fieldId: string) => `${uid}-${fieldId}`;

  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [fileNames, setFileNames] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const loadTimeRef = useRef(Date.now());

  useEffect(() => {
    loadTimeRef.current = Date.now();
  }, []);

  if (!normalizedFields.length) {
    return <p className="text-muted-foreground">No form fields added yet</p>;
  }

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    for (const field of normalizedFields) {
      if (!field.required) continue;
      const value = formData[field.id];
      if (field.type === "checkbox") {
        const arr = Array.isArray(value) ? value : [];
        if (arr.length === 0) newErrors[field.id] = `${field.label} is required`;
      } else if (value === undefined || value === "" || value === null) {
        newErrors[field.id] = `${field.label} is required`;
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (spamProtection.enableHoneypot && honeypot) return;
    if (spamProtection.enableTimeCheck) {
      const elapsed = (Date.now() - loadTimeRef.current) / 1000;
      const minTime = spamProtection.minimumTime ?? 3;
      if (elapsed < minTime) {
        setErrors({ _form: "Please take a moment to complete the form." });
        return;
      }
    }

    if (!validate()) return;

    setIsSubmitting(true);
    setErrors({});

    // A stalled request (flaky mobile network) must end with a message, not a spinner forever.
    const timeout = timeoutSignal(FORM_SUBMIT_TIMEOUT_MS);
    try {
      const payload = { formData, pageId, sectionId };

      const res = await fetch("/api/v1/submit-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: timeout.signal,
      });

      if (!res.ok) {
        setErrors({ _form: "Submission failed. Please try again." });
      } else {
        setIsSubmitted(true);
        // Report a successful submit as a lead (consent-gated, preview-safe — see analytics.ts).
        track({ name: "form_submit" });
      }
    } catch {
      setErrors({ _form: timeout.signal.aborted ? uiString("formTimedOut", lang) : "Network error. Please try again." });
    } finally {
      timeout.clear();
      setIsSubmitting(false);
    }
  };

  const handleFileChange = (fieldId: string, file: File | null, acceptedTypes?: string) => {
    if (!file) {
      setFormData((prev) => ({ ...prev, [fieldId]: undefined }));
      setFileNames((prev) => ({ ...prev, [fieldId]: "" }));
      return;
    }

    if (acceptedTypes) {
      const extensions = acceptedTypes.split(",").map((t) => t.trim().toLowerCase());
      const fileExt = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
      // Mirror the native <input accept> matching rules: a wildcard MIME
      // (`image/*`) matches by type prefix, a full MIME (`image/png`) matches
      // exactly, and a dot-less extension (`jpg`) is normalized to `.jpg`
      // before comparing against the file's extension.
      const ok = extensions.some((ext) => {
        if (ext.endsWith("/*")) return file.type.startsWith(ext.slice(0, -1));
        if (ext.includes("/")) return ext === file.type;
        const dotted = ext.startsWith(".") ? ext : `.${ext}`;
        return dotted === fileExt;
      });
      if (!ok) {
        setErrors((prev) => ({ ...prev, [fieldId]: `Please upload: ${acceptedTypes}` }));
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = () => {
      setFormData((prev) => ({
        ...prev,
        [fieldId]: { name: file.name, data: reader.result, type: file.type },
      }));
      setFileNames((prev) => ({ ...prev, [fieldId]: file.name }));
      setErrors((prev) => ({ ...prev, [fieldId]: "" }));
    };
    reader.readAsDataURL(file);
  };

  if (isSubmitted) {
    return (
      <div className="text-center py-8">
        <CheckCircle className="h-16 w-16 text-green-500 mx-auto mb-4" />
        <p className="text-lg font-medium">{successMessage}</p>
        <Button
          variant="outline"
          onClick={() => {
            setIsSubmitted(false);
            setFormData({});
            setFileNames({});
            setErrors({});
          }}
          className="mt-4 bg-white/10 border-current hover:bg-white/20"
        >
          {resetButtonLabel}
        </Button>
      </div>
    );
  }

  const renderField = (field: FormField) => {
    const value = formData[field.id];
    const error = errors[field.id];
    const controlId = fieldElementId(field.id);

    switch (field.type) {
      case "textarea":
        return (
          <Textarea
            id={controlId}
            value={typeof value === "string" ? value : ""}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              setFormData((prev) => ({ ...prev, [field.id]: e.target.value }));
            }}
            placeholder={field.label}
            rows={4}
            className={cls(
              "shadow-sm bg-card text-foreground placeholder:text-muted-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors",
              !!error && "border-destructive",
            )}
          />
        );

      case "select":
        return (
          <Select
            value={typeof value === "string" ? value : ""}
            onValueChange={(v) => {
              setFormData((prev) => ({ ...prev, [field.id]: v ?? "" }));
            }}
          >
            <SelectTrigger
              id={controlId}
              className={cls(
                "h-11 shadow-sm bg-card text-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors",
                !!error && "border-destructive",
              )}
            >
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {(field.options ?? []).filter((o) => o.trim()).map((option) => (
                <SelectItem key={option} value={option} className="py-2.5">
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case "date":
        return (
          <div className="relative">
            <Input
              id={controlId}
              type="date"
              value={typeof value === "string" ? value : ""}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setFormData((prev) => ({ ...prev, [field.id]: e.target.value }));
              }}
              className={cls(
                "h-11 shadow-sm bg-card text-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors",
                !!error && "border-destructive",
              )}
            />
            <CalendarIcon className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          </div>
        );

      case "checkbox": {
        const checkedOptions = Array.isArray(value) ? (value as string[]) : [];
        const hasOptions = (field.options ?? []).filter((o) => o.trim()).length > 0;
        return (
          <div>
            {hasOptions ? (
              <div className="rounded-lg border border-border bg-muted p-3 space-y-2">
                {(field.options ?? []).filter((o) => o.trim()).map((option) => {
                  const isChecked = checkedOptions.includes(option);
                  return (
                    <label
                      key={option}
                      htmlFor={`${controlId}-${option}`}
                      className={cls(
                        "flex items-center gap-3 bg-card border rounded-md px-3 py-2.5 cursor-pointer transition-all",
                        isChecked
                          ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
                          : "border-border hover:border-primary/30 hover:bg-primary/5",
                      )}
                    >
                      <Checkbox
                        id={`${controlId}-${option}`}
                        checked={isChecked}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setFormData((prev) => ({
                              ...prev,
                              [field.id]: [...checkedOptions, option],
                            }));
                          } else {
                            setFormData((prev) => ({
                              ...prev,
                              [field.id]: checkedOptions.filter((o) => o !== option),
                            }));
                          }
                        }}
                        className="border-border bg-card data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                      />
                      <span className="text-sm leading-none text-foreground">{option}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <Checkbox
                  id={controlId}
                  checked={!!value}
                  onCheckedChange={(checked) => {
                    setFormData((prev) => ({ ...prev, [field.id]: checked }));
                  }}
                  className="border-border bg-card data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                />
                <label htmlFor={controlId} className="text-sm leading-none text-foreground cursor-pointer">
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
                accept={field.acceptedFileTypes}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  handleFileChange(field.id, e.target.files?.[0] ?? null, field.acceptedFileTypes);
                }}
                className={cls("hidden", !!error && "border-destructive")}
                id={`file-${controlId}`}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full bg-card text-foreground border-border hover:bg-muted hover:border-border transition-colors"
                onClick={() => { previewDoc.getElementById(`file-${controlId}`)?.click(); }}
              >
                <Upload className="h-4 w-4 mr-2" />
                {fileNames[field.id] ?? uiString("chromeChooseFile", lang)}
              </Button>
              {fileNames[field.id] && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => { handleFileChange(field.id, null); }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {field.acceptedFileTypes && (
              <p className="text-xs text-muted-foreground">{uiStringf("chromeFormAccepted", lang, { types: field.acceptedFileTypes })}</p>
            )}
          </div>
        );

      default:
        return (
          <Input
            id={controlId}
            type={field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text"}
            value={typeof value === "string" ? value : ""}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setFormData((prev) => ({ ...prev, [field.id]: e.target.value }));
            }}
            placeholder={field.label}
            className={cls(
              "h-11 shadow-sm bg-card text-foreground placeholder:text-muted-foreground border-border hover:border-border focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors",
              !!error && "border-destructive",
            )}
          />
        );
    }
  };

  return (
    <div className="max-w-xl mx-auto">
      {formTitle && <h3 className="text-2xl font-bold mb-2 text-center">{formTitle}</h3>}
      {formDescription && (
        <p className="text-muted-foreground text-center mb-6">{formDescription}</p>
      )}

      <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-5">
        {/* Honeypot field — hidden from users, visible to bots */}
        <div style={{ position: "absolute", left: "-9999px", opacity: 0 }} aria-hidden="true">
          <label htmlFor={`${uid}-website_url`}>Website</label>
          <input
            type="text"
            id={`${uid}-website_url`}
            name="website_url"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setHoneypot(e.target.value); }}
          />
        </div>

        {errors._form && (
          <p className="text-sm text-destructive text-center">{errors._form}</p>
        )}

        {normalizedFields.map((field) => (
          <div key={field.id} className="space-y-2">
            {field.type !== "checkbox" && (
              <Label htmlFor={fieldElementId(field.id)} className="text-foreground">
                {field.label}
                {field.required && <span className="text-destructive ml-1">*</span>}
              </Label>
            )}
            {field.type === "checkbox" && (field.options ?? []).length > 0 && (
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

        <Button
          type="submit"
          className="w-full h-11 text-base font-medium mt-2"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Submitting...
            </>
          ) : (
            submitLabel
          )}
        </Button>
      </form>
    </div>
  );
}
