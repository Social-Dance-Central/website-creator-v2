// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "../sanitize-svg.js";

describe("static SVG sanitization", () => {
  it("preserves vector paths while removing executable and external content", () => {
    const output = sanitizeSvg(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
      <path d="M0 0L10 10" fill="red"/><script>alert(1)</script>
      <foreignObject><iframe src="https://example.com"/></foreignObject>
      <image href="https://example.com/track"/><use href="#shape"/>
      <animate attributeName="href" values="javascript:alert(1)"/>
    </svg>`)).toString();
    expect(output).toContain('d="M0 0L10 10"');
    expect(output).toContain('href="#shape"');
    expect(output).not.toMatch(/onload|script|foreignObject|iframe|example.com|animate/);
  });
  it("rejects entities and oversized or non-SVG input", () => {
    expect(() => sanitizeSvg(Buffer.from('<!DOCTYPE svg><svg/>'))).toThrow();
    expect(() => sanitizeSvg(Buffer.alloc(2 * 1024 * 1024 + 1))).toThrow();
    expect(() => sanitizeSvg(Buffer.from('<p>not SVG</p>'))).toThrow();
  });
});
