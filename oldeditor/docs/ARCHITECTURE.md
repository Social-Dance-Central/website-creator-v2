# Social Dance Central — Website Creator: Architecture Documentation

> Generated 2026-02-20 from full codebase analysis; revised 2026-04-17. Covers architecture, data flows, component relationships, and system diagrams.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [High-Level Architecture Diagram](#2-high-level-architecture-diagram)
3. [Frontend Architecture](#3-frontend-architecture)
   - [Routing](#31-routing)
   - [Component Tree](#32-component-tree)
   - [Editor Architecture](#33-editor-architecture)
   - [Public Rendering Architecture](#34-public-rendering-architecture)
4. [Server Architecture](#4-server-architecture)
   - [Express Setup](#41-express-setup)
   - [API Routes](#42-api-routes)
   - [Authentication Middleware](#43-authentication-middleware)
   - [Memory & Restart Policy](#44-memory--restart-policy)
5. [Data Model](#5-data-model)
   - [Page Interface](#51-page-interface)
   - [Section Interface](#52-section-interface)
   - [Section Content Types](#53-section-content-types)
   - [Blog Post Interface](#54-blog-post-interface)
   - [Database Schema (Supabase)](#55-database-schema-supabase)
6. [State Management](#6-state-management)
   - [Contexts](#61-contexts)
   - [Editor Hooks](#62-editor-hooks)
   - [Public Hooks](#63-public-hooks)
   - [Form Submission Pipeline](#64-form-submission-pipeline)
7. [Styling & Theming System](#7-styling--theming-system)
   - [CSS Variable Architecture](#71-css-variable-architecture)
   - [Color Flow Pipeline](#72-color-flow-pipeline)
   - [Editor/Preview Style Isolation](#73-editorpreview-style-isolation)
   - [SDC Brand Colors](#74-sdc-brand-colors)
   - [Animation System](#75-animation-system)
8. [Export Pipeline](#8-export-pipeline)
   - [GitHub Export Flow](#81-github-export-flow)
   - [ZIP Export Flow](#82-zip-export-flow)
   - [Export Cache System](#83-export-cache-system)
   - [GitHub App Authentication](#84-github-app-authentication)
   - [Media Pipeline](#85-media-pipeline)
   - [GitHub Push Hardening](#86-github-push-hardening)
9. [External Integrations](#9-external-integrations)
   - [Supabase](#91-supabase)
   - [GitHub App](#92-github-app)
   - [Resend Email](#93-resend-email)
   - [Cloudflare R2](#94-cloudflare-r2)
10. [Section System](#10-section-system)
    - [Section Types](#101-section-types)
    - [Section Renderer Pattern](#102-section-renderer-pattern)
    - [Layout Matrix](#103-layout-matrix)
11. [Multi-Language System](#11-multi-language-system)
12. [Build & Deployment](#12-build--deployment)
13. [File Reference](#13-file-reference)
14. [Mermaid Diagrams](#14-mermaid-diagrams)

---

## 1. System Overview

A full-stack website builder for dance businesses. Users authenticate via Supabase magic links, edit pages in a WYSIWYG editor with live preview, and export to GitHub or as a ZIP.

**Tech Stack**: React 19 + TypeScript 5.8 + Vite 6 + Express 5 + Tailwind CSS 3.4 + shadcn/ui + Supabase + GitHub App + Resend

---

## 2. High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                         BROWSER (Client)                            │
│                                                                     │
│  ┌──────────┐  ┌──────────────┐  ┌─────────────┐  ┌─────────────┐ │
│  │  SignIn   │  │   Editor UI  │  │  Public      │  │  Blog       │ │
│  │  (OTP)   │  │  (Protected) │  │  Landing     │  │  Pages      │ │
│  └────┬─────┘  └──────┬───────┘  └──────┬──────┘  └──────┬──────┘ │
│       │               │                 │                 │        │
│       ▼               ▼                 ▼                 ▼        │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │              Supabase Client (externalClient.ts)             │  │
│  │        Auth (JWT) · Database (pages, blog_posts) · Storage   │  │
│  └──────────────────────────┬───────────────────────────────────┘  │
└─────────────────────────────┼──────────────────────────────────────┘
                              │
                    ┌─────────▼──────────┐
                    │   Supabase Cloud   │
                    │  ┌──────────────┐  │
                    │  │ Auth (JWT)   │  │
                    │  │ PostgreSQL   │  │
                    │  │ Storage      │  │
                    │  └──────────────┘  │
                    └────────────────────┘
                              │
┌─────────────────────────────┼──────────────────────────────────────┐
│                     EXPRESS SERVER (:8080)                          │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                    API Routes                                 │  │
│  │                                                               │  │
│  │  POST /api/generate-webapp  ──▶ webapp-generator.ts           │  │
│  │       │                         ├── file-collector.ts         │  │
│  │       ▼                         ├── media-embedder.ts         │  │
│  │  export-cache.ts (UUID)         └── scaffold templates        │  │
│  │       │                                                       │  │
│  │  POST /api/github-push  ──▶ github-push.ts                   │  │
│  │                              └── github-auth.ts (JWT/RS256)   │  │
│  │                                      │                        │  │
│  │  POST /api/submit-form  ──▶ Resend   │                        │  │
│  │  POST /api/check-repo   ──▶──────────┘                        │  │
│  │  GET  /api/health                                             │  │
│  │  GET  /api/export-files/:id                                   │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ┌────────────────────┐  ┌────────────────────┐                    │
│  │ Dev: Vite HMR      │  │ Prod: dist/ static │                    │
│  │ middleware          │  │ + SPA fallback     │                    │
│  └────────────────────┘  └────────────────────┘                    │
└────────────────────────────────┬────────────────────────────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │      GitHub API         │
                    │  (via App Installation) │
                    │  Repos · Blobs · Trees  │
                    │  Commits · Refs         │
                    └─────────────────────────┘
```

---

## 3. Frontend Architecture

### 3.1 Routing

**File**: `src/App.tsx`

| Route | Component | Auth | Purpose |
|-------|-----------|------|---------|
| `/` | `Index` | Public | Landing page with sign-in CTA |
| `/sign-in` | `SignIn` | Public | Magic link email auth |
| `/auth/callback` | `AuthCallback` | Public | Supabase OAuth callback |
| `/edit` | `Edit` → `EditorLayout` | Protected | Main editor UI |
| `/blog` | `Blog` | Public | Blog index |
| `/blog/:slug` | `BlogPost` | Public | Individual blog post |
| `/p/:slug` | `PagePreview` | Public | Full page preview by slug |
| `/:slug` | `SectionPage` | Public | Standalone section page |
| `*` | `NotFound` | Public | 404 page |

### 3.2 Component Tree

```
App.tsx (QueryClientProvider + BrowserRouter + Toaster)
│
├── / ──────────── Index.tsx (hero + CTA)
├── /sign-in ──── SignIn.tsx (email OTP form)
├── /auth/callback AuthCallback.tsx (auth listener → /edit)
│
├── /edit ──────── Edit.tsx (auth guard)
│                  └── AdminProvider
│                      └── EditorLayout ◀── MAIN EDITOR (see §3.3)
│
├── /blog ──────── Blog.tsx (post list)
├── /blog/:slug ── BlogPost.tsx (single post)
├── /p/:slug ───── PagePreview.tsx → PublicLanding
├── /:slug ──────── SectionPage.tsx (standalone section page)
└── * ──────────── NotFound.tsx
```

### 3.3 Editor Architecture

```
EditorLayout (data-editor)
│  State: page, activeSectionId, focusSectionId, isFullScreenPreview
│  Hooks: useUndoRedo, useAutoBackup, useBackupRecovery, usePageCRUD, useGitHubPublish
│
├── <header> ─── Top Bar
│   ├── Mobile menu toggle (Sheet)
│   ├── Branding + PageSelector (page switcher)
│   ├── Undo/Redo buttons + history badge
│   ├── BackupIndicator
│   ├── Save button → usePageCRUD.savePage()
│   ├── Preview in new tab (Eye icon)
│   ├── Maximize (full-screen preview)
│   ├── Publish to GitHub → useGitHubPublish.publishChanges()
│   ├── AI Assistant (Sparkles)
│   └── Logout (AlertDialog)
│
├── <main> ─── Content Area
│   ├── Desktop: ResizablePanelGroup (horizontal)
│   │   ├── ResizablePanel (15-50%): EditorSidebar
│   │   ├── ResizableHandle
│   │   └── ResizablePanel: LivePreview
│   └── Mobile: LivePreview only (sidebar in Sheet overlay)
│
├── BackupRecoveryDialog (conditional)
└── Full-screen preview overlay (conditional)
```

#### EditorSidebar Tabs

```
EditorSidebar
│  Props: page, setPage, focusSectionId, isAdmin
│  State: activeTab
│
├── Tab: Content ──── ContentEditor
│   └── Hero content, title, tagline, CTAs, language selector
│
├── Tab: Sections ─── SectionsEditor
│   ├── SectionToolbar (add, expand all, import)
│   ├── DndContext (drag-drop reorder)
│   └── SortableSectionCard[] (expandable)
│       └── SectionEditorRenderer → type-specific editor
│           ├── FormEditor
│           ├── GalleryEditor
│           ├── DetailsEditor
│           ├── HighlightsEditor
│           └── ... (21 section types)
│
├── Tab: Blog ────── BlogEditor (CRUD blog posts)
│
├── Tab: Design ──── DesignPanel (Accordion)
│   ├── ThemesEditor (preset color themes)
│   ├── DesignEditor (individual color pickers)
│   ├── AnimationEditor (speed, type)
│   ├── EffectsEditor (glow, shadows)
│   └── TypographyEditor (font selection)
│
├── Tab: Analytics ── SEOSettingsPanel (scores, meta, schema.org)
├── Tab: Settings ─── SettingsEditor (GA, robots, canonical)
└── Tab: Advanced ─── AdvancedSettingsEditor (admin-only)
```

#### Editor ↔ Preview Click Bridge

```
User clicks section in Preview
       │
       ▼
LivePreview.onSectionClick(sectionId)
       │
       ▼
EditorLayout.handlePreviewSectionClick()
  ├── Sets activeSectionId
  ├── Switches sidebar to "Sections" tab
  └── Opens mobile sheet (if mobile)
       │
       ▼
EditorSidebar scrolls to & expands that section card
```

### 3.4 Public Rendering Architecture

```
PublicLanding (or SectionPage)
│  Hooks: usePublicLanguage, useEffectiveColors, useStyleSettings,
│         usePublicStyles, useDocumentHead, useSchemaOrg, useCTAHandlers
│
├── NavigationHeader (logo, menu items, language switcher)
│
├── HeroSection (title, tagline, location, dates, CTA button)
│   └── Background: image/video with overlay
│
├── Sections[] ─── renderSectionsWithLayout()
│   └── For each section:
│       └── SectionWrapper (background, divider, animation)
│           └── renderSectionContent(section.type) ── dispatches to:
│               ├── AboutSection
│               ├── GallerySection
│               ├── FormSection
│               ├── PricingSection
│               ├── TestimonialsSection
│               └── ... (21 types)
│
├── LanguageSwitcher (floating/inline, if multi-lang)
├── BottomCTA (optional call-to-action bar)
├── FloatingCTA (optional floating button)
├── FooterSection (business info, links, social)
└── JSON-LD schemas (useSchemaOrg)
```

---

## 4. Server Architecture

### 4.1 Express Setup

**File**: `server/index.ts`

```
Express App
│
├── Middleware
│   ├── express.json({ limit: "50mb" })
│   └── requireAuth (selective, per-route)
│
├── Dev Mode
│   ├── Vite loaded as middleware (HMR)
│   └── Single process: API + Vite dev server
│
├── Prod Mode
│   ├── Static: dist/ directory
│   └── SPA fallback: all non-API → index.html
│
└── Port: process.env.PORT || 8080
```

### 4.2 API Routes

| Method | Route | Auth | Purpose | Response |
|--------|-------|------|---------|----------|
| POST | `/api/generate-webapp` | JWT | Generate static site files, cache on disk | `{ exportId, fileCount, mediaFileCount }` |
| POST | `/api/github-push` | JWT | Push cached files to GitHub | `{ commitSha, commitUrl, repoUrl }` |
| GET | `/api/export-files/:exportId` | JWT | Retrieve cached files for ZIP | `{ files[] }` |
| POST | `/api/check-repo` | JWT | Check if GitHub repo exists | `{ exists, owner }` |
| POST | `/api/upload-url` | JWT | Presigned R2 PUT URL for direct browser upload | `{ uploadUrl, publicUrl, key }` |
| POST | `/api/delete-media` | JWT | Delete R2 objects by key list | `{ success, deleted }` |
| POST | `/api/cleanup-page-media` | JWT | Delete all R2 media for a page (prefix delete) | `{ success, deleted }` |
| POST | `/api/migrate-media-to-r2` | JWT | Copy Supabase Storage assets to R2, return URL map | `{ success, urlMap }` |
| POST | `/api/submit-form` | Public | Send form email via Resend | `{ success }` |
| GET | `/api/health` | Public | Health + memory + cache stats | `{ status, mode, memory, cache }` |

### 4.3 Authentication Middleware

```
Client Request
  │  Authorization: Bearer <JWT>
  ▼
requireAuth middleware
  │
  ├── Extract token from header
  ▼
supabase.auth.getUser(token)
  │
  ├── ✓ Valid → req.user = { id, email } → next()
  └── ✗ Invalid → 401 Unauthorized
```

### 4.4 Memory & Restart Policy

- `npm run start` runs with `--expose-gc`; `webapp-generator.ts` forces GC after each export.
- If RSS exceeds 500MB after an export (production only), the process schedules `process.exit(1)`. Railway then restarts the container.
- Rationale: V8 reserves pages even after GC; gallery-heavy exports fragment the heap and the reservations accumulate across requests. Periodic restart beats unbounded RSS growth.
- **Do not remove `--expose-gc`** from the start script, or forced GC silently no-ops.

---

## 5. Data Model

### 5.1 Page Interface

**File**: `src/types/page.ts`

```typescript
interface Page {
  // ── Identity ────────────────────────────
  id: string;                      // UUID
  owner_id: string;                // User ID

  // ── Hero Content ────────────────────────
  title: string;
  tagline?: string;
  location_text?: string;
  start_date?: string;
  end_date?: string;

  // ── Media ───────────────────────────────
  logo?: string;
  favicon?: string;
  banner?: string;                 // OG/social image
  hero_image?: string;
  hero_video?: string;
  hero_background_type?: "image" | "video";

  // ── Hero Layout ─────────────────────────
  hero_layout?: "centered" | "split" | "left" | "right" | "stacked" | "minimal";
  hero_height?: "full" | "large" | "medium" | "small";
  hero_overlay_opacity?: number;   // 0-100
  hero_blur?: number;              // 0-20px

  // ── Colors (HEX or HSL) ────────────────
  color_primary?: string;
  color_accent?: string;
  color_background?: string;
  color_gradient_end?: string;
  color_text?: string;
  color_card_background?: string;
  color_secondary_text?: string;
  color_hero_overlay?: string;
  color_button_text?: string;
  color_link?: string;
  color_footer_background?: string;
  color_glow?: string;
  color_border?: string;

  // ── Typography ──────────────────────────
  font_heading?: string;           // Default: "Outfit"
  font_body?: string;              // Default: "Inter"

  // ── Animation & Effects ─────────────────
  animation_style?: string;        // none | subtle | normal | dramatic
  animation_speed?: string;        // slow | normal | fast
  section_animation_type?: string; // fade-up | fade-in | slide-left | ...
  cta_animation_type?: string;     // pulse-glow | pulse | bounce | ...
  card_border_radius?: string;     // none | small | medium | large
  card_effect_style?: string;      // shadow-* | glow-* | none
  gradient_direction?: string;     // diagonal | horizontal | vertical | radial
  button_style?: string;           // solid | outline | gradient

  // ── CTAs ────────────────────────────────
  main_cta_label?: string;
  main_cta_target?: string;
  main_cta_type?: "whatsapp" | "url" | "scroll-to-section";
  show_bottom_cta?: boolean;
  show_floating_cta?: boolean;
  // ... (bottom_cta_*, floating_cta_* fields)

  // ── Footer/Business ─────────────────────
  business_name?: string;
  business_email?: string;
  business_phone?: string;
  business_address?: string;
  social_links?: SocialLink[];
  footer_links?: FooterLink[];

  // ── SEO ─────────────────────────────────
  seo_title?: string;
  seo_description?: string;
  canonical_url?: string;
  og_title?: string;
  og_image?: string;
  robots_index?: boolean;

  // ── Sections ────────────────────────────
  sections?: Section[];

  // ── Multi-language ──────────────────────
  translations?: Record<string, Partial<TranslatablePageContent>>;
  default_language?: string;
  enabled_languages?: string[];

  // ── Metadata ────────────────────────────
  status?: "draft" | "published";
  github_repo_name?: string;
  created_at?: string;
  updated_at?: string;
}
```

### 5.2 Section Interface

```typescript
interface Section {
  id: number;                      // Timestamp-based unique ID
  type: string;                    // Section type key (21 types)
  label: string;                   // Display name in nav
  description?: string;
  show: boolean;
  sort_order: number;

  // ── Layout ──────────────────────────────
  layout: "card" | "card-half" | "full-width";
  title_alignment?: "left" | "center" | "right";

  // ── Background ──────────────────────────
  background_type?: "default" | "solid" | "gradient" | "image" | "video";
  background_color?: string;
  gradient_start?: string;
  gradient_end?: string;
  background_image?: string;
  overlay_opacity?: number;        // 0-100

  // ── Navigation ──────────────────────────
  navigation_mode?: "menu" | "submenu" | "page" | "hidden";
  parent_section_id?: number;      // For submenu items
  page_slug?: string;              // For standalone pages
  hidden_location?: "main" | "page" | "parent";
  hidden_parent_id?: number;

  // ── Dividers ────────────────────────────
  divider_type?: string;           // wave | slant | curve | triangle | glow | shadow
  divider_color?: string;

  // ── Content (polymorphic) ───────────────
  content: SectionContent;
}
```

### 5.3 Section Content Types

Each section type stores different fields in `content`:

| Section Type | Key Content Fields |
|---|---|
| `about` | `text` (rich HTML) |
| `location` | `venueName`, `address`, `city`, `country` |
| `highlights` | `highlights[]` (text + icon), `highlightsDisplayMode` |
| `details` | `danceStyles[]`, `instructors[]`, `djs[]`, `dressCode`, `customDetails[]` |
| `gallery` | `images[]` (url + altText + caption) |
| `image` | `image`, `caption`, `altText` |
| `video` | `videoType`, `videoUrl` |
| `links` | `links[]` (label + target + type) |
| `info` | `items[]` (title + content) — FAQ accordion |
| `attributes` | `attributes[]` (label + icon + url) |
| `testimonials` | `testimonials[]` (quote + author + rating + photo) |
| `pricing` | `tiers[]` (name + price + features + CTA) |
| `form` | `fields[]`, `submitLabel`, `successMessage`, `notificationEmail`, `spamProtection` |
| `blog` | `blogLayout`, `postCount`, `showViewAll` |
| `button` | `buttonLabel`, `buttonType`, `buttonTarget`, `buttonStyle` |
| `downloads` | `files[]` (url + name + fileSize + fileType) |
| `html_block` | `htmlContent`, `htmlBlockAlignment` |
| `script` | `scriptContent`, `scriptAlignment` |
| `shortcode` | `shortcodeContent`, `shortcodeAlignment` |
| `ticket_tailor` | `ticketTailorShortcode`, `ticketTailorAlignment` |
| `countdown` | `countdownTargetDate`, `countdownTargetTime`, `countdownStyle` |

### 5.4 Blog Post Interface

```typescript
interface BlogPost {
  id: string;
  page_id: string;
  slug: string;
  title: string;
  content: string;                 // Rich HTML (TipTap)
  featured_image?: string;
  excerpt: string;
  author: string;
  tags: string[];
  published: boolean;
  published_at?: string;
  seo_title?: string;
  seo_description?: string;
}
```

### 5.5 Database Schema (Supabase)

```
┌────────────────────────────────────────────────────────────────┐
│                      SUPABASE SCHEMA                           │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌──────────┐     ┌──────────────────┐     ┌───────────────┐  │
│  │  auth.   │     │     pages        │     │  blog_posts   │  │
│  │  users   │◄────┤  id (uuid, PK)   │────▶│  id (uuid)    │  │
│  │          │     │  owner_id (FK)   │     │  page_id (FK) │  │
│  └────┬─────┘     │  title           │     │  slug (unique) │  │
│       │           │  sections (jsonb)│     │  title        │  │
│       │           │  translations    │     │  content      │  │
│       │           │  color_* fields  │     │  published    │  │
│       │           │  seo_* fields    │     │  published_at │  │
│       │           │  status          │     └───────────────┘  │
│       │           │  github_repo_name│                        │
│       │           └──────┬───────────┘                        │
│       │                  │                                    │
│       │     ┌────────────▼──────────┐     ┌───────────────┐  │
│       │     │ page_collaborators    │     │  user_roles    │  │
│       ├────▶│  page_id (FK)        │     │  user_id (FK) │  │
│       │     │  user_id             │◄────┤  role (enum)   │  │
│       │     │  role (enum)         │     │  admin | user  │  │
│       │     └───────────────────────┘     └───────────────┘  │
│                                                                │
│  Storage Buckets:                                              │
│  ├── event-images (public read, auth write)                   │
│  ├── event-videos (public read, auth write)                   │
│  └── downloads   (public read, auth write)                    │
│                                                                │
│  RLS Policies:                                                 │
│  ├── Published pages: public read                             │
│  ├── Own pages: full CRUD                                     │
│  ├── Admin: full access                                       │
│  └── Collaborators: role-based (owner/editor/viewer)          │
│                                                                │
│  Security Functions:                                           │
│  ├── is_admin() → boolean                                     │
│  ├── is_page_owner(page_id, user_id) → boolean               │
│  ├── can_view_page(page_id, user_id) → boolean               │
│  ├── can_edit_page(page_id, user_id) → boolean               │
│  └── protect_advanced_fields() → trigger                      │
└────────────────────────────────────────────────────────────────┘
```

---

## 6. State Management

### 6.1 Contexts

#### AdminContext (`src/contexts/AdminContext.tsx`)

```
AdminProvider({ userId })
  │
  ├── Queries: user_roles WHERE user_id AND role='admin'
  ├── State: { isAdmin: boolean, isLoadingAdminStatus: boolean }
  └── Used by: EditorLayout (show/hide Advanced tab)
```

#### EditorLanguageContext (`src/contexts/EditorLanguageContext.tsx`)

```
EditorLanguageProvider({ defaultLanguage, children })
  │
  ├── State: currentLanguage
  │
  ├── getTranslatedValue(page, field)
  │   └── Default lang: page[field]
  │   └── Other lang: page.translations[lang][field] || page[field]
  │
  ├── updateTranslation(page, field, value)
  │   └── Returns new page with translations[lang][field] = value
  │
  └── copyFromDefault(page)
      └── Copies all default-lang values to current language
```

### 6.2 Editor Hooks

```
┌──────────────────────────────────────────────────────────────────┐
│                    EDITOR STATE FLOW                              │
│                                                                  │
│  usePageCRUD()                                                   │
│  ├── loadPageById(id) → fetches from Supabase                  │
│  ├── savePage(page) → upserts to Supabase                      │
│  └── Creates page if user has none                              │
│       │                                                          │
│       ▼                                                          │
│  useUndoRedo()                                                   │
│  ├── setPage(update) → pushes to history stack (max 30)         │
│  ├── undo() / redo() → navigates history                        │
│  ├── hasUnsavedChanges = historyIndex !== savedHistoryIndex      │
│  └── markSaved() → called after successful save                 │
│       │                                                          │
│       ▼                                                          │
│  useAutoBackup(sections, pageId)                                 │
│  ├── Debounced save to localStorage (2s)                        │
│  ├── Rotating 5-slot backup per page                            │
│  └── useBackupRecovery() → recovery dialog on mount             │
│       │                                                          │
│       ▼                                                          │
│  useGitHubPublish()                                              │
│  ├── publishChanges(page) → generate + push                     │
│  └── Progress callbacks for UI feedback                          │
└──────────────────────────────────────────────────────────────────┘
```

### 6.3 Public Hooks

```
┌──────────────────────────────────────────────────────────────────┐
│                  PUBLIC RENDERING HOOKS                           │
│                                                                  │
│  Page data (from Supabase or editor state)                       │
│       │                                                          │
│       ├──▶ useEffectiveColors(page)                              │
│       │    └── Resolves: page.color_* → SDC_DEFAULTS fallback   │
│       │    └── Returns: { primary, accent, background, ... }    │
│       │                                                          │
│       ├──▶ useStyleSettings(page)                                │
│       │    └── Extracts: fonts, animations, effects             │
│       │    └── Returns: { fontHeading, animationSpeed, ... }    │
│       │                                                          │
│       ├──▶ usePublicStyles(settings, colors)                     │
│       │    └── Generates: CSS classes and inline styles          │
│       │    └── Returns: { getBorderRadiusValue(), ... }         │
│       │                                                          │
│       ├──▶ usePublicLanguage(page)                               │
│       │    └── Priority: forced > URL > localStorage > browser  │
│       │    └── Returns: { currentLanguage, getTranslatedPage }  │
│       │                                                          │
│       └──▶ useDocumentHead(options)                              │
│            └── Updates: title, meta, OG, hreflang, favicon      │
│            └── Loads: custom Google Fonts dynamically            │
└──────────────────────────────────────────────────────────────────┘
```

### 6.4 Form Submission Pipeline

```
┌──────────────────────────────────────────────────────────────────┐
│                  FORM SUBMISSION FLOW                             │
│                                                                  │
│  useFormSubmitCore.ts (shared)                                   │
│  ├── FormField, SpamProtectionSettings interfaces                │
│  ├── validateFields() → email, phone, required checks           │
│  ├── runSpamChecks() → honeypot + time + rate limiting          │
│  ├── prepareFormData() → Date → ISO string conversion           │
│  └── getSubmissionCount() / incrementSubmissionCount()           │
│       │                              │                           │
│       ▼                              ▼                           │
│  useFormSubmit.ts              useFormSubmitStatic.ts             │
│  (editor/live)                 (exported sites)                  │
│  ├── POST /api/submit-form     ├── formAction → external URL    │
│  └── Uses Supabase session     ├── OR /api/submit-form          │
│                                └── OR no-op (log only)          │
│                                                                  │
│  Server: /api/submit-form                                        │
│  ├── Build HTML email table from fields + formData              │
│  ├── Escape HTML (XSS prevention)                               │
│  └── Send via Resend API → notificationEmail                    │
└──────────────────────────────────────────────────────────────────┘
```

---

## 7. Styling & Theming System

### 7.1 CSS Variable Architecture

```css
/* BASE LAYER (src/index.css) */
:root {
  --background: 25 33% 95%;       /* Clarity */
  --foreground: 0 0% 20%;         /* Respect */
  --primary: 222 90% 53%;         /* Energy Blue */
  --secondary: 177 70% 55%;       /* Shine */
  --accent: 295 78% 76%;          /* Emotion */
  --card: 0 0% 100%;
  --border: 25 15% 85%;
  --radius: 0.75rem;
}

/* EDITOR SCOPE (pins editor chrome to brand colors) */
[data-editor] {
  --editor-bg: 25 33% 95%;
  --editor-card: 0 0% 100%;
  --editor-primary: 222 90% 53%;
  /* Overrides shared vars so editor is immune to page color changes */
  --background: var(--editor-bg);
  --card: var(--editor-card);
  --primary: var(--editor-primary);
  /* ... etc */
}

/* PAGE PREVIEW (runtime color override via inline styles) */
[data-page-preview] {
  isolation: isolate;  /* Stacking context boundary */
}
```

### 7.2 Color Flow Pipeline

```
Database (Supabase)
  │  page.color_primary = "#1B62F3" or "222 90% 53%"
  │
  ▼
brandingDefaults.ts → SDC_DEFAULTS.colors
  │  Provides fallbacks for all 13 color keys
  │
  ▼
useEffectiveColors(page)
  │  page.color_* || SDC_DEFAULTS.colors.*
  │  Returns: { primary, accent, background, text, ... }
  │
  ▼
colorUtils.ts
  │  normalizeToHSL(value, fallback) → "H S% L%"
  │  toCSS(color) → CSS-ready string
  │  hexToHSLValues(hex) → HSL conversion
  │
  ├──▶ PublicLanding (inline CSS variables on root div)
  │    └── Components use: hsl(var(--primary))
  │
  └──▶ Vite/GitHub export (copies same components + index.css)
       └── Same variables, same rendering pipeline
```

### 7.3 Editor/Preview Style Isolation

```
┌──────────────────────────────────────────────────────────┐
│  EditorLayout [data-editor]                              │
│  ┌──────────────────┐  ┌─────────────────────────────┐  │
│  │  EditorSidebar   │  │  LivePreview                │  │
│  │                  │  │  ┌───────────────────────┐  │  │
│  │  Uses fixed SDC  │  │  │ [data-page-preview]   │  │  │
│  │  brand colors    │  │  │ isolation: isolate    │  │  │
│  │  via --editor-*  │  │  │                       │  │  │
│  │  variables       │  │  │ Uses dynamic page     │  │  │
│  │                  │  │  │ colors via inline     │  │  │
│  │  IMMUNE to page  │  │  │ CSS variable          │  │  │
│  │  color changes   │  │  │ overrides             │  │  │
│  │                  │  │  │                       │  │  │
│  └──────────────────┘  │  └───────────────────────┘  │  │
│                        └─────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### 7.4 SDC Brand Colors

| Name | HSL | Hex | Role |
|------|-----|-----|------|
| Energy Blue | `222 90% 53%` | `#1B62F3` | Primary CTA, links, glow |
| Shine | `177 70% 55%` | `#37DBE0` | Secondary, gradient accent |
| Emotion | `295 78% 76%` | `#E992F0` | Accent, gradient end |
| Clarity | `25 33% 95%` | `#F5F1EE` | Background |
| Respect | `0 0% 20%` | `#333333` | Text / foreground |

### 7.5 Animation System

**Tailwind keyframes** (tailwind.config.ts + index.css):

| Animation | Usage |
|-----------|-------|
| `fade-in` | Generic fade |
| `fade-in-up` | Section entrance (default) |
| `slide-in-left` / `slide-in-right` | Horizontal entrance |
| `zoom-in` | Scale entrance |
| `pulse-glow` | CTA button glow (uses `--glow-color`) |
| `hover-lift` | Card hover effect |
| `shake` / `heartbeat` | CTA attention grabbers |
| `sdc-pulse` | Loading spinner |

**Speed modifiers**: `.animation-slow` (0.8s) / `.animation-fast` (0.2s)

**Glow system**: `.card-glow-subtle|medium|strong` using `color-mix()` with `--glow-color`

---

## 8. Export Pipeline

### 8.1 GitHub Export Flow

```
User clicks "Publish to GitHub"
       │
       ▼
useGitHubPublish.publishChanges()
       │
       ├── 1. Fetch page data from Supabase
       ├── 2. Fetch blog posts from Supabase
       │
       ▼
POST /api/generate-webapp
       │
       ├── webapp-generator.ts
       │   ├── scaffold templates (package.json, vite.config, etc.)
       │   ├── media-embedder.ts (download images → base64)
       │   ├── file-collector.ts (collect components + libs)
       │   │   ├── Scans: src/hooks/public/, src/lib/public/ (recursive, no allowlists)
       │   │   ├── Swap: BlogSection → BlogSectionExport
       │   │   ├── Swap: useFormSubmit → export-swaps/useFormSubmitStatic
       │   │   └── Remove Supabase imports
       │   └── Generate: index.html, App.tsx, routes, sitemap, robots.txt
       │
       ├── Store in export-cache (UUID → files)
       └── Return: { exportId, fileCount }
       │
       ▼
POST /api/github-push
       │
       ├── Retrieve files from cache by exportId
       ├── github-auth.ts
       │   ├── Sign JWT (RS256, App ID as issuer)
       │   └── Exchange JWT → installation access token
       │
       ├── github-push.ts
       │   ├── Check/create repo
       │   ├── Get branch reference (base tree SHA)
       │   ├── Create blobs (10 concurrent)
       │   ├── Create tree (base_tree + new blobs)
       │   ├── Create commit (message + tree + parent)
       │   └── Update branch ref → new commit SHA
       │
       ├── Delete export from cache
       └── Return: { commitSha, commitUrl, repoUrl }
```

### 8.2 ZIP Export Flow

```
websiteExporter.downloadWebsiteZip(page, blogPosts)
       │
       ├── 1. Get Supabase session for auth
       │
       ├── 2. POST /api/generate-webapp → exportId
       │
       ├── 3. GET /api/export-files/{exportId} → files[]
       │
       ├── 4. Build ZIP with JSZip:
       │      ├── Generated files (HTML, CSS, JS, components)
       │      ├── data/blog-posts.json
       │      ├── data/child-pages.json
       │      └── Fallback: raw page-data.json if file fetch fails
       │
       └── 5. Trigger download: {title}-backup-{date}.zip
```

### 8.3 Export Cache System

**File**: `server/lib/export-cache.ts`

Disk-backed cache at `/tmp/sdc-exports/{exportId}/` — not purely in-memory.

```
/tmp/sdc-exports/{exportId}/
├── manifest.json          # text files + media refs (JSON)
└── media/
    ├── {hash}.jpg         # full-size (fallback path only; empty when R2 on)
    └── t/{hash}.jpg       # thumbnails
```

| Property | Value |
|----------|-------|
| TTL | 5 minutes from creation |
| Concurrency limit | 5 active exports |
| Disk cap | 1 GB across all exports (oldest evicted first) |
| Cleanup interval | 60s (expired + orphan dirs) |
| Crash recovery | `getExport()` re-reads `manifest.json` if in-memory index is cold |
| Shutdown | Best-effort cleanup on SIGTERM/SIGINT |

Export IDs are UUID v4. Concurrent requests for the same page produce independent exports (no deduplication).

### 8.4 GitHub App Authentication

```
GitHub App (registered at github.com)
  │
  ├── App ID + RSA Private Key (PKCS#8 PEM)
  │
  ▼
generateGitHubAppJWT()
  │  Sign RS256 JWT (iss: appId, exp: +10min)
  │  Handles: PKCS#1→PKCS#8 conversion, PEM normalization
  │
  ▼
POST /app/installations/{id}/access_tokens
  │  Exchange JWT → Installation token (1 hour)
  │
  ▼
GitHub API calls with: Authorization: token {installationToken}
  ├── GET  /repos/{owner}/{repo}
  ├── POST /repos/{owner}/{repo}/git/blobs
  ├── POST /repos/{owner}/{repo}/git/trees
  ├── POST /repos/{owner}/{repo}/git/commits
  └── PATCH /repos/{owner}/{repo}/git/refs/heads/{branch}
```

### 8.5 Media Pipeline

Two modes selected at export time by env configuration:

1. **R2 configured** (`R2_ENDPOINT` + credentials): CDN URLs on `pageData` pass through unchanged. No per-export download; media files are not copied into the cache.
2. **R2 absent**: `media-embedder.ts` downloads each referenced image to `/tmp/sdc-exports/{exportId}/media/` and rewrites URLs in page data to `/media/{filename}`.

Both modes:
- Per-file cap: 10 MB (larger downloads rejected with error).
- YouTube / Vimeo / TikTok URLs are never downloaded — they render as iframes in the exported site.
- Thumbnail variants live at `media/t/{filename}` (Supabase transform applied to gallery images).

### 8.6 GitHub Push Hardening

`server/lib/github-push.ts` guards against large-export failures:

- **Blob creation**: 10 concurrent, 1.5s delay between batches. Local file SHA is compared to the remote tree SHA — unchanged files are skipped entirely.
- **Tree creation**: when the materialized tree would exceed 100 entries, chunked deltas are stacked — `tree1` uses `base_tree={baseTreeSha}`, `tree2` uses `base_tree={tree1.sha}`, etc. This sidesteps GitHub 502s on very large trees.
- **Retry policy**: 3 attempts with exponential backoff (1s → 2s → 4s) on 5xx and 429 responses.
- **Installation token**: cached per push; regenerated if older than 50 min (token lifetime is ~60 min).

---

## 9. External Integrations

### 9.1 Supabase

| Usage | Client | Details |
|-------|--------|---------|
| Auth (magic link OTP) | `externalClient.ts` | `signInWithOtp()`, `onAuthStateChange()` |
| Database (pages, blog) | `externalClient.ts` | CRUD via `.from().select/insert/update/delete()` |
| Storage (images, video) | `externalClient.ts` | 3 public buckets: event-images, event-videos, downloads |
| JWT validation (server) | `createClient` in server | `auth.getUser(token)` in requireAuth middleware |

**Fallback**: Hardcoded external instance URL + anon key if env vars missing.

### 9.2 GitHub App

| Component | File |
|-----------|------|
| JWT signing (RS256) | `server/lib/github-auth.ts` |
| Installation token exchange | `server/lib/github-auth.ts` |
| File push (blob→tree→commit→ref) | `server/lib/github-push.ts` |
| Repo check/create | `server/lib/github-push.ts` |

**Env vars**: `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_INSTALLATION_ID`

### 9.3 Resend Email

| Component | File |
|-----------|------|
| Form submission email | `server/index.ts` POST `/api/submit-form` |
| HTML email template | Built inline with gradient header + field table |
| Graceful degradation | No API key → log + success; No email → no-op |

**Env vars**: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`

### 9.4 Cloudflare R2

S3-compatible object store for user media (primarily images).

| Component | Detail |
|-----------|--------|
| Client | `server/lib/r2.ts` (AWS SDK v3: `@aws-sdk/client-s3` + presigner) |
| Bucket layout | `pages/{pageId}/media/{filename}` full-size · `pages/{pageId}/media/t/{filename}` thumbnail |
| Presigned URLs | 10-minute expiry; browser uploads directly (not proxied through Express) |
| Deletion | `/api/delete-media` (key list) · `/api/cleanup-page-media` (prefix `pages/{pageId}/`) |
| Migration | `/api/migrate-media-to-r2` walks Supabase Storage URLs → copies to R2 → returns old→new URL map (caller persists mapping) |

**Env vars**: `R2_ENDPOINT`, `R2_ACCESS_KEY`, `R2_SECRET_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`

When R2 is configured, the export pipeline passes CDN URLs straight through to `pageData.ts` and does not re-download media (see §8.5).

---

## 10. Section System

### 10.1 Section Types

21 section types in `src/lib/public/sectionTypeKeys.ts`:

| Category | Types |
|----------|-------|
| Content | about, highlights, info, attributes, testimonials, blog, countdown |
| Media | gallery, image, video, downloads, links, button |
| Venue | location, details |
| Commerce | pricing, form, ticket_tailor |
| Embed | html_block, script, shortcode |

### 10.2 Section Renderer Pattern

**File**: `src/lib/public/sectionRenderer.tsx`

```
renderSectionContent(section, props)
  │
  └── switch(section.type)
        ├── "about"         → AboutSection
        ├── "location"      → LocationSection
        ├── "highlights"    → HighlightsSection
        ├── "details"       → DetailsSection
        ├── "gallery"       → GallerySection
        ├── "image"         → ImageSection
        ├── "video"         → VideoSection
        ├── "links"         → LinksSection
        ├── "info"          → InfoSection
        ├── "attributes"    → AttributesSection
        ├── "testimonials"  → TestimonialsSection
        ├── "pricing"       → PricingSection
        ├── "form"          → FormSection
        ├── "downloads"     → DownloadsSection
        ├── "blog"          → BlogSection
        ├── "button"        → ButtonSection
        ├── "html_block"    → HtmlBlockSection
        ├── "script"        → ScriptSection
        ├── "shortcode"     → ShortcodeSection
        ├── "ticket_tailor" → TicketTailorSection
        └── "countdown"     → CountdownSection
```

### 10.3 Layout Matrix

**File**: `src/lib/sectionLayoutMatrix.ts`

| Layout | Description | Available For |
|--------|-------------|---------------|
| `card` | Centered card with padding + background | All section types |
| `card-half` | Half-width (two per row) | Simple: about, highlights, image, links, button, details, location, html_block, script, shortcode, countdown, info, attributes |
| `full-width` | Edge-to-edge, no card wrapper | All section types |

---

## 11. Multi-Language System

```
┌──────────────────────────────────────────────────────────────────┐
│                    LANGUAGE SYSTEM                                │
│                                                                  │
│  page.default_language = "en"                                    │
│  page.enabled_languages = ["en", "es", "fr"]                    │
│  page.translations = {                                           │
│    "es": { title: "Hola", tagline: "...", sections: { ... } },  │
│    "fr": { title: "Bonjour", ... }                              │
│  }                                                               │
│                                                                  │
│  ┌─── Editor Side ────────────────┐  ┌─── Public Side ────────┐ │
│  │  EditorLanguageContext          │  │  usePublicLanguage()    │ │
│  │  ├── currentLanguage state     │  │                         │ │
│  │  ├── getTranslatedValue()      │  │  Priority:              │ │
│  │  ├── updateTranslation()       │  │  1. forced (preview)    │ │
│  │  └── copyFromDefault()         │  │  2. URL ?lang=es        │ │
│  │                                │  │  3. localStorage        │ │
│  │  Default lang: edit page.field │  │  4. browser language    │ │
│  │  Other lang: edit translations │  │  5. page default        │ │
│  └────────────────────────────────┘  │  6. "en" fallback       │ │
│                                      │                         │ │
│  43 languages supported              │  getTranslatedPage()    │ │
│  (src/lib/public/languages.ts)              │  → merged page object   │ │
│  Each: code, name, native, flag      └─────────────────────────┘ │
│                                                                  │
│  SEO: hreflang tags for each enabled language                    │
│  OG: locale + locale:alternate tags                              │
└──────────────────────────────────────────────────────────────────┘
```

---

## 12. Build & Deployment

```
┌──────────────────────────────────────────────────────────────────┐
│                    BUILD PIPELINE                                 │
│                                                                  │
│  npm run dev                                                     │
│  └── NODE_ENV=development tsx server/index.ts                   │
│      └── Express + Vite HMR middleware → port 8080              │
│                                                                  │
│  npm run build                                                   │
│  ├── vite build → dist/ (React app bundle)                      │
│  └── tsc -p server/tsconfig.json → server-dist/ (Express)       │
│                                                                  │
│  npm run start                                                   │
│  └── NODE_ENV=production node server-dist/index.js              │
│      ├── Serves dist/ as static files                           │
│      ├── SPA fallback: non-API routes → index.html              │
│      └── API routes active on same port                         │
│                                                                  │
│  Deployment: Railway                                             │
│  ├── Build: npm run build                                        │
│  ├── Start: npm run start                                        │
│  ├── Port: $PORT (default 8080)                                  │
│  └── Env vars injected at runtime                                │
└──────────────────────────────────────────────────────────────────┘
```

---

## 13. File Reference

### Core Files

| File | Purpose |
|------|---------|
| `src/App.tsx` | Route definitions |
| `src/index.css` | CSS variables, animations, editor scope |
| `tailwind.config.ts` | Color system, keyframes, fonts |
| `vite.config.ts` | Build config, `@` alias, React SWC |

### Editor

| File | Purpose |
|------|---------|
| `src/components/editor/EditorLayout.tsx` | Main editor shell |
| `src/components/editor/EditorSidebar.tsx` | Tabbed sidebar panels |
| `src/components/editor/LivePreview.tsx` | Real-time preview |
| `src/components/editor/panels/sections/index.tsx` | Section CRUD + drag-drop |

### Public Rendering

| File | Purpose |
|------|---------|
| `src/components/public/landing/index.tsx` | PublicLanding renderer |
| `src/components/public/sections/*.tsx` | 21 section components |
| `src/lib/public/sectionRenderer.tsx` | Type → component dispatch |
| `src/lib/sectionLayoutMatrix.ts` | Layout validation (editor-only) |

### Hooks

| File | Purpose |
|------|---------|
| `src/hooks/editor/usePageCRUD.ts` | Page load/save/create |
| `src/hooks/editor/useUndoRedo.ts` | Undo/redo history (30 states) |
| `src/hooks/editor/useGitHubPublish.tsx` | GitHub publish flow |
| `src/hooks/editor/useAutoBackup.ts` | Auto-save to localStorage (2s debounce) |
| `src/hooks/public/useEffectiveColors.ts` | Color resolution (page → defaults) |
| `src/hooks/public/usePublicStyles.ts` | CSS class generators |
| `src/hooks/public/usePublicLanguage.ts` | Multi-language state |
| `src/hooks/public/useDocumentHead.ts` | SEO meta/OG/hreflang |
| `src/hooks/public/useFormSubmit.ts` | Form submission (editor) |
| `src/hooks/public/useFormSubmitCore.ts` | Shared form validation/spam logic |
| `src/hooks/public/useHashScroll.ts` | Scroll to hash target on public pages |
| `src/hooks/public/useScrollReveal.ts` | Reveal-on-scroll animation hook |
| `src/hooks/export-swaps/useFormSubmitStatic.ts` | Form submission (exported — replaces useFormSubmit at export) |

### Lib

| File | Purpose |
|------|---------|
| `src/lib/public/brandingDefaults.ts` | SDC_DEFAULTS (colors, fonts) |
| `src/lib/public/colorUtils.ts` | HSL/HEX conversion, normalization |
| `src/lib/public/languages.ts` | 43 languages (code, name, flag) |
| `src/lib/public/sectionRenderer.tsx` | Type → component dispatch |
| `src/lib/public/utils.ts` | cn() helper (clsx + tailwind-merge) |
| `src/lib/public/imageUtils.ts` | Image URL helpers (thumbnail transform, sizing) |
| `src/components/ui/sonner-static.tsx` | Export swap for sonner.tsx (no next-themes dep) |
| `src/components/ui/calendar-export.tsx` | Export swap for calendar.tsx (React 19 peer fix) |
| `src/lib/websiteExporter.ts` | ZIP download export |
| `src/lib/githubExporter.ts` | GitHub push client-side |
| `src/lib/sectionTypes.ts` | Section type definitions |

### Server

| File | Purpose |
|------|---------|
| `server/index.ts` | Express app, API routes, middleware |
| `server/config/env.ts` | Centralized env vars |
| `server/lib/github-auth.ts` | GitHub App JWT + token exchange |
| `server/lib/github-push.ts` | Push files to GitHub |
| `server/lib/webapp-generator.ts` | Generate static site files |
| `server/lib/export-cache.ts` | In-memory UUID cache (15min TTL) |
| `server/lib/file-collector.ts` | Collect source files for export |
| `server/lib/media-embedder.ts` | Download images to disk / rewrite URLs when R2 absent |
| `server/lib/r2.ts` | R2 S3-API client (presign, delete, list) |
| `server/lib/htmlUtils.ts` | HTML escaping + form field formatting (email body) |
| `server/lib/route-handlers.ts` | Extracted route handlers (testability) |
| `server/config/sharedDependencies.ts` | Shared dep lists for scaffold: editor-only filter + export dev deps |
| `server/templates/scaffold.ts` | Export template generators |

### Types

| File | Purpose |
|------|---------|
| `src/types/page.ts` | Page, Section, SectionContent interfaces |
| `src/types/blog.ts` | BlogPost interface |
| `server/types.ts` | OutputFile, GenerateWebappInput/Output |

### Supabase

| File | Purpose |
|------|---------|
| `src/lib/supabase/externalClient.ts` | Primary Supabase client (with fallback) |
| `src/contexts/AdminContext.tsx` | Admin role checking via user_roles |
| `supabase/migrations/*.sql` | Schema: tables, RLS, triggers, functions |

---

## 14. Mermaid Diagrams

Version-controlled diagrams-as-code. Edit in place when the shape of the system changes.

### 14.1 Component Diagram

```mermaid
graph TD
  subgraph Browser
    EditorUI[Editor UI /edit]
    PublicSite[Public Landing / Exported Site]
    SignIn[SignIn + AuthCallback]
  end

  subgraph "Express :8080"
    APIGen["/api/generate-webapp"]
    APIGH["/api/github-push"]
    APIFiles["/api/export-files/:id"]
    APIRepo["/api/check-repo"]
    APIForm["/api/submit-form"]
    APIR2Up["/api/upload-url"]
    APIR2Del["/api/delete-media"]
    APIR2Clean["/api/cleanup-page-media"]
    APIR2Mig["/api/migrate-media-to-r2"]
    Gen[webapp-generator]
    Push[github-push]
    Auth[github-auth]
    Cache[(disk cache /tmp/sdc-exports)]
    R2Lib[r2.ts]
  end

  subgraph External
    Supabase[(Supabase: auth + pages + blog + storage)]
    GitHubApp[GitHub App API]
    Resend[Resend]
    R2[(Cloudflare R2)]
  end

  SignIn -- JWT --> Supabase
  EditorUI -- CRUD --> Supabase
  EditorUI -- publish --> APIGen
  APIGen --> Gen --> Cache
  EditorUI -- push --> APIGH --> Push --> GitHubApp
  Push -- token --> Auth --> GitHubApp
  APIGH -- read --> Cache
  EditorUI -- zip --> APIFiles --> Cache
  EditorUI -- upload --> APIR2Up --> R2Lib --> R2
  EditorUI -- delete --> APIR2Del --> R2Lib
  EditorUI -- migrate --> APIR2Mig --> R2Lib
  PublicSite -- form --> APIForm --> Resend
  PublicSite -- media --> R2
```

### 14.2 Export Sequence

```mermaid
sequenceDiagram
  autonumber
  participant U as Editor
  participant S as Express
  participant G as webapp-generator
  participant C as export-cache (disk)
  participant R2 as R2
  participant GH as GitHub App API

  U->>S: POST /api/generate-webapp {pageData, blogPosts}
  S->>G: generateWebapp(input, exportId)
  alt R2 configured
    G->>R2: (no-op; CDN URLs pass through)
  else R2 absent
    G->>G: embedMedia() -> download to /tmp/.../media
  end
  G->>G: scan public/lib/hooks, apply swaps + import transforms
  G->>G: generate pageData.ts, blogData.ts, App.tsx, index.html, sitemap
  S->>C: storeExport(manifest.json)
  S-->>U: {exportId, fileCount}

  alt GitHub publish
    U->>S: POST /api/github-push {exportId, repoName}
    S->>GH: JWT -> installation token
    S->>GH: tree diff + blobs (10 concurrent, 1.5s delay)
    S->>GH: chunked trees (100-entry deltas)
    S->>GH: commit + ref update
    S->>C: deleteExport(exportId)
    S-->>U: {commitSha, commitUrl}
  else ZIP download
    U->>S: GET /api/export-files/{exportId}
    S->>C: read manifest
    S-->>U: {files[]}
  end

  opt memory pressure
    Note over S: RSS > 500MB (prod) -> process.exit(1)<br/>Railway restarts container
  end
```

### 14.3 Editor State Flow

```mermaid
graph LR
  UI[User edits field] --> Undo[useUndoRedo setPage]
  Undo -->|history push| Backup[useAutoBackup 2s debounce]
  Backup --> LS[(localStorage)]
  Undo -->|manual save| CRUD[usePageCRUD.savePage]
  CRUD --> DB[(Supabase pages)]
  CRUD -->|publish| Publish[useGitHubPublish]
  Publish --> API[POST /api/generate-webapp → /api/github-push]
  LS -.recovery on mount.-> CRUD
```
