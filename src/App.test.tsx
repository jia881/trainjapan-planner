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

describe('Resurrection polish smoke tests', () => {
  it('switches to the Train Diagram view and draws stringline polylines', () => {
    render(<App />);
    expect(screen.queryByTestId('train-diagram-svg')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Train Diagram/ }));

    expect(screen.getByTestId('train-diagram-svg')).toBeInTheDocument();
    expect(document.querySelectorAll('polyline[data-service-line]').length).toBeGreaterThan(0);
    // First paint selects leg 1, so its sub-segment is overlaid in stamp red.
    expect(document.querySelector('polyline[data-leg-highlight]')).toHaveAttribute('stroke-width', '4');
    // Stop dots exist, and pass-through stops draw none.
    expect(document.querySelectorAll('circle[data-stop-dot]').length).toBeGreaterThan(0);
    const totalStops = Array.from(document.querySelectorAll('g[data-service-group]')).length;
    expect(totalStops).toBeGreaterThan(0);

    // Hovering a train updates the inspector.
    const group = document.querySelector('g[data-service-group]')!;
    fireEvent.mouseEnter(group);
    expect(screen.getByTestId('train-inspector')).toBeInTheDocument();
  });

  it('re-plans immediately when a transfer pace button is clicked', () => {
    render(<App />);
    const relaxed = screen.getByRole('button', { name: /1\.5×/ });
    const standard = screen.getByRole('button', { name: /1\.0×/ });
    expect(standard).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(2);
    const legsList = () => screen.getByRole('list', { name: 'Itinerary legs' });
    expect(legsList()).toHaveTextContent('SVC_HIKARI_SNY_DOWN_1');

    fireEvent.click(relaxed);

    expect(relaxed).toHaveAttribute('aria-pressed', 'true');
    expect(standard).toHaveAttribute('aria-pressed', 'false');
    // A new plan clears the selected leg, so the red circles are gone without pressing Plan Route.
    expect(document.querySelectorAll('.grease-circle')).toHaveLength(0);
    // Demo 2 at 1.5× skips the tight Shin-Osaka connection and takes the later Sanyo train.
    expect(legsList()).toHaveTextContent('SVC_SAKURA_SNY_DOWN_2');
    expect(legsList()).not.toHaveTextContent('SVC_HIKARI_SNY_DOWN_1');
  });

  it('toggles the Tunnel Test banner', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    render(<App />);
    const indicator = screen.getByTestId('offline-indicator');
    const toggle = screen.getByRole('button', { name: /Tunnel Test/ });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(indicator).toHaveAttribute('data-state', 'online');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(indicator).toHaveTextContent('TUNNEL SIGNAL LOST — 100% LOCAL TIMETABLE');
    expect(indicator).toHaveAttribute('data-state', 'offline');
    expect(screen.getByTestId('offline-badge')).toHaveTextContent('0 API Calls');

    fireEvent.click(toggle);
    expect(indicator).toHaveTextContent(/Online · Cached Ready/);
    expect(screen.queryByTestId('offline-badge')).toBeNull();
  });

  it('stamps the Kippu ticket and plans from a clicked timetable cell', () => {
    render(<App />);
    expect(document.querySelector('.kippu-gate-stamp')).toBeNull();
    const stamp = screen.getByRole('button', { name: /Stamp/ });
    fireEvent.click(stamp);
    expect(stamp).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.kippu-gate-stamp')).toHaveTextContent('26.12.04');
    expect(document.querySelector('.kippu-gate-stamp')).toHaveTextContent('改札済');

    // Clicking a stop cell offers "Plan from here", which fills the desk from that stop.
    const cell = document.querySelector<HTMLButtonElement>('button[data-stop-cell]')!;
    const stationId = cell.closest('tr')!.getAttribute('data-station-row');
    const time = cell.textContent;
    fireEvent.click(cell);
    fireEvent.click(screen.getByRole('button', { name: /Plan from here/ }));
    const origin = screen.getByLabelText(/^Origin/) as HTMLSelectElement;
    expect(origin.value).toBe(stationId);
    expect((screen.getByLabelText(/^Departure/) as HTMLInputElement).value).toBe(time);
    expect(screen.queryByRole('region', { name: 'Selected timetable cell' })).toBeNull();
  });
});