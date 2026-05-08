import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailsEditor } from '../DetailsEditor';

describe('DetailsEditor', () => {
  const defaultProps = {
    danceStyles: ['Salsa', 'Bachata'],
    instructors: ['John'],
    djs: ['DJ Mike'],
    dressCode: 'Smart casual',
    customDetails: [{ title: 'Parking', description: 'Free parking available' }],
    onChange: vi.fn(),
  };

  it('renders all section labels', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByText('Dance Styles')).toBeDefined();
    expect(screen.getByText('Instructors')).toBeDefined();
    expect(screen.getByText('DJs')).toBeDefined();
    expect(screen.getByText('Custom Details')).toBeDefined();
  });

  it('renders dance style values', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Salsa')).toBeDefined();
    expect(screen.getByDisplayValue('Bachata')).toBeDefined();
  });

  it('renders instructor values', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('John')).toBeDefined();
  });

  it('renders DJ values', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('DJ Mike')).toBeDefined();
  });

  it('renders dress code input', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Smart casual')).toBeDefined();
  });

  it('renders custom detail fields', () => {
    render(<DetailsEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Parking')).toBeDefined();
    expect(screen.getByDisplayValue('Free parking available')).toBeDefined();
  });

  it('calls onChange when Add Style is clicked', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Style'));
    expect(onChange).toHaveBeenCalledWith('danceStyles', ['Salsa', 'Bachata', '']);
  });

  it('calls onChange when Add Instructor is clicked', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Instructor'));
    expect(onChange).toHaveBeenCalledWith('instructors', ['John', '']);
  });

  it('calls onChange when Add DJ is clicked', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add DJ'));
    expect(onChange).toHaveBeenCalledWith('djs', ['DJ Mike', '']);
  });

  it('calls onChange when Add Detail is clicked', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    await userEvent.click(screen.getByText('Add Detail'));
    expect(onChange).toHaveBeenCalledWith('customDetails', [
      { title: 'Parking', description: 'Free parking available' },
      { title: '', description: '' },
    ]);
  });

  it('calls onChange when a dance style is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const input = screen.getByDisplayValue('Salsa');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith('danceStyles', ['Salsa!', 'Bachata']);
  });

  it('calls onChange when dress code is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const input = screen.getByDisplayValue('Smart casual');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith('dressCode', 'Smart casual!');
  });

  it('calls onChange when removing a dance style', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    // Find destructive buttons for dance styles section
    const allRemoveButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    // First two are dance style remove buttons
    await userEvent.click(allRemoveButtons[0]);
    expect(onChange).toHaveBeenCalledWith('danceStyles', ['Bachata']);
  });

  it('calls onChange when custom detail title is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const input = screen.getByDisplayValue('Parking');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith('customDetails', [
      { title: 'Parking!', description: 'Free parking available' },
    ]);
  });

  it('renders with all defaults (empty props)', () => {
    render(<DetailsEditor onChange={vi.fn()} />);
    expect(screen.getByText('Dance Styles')).toBeDefined();
    expect(screen.getByText('Add Style')).toBeDefined();
  });

  it('calls onChange when an instructor is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const input = screen.getByDisplayValue('John');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith('instructors', ['John!']);
  });

  it('calls onChange when a DJ is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const input = screen.getByDisplayValue('DJ Mike');
    await userEvent.type(input, '!');
    expect(onChange).toHaveBeenCalledWith('djs', ['DJ Mike!']);
  });

  it('calls onChange when removing an instructor', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const allRemoveButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    // Dance styles have 2 remove buttons (indices 0,1), instructor is index 2
    await userEvent.click(allRemoveButtons[2]);
    expect(onChange).toHaveBeenCalledWith('instructors', []);
  });

  it('calls onChange when removing a DJ', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const allRemoveButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    // Dance styles (2) + instructors (1) = 3, so DJ remove is index 3
    await userEvent.click(allRemoveButtons[3]);
    expect(onChange).toHaveBeenCalledWith('djs', []);
  });

  it('calls onChange when removing a custom detail', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const allRemoveButtons = screen.getAllByRole('button').filter(
      (btn) => btn.className.includes('destructive')
    );
    // Dance styles (2) + instructors (1) + DJs (1) = 4, custom detail remove is index 4
    await userEvent.click(allRemoveButtons[4]);
    expect(onChange).toHaveBeenCalledWith('customDetails', []);
  });

  it('calls onChange when custom detail description is typed', async () => {
    const onChange = vi.fn();
    render(<DetailsEditor {...defaultProps} onChange={onChange} />);
    const textarea = screen.getByDisplayValue('Free parking available');
    await userEvent.type(textarea, '!');
    expect(onChange).toHaveBeenCalledWith('customDetails', [
      { title: 'Parking', description: 'Free parking available!' },
    ]);
  });
});
