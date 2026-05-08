import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DetailsSection } from '../DetailsSection';

describe('DetailsSection', () => {
  it('renders dance styles', () => {
    render(<DetailsSection danceStyles={['Salsa', 'Bachata', 'Kizomba']} />);
    expect(screen.getByText('Salsa')).toBeDefined();
    expect(screen.getByText('Bachata')).toBeDefined();
    expect(screen.getByText('Kizomba')).toBeDefined();
  });

  it('does not render dance styles section when empty', () => {
    const { container } = render(<DetailsSection danceStyles={[]} />);
    expect(container.textContent).not.toContain('Dance Styles');
  });

  it('renders custom details', () => {
    const customDetails = [
      { title: 'Doors', description: '7:00 PM' },
    ];
    render(<DetailsSection customDetails={customDetails} />);
    expect(screen.getByText('Doors')).toBeDefined();
    expect(screen.getByText('7:00 PM')).toBeDefined();
  });

  it('renders without any props', () => {
    const { container } = render(<DetailsSection />);
    expect(container).toBeDefined();
  });

  it('renders instructors list', () => {
    render(<DetailsSection instructors={['Maria', 'Jose']} />);
    expect(screen.getByText('Instructors')).toBeDefined();
    expect(screen.getByText('Maria')).toBeDefined();
    expect(screen.getByText('Jose')).toBeDefined();
  });

  it('renders DJs list', () => {
    render(<DetailsSection djs={['DJ Alex', 'DJ Bass']} />);
    expect(screen.getByText('DJs')).toBeDefined();
    expect(screen.getByText('DJ Alex')).toBeDefined();
    expect(screen.getByText('DJ Bass')).toBeDefined();
  });

  it('renders dress code', () => {
    render(<DetailsSection dressCode="Smart casual" />);
    expect(screen.getByText('Dress Code')).toBeDefined();
    expect(screen.getByText('Smart casual')).toBeDefined();
  });

  it('does not render DJs section when empty', () => {
    const { container } = render(<DetailsSection djs={[]} />);
    expect(container.textContent).not.toContain('DJs');
  });

  it('does not render dress code when undefined', () => {
    const { container } = render(<DetailsSection />);
    expect(container.textContent).not.toContain('Dress Code');
  });
});
