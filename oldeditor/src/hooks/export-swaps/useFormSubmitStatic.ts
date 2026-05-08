/**
 * @file useFormSubmitStatic.ts
 * @description Static version of useFormSubmit for export — posts to /api/submit-form or external URL
 */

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

interface UseFormSubmitStaticProps {
  fields: FormField[];
  formData: Record<string, unknown>;
  setFormData: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  setFileNames: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  honeypot: string;
  spamProtection: SpamProtectionSettings;
  /** External form action URL (e.g., Formspree, custom endpoint) */
  formAction?: string;
  formTitle?: string;
  notificationEmail?: string;
  emailSubject?: string;
  pageId?: string;
  sectionId?: string;
  pageTitle?: string;
}

export const useFormSubmitStatic = (props: UseFormSubmitStaticProps) => {
  const {
    fields,
    formData,
    setFormData,
    setFileNames,
    honeypot,
    spamProtection,
    formAction,
    formTitle,
    notificationEmail,
    emailSubject,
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

      // Determine endpoint:
      // 1. Use formAction if provided (external service like Formspree)
      // 2. Use /api/submit-form if notificationEmail is configured (local server)
      // 3. Otherwise, just log and show success
      const endpoint = formAction || (notificationEmail ? "/api/submit-form" : null);

      if (!endpoint) {
        incrementSubmissionCount();
        setIsSubmitted(true);
        setFormData({});
        setFileNames({});
        return;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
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
        throw new Error(`Form submission failed: ${response.status}`);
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
