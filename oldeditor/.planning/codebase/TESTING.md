# Testing Patterns

**Analysis Date:** 2026-02-25

## Test Framework

**Runner:**
- Vitest ^4.0.15
- Config: `/Users/rmompo/Documents/socialdance_repo/website-creator/vitest.config.ts`
- Environment: `jsdom` (default); `node` override available via `// @vitest-environment node`

**Assertion Library:**
- `@testing-library/jest-dom` ^6.9.1 (extends Vitest matchers via `setup.ts`)
- `vitest-axe` ^0.1.0 (accessibility assertions, available but not widely used)

**Supporting Libraries:**
- `@testing-library/react` ^16.3.0 — component rendering
- `@testing-library/user-event` ^14.6.1 — realistic user interactions
- `@testing-library/dom` ^10.4.1
- `jsdom` ^28.0.0
- `@vitest/coverage-v8` ^4.0.18 — coverage provider

**Run Commands:**
```bash
npm run test               # Run all tests once (vitest run)
npm run test:watch         # Watch mode (vitest)
npm run test:coverage      # Run with coverage (vitest run --coverage)
```

## Test File Organization

**Location:**
- Co-located in `__tests__/` subdirectories adjacent to the source files they test
- Pattern: `src/components/editor/__tests__/ImageUpload.test.tsx` tests `src/components/editor/ImageUpload.tsx`
- One `__tests__/` directory per feature subdirectory

**Naming:**
- Unit/component tests: `[ComponentName].test.tsx` or `[hookName].test.ts`
- Integration tests: `[ComponentName].integration.test.tsx`
- Pipeline/CI validation: descriptive name, e.g. `export-import-validation.test.ts`

**Structure:**
```
src/
  __tests__/                          # Cross-cutting pipeline tests
  components/
    editor/
      __tests__/                      # Editor component tests
      panels/
        __tests__/                    # Panel component tests
        sections/
          __tests__/
        seo/
          __tests__/
      section-card/
        __tests__/
      section-editors/
        __tests__/
    public/
      __tests__/                      # Public component tests
      blog/
        __tests__/
      hero/
        layouts/
          __tests__/
        parts/
          __tests__/
      landing/
        __tests__/
      navigation/
        __tests__/
      sections/
        __tests__/
  pages/
    __tests__/
```

**Total test files:** 196

## Test Structure

**Suite Organization:**
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('ComponentName', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Feature Group', () => {
    it('does expected behavior', () => {
      render(<Component {...defaultProps} />);
      expect(screen.getByText('Label')).toBeInTheDocument();
    });
  });
});
```

**Patterns:**
- `beforeEach(() => vi.clearAllMocks())` — standard setup in every describe block to prevent mock state leakage
- `afterEach(() => vi.clearAllMocks())` — used in integration tests alongside `beforeEach`
- `defaultProps` object defined at module level; individual tests spread and override: `{ ...defaultProps, propToChange: value }`
- Factory functions for mock data: `const createMockSection = (overrides: Partial<Section> = {}): Section => ({ ...baseObj, ...overrides })`
- Group related tests with nested `describe` blocks by feature/behavior area

## Mocking

**Framework:** Vitest's built-in `vi.mock()`, `vi.fn()`, `vi.hoisted()`, `vi.spyOn()`, `vi.stubGlobal()`

**Global Setup Mocks** (`src/test/setup.ts`):
```typescript
// Supabase client mocked globally to prevent real network calls
vi.mock("@/lib/supabase/externalClient", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    storage: {
      from: vi.fn(() => ({
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: "https://test.com/img.jpg" } }),
      })),
    },
  },
}));

// Browser API mocks (matchMedia, ResizeObserver, IntersectionObserver)
// Radix UI pointer capture polyfills
```

**Per-Test Mocking Patterns:**

Module mock with factory function:
```typescript
vi.mock('@/lib/supabase/externalClient', () => ({
  supabase: {
    auth: { getUser: (...args: any[]) => mockGetUser(...args) },
    storage: { from: vi.fn(() => ({ upload: mockUpload, getPublicUrl: mockGetPublicUrl })) },
  },
}));
```

Mutable mock state for contexts (allows override in `beforeEach`):
```typescript
let mockEditorLanguage = { currentLanguage: 'en', isDefaultLanguage: true, ... };
vi.mock('@/contexts/EditorLanguageContext', () => ({
  useEditorLanguage: () => mockEditorLanguage,
}));
```

`vi.hoisted()` for mocks needed before module loading:
```typescript
const { mockToast, mockSignOut } = vi.hoisted(() => ({
  mockToast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  mockSignOut: vi.fn().mockResolvedValue({ error: null }),
}));
```

Partial module mock (keep real implementation, replace one export):
```typescript
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate };
});
```

Layout/sub-component stubs (render pass-through for prop testing):
```typescript
vi.mock('../hero/layouts/CenteredLayout', () => ({
  CenteredLayout: (props: any) => (
    <div data-testid="centered-layout" data-height={props.heightClass}>
      {props.heroLogoNode}
    </div>
  ),
}));
```

Radix UI Select replaced with native HTML for jsdom compatibility:
```typescript
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange, value }: any) => (
    <select value={value || ''} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  // ...other parts
}));
```

**What to Mock:**
- All Supabase clients (`@/lib/supabase/externalClient`, `@/integrations/supabase/client`)
- `sonner` toast (`toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() }`)
- `react-router-dom`'s `useNavigate` when navigation is tested
- Contexts (`AdminContext`, `EditorLanguageContext`) via `useAdmin`, `useEditorLanguage`
- dnd-kit (`@dnd-kit/sortable`, `@dnd-kit/core`) — `useSortable` returns static stub
- Radix UI components (`@/components/ui/select`, `@/components/ui/slider`) with native HTML equivalents
- Child components when testing parent behavior in isolation (`data-testid` stubs)
- `window.open` via `vi.spyOn(window, 'open').mockImplementation(() => null)`
- `window.open` via `vi.stubGlobal('open', openSpy)` in hook tests

**What NOT to Mock:**
- Simple utility functions (`colorUtils`, `errorUtils`) — test these directly
- React hooks under test — use `renderHook` from `@testing-library/react`
- The actual component being tested

## Fixtures and Factories

**Test Data Pattern:**
```typescript
// Factory function with typed overrides — used in nearly every test file
const createMockSection = (overrides: Partial<Section> = {}): Section => ({
  id: 1,
  type: 'about',
  label: 'Test Section',
  layout: 'card',
  show: true,
  content: { text: '<p>Content</p>' },
  navigation_mode: 'menu',
  sort_order: 0,
  ...overrides,
});

// defaultProps object spread pattern
const defaultProps = {
  section: createMockSection(),
  index: 0,
  isExpanded: false,
  onToggleExpanded: vi.fn(),
  updateSection: vi.fn(),
};
```

**Hook Test Data:**
```typescript
const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  main_cta_type: 'url',
  main_cta_target: 'https://example.com',
  ...overrides,
});
```

**Location:**
- No centralized fixture files — factories defined inline per test file
- `src/test/utils/renderWithProviders.tsx` provides shared render wrapper

## Coverage

**Requirements:**
- Lines: 70%
- Branches: 60%
- Functions: 70%
- Statements: 70%

**Provider:** V8 (`@vitest/coverage-v8`)

**Excluded from coverage:**
- `src/test/**`
- `src/types/**`
- `**/*.d.ts`
- `node_modules/**`
- `*.config.*`
- `server/templates/**`
- `scripts/**`

**View Coverage:**
```bash
npm run test:coverage
```

## Test Types

**Unit Tests:**
- Scope: Single component or hook in isolation
- Location: Co-located `__tests__/` directory
- Mocks: All external dependencies mocked
- Pattern: `render` or `renderHook`, assert with `screen` queries

**Integration Tests:**
- Named `*.integration.test.tsx`
- Only one integration test found: `src/components/editor/__tests__/EditorLayout.integration.test.tsx`
- Tests multi-hook coordination and UI flow (load → display → interact)
- Uses real hook mocks that simulate async behavior

**Pipeline/CI Validation Tests:**
- `src/__tests__/export-import-validation.test.ts`
- Uses `// @vitest-environment node` to run without jsdom
- Validates export boundary integrity via filesystem scanning
- Not component tests — CI-guard for import graph correctness

**E2E Tests:** Not used

## Common Patterns

**Async Testing:**
```typescript
// waitFor for async state updates
it('loads page and displays title', async () => {
  renderEditorLayout();
  await waitFor(() => {
    expect(screen.getAllByText('Test Page').length).toBeGreaterThan(0);
  });
});

// userEvent.setup() for realistic event simulation
it('calls onChange on click', async () => {
  const user = userEvent.setup();
  render(<Component {...defaultProps} />);
  await user.click(screen.getByRole('button', { name: /save/i }));
  expect(mockFn).toHaveBeenCalled();
});

// act() for keyboard events and synthetic interactions
it('Ctrl+Z triggers undo', async () => {
  await act(async () => {
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  });
});
```

**Error Testing:**
```typescript
// Override mock to return error state for a specific test
it('shows error toast when upload fails', async () => {
  mockUpload.mockResolvedValue({ data: null, error: { message: 'Upload failed' } });

  render(<ImageUpload {...defaultProps} />);
  const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['content'], 'photo.png', { type: 'image/png' });
  fireEvent.change(fileInput, { target: { files: [file] } });

  await waitFor(() => {
    expect(toast.error).toHaveBeenCalledWith('Upload failed');
  });
});
```

**Hook Testing:**
```typescript
import { renderHook, act } from '@testing-library/react';

it('opens URL in new tab', () => {
  const { result } = renderHook(() => useCTAHandlers({ page: makePage() }));
  act(() => result.current.handleCTA('url', 'https://test.com'));
  expect(openSpy).toHaveBeenCalledWith('https://test.com', '_blank');
});
```

**DOM Manipulation Testing:**
```typescript
// Manually append element to test scroll behavior
it('scrolls to section', () => {
  const el = document.createElement('div');
  el.id = 'section-42';
  el.scrollIntoView = vi.fn();
  document.body.appendChild(el);

  // ... render and interact ...

  expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' });
  document.body.removeChild(el);  // Always clean up
});
```

**QueryClient in Tests:**
```typescript
// Create a no-retry QueryClient per test to prevent network calls and state leakage
const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
```

**Shared Render Wrapper:**
```typescript
// Use renderWithProviders from src/test/utils/renderWithProviders.tsx
// when QueryClient + Router + EditorLanguageProvider are all needed
import { renderWithProviders } from '@/test/utils/renderWithProviders';
renderWithProviders(<ComponentUnderTest />);
// Used in: PageSelector.test.tsx, EditorSidebar.test.tsx
```

---

*Testing analysis: 2026-02-25*
