// Speech bus. Owns the per-seat speech-bubble state and the onBotMove
// callback that maps engine moves to chatter lines. Extracted from App.tsx
// so the trigger logic is unit-testable in isolation and so the local-mode
// useMatch + remote-mode useRemoteMatch can both feed it.
//
// The bus only fires when `enabled` is true (settings.showBotSpeech) — the
// guard lives here so callers don't need to short-circuit at every site.

import { useCallback, useState } from 'react';
import type { HandState, Move, SeatIndex } from '../../core/types.js';
import { pickBotSpeech, type SpeechEvent } from '../data/botLines.js';
import type { SeatStrategyId } from '../data/persistence.js';
import type { Speech } from '../components/SpeechBubble.js';

export interface UseSpeechBusOptions {
  readonly enabled: boolean;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly gameId: string;
}

export interface BotMoveEvent {
  readonly seat: SeatIndex;
  readonly strategyId: string;
  readonly move: Move;
  readonly prevHand: HandState;
  readonly nextHand: HandState;
}

export interface UseSpeechBusResult {
  readonly seatSpeech: readonly (Speech | null)[];
  readonly onBotMove: (event: BotMoveEvent) => void;
  /** Say a line at a seat for `ttl` ms, whatever `enabled` says (a regular's greeting); chatter does not talk over it. */
  readonly say: (seat: SeatIndex, text: string, ttl: number) => void;
}

export function useSpeechBus({
  enabled,
  seats,
  gameId,
}: UseSpeechBusOptions): UseSpeechBusResult {
  const [seatSpeech, setSeatSpeech] = useState<readonly (Speech | null)[]>([
    null,
    null,
    null,
    null,
  ]);

  const setSpeechFor = useCallback((seat: SeatIndex, text: string) => {
    setSeatSpeech((prev) => {
      // A line given its own time (a greeting) is heard out.
      const held = prev[seat];
      if (held && held.ttl !== undefined && Date.now() - held.at < held.ttl) return prev;
      const next = [...prev] as (Speech | null)[];
      next[seat] = { text, at: Date.now() };
      return next;
    });
  }, []);

  const say = useCallback((seat: SeatIndex, text: string, ttl: number) => {
    setSeatSpeech((prev) => {
      const next = [...prev] as (Speech | null)[];
      next[seat] = { text, at: Date.now(), ttl };
      return next;
    });
  }, []);

  const onBotMove = useCallback(
    ({ seat, strategyId, move, prevHand, nextHand }: BotMoveEvent) => {
      if (!enabled) return;
      const sid = strategyId as SeatStrategyId;
      // Order matters: when a play closes the trick, the trickWon event
      // for the winner takes precedence by firing last.
      if (move.kind === 'bid') {
        const line = pickBotSpeech(sid, 'bid', { bid: move.bid });
        if (line) setSpeechFor(seat, line);
        return;
      }
      if (move.kind === 'passSelect') {
        // Ninety-Nine's discard is a secret bid, not a Hearts pass: no chatter.
        // Nor is a card turned face down (Under the Rose).
        if (prevHand.phase.kind === 'passing' && (prevHand.phase.pass.direction === 'discard' || prevHand.phase.pass.direction === 'hide')) return;
        const line = pickBotSpeech(sid, 'pass');
        if (line) setSpeechFor(seat, line);
        return;
      }
      if (move.kind === 'call' || move.kind === 'trumpCall' || move.kind === 'claim' || move.kind === 'signal' || move.kind === 'challenge') {
        // Auction and trump-selection calls get no bot chatter in v1 (cosmetic; can add lines later).
        return;
      }
      // move.kind === 'play'
      let event: SpeechEvent = 'play';
      if (move.card.suit === 'wizard') event = 'wizardPlay';
      else if (move.card.suit === 'jester') event = 'jesterPlay';
      else if (move.card.suit === 'spades' && move.card.rank === 12 && gameId === 'hearts')
        event = 'queenDrop';
      const playLine = pickBotSpeech(sid, event);
      if (playLine) setSpeechFor(seat, playLine);

      // Trick won?
      if (nextHand.completedTricks.length > prevHand.completedTricks.length) {
        const trick = nextHand.completedTricks.at(-1);
        if (!trick) return;
        const winner = trick.winner;
        const winnerStrategy = seats[winner];
        if (winnerStrategy === 'human') return;
        const wonLine = pickBotSpeech(winnerStrategy, 'trickWon');
        if (wonLine) setSpeechFor(winner, wonLine);
      }
    },
    [enabled, seats, gameId, setSpeechFor],
  );

  return { seatSpeech, onBotMove, say };
}
