import { describe, it, expect } from "vitest";
import { decodeEntities } from "@/lib/public/decode-entities";

describe("decodeEntities", () => {
  it("decodes a double-escaped ampersand in caption text", () => {
    expect(
      decodeEntities(
        "Nati Hen &amp; DJ Alejandro - Quiero Decirte (Bachata Version Ft. Jorge &amp; Monica)",
      ),
    ).toBe(
      "Nati Hen & DJ Alejandro - Quiero Decirte (Bachata Version Ft. Jorge & Monica)",
    );
  });

  it("decodes the common named/numeric entities", () => {
    expect(decodeEntities("a &lt; b &gt; c")).toBe("a < b > c");
    expect(decodeEntities("say &quot;hi&quot;")).toBe('say "hi"');
    expect(decodeEntities("it&#39;s &#x27;ok&#x27;")).toBe("it's 'ok'");
    expect(decodeEntities("one&nbsp;two")).toBe("one two");
  });

  it("decodes &amp; last so nested entities decode only once", () => {
    expect(decodeEntities("&amp;lt;")).toBe("&lt;");
    expect(decodeEntities("&amp;amp;")).toBe("&amp;");
  });

  it("returns the input untouched when there is no entity", () => {
    expect(decodeEntities("plain text")).toBe("plain text");
    expect(decodeEntities("")).toBe("");
  });
});
