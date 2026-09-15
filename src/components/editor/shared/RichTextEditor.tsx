/**
 * @file RichTextEditor.tsx
 * @description The shared Tiptap rich-text editor (bold/italic/underline/strike,
 * alignment, lists + indent, links, color, inline images, blockquote/hr). The single
 * sanctioned rich-text input for the editor sidebar; renders through the canonical
 * `.rich-text` class so editor and published output match. Reuse this rather than
 * wiring Tiptap directly — see docs/editor-chrome-design-system.md.
 */
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import Image from "@tiptap/extension-image";
import { Extension, mergeAttributes } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MAX_IMAGE_UPLOAD_SIZE } from "@/constants/limits";
import { uploadErrorMessage } from "@/lib/media-upload";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, AlignLeft, AlignCenter, AlignRight, AlignJustify,
  List, ListOrdered, IndentIncrease, IndentDecrease, Link as LinkIcon,
  Quote, Minus, Undo, Redo, Type, Upload, Loader2, WrapText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { SWATCH_PRESET_COLORS } from "@/lib/editor/color-presets";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}

// Custom font-size extension built on top of the textStyle mark.
const FontSize = Extension.create({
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
function sizeToMaxWidth(size: string): string {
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
const InlineImage = Image.extend({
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

interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  /** Page ID for image upload storage path. */
  pageId?: string;
  /** Theme text color — used as the color "reset" target. */
  themeTextColor?: string;
}

const FONT_SIZES = [
  { label: "Small", value: "0.875rem" },
  { label: "Normal", value: "1rem" },
  { label: "Large", value: "1.25rem" },
  { label: "Extra Large", value: "1.5rem" },
];

const IMAGE_SIZES: { value: string; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "full", label: "Full" },
];

export function RichTextEditor({ content, onChange, minHeight = "200px", pageId, themeTextColor }: RichTextEditorProps) {
  const [linkUrl, setLinkUrl] = useState("");
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevThemeColorRef = useRef(themeTextColor);
  // Roving tabindex (§9.4): the whole toolbar is ONE tab stop — Tab must not walk
  // the user through ~22 buttons to reach the text. Exactly one control is tabbable
  // (tabIndex 0) at a time; ← → / Home / End move between them.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [rovingIdx, setRovingIdx] = useState(0);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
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
    ],
    content,
    // Preserve runs of spaces and newlines at the ProseMirror model level.
    // Without this, HTML content is parsed with preserveWhitespace: false, so
    // multiple spaces collapse (and newlines drop) on the initial load and on
    // the setContent round-trip below — before the HTML is re-serialized, which
    // is why the render-side `white-space: pre-wrap` alone couldn't save them.
    parseOptions: { preserveWhitespace: "full" },
    onUpdate: ({ editor: e }) => { onChange(e.getHTML()); },
    editorProps: {
      attributes: {
        // `rich-text` picks up the same list-marker + whitespace rules from
        // index.css that the rendered page uses (Tailwind v4 Preflight strips
        // ul/ol markers otherwise), so bullets/numbers in the editor match the
        // published output — true WYSIWYG. See src/components/shared/RichTextContent.
        class: "rte-neutral-color rich-text prose prose-sm max-w-none p-3 focus:outline-none rounded-b-md prose-strong:text-inherit prose-em:text-inherit [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring [&_img.ProseMirror-selectednode]:ring-offset-2",
        style: `min-height: ${minHeight}`,
      },
      // ProseMirror's own keymap (StarterKit's history extension) preventDefaults
      // Mod-Z/Mod-Y so it can own undo/redo, but doesn't stopPropagation — the
      // event still bubbles to the window-level useKeyboardShortcuts handler,
      // which ALSO runs the page-level undo/redo, cancelling out + resetting the
      // cursor. Stop propagation for just these keys so Tiptap owns undo/redo
      // while focused; other keys (e.g. Cmd+S) still bubble so save keeps working.
      handleKeyDown: (_view, event) => {
        const mod = event.metaKey || event.ctrlKey;
        if (mod && (event.key === "z" || event.key === "y")) {
          event.stopPropagation();
        }
        return false;
      },
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      // preserveWhitespace: "full" so reloading a stored value keeps its runs of
      // spaces / newlines (matches the parseOptions on useEditor above). The
      // `false` keeps the current no-emit behaviour so this doesn't loop onChange.
      editor.commands.setContent(content, false, { preserveWhitespace: "full" });
    }
  }, [content, editor]);

  // Theme-color tracking: when the page's theme text color changes, re-color any
  // text that was using the OLD theme color (leaving user-picked custom colors
  // untouched), and set the new theme color as a stored mark for future typing
  // — but only when there is no active selection, so we never overwrite a
  // highlighted run the user is about to recolor.
  useEffect(() => {
    if (!editor || !themeTextColor) return;
    const oldColor = prevThemeColorRef.current;
    const textStyleMarkType = editor.schema.marks.textStyle;
    if (oldColor && oldColor !== themeTextColor && textStyleMarkType) {
      const { doc, tr } = editor.state;
      const newColorMark = textStyleMarkType.create({ color: themeTextColor });
      doc.descendants((node, pos) => {
        if (!node.isText) return;
        const colorMark = node.marks.find((m) => m.type.name === "textStyle" && m.attrs.color);
        if (colorMark && colorMark.attrs.color === oldColor) {
          tr.removeMark(pos, pos + node.nodeSize, colorMark.type);
          tr.addMark(pos, pos + node.nodeSize, newColorMark);
        }
      });
      editor.view.dispatch(tr);
    }
    const { from, to } = editor.state.selection;
    if (from === to) {
      editor.commands.setColor(themeTextColor);
    }
    prevThemeColorRef.current = themeTextColor;
  }, [themeTextColor, editor]);

  // Keep exactly one toolbar button tabbable. Runs every render so buttons that
  // enable/disable (undo/redo) or appear/disappear (image controls) stay correct.
  useEffect(() => {
    const items = Array.from(
      toolbarRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    ).filter((b) => !b.disabled);
    if (items.length === 0) return;
    const active = Math.min(rovingIdx, items.length - 1);
    items.forEach((el, i) => { el.tabIndex = i === active ? 0 : -1; });
  });

  if (!editor) return null;

  const rovingItems = () =>
    Array.from(
      toolbarRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    ).filter((b) => !b.disabled);

  const onToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const items = rovingItems();
    if (items.length === 0) return;
    const current = items.findIndex((el) => el === document.activeElement);
    let next = current < 0 ? 0 : current;
    if (e.key === "ArrowRight") next = (next + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (next - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    e.preventDefault();
    const target = items[next];
    if (target) { target.focus(); setRovingIdx(next); }
  };

  const onToolbarFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const focused = e.target as HTMLElement;
    const idx = rovingItems().findIndex((el) => el === focused);
    if (idx >= 0) setRovingIdx(idx);
  };

  const applyLink = () => {
    if (!linkUrl) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      const url = linkUrl.startsWith("http") ? linkUrl : `https://${linkUrl}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    }
    setLinkPopoverOpen(false);
    setLinkUrl("");
  };

  const openLinkPopover = () => {
    const attrs = editor.getAttributes("link") as { href?: string };
    setLinkUrl(attrs.href ?? "");
    setLinkPopoverOpen(true);
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_UPLOAD_SIZE) {
      toast.error(`Image must be less than ${String(MAX_IMAGE_UPLOAD_SIZE / 1024 / 1024)}MB`);
      event.target.value = "";
      return;
    }

    setUploading(true);
    try {
      const { uploadImage, enqueueImageVariants } = await import("@/lib/media-upload");
      const result = await uploadImage(file, pageId ?? "shared");
      editor.chain().focus().setImage({ src: result.url }).run();
      // Fire-and-forget: precompute resized variants for the new upload.
      void enqueueImageVariants([result.url]);
      toast.success("Image uploaded");
    } catch (error) {
      toast.error(uploadErrorMessage(error, "Failed to upload image"));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const currentFontSizeLabel =
    FONT_SIZES.find((s) => s.value === editor.getAttributes("textStyle").fontSize)?.label ?? "Size";

  const imageSelected = editor.isActive("image");
  const currentImageSize = (editor.getAttributes("image").size as string | undefined) ?? "medium";

  // Field-model toolbar glyph (§9.4): 26px square, 5px radius, quiet ink-2 glyph,
  // `--chrome-open` hover, accent fill + aria-pressed when active (Toggle sets both).
  const iconBtn =
    "size-[var(--chrome-icon-btn)] rounded-[5px] p-0 text-chrome-ink-2 hover:bg-chrome-open data-[state=on]:bg-chrome-accent-bg data-[state=on]:text-chrome-accent";
  const sep = "mx-[5px] h-4 w-px shrink-0 bg-chrome-line-soft";

  return (
    <div className="overflow-hidden rounded-[var(--chrome-control-r)] border border-chrome-line">
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Text formatting"
        aria-orientation="horizontal"
        onKeyDown={onToolbarKeyDown}
        onFocus={onToolbarFocus}
        className="flex flex-wrap items-center gap-px border-b border-chrome-line-soft bg-chrome-surface-2 p-[4px_5px]"
      >
        <Button type="button" variant="ghost" size="sm" className={iconBtn} title="Undo" onClick={() => { editor.chain().focus().undo().run(); }} disabled={!editor.can().undo()}>
          <Undo className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="sm" className={iconBtn} title="Redo" onClick={() => { editor.chain().focus().redo().run(); }} disabled={!editor.can().redo()}>
          <Redo className="h-3.5 w-3.5" />
        </Button>
        <span aria-hidden className={sep} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="ghost" size="sm" className="h-[var(--chrome-icon-btn)] gap-1 rounded-[5px] px-2 text-chrome-ink-2 hover:bg-chrome-open">
                <Type className="h-3.5 w-3.5" />
                <span className="text-xs">{currentFontSizeLabel}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="start" className="min-w-40">
            {FONT_SIZES.map((size) => (
              <DropdownMenuItem
                key={size.value}
                onClick={() => { editor.chain().focus().setFontSize(size.value).run(); }}
              >
                {size.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              onClick={() => { editor.chain().focus().unsetFontSize().run(); }}
            >
              Reset
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={editor.isActive("bold")} onPressedChange={() => { editor.chain().focus().toggleBold().run(); }} className={iconBtn} aria-label="Bold">
          <Bold className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("italic")} onPressedChange={() => { editor.chain().focus().toggleItalic().run(); }} className={iconBtn} aria-label="Italic">
          <Italic className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("underline")} onPressedChange={() => { editor.chain().focus().toggleUnderline().run(); }} className={iconBtn} aria-label="Underline">
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("strike")} onPressedChange={() => { editor.chain().focus().toggleStrike().run(); }} className={iconBtn} aria-label="Strikethrough">
          <Strikethrough className="h-3.5 w-3.5" />
        </Toggle>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "left" })} onPressedChange={() => { editor.chain().focus().setTextAlign("left").run(); }} className={iconBtn} aria-label="Align left">
          <AlignLeft className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "center" })} onPressedChange={() => { editor.chain().focus().setTextAlign("center").run(); }} className={iconBtn} aria-label="Align center">
          <AlignCenter className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "right" })} onPressedChange={() => { editor.chain().focus().setTextAlign("right").run(); }} className={iconBtn} aria-label="Align right">
          <AlignRight className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "justify" })} onPressedChange={() => { editor.chain().focus().setTextAlign("justify").run(); }} className={iconBtn} aria-label="Justify">
          <AlignJustify className="h-3.5 w-3.5" />
        </Toggle>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={editor.isActive("bulletList")} onPressedChange={() => { editor.chain().focus().toggleBulletList().run(); }} className={iconBtn} aria-label="Bullet list">
          <List className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("orderedList")} onPressedChange={() => { editor.chain().focus().toggleOrderedList().run(); }} className={iconBtn} aria-label="Numbered list">
          <ListOrdered className="h-3.5 w-3.5" />
        </Toggle>
        {/* Nest / un-nest the current list item (also bound to Tab / Shift+Tab).
            Disabled outside a list, or when nesting further isn't possible. */}
        <Button type="button" variant="ghost" size="sm" title="Outdent (Shift+Tab)" className={iconBtn} disabled={!editor.can().liftListItem("listItem")} onClick={() => { editor.chain().focus().liftListItem("listItem").run(); }}>
          <IndentDecrease className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="sm" title="Indent (Tab)" className={iconBtn} disabled={!editor.can().sinkListItem("listItem")} onClick={() => { editor.chain().focus().sinkListItem("listItem").run(); }}>
          <IndentIncrease className="h-3.5 w-3.5" />
        </Button>
        {/* Insert a soft line break (hardBreak / <br>) — drops to a new line
            inside the SAME paragraph or bullet, without starting a new one. */}
        <Button type="button" variant="ghost" size="sm" title="Line break" className={iconBtn} onClick={() => { editor.chain().focus().setHardBreak().run(); }}>
          <WrapText className="h-3.5 w-3.5" />
        </Button>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={editor.isActive("blockquote")} onPressedChange={() => { editor.chain().focus().toggleBlockquote().run(); }} className={iconBtn} aria-label="Quote">
          <Quote className="h-3.5 w-3.5" />
        </Toggle>
        <Button type="button" variant="ghost" size="sm" title="Horizontal rule" className={iconBtn} onClick={() => { editor.chain().focus().setHorizontalRule().run(); }}>
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger
            render={
              <Toggle size="sm" pressed={editor.isActive("link")} onPressedChange={openLinkPopover} className={iconBtn} aria-label="Link" title="Add link — Markdown supported">
                <LinkIcon className="h-3.5 w-3.5" />
              </Toggle>
            }
          />
          <PopoverContent className="w-64 p-3" align="start">
            <div className="space-y-2">
              <Input
                type="url"
                value={linkUrl}
                onChange={(e) => { setLinkUrl(e.target.value); }}
                placeholder="https://example.com"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }}
              />
              <div className="flex gap-2">
                <Button type="button" size="sm" className="h-8 flex-1" onClick={applyLink}>Apply</Button>
                {editor.isActive("link") && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8"
                    onClick={() => { editor.chain().focus().unsetLink().run(); setLinkPopoverOpen(false); }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </PopoverContent>
        </Popover>
        <span aria-hidden className={sep} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={iconBtn}
          title="Upload image"
          onClick={() => { fileInputRef.current?.click(); }}
          disabled={uploading}
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => { void handleImageUpload(e); }}
          className="hidden"
          aria-label="Upload image"
        />
        <ColorPickerPopover
          value={(editor.getAttributes("textStyle").color as string | undefined) || undefined}
          defaultColor={themeTextColor ?? "#000000"}
          onChange={(color) => { editor.chain().focus().setColor(color).run(); }}
          onReset={() => {
            if (themeTextColor) {
              editor.chain().focus().setColor(themeTextColor).run();
            } else {
              editor.chain().focus().unsetColor().run();
            }
          }}
          presetColors={SWATCH_PRESET_COLORS}
          label="Text color"
          size="md"
        />
        {imageSelected && (
          <>
            <span aria-hidden className={sep} />
            <span className="px-1 text-xs text-chrome-ink-3">Image:</span>
            {IMAGE_SIZES.map((size) => (
              <Button
                key={size.value}
                type="button"
                variant={currentImageSize === size.value ? "default" : "outline"}
                size="sm"
                className="h-[var(--chrome-icon-btn)] rounded-[5px] px-2 text-xs"
                onMouseDown={(e) => { e.preventDefault(); }}
                onClick={() => { editor.chain().focus().updateAttributes("image", { size: size.value }).run(); }}
              >
                {size.label}
              </Button>
            ))}
          </>
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
