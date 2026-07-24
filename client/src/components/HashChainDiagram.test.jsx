import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import HashChainDiagram from './HashChainDiagram.jsx';

const events = [
  { id: 'e1', actorType: 'human', action: 'edit', component: 'brief', entryHash: 'aabbccdd1122' },
  { id: 'e2', actorType: 'ai',    action: 'generate', component: 'brief', entryHash: 'eeff99887766' },
  { id: 'e3', actorType: 'human', action: 'approve', component: 'brief', entryHash: null },
];

describe('HashChainDiagram', () => {
  it('renders one chain-node per event', () => {
    render(<HashChainDiagram events={events} brokenAt={null} />);
    expect(screen.getAllByTestId('chain-node')).toHaveLength(3);
  });

  it('renders n-1 chain links for n events (no link before first node)', () => {
    render(<HashChainDiagram events={events} brokenAt={null} />);
    expect(screen.getAllByTestId('chain-link')).toHaveLength(2);
  });

  it('shows the first 8 chars of entryHash inside each node', () => {
    render(<HashChainDiagram events={events} brokenAt={null} />);
    expect(screen.getByText('aabbccdd')).toBeInTheDocument();
    expect(screen.getByText('eeff9988')).toBeInTheDocument();
  });

  it('shows placeholder dots when entryHash is absent', () => {
    render(<HashChainDiagram events={events} brokenAt={null} />);
    expect(screen.getByText('········')).toBeInTheDocument();
  });

  it('marks the link before the broken event as chain-link-broken', () => {
    render(<HashChainDiagram events={events} brokenAt="e2" />);
    expect(screen.getAllByTestId('chain-link-broken')).toHaveLength(1);
    // Only the link immediately before e2 is broken; the other link is normal
    expect(screen.getAllByTestId('chain-link')).toHaveLength(1);
  });

  it('renders no chain-link-broken when brokenAt is null', () => {
    render(<HashChainDiagram events={events} brokenAt={null} />);
    expect(screen.queryByTestId('chain-link-broken')).toBeNull();
  });

  it('renders nothing when events is empty', () => {
    render(<HashChainDiagram events={[]} brokenAt={null} />);
    expect(screen.queryByTestId('chain-node')).toBeNull();
  });
});
