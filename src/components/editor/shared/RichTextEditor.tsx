import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import { useEffect, useState } from "react";
import {
  Bold, Italic, Underline as UnderlineIcon, AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Link as LinkIcon, Heading1, Heading2, Heading3,
  Undo, Redo,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";

interface RichTextEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
}

export function RichTextEditor({ content, onChange, minHeight = "150px" }: RichTextEditorProps) {
  const [linkUrl, setLinkUrl] = useState("");
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Link.configure({ openOnClick: false, HTMLAttributes: { class: "text-primary underline" } }),
      Underline,
      TextStyle,
      Color,
    ],
    content,
    onUpdate: ({ editor: e }) => { onChange(e.getHTML()); },
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none p-3 focus:outline-none rounded-b-md",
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
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger asChild>
            <Toggle size="sm" pressed={editor.isActive("link")} onPressedChange={openLinkPopover} className="h-7 w-7 p-0">
              <LinkIcon className="h-3.5 w-3.5" />
            </Toggle>
          </PopoverTrigger>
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
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
