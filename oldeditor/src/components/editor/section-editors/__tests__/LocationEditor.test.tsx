import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocationEditor } from '../LocationEditor';

describe('LocationEditor', () => {
  const defaultOnChange = vi.fn();

  const defaultProps = {
    venueName: 'Dance Studio XYZ',
    address: '123 Main Street',
    city: 'Barcelona',
    country: 'Spain',
    onChange: defaultOnChange,
  };

  beforeEach(() => {
    defaultOnChange.mockClear();
  });

  it('renders all labels', () => {
    render(<LocationEditor {...defaultProps} />);
    expect(screen.getByText('Venue Name')).toBeDefined();
    expect(screen.getByText('Address')).toBeDefined();
    expect(screen.getByText('City')).toBeDefined();
    expect(screen.getByText('Country')).toBeDefined();
  });

  it('renders inputs with values', () => {
    render(<LocationEditor {...defaultProps} />);
    expect(screen.getByDisplayValue('Dance Studio XYZ')).toBeDefined();
    expect(screen.getByDisplayValue('123 Main Street')).toBeDefined();
    expect(screen.getByDisplayValue('Barcelona')).toBeDefined();
    expect(screen.getByDisplayValue('Spain')).toBeDefined();
  });

  it('calls onChange when venue name changes', async () => {
    render(<LocationEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('Dance Studio XYZ');
    await userEvent.clear(input);
    await userEvent.type(input, 'New Venue');
    expect(defaultOnChange).toHaveBeenCalledWith('venueName', expect.any(String));
  });

  it('calls onChange when address changes', async () => {
    render(<LocationEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('123 Main Street');
    await userEvent.clear(input);
    await userEvent.type(input, '456 Oak Ave');
    expect(defaultOnChange).toHaveBeenCalledWith('address', expect.any(String));
  });

  it('calls onChange when city changes', async () => {
    render(<LocationEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('Barcelona');
    await userEvent.clear(input);
    await userEvent.type(input, 'Madrid');
    expect(defaultOnChange).toHaveBeenCalledWith('city', expect.any(String));
  });

  it('calls onChange when country changes', async () => {
    render(<LocationEditor {...defaultProps} />);
    const input = screen.getByDisplayValue('Spain');
    await userEvent.clear(input);
    await userEvent.type(input, 'France');
    expect(defaultOnChange).toHaveBeenCalledWith('country', expect.any(String));
  });

  it('renders with empty defaults', () => {
    render(<LocationEditor onChange={defaultOnChange} />);
    const inputs = screen.getAllByRole('textbox');
    inputs.forEach((input) => {
      expect((input as HTMLInputElement).value).toBe('');
    });
  });
});
