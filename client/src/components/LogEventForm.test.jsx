import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LogEventForm from './LogEventForm.jsx';
import { logProvenanceEvent } from '../lib/apiClient.js';

vi.mock('../lib/apiClient.js', () => ({
  logProvenanceEvent: vi.fn(),
}));

describe('LogEventForm', () => {
  beforeEach(() => {
    logProvenanceEvent.mockReset();
  });

  it('submits with the entered values and the given projectId', async () => {
    logProvenanceEvent.mockResolvedValue({ event: { id: 'e1' } });
    const onLogged = vi.fn();

    render(<LogEventForm projectId="p1" onLogged={onLogged} />);
    fireEvent.change(screen.getByTestId('log-event-action'), { target: { value: 'edit' } });
    fireEvent.change(screen.getByTestId('log-event-component'), { target: { value: 'treatment' } });
    fireEvent.change(screen.getByTestId('log-event-content'), { target: { value: 'a real human edit' } });
    fireEvent.click(screen.getByTestId('log-event-submit'));

    await waitFor(() => expect(logProvenanceEvent).toHaveBeenCalledWith({
      projectId: 'p1', action: 'edit', component: 'treatment', content: 'a real human edit',
    }));
  });

  it('calls onLogged, shows success, and clears the inputs after a successful submit', async () => {
    logProvenanceEvent.mockResolvedValue({ event: { id: 'e1' } });
    const onLogged = vi.fn();

    render(<LogEventForm projectId="p1" onLogged={onLogged} />);
    fireEvent.change(screen.getByTestId('log-event-action'), { target: { value: 'edit' } });
    fireEvent.click(screen.getByTestId('log-event-submit'));

    await waitFor(() => expect(screen.getByTestId('log-event-success')).toBeInTheDocument());
    expect(onLogged).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('log-event-action').value).toBe('');
  });

  it('shows the error message and does not call onLogged when submission fails', async () => {
    logProvenanceEvent.mockRejectedValue(new Error('project not found'));
    const onLogged = vi.fn();

    render(<LogEventForm projectId="p1" onLogged={onLogged} />);
    fireEvent.change(screen.getByTestId('log-event-action'), { target: { value: 'edit' } });
    fireEvent.click(screen.getByTestId('log-event-submit'));

    await waitFor(() => expect(screen.getByText('project not found')).toBeInTheDocument());
    expect(onLogged).not.toHaveBeenCalled();
    // Errors here are plain text, not role="alert" -- the host page owns its
    // single role="alert" element and this component must not add a second one.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables the submit button while action is empty and while submitting', async () => {
    let resolvePending;
    logProvenanceEvent.mockReturnValue(new Promise((resolve) => { resolvePending = resolve; }));

    render(<LogEventForm projectId="p1" />);
    expect(screen.getByTestId('log-event-submit')).toBeDisabled();

    fireEvent.change(screen.getByTestId('log-event-action'), { target: { value: 'edit' } });
    expect(screen.getByTestId('log-event-submit')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('log-event-submit'));
    expect(screen.getByTestId('log-event-submit')).toBeDisabled();

    resolvePending({ event: { id: 'e1' } });
    await waitFor(() => expect(screen.getByTestId('log-event-success')).toBeInTheDocument());
  });
});
