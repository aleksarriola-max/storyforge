import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  it('loads and displays events and contribution pct', async () => {
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });
});
