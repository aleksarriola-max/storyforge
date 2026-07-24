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

  it('shows the real project created date from ensureProject', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    ensureProject.mockResolvedValue({
      project: { id: 'meridian-2025-001', title: 'Meridian Brand Campaign', createdAt: '2026-07-24T02:05:19.993Z' },
    });

    render(<Home />);

    await waitFor(() => expect(screen.getByTestId('project-created-at')).toBeInTheDocument());
    expect(screen.getByTestId('project-created-at')).toHaveTextContent('Started');
  });

  it('renders a contribution breakdown when events exist', async () => {
    useProvenanceStore.setState({
      events: [
        { id: 'e1', actorType: 'human', action: 'draft', component: 'treatment', metadata: { contentLength: 300 } },
        { id: 'e2', actorType: 'ai', action: 'generate', component: 'brief', metadata: { contentLength: 700 } },
      ],
      humanContributionPct: 30,
    });
    // Effect resolves with empty events so it doesn't overwrite the populated
    // store state set above before the synchronous first render.
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 30 });

    render(<Home />);

    expect(screen.getByTestId('contribution-breakdown')).toBeInTheDocument();
    expect(screen.getAllByTestId('contribution-segment')).toHaveLength(2);
  });

  it('does not render the breakdown section when events is empty', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });

    render(<Home />);

    expect(screen.queryByTestId('contribution-breakdown')).not.toBeInTheDocument();
  });
});
