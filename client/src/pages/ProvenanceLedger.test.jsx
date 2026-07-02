import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance, verifyProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  verifyProvenance: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    verifyProvenance.mockReset();
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
  });

  it('loads and displays events and contribution pct', async () => {
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });

  it('shows a verified badge when the ledger is intact', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    verifyProvenance.mockResolvedValue({ valid: true, length: 3, brokenAt: null });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Ledger verified (3 events)')
    );
  });

  it('shows a tampering badge naming the broken event', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
    verifyProvenance.mockResolvedValue({ valid: false, length: 3, brokenAt: 'evt-42' });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Tampering detected at event evt-42')
    );
  });
});
