import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BriefBuilder from './BriefBuilder.jsx';
import { generateBrief, getProvenance } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';

vi.mock('../lib/apiClient.js', () => ({
  generateBrief: vi.fn(),
  getProvenance: vi.fn(),
}));

describe('BriefBuilder', () => {
  beforeEach(() => {
    useProjectStore.setState({ activeProject: { id: 'p1', title: 'Test', brief: null } });
    generateBrief.mockReset();
    getProvenance.mockReset();
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });
  });

  it('generates a brief and displays the result', async () => {
    generateBrief.mockResolvedValue({
      brief: { title: 'Meridian — Creative Brief', audience: 'Eco-conscious 25-35' },
      event: { id: 'e1' },
    });

    render(<BriefBuilder />);
    fireEvent.change(screen.getByTestId('rough-idea'), {
      target: { value: 'A sustainable outdoor campaign' },
    });
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByTestId('brief-output')).toBeInTheDocument());
    expect(screen.getByText('Meridian — Creative Brief')).toBeInTheDocument();
  });

  it('shows an error message when generation fails', async () => {
    generateBrief.mockRejectedValue(new Error('roughIdea is required'));

    render(<BriefBuilder />);
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('roughIdea is required'));
  });

  it('shows a disabled loading state while generation is in flight', async () => {
    let resolvePending;
    generateBrief.mockReturnValue(
      new Promise((resolve) => {
        resolvePending = resolve;
      })
    );

    render(<BriefBuilder />);
    fireEvent.change(screen.getByTestId('rough-idea'), { target: { value: 'idea' } });
    fireEvent.click(screen.getByText('Generate with Granite'));

    // While the promise is unresolved, the button flips to the loading label
    // and is disabled to prevent double submits.
    await waitFor(() => expect(screen.getByText('Generating…')).toBeInTheDocument());
    expect(screen.getByText('Generating…')).toBeDisabled();

    // Resolve so the component settles back to its idle label.
    resolvePending({ brief: { title: 'T', audience: 'A' }, event: {} });
    await waitFor(() => expect(screen.getByText('Generate with Granite')).toBeInTheDocument());
  });

  it('renders the full brief field set when the server returns it', async () => {
    generateBrief.mockResolvedValue({
      brief: {
        title: 'Meridian — Creative Brief',
        audience: 'Eco-conscious 25-35',
        medium: 'Video / Film',
        tone: 'Honest',
        emotionalTarget: 'Trust',
        constraints: ['No clichés'],
        deliverables: ['Hero film', 'Supporting copy'],
        originality_notes: 'Grounded in the rough idea',
        risk_flags: ['Budget risk'],
        _meta: { model: 'ibm/granite-4-h-small', temperature: 0.6, tokens: 423, mocked: false },
      },
      event: { id: 'e1' },
    });

    render(<BriefBuilder />);
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByTestId('brief-output')).toBeInTheDocument());
    expect(screen.getByText('Video / Film')).toBeInTheDocument();
    expect(screen.getByText('Honest')).toBeInTheDocument();
    expect(screen.getByText('Trust')).toBeInTheDocument();
    expect(screen.getByText('Hero film')).toBeInTheDocument();
    expect(screen.getByText('No clichés')).toBeInTheDocument();
    expect(screen.getByText('Grounded in the rough idea')).toBeInTheDocument();
    expect(screen.getByTestId('brief-risk-flags')).toHaveTextContent('Budget risk');
    expect(screen.getByTestId('brief-meta')).toHaveTextContent('ibm/granite-4-h-small');
    expect(screen.getByTestId('brief-meta')).toHaveTextContent('423 tokens');
  });

  it('shows an honest mocked-response caveat when _meta.mocked is true', async () => {
    generateBrief.mockResolvedValue({
      brief: {
        title: 'T', audience: 'A',
        _meta: { model: 'ibm/granite-13b-instruct-v2', temperature: 0.6, tokens: 200, mocked: true },
      },
      event: { id: 'e1' },
    });

    render(<BriefBuilder />);
    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(screen.getByTestId('brief-meta')).toBeInTheDocument());
    expect(screen.getByTestId('brief-meta')).toHaveTextContent(/mocked response/i);
  });

  it('shows real generation history from past AI brief events', async () => {
    getProvenance.mockResolvedValue({
      events: [
        { id: 'e1', actorType: 'ai', component: 'brief', actorId: 'ibm/granite-4-h-small', metadata: { tokens: 300 }, timestamp: '2026-07-24T02:05:19.993Z' },
        { id: 'e2', actorType: 'human', component: 'treatment', actorId: 'ana' },
        { id: 'e3', actorType: 'ai', component: 'brief', actorId: 'ibm/granite-4-h-small', metadata: { tokens: 250 } },
      ],
      humanContributionPct: 20,
    });

    render(<BriefBuilder />);

    await waitFor(() => expect(screen.getByTestId('brief-history')).toBeInTheDocument());
    // Only the two ai/brief events, not the unrelated human/treatment event.
    expect(screen.getAllByTestId('brief-history-item')).toHaveLength(2);
    expect(screen.getByTestId('brief-history')).toHaveTextContent('300 tokens');
  });

  it('does not render the history panel when there are no past brief generations', async () => {
    getProvenance.mockResolvedValue({ events: [], humanContributionPct: 0 });

    render(<BriefBuilder />);

    await waitFor(() => expect(getProvenance).toHaveBeenCalled());
    expect(screen.queryByTestId('brief-history')).not.toBeInTheDocument();
  });

  it('refreshes the history after a new successful generation', async () => {
    getProvenance
      .mockResolvedValueOnce({ events: [], humanContributionPct: 0 })
      .mockResolvedValueOnce({
        events: [{ id: 'e1', actorType: 'ai', component: 'brief', actorId: 'ibm/granite-4-h-small', metadata: { tokens: 300 } }],
        humanContributionPct: 0,
      });
    generateBrief.mockResolvedValue({ brief: { title: 'T', audience: 'A' }, event: { id: 'e1' } });

    render(<BriefBuilder />);
    await waitFor(() => expect(getProvenance).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('Generate with Granite'));

    await waitFor(() => expect(getProvenance).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('brief-history')).toBeInTheDocument());
  });
});
