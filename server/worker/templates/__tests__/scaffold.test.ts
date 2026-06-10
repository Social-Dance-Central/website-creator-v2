// @vitest-environment node
import { describe, it, expect } from "vitest";
import { SERVER_JS } from "../scaffold.js";

/**
 * The exported site's `server.js` builds an HTML notification email from
 * submitter-controlled form values. Those values MUST be HTML-escaped, or a
 * field like `<img src=x onerror=...>` becomes live markup in the recipient's
 * inbox (stored XSS). These assertions pin the escaping into the generated
 * template so it can't regress to raw concatenation.
 */
describe("SERVER_JS form-email template escapes submitter input", () => {
  it("ships an escapeHtml helper in the generated server", () => {
    expect(SERVER_JS).toContain("function escapeHtml(");
    // Covers the five HTML-significant characters.
    expect(SERVER_JS).toContain('.replace(/</g, "&lt;")');
    expect(SERVER_JS).toContain('.replace(/>/g, "&gt;")');
    expect(SERVER_JS).toContain('.replace(/&/g, "&amp;")');
  });

  it("escapes the field label and value in each email row", () => {
    expect(SERVER_JS).toContain("escapeHtml(label)");
    expect(SERVER_JS).toContain("escapeHtml(displayValue)");
  });

  it("escapes the form title in the email header", () => {
    expect(SERVER_JS).toContain('escapeHtml(formTitle || "Form Submission")');
  });

  it("never concatenates the raw label/value/title into the email HTML", () => {
    expect(SERVER_JS).not.toContain('"<strong>" + label');
    expect(SERVER_JS).not.toContain('"</strong> " + displayValue');
    expect(SERVER_JS).not.toContain('"<h2>" + (formTitle || "Form Submission")');
  });
});
