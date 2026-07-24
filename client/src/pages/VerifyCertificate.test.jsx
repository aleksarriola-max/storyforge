import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import VerifyCertificate from './VerifyCertificate.jsx';
import { verifyCertificateInBrowser } from '../lib/certificateVerifier.js';

vi.mock('../lib/certificateVerifier.js', () => ({
  verifyCertificateInBrowser: vi.fn(),
}));

// Helper: simulate a file upload with given text content.
function uploadFile(input, text, name = 'cert.json') {
  const file = new File([text], name, { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) });
  fireEvent.change(input, { target: { files: [file] } });
}

describe('VerifyCertificate', () => {
  it('renders the upload input', () => {
    render(<VerifyCertificate />);
    expect(screen.getByTestId('certificate-file-input')).toBeInTheDocument();
    expect(screen.getByText(/verify a provenance certificate/i)).toBeInTheDocument();
  });

  it('shows a valid result after uploading a good certificate', async () => {
    verifyCertificateInBrowser.mockResolvedValue({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });

    render(<VerifyCertificate />);
    const input = screen.getByTestId('certificate-file-input');
    uploadFile(input, JSON.stringify({ algorithm: 'ed25519', events: [] }));

    await waitFor(() => expect(screen.getByTestId('verify-result')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent(/certificate verified/i);
    expect(screen.getByRole('status').className).toContain('text-green-600');
  });

  it('shows an invalid result with brokenAt when verification fails', async () => {
    verifyCertificateInBrowser.mockResolvedValue({
      valid: false, chainValid: false, signatureValid: true, brokenAt: 'evt-42',
    });

    render(<VerifyCertificate />);
    const input = screen.getByTestId('certificate-file-input');
    uploadFile(input, JSON.stringify({ algorithm: 'ed25519', events: [] }));

    await waitFor(() => expect(screen.getByTestId('verify-result')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent(/verification failed at event evt-42/i);
    expect(screen.getByRole('status').className).toContain('text-red-600');
  });

  it('shows a summary of the uploaded certificate’s own fields', async () => {
    verifyCertificateInBrowser.mockResolvedValue({
      valid: true, chainValid: true, signatureValid: true, brokenAt: null,
    });

    render(<VerifyCertificate />);
    const input = screen.getByTestId('certificate-file-input');
    uploadFile(input, JSON.stringify({
      algorithm: 'ed25519',
      generatedAt: '2026-07-24T02:05:19.993Z',
      chainHead: 'abcdef1234567890',
      events: [{ id: 'e1' }, { id: 'e2' }],
    }));

    await waitFor(() => expect(screen.getByTestId('certificate-summary')).toBeInTheDocument());
    expect(screen.getByTestId('certificate-summary')).toHaveTextContent('ed25519');
    expect(screen.getByTestId('certificate-summary')).toHaveTextContent('abcdef12');
    expect(screen.getByTestId('certificate-summary')).toHaveTextContent('2 event(s)');
  });

  it('shows an error when the file is not valid JSON', async () => {
    render(<VerifyCertificate />);
    const input = screen.getByTestId('certificate-file-input');
    uploadFile(input, 'this is not json');

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(/could not read or parse/i);
    expect(screen.queryByTestId('verify-result')).not.toBeInTheDocument();
  });
});