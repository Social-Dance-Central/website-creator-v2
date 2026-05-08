import { useState } from "react";
import { Loader2, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFormSubmit } from "@/hooks/public/useFormSubmit";
import { FormFields } from "./form/FormFields";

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
  minimumTime?: number; // seconds
  maxSubmissionsPerHour?: number;
}

interface FormSectionProps {
  formTitle?: string;
  formDescription?: string;
  fields?: FormField[];
  submitLabel?: string;
  successMessage?: string;
  notificationEmail?: string;
  emailSubject?: string;
  pageId?: string;
  sectionId?: string;
  pageTitle?: string;
  spamProtection?: SpamProtectionSettings;
}

export const FormSection = ({
  formTitle,
  formDescription,
  fields = [],
  submitLabel = "Submit",
  successMessage = "Thank you! Your submission has been received.",
  notificationEmail,
  emailSubject,
  pageId,
  sectionId,
  pageTitle,
  spamProtection = { enableHoneypot: true, enableTimeCheck: true, minimumTime: 3, maxSubmissionsPerHour: 5 },
}: FormSectionProps) => {
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [fileNames, setFileNames] = useState<Record<string, string>>({});
  const [honeypot, setHoneypot] = useState("");

  const {
    isSubmitting,
    isSubmitted,
    setIsSubmitted,
    errors,
    setErrors,
    handleSubmit,
  } = useFormSubmit({
    fields,
    formData,
    setFormData,
    setFileNames,
    honeypot,
    spamProtection,
    pageId,
    sectionId,
    notificationEmail,
    emailSubject,
    formTitle,
    pageTitle,
  });

  if (!fields.length) {
    return <p className="text-muted-foreground">No form fields added yet</p>;
  }

  const handleFileChange = async (fieldId: string, file: File | null, acceptedTypes?: string) => {
    if (!file) {
      setFormData({ ...formData, [fieldId]: undefined });
      setFileNames({ ...fileNames, [fieldId]: "" });
      return;
    }

    // Validate file type if specified
    if (acceptedTypes) {
      const extensions = acceptedTypes.split(",").map(t => t.trim().toLowerCase());
      const fileExt = `.${file.name.split(".").pop()?.toLowerCase()}`;
      if (!extensions.some(ext => ext === fileExt || ext === file.type)) {
        setErrors({ ...errors, [fieldId]: `Please upload: ${acceptedTypes}` });
        return;
      }
    }

    // Store file as base64 for submission (simple approach without storage bucket)
    const reader = new FileReader();
    reader.onload = () => {
      setFormData({ ...formData, [fieldId]: { name: file.name, data: reader.result, type: file.type } });
      setFileNames({ ...fileNames, [fieldId]: file.name });
      setErrors({ ...errors, [fieldId]: "" });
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
          onClick={() => setIsSubmitted(false)}
          className="mt-4 bg-white/10 border-current hover:bg-white/20"
        >
          Submit Another Response
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto">
      {formTitle && <h3 className="text-2xl font-bold mb-2 text-center">{formTitle}</h3>}
      {formDescription && (
        <p className="text-muted-foreground text-center mb-6">{formDescription}</p>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Honeypot field - hidden from users, visible to bots */}
        <div style={{ position: "absolute", left: "-9999px", opacity: 0 }} aria-hidden="true">
          <label htmlFor="website_url">Website</label>
          <input
            type="text"
            id="website_url"
            name="website_url"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {errors._form && (
          <p className="text-sm text-destructive text-center">{errors._form}</p>
        )}

        <FormFields
          fields={fields}
          formData={formData}
          setFormData={setFormData}
          errors={errors}
          fileNames={fileNames}
          handleFileChange={handleFileChange}
        />

        <Button type="submit" className="w-full h-11 text-base font-medium mt-2" disabled={isSubmitting}>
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
};
