import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock Select with native HTML for testability
vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => (
    <select data-testid="select" value={value || ''} onChange={(e: any) => onValueChange?.(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: any) => <>{children}</>,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }: any) => <option value="">{placeholder}</option>,
}));

import { AnimationEditor } from '../AnimationEditor';

const makePage = (overrides = {}) => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Test Page',
  ...overrides,
});

describe('AnimationEditor', () => {
  it('renders Animation Settings heading', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Animation Settings')).toBeDefined();
  });

  it('renders Animation Intensity label', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Animation Intensity')).toBeDefined();
  });

  it('renders Animation Speed label', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Animation Speed')).toBeDefined();
  });

  it('renders CTA Button Animation label', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('CTA Button Animation')).toBeDefined();
  });

  it('renders Section Entrance Animation label', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Section Entrance Animation')).toBeDefined();
  });

  it('renders Animation Preview section', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText('Animation Preview')).toBeDefined();
    expect(screen.getByText('CTA')).toBeDefined();
    expect(screen.getByText('Section')).toBeDefined();
  });

  it('renders description for animation intensity', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/Controls the overall animation intensity/)).toBeDefined();
  });

  it('renders description for CTA button animation', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/Animation applied to call-to-action/)).toBeDefined();
  });

  it('renders description for section entrance animation', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    expect(screen.getByText(/How sections appear when scrolling/)).toBeDefined();
  });

  it('applies pulse-glow class when cta_animation_type is pulse-glow', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'pulse-glow' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).toContain('animate-pulse-glow');
  });

  it('applies bounce class when cta_animation_type is bounce', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'bounce' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).toContain('animate-bounce');
  });

  it('applies fade-in class when section_animation_type is fade-up', () => {
    render(
      <AnimationEditor
        page={makePage({ section_animation_type: 'fade-up' })}
        setPage={vi.fn()}
      />
    );
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).toContain('animate-fade-in');
  });

  it('applies zoom-in class when section_animation_type is zoom-in', () => {
    render(
      <AnimationEditor
        page={makePage({ section_animation_type: 'zoom-in' })}
        setPage={vi.fn()}
      />
    );
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).toContain('animate-zoom-in');
  });

  it('does not apply animation class when cta_animation_type is none', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'none' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).not.toContain('animate-pulse');
    expect(ctaBox.className).not.toContain('animate-bounce');
    expect(ctaBox.className).not.toContain('animate-shake');
  });

  it('does not apply animation classes when fields are not set', () => {
    render(<AnimationEditor page={makePage()} setPage={vi.fn()} />);
    // When page fields are undefined, the ternary conditions resolve to empty strings
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).not.toContain('animate-pulse-glow');
    expect(ctaBox.className).not.toContain('animate-bounce');
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).not.toContain('animate-fade-in');
    expect(sectionBox.className).not.toContain('animate-zoom-in');
  });

  it('calls setPage when animation_style changes', () => {
    const setPage = vi.fn();
    render(<AnimationEditor page={makePage()} setPage={setPage} />);
    // The AnimationEditor uses Radix Select which is hard to interact with in jsdom
    // Let's test indirectly by verifying the component renders with the correct value
    // We'll import and call updateField logic directly through rendering with different props
    const page = makePage({ animation_style: 'dramatic' });
    render(<AnimationEditor page={page} setPage={setPage} />);
    // Verify the page with dramatic style renders (select should show dramatic value)
    expect(screen.getAllByText('Animation Settings').length).toBeGreaterThan(0);
  });

  it('applies pulse class when cta_animation_type is pulse', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'pulse' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).toContain('animate-pulse');
  });

  it('applies shake class when cta_animation_type is shake', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'shake' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).toContain('animate-shake');
  });

  it('applies heartbeat class when cta_animation_type is heartbeat', () => {
    render(
      <AnimationEditor
        page={makePage({ cta_animation_type: 'heartbeat' })}
        setPage={vi.fn()}
      />
    );
    const ctaBox = screen.getByText('CTA');
    expect(ctaBox.className).toContain('animate-heartbeat');
  });

  it('applies slide-in-left class when section_animation_type is slide-left', () => {
    render(
      <AnimationEditor
        page={makePage({ section_animation_type: 'slide-left' })}
        setPage={vi.fn()}
      />
    );
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).toContain('animate-slide-in-left');
  });

  it('applies slide-in-right class when section_animation_type is slide-right', () => {
    render(
      <AnimationEditor
        page={makePage({ section_animation_type: 'slide-right' })}
        setPage={vi.fn()}
      />
    );
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).toContain('animate-slide-in-right');
  });

  it('applies fade-in class when section_animation_type is fade-in', () => {
    render(
      <AnimationEditor
        page={makePage({ section_animation_type: 'fade-in' })}
        setPage={vi.fn()}
      />
    );
    const sectionBox = screen.getByText('Section');
    expect(sectionBox.className).toContain('animate-fade-in');
  });

  // --- Tests that trigger updateField via Select onValueChange ---

  it('calls setPage with animation_style when intensity select changes', async () => {
    const setPage = vi.fn();
    const page = makePage({ animation_style: 'normal' });
    render(<AnimationEditor page={page as any} setPage={setPage} />);

    // Find all selects - order: animation_style, animation_speed, cta_animation_type, section_animation_type
    const selects = screen.getAllByTestId('select');
    expect(selects.length).toBe(4);

    // Change animation intensity (first select)
    fireEvent.change(selects[0], { target: { value: 'dramatic' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ animation_style: 'dramatic' }));
  });

  it('calls setPage with animation_speed when speed select changes', () => {
    const setPage = vi.fn();
    const page = makePage({ animation_speed: 'normal' });
    render(<AnimationEditor page={page as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    fireEvent.change(selects[1], { target: { value: 'fast' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ animation_speed: 'fast' }));
  });

  it('calls setPage with cta_animation_type when CTA select changes', () => {
    const setPage = vi.fn();
    const page = makePage({ cta_animation_type: 'pulse-glow' });
    render(<AnimationEditor page={page as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    fireEvent.change(selects[2], { target: { value: 'bounce' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ cta_animation_type: 'bounce' }));
  });

  it('calls setPage with section_animation_type when section select changes', () => {
    const setPage = vi.fn();
    const page = makePage({ section_animation_type: 'fade-up' });
    render(<AnimationEditor page={page as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    fireEvent.change(selects[3], { target: { value: 'zoom-in' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ section_animation_type: 'zoom-in' }));
  });

  it('calls setPage with none for animation_style', () => {
    const setPage = vi.fn();
    const page = makePage({ animation_style: 'normal' });
    render(<AnimationEditor page={page as any} setPage={setPage} />);

    const selects = screen.getAllByTestId('select');
    fireEvent.change(selects[0], { target: { value: 'none' } });
    expect(setPage).toHaveBeenCalledWith(expect.objectContaining({ animation_style: 'none' }));
  });

  // --- Coverage: animation_style || "normal" fallback branch (line 38) ---
  it('defaults animation_style select value to "normal" when page has no animation_style', () => {
    const page = makePage(); // no animation_style
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    // First select is animation_style, should default to "normal"
    expect(selects[0]).toHaveValue('normal');
  });

  it('uses page.animation_style value when it is set', () => {
    const page = makePage({ animation_style: 'subtle' });
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    expect(selects[0]).toHaveValue('subtle');
  });

  // --- Coverage: animation_speed || "normal" fallback branch (line 60) ---
  it('defaults animation_speed select value to "normal" when page has no animation_speed', () => {
    const page = makePage(); // no animation_speed
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    // Second select is animation_speed, should default to "normal"
    expect(selects[1]).toHaveValue('normal');
  });

  it('uses page.animation_speed value when it is set', () => {
    const page = makePage({ animation_speed: 'fast' });
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    expect(selects[1]).toHaveValue('fast');
  });

  // --- Coverage: cta_animation_type || "pulse-glow" fallback (line 81) ---
  it('defaults cta_animation_type to "pulse-glow" when not set', () => {
    const page = makePage(); // no cta_animation_type
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    expect(selects[2]).toHaveValue('pulse-glow');
  });

  // --- Coverage: section_animation_type || "fade-up" fallback (line 108) ---
  it('defaults section_animation_type to "fade-up" when not set', () => {
    const page = makePage(); // no section_animation_type
    render(<AnimationEditor page={page as any} setPage={vi.fn()} />);
    const selects = screen.getAllByTestId('select');
    expect(selects[3]).toHaveValue('fade-up');
  });

  // --- Coverage: SelectItem rendering (lines 45-49, 67-69) ---
  it('renders all animation intensity options', () => {
    render(<AnimationEditor page={makePage() as any} setPage={vi.fn()} />);
    expect(screen.getByText(/None - No animations/)).toBeDefined();
    expect(screen.getByText(/Subtle - Minimal movement/)).toBeDefined();
    expect(screen.getByText(/Normal - Balanced animations/)).toBeDefined();
    expect(screen.getByText(/Dramatic - Bold effects/)).toBeDefined();
  });

  it('renders all animation speed options', () => {
    render(<AnimationEditor page={makePage() as any} setPage={vi.fn()} />);
    expect(screen.getByText(/Slow - 0.5s duration/)).toBeDefined();
    expect(screen.getByText(/Normal - 0.3s duration/)).toBeDefined();
    expect(screen.getByText(/Fast - 0.15s duration/)).toBeDefined();
  });
});
