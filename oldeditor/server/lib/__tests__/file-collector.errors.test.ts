// @vitest-environment node
/**
 * Tests for readFileSync error handling (catch blocks) in file-collector.ts
 * Lines: 150/167 (collectPublicComponentFiles), 239 (collectUIComponentFiles),
 *        267 (collectLibFiles), 299/317 (collectHookFiles), 346/362 (collectTypeFiles),
 *        394 (collectStaticAssets)
 *
 * Uses vi.mock('node:fs') to control readFileSync behavior per-test.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Stats } from 'node:fs';

// Mock node:fs at the module level
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readFileSync: vi.fn(actual.readFileSync),
    readdirSync: vi.fn(actual.readdirSync),
    statSync: vi.fn(actual.statSync),
    existsSync: vi.fn(actual.existsSync),
  };
});

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import {
  collectPublicComponentFiles,
  collectUIComponentFiles,
  collectLibFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
} from '../file-collector';

const mockedReadFileSync = vi.mocked(readFileSync);
const mockedReaddirSync = vi.mocked(readdirSync);
const mockedStatSync = vi.mocked(statSync);
const mockedExistsSync = vi.mocked(existsSync);

// Helper: create a mock Stats object
function mockStat(isDir: boolean): Stats {
  return { isDirectory: () => isDir } as Stats;
}

describe('file-collector error handling (catch blocks)', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('collectPublicComponentFiles - catch blocks', () => {
    it('handles readFileSync error in component files gracefully (line 150)', () => {
      const root = '/fake/project';

      // src/components/public exists
      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        if (path.includes('components/public')) return true;
        // Root component files
        if (path.includes('PublicLanding.tsx')) return true;
        if (path.includes('SectionPageContent.tsx')) return true;
        return false;
      });

      // Directory listing for components/public
      mockedReaddirSync.mockReturnValue(['TestComponent.tsx'] as any);
      mockedStatSync.mockReturnValue(mockStat(false));

      // readFileSync throws for the component file
      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: file not found');
      });

      const files = collectPublicComponentFiles(root);
      // Should not throw - gracefully handle errors
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalled();
    });

    it('handles readFileSync error for root component files gracefully (line 167)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        // No components/public dir, but root component files exist
        if (path === '/fake/project/src/components/public') return false;
        if (path.includes('PublicLanding.tsx')) return true;
        if (path.includes('SectionPageContent.tsx')) return true;
        return false;
      });

      // readdirSync won't be called for missing dir
      mockedReaddirSync.mockReturnValue([] as any);

      // readFileSync throws for root component files
      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: root component not found');
      });

      const files = collectPublicComponentFiles(root);
      expect(Array.isArray(files)).toBe(true);
      // Verify the warn was called for the root component catch block
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read root component'),
        expect.any(Error)
      );
    });
  });

  describe('collectUIComponentFiles - catch block', () => {
    it('handles readFileSync error gracefully (line 239)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockReturnValue(true);
      mockedReaddirSync.mockReturnValue(['button.tsx'] as any);
      mockedStatSync.mockReturnValue(mockStat(false));

      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: button not found');
      });

      const files = collectUIComponentFiles(root);
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read UI component'),
        expect.any(Error)
      );
    });
  });

  describe('collectLibFiles - catch block', () => {
    it('handles readFileSync error gracefully (line 267)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockReturnValue(true);
      mockedReaddirSync.mockReturnValue(['utils.ts'] as any);
      mockedStatSync.mockReturnValue(mockStat(false));

      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: utils not found');
      });

      const files = collectLibFiles(root);
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read lib file'),
        expect.any(Error)
      );
    });
  });

  describe('collectHookFiles - catch blocks', () => {
    it('handles readFileSync error for hook files gracefully (line 299)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        if (path.includes('hooks/public')) return true;
        if (path.includes('useFormSubmitStatic')) return false; // No static swap
        return false;
      });

      mockedReaddirSync.mockReturnValue(['usePublicStyles.ts'] as any);
      mockedStatSync.mockReturnValue(mockStat(false));

      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: hook file not found');
      });

      const files = collectHookFiles(root);
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read hook file'),
        expect.any(Error)
      );
    });

    it('handles readFileSync error for static form submit swap gracefully (line 317)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        if (path.includes('hooks/public')) return true;
        if (path.includes('useFormSubmitStatic.ts')) return true;
        return false;
      });

      // No hook files in public dir
      mockedReaddirSync.mockReturnValue([] as any);

      // readFileSync throws for the static form submit file
      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: static form submit not found');
      });

      const files = collectHookFiles(root);
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read static form submit'),
        expect.any(Error)
      );
    });
  });

  describe('collectTypeFiles - catch blocks', () => {
    it('handles readFileSync error for type files gracefully (line 346)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        if (path.includes('types/page.ts')) return true;
        if (path.includes('types/blog.ts')) return false;
        if (path.includes('vite-env.d.ts')) return false;
        return false;
      });

      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: type file not found');
      });

      const files = collectTypeFiles(root);
      // Should still include fallback vite-env.d.ts
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read type file'),
        expect.any(Error)
      );
    });

    it('handles readFileSync error for vite-env.d.ts gracefully (line 362)', () => {
      const root = '/fake/project';

      mockedExistsSync.mockImplementation((p: any) => {
        const path = String(p);
        if (path.includes('types/page.ts')) return false;
        if (path.includes('types/blog.ts')) return false;
        if (path.includes('vite-env.d.ts')) return true;
        return false;
      });

      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: vite-env not found');
      });

      const files = collectTypeFiles(root);
      expect(Array.isArray(files)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read vite-env'),
        expect.any(Error)
      );
    });
  });

  describe('collectStaticAssets - catch block', () => {
    it('handles readFileSync error gracefully (line 394)', () => {
      const root = '/fake/project';

      // All branding assets "exist"
      mockedExistsSync.mockReturnValue(true);

      // But reading them throws
      mockedReadFileSync.mockImplementation(() => {
        throw new Error('ENOENT: branding asset not found');
      });

      const files = collectStaticAssets(root);
      expect(Array.isArray(files)).toBe(true);
      // Should have warned for each failed asset
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read static asset'),
        expect.any(Error)
      );
    });
  });
});
