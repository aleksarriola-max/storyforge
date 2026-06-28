import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BriefBuilder from './BriefBuilder.jsx';
import { generateBrief } from '../lib/apiClient.js';
import { useProjectStore } from '../store/projectStore.js';

vi.mock('../lib/apiClient.js', () => ({
  generateBrief: vi.fn(),
}));

describe('BriefBuilder', () => {
  beforeEach(() => {
    useProjectStore.setState({ activeProject: { id: 'p1', title: 'Test', brief: null } });
    generateBrief.mockReset();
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
});
