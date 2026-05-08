# Editor Components

Components for the page editing interface accessible at `/edit`.

## Overview

The editor provides a split-screen interface with:
- **Left panel**: Tabbed sidebar with all editing controls
- **Right panel**: Live preview showing real-time changes

## Main Components

| File | Purpose |
|------|---------|
| `EditorLayout.tsx` | Main container with header, sidebar, preview. Handles page CRUD operations with database. |
| `EditorSidebar.tsx` | Tabbed sidebar containing all editor panels |
| `LivePreview.tsx` | Real-time preview using `PublicLanding` component |

## Modular Components

### `section-card/` - Sortable Section Card
Draggable/expandable card for each section with inline editing.

| File | Purpose |
|------|---------|
| `index.tsx` | Main orchestrator component |
| `types.ts` | Shared TypeScript types |
| `SectionCardHeader.tsx` | Header with icon, label input, visibility toggle, delete button |
| `SectionSelectors.tsx` | Type and layout dropdown selectors |
| `SectionContentEditor.tsx` | Collapsible content and background editor |
| `ParentRelationshipBadge.tsx` | Badge showing parent-child relationship for nested sections |

## Panels (`panels/`)

Individual editor panels accessible via tabs in the sidebar:

| Panel | Tab | Purpose |
|-------|-----|---------|
| `ContentEditor.tsx` | Content | Hero section content (title, tagline, CTAs) |
| `sections/` | Sections | Add/remove/reorder page sections (modular) |
| `DesignPanel.tsx` | Design | Colors, themes, typography grouped |
| `DesignEditor.tsx` | - | Color picker controls |
| `ThemesEditor.tsx` | - | Preset theme selection |
| `TypographyEditor.tsx` | - | Font family selection |
| `AnimationEditor.tsx` | Animation | Animation styles and speeds |
| `EffectsEditor.tsx` | Effects | Card styling, shadows, gradients |
| `SettingsEditor.tsx` | Settings | SEO, business info, footer links |
| `CTAEditor.tsx` | - | CTA button configuration |
| `SocialLinksEditor.tsx` | - | Social media links |
| `FooterLinksEditor.tsx` | - | Footer navigation links |
| `BlogEditor.tsx` | Blog | Blog post management |

### `panels/sections/` - Sections Editor Module
Modular sections management with drag-and-drop support.

| File | Purpose |
|------|---------|
| `index.tsx` | Main SectionsEditor component |
| `types.ts` | Shared TypeScript types |
| `useSectionCRUD.ts` | Hook for add/remove/update operations |
| `useSectionDragDrop.ts` | Hook for drag-and-drop functionality |
| `SectionEditorRenderer.tsx` | Switch for rendering section-specific editors |
| `SectionToolbar.tsx` | Toolbar with Add, Import, Export buttons |

## Section Editors (`section-editors/`)

One editor component per section type. Each handles the specific content fields for its section type:

- `AboutEditor.tsx` - Rich text content
- `LocationEditor.tsx` - Venue name, address, city, country
- `HighlightsEditor.tsx` - List of highlights with titles/descriptions
- `DetailsEditor.tsx` - Dance styles, instructors, DJs, dress code
- `GalleryEditor.tsx` - Multiple image uploads with SEO metadata
- `ImageSectionEditor.tsx` - Single image with caption/alt text
- `LinksEditor.tsx` - External links with action types
- `InfoEditor.tsx` - FAQ accordion items
- `AttributesEditor.tsx` - Feature badges with icons
- `VideoEditor.tsx` - YouTube/Vimeo/upload video
- `TestimonialsEditor.tsx` - Customer quotes with ratings
- `PricingEditor.tsx` - Pricing tiers with features
- `FormEditor.tsx` - Contact form builder
- `DownloadsEditor.tsx` - Downloadable files
- `BlogSectionEditor.tsx` - Blog display settings
- `HtmlBlockEditor.tsx` - Custom HTML embed
- `ScriptEditor.tsx` - Custom script embed

## Shared Components

| File | Purpose |
|------|---------|
| `ImageUpload.tsx` | Single image upload with preview |
| `MultiImageUpload.tsx` | Multiple image upload for galleries |
| `VideoUpload.tsx` | Video file upload |
| `FileUpload.tsx` | Generic file upload for downloads |
| `RichTextEditor.tsx` | TipTap WYSIWYG editor |
| `SectionBackgroundEditor.tsx` | Per-section background customization |
| `NavigationModeSelector.tsx` | Section navigation mode selection |
| `DividerSelector.tsx` | Section divider type selection |
| `DropZone.tsx` | Drag-and-drop target for section nesting |

## Data Flow

```
EditorLayout
  ├── loads page from database on mount
  ├── manages page state
  │
  ├── EditorSidebar
  │     ├── receives page + setPage
  │     ├── renders tabbed panels
  │     └── each panel modifies page state
  │
  └── LivePreview
        ├── receives page state
        └── renders PublicLanding with isPreview=true
```

## Key Patterns

1. **State Management**: Page state lives in `EditorLayout`, passed down via props
2. **Real-time Preview**: Changes to page state immediately re-render preview
3. **Section CRUD**: `sections/` module handles add/remove/reorder with drag-and-drop
4. **Inline Editing**: Section content editing happens inside expandable cards, not modals
5. **Batched Updates**: `updateSection` accepts object for multiple field updates
6. **Modular Architecture**: Large components split into focused modules for maintainability
