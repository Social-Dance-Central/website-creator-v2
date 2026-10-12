/**
 * @file richtext-extensions.ts
 * @description Single source of truth for the shared rich-text ProseMirror schema.
 * The live {@link RichTextEditor} (via `useEditor`) builds its extension set from
 * {@link createRichTextExtensions}. Kept as a shared factory so any future consumer
 * (e.g. server-side HTML (de)serialization) uses the exact same schema — a divergent
 * schema silently drops or normalizes stored markup.
 *
 * Extracted verbatim from RichTextEditor.tsx (StarterKit heading levels 1–3,
 * TextAlign on heading/paragraph, Link with the accent class, Underline, TextStyle,
 * Color, a custom FontSize textStyle mark, and a custom inline `InlineImage`).
 */
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import Image from "@tiptap/extension-image";
import { Extension, mergeAttributes, type Extensions } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}

// Custom font-size extension built on top of the textStyle mark.
export const FontSize = Extension.create({
  name: "fontSize",

  addOptions() {
    return { types: ["textStyle"] };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element: HTMLElement) => element.style.fontSize.replace(/['"]+/g, "") || null,
            renderHTML: (attributes: { fontSize?: string | null }) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize: (fontSize: string) => ({ chain }) => {
        return chain().setMark("textStyle", { fontSize }).run();
      },
      unsetFontSize: () => ({ chain }) => {
        return chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run();
      },
    };
  },
});

// Map an image size keyword to a max-width. Switch (not object indexing) avoids
// the eslint security/detect-object-injection sink on DOM-derived keys.
export function sizeToMaxWidth(size: string): string {
  switch (size) {
    case "small":
      return "25%";
    case "large":
      return "75%";
    case "full":
      return "100%";
    default:
      return "50%";
  }
}

// Self-contained inline image: sizing is rendered as an inline style so the
// markup renders identically in the editor and on public pages (via
// dangerouslySetInnerHTML) with no external CSS and no DOM syncing.
export const InlineImage = Image.extend({
  name: "image",
  inline: true,
  group: "inline",

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      title: { default: null },
      size: {
        default: "medium",
        parseHTML: (element: HTMLElement) => element.getAttribute("data-size") ?? "medium",
        renderHTML: (attributes: { size?: string | null }) => ({
          "data-size": attributes.size ?? "medium",
        }),
      },
      href: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const parent = element.parentElement;
          if (parent?.tagName === "A") return parent.getAttribute("href");
          return null;
        },
      },
    };
  },

  renderHTML({ HTMLAttributes }) {
    const { href, size, ...rest } = HTMLAttributes as {
      href?: string | null;
      size?: string | null;
      [key: string]: unknown;
    };
    const effectiveSize = size ?? "medium";
    const imgAttrs = mergeAttributes(this.options.HTMLAttributes, rest, {
      style: `max-width:${sizeToMaxWidth(effectiveSize)};height:auto;`,
      "data-size": effectiveSize,
    });

    if (typeof href === "string" && href) {
      return ["a", { href, target: "_blank", rel: "noopener noreferrer" }, ["img", imgAttrs]];
    }
    return ["img", imgAttrs];
  },

  parseHTML() {
    return [
      { tag: "img[src]" },
      {
        tag: "a img[src]",
        getAttrs: (element) => {
          const parent = element.parentElement;
          return { href: parent?.getAttribute("href") ?? null };
        },
      },
    ];
  },
});

/**
 * The exact extension set + config used by the shared rich-text editor.
 *
 * Returns a FRESH array on each call (TipTap extensions carry per-editor state,
 * so the live editor and the harness must not share instances).
 */
export function createRichTextExtensions(): Extensions {
  return [
    // Tiptap 3's StarterKit bundles Link + Underline; they are registered below
    // with our own config, so StarterKit must not add a second copy. It also adds a
    // TrailingNode (an always-present empty <p> at the end) — off, so stored markup
    // stays exactly as Tiptap 2 produced it (no extra blank line on public pages).
    StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, underline: false, trailingNode: false }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Link.configure({ openOnClick: false, HTMLAttributes: { class: "text-chrome-accent-ink underline" } }),
    Underline,
    TextStyle,
    Color,
    FontSize,
    InlineImage.configure({
      inline: true,
      allowBase64: false,
      HTMLAttributes: { class: "h-auto rounded inline align-middle" },
    }),
  ];
}
