# Test Suite Report

**Date**: 2026-03-20
**Result**: 3843 passed, 1 failed, 211 test files

## Failed Test (1)

| Test | File | Issue |
|------|------|-------|
| `does not call onChange when handleDateSelect receives undefined` | `CountdownEditor.test.tsx:199` | Calendar mock doesn't properly simulate selecting `undefined` — the component still calls `onChange` with a date string `"2026-03-15"` |

## Warnings (47 total, 3 unique)

| Count | Warning | Source | Severity |
|-------|---------|--------|----------|
| **43** | `Missing Description or aria-describedby={undefined} for {DialogContent}` | BlogEditor, Dialog tests | Low — Radix UI accessibility warning. Dialogs missing `DialogDescription` component |
| **4** | `--localstorage-file was provided without a valid path` | Supabase auth test setup | Low — test env config issue |

## Intentional stderr (not bugs)

| Count | Message | Why it's OK |
|-------|---------|-------------|
| 6 | `404 Error: User attempted to access non-existent route` | NotFound page tests — expected behavior |
| 4 | `Upload error: ...` | GalleryEditor/RichTextEditor/VideoUpload error handling tests — expected |
| 3 | `github-push` errors | GitHub push error path tests — expected |
| 1 | `[SAVE] Supabase error` | usePageCRUD save failure test — expected |
| 1 | `This will cause a hydration error` | FormEditor — React warning about nesting |

## Fix Plan

| Priority | Item | Effort | Fix |
|----------|------|--------|-----|
| 1 | **CountdownEditor test failure** | Low | Fix the Calendar mock to properly return `undefined` when no date is selected, or update the test expectation if the component behavior is intentionally changed |
| 2 | **43x DialogContent warning** | Low | Add `<DialogDescription>` (or `aria-describedby={undefined}`) to all Dialog usages in BlogEditor and other components using `DialogContent` |
| 3 | **4x localstorage-file warning** | Low | Fix Supabase test setup to provide a valid path or suppress the flag |
| 4 | **FormEditor hydration warning** | Low | Fix HTML nesting issue (likely a `<p>` inside a `<p>` or block element inside inline) |
