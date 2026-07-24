import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Avatar from './Avatar.jsx';

describe('Avatar', () => {
  it('shows the first letter of a real human actorId, uppercased', () => {
    render(<Avatar actorType="human" actorId="ana" />);
    expect(screen.getByTestId('avatar')).toHaveTextContent('A');
  });

  it('shows "AI" for an ai-authored event regardless of actorId', () => {
    render(<Avatar actorType="ai" actorId="ibm/granite-4-h-small" />);
    expect(screen.getByTestId('avatar')).toHaveTextContent('AI');
  });

  it('falls back to "?" when actorId is missing', () => {
    render(<Avatar actorType="human" actorId={null} />);
    expect(screen.getByTestId('avatar')).toHaveTextContent('?');
  });
});
