# Critical Flows - Manual Verification Checklist

> **Purpose**: Manual verification checklist to run after each refactor phase.  
> **Usage**: Run through relevant flows after each extraction to verify no behavioral changes.  
> **Note**: This is a checklist only. Do not automate or execute during documentation phase.

---

## Pre-Refactor Baseline

Before starting any refactor phase:
- [ ] Note current behavior for each relevant flow
- [ ] Document any existing quirks or known issues
- [ ] Ensure you can access `/edit` with valid credentials

---

## Flow 1: Authentication

**Entry**: `/sign-in`  
**Exit**: `/edit` (success) or error toast (failure)

- [ ] Navigate to `/sign-in`
- [ ] Page renders with email/password form
- [ ] Enter valid email and password
- [ ] Click "Sign In" button
- [ ] Button shows loading state during auth
- [ ] On success: redirect to `/edit`
- [ ] On failure: error toast displays
- [ ] Logout button in editor redirects to `/sign-in`
- [ ] Attempting to access `/edit` without auth redirects to `/sign-in`

---

## Flow 2: Page Load in Editor

**Entry**: `/edit` (authenticated)  
**Components**: `Edit.tsx` → `EditorLayout.tsx` → `EditorSidebar.tsx` + `LivePreview.tsx`

- [ ] Loading spinner shows while fetching page
- [ ] Editor header shows page title
- [ ] Status badge shows "Published" or "Draft"
- [ ] Sections list renders in sidebar
- [ ] Live preview renders page correctly
- [ ] Colors in preview match configured values
- [ ] Hero displays with correct layout

---

## Flow 3: Section CRUD

**Location**: EditorSidebar → Sections panel  
**State**: Managed in EditorLayout, passed via setPage

### Add Section
- [ ] Click "Add Section" or similar button
- [ ] Select section type
- [ ] New section appears in sections list
- [ ] New section appears in live preview
- [ ] Section has default content

### Edit Section
- [ ] Click on section in list to expand/select
- [ ] Edit content fields (title, text, etc.)
- [ ] Live preview updates in real-time
- [ ] Changes persist in section state

### Reorder Sections
- [ ] Drag section to new position
- [ ] Order updates in sections list
- [ ] Order updates in live preview
- [ ] Drop animation completes smoothly

### Delete Section
- [ ] Click delete button on section
- [ ] Confirmation dialog appears (if applicable)
- [ ] Section removed from list
- [ ] Section removed from preview

---

## Flow 4: Undo/Redo

**Location**: EditorLayout header buttons + keyboard shortcuts  
**State**: History array in EditorLayout

- [ ] Make a change (add/edit/delete section)
- [ ] Undo button becomes enabled
- [ ] Click Undo → change reverts
- [ ] Redo button becomes enabled
- [ ] Click Redo → change restores
- [ ] Ctrl+Z triggers undo
- [ ] Ctrl+Shift+Z or Ctrl+Y triggers redo
- [ ] Undo button disables at history start
- [ ] Redo button disables at history end
- [ ] History count badge updates correctly

---

## Flow 5: Save

**Location**: EditorLayout header "Save" button  
**Action**: Writes page to Supabase `pages` table

- [ ] Make changes to page
- [ ] Click "Save" button
- [ ] Button shows loading state
- [ ] Success toast: "Changes saved!" (or similar)
- [ ] On error: error toast displays
- [ ] Page data persists (refresh page to verify)

---

## Flow 6: Publish (GitHub Export)

**Location**: EditorLayout header "Publish Changes" button  
**Prerequisite**: GitHub repo configured in settings

- [ ] Click "Publish Changes" button
- [ ] Page saves to database first
- [ ] If no GitHub config: appropriate message/skip
- [ ] If GitHub configured: spinner/loading state shows
- [ ] Express endpoint `/api/generate-webapp` called
- [ ] Express endpoint `/api/github-push` pushes to GitHub
- [ ] On success: toast mentions "live in 1-2 minutes"
- [ ] On error: error toast with message

---

## Flow 7: Live Preview

**Location**: Right panel in editor  
**Component**: `LivePreview.tsx` → `PublicLanding`

- [ ] Preview shows current page state
- [ ] Clicking section in sidebar scrolls preview to that section
- [ ] Color changes reflect immediately
- [ ] Layout changes reflect immediately
- [ ] Hero layout changes reflect immediately
- [ ] Section background changes reflect
- [ ] Typography changes reflect

---

## Flow 8: Public Page Render

**Entry**: `/` (production URL)  
**Component**: `Index.tsx` → `PublicLanding`

- [ ] Page loads without auth
- [ ] Hero displays with correct image/video/gradient
- [ ] Hero shows correct layout variant
- [ ] All sections render in configured order
- [ ] Navigation header shows (if sections have menu items)
- [ ] Clicking nav item scrolls to section
- [ ] Footer displays with business info
- [ ] Social links work
- [ ] Colors match configured values

---

## Flow 9: Section Pages

**Entry**: `/:slug` where slug matches section with `navigation_mode: "page"`  
**Component**: `SectionPage.tsx`

- [ ] Navigate to section page URL
- [ ] Page renders the section content
- [ ] Navigation header shows
- [ ] Can navigate back to home
- [ ] Styles match main page
- [ ] Section renders same as in main page

---

## Flow 10: Blog

**Entry**: `/blog` and `/blog/:slug`  
**Components**: `Blog.tsx`, `BlogPost.tsx`

### Blog Listing
- [ ] `/blog` shows list of published posts
- [ ] Unpublished posts not visible
- [ ] Post cards show title, excerpt, date
- [ ] Clicking post navigates to `/blog/:slug`

### Blog Post
- [ ] `/blog/:slug` shows individual post
- [ ] Title, content, author display
- [ ] Featured image displays (if set)
- [ ] Back navigation works

### Blog Editor (in sidebar)
- [ ] Blog panel shows in editor sidebar
- [ ] Can create new post
- [ ] Can edit existing post
- [ ] Can publish/unpublish post
- [ ] Changes save correctly

---

## Flow 11: Form Submission

**Location**: FormSection on public page  
**Prerequisite**: Page has a form section configured

- [ ] Form section renders on public page
- [ ] All configured fields display
- [ ] Required fields marked appropriately
- [ ] Submit without required fields → validation error
- [ ] Fill all required fields
- [ ] Submit form
- [ ] Loading state shows during submission
- [ ] Success message displays
- [ ] Email notification sent via Resend
- [ ] Spam protection works (honeypot, time check)

---

## Flow 12: Backup Recovery

**Location**: EditorLayout on load  
**Trigger**: localStorage has newer backup than database

- [ ] Make changes in editor
- [ ] Close browser without saving
- [ ] Reopen `/edit`
- [ ] Backup recovery dialog appears
- [ ] "Restore" loads backup data
- [ ] "Discard" uses database data
- [ ] After choice, dialog closes
- [ ] Editor continues normally

---

## Post-Refactor Verification

After each refactor phase, verify:

1. **No visual changes**: UI looks identical
2. **No behavioral changes**: All flows work the same
3. **No console errors**: Check browser console
4. **No network errors**: Check network tab
5. **Import paths work**: No module resolution errors

---

## Phase-Specific Checklists

### After Phase 2 (EditorLayout Hooks)
Focus on: Flows 2, 3, 4, 5, 6, 12

### After Phase 3 (HeroSection Split)
Focus on: Flows 7, 8

### After Phase 4 (FormSection Refactor)
Focus on: Flow 11

### After Phase 5 (Express Migration)
Focus on: Flows 6, 11 (GitHub export and form submission)
