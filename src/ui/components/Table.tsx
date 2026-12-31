// The four-compass card table.
//
// Compass-positions are computed from `viewerSeat` so the active human is
// always at south during hot-seat play. The TrickArea sits at center; bot
// panels (with their speech bubbles + per-seat bid badges) ring the felt.
//
// Layout lives in theme.css (`.t-felt`, grid areas): three columns at ≥ 768 px,
// a stacked felt below it (North, West + East side by side, a full-width
// trick area, the South strip).
//
// All inputs are server-state-shaped: HandState, scores, trick counts,
// bids, etc. This keeps the component reusable by RemoteApp (driven by
// useRemoteMatch's reconstructed HandState) without coupling to local-mode
// useMatch internals.

import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { seatCardFacts } from '../data/seatCard.js';
import type { GameId } from '../data/gameCatalog.js';
import { seatPositionOf, seatsAround, type SeatPosition } from '../data/seatPosition.js';
import { STRATEGY_META, levelName } from '../data/strategyMeta.js';
import { sortHandForDisplay } from '../data/cardLabels.js';
import { faceDownBack, teamOf } from '../../core/types.js';
import type { Card, CompletedTrick, GameDef, HandState, SeatIndex, SeatTuple } from '../../core/types.js';
import { GAMES } from '../../games/index.js';
import type { SeatPresence } from '../../wire/types.js';
import { BidBadge } from './BidBadge.js';
import { BotPanel, PresenceChip, ScoreTag, StatText } from './BotPanel.js';
import { GoalBar } from './GoalBar.js';
import { tableSounds } from '../data/tableSounds.js';
import { winningSeat } from '../data/playHints.js';
import type { Density } from '../data/persistence.js';
import { goalLine, seatStat, type GoalInput } from '../data/goalLine.js';
import { callLabel, isHoldCall } from '../data/auctionLedger.js';
import { DummyHand } from './DummyHand.js';
import { MiniCard } from './MiniCard.js';
import type { Speech } from './SpeechBubble.js';
import { TrickArea } from './TrickArea.js';

// Suits a seat has shown out of: a memory aid, lazy with the pack map.
const SeatVoids = lazy(() => import('./SeatVoids.js'));
const SeatOrders = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.SeatOrders })));
const SeatCardModal = lazy(() => import('./SeatCardModal.js').then((m) => ({ default: m.SeatCardModal })));

const SEAT_LABEL: Record<SeatPosition, string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
  northwest: 'NW',
  northeast: 'NE',
};

export interface TableProps {
  readonly hand: HandState;
  readonly gameId: GameId;
  /** The game at this table's size, when that is not the catalogue's four (Oh Hell at six). */
  readonly def?: GameDef;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly tricksWon: readonly [number, number, number, number];
  readonly handCounts: readonly [number, number, number, number];
  readonly lastTrick: CompletedTrick | null;
  /** When set, the trick-area renders this trick as held-resolved (V3 1.4s beat). */
  readonly resolvedTrick: CompletedTrick | null;
  /** True while the held-resolved trick is on screen — affects trick-counter math. */
  readonly trickHoldActive: boolean;
  readonly dealer: SeatIndex;
  readonly bids: readonly (number | null)[];
  readonly viewerSeat: SeatIndex;
  readonly seats: readonly [string, string, string, string];
  readonly showAllHands: boolean;
  readonly seatSpeech: readonly (Speech | null)[];
  /** Remote mode: who is behind each seat (see wire `SeatPresence`). Absent locally. */
  readonly presence?: SeatTuple<SeatPresence>;
  /** Bridge: lets the exposed dummy, drawn in its own seat, be played by a declaring viewer. */
  readonly dummyPlay?: DummyPlay;
  /**
   * Bridge: each seat's bid card. `label` is the short system name shown on the
   * seat ("SA"); null hides the button for that seat. `open` shows the card.
   */
  readonly bidCards?: { readonly label: (seat: SeatIndex) => string | null; readonly open: (seat: SeatIndex) => void };
  /**
   * 3.1 redesign decision tray on a wide screen: the bid / call / trump picker drawn in
   * the middle of the felt, where the trick would be (no trick is in play while
   * one is open). Below lg the apps put it in the dock above the hand instead.
   */
  readonly decision?: ReactNode;
  /**
   * 3.1 redesign density: Learn marks the winning card in the trick; Expert keeps the
   * goal bar to its title, pips and turn. Default Play.
   */
  readonly density?: Density;
  /** Memory aids at the seats (suits shown out of, and on a seat's card the cards it has played): at the Beginner level only; never on the scored daily board. */
  readonly aids?: boolean;
  /** The match target (points, or hands for a match of so many boards): the goal bar shows the race near the end. */
  readonly target?: number;
  /** Local play: a bot's record against you ("3 wins, 2 losses"), for its seat card; null for none yet. */
  readonly rivalRecord?: (seat: SeatIndex) => string | null;
  /** The player asked for sound (off by default), and the viewer's seat is theirs to play. */
  readonly turnTick?: boolean;
}

/** What the felt needs to make the dummy playable: the declarer plays it on the dummy's turn. */
export interface DummyPlay {
  readonly def: GameDef;
  /** The table is free for a move (no summary, no held trick, no move in flight). */
  readonly enabled: boolean;
  readonly onPlay: (card: Card) => void;
  /** A local table: a human dummy may follow a bot declarer's cards (never set remotely, where they are not known). */
  readonly peek?: boolean;
}

export function Table({
  hand,
  gameId,
  def: sized,
  playerNames,
  scores,
  tricksWon,
  handCounts,
  lastTrick,
  resolvedTrick,
  trickHoldActive,
  dealer,
  bids,
  viewerSeat,
  seats,
  showAllHands,
  seatSpeech,
  presence,
  dummyPlay,
  bidCards,
  decision,
  density = 'play',
  aids = false,
  target,
  rivalRecord,
  turnTick = false,
}: TableProps) {
  const [openSeat, setOpenSeat] = useState<SeatIndex | null>(null);
  const activeSeat = activeSeatOf(hand);
  // The turn mark: one frame that slides to the seat that is up (play.css
  // `.t-turn`), so the eye is led round the table instead of hunting for the
  // lit seat. At the viewer's own turn it lies along the felt's bottom edge,
  // over the hand, which lights up itself.
  const felt = useRef<HTMLElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  // A decision taller than the room the felt has (the first hand's banner on a short screen, a look with a taller
  // head) pushed the viewer's own strip under the hand: the tray is set a step smaller until the felt holds it
  // (play.css reads --q). Measured after every render, and when the window changes.
  const deciding = decision != null;
  useLayoutEffect(() => {
    const f = felt.current;
    if (!f) return;
    const fit = (): void => {
      f.style.removeProperty('--q');
      const tray = deciding ? f.querySelector('.t-felt-trick .rounded-xl') : null;
      let q = tray ? Number(getComputedStyle(tray).zoom) : 0;
      while (f.scrollHeight > f.clientHeight + 1 && q > 0.72) f.style.setProperty('--q', String((q -= 0.04)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  useLayoutEffect(() => {
    const f = felt.current;
    const m = turn.current;
    if (!f || !m) return;
    const place = (): void => {
      const box = f.getBoundingClientRect();
      const pod = f.querySelector('.t-pod[data-active]')?.getBoundingClientRect();
      // The slip (Take back) stands in the felt's bottom left corner: the viewer's mark starts clear of it
      // (on a laptop in the New York look the two met end to end).
      const slip = f.parentElement?.querySelector('.t-slip')?.getBoundingClientRect();
      const from = Math.max(box.width * 0.3, slip && slip.width > 0 && slip.left < box.left + box.width / 2 && slip.bottom > box.bottom - 40 ? slip.right - box.left + 16 : 0);
      const at = pod
        ? [pod.left - box.left, pod.top - box.top, pod.width, pod.height]
        : activeSeat === viewerSeat
          ? [from, box.height - 5, Math.max(0, box.width * 0.7 - from), 0]
          : null;
      m.style.opacity = at ? '1' : '0';
      if (at) Object.assign(m.style, { left: `${at[0]! - f.clientLeft}px`, top: `${at[1]! - f.clientTop}px`, width: `${at[2]}px`, height: `${at[3]}px` });
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(f);
    return () => ro.disconnect();
  }, [activeSeat, viewerSeat, hand]);
  // Knockout Whist: a seat dealt no cards this hand is out.
  const isOut = (s: SeatIndex): boolean => hand.seatsInPlay !== undefined && !hand.seatsInPlay[s];
  const presenceAt = (seat: SeatIndex) => (presence ? { presence: presence[seat] } : {});
  const def = sized ?? GAMES[gameId];
  // The table's sounds (data/tableSounds.ts), for a player who turned sound on: a card landing, a trick
  // to one side or the other, and the turn coming to them. Fetched only then.
  const heard = useRef<HandState | null>(null);
  useEffect(() => {
    const prev = heard.current;
    heard.current = hand;
    if (!turnTick) return;
    const sounds = tableSounds(prev, hand, { viewerSeat, activeSeat, partnerships: def.partnerships, coop: def.coop !== undefined });
    if (sounds.length > 0) void import('../data/sounds.js').then((m) => m.playAll(sounds));
  }, [turnTick, hand, viewerSeat, activeSeat, def]);
  const hasBidding = def.bidding !== undefined || gameId === 'ninetyNine';
  // Players at the table: the next seat in turn sits on the left, the last on
  // the right, and the rest along the far side (none at a three-player table,
  // whose fourth chair is empty and not drawn).
  const players = def.seatCount ?? 4;
  const around = seatsAround(viewerSeat, players);
  const seatAt = { south: viewerSeat, west: around.west, east: around.east, north: around.far[Math.floor(around.far.length / 2)] ?? (3 as SeatIndex) };
  // Secret bids (Ninety-Nine): shown as hidden rather than "bidding…", and a
  // declared or revealed bid carries its premium.
  // A local hand holds every real bid: mask the secret ones here, as the wire
  // projection does for a remote table (the viewer's own is always shown, and
  // "show all hands" shows everything).
  const secret = (s: SeatIndex) => hand.hiddenBids?.[s] === true && s !== viewerSeat && !showAllHands;
  const bidFlags = (s: SeatIndex) => ({
    ...(secret(s) ? { hidden: true } : {}),
    ...(hand.premium?.seat === s ? { premium: hand.premium.kind } : {}),
    ...(hand.challenges?.some((c) => c.target === s) ? { calls: hand.challenges.filter((c) => c.target === s) } : {}),
  });
  const shownBids = hand.hiddenBids ? bids.map((b, s) => (secret(s as SeatIndex) ? null : b)) : bids;

  // 3.1 redesign: the goal bar's line and each seat's one number come from the same
  // public state, so a seat never repeats what the bar or another seat says.
  const goal: GoalInput = {
    gameId,
    def: def,
    hand,
    viewerSeat,
    playerNames,
    tricksWon,
    hiddenBid: secret,
    aids,
    ...(target !== undefined ? { match: { scores, target } } : {}),
  };
  // During an auction a seat says what it has called, latest call largest, and
  // the seat on turn says so: the whole auction reads off the table.
  const auction = hand.phase.kind === 'auction' ? hand.phase : null;
  // A seat that sits the hand out says so once, on its chip: no figure beside it.
  const statFor = (s: SeatIndex, position: SeatPosition): ReactNode => isOut(s) ? null : (
    <>
      {figureFor(s, position)}
      {aids && s !== viewerSeat && hand.phase.kind === 'playing' && (
        <Suspense fallback={null}>
          <SeatVoids def={def} state={hand} seat={s} />
        </Suspense>
      )}
    </>
  );
  // A co-operative hand in play: a phone's felt has room for the viewer's orders at their seat, not for the seat's name over them.
  const ordersOnly = hand.coop && hand.phase.kind === 'playing' ? ' t-hide-phone' : '';
  const figureFor = (s: SeatIndex, position: SeatPosition): ReactNode =>
    hand.coop ? (
      // Co-operative: a seat says the orders it took and shows the postcard it sent.
      <Suspense fallback={null}>
        <SeatOrders hand={hand} seat={s} tricks={tricksWon[s]} own={s === viewerSeat} />
      </Suspense>
    ) : auction ? (
      <span className="t-seat-calls flex flex-wrap items-baseline gap-x-2 font-semibold" style={{ fontFamily: 'Outfit, sans-serif' }}>
        {auction.calls
          .map((c, at) => ({ ...c, at }))
          .filter((c) => c.seat === s)
          .map((c, i, mine) => {
            // A bid at the number before it answers that bid (Skat's "hold"): the plate says so.
            const l = def.auction?.holds && isHoldCall(auction.calls, c.at) ? { ...callLabel(c.call, def.auction?.bidLabel), text: 'Hold' } : callLabel(c.call, def.auction?.bidLabel);
            const last = i === mine.length - 1;
            return (
              <span
                key={i}
                className={last ? 'text-xl' : 'text-sm'}
                style={{ color: !last || l.kind === 'pass' ? 'var(--t-text-2)' : l.red ? 'var(--t-red)' : 'var(--t-gold-bright)' }}
              >
                {l.text}
              </span>
            );
          })}
      </span>
    ) : hasBidding ? (
      <span className="t-seat-stat">
        <BidBadge bid={shownBids[s] ?? null} tricks={tricksWon[s]} variant={position === 'west' || position === 'east' ? 'compact' : 'wide'} bidding={hand.phase.kind !== 'playing' && hand.completedTricks.length === 0} {...bidFlags(s)} />
      </span>
    ) : sideCounts(seatStat(goal, s)) ? null : (
      <span className="t-seat-stat">
        <StatText text={seatStat(goal, s)} lit={def.lowScoreWins ? false : tricksWon[s] > 0} />
      </span>
    );
  // Partners count tricks together: the goal bar and the score column give the
  // side's count, and a seat's own share of it is not a number anyone plays to.
  const sideCounts = (stat: string) => def.partnerships !== undefined && /^\d+ tricks?$/.test(stat);

  // Bridge: the exposed dummy sits face-up in its own seat once the opening
  // lead is made. A viewer who IS the dummy already has these cards in the fan.
  const dummySeat = hand.phase.kind === 'playing' ? (hand.exposedSeat ?? null) : null;

  // "Show all hands" (local observation/debug aid): reveal the three OPPONENT
  // seats' cards face-up (the viewer's own hand is already the fan below the
  // felt). Only ever true in local mode, where `hand.hands` holds real cards;
  // RemoteApp hard-codes it false and its opponent hands are placeholders.
  //
  // Caveat: in multi-human HOT-SEAT play this defeats handoff concealment —
  // opponent seats stay face-up between turns instead of being hidden until the
  // HandoffOverlay is accepted, so the next human sees everyone's cards. It's an
  // observation aid meant for solo-vs-bots watching; SettingsModal's toggle warns
  // when it's enabled alongside more than one human seat.
  // Pinochle's showing: every seat's meld lies face up by its plate until the
  // first trick is in (the score column keeps the list after that).
  const showing = hand.melds !== undefined && hand.completedTricks.length === 0 && hand.phase.kind === 'playing';
  // A card held face down (Under the Rose) is a card back to everyone else. A local table holds the whole deal,
  // so it is covered here; a friends' table is never sent it. Watching every hand ("show all hands") uncovers it.
  const covered = (seat: SeatIndex): readonly Card[] => {
    const id = showAllHands ? null : hand.faceDown?.[seat];
    return id ? hand.hands[seat].map((c) => (c.id === id ? faceDownBack(seat) : c)) : hand.hands[seat];
  };
  const revealFor = (seat: SeatIndex): readonly Card[] | null =>
    // A hand played face up (Under the Rose): every seat's cards lie open, for everyone, all hand.
    (showAllHands || hand.openHands) && seat !== viewerSeat && seat !== dummySeat ? covered(seat) : showing ? hand.melds![seat].cards : null;

  const cardButton = (seat: SeatIndex): ReactNode => {
    const l = bidCards?.label(seat) ?? null;
    // The card explains calls, so it is offered while calls are being made;
    // afterwards it is a click away on the seat's own card.
    if (!bidCards || l === null || !auction) return null;
    return (
      <button
        type="button"
        onClick={() => bidCards.open(seat)}
        aria-label={`${playerNames[seat] === 'You' ? 'Your' : `${playerNames[seat]}'s`} bid card: ${l}`}
        title="Bid card: what this seat's bids mean"
        className="t-hover-fill rounded-sm border px-1.5 py-0.5 text-xs font-semibold leading-none"
        style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
      >
        {/* Your own is just "Card"; a bot's names its system ("SA card": the bare name read as a call beside the seat's bid). */}
        {l === 'Your' ? 'Card' : `${l} card`}
      </button>
    );
  };

  const contract = hand.contract ?? null;
  const viewerIsDeclarer = contract !== null && contract.declarer === viewerSeat;
  // A human dummy has nothing to decide and follows their bot partner's play:
  // the declarer's cards lie face up in the declarer's own seat, drawn as the
  // dummy is drawn for a declarer. (They used to be a second full hand above
  // the viewer's own, which left the felt a strip.) Local tables only, and
  // never a human declarer's cards; real Bridge shows the dummy nothing.
  const peekSeat =
    dummyPlay?.peek && dummySeat === viewerSeat && contract !== null && !viewerIsDeclarer && seats[contract.declarer] !== 'human' ? contract.declarer : null;
  const dummyAt = (seat: SeatIndex) =>
    seat === peekSeat && dummyPlay !== undefined ? (
      <DummyHand def={dummyPlay.def} state={hand} dummySeat={seat} dummyName={playerNames[seat]} enabled={false} inline={seat === seatAt.north} title="Declarer" note="Your partner plays both hands" />
    ) : dummySeat === seat && seat !== viewerSeat && dummyPlay !== undefined ? (
      <DummyHand
        def={dummyPlay.def}
        state={hand}
        dummySeat={seat}
        dummyName={playerNames[seat]}
        enabled={viewerIsDeclarer && dummyPlay.enabled}
        viewerIsDeclarer={viewerIsDeclarer}
        inline={seat === seatAt.north}
        {...(viewerIsDeclarer ? { onPlay: dummyPlay.onPlay } : {})}
      />
    ) : null;

  // The dummy's four suit rows are taller than the felt's fixed middle row:
  // at a side seat they ran over the seat's trick count and out of the panel
  // (smoke test 2026-12-08), so that row grows to hold them.
  const sideDummy = dummySeat !== null && dummySeat !== viewerSeat && (dummySeat === seatAt.west || dummySeat === seatAt.east);

  // "Trick N / total" — V3 parity. During the hold, show
  // the trick that's still on screen (don't preview the next one); during
  // play, show the in-progress trick number. Max across seats, not seat 0's
  // count: the engine removes a card from the hand the moment it's played, so
  // once seat 0 has played into the OPEN trick its count is one short and the
  // denominator would flicker (worst case "trick 12 / 12" on the final trick of
  // a 13-trick hand). A seat that hasn't played to the open trick still holds
  // one card per remaining trick, open trick included.
  const pairs = def.partnerships;
  const trickCounter = ((): string | null => {
    if (hand.phase.kind !== 'playing' && hand.phase.kind !== 'scoring') return null;
    const total = Math.max(...handCounts) + hand.completedTricks.length;
    if (total === 0) return null;
    const shown =
      trickHoldActive || hand.phase.kind === 'scoring'
        ? hand.completedTricks.length
        : Math.min(hand.completedTricks.length + 1, total);
    return `trick ${shown} / ${total}`;
  })();

  return (
    <>
    <GoalBar
      line={goalLine(goal)}
      trick={trickCounter}
      compact={density === 'expert'}
      won={hand.completedTricks.map((t) => (pairs ? teamOf(pairs, t.winner) === teamOf(pairs, viewerSeat) : t.winner === viewerSeat))}
      sides={pairs !== undefined}
      tricks={Math.max(...handCounts) + hand.completedTricks.length}
    />
    <section
      ref={felt}
      className={`t-felt relative${decision != null ? ' t-felt-deciding' : ''}${auction ? ' t-felt-auction' : ''}${hand.coop ? ' t-felt-coop' : ''}${sideDummy ? ' t-felt-side-dummy' : ''}`}
      style={{
        background:
          'radial-gradient(circle at 50% 35%, var(--t-felt-1), var(--t-felt-2) 60%, var(--t-felt-3) 100%)',
        border: '1px solid var(--t-felt-border)',
        borderRadius: 8,
        boxShadow: 'inset 0 0 60px var(--t-felt-shadow)',
      }}
    >
      <div ref={turn} className="t-turn" aria-hidden="true" style={{ position: 'absolute', boxSizing: 'border-box', opacity: 0, pointerEvents: 'none' }} />
      <div className="t-felt-north min-w-0" data-n={around.far.length}>
        {around.far.map((s) => {
          const position = seatPositionOf(s, viewerSeat, players);
          return (
            <SeatSlot
              key={s}
              seat={s}
              playerNames={playerNames}
              scores={scores}
              activeSeat={activeSeat}
              dealer={dealer}
              strategyId={seats[s] ?? seats[1]}
              position={position}
              speech={seatSpeech[s] ?? null}
              revealCards={revealFor(s)}
              {...(hand.openHands ? { openHand: true } : {})}
              {...presenceAt(s)}
              out={isOut(s)}
              exposed={dummyAt(s)}
              cardButton={cardButton(s)}
              onOpen={() => setOpenSeat(s)}
              stat={statFor(s, position)}
            />
          );
        })}
      </div>

      <div className="t-felt-west flex min-h-0 min-w-0 flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.west}
          playerNames={playerNames}
          scores={scores}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.west] ?? seats[1]}
          position="west"
          speech={seatSpeech[seatAt.west] ?? null}
          revealCards={revealFor(seatAt.west)}
          {...(hand.openHands ? { openHand: true } : {})}
          {...presenceAt(seatAt.west)}
          out={isOut(seatAt.west)}
          exposed={dummyAt(seatAt.west)}
          cardButton={cardButton(seatAt.west)}
          onOpen={() => setOpenSeat(seatAt.west)}
          stat={statFor(seatAt.west, 'west')}
        />
      </div>

      <div className="t-felt-trick min-w-0">
        {decision != null ? (
          <div className="flex h-full items-center justify-center">{decision}</div>
        ) : (
        <TrickArea
          trick={hand.phase.kind === 'playing' ? hand.phase.trick : { leadSuit: null, plays: [] }}
          trumpSuit={hand.trump.suit}
          lastTrick={lastTrick}
          resolved={resolvedTrick}
          playerNames={playerNames}
          viewerSeat={viewerSeat}
          players={players}
          {...(density === 'learn' && dummyPlay ? { winning: winningSeat(dummyPlay.def, hand) } : {})}
        />
        )}
      </div>

      <div className="t-felt-east flex min-h-0 min-w-0 flex-col items-stretch gap-1">
        <SeatSlot
          seat={seatAt.east}
          playerNames={playerNames}
          scores={scores}
          activeSeat={activeSeat}
          dealer={dealer}
          strategyId={seats[seatAt.east] ?? seats[1]}
          position="east"
          speech={seatSpeech[seatAt.east] ?? null}
          revealCards={revealFor(seatAt.east)}
          {...(hand.openHands ? { openHand: true } : {})}
          {...presenceAt(seatAt.east)}
          out={isOut(seatAt.east)}
          exposed={dummyAt(seatAt.east)}
          cardButton={cardButton(seatAt.east)}
          onOpen={() => setOpenSeat(seatAt.east)}
          stat={statFor(seatAt.east, 'east')}
        />
      </div>

      {/* On a phone the goal bar already says how the viewer is doing, so the
          strip is dropped unless it holds a control (a bid-card button), a
          spectator's presence chip, or a co-operative game's orders (the
          viewer's own orders are read nowhere else): the trick area must
          clear the docked fan. */}
      <div
        className={`t-felt-south flex flex-wrap items-baseline justify-center gap-2${
          cardButton(seatAt.south) === null && presence === undefined && !(hand.coop && hand.phase.kind === 'playing') ? ' t-hide-phone' : ''
        }`}
      >
        <span
          className={`t-seat-chip text-xs font-semibold uppercase leading-none${ordersOnly}`}
          data-seat={SEAT_LABEL.south}
          style={{
            color: 'var(--t-gold-bright)',
            background: 'var(--t-border-soft)',
            border: '1px solid rgba(201,169,97,0.45)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.08em',
            padding: '2px 5px',
          }}
        >
          {SEAT_LABEL.south}
        </span>
        <span
          className={`text-xl italic leading-none${ordersOnly}`}
          style={{
            color: activeSeat === seatAt.south ? 'var(--t-gold-bright)' : 'var(--t-text)',
            fontFamily: 'Cormorant Garamond, serif',
          }}
        >
          {playerNames[seatAt.south]}
        </span>
        {dealer === seatAt.south && (
          <span
            className={`text-xs font-semibold uppercase tracking-widest${ordersOnly}`}
            style={{ color: 'var(--t-text-muted)' }}
          >
            D
          </span>
        )}
        {cardButton(seatAt.south)}
        {/* A spectator's south seat is somebody else's: show its presence too. */}
        {presence !== undefined && <PresenceChip presence={presence[seatAt.south]} />}
        {statFor(seatAt.south, 'south')}
        {/* Drawn only by the looks that keep the match score at the seats (looks.css). */}
        <ScoreTag score={scores[seatAt.south]} />
      </div>
    </section>
    {openSeat !== null && (
      <Suspense fallback={null}>
        <SeatCardModal
          facts={seatCardFacts({
            def: def,
            hand,
            seat: openSeat,
            viewerSeat,
            playerNames,
            seats,
            scores,
            tricksWon,
            bidHidden: secret(openSeat),
            ...(rivalRecord ? { record: rivalRecord(openSeat) } : {}),
          })}
          onClose={() => setOpenSeat(null)}
          aids={aids}
          {...(bidCards && bidCards.label(openSeat) !== null
            ? {
                onBidCard: () => {
                  const s = openSeat;
                  setOpenSeat(null);
                  bidCards.open(s);
                },
              }
            : {})}
        />
      </Suspense>
    )}
    </>
  );
}

function SeatSlot({
  seat,
  playerNames,
  scores,
  activeSeat,
  dealer,
  strategyId,
  position,
  speech,
  revealCards,
  revealWord = 'hand',
  openHand = false,
  presence,
  out,
  exposed,
  cardButton,
  stat,
  onOpen,
}: {
  readonly onOpen?: () => void;
  readonly cardButton?: ReactNode;
  readonly stat?: ReactNode;
  readonly out?: boolean;
  /** Bridge: the face-up dummy, drawn inside this seat's panel. */
  readonly exposed?: ReactNode;
  readonly seat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly scores: readonly [number, number, number, number];
  readonly activeSeat: SeatIndex | null;
  readonly dealer: SeatIndex;
  readonly strategyId: string;
  readonly position: SeatPosition;
  readonly speech: Speech | null;
  /** "Show all hands": this seat's cards to reveal face-up, or null when off. */
  readonly revealCards: readonly Card[] | null;
  /** What the revealed cards are: the whole hand, or the meld a Pinochle seat shows. */
  readonly revealWord?: 'hand' | 'meld';
  /** The cards are this seat's hand in a game played face up: they are read all hand, so drawn larger. */
  readonly openHand?: boolean;
  readonly presence?: SeatPresence;
}) {
  const meta = STRATEGY_META[strategyId];
  return (
    <>
      <BotPanel
        name={playerNames[seat]}
        score={scores[seat]}
        isActive={activeSeat === seat}
        isDealer={dealer === seat}
        seatLabel={SEAT_LABEL[position]}
        {...(meta && strategyId !== 'human' ? { strategyShort: `${levelName(strategyId, strategyId === 'strategist' ? 'strategist' : 'forecaster')} bot: ${meta.description}` } : {})}
        {...(stat ? { stat } : {})}
        position={position}
        speech={speech}
        {...(presence !== undefined ? { presence } : {})}
        {...(out ? { out } : {})}
        {...(exposed ? { exposed } : {})}
        {...(cardButton ? { cardButton } : {})}
        {...(onOpen ? { onOpen } : {})}
      />
      {revealCards !== null && revealCards.length > 0 && (
        <div
          className={`mt-1 flex flex-wrap justify-center pl-2${openHand ? ' t-open-hand' : ''}`}
          role="group"
          aria-label={`${playerNames[seat]}'s ${revealWord}${openHand ? '' : ' (revealed)'}: ${revealCards.length} cards`}
        >
          {sortHandForDisplay(revealCards, revealWord === 'meld').map((card) => (
            <MiniCard key={card.id} card={card} />
          ))}
        </div>
      )}
    </>
  );
}

/** Seat currently acting (bidder or playing-player), or null in non-active phases. */
function activeSeatOf(state: HandState): SeatIndex | null {
  if (state.phase.kind === 'bidding') return state.phase.bidder;
  if (state.phase.kind === 'auction') return state.phase.toCall;
  if (state.phase.kind === 'trumpSelection' || state.phase.kind === 'briefing') return state.phase.toAct;
  if (state.phase.kind === 'playing') return state.phase.currentPlayer;
  return null;
}
