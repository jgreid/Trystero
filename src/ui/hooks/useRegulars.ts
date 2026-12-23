// Claude-powered regulars at a local table (data/regularsTalk.ts does the
// work; this hook says when). Three moments, all off unless the player turned
// the feature on in Settings → Bots:
//
//   - sitting down: a regular who left a greeting after the last match says
//     it, once, from storage (no network);
//   - the match ends: one request describes the match, and the regular who
//     had most to do with it has the last word and rewrites its notebook;
//   - the Claude seat's turn to play a card (Hearts): a second opinion on the
//     card its bot chose.
//
// The data module, with the prompts' shared shapes behind it, is imported
// only when one of those moments comes, so a player who never turns the
// feature on downloads none of it.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameDef, HandState, Move, SeatIndex } from '../../core/types.js';
import { CLAUDE_SEAT_NAME, isClaudeSeatGame } from '../../wire/claudeSeat.js';
import { feedbackEndpoint } from '../data/feedback.js';
import type { HandLogEntry } from './useMatch.js';

/** The name the Claude seat sits under, and the games that can seat it. */
export const CLAUDE_NAME = CLAUDE_SEAT_NAME;
export const seatsClaude = (gameId: string): boolean => isClaudeSeatGame(gameId);

const talk = () => import('../data/regularsTalk.js');

export interface LastWord {
  readonly name: string;
  readonly text: string;
}

export interface UseRegularsOptions {
  /** The player turned the regulars on, and this table is one they can speak at (one person, not a lesson, not a seeded replay). */
  readonly enabled: boolean;
  /** The seat Claude plays, or null. */
  readonly claudeSeat: SeatIndex | null;
  /** The Worker's address ('' for none). */
  readonly lobby: string;
  readonly def: GameDef;
  readonly gameId: string;
  readonly hand: HandState;
  readonly log: readonly HandLogEntry[];
  readonly dealSeed: number | null | undefined;
  readonly gameOver: boolean;
  readonly scores: readonly number[];
  readonly winners: readonly number[] | null;
  readonly target: number;
  readonly playerNames: readonly string[];
  readonly seats: readonly string[];
  readonly viewerSeat: SeatIndex;
  /** The player's record against a regular at this game with this match counted. */
  readonly recordWith: (name: string) => { readonly wins: number; readonly losses: number; readonly ties: number };
  readonly say: (seat: SeatIndex, text: string, ttl: number) => void;
}

export interface UseRegularsResult {
  /** The regular's last word on the finished match, once it arrives. */
  readonly lastWord: LastWord | null;
  /** For useMatch: the Claude seat's second opinion on a card. */
  readonly secondOpinion: (seat: SeatIndex, hand: HandState, move: Move) => Promise<Move | null> | null;
}

export function useRegulars(o: UseRegularsOptions): UseRegularsResult {
  const [lastWord, setLastWord] = useState<LastWord | null>(null);
  const latest = useRef(o);
  latest.current = o;
  const lines = useRef(new Map<number, string>());
  const greeted = useRef<number | null | undefined | 'nobody'>('nobody');

  const { enabled, hand, gameOver, dealSeed } = o;
  const firstHand = o.log.length === 0;
  const scoring = hand.phase.kind === 'scoring';
  const untouched = firstHand && !scoring && hand.completedTricks.length === 0;

  // A new match: yesterday's lines and last word are done with, and a regular may greet the player.
  useEffect(() => {
    if (!untouched) return;
    lines.current = new Map();
    setLastWord(null);
    if (!enabled || greeted.current === dealSeed) return;
    greeted.current = dealSeed;
    let live = true;
    void talk().then((m) => {
      if (!live) return;
      const { playerNames, seats, viewerSeat, say } = latest.current;
      const greeting = m.takeGreeting(playerNames.map((name, seat) => (seat !== viewerSeat && seats[seat] !== 'human' ? name : null)));
      if (greeting !== null) say(greeting.seat as SeatIndex, greeting.text, m.GREETING_MS);
    });
    return () => {
      live = false;
    };
  }, [untouched, enabled, dealSeed]);

  // Each finished hand is put into a line while its tricks are still on the table.
  useEffect(() => {
    if (!enabled || !scoring) return;
    let live = true;
    void talk().then((m) => {
      if (!live) return;
      const { def, playerNames, viewerSeat } = latest.current;
      const line = m.handLine(def, hand, playerNames, viewerSeat);
      if (line !== null) lines.current.set(hand.handNumber, line);
    });
    return () => {
      live = false;
    };
  }, [enabled, scoring, hand]);

  // The match is over: ask the regular who had most to do with it, once.
  useEffect(() => {
    if (!enabled || !gameOver || !scoring) return;
    let live = true;
    void talk().then(async (m) => {
      const { def, gameId, log, playerNames, seats, viewerSeat, scores, winners, lobby, recordWith } = latest.current;
      const endpoint = m.regularsEndpoint(feedbackEndpoint(lobby), 'match');
      if (endpoint === null || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      const hands: string[] = [];
      for (const entry of log) {
        const line = lines.current.get(entry.handNumber) ?? m.scoreLine(entry.handNumber, entry.handScores, playerNames, viewerSeat);
        if (line !== null) hands.push(line);
      }
      const final = m.handLine(def, hand, playerNames, viewerSeat);
      if (final !== null) hands.push(final);
      const ask = m.matchRequest({ def, gameId, playerNames, seats, scores, winners, hands, record: recordWith });
      if (ask === null || !m.firstAsk(`${gameId}:${dealSeed ?? ''}:${hand.handNumber}:${scores.join(',')}`)) return;
      const reply = await m.askRegular(endpoint, ask.request);
      if (reply === null) return;
      // The notebook is kept whether or not the player is still looking at the result.
      m.keepReply(ask.request.regular, reply, ask.request.day);
      if (live) setLastWord({ name: ask.request.regular, text: reply.closing });
    });
    return () => {
      live = false;
    };
  }, [enabled, gameOver, scoring, hand, dealSeed]);

  // One request a turn: the turn driver may ask again for the same hand (a re-render), and gets the same answer.
  const asked = useRef(new WeakMap<HandState, Promise<Move | null>>());
  const secondOpinion = useCallback((seat: SeatIndex, state: HandState, move: Move): Promise<Move | null> | null => {
    const { claudeSeat, lobby } = latest.current;
    if (claudeSeat === null || seat !== claudeSeat || move.kind !== 'play' || state.phase.kind !== 'playing' || lobby === '') return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const known = asked.current.get(state);
    if (known) return known;
    const answer = talk().then(async (m): Promise<Move | null> => {
      const { def, scores, target } = latest.current;
      const endpoint = m.regularsEndpoint(feedbackEndpoint(lobby), 'move');
      const request = m.seatRequest(def, state, seat, scores, target);
      if (endpoint === null || request === null) return null;
      const card = await m.askSeat(endpoint, request);
      return card === null ? null : { ...move, card };
    });
    asked.current.set(state, answer);
    return answer;
  }, []);

  return { lastWord, secondOpinion };
}
