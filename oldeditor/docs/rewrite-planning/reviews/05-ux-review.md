# UX / Customer Support Review

## Summary

Review through the lens of dance business owners who use the tool daily. These are non-technical users who care that their website keeps working and the editor doesn't lose their content.

## 1. User Impact During Migration

- Published GitHub Pages sites are decoupled from the editor — they will not go offline during switchover
- Data migration strategy was missing — added to plan
- Tab navigation labels should be preserved to avoid confusing users
- In-editor communication plan needed (banner + changelog)

## 2. Feature Parity Checklist (60+ Items)

### Editor Shell
- [ ] Resizable sidebar with localStorage persistence
- [ ] Mobile editing via Sheet/drawer
- [ ] Full-screen preview with Escape key exit
- [ ] Undo/Redo with history badge
- [ ] Page selector with role badges (Owner/Admin/Editor)
- [ ] Unsaved changes warning on page switch
- [ ] Preview-to-sidebar click synchronization (clicking section in preview scrolls sidebar)
- [ ] Auto-backup (2s debounce) + recovery dialog
- [ ] Backup indicator in toolbar

### Section Management (22 Types)
- [ ] About, Attributes, Blog, Button, Countdown, Details, Downloads, EnhancedGallery, Form, Gallery, Highlights, HtmlBlock, Image, Info, Links, Location, Pricing, Script, Shortcode, Testimonials, TicketTailor, Video
- [ ] Add section, duplicate with "(copy)" suffix, delete, move up/down
- [ ] Drag-and-drop reorder
- [ ] CSV import
- [ ] Visibility toggle, navigation modes, background settings, dividers, layout options

### Multi-Language
- [ ] Language indicator bar
- [ ] Add/remove languages with confirmation
- [ ] Set default language
- [ ] Translation routing (stored in translations object)
- [ ] Copy from default language
- [ ] Language switcher appearance customization
- [ ] Floating language switcher on public site

### Design & Settings
- [ ] Color themes, typography, animations, effects
- [ ] Business info, social links, footer links
- [ ] CTA options (bottom + floating)
- [ ] SEO settings with SERP preview and scoring
- [ ] Cookie consent configuration

### Publishing
- [ ] GitHub repo configuration
- [ ] One-click "Publish Changes"
- [ ] Export + push pipeline

### Public Components
- [ ] Hero section with 6 layouts
- [ ] Navigation header with mobile menu
- [ ] Section dividers
- [ ] Half-width row layout
- [ ] Section page preview
- [ ] Blog list and post rendering
- [ ] Cookie consent banner
- [ ] Scroll indicator

### Form Submission
- [ ] 8 field types (text, email, phone, textarea, select, date, checkbox, file)
- [ ] Honeypot + time-based spam protection
- [ ] File upload with type validation
- [ ] Success message with "Submit Another"
- [ ] Rate limiting

## 3. Missing Components Found

| Component | Risk |
|-----------|------|
| `HalfWidthRow.tsx` | Users with side-by-side layouts would see broken pages |
| `SectionPagePreview.tsx` | Core navigation pattern for multi-page sites |
| `CookieConsent.tsx` | Required for GDPR compliance |
| `ScrollIndicator.tsx` | Existing UX element |
| `FloatingLanguageSwitcher.tsx` | Mobile multi-language feature |

All five added to the plan.

## 4. Missing UX Protections

| Protection | Current State | Impact |
|------------|--------------|--------|
| `beforeunload` on tab close | Missing | Users can lose unsaved work by closing tab |
| Section deletion confirmation | Missing | Accidental deletion, only undo saves you |
| Language switch dirty check | Missing | Switching languages discards unsaved translations |
| Page switch confirmation | Uses `window.confirm` | Jarring native dialog vs styled AlertDialog |
| Concurrent edit detection | Missing | Last-write-wins data loss from multiple tabs |

All five added to the plan.

## 5. UX Improvements for Rewrite

- Replace `window.confirm` with styled `AlertDialog` everywhere
- Add skeleton screens for panel loading states
- Humanize error messages ("Something went wrong" + recovery action, not developer jargon)
- Add section deletion confirmation dialog
- Virtualize section list for large pages (100+ sections)
- Consider onboarding flow for new users (welcome dialog, templates, contextual tooltips)

## 6. Accessibility Requirements (WCAG 2.1 AA)

- All interactive elements reachable via keyboard
- Visible focus indicators with sufficient contrast
- Landmark roles for sidebar, preview, toolbar
- Alt text prompts on image upload
- Color contrast >= 4.5:1 for normal text
- Screen reader announcements for drag-and-drop
- Focus management in modals/dialogs
- dnd-kit keyboard support explicitly configured

## 7. Non-Negotiable UX Patterns

- Left-sidebar + right-preview split layout
- Content first, Sections second tab order
- One-click Publish
- Undo/Redo keyboard shortcuts
- Backup recovery dialog on page load
