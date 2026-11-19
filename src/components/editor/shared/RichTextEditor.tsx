/**
 * @file RichTextEditor.tsx
 * @description The shared Tiptap rich-text editor (bold/italic/underline/strike,
 * alignment, lists + indent, links, color, inline images, blockquote/hr). The single
 * sanctioned rich-text input for the editor sidebar; renders through the canonical
 * `.rich-text` class so editor and published output match. Reuse this rather than
 * wiring Tiptap directly — see docs/editor-chrome-design-system.md.
 */
import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import { createRichTextExtensions } from "@/components/editor/shared/richtext-extensions";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { MAX_IMAGE_UPLOAD_SIZE } from "@/constants/limits";
import { uploadErrorMessage } from "@/lib/media-upload";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, AlignLeft, AlignCenter, AlignRight, AlignJustify,
  List, ListOrdered, IndentIncrease, IndentDecrease, Link as LinkIcon,
  Quote, Minus, Undo, Redo, Type, Upload, Loader2, WrapText, MoreHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { SWATCH_PRESET_COLORS } from "@/lib/editor/color-presets";

interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  /** Page ID for image upload storage path. */
  pageId?: string;
  /** Theme text color — used as the color "reset" target. */
  themeTextColor?: string;
  /** Accessible name of the editing area (Tiptap 3 gives it role="textbox").
   *  Defaults to the placeholder, then to "Rich text". */
  ariaLabel?: string;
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

/**
 * A toolbar button that can take roving focus: enabled and not collapsed away
 * (the phone toolbar hides its secondary tools with display:none).
 */
function isRovable(b: HTMLButtonElement): boolean {
  return !b.disabled && getComputedStyle(b).display !== "none";
}

export function RichTextEditor({ content, onChange, placeholder, minHeight = "200px", pageId, themeTextColor, ariaLabel }: RichTextEditorProps) {
  const { t } = useTranslation("editor");
  const editorLabel = ariaLabel ?? placeholder ?? t("Rich text");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevThemeColorRef = useRef(themeTextColor);
  // Roving tabindex (§9.4): the whole toolbar is ONE tab stop — Tab must not walk
  // the user through ~22 buttons to reach the text. Exactly one control is tabbable
  // (tabIndex 0) at a time; ← → / Home / End move between them.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [rovingIdx, setRovingIdx] = useState(0);
  // Guards for the reverse-sync effect below: the HTML we last emitted through
  // onChange (so an echo of our own value back into `content` is ignored) and
  // the last `content` value we pushed into the editor via setContent (so we
  // never re-apply the same string). Keeps store→editor idempotent, including
  // for async Yjs remote updates that mutate `content` with no local keystroke.
  const lastEmittedHtmlRef = useRef<string | null>(null);
  const lastAppliedContentRef = useRef<string | null>(null);

  const editor = useEditor({
    // Shared schema factory — the SAME extension set the Yjs round-trip harness
    // uses (src/components/editor/shared/richtext-extensions.ts), so they cannot
    // drift and silently drop or normalize stored markup.
    extensions: createRichTextExtensions(),
    content,
    // Do NOT re-render this React component on every ProseMirror transaction.
    // Tiptap's default couples one React render to each transaction; a paste (or
    // any burst / short cycle of transactions) then amplifies into a render storm
    // that trips React's "Maximum update depth exceeded" invariant. Toolbar
    // active/disabled state is instead read through the `useEditorState` selector
    // below, which re-renders only when a relevant value actually changes.
    shouldRerenderOnTransaction: false,
    // Preserve runs of spaces and newlines at the ProseMirror model level.
    // Without this, HTML content is parsed with preserveWhitespace: false, so
    // multiple spaces collapse (and newlines drop) on the initial load and on
    // the setContent round-trip below — before the HTML is re-serialized, which
    // is why the render-side `white-space: pre-wrap` alone couldn't save them.
    parseOptions: { preserveWhitespace: "full" },
    onUpdate: ({ editor: e }) => {
      const html = e.getHTML();
      lastEmittedHtmlRef.current = html;
      onChange(html);
    },
    editorProps: {
      attributes: {
        // `rich-text` picks up the same list-marker + whitespace rules from
        // index.css that the rendered page uses (Tailwind v4 Preflight strips
        // ul/ol markers otherwise), so bullets/numbers in the editor match the
        // published output — true WYSIWYG. See src/components/shared/RichTextContent.
        class: "rte-neutral-color rich-text prose prose-sm max-w-none p-3 focus:outline-none rounded-b-md prose-strong:text-inherit prose-em:text-inherit [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring [&_img.ProseMirror-selectednode]:ring-offset-2",
        style: `min-height: ${minHeight}`,
        "aria-label": editorLabel,
        "aria-multiline": "true",
      },
      // ProseMirror's own keymap (StarterKit's history extension) preventDefaults
      // Mod-Z/Mod-Y so it can own undo/redo, but doesn't stopPropagation — the
      // event still bubbles to the window-level useKeyboardShortcuts handler,
      // which ALSO runs the page-level undo/redo, cancelling out + resetting the
      // cursor. Stop propagation for just these keys so Tiptap owns undo/redo
      // while focused; other keys (e.g. Cmd+S) still bubble, so the global handler
      // still swallows the browser's "Save page as…" dialog.
      handleKeyDown: (_view, event) => {
        const mod = event.metaKey || event.ctrlKey;
        if (mod && (event.key === "z" || event.key === "y")) {
          event.stopPropagation();
        }
        return false;
      },
    },
  });

  // All render-time editor reads (toolbar active/disabled states, current font
  // size / color / image size) come from this ONE selector. Because useEditor has
  // shouldRerenderOnTransaction: false, direct `editor.isActive(...)` reads in the
  // render body would go stale — everything the toolbar shows must be selected
  // here. The selected value is a flat object of primitives, so the hook's default
  // deepEqual is cheap and stable and suppresses re-renders during transaction
  // bursts. `editor.can()` is a dry run (dispatch=undefined) and safe here.
  const ui = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      return {
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        alignLeft: e.isActive({ textAlign: "left" }),
        alignCenter: e.isActive({ textAlign: "center" }),
        alignRight: e.isActive({ textAlign: "right" }),
        alignJustify: e.isActive({ textAlign: "justify" }),
        bulletList: e.isActive("bulletList"),
        orderedList: e.isActive("orderedList"),
        blockquote: e.isActive("blockquote"),
        link: e.isActive("link"),
        image: e.isActive("image"),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        canLift: e.can().liftListItem("listItem"),
        canSink: e.can().sinkListItem("listItem"),
        fontSize: (e.getAttributes("textStyle").fontSize as string | undefined) ?? null,
        color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
        imageSize: (e.getAttributes("image").size as string | undefined) ?? null,
      };
    },
  });

  useEffect(() => {
    // Tiptap 3: when React re-runs effects after a remount (StrictMode / effect
    // reconnection), `editor` can be the instance useEditor just destroyed (its
    // schema is gone) until the replacement arrives with the next render, which
    // re-runs this effect. Touching it would throw, so wait for the live one.
    if (editor.isDestroyed) return;
    // Ignore an echo of our own emitted HTML, and never re-apply the same string:
    // this keeps store→editor idempotent (incl. async Yjs remote updates) and
    // stops us re-parsing our own onChange output on every content change.
    if (content === lastEmittedHtmlRef.current) return;
    if (content === lastAppliedContentRef.current) return;
    if (content === editor.getHTML()) return;
    // preserveWhitespace: "full" so reloading a stored value keeps its runs of
    // spaces / newlines (matches the parseOptions on useEditor above).
    // emitUpdate: false keeps the no-emit behaviour so this doesn't loop onChange.
    editor.commands.setContent(content, { emitUpdate: false, parseOptions: { preserveWhitespace: "full" } });
    lastAppliedContentRef.current = content;
  }, [content, editor]);

  // Theme-color tracking: when the page's theme text color changes, re-color any
  // text that was using the OLD theme color (leaving user-picked custom colors
  // untouched), and set the new theme color as a stored mark for future typing
  // — but only when there is no active selection, so we never overwrite a
  // highlighted run the user is about to recolor.
  useEffect(() => {
    if (!themeTextColor || editor.isDestroyed) return;
    const oldColor = prevThemeColorRef.current;
    // Only touch the document when the theme color ACTUALLY changed. On mount
    // prevThemeColorRef already equals themeTextColor, and re-renders that don't
    // change the color must dispatch nothing — a gratuitous transaction here
    // feeds the render loop this component is guarding against.
    if (oldColor && oldColor !== themeTextColor) {
      const textStyleMarkType = editor.schema.marks.textStyle;
      if (textStyleMarkType) {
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
        // Dispatch only if some text actually re-colored — never a no-op tr.
        if (tr.steps.length > 0) editor.view.dispatch(tr);
      }
      // Set the new theme color as the stored mark for future typing, but only
      // when there is no active selection so we never overwrite a highlighted run
      // the user is about to recolor.
      const { from, to } = editor.state.selection;
      if (from === to) {
        editor.commands.setColor(themeTextColor);
      }
    }
    prevThemeColorRef.current = themeTextColor;
  }, [themeTextColor, editor]);

  // Keep exactly one toolbar button tabbable. Runs every render so buttons that
  // enable/disable (undo/redo) or appear/disappear (image controls) stay correct.
  useEffect(() => {
    const items = Array.from(
      toolbarRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    ).filter(isRovable);
    if (items.length === 0) return;
    const active = Math.min(rovingIdx, items.length - 1);
    items.forEach((el, i) => { el.tabIndex = i === active ? 0 : -1; });
  });


  const rovingItems = () =>
    Array.from(
      toolbarRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    ).filter(isRovable);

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
      toast.error(t("Please select an image file"));
      event.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_UPLOAD_SIZE) {
      toast.error(t("Image must be less than {{size}}MB", { size: String(MAX_IMAGE_UPLOAD_SIZE / 1024 / 1024) }));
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
      toast.success(t("Image uploaded"));
    } catch (error) {
      toast.error(uploadErrorMessage(error, t("Failed to upload image")));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const currentFontSizeLabel =
    FONT_SIZES.find((s) => s.value === ui.fontSize)?.label ?? "Size";

  const imageSelected = ui.image;
  const currentImageSize = ui.imageSize ?? "medium";

  // Field-model toolbar glyph (§9.4): 26px square, 5px radius, quiet ink-2 glyph,
  // `--chrome-open` hover, accent fill + aria-pressed when active (Toggle sets both).
  const iconBtn =
    "size-[var(--chrome-icon-btn)] rounded-[5px] p-0 text-chrome-ink-2 hover:bg-chrome-open data-[state=on]:bg-chrome-accent-bg data-[state=on]:text-chrome-accent";
  // Phones: one row of essentials (Bold, Italic, Bullet list, Link, Colour) plus
  // "More", which reveals the rest. Everything else carries `extra`. Desktop and
  // tablets always show the full toolbar.
  const extra = showAllTools ? "" : "max-sm:hidden";
  const sep = cn("mx-[5px] h-4 w-px shrink-0 bg-chrome-line-soft", extra);
  const iconBtnExtra = cn(iconBtn, extra);

  return (
    <div className="overflow-hidden rounded-[var(--chrome-control-r)] border border-chrome-line">
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label={t("Text formatting")}
        aria-orientation="horizontal"
        onKeyDown={onToolbarKeyDown}
        onFocus={onToolbarFocus}
        className="flex flex-wrap items-center gap-px border-b border-chrome-line-soft bg-chrome-surface-2 p-[4px_5px]"
      >
        <Button type="button" variant="ghost" size="sm" className={iconBtnExtra} title={t("Undo")} onClick={() => { editor.chain().focus().undo().run(); }} disabled={!ui.canUndo}>
          <Undo className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="sm" className={iconBtnExtra} title={t("Redo")} onClick={() => { editor.chain().focus().redo().run(); }} disabled={!ui.canRedo}>
          <Redo className="h-3.5 w-3.5" />
        </Button>
        <span aria-hidden className={sep} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="ghost" size="sm" className={cn("h-[var(--chrome-icon-btn)] gap-1 rounded-[5px] px-2 text-chrome-ink-2 hover:bg-chrome-open", extra)}>
                <Type className="h-3.5 w-3.5" />
                <span className="text-xs">{t(currentFontSizeLabel)}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="start" className="min-w-40">
            {FONT_SIZES.map((size) => (
              <DropdownMenuItem
                key={size.value}
                onClick={() => { editor.chain().focus().setFontSize(size.value).run(); }}
              >
                {t(size.label)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              onClick={() => { editor.chain().focus().unsetFontSize().run(); }}
            >
              {t("Reset")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={ui.bold} onPressedChange={() => { editor.chain().focus().toggleBold().run(); }} className={iconBtn} aria-label={t("Bold")}>
          <Bold className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.italic} onPressedChange={() => { editor.chain().focus().toggleItalic().run(); }} className={iconBtn} aria-label={t("Italic")}>
          <Italic className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.underline} onPressedChange={() => { editor.chain().focus().toggleUnderline().run(); }} className={iconBtnExtra} aria-label={t("Underline")}>
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.strike} onPressedChange={() => { editor.chain().focus().toggleStrike().run(); }} className={iconBtnExtra} aria-label={t("Strikethrough")}>
          <Strikethrough className="h-3.5 w-3.5" />
        </Toggle>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={ui.alignLeft} onPressedChange={() => { editor.chain().focus().setTextAlign("left").run(); }} className={iconBtnExtra} aria-label={t("Align left")}>
          <AlignLeft className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.alignCenter} onPressedChange={() => { editor.chain().focus().setTextAlign("center").run(); }} className={iconBtnExtra} aria-label={t("Align center")}>
          <AlignCenter className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.alignRight} onPressedChange={() => { editor.chain().focus().setTextAlign("right").run(); }} className={iconBtnExtra} aria-label={t("Align right")}>
          <AlignRight className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.alignJustify} onPressedChange={() => { editor.chain().focus().setTextAlign("justify").run(); }} className={iconBtnExtra} aria-label={t("Justify")}>
          <AlignJustify className="h-3.5 w-3.5" />
        </Toggle>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={ui.bulletList} onPressedChange={() => { editor.chain().focus().toggleBulletList().run(); }} className={iconBtn} aria-label={t("Bullet list")}>
          <List className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={ui.orderedList} onPressedChange={() => { editor.chain().focus().toggleOrderedList().run(); }} className={iconBtnExtra} aria-label={t("Numbered list")}>
          <ListOrdered className="h-3.5 w-3.5" />
        </Toggle>
        {/* Nest / un-nest the current list item (also bound to Tab / Shift+Tab).
            Disabled outside a list, or when nesting further isn't possible. */}
        <Button type="button" variant="ghost" size="sm" title={t("Outdent (Shift+Tab)")} className={iconBtnExtra} disabled={!ui.canLift} onClick={() => { editor.chain().focus().liftListItem("listItem").run(); }}>
          <IndentDecrease className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="sm" title={t("Indent (Tab)")} className={iconBtnExtra} disabled={!ui.canSink} onClick={() => { editor.chain().focus().sinkListItem("listItem").run(); }}>
          <IndentIncrease className="h-3.5 w-3.5" />
        </Button>
        {/* Insert a soft line break (hardBreak / <br>) — drops to a new line
            inside the SAME paragraph or bullet, without starting a new one. */}
        <Button type="button" variant="ghost" size="sm" title={t("Line break")} className={iconBtnExtra} onClick={() => { editor.chain().focus().setHardBreak().run(); }}>
          <WrapText className="h-3.5 w-3.5" />
        </Button>
        <span aria-hidden className={sep} />
        <Toggle size="sm" pressed={ui.blockquote} onPressedChange={() => { editor.chain().focus().toggleBlockquote().run(); }} className={iconBtnExtra} aria-label={t("Quote")}>
          <Quote className="h-3.5 w-3.5" />
        </Toggle>
        <Button type="button" variant="ghost" size="sm" title={t("Horizontal rule")} className={iconBtnExtra} onClick={() => { editor.chain().focus().setHorizontalRule().run(); }}>
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger
            render={
              <Toggle size="sm" pressed={ui.link} onPressedChange={openLinkPopover} className={iconBtn} aria-label={t("Link")} title={t("Add link — Markdown supported")}>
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
                <Button type="button" size="sm" className="h-8 flex-1" onClick={applyLink}>{t("Apply")}</Button>
                {ui.link && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8"
                    onClick={() => { editor.chain().focus().unsetLink().run(); setLinkPopoverOpen(false); }}
                  >
                    {t("Remove")}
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
          className={iconBtnExtra}
          title={t("Upload image")}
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
          aria-label={t("Upload image")}
        />
        <ColorPickerPopover
          value={ui.color ?? undefined}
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
          label={t("Text color")}
          size="md"
        />
        <Toggle
          size="sm"
          pressed={showAllTools}
          onPressedChange={setShowAllTools}
          className={cn(iconBtn, "sm:hidden")}
          aria-label={showAllTools ? t("Fewer formatting options") : t("More formatting options")}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Toggle>
        {imageSelected && (
          <>
            <span aria-hidden className={sep} />
            <span className="px-1 text-xs text-chrome-ink-3">{t("Image:")}</span>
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
                {t(size.label)}
              </Button>
            ))}
          </>
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
