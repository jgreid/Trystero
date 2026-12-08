// Cross-game leaks (the December 2026 sweep): one game's assumptions showing
// up in another's table. Five Hundred has an auction, but not Bridge's bidding
// systems, so its seats get no "SA card" and Settings offers no system;
// "nil" is a Spades word; Knockout Whist's first blank is a dog's life, not
// out; the kitty and the turned-card discard say "discard", not "call"; and a
// card in the pass or bid-by-discard picker is chosen, not played; and the
// contract panel counts Five Hundred's tricks out of ten, not Bridge's 6 + level
// (and, since, follows misère, Bid Whist's contract names and Pitch's points).

import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App.js';
import { GameTab } from '../../src/ui/components/SettingsModal/GameTab.js';
import { PassPicker } from '../../src/ui/components/PassPicker.js';
import { ContractBoard } from '../../src/ui/components/ContractBoard.js';
import { Sidebar } from '../../src/ui/components/Sidebar.js';
import { DEFAULT_SETTINGS, saveState } from '../../src/ui/data/persistence.js';
import { goalLine, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';
import { seatCardFacts } from '../../src/ui/data/seatCard.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { fallbackMove } from '../../src/core/botMove.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import { knockoutAux } from '../../src/games/knockoutWhist.js';
import { usesBiddingSystems } from '../../src/core/types.js';
import type { Card, CompletedTrick, HandState, MatchState, SeatIndex } from '../../src/core/types.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const noop = () => {};

function input(gameId: GameId, patch: Partial<HandState> = {}, tricks: [number, number, number, number] = [0, 0, 0, 0]): GoalInput {
  const def = GAMES[gameId];
  const hand = { ...dealHand(def, makeMatch(def), mulberry32(7)), ...patch } as HandState;
  return { gameId, def, hand, viewerSeat: 0, playerNames: NAMES, tricksWon: tricks };
}

/** Play a deal forward with legal fallback moves until `stop` holds. */
function playUntil(gameId: GameId, seed: number, stop: (h: HandState) => boolean): { match: MatchState; hand: HandState } {
  const def = GAMES[gameId];
  const match = makeMatch(def);
  let hand = dealHand(def, match, mulberry32(seed));
  for (let guard = 0; guard < 200 && !stop(hand); guard++) {
    const p = hand.phase;
    const seat = (
      p.kind === 'auction' ? p.toCall : p.kind === 'trumpSelection' ? p.toAct : p.kind === 'playing' ? p.currentPlayer : 0
    ) as SeatIndex;
    // An auction's fallback is a pass: open 6♠ so a contract (and a kitty) follows.
    const opening = p.kind === 'auction' && p.calls.length === 0;
    const move = opening ? ({ kind: 'call', seat, call: { kind: 'bid', level: 6, strain: 'spades' } } as const) : fallbackMove(def, hand, seat);
    if (move === null) throw new Error(`no move in ${p.kind}`);
    hand = applyMove(def, hand, move);
  }
  if (!stop(hand)) throw new Error('never reached the state');
  return { match, hand };
}

beforeEach(() => window.localStorage.clear());

describe('bidding systems belong to Bridge, not to every auction', () => {
  it('usesBiddingSystems: Bridge yes, Five Hundred and the auction-less games no', () => {
    expect(usesBiddingSystems(GAMES.bridge)).toBe(true);
    expect(usesBiddingSystems(GAMES.bridgeImps)).toBe(true);
    expect(usesBiddingSystems(GAMES.fiveHundred)).toBe(false);
    expect(usesBiddingSystems(GAMES.spades)).toBe(false);
  });

  it('a Five Hundred table shows no bid cards; a Bridge table does', () => {
    for (const [gameId, expected] of [['fiveHundred', 0], ['bridge', 4]] as const) {
      window.localStorage.clear();
      const def = GAMES[gameId];
      const match = makeMatch(def);
      saveState({
        version: 1,
        settings: { ...DEFAULT_SETTINGS, gameId, seats: ['human', 'tactician', 'tactician', 'tactician'], showBotSpeech: false },
        game: { match, hand: dealHand(def, match, mulberry32(3)) },
      });
      const { unmount } = render(<App />);
      expect(screen.queryAllByRole('button', { name: /bid card/i })).toHaveLength(expected);
      unmount();
    }
  });

  it('Settings offers a partnership system for Bridge only', () => {
    const { unmount } = render(<GameTab gameId="fiveHundred" targetScore={undefined} onChangeGameId={noop} onChangeTargetScore={noop} onChangeBridgeSystem={noop} />);
    expect(screen.queryByRole('combobox', { name: /bidding system/i })).toBeNull();
    unmount();
    render(<GameTab gameId="bridge" targetScore={undefined} onChangeGameId={noop} onChangeTargetScore={noop} onChangeBridgeSystem={noop} />);
    expect(screen.getByRole('combobox', { name: /bidding system/i })).toBeTruthy();
  });
});

describe('the contract panel counts Five Hundred tricks', () => {
  it('8♠ needs 8 of 10 and 3 to set, with no vulnerability line', () => {
    const def = GAMES.fiveHundred;
    const hand: HandState = {
      ...dealHand(def, makeMatch(def), mulberry32(1)),
      contract: { level: 8, strain: 'spades', doubling: 'none', declarer: 1, dummy: 3, noDummy: true },
      phase: { kind: 'playing', currentPlayer: 1, trick: { plays: [], leadSuit: null } },
    } as unknown as HandState;
    render(<ContractBoard state={hand} playerNames={NAMES} viewerSeat={0} def={def} />);
    expect(screen.getByText(/West declares · 8 tricks to make/)).toBeTruthy();
    expect(screen.getByText('/8')).toBeTruthy();
    expect(screen.getByText('/3')).toBeTruthy();
    expect(screen.queryByText(/vulnerable/i)).toBeNull();
  });
});

describe('the contract panel follows each game', () => {
  const playing = { kind: 'playing', currentPlayer: 1, trick: { plays: [], leadSuit: null } };
  it('Five Hundred misère: the declarer takes none, one trick sets it', () => {
    const def = GAMES.fiveHundred;
    const hand = {
      ...dealHand(def, makeMatch(def), mulberry32(1)),
      contract: { level: 8, strain: 'notrump', doubling: 'none', declarer: 1, dummy: 3, noDummy: true, misere: 'closed' },
      phase: playing,
    } as unknown as HandState;
    render(<ContractBoard state={hand} playerNames={NAMES} viewerSeat={0} def={def} />);
    expect(screen.getByText(/West declares · take no tricks/)).toBeTruthy();
    expect(screen.getByText('/1')).toBeTruthy();
    expect(screen.getByText(/take none/i)).toBeTruthy();
  });

  it("Bid Whist: the game's own contract name and books", () => {
    const def = GAMES.bidWhist;
    const contract = { level: 4, strain: 'spades', doubling: 'none', declarer: 1, dummy: 3, noDummy: true } as const;
    const hand = { ...dealHand(def, makeMatch(def), mulberry32(1)), contract, phase: playing } as unknown as HandState;
    render(<ContractBoard state={hand} playerNames={NAMES} viewerSeat={0} def={def} />);
    expect(screen.getByText(def.auction!.contractLabel!(contract as never))).toBeTruthy();
    expect(screen.getByText(/West declares · 9 tricks to make/)).toBeTruthy();
  });

  it('Pitch bids points, not tricks: no trick panel', () => {
    const def = GAMES.pitch;
    const hand = {
      ...dealHand(def, makeMatch(def), mulberry32(1)),
      contract: { level: 3, strain: 'spades', doubling: 'none', declarer: 1, dummy: 3, noDummy: true },
      phase: playing,
    } as unknown as HandState;
    render(<Sidebar def={def} gameId="pitch" hand={hand} match={makeMatch(def)} playerNames={NAMES} viewerSeat={0} className="" />);
    expect(screen.queryByRole('region', { name: 'Contract' })).toBeNull();
  });
});

describe('"nil" is a Spades bid', () => {
  it('a zero bid reads as 0 in Oh Hell, Wizard and Ninety-Nine, and as nil in Spades', () => {
    for (const gameId of ['ohHell', 'wizard', 'ninetyNine'] as const) {
      const g = input(gameId, { bids: [null, 0, null, null] });
      expect(seatStat(g, 1)).toBe('0 of 0');
      expect(seatCardFacts({ def: g.def, hand: g.hand, seat: 1, viewerSeat: 0, playerNames: NAMES, seats: ['human', 'tactician', 'tactician', 'tactician'], scores: [0, 0, 0, 0], tricksWon: [0, 0, 0, 0] }).bid).toBe('Bid 0');
    }
    expect(seatStat(input('spades', { bids: [null, 0, null, null] }), 1)).toBe('0 of nil');
  });
});

describe('a discard is a discard', () => {
  it("Five Hundred's kitty: the declarer is asked to discard", () => {
    const def = GAMES.fiveHundred;
    const { hand } = playUntil('fiveHundred', 7, (h) => h.phase.kind === 'trumpSelection' && h.phase.awaitingDiscard);
    const declarer = hand.phase.kind === 'trumpSelection' ? hand.phase.toAct : 0;
    const g: GoalInput = { gameId: 'fiveHundred', def, hand, viewerSeat: declarer, playerNames: NAMES, tricksWon: [0, 0, 0, 0] };
    expect(goalLine(g).turn).toBe('Your discard');
    const other = ((declarer + 1) % 4) as SeatIndex;
    expect(goalLine({ ...g, viewerSeat: other }).turn).toBe(`${NAMES[declarer]} to discard`);
  });

  it("Euchre: ordering up is still the player's call", () => {
    const { hand } = playUntil('euchre', 5, (h) => h.phase.kind === 'trumpSelection');
    const toAct = hand.phase.kind === 'trumpSelection' ? hand.phase.toAct : 0;
    expect(goalLine({ ...input('euchre'), hand, viewerSeat: toAct }).turn).toBe('Your call');
  });
});

describe("Knockout Whist's dog's life", () => {
  const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` }) as Card;
  const trick = (winner: SeatIndex): CompletedTrick => ({
    winner,
    leadSuit: 'spades',
    trumpSuit: null,
    plays: ([0, 1, 2, 3] as SeatIndex[]).map((s) => ({ seat: s, card: c('spades', 2 + s) })),
  });

  it('a first blank is a dog’s life, a second one is out', () => {
    const def = GAMES.knockoutWhist;
    const hand = { ...dealHand(def, makeMatch(def), mulberry32(1)), completedTricks: [trick(0), trick(2), trick(2)] } as HandState;
    // After this hand: West (1) is on a dog's life, East (3) had used theirs and is out.
    const k = { ...knockoutAux(undefined), out: [false, false, false, true], dog: [false, true, false, false], dogUsed: [false, true, false, true] };
    const match = { ...makeMatch(def), aux: { knockout: k } } as unknown as MatchState;
    const story = handStory({ gameId: 'knockoutWhist', def, hand, viewerSeat: 0, playerNames: NAMES, match });
    expect(story).toBe("East took no tricks and is out; West took no tricks and is on a dog's life.");
    // Without the finalized match the story claims nothing it cannot know.
    expect(handStory({ gameId: 'knockoutWhist', def, hand, viewerSeat: 0, playerNames: NAMES })).toBe('West and East took no tricks.');
  });

  it('the goal bar does not threaten "out" on a hand that may only cost the dog’s life', () => {
    expect(goalLine(input('knockoutWhist')).title).toBe('Take a trick to stay in');
  });
});

describe('picker cards are chosen, not played', () => {
  it('Hearts: "Pass 7♣"; Ninety-Nine: "Bid with 7♣"', () => {
    for (const [gameId, verb, group] of [['hearts', 'Pass', /^Pass 3 cards/], ['ninetyNine', 'Bid with', /^Bid with 3 cards/]] as const) {
      const def = GAMES[gameId];
      const state = dealHand(def, makeMatch(def), mulberry32(2));
      expect(state.phase.kind).toBe('passing');
      const { unmount } = render(<PassPicker def={def} state={state} onCommit={noop} receiverName="West" />);
      const cards = within(screen.getByRole('group', { name: group })).getAllByRole('button', { name: new RegExp(`^${verb} `) });
      expect(cards).toHaveLength(state.hands[0].length);
      expect(within(screen.getByRole('group', { name: group })).queryAllByRole('button', { name: /^Play / })).toHaveLength(0);
      unmount();
    }
  });
});
