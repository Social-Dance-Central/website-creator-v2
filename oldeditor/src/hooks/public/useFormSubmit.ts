import { useState, useRef } from "react";
import { useToast } from "@/hooks/public/use-toast";
import {
  type FormField,
  type SpamProtectionSettings,
  validateFields,
  runSpamChecks,
  incrementSubmissionCount,
  prepareFormData,
} from "@/hooks/public/useFormSubmitCore";

interface UseFormSubmitProps {
  fields: FormField[];
  formData: Record<string, unknown>;
  setFormData: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  setFileNames: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  honeypot: string;
  spamProtection: SpamProtectionSettings;
  pageId?: string;
  sectionId?: string;
  notificationEmail?: string;
  emailSubject?: string;
  formTitle?: string;
  pageTitle?: string;
}

export const useFormSubmit = (props: UseFormSubmitProps) => {
  const {
    fields,
    formData,
    setFormData,
    setFileNames,
    honeypot,
    spamProtection,
    notificationEmail,
    emailSubject,
    formTitle,
    pageTitle,
  } = props;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formLoadTime = useRef(Date.now());
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Spam checks
    const spam = runSpamChecks(honeypot, spamProtection, formLoadTime.current);
    if (spam.blocked) {
      if (spam.silentReject) {
        setIsSubmitted(true);
        return;
      }
      if (spam.errorMessage) {
        setErrors({ _form: spam.errorMessage });
      }
      return;
    }

    // Field validation
    const fieldErrors = validateFields(fields, formData);
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      const preparedData = prepareFormData(formData);

      const response = await fetch("/api/submit-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notificationEmail,
          emailSubject,
          formTitle,
          pageTitle,
          fields: fields.map(f => ({ id: f.id, label: f.label, type: f.type })),
          formData: preparedData,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to submit form");
      }

      incrementSubmissionCount();
      setIsSubmitted(true);
      setFormData({});
      setFileNames({});
    } catch (error) {
      console.error("Error submitting form:", error);
      toast({
        title: "Error",
        description: "Failed to submit form. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    isSubmitting,
    isSubmitted,
    setIsSubmitted,
    errors,
    setErrors,
    formLoadTime,
    handleSubmit,
  };
};
