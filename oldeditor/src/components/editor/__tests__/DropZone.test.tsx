import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DndContext } from '@dnd-kit/core';

// Mock useDroppable to control isOver state
const mockSetNodeRef = vi.fn();
let mockIsOver = false;

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual('@dnd-kit/core');
  return {
    ...actual,
    useDroppable: vi.fn(() => ({
      setNodeRef: mockSetNodeRef,
      isOver: mockIsOver,
    })),
  };
});

import { DropZone } from '../DropZone';

// Wrap DropZone in DndContext for context provider
const renderWithDnd = (props: Parameters<typeof DropZone>[0]) =>
  render(
    <DndContext>
      <DropZone {...props} />
    </DndContext>
  );

describe('DropZone', () => {
  beforeEach(() => {
    mockIsOver = false;
  });

  it('returns null when activeId is null (no dragging)', () => {
    renderWithDnd({
      sectionId: 1,
      label: 'Section 1',
      isValidTarget: true,
      activeId: null,
    });
    expect(screen.queryByText(/Drop to nest under/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nest under/)).not.toBeInTheDocument();
  });

  it('returns null when not a valid target', () => {
    renderWithDnd({
      sectionId: 1,
      label: 'Section 1',
      isValidTarget: false,
      activeId: 2,
    });
    expect(screen.queryByText(/Drop to nest under/)).not.toBeInTheDocument();
  });

  it('returns null when sectionId equals activeId (dropping on self)', () => {
    renderWithDnd({
      sectionId: 1,
      label: 'Section 1',
      isValidTarget: true,
      activeId: 1,
    });
    expect(screen.queryByText(/Drop to nest under/)).not.toBeInTheDocument();
  });

  it('renders drop zone when dragging and is a valid target', () => {
    renderWithDnd({
      sectionId: 1,
      label: 'Section 1',
      isValidTarget: true,
      activeId: 2,
    });
    expect(screen.getByText(/Drop to nest under "Section 1"/)).toBeInTheDocument();
  });

  it('renders hover state when isOver is true', () => {
    mockIsOver = true;
    renderWithDnd({
      sectionId: 1,
      label: 'Section 1',
      isValidTarget: true,
      activeId: 2,
    });
    const dropZone = screen.getByText(/Nest under "Section 1"/);
    expect(dropZone).toBeInTheDocument();
    expect(dropZone.className).toContain('border-blue-500');
    expect(dropZone.className).toContain('bg-blue-500/20');
  });
});
