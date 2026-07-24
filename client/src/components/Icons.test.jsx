import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  IconCheck, IconX, IconWarning, IconLock, IconHome, IconBrief, IconProvenance, IconVerify, IconLogo,
} from './Icons.jsx';

const icons = { IconCheck, IconX, IconWarning, IconLock, IconHome, IconBrief, IconProvenance, IconVerify, IconLogo };

describe('Icons', () => {
  for (const [name, Icon] of Object.entries(icons)) {
    it(`${name} renders a single svg element`, () => {
      const { container } = render(<Icon data-testid={name} />);
      const svg = container.querySelector('svg');
      expect(svg).toBeInTheDocument();
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    });
  }
});
