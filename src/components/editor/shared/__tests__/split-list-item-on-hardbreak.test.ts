import { describe, it, expect, afterEach } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  SplitListItemOnHardBreak,
  splitListItemHardBreaksHtml,
} from "../split-list-item-on-hardbreak";

const liCount = (html: string) => (html.match(/<li>/g) ?? []).length;

describe("splitListItemHardBreaksHtml (stored content on load)", () => {
  it("splits <br>-separated lines in a bullet into separate list items", () => {
    expect(
      splitListItemHardBreaksHtml("<ul><li><p>one<br>two<br>three</p></li></ul>"),
    ).toBe("<ul><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ul>");
  });

  it("handles self-closing <br/>", () => {
    expect(liCount(splitListItemHardBreaksHtml("<ul><li><p>a<br/>b</p></li></ul>"))).toBe(2);
  });

  it("splits import-style <li> without an inner <p>", () => {
    expect(liCount(splitListItemHardBreaksHtml("<ul><li>one<br>two</li></ul>"))).toBe(2);
  });

  it("works for ordered lists", () => {
    const out = splitListItemHardBreaksHtml("<ol><li><p>a<br>b</p></li></ol>");
    expect(liCount(out)).toBe(2);
    expect(out.startsWith("<ol>")).toBe(true);
  });

  it("preserves inline marks when splitting", () => {
    const out = splitListItemHardBreaksHtml("<ul><li><p><strong>a</strong><br>b</p></li></ul>");
    expect(liCount(out)).toBe(2);
    expect(out).toContain("<strong>a</strong>");
  });

  it("leaves a soft break in a normal paragraph untouched", () => {
    const html = "<p>one<br>two</p>";
    expect(splitListItemHardBreaksHtml(html)).toBe(html);
  });

  it("leaves a clean multi-item list unchanged", () => {
    const html = "<ul><li><p>one</p></li><li><p>two</p></li></ul>";
    expect(splitListItemHardBreaksHtml(html)).toBe(html);
  });

  it("no-ops on empty / plain values", () => {
    expect(splitListItemHardBreaksHtml("")).toBe("");
    expect(splitListItemHardBreaksHtml("plain text")).toBe("plain text");
  });
});

describe("SplitListItemOnHardBreak (live edits)", () => {
  let editor: Editor | null = null;
  afterEach(() => {
    editor?.destroy();
    editor = null;
  });

  function makeEditor(content: string) {
    const el = document.createElement("div");
    document.body.appendChild(el);
    editor = new Editor({
      element: el,
      extensions: [
        StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
        SplitListItemOnHardBreak,
      ],
      content,
      parseOptions: { preserveWhitespace: "full" },
    });
    return editor;
  }

  it("splits a hard break added live via setHardBreak inside a list", () => {
    const e = makeEditor("<ul><li><p>one</p></li></ul>");
    e.commands.focus("end");
    e.commands.setHardBreak();
    e.commands.insertContent("two");
    expect(liCount(e.getHTML())).toBe(2);
  });

  it("keeps a hard break inside a plain paragraph", () => {
    const e = makeEditor("<p>one</p>");
    e.commands.focus("end");
    e.commands.setHardBreak();
    e.commands.insertContent("two");
    const html = e.getHTML();
    expect(liCount(html)).toBe(0);
    expect(html).toContain("<br");
  });
});
