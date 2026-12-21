// A card that may not be played carries `data-dimmed`: the light tables (New York, Berlin, Tokyo, Paris by
// day) grey its face by that mark and keep its ink, where fading it to 35 % lost it in the paper
// (styles/looks.css, styles/parlor.css). A playable card carries no mark.

import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { PlayingCard } from '../../src/ui/components/PlayingCard.js';
import type { Card } from '../../src/core/types.js';

const card: Card = { suit: 'hearts', rank: 13, id: 'hearts-13' };

describe('a dimmed card', () => {
  it('is marked for the stylesheets, and a card in play is not', () => {
    const dim = render(<PlayingCard card={card} dimmed />).container.querySelector('[data-card]');
    expect(dim?.hasAttribute('data-dimmed')).toBe(true);
    const lit = render(<PlayingCard card={card} />).container.querySelector('[data-card]');
    expect(lit?.hasAttribute('data-dimmed')).toBe(false);
  });
});
