import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App scaffold', () => {
  it('renders the title and the curated-data disclaimer', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('TrainJapan Planner');
    expect(screen.getByText(/not an official timetable or fare source/i)).toBeInTheDocument();
  });
});
