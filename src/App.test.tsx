import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('App scaffold', () => {
  it('renders the title and the curated-data disclaimer', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('TrainJapan Planner');
    // The disclaimer appears in the header, the Planner Desk and the Kippu slip (Requirement 17).
    expect(screen.getAllByText(/not an official timetable or fare source/i).length).toBeGreaterThan(0);
  });
});

describe('Planner UI smoke tests', () => {
  it('first paint shows Preset Demo 2 and a preset click fills inputs and plans immediately', () => {
    render(<App />);
    const origin = screen.getByLabelText(/^Origin/) as HTMLSelectElement;
    const destination = screen.getByLabelText(/^Destination/) as HTMLSelectElement;
    expect(origin.value).toBe('STA_TOKYO');
    expect(destination.value).toBe('STA_HAKATA');
    expect(screen.getByText(/JR Pass Covered-Only Alternative/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /DEMO 1/ }));

    expect(origin.value).toBe('STA_NARITA_AIRPORT_T1');
    expect(destination.value).toBe('STA_KANAZAWA');
    const legs = within(screen.getByRole('list', { name: 'Itinerary legs' })).getAllByRole('button');
    expect(legs.length).toBeGreaterThan(1);
  });

  it('clicking a leg marks it on the Jikokuhyo with red circles', () => {
    render(<App />);
    // First paint: leg 1 is already circled on the sheet.
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(2);

    // New inputs clear the previous selection (Requirement 12.5).
    fireEvent.click(screen.getByRole('button', { name: /DEMO 3/ }));
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(0);

    const legs = within(screen.getByRole('list', { name: 'Itinerary legs' })).getAllByRole('button');
    const target = legs[legs.length - 1]!;
    fireEvent.click(target);

    expect(target).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(2);
    expect(document.querySelectorAll('th[data-service-header][data-selected="true"]')).toHaveLength(1);

    // Selecting a different leg moves the circles (Requirement 12.3).
    const other = legs[0]!;
    fireEvent.click(other);
    expect(target).toHaveAttribute('aria-pressed', 'false');
    expect(other).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(2);
  });

  it('swaps the offline indicator on window offline / online events', () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    render(<App />);
    const indicator = screen.getByTestId('offline-indicator');
    expect(indicator).toHaveTextContent(/Online · Cached Ready/);

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(indicator).toHaveTextContent('OFFLINE MODE ACTIVE — LOCAL TIMETABLE');
    expect(indicator).toHaveAttribute('data-state', 'offline');

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(indicator).toHaveTextContent(/Online · Cached Ready/);
  });
});
