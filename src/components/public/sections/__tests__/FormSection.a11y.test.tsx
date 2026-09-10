import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import FormSection from "../FormSection";
import type { FormField } from "@/types";

/**
 * Guards the accessibility fix for "No label associated with a form field":
 * every rendered form control must expose an accessible name (an associated
 * <label>, a wrapping <label>, or aria-label/aria-labelledby), and ids must
 * stay unique even when the same form renders more than once on a page.
 */

const fields: FormField[] = [
  { id: "name", label: "Nombre", type: "text", required: true },
  { id: "email", label: "Email", type: "email", required: true },
  { id: "phone", label: "Teléfono", type: "phone" },
  { id: "notes", label: "Notas", type: "textarea" },
  { id: "class", label: "Elige clase", type: "select", options: ["Bachata", "Salsa"] },
  { id: "when", label: "Fecha", type: "date" },
  { id: "agree", label: "Acepto", type: "checkbox" },
  { id: "levels", label: "Niveles", type: "checkbox", options: ["Nivel 1", "Nivel 2"] },
];

function hasAccessibleName(el: Element, doc: Document): boolean {
  const id = el.getAttribute("id");
  if (id && doc.querySelector(`label[for="${CSS.escape(id)}"]`)) return true;
  if (el.closest("label")) return true;
  if (el.getAttribute("aria-label")) return true;
  if (el.getAttribute("aria-labelledby")) return true;
  if (el.getAttribute("title")) return true;
  return false;
}

function controls(root: ParentNode): HTMLElement[] {
  const sel =
    "input, select, textarea, [role=combobox], [role=textbox], [role=searchbox], [role=spinbutton]";
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter((el) => {
    const type = (el.getAttribute("type") ?? "").toLowerCase();
    if (el.tagName === "INPUT" && ["hidden", "submit", "button", "reset", "image"].includes(type)) {
      return false;
    }
    // Skip elements hidden from the accessibility tree (e.g. the honeypot
    // and Base UI's internal hidden <input> for selects).
    let n: Element | null = el;
    while (n) {
      if (n.getAttribute("aria-hidden") === "true") return false;
      n = n.parentElement;
    }
    return true;
  });
}

describe("FormSection accessibility", () => {
  it("gives every visible form control an accessible name", () => {
    const { container } = render(<FormSection formTitle="Apúntate" fields={fields} />);
    const flagged = controls(container)
      .filter((el) => !hasAccessibleName(el, document))
      .map((el) => el.tagName.toLowerCase() + (el.getAttribute("placeholder") ?? ""));
    expect(flagged).toEqual([]);
  });

  it("keeps ids unique when the form renders more than once on a page", () => {
    const { container } = render(
      <div>
        <FormSection formTitle="Contacto" fields={fields} />
        <FormSection formTitle="Matrícula" fields={fields} />
      </div>,
    );
    const ids = Array.from(container.querySelectorAll<HTMLElement>("[id]")).map((el) => el.id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(dupes).toEqual([]);
  });
});
