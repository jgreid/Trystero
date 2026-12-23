// The two Claude-powered switches on the Bots tab, both off by default. Each
// sends facts about play to a server, which playing alone otherwise never
// does, so each says what is sent (docs/PRIVACY.md has the long form). A chunk
// of its own: the words are not small and the Settings chunk is at its budget.

import { Toggle } from './primitives.js';

export interface ClaudeSwitchesProps {
  readonly regulars: boolean;
  readonly seat: boolean;
  readonly onRegulars: (v: boolean) => void;
  readonly onSeat: (v: boolean) => void;
}

export default function ClaudeSwitches({ regulars, seat, onRegulars, onSeat }: ClaudeSwitchesProps) {
  return (
    <>
      <Toggle
        label="Regulars who remember you"
        hint="Hearts and Spades. When a match ends, its scores and hands are sent to Claude, an AI model, so a regular can have the last word and keep a few notes about your play. The notes stay in this browser; a seat's card shows them and lets you forget them."
        value={regulars}
        onChange={onRegulars}
      />
      <Toggle
        label="Seat Claude at Hearts"
        hint="A novelty. Claude, an AI model, chooses the cards of the player on your left; that seat's hand and the cards played are sent to it each turn. It plays slower than a bot."
        value={seat}
        onChange={onSeat}
      />
    </>
  );
}
