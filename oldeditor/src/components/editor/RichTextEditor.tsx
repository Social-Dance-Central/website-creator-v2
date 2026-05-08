import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import Image from '@tiptap/extension-image';
import { Extension, mergeAttributes } from '@tiptap/core';
import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase/externalClient';
import { uploadToR2, isR2Enabled } from '@/lib/r2Upload';
import { toast } from 'sonner';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Link as LinkIcon,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Minus,
  Undo,
  Redo,
  Type,
  Palette,
  Upload,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { Separator } from '@/components/ui/separator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Input } from '@/components/ui/input';

// Custom font size extension
const FontSize = Extension.create({
  name: 'fontSize',

  addOptions() {
    return {
      types: ['textStyle'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: element => element.style.fontSize?.replace(/['"]+/g, ''),
            renderHTML: attributes => {
              if (!attributes.fontSize) {
                return {};
              }
              return {
                style: `font-size: ${attributes.fontSize}`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize: (fontSize: string) => ({ chain }) => {
        return chain().setMark('textStyle', { fontSize }).run();
      },
      unsetFontSize: () => ({ chain }) => {
        return chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run();
      },
    };
  },
});

// Size to CSS class mapping for reliable sizing
const sizeClasses: Record<string, string> = {
  small: 'rr-image-small',
  medium: 'rr-image-medium',
  large: 'rr-image-large',
  full: 'rr-image-full',
};

// CSS for image sizes - injected into document
const imageStylesCSS = `
.rr-image-small { max-width: 25% !important; }
.rr-image-medium { max-width: 50% !important; }
.rr-image-large { max-width: 75% !important; }
.rr-image-full { max-width: 100% !important; }
`;

const stripWidthClasses = (className: string) => {
  return (className || '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((cls) => {
      const base = cls.split(':').pop() || cls;
      if (base.startsWith('rr-image-')) return false;
      if (base.startsWith('rte-image-')) return false;
      if (base.startsWith('max-w-') || base.startsWith('w-') || base.startsWith('min-w-')) return false;
      if (base.startsWith('!max-w-') || base.startsWith('!w-') || base.startsWith('!min-w-')) return false;
      return true;
    })
    .join(' ')
    .trim();
};

const stripWidthRelatedStyles = (styleValue: unknown) => {
  if (typeof styleValue !== 'string') return undefined;

  const cleaned = styleValue
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => {
      const lower = part.toLowerCase();
      return !(
        lower.startsWith('width:') ||
        lower.startsWith('max-width:') ||
        lower.startsWith('min-width:')
      );
    })
    .join('; ');

  return cleaned.length ? cleaned : undefined;
};

// Normalize URL to ensure it has a protocol
const normalizeUrl = (url: string): string => {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('www.')) {
    return `https://${trimmed}`;
  }
  if (!trimmed.match(/^https?:\/\//) && !trimmed.startsWith('/') && !trimmed.startsWith('#')) {
    return `https://${trimmed}`;
  }
  return trimmed;
};

// Custom Image extension - truly inline, behaves like text
const LinkedImage = Image.extend({
  name: 'image',
  
  // Truly inline - images flow with text like words
  inline: true,
  group: 'inline',

  addAttributes() {
    return {
      src: {
        default: null,
      },
      alt: {
        default: null,
      },
      title: {
        default: null,
      },
      width: {
        default: null,
      },
      height: {
        default: null,
      },
      href: {
        default: null,
        parseHTML: element => {
          const parent = element.parentElement;
          if (parent?.tagName === 'A') {
            return parent.getAttribute('href');
          }
          return null;
        },
      },
      size: {
        default: 'medium',
        parseHTML: element => element.getAttribute('data-size') || 'medium',
        renderHTML: attributes => {
          return { 'data-size': attributes.size || 'medium' };
        },
      },
    };
  },

  renderHTML({ HTMLAttributes }) {
    const { href, size, 'data-size': dataSize, class: existingClass, style: existingStyle, ...imgAttrs } = HTMLAttributes;
    
    const effectiveSize = dataSize || size || 'medium';
    const sizeClass = sizeClasses[String(effectiveSize)] || sizeClasses.medium;
    
    const cleanClass = stripWidthClasses(existingClass || '');
    const finalClass = `${cleanClass} ${sizeClass}`.trim();

    const cleanedStyle = stripWidthRelatedStyles(existingStyle);
    if (cleanedStyle) {
      (imgAttrs as Record<string, unknown>).style = cleanedStyle;
    }
    
    const finalAttrs = mergeAttributes(this.options.HTMLAttributes, imgAttrs, {
      class: finalClass,
      'data-size': effectiveSize,
    });
    
    if (href) {
      const normalizedHref = normalizeUrl(href);
      return [
        'a',
        { href: normalizedHref, target: '_blank', rel: 'noopener noreferrer' },
        ['img', finalAttrs],
      ];
    }
    
    return ['img', finalAttrs];
  },

  parseHTML() {
    return [
      {
        tag: 'img[src]',
      },
      {
        tag: 'a img[src]',
        getAttrs: element => {
          const parent = (element as HTMLElement).parentElement;
          return {
            href: parent?.getAttribute('href') || null,
          };
        },
      },
    ];
  },
});

interface RichTextEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
  minHeight?: string;
  /** Page ID for storage path organization */
  pageId?: string;
  /** Theme text color — used as base text color and reset target */
  themeTextColor?: string;
  /** Theme background color for the editor area */
  themeBackground?: string;
  /** Theme card background color for the editor area */
  themeCardBackground?: string;
}

// Simplified Image Toolbar - just size picker
const ImageToolbar = ({ 
  editor, 
}: { 
  editor: ReturnType<typeof useEditor>;
}) => {
  if (!editor) return null;
  
  const currentSize = editor.getAttributes('image').size || 'medium';
  
  const setSize = (newSize: string) => {
    const { state, dispatch } = editor.view;
    const { selection } = state;
    
    let pos: number | null = null;
    let node = null;
    
    const nodeSelection = selection as { node?: { type: { name: string }; attrs: Record<string, unknown>; nodeSize: number } };
    if (nodeSelection.node && nodeSelection.node.type.name === 'image') {
      pos = selection.from;
      node = nodeSelection.node;
    } else {
      const $from = selection.$from;
      if ($from.nodeAfter?.type.name === 'image') {
        pos = $from.pos;
        node = $from.nodeAfter;
      } else if ($from.nodeBefore?.type.name === 'image') {
        pos = $from.pos - $from.nodeBefore.nodeSize;
        node = $from.nodeBefore;
      }
    }
    
    if (pos === null || !node) return;
    
    const newAttrs = { ...node.attrs, size: newSize };
    const tr = state.tr.setNodeMarkup(pos, undefined, newAttrs);
    dispatch(tr);
    editor.commands.focus();
    
    // Sync DOM classes immediately
    /* v8 ignore start — queueMicrotask body inside TipTap/ProseMirror dispatch is not executed in jsdom */
    queueMicrotask(() => {
      const editorView = editor?.view;
      if (!editorView) return;

      const rootDom = editorView.dom as HTMLElement;
      const imgEl =
        (rootDom.querySelector('img.ProseMirror-selectednode') as HTMLImageElement | null) ||
        (rootDom.querySelector('a.ProseMirror-selectednode img') as HTMLImageElement | null);

      if (!imgEl) return;

      const newSizeClass = sizeClasses[newSize] || sizeClasses.medium;
      const cleanedClasses = stripWidthClasses(imgEl.className);
      imgEl.className = `${cleanedClasses} ${newSizeClass}`.trim();
    });
    /* v8 ignore end */
  };

  const preventFocusLoss = (e: React.PointerEvent | React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div 
      className="flex items-center gap-1 p-1.5 bg-white border border-gray-300 rounded-md shadow-lg"
      onPointerDown={preventFocusLoss}
      onMouseDown={preventFocusLoss}
    >
      <span className="text-xs text-gray-500 mr-1">Size:</span>
      {(['small', 'medium', 'large', 'full'] as const).map((size) => (
        <Button
          key={size}
          type="button"
          variant={currentSize === size ? "default" : "outline"}
          size="sm"
          className="h-7 px-2 text-xs"
          onPointerDown={preventFocusLoss}
          onMouseDown={preventFocusLoss}
          onClick={() => setSize(size)}
        >
          {size === 'small' ? 'S' : size === 'medium' ? 'M' : size === 'large' ? 'L' : 'Full'}
        </Button>
      ))}
    </div>
  );
};

export const RichTextEditor = ({ content, onChange, placeholder: _placeholder, minHeight = '200px', pageId, themeTextColor, themeBackground, themeCardBackground }: RichTextEditorProps) => {
  const [linkUrl, setLinkUrl] = useState('');
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [showImageToolbar, setShowImageToolbar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-primary underline',
        },
      }),
      Underline,
      TextStyle,
      Color,
      FontSize,
      LinkedImage.configure({
        inline: true,
        allowBase64: false,
        HTMLAttributes: {
          class: 'h-auto rounded cursor-pointer inline align-middle',
        },
      }),
    ],
    content,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    onSelectionUpdate: ({ editor }) => {
      setShowImageToolbar(editor.isActive('image'));
    },
    editorProps: {
      attributes: {
        class: `prose prose-sm max-w-none p-3 focus:outline-none rounded-b-md prose-strong:text-inherit prose-em:text-inherit prose-hr:border-current [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_li]:mb-1 [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-blue-500 [&_img.ProseMirror-selectednode]:ring-offset-2`,
        style: `min-height: ${minHeight}; color: ${themeTextColor || '#111827'}; background-color: #ffffff`,
      },
      handleClick(view, pos, event) {
        const target = event.target as HTMLElement;
        const anchor = target.closest('a');
        if (anchor) {
          event.preventDefault();
          return true;
        }
        return false;
      },
      handleDOMEvents: {
        click: (view, event) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest?.('a');
          if (anchor) {
            event.preventDefault();
            return true;
          }
          return false;
        },
      },
    },
  });

  // Inject image size CSS into document head
  useEffect(() => {
    const styleId = 'rr-image-styles';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = imageStylesCSS;
      document.head.appendChild(style);
    }
  }, []);

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content);
    }
  }, [content, editor]);

  useEffect(() => {
    if (editor) {
      const el = editor.view.dom as HTMLElement;
      el.style.color = themeTextColor || '#111827';
      el.style.backgroundColor = '#ffffff';
    }
  }, [themeTextColor, themeBackground, themeCardBackground, editor]);

  if (!editor) {
    return null;
  }

  const openLinkPopover = () => {
    const previousUrl = editor.getAttributes('link').href || '';
    setLinkUrl(previousUrl);
    setLinkPopoverOpen(true);
  };

  const applyLink = () => {
    if (linkUrl === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const normalizedUrl = normalizeUrl(linkUrl);
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalizedUrl }).run();
      setLinkUrl(normalizedUrl);
    }
    setLinkPopoverOpen(false);
  };

  const removeLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkPopoverOpen(false);
    setLinkUrl('');
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be less than 5MB');
      return;
    }

    setIsUploadingImage(true);
    try {
      // Try R2 first if configured
      if (isR2Enabled() && pageId) {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token) {
          const { publicUrl } = await uploadToR2(file, pageId, 'image', token);
          editor.chain().focus().setImage({ src: publicUrl }).run();
          toast.success('Image uploaded and inserted');
          return;
        }
      }

      // Fallback: Supabase Storage
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error('You must be logged in to upload images');
        return;
      }

      const fileExt = file.name.split('.').pop();
      const folder = pageId || user.id; // Use pageId if available, fallback to user.id
      const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('event-images')
        .upload(fileName, file);

      if (uploadError) {
        console.error('Upload error:', uploadError);
        toast.error('Failed to upload image');
        return;
      }

      const { data: { publicUrl } } = supabase.storage
        .from('event-images')
        .getPublicUrl(fileName);

      editor.chain().focus().setImage({ src: publicUrl }).run();
      toast.success('Image uploaded and inserted');
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload image');
    } finally {
      setIsUploadingImage(false);
      event.target.value = '';
    }
  };

  const fontSizes = [
    { label: 'Small', value: '0.875rem' },
    { label: 'Normal', value: '1rem' },
    { label: 'Large', value: '1.25rem' },
    { label: 'Extra Large', value: '1.5rem' },
  ];

  const presetColors = [
    '#000000', '#374151', '#6B7280', '#9CA3AF',
    '#EF4444', '#F97316', '#F59E0B', '#EAB308',
    '#22C55E', '#10B981', '#14B8A6', '#06B6D4',
    '#3B82F6', '#6366F1', '#8B5CF6', '#A855F7',
    '#EC4899', '#F43F5E', '#FFFFFF',
  ];

  const getCurrentFontSize = () => {
    const attrs = editor.getAttributes('textStyle');
    const currentSize = attrs.fontSize;
    const found = fontSizes.find(s => s.value === currentSize);
    return found?.label || 'Size';
  };

  const getCurrentColor = () => {
    return editor.getAttributes('textStyle').color || themeTextColor || '#000000';
  };

  return (
    <div ref={editorContainerRef} className="border border-gray-300 rounded-md overflow-hidden relative">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 p-1.5 bg-gray-50 border-b border-gray-300">
        {/* Undo/Redo */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
        >
          <Undo className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
        >
          <Redo className="h-4 w-4" />
        </Button>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Font Size Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 px-2 gap-1">
              <Type className="h-4 w-4" />
              <span className="text-xs">{getCurrentFontSize()}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {fontSizes.map((size) => (
              <DropdownMenuItem
                key={size.value}
                onClick={() => (editor.chain().focus() as unknown as { setFontSize: (v: string) => { run: () => void } }).setFontSize(size.value).run()}
                style={{ fontSize: size.value }}
              >
                {size.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              onClick={() => (editor.chain().focus() as unknown as { unsetFontSize: () => { run: () => void } }).unsetFontSize().run()}
            >
              Reset Size
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Headings */}
        <Toggle
          size="sm"
          pressed={editor.isActive('heading', { level: 1 })}
          onPressedChange={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          className="h-8 w-8 p-0"
        >
          <Heading1 className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('heading', { level: 2 })}
          onPressedChange={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className="h-8 w-8 p-0"
        >
          <Heading2 className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('heading', { level: 3 })}
          onPressedChange={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className="h-8 w-8 p-0"
        >
          <Heading3 className="h-4 w-4" />
        </Toggle>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Text formatting */}
        <Toggle
          size="sm"
          pressed={editor.isActive('bold')}
          onPressedChange={() => editor.chain().focus().toggleBold().run()}
          className="h-8 w-8 p-0"
        >
          <Bold className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('italic')}
          onPressedChange={() => editor.chain().focus().toggleItalic().run()}
          className="h-8 w-8 p-0"
        >
          <Italic className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('underline')}
          onPressedChange={() => editor.chain().focus().toggleUnderline().run()}
          className="h-8 w-8 p-0"
        >
          <UnderlineIcon className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('strike')}
          onPressedChange={() => editor.chain().focus().toggleStrike().run()}
          className="h-8 w-8 p-0"
        >
          <Strikethrough className="h-4 w-4" />
        </Toggle>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Alignment */}
        <Toggle
          size="sm"
          pressed={editor.isActive({ textAlign: 'left' })}
          onPressedChange={() => editor.chain().focus().setTextAlign('left').run()}
          className="h-8 w-8 p-0"
        >
          <AlignLeft className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive({ textAlign: 'center' })}
          onPressedChange={() => editor.chain().focus().setTextAlign('center').run()}
          className="h-8 w-8 p-0"
        >
          <AlignCenter className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive({ textAlign: 'right' })}
          onPressedChange={() => editor.chain().focus().setTextAlign('right').run()}
          className="h-8 w-8 p-0"
        >
          <AlignRight className="h-4 w-4" />
        </Toggle>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Lists */}
        <Toggle
          size="sm"
          pressed={editor.isActive('bulletList')}
          onPressedChange={() => editor.chain().focus().toggleBulletList().run()}
          className="h-8 w-8 p-0"
        >
          <List className="h-4 w-4" />
        </Toggle>
        <Toggle
          size="sm"
          pressed={editor.isActive('orderedList')}
          onPressedChange={() => editor.chain().focus().toggleOrderedList().run()}
          className="h-8 w-8 p-0"
        >
          <ListOrdered className="h-4 w-4" />
        </Toggle>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Blockquote & HR */}
        <Toggle
          size="sm"
          pressed={editor.isActive('blockquote')}
          onPressedChange={() => editor.chain().focus().toggleBlockquote().run()}
          className="h-8 w-8 p-0"
        >
          <Quote className="h-4 w-4" />
        </Toggle>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          <Minus className="h-4 w-4" />
        </Button>

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Link */}
        <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
          <PopoverTrigger asChild>
            <Toggle
              size="sm"
              pressed={editor.isActive('link')}
              onPressedChange={() => openLinkPopover()}
              className="h-8 w-8 p-0"
              title="Add link (works for text and selected images)"
            >
              <LinkIcon className="h-4 w-4" />
            </Toggle>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-3" align="start">
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-sm font-medium">URL</label>
                <Input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="h-8"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyLink();
                    }
                  }}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="flex-1 h-8"
                  onClick={applyLink}
                >
                  Apply
                </Button>
                {editor.isActive('link') && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8"
                    onClick={removeLink}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* Image Upload */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploadingImage}
        >
          {isUploadingImage ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        <Separator orientation="vertical" className="mx-1 h-6" />

        {/* Text Color */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 relative">
              <Palette className="h-4 w-4" />
              <div 
                className="absolute bottom-1 left-1/2 -translate-x-1/2 w-4 h-1 rounded-sm"
                style={{ backgroundColor: getCurrentColor() }}
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-3" align="start">
            <div className="space-y-3">
              <div className="grid grid-cols-5 gap-1">
                {presetColors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className="w-6 h-6 rounded border border-gray-300 hover:scale-110 transition-transform"
                    style={{ backgroundColor: color }}
                    onClick={() => editor.chain().focus().setColor(color).run()}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="color"
                  value={getCurrentColor()}
                  onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                  className="w-8 h-8 p-0 border-0 cursor-pointer"
                />
                <Input
                  type="text"
                  value={getCurrentColor()}
                  onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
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
                Reset Color
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* Editor Content */}
      <div
        onClickCapture={(e) => {
          const target = e.target as HTMLElement | null;
          const anchor = target?.closest?.('a');
          if (anchor) e.preventDefault();
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Simple Image Toolbar - appears when image is selected */}
      {showImageToolbar && editor?.isActive('image') && (
        <div className="absolute left-2 right-2 z-50 flex justify-center" style={{ bottom: '8px' }}>
          <ImageToolbar editor={editor} />
        </div>
      )}
    </div>
  );
};
