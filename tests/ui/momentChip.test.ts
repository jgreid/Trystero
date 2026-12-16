// The goal bar's chip ("Bid made", "They made it") is one line at every width.
// On a desktop the rule used to live only in the phone block of play.css, so
// beside a long sentence (Euchre: "Mouffette's side made trump · euchre them
// with 3") the chip broke into three lines over the trick bar. The layout is
// CSS, which jsdom does not lay out: this checks the rule stands outside every
// width or container query.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/ui/styles/play.css', import.meta.url), 'utf8');

describe('the goal bar chip', () => {
  it('does not wrap, whatever the width', () => {
    const rule = css.indexOf('.t-moment { white-space: nowrap; }');
    const firstQuery = css.search(/@(media|container)\b/);
    expect(rule).toBeGreaterThan(-1);
    expect(rule).toBeLessThan(firstQuery);
  });
});
