/**
 * HTML utility functions for email formatting and XSS prevention
 */

/**
 * Escape HTML to prevent XSS in email content
 */
export const escapeHtml = (text: string): string => {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

/**
 * Format field value for email display
 */
export const formatFieldValue = (value: unknown, type: string): string => {
  if (value === null || value === undefined) return "Not provided";

  if (type === "checkbox") {
    if (Array.isArray(value)) return value.join(", ");
    return value ? "Yes" : "No";
  }

  if (type === "date" && value) {
    try {
      return new Date(value as string | number | Date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } catch {
      return String(value);
    }
  }

  if (
    type === "file" &&
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof (value as { name: unknown }).name === "string"
  ) {
    return `File: ${(value as { name: string }).name}`;
  }

  return String(value);
};
