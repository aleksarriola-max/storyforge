import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import Home from './Home.jsx';
import { getProvenance, ensureProject } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  ensureProject: vi.fn(),
}));

describe('Home', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    ensureProject.mockReset();
    ensureProject.mockResolvedValue({ project: { id: 'meridian-2025-001', title: 'Meridian Brand Campaign', createdAt: 'x' } });
  });

  it('shows the active project title and human contribution percentage', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 72 });

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('72% Human Contribution')
    );
  });

  it('renders normally and preserves state when provenance loading fails', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 40 });
    getProvenance.mockRejectedValue(new Error('network down'));

    render(<Home />);

    // Title renders regardless of the failing fetch.
    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    // The rejected effect is swallowed: no crash, and the store value is left
    // intact rather than being overwritten or blanked.
    await waitFor(() =>
      expect(screen.getByTestId('home-pct')).toHaveTextContent('40% Human Contribution')
    );
  });

  it('ensures the active project exists on mount', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });

    render(<Home />);

    await waitFor(() =>
      expect(ensureProject).toHaveBeenCalledWith({
        id: 'meridian-2025-001',
        title: 'Meridian Brand Campaign',
      })
    );
  });

  it('renders normally even when ensureProject fails', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    ensureProject.mockRejectedValue(new Error('network down'));

    render(<Home />);

    expect(screen.getByText('Meridian Brand Campaign')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('home-pct')).toHaveTextContent('0% Human Contribution'));
  });
});
