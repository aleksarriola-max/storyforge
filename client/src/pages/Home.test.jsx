import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import Home from './Home.jsx';
import { getProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
}));

describe('Home', () => {
  it('shows the active project title and human contribution percentage', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 72 });

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('72% Human Contribution')
    );
  });
});
