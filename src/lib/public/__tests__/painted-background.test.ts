import { afterEach, describe, expect, it, vi } from "vitest";
import { popupSurfaceFor } from "@/lib/public/painted-background";

// jsdom paints nothing: fake what the browser reports under the field.
function stack(el: HTMLElement, under: HTMLElement[]) {
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: vi.fn(() => [el, ...under]) });
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({ left: 10, top: 10, right: 210, bottom: 50, width: 200, height: 40, x: 10, y: 10, toJSON: () => ({}) });
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "elementsFromPoint");
  document.body.innerHTML = "";
});

describe("popupSurfaceFor — a dropdown list in its field's colours", () => {
  it("tints the solid colour really painted behind the field, in the field's text colour", () => {
    const section = document.createElement("div");
    section.style.backgroundColor = "rgb(120, 10, 30)";
    section.style.color = "rgb(240, 240, 240)";
    const field = document.createElement("button");
    // A placeholder dims the field's own text: the list takes the colour around it.
    field.style.color = "rgb(140, 140, 140)";
    section.appendChild(field);
    document.body.appendChild(section);
    stack(field, [section]);
    const surface = popupSurfaceFor(field) as Record<string, string>;
    expect(surface["--ts-fg"]).toBe("rgb(240, 240, 240)");
    expect(surface["--ts-bg"]).toBe("color-mix(in oklab, rgb(240, 240, 240) 10%, rgb(120, 10, 30))");
  });

  // Regression (BRRAVE): a red photo section on a green site; the list wore the theme's green card.
  it("over a photo, leaves a see-through scrim (frosted by the caller) instead of a theme colour", () => {
    const photo = document.createElement("img");
    const wrap = document.createElement("div");
    wrap.style.color = "rgb(240, 240, 240)";
    const field = document.createElement("button");
    wrap.appendChild(field);
    document.body.append(photo, wrap);
    stack(field, [photo]);
    const light = popupSurfaceFor(field) as Record<string, string>;
    expect(light["--ts-bg"]).toBe("color-mix(in oklab, rgb(240, 240, 240) 10%, rgb(0 0 0 / 0.6))");
    wrap.style.color = "rgb(20, 20, 20)";
    const dark = popupSurfaceFor(field) as Record<string, string>;
    expect(dark["--ts-bg"]).toBe("color-mix(in oklab, rgb(20, 20, 20) 10%, rgb(255 255 255 / 0.75))");
  });

  it("is empty without an element", () => {
    expect(popupSurfaceFor(null)).toEqual({});
  });
});
