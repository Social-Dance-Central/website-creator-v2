import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSectionDragDrop } from '../useSectionDragDrop';
import type { Page, Section } from '@/types/page';

// Mock dnd-kit
vi.mock('@dnd-kit/core', () => ({
  useSensor: vi.fn((_sensor: any, config: any) => ({ sensor: 'pointer', config })),
  useSensors: vi.fn((...sensors: any[]) => sensors),
  PointerSensor: class PointerSensor {},
}));

const makeSection = (id: number, overrides: Partial<Section> = {}): Section => ({
  id,
  type: 'about',
  label: `Section ${id}`,
  show: true,
  sort_order: id - 1,
  layout: 'card',
  content: { text: `Content ${id}` },
  ...overrides,
});

const makePage = (sections: Section[]): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test',
  sections,
});

describe('useSectionDragDrop', () => {
  it('returns initial state with null activeId', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage([makeSection(1)]), setPage })
    );
    expect(result.current.activeId).toBeNull();
    expect(result.current.sensors).toBeDefined();
    expect(typeof result.current.handleDragStart).toBe('function');
    expect(typeof result.current.handleDragEnd).toBe('function');
  });

  it('sets activeId on drag start', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage([makeSection(1)]), setPage })
    );
    act(() => {
      result.current.handleDragStart({ active: { id: 1 } } as any);
    });
    expect(result.current.activeId).toBe(1);
  });

  it('resets activeId on drag end', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({
        page: makePage([makeSection(1), makeSection(2)]),
        setPage,
      })
    );
    act(() => {
      result.current.handleDragStart({ active: { id: 1 } } as any);
    });
    expect(result.current.activeId).toBe(1);
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 2, data: { current: {} } },
      } as any);
    });
    expect(result.current.activeId).toBeNull();
  });

  it('does nothing when over is null', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({
        page: makePage([makeSection(1), makeSection(2)]),
        setPage,
      })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: null,
      } as any);
    });
    expect(setPage).not.toHaveBeenCalled();
  });

  it('reorders sections when dragged to a new position', () => {
    const setPage = vi.fn();
    const sections = [makeSection(1), makeSection(2), makeSection(3)];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 3, data: { current: {} } },
      } as any);
    });
    expect(setPage).toHaveBeenCalled();
    const newPage = setPage.mock.calls[0][0];
    // Section 1 should be moved after section 2 (before section 3)
    const ids = newPage.sections.map((s: Section) => s.id);
    expect(ids[0]).toBe(2);
  });

  it('does not reorder when dropped on same position', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({
        page: makePage([makeSection(1), makeSection(2)]),
        setPage,
      })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 1, data: { current: {} } },
      } as any);
    });
    expect(setPage).not.toHaveBeenCalled();
  });

  it('handles nest-target drop for page-mode parent', () => {
    const setPage = vi.fn();
    const sections = [
      makeSection(1, { navigation_mode: 'page' }),
      makeSection(2),
    ];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 2 },
        over: { id: 'nest-1', data: { current: { type: 'nest-target', parentId: 1 } } },
      } as any);
    });
    expect(setPage).toHaveBeenCalled();
    const newPage = setPage.mock.calls[0][0];
    const child = newPage.sections.find((s: Section) => s.id === 2);
    expect(child.navigation_mode).toBe('hidden');
    expect(child.hidden_location).toBe('parent');
    expect(child.hidden_parent_id).toBe(1);
  });

  it('handles nest-target drop for menu-mode parent (submenu)', () => {
    const setPage = vi.fn();
    const sections = [
      makeSection(1, { navigation_mode: 'menu' }),
      makeSection(2),
    ];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 2 },
        over: { id: 'nest-1', data: { current: { type: 'nest-target', parentId: 1 } } },
      } as any);
    });
    expect(setPage).toHaveBeenCalled();
    const newPage = setPage.mock.calls[0][0];
    const child = newPage.sections.find((s: Section) => s.id === 2);
    expect(child.navigation_mode).toBe('submenu');
    expect(child.parent_section_id).toBe(1);
  });

  it('updates sort_order after reorder', () => {
    const setPage = vi.fn();
    const sections = [makeSection(1), makeSection(2), makeSection(3)];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 3 },
        over: { id: 1, data: { current: {} } },
      } as any);
    });
    const newPage = setPage.mock.calls[0][0];
    newPage.sections.forEach((s: Section, i: number) => {
      expect(s.sort_order).toBe(i);
    });
  });

  it('handles empty sections gracefully', () => {
    const setPage = vi.fn();
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage([]), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 2, data: { current: {} } },
      } as any);
    });
    // With empty sections, setPage still fires with empty array (no crash)
    expect(setPage).toHaveBeenCalled();
    expect(setPage.mock.calls[0][0].sections).toEqual([]);
  });

  it('appends to end when over.id is not found in remaining sections (overIndex === -1)', () => {
    const setPage = vi.fn();
    // Section 1 has child section 3 (via parent_section_id).
    // Dragging section 1 over section 3 (which is a child and gets removed from remaining).
    const sections = [
      makeSection(1),
      makeSection(2),
      makeSection(3, { parent_section_id: 1 }),
    ];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      // Drag section 1 over section 3 — section 3 is a child of 1, so it's in groupIds
      // and won't be in remainingSections, making overIndex === -1
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 3, data: { current: {} } },
      } as any);
    });
    expect(setPage).toHaveBeenCalled();
    const newPage = setPage.mock.calls[0][0];
    const ids = newPage.sections.map((s: Section) => s.id);
    // Section 2 stays, then sections 1 and 3 appended at end
    expect(ids).toEqual([2, 1, 3]);
  });

  it('does not call setPage for nest-target when child or parent not found', () => {
    const setPage = vi.fn();
    const sections = [makeSection(1), makeSection(2)];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      // Drop on nest-target with a parentId that doesn't exist
      result.current.handleDragEnd({
        active: { id: 2 },
        over: { id: 'nest-99', data: { current: { type: 'nest-target', parentId: 99 } } },
      } as any);
    });
    // parentSection is undefined, so the if guard fails
    expect(setPage).not.toHaveBeenCalled();
  });

  it('moves parent with hidden_parent_id children together during reorder', () => {
    const setPage = vi.fn();
    const sections = [
      makeSection(1),
      makeSection(2),
      makeSection(3, { hidden_parent_id: 1 }),
    ];
    const { result } = renderHook(() =>
      useSectionDragDrop({ page: makePage(sections), setPage })
    );
    act(() => {
      result.current.handleDragEnd({
        active: { id: 1 },
        over: { id: 2, data: { current: {} } },
      } as any);
    });
    expect(setPage).toHaveBeenCalled();
    const newPage = setPage.mock.calls[0][0];
    const ids = newPage.sections.map((s: Section) => s.id);
    // Group {1,3} inserted at position of section 2 (index 0 in remaining), so [1,3,2]
    expect(ids).toEqual([1, 3, 2]);
  });
});
