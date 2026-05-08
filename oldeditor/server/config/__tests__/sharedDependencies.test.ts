// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  EDITOR_ONLY_DEPENDENCIES,
  EXPORT_DEV_DEPENDENCIES,
  SHARED_DEPENDENCIES,
  classifyDependency,
  shouldIncludeInExport,
} from '../sharedDependencies';

describe('sharedDependencies', () => {
  describe('EDITOR_ONLY_DEPENDENCIES', () => {
    it('contains supabase packages', () => {
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('@supabase/supabase-js');
    });

    it('contains dnd-kit packages', () => {
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('@dnd-kit/core');
    });

    it('contains tiptap packages', () => {
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('@tiptap/react');
    });

    it('contains server-only packages', () => {
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('jose');
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('express');
    });

    it('excludes AWS SDK packages (editor server only — R2 uploads)', () => {
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('@aws-sdk/client-s3');
      expect(EDITOR_ONLY_DEPENDENCIES).toContain('@aws-sdk/s3-request-presigner');
    });
  });

  describe('EXPORT_DEV_DEPENDENCIES', () => {
    it('contains build toolchain packages', () => {
      expect(EXPORT_DEV_DEPENDENCIES).toContain('typescript');
      expect(EXPORT_DEV_DEPENDENCIES).toContain('vite');
      expect(EXPORT_DEV_DEPENDENCIES).toContain('@vitejs/plugin-react-swc');
    });
  });

  describe('SHARED_DEPENDENCIES', () => {
    it('contains React ecosystem', () => {
      expect(SHARED_DEPENDENCIES).toContain('react');
      expect(SHARED_DEPENDENCIES).toContain('react-dom');
      expect(SHARED_DEPENDENCIES).toContain('react-router-dom');
    });

    it('contains Radix UI components', () => {
      expect(SHARED_DEPENDENCIES).toContain('@radix-ui/react-dialog');
      expect(SHARED_DEPENDENCIES).toContain('@radix-ui/react-select');
    });

    it('contains styling utilities', () => {
      expect(SHARED_DEPENDENCIES).toContain('class-variance-authority');
      expect(SHARED_DEPENDENCIES).toContain('tailwind-merge');
    });
  });

  describe('classifyDependency', () => {
    it('returns "editor-only" for editor-only packages', () => {
      expect(classifyDependency('@supabase/supabase-js')).toBe('editor-only');
      expect(classifyDependency('jose')).toBe('editor-only');
      expect(classifyDependency('@tiptap/react')).toBe('editor-only');
    });

    it('returns "export-dev" for export dev dependencies', () => {
      expect(classifyDependency('typescript')).toBe('export-dev');
      expect(classifyDependency('vite')).toBe('export-dev');
      expect(classifyDependency('@types/node')).toBe('export-dev');
    });

    it('returns "shared" for shared dependencies', () => {
      expect(classifyDependency('react')).toBe('shared');
      expect(classifyDependency('lucide-react')).toBe('shared');
    });

    it('returns "shared" for unknown dependencies', () => {
      expect(classifyDependency('some-unknown-package')).toBe('shared');
    });
  });

  describe('shouldIncludeInExport', () => {
    it('returns false for editor-only dependencies', () => {
      expect(shouldIncludeInExport('@supabase/supabase-js')).toBe(false);
      expect(shouldIncludeInExport('jose')).toBe(false);
      expect(shouldIncludeInExport('@dnd-kit/core')).toBe(false);
      expect(shouldIncludeInExport('@aws-sdk/client-s3')).toBe(false);
      expect(shouldIncludeInExport('@aws-sdk/s3-request-presigner')).toBe(false);
    });

    it('returns true for shared dependencies', () => {
      expect(shouldIncludeInExport('react')).toBe(true);
      expect(shouldIncludeInExport('react-dom')).toBe(true);
      expect(shouldIncludeInExport('lucide-react')).toBe(true);
    });

    it('returns true for unknown dependencies', () => {
      expect(shouldIncludeInExport('some-new-package')).toBe(true);
    });
  });
});
