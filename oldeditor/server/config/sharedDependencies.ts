/**
 * @file server/config/sharedDependencies.ts
 * @description Single source of truth for dependency management between editor and exports.
 * 
 * This configuration ensures that:
 * 1. Exported package.json versions match the editor's package.json for shared dependencies
 * 2. Editor-only dependencies are never included in exports
 * 3. Adding/updating a shared dependency in the editor automatically updates exports
 */

/**
 * Dependencies that should be EXCLUDED from exported static sites.
 * These are editor-only packages that are not needed in production exports.
 * 
 * The scaffold.ts reads from the main package.json and filters these out.
 */
export const EDITOR_ONLY_DEPENDENCIES = [
  // ─────────────────────────────────────────────────────────────────
  // Backend/Supabase - exports are fully static, no backend needed
  // ─────────────────────────────────────────────────────────────────
  "@supabase/supabase-js",
  "@supabase/ssr",
  "@lovable.dev/cloud-auth-js",
  
  // ─────────────────────────────────────────────────────────────────
  // Editor-only drag-drop packages (section reordering)
  // ─────────────────────────────────────────────────────────────────
  "@dnd-kit/core",
  "@dnd-kit/sortable", 
  "@dnd-kit/utilities",
  
  // ─────────────────────────────────────────────────────────────────
  // Editor-only data fetching (React Query for Supabase)
  // ─────────────────────────────────────────────────────────────────
  "@tanstack/react-query",
  
  // ─────────────────────────────────────────────────────────────────
  // Editor-only rich text editing (TipTap WYSIWYG)
  // ─────────────────────────────────────────────────────────────────
  "@tiptap/extension-color",
  "@tiptap/extension-image",
  "@tiptap/extension-link",
  "@tiptap/extension-text-align",
  "@tiptap/extension-text-style",
  "@tiptap/extension-underline",
  "@tiptap/react",
  "@tiptap/starter-kit",
  
  // ─────────────────────────────────────────────────────────────────
  // Server/auth packages (editor server only)
  // ─────────────────────────────────────────────────────────────────
  "jose",
  "express",
  "resend", // Editor uses resend package, exports use fetch API
  "@aws-sdk/client-s3", // R2 media uploads — editor server only
  "@aws-sdk/s3-request-presigner", // R2 presigned URLs — editor server only
  
  // ─────────────────────────────────────────────────────────────────
  // Build/dev tools
  // ─────────────────────────────────────────────────────────────────
  "tsx",
  
  // ─────────────────────────────────────────────────────────────────
  // Theme switching (exports use inline styles from pageData)
  // ─────────────────────────────────────────────────────────────────
  "next-themes",
  
  // ─────────────────────────────────────────────────────────────────
  // Zip generation (editor export feature only)
  // ─────────────────────────────────────────────────────────────────
  "jszip",
  
  // ─────────────────────────────────────────────────────────────────
  // Testing packages - dev only
  // ─────────────────────────────────────────────────────────────────
  "@testing-library/dom",
  "@testing-library/jest-dom",
  "@testing-library/react",
  "@testing-library/user-event",
  "vitest",
  "jsdom",
  
  // ─────────────────────────────────────────────────────────────────
  // Type packages for editor-only deps
  // ─────────────────────────────────────────────────────────────────
  "@types/dompurify",
  "@types/express",
] as const;

/**
 * Dev dependencies to include in exports (build toolchain).
 * These are needed to build the exported Vite project.
 */
export const EXPORT_DEV_DEPENDENCIES = [
  "@tailwindcss/typography",
  "@types/node",
  "@types/react",
  "@types/react-dom",
  "@vitejs/plugin-react-swc",
  "autoprefixer",
  "postcss",
  "tailwindcss",
  "typescript",
  "vite",
] as const;

/**
 * Core shared dependencies between editor and exports.
 * These MUST have matching versions in both environments.
 * 
 * Note: Versions are read from package.json at runtime, not hardcoded here.
 * This list serves as documentation of what's shared.
 */
export const SHARED_DEPENDENCIES = [
  // ─────────────────────────────────────────────────────────────────
  // Core React ecosystem
  // ─────────────────────────────────────────────────────────────────
  "react",
  "react-dom",
  "react-router-dom",
  
  // ─────────────────────────────────────────────────────────────────
  // Date handling
  // ─────────────────────────────────────────────────────────────────
  "date-fns",
  "react-day-picker",
  
  // ─────────────────────────────────────────────────────────────────
  // UI component libraries (Radix UI)
  // ─────────────────────────────────────────────────────────────────
  "@radix-ui/react-accordion",
  "@radix-ui/react-alert-dialog",
  "@radix-ui/react-aspect-ratio",
  "@radix-ui/react-checkbox",
  "@radix-ui/react-collapsible",
  "@radix-ui/react-dialog",
  "@radix-ui/react-dropdown-menu",
  "@radix-ui/react-label",
  "@radix-ui/react-popover",
  "@radix-ui/react-progress",
  "@radix-ui/react-radio-group",
  "@radix-ui/react-scroll-area",
  "@radix-ui/react-select",
  "@radix-ui/react-separator",
  "@radix-ui/react-slider",
  "@radix-ui/react-slot",
  "@radix-ui/react-switch",
  "@radix-ui/react-tabs",
  "@radix-ui/react-toast",
  "@radix-ui/react-toggle",
  "@radix-ui/react-toggle-group",
  "@radix-ui/react-tooltip",
  
  // ─────────────────────────────────────────────────────────────────
  // Icons
  // ─────────────────────────────────────────────────────────────────
  "lucide-react",
  
  // ─────────────────────────────────────────────────────────────────
  // Styling utilities
  // ─────────────────────────────────────────────────────────────────
  "class-variance-authority",
  "clsx",
  "tailwind-merge",
  "tailwindcss-animate",
  
  // ─────────────────────────────────────────────────────────────────
  // UI utilities
  // ─────────────────────────────────────────────────────────────────
  "react-hook-form",
  "react-resizable-panels",

  "sonner",
  "vaul",
  "dompurify",
] as const;

/**
 * Type for dependency classification
 */
export type DependencyCategory = 
  | "editor-only"
  | "shared"
  | "export-dev";

/**
 * Classify a dependency by its category
 */
export function classifyDependency(name: string): DependencyCategory {
  if ((EDITOR_ONLY_DEPENDENCIES as readonly string[]).includes(name)) {
    return "editor-only";
  }
  if ((EXPORT_DEV_DEPENDENCIES as readonly string[]).includes(name)) {
    return "export-dev";
  }
  return "shared";
}

/**
 * Check if a dependency should be included in exports
 */
export function shouldIncludeInExport(name: string): boolean {
  return !(EDITOR_ONLY_DEPENDENCIES as readonly string[]).includes(name);
}
