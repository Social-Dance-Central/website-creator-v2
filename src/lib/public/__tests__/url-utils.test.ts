import { describe, it, expect } from "vitest";
import { internalPathSlug, isExternalUrl, normalizeUrl } from "../url-utils";

describe("internalPathSlug", () => {
  it("extracts the slug from an absolute internal path", () => {
    expect(internalPathSlug("/eventos-rolerotation")).toBe("eventos-rolerotation");
  });

  it("treats a bare word (no dot) as an internal path", () => {
    expect(internalPathSlug("reserva-tu-plaza")).toBe("reserva-tu-plaza");
  });

  it("maps the site root to an empty slug (main page)", () => {
    expect(internalPathSlug("/")).toBe("");
  });

  it("strips query strings and hash fragments", () => {
    expect(internalPathSlug("/eventos?utm=1#top")).toBe("eventos");
  });

  it("returns null for external URLs", () => {
    expect(internalPathSlug("https://example.com")).toBeNull();
    expect(internalPathSlug("www.example.com")).toBeNull();
  });

  it("returns null for anchors, mailto/tel, and whatsapp", () => {
    expect(internalPathSlug("#contact")).toBeNull();
    expect(internalPathSlug("mailto:a@b.com")).toBeNull();
    expect(internalPathSlug("tel:+34600000000")).toBeNull();
    expect(internalPathSlug("wa.me/34600000000")).toBeNull();
  });

  it("returns null for empty / nullish targets", () => {
    expect(internalPathSlug("")).toBeNull();
    expect(internalPathSlug(undefined)).toBeNull();
    expect(internalPathSlug(null)).toBeNull();
  });

  // Guards the contract relied on by ButtonSection/LinksSection/etc.: an
  // internal target normalizes to a leading-slash path while externals do not.
  it("agrees with normalizeUrl / isExternalUrl", () => {
    expect(normalizeUrl("/eventos").startsWith("/")).toBe(true);
    expect(isExternalUrl("/eventos")).toBe(false);
    expect(isExternalUrl("https://example.com")).toBe(true);
  });
});
