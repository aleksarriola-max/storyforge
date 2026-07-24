import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProvenanceLedger from './ProvenanceLedger.jsx';
import { getProvenance, verifyProvenance, getCertificate } from '../lib/apiClient.js';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';
import { useProvenanceStore } from '../store/provenanceStore.js';

vi.mock('../lib/apiClient.js', () => ({
  getProvenance: vi.fn(),
  verifyProvenance: vi.fn(),
  getCertificate: vi.fn(),
}));

vi.mock('../lib/certificateVerifier.js', () => ({
  verifyCertificateInBrowser: vi.fn(),
}));

describe('ProvenanceLedger', () => {
  beforeEach(() => {
    getProvenance.mockReset();
    verifyProvenance.mockReset();
    getCertificate.mockReset();
    verifyCertificateInBrowser.mockReset();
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

  it('simulate-tamper calls verifyCertificateInBrowser with the first event action mutated', async () => {
    const realEvents = [
      { id: 'e1', actorType: 'human', action: 'edit', component: 'brief' },
      { id: 'e2', actorType: 'ai',    action: 'generate', component: 'brief' },
    ];
    getProvenance.mockResolvedValue({ events: realEvents, humanContributionPct: 50 });
    verifyProvenance.mockResolvedValue({
      valid: true, length: 2, brokenAt: null, signatureValid: true,
      signature: 'sig123', publicKey: 'pk456',
    });
    verifyCertificateInBrowser.mockResolvedValue({
      valid: false, chainValid: false, signatureValid: true, brokenAt: 'e1',
    });

    render(<ProvenanceLedger />);

    // Wait for events to load then click simulate
    await waitFor(() => expect(screen.getByTestId('simulate-tamper-btn')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('simulate-tamper-btn'));

    await waitFor(() => expect(verifyCertificateInBrowser).toHaveBeenCalledTimes(1));

    const [certArg] = verifyCertificateInBrowser.mock.calls[0];
    // First event should have its action mutated; second should be untouched
    expect(certArg.events[0].action).toBe('HACKED');
    expect(certArg.events[1].action).toBe('generate');
    // Algorithm field must be present
    expect(certArg.algorithm).toBe('ed25519');
    // Signature/publicKey forwarded from real verification
    expect(certArg.signature).toBe('sig123');
    expect(certArg.publicKey).toBe('pk456');
    // Original real events array is NOT mutated
    expect(realEvents[0].action).toBe('edit');
  });

  it('shows the amber SIMULATED banner after simulate-tamper click', async () => {
    const realEvents = [
      { id: 'e1', actorType: 'human', action: 'edit', component: 'brief' },
    ];
    getProvenance.mockResolvedValue({ events: realEvents, humanContributionPct: 100 });
    verifyProvenance.mockResolvedValue({
      valid: true, length: 1, brokenAt: null, signatureValid: true,
      signature: 'sig', publicKey: 'pk',
    });
    verifyCertificateInBrowser.mockResolvedValue({
      valid: false, chainValid: false, signatureValid: false, brokenAt: 'e1',
    });

    render(<ProvenanceLedger />);
    await waitFor(() => expect(screen.getByTestId('simulate-tamper-btn')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('simulate-tamper-btn'));

    await waitFor(() => expect(screen.getByTestId('simulated-tamper-banner')).toBeInTheDocument());
    expect(screen.getByTestId('simulated-tamper-banner')).toHaveTextContent(/SIMULATED/i);
    expect(screen.getByTestId('simulated-tamper-banner')).toHaveTextContent(/e1/);
  });

  it('simulate-tamper does NOT call any apiClient function', async () => {
    const realEvents = [
      { id: 'e1', actorType: 'human', action: 'edit', component: 'brief' },
    ];
    getProvenance.mockResolvedValue({ events: realEvents, humanContributionPct: 100 });
    verifyProvenance.mockResolvedValue({
      valid: true, length: 1, brokenAt: null, signatureValid: true,
      signature: 'sig', publicKey: 'pk',
    });
    verifyCertificateInBrowser.mockResolvedValue({
      valid: false, chainValid: false, signatureValid: false, brokenAt: 'e1',
    });

    render(<ProvenanceLedger />);
    await waitFor(() => expect(screen.getByTestId('simulate-tamper-btn')).not.toBeDisabled());

    // Reset call counts accumulated during initial load, then click simulate
    getProvenance.mockClear();
    verifyProvenance.mockClear();
    getCertificate.mockClear();

    fireEvent.click(screen.getByTestId('simulate-tamper-btn'));
    await waitFor(() => expect(verifyCertificateInBrowser).toHaveBeenCalledTimes(1));

    expect(getProvenance).not.toHaveBeenCalled();
    expect(verifyProvenance).not.toHaveBeenCalled();
    expect(getCertificate).not.toHaveBeenCalled();
  });

  it('clicking Reset after simulate clears the simulated banner', async () => {
    const realEvents = [
      { id: 'e1', actorType: 'human', action: 'edit', component: 'brief' },
    ];
    getProvenance.mockResolvedValue({ events: realEvents, humanContributionPct: 100 });
    verifyProvenance.mockResolvedValue({
      valid: true, length: 1, brokenAt: null, signatureValid: true,
      signature: 'sig', publicKey: 'pk',
    });
    verifyCertificateInBrowser.mockResolvedValue({
      valid: false, chainValid: false, signatureValid: false, brokenAt: 'e1',
    });

    render(<ProvenanceLedger />);
    await waitFor(() => expect(screen.getByTestId('simulate-tamper-btn')).not.toBeDisabled());
    fireEvent.click(screen.getByTestId('simulate-tamper-btn'));
    await waitFor(() => expect(screen.getByTestId('simulated-tamper-banner')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Reset'));
    expect(screen.queryByTestId('simulated-tamper-banner')).toBeNull();
    // Real verification banner should still be present
    expect(screen.getByRole('status')).toHaveTextContent('Ledger verified');
  });
});
