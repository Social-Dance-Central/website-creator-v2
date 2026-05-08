import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCTAHandlers } from '../useCTAHandlers';
import type { Page } from '@/types/page';

const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  main_cta_type: 'url',
  main_cta_target: 'https://example.com',
  ...overrides,
});

describe('useCTAHandlers', () => {
  let openSpy: ReturnType<typeof vi.fn>;
  let scrollIntoViewSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    scrollIntoViewSpy = vi.fn();
  });

  describe('handleCTA', () => {
    it('opens URL in new tab for url type', () => {
      const { result } = renderHook(() => useCTAHandlers({ page: makePage() }));
      act(() => result.current.handleCTA('url', 'https://test.com'));
      expect(openSpy).toHaveBeenCalledWith('https://test.com', '_blank');
    });

    it('adds https:// to URL without protocol', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'url', main_cta_target: 'example.com' }) })
      );
      act(() => result.current.handleCTA());
      expect(openSpy).toHaveBeenCalledWith('https://example.com', '_blank');
    });

    it('opens whatsapp link for whatsapp type', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'whatsapp', main_cta_target: '+1-234-567-8900' }) })
      );
      act(() => result.current.handleCTA());
      expect(openSpy).toHaveBeenCalledWith('https://wa.me/12345678900', '_blank');
    });

    it('scrolls to section for scroll-to-section type', () => {
      const el = document.createElement('div');
      el.id = 'section-contact';
      el.scrollIntoView = scrollIntoViewSpy;
      document.body.appendChild(el);

      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'scroll-to-section', main_cta_target: 'contact' }) })
      );
      act(() => result.current.handleCTA());
      expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: 'smooth' });

      document.body.removeChild(el);
    });

    it('does not open URL in preview mode', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage(), isPreview: true })
      );
      act(() => result.current.handleCTA('url', 'https://test.com'));
      expect(openSpy).not.toHaveBeenCalled();
    });

    it('does not open whatsapp in preview mode', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'whatsapp', main_cta_target: '1234' }), isPreview: true })
      );
      act(() => result.current.handleCTA());
      expect(openSpy).not.toHaveBeenCalled();
    });

    it('still scrolls to section in preview mode', () => {
      const el = document.createElement('div');
      el.id = 'section-info';
      el.scrollIntoView = scrollIntoViewSpy;
      document.body.appendChild(el);

      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'scroll-to-section', main_cta_target: 'info' }), isPreview: true })
      );
      act(() => result.current.handleCTA());
      expect(scrollIntoViewSpy).toHaveBeenCalled();

      document.body.removeChild(el);
    });

    it('uses page defaults when no args passed', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'url', main_cta_target: 'https://default.com' }) })
      );
      act(() => result.current.handleCTA());
      expect(openSpy).toHaveBeenCalledWith('https://default.com', '_blank');
    });

    it('normalizes empty URL to "#" for url type when no target set', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'url', main_cta_target: undefined }) })
      );
      act(() => result.current.handleCTA('url', ''));
      expect(openSpy).toHaveBeenCalledWith('#', '_blank');
    });
  });

  describe('handleBottomCTA', () => {
    it('uses bottom_cta_type and target when set', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({
          page: makePage({
            main_cta_type: 'url',
            main_cta_target: 'https://main.com',
            bottom_cta_type: 'url',
            bottom_cta_target: 'https://bottom.com',
          }),
        })
      );
      act(() => result.current.handleBottomCTA());
      expect(openSpy).toHaveBeenCalledWith('https://bottom.com', '_blank');
    });

    it('falls back to main CTA when bottom not set', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({ page: makePage({ main_cta_type: 'url', main_cta_target: 'https://main.com' }) })
      );
      act(() => result.current.handleBottomCTA());
      expect(openSpy).toHaveBeenCalledWith('https://main.com', '_blank');
    });
  });

  describe('handleFloatingCTA', () => {
    it('uses floating_cta_type and target when set', () => {
      const { result } = renderHook(() =>
        useCTAHandlers({
          page: makePage({
            main_cta_type: 'url',
            main_cta_target: 'https://main.com',
            floating_cta_type: 'url',
            floating_cta_target: 'https://floating.com',
          }),
        })
      );
      act(() => result.current.handleFloatingCTA());
      expect(openSpy).toHaveBeenCalledWith('https://floating.com', '_blank');
    });
  });
});
