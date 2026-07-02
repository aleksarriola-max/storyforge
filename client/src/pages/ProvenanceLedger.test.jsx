import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  verifyProvenance: vi.fn(),
  getCertificate: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    verifyProvenance.mockReset();
    getCertificate.mockReset();
    useProvenanceStore.setState({ events: [], humanContributionPct: 0 });
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
  });

  it('loads and displays events and contribution pct', async () => {
    getProvenance.mockResolvedValue({
      events: [{ id: 'e1', actorType: 'human', action: 'edit', component: 'brief' }],
      humanContributionPct: 100,
    });
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null, signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByTestId('human-pct')).toHaveTextContent('100% Human'));
    expect(screen.getAllByTestId('provenance-event')).toHaveLength(1);
  });

  it('shows a signed indicator when the ledger is verified and signed', async () => {
    verifyProvenance.mockResolvedValue({ valid: true, length: 3, brokenAt: null, signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Ledger verified (3 events)'));
    expect(screen.getByTestId('signed-indicator')).toHaveTextContent('Signed');
    // Honest-caveat copy must be visible, not just in the certificate/comments.
    expect(screen.getByTestId('signing-caveat')).toHaveTextContent(/does not attest/i);
  });

  it('shows a tampering badge naming the broken event', async () => {
    verifyProvenance.mockResolvedValue({ valid: false, length: 3, brokenAt: 'evt-42', signatureValid: true });

    render(<ProvenanceLedger />);

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Tampering detected at event evt-42')
    );
  });

  it('downloads a certificate when the button is clicked', async () => {
    verifyProvenance.mockResolvedValue({ valid: true, length: 1, brokenAt: null, signatureValid: true });
    getCertificate.mockResolvedValue({ projectId: 'meridian-2025-001', events: [] });
    // jsdom lacks URL.createObjectURL; stub it so the download handler runs.
    global.URL.createObjectURL = vi.fn(() => 'blob:stub');
    global.URL.revokeObjectURL = vi.fn();

    render(<ProvenanceLedger />);
    fireEvent.click(screen.getByText('Download signed certificate'));

    await waitFor(() => expect(getCertificate).toHaveBeenCalledWith('meridian-2025-001'));
  });
});
