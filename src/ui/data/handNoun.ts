// What a deal is called: a "board" at Bridge (the duplicate word, and the
// thing vulnerability is numbered by), a "hand" everywhere else. A match that
// counts hands (Duplicate Bridge (IMPs), Oh Hell, Wizard) reads "board 3 of 16" or
// "hand 3 of 19" accordingly.

import type { GameDef } from '../../core/types.js';

export const handNoun = (def: GameDef): 'board' | 'hand' => (def.vulnerabilityForBoard ? 'board' : 'hand');
