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
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Link as LinkIcon, Heading1, Heading2, Heading3,
  Quote, Minus, Undo, Redo, Type, Palette, Upload, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";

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

const PRESET_COLORS = [
  "#000000", "#374151", "#6B7280", "#9CA3AF",
  "#EF4444", "#F97316", "#F59E0B", "#EAB308",
  "#22C55E", "#10B981", "#14B8A6", "#06B6D4",
  "#3B82F6", "#6366F1", "#8B5CF6", "#A855F7",
  "#EC4899", "#F43F5E", "#FFFFFF",
];

const IMAGE_SIZES: { value: string; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "full", label: "Full" },
];

export function RichTextEditor({ content, onChange, minHeight = "150px", pageId, themeTextColor }: RichTextEditorProps) {
  const [linkUrl, setLinkUrl] = useState("");
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Link.configure({ openOnClick: false, HTMLAttributes: { class: "text-primary underline" } }),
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
    onUpdate: ({ editor: e }) => { onChange(e.getHTML()); },
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none p-3 focus:outline-none rounded-b-md [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring [&_img.ProseMirror-selectednode]:ring-offset-2",
        style: `min-height: ${minHeight}`,
      },
    },
  });

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content);
    }
  }, [content, editor]);

  if (!editor) return null;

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
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      event.target.value = "";
      return;
    }

    setUploading(true);
    try {
      const { uploadImage } = await import("@/lib/media-upload");
      const result = await uploadImage(file, pageId ?? "shared");
      editor.chain().focus().setImage({ src: result.url }).run();
      toast.success("Image uploaded");
    } catch {
      toast.error("Failed to upload image");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const currentFontSizeLabel =
    FONT_SIZES.find((s) => s.value === editor.getAttributes("textStyle").fontSize)?.label ?? "Size";

  const currentColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? themeTextColor ?? "#000000";

  const imageSelected = editor.isActive("image");
  const currentImageSize = (editor.getAttributes("image").size as string | undefined) ?? "medium";

  return (
    <div className="border border-border rounded-md overflow-hidden">
      <div className="flex flex-wrap items-center gap-0.5 p-1.5 bg-muted/50 border-b border-border">
        <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { editor.chain().focus().undo().run(); }} disabled={!editor.can().undo()}>
          <Undo className="h-3.5 w-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { editor.chain().focus().redo().run(); }} disabled={!editor.can().redo()}>
          <Redo className="h-3.5 w-3.5" />
        </Button>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 gap-1">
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
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Toggle size="sm" pressed={editor.isActive("heading", { level: 1 })} onPressedChange={() => { editor.chain().focus().toggleHeading({ level: 1 }).run(); }} className="h-7 w-7 p-0">
          <Heading1 className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("heading", { level: 2 })} onPressedChange={() => { editor.chain().focus().toggleHeading({ level: 2 }).run(); }} className="h-7 w-7 p-0">
          <Heading2 className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("heading", { level: 3 })} onPressedChange={() => { editor.chain().focus().toggleHeading({ level: 3 }).run(); }} className="h-7 w-7 p-0">
          <Heading3 className="h-3.5 w-3.5" />
        </Toggle>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Toggle size="sm" pressed={editor.isActive("bold")} onPressedChange={() => { editor.chain().focus().toggleBold().run(); }} className="h-7 w-7 p-0">
          <Bold className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("italic")} onPressedChange={() => { editor.chain().focus().toggleItalic().run(); }} className="h-7 w-7 p-0">
          <Italic className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("underline")} onPressedChange={() => { editor.chain().focus().toggleUnderline().run(); }} className="h-7 w-7 p-0">
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("strike")} onPressedChange={() => { editor.chain().focus().toggleStrike().run(); }} className="h-7 w-7 p-0">
          <Strikethrough className="h-3.5 w-3.5" />
        </Toggle>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "left" })} onPressedChange={() => { editor.chain().focus().setTextAlign("left").run(); }} className="h-7 w-7 p-0">
          <AlignLeft className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "center" })} onPressedChange={() => { editor.chain().focus().setTextAlign("center").run(); }} className="h-7 w-7 p-0">
          <AlignCenter className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive({ textAlign: "right" })} onPressedChange={() => { editor.chain().focus().setTextAlign("right").run(); }} className="h-7 w-7 p-0">
          <AlignRight className="h-3.5 w-3.5" />
        </Toggle>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Toggle size="sm" pressed={editor.isActive("bulletList")} onPressedChange={() => { editor.chain().focus().toggleBulletList().run(); }} className="h-7 w-7 p-0">
          <List className="h-3.5 w-3.5" />
        </Toggle>
        <Toggle size="sm" pressed={editor.isActive("orderedList")} onPressedChange={() => { editor.chain().focus().toggleOrderedList().run(); }} className="h-7 w-7 p-0">
          <ListOrdered className="h-3.5 w-3.5" />
        </Toggle>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Toggle size="sm" pressed={editor.isActive("blockquote")} onPressedChange={() => { editor.chain().focus().toggleBlockquote().run(); }} className="h-7 w-7 p-0">
          <Quote className="h-3.5 w-3.5" />
        </Toggle>
        <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { editor.chain().focus().setHorizontalRule().run(); }}>
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger
            render={
              <Toggle size="sm" pressed={editor.isActive("link")} onPressedChange={openLinkPopover} className="h-7 w-7 p-0">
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
                className="h-8"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }}
              />
              <div className="flex gap-2">
                <Button type="button" size="sm" className="flex-1 h-8" onClick={applyLink}>Apply</Button>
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
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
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
        />
        <Separator orientation="vertical" className="mx-1 h-5" />
        <Popover>
          <PopoverTrigger
            render={
              <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0 relative">
                <Palette className="h-3.5 w-3.5" />
                <span
                  className="absolute bottom-1 left-1/2 -translate-x-1/2 w-4 h-1 rounded-sm"
                  style={{ backgroundColor: currentColor }}
                />
              </Button>
            }
          />
          <PopoverContent className="w-auto p-3" align="start">
            <div className="space-y-3">
              <div className="grid grid-cols-5 gap-1">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className="w-6 h-6 rounded border border-border hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                    onClick={() => { editor.chain().focus().setColor(color).run(); }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="color"
                  value={currentColor}
                  onChange={(e) => { editor.chain().focus().setColor(e.target.value).run(); }}
                  className="w-8 h-8 p-0 border-0 cursor-pointer"
                />
                <Input
                  type="text"
                  value={currentColor}
                  onChange={(e) => { editor.chain().focus().setColor(e.target.value).run(); }}
                  placeholder="#000000"
                  className="flex-1 h-8 text-xs"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-7 text-xs"
                onClick={() => {
                  if (themeTextColor) {
                    editor.chain().focus().setColor(themeTextColor).run();
                  } else {
                    editor.chain().focus().unsetColor().run();
                  }
                }}
              >
                Reset
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        {imageSelected && (
          <>
            <Separator orientation="vertical" className="mx-1 h-5" />
            <span className="text-xs text-muted-foreground px-1">Image:</span>
            {IMAGE_SIZES.map((size) => (
              <Button
                key={size.value}
                type="button"
                variant={currentImageSize === size.value ? "default" : "outline"}
                size="sm"
                className="h-7 px-2 text-xs"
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
