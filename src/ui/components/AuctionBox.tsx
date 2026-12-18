// Human auction UI (Bridge, Five Hundred). A level×strain grid plus Pass /
// Double / Redouble, laid out from the game's own calls (`AuctionProtocol.calls`,
// Bridge's 1♣–7NT by default) and every control gated on the protocol's legal
// set (modules/auction.protocolLegalCalls), so the affordance matches what
// applyMove accepts. Shows the standing contract so the bidder knows what
// they're raising over, and, while a call is hovered or focused, what it would
// mean: under the player's own Bridge system (bridgeExplain.describeCall, the
// same words the auction ledger shows), or the game's own `describeBid`.

import { createPortal } from 'react-dom';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { useMemo, useState } from 'react';
import type { BiddingAgreements, Call, GameDef, HandState, Level, SeatIndex, StandardSuit, Strain } from '../../core/types.js';
import { useCallExplainer } from '../hooks/useCallExplainer.js';
import { auctionPairs, teamOf } from '../../core/types.js';
import { legalCalls, protocolLegalCalls, STRAIN_ORDER } from '../../modules/auction.js';
import { SUIT_COLOR } from '../data/cardLabels.js';
import { bidName, isHoldCall } from '../data/auctionLedger.js';

const STRAINS: readonly { readonly strain: Strain; readonly glyph: string }[] = [
  { strain: 'clubs', glyph: '♣' },
  { strain: 'diamonds', glyph: '♦' },
  { strain: 'hearts', glyph: '♥' },
  { strain: 'spades', glyph: '♠' },
  { strain: 'notrump', glyph: 'NT' },
];
const BRIDGE_LEVELS: readonly Level[] = [1, 2, 3, 4, 5, 6, 7];
/** Rows of bids a small screen shows before "Higher bids". */
const PHONE_ROWS = 3;
const ALL_CALL_KINDS = new Set<Call['kind']>(['pass', 'double', 'redouble']);
const STRAIN_WORD: Record<Strain, string> = {
  clubs: 'clubs', diamonds: 'diamonds', hearts: 'hearts', spades: 'spades', notrump: 'no-trump',
};

const SEAT_LETTER_4 = ['S', 'W', 'N', 'E'] as const;
/** At a table of three the chairs are the viewer's, the left and the right. */
const SEAT_LETTER_3 = ['S', 'W', 'E'] as const;
type BidLabel = (call: Extract<Call, { kind: 'bid' }>) => string;
const callText = (c: Call, bidLabel?: BidLabel): string =>
  c.kind === 'pass'
    ? // "P" is Bridge's shorthand; an auction in numbers (Rook, Skat, Pinochle) says the word.
      bidLabel ? 'pass' : 'P'
    : c.kind === 'double'
      ? 'X'
      : c.kind === 'redouble'
        ? 'XX'
        : c.misere
          ? bidName(c)
          : bidLabel
            ? bidLabel(c)
          : `${c.level}${STRAINS.find((s) => s.strain === c.strain)!.glyph}`;
const strainColorOr = (c: Extract<Call, { kind: 'bid' }>): string =>
  c.strain === 'notrump' ? 'var(--t-gold-bright)' : SUIT_COLOR[c.strain as StandardSuit];
const callKey = (c: Call): string =>
  c.kind === 'bid' ? (c.misere ? `misere-${c.misere}` : `bid-${c.level}-${c.strain}${c.direction ? `-${c.direction}` : ''}`) : c.kind;
const glyphFor = (strain: Strain): string => STRAINS.find((s) => s.strain === strain)!.glyph;
// Four-color glyphs so ♠ and ♣ never blur together on the small buttons; NT
// keeps the panel's gold accent since it has no suit hue.
const strainColor = (strain: Strain): string =>
  strain === 'notrump' ? 'var(--t-gold-bright)' : SUIT_COLOR[strain as StandardSuit];

interface AuctionBoxProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly onCall: (call: Call) => void;
  readonly label?: string | undefined;
  /** The partnerships' bidding systems, for "this call would mean …". Absent: Standard American. */
  readonly agreements?: BiddingAgreements;
  /**
   * Tap, then confirm (the card-play setting, on by default on a touch
   * screen): the first tap on a call says what it would mean, a second tap on
   * the same call makes it. A finger has nothing to point with, so without
   * this a phone never saw the meanings at all.
   */
  readonly confirm?: boolean;
}

/** A raised call's meaning on a phone or an upright tablet: over the header, taking no room from the table. */
const ARMED_NOTICE = {
  position: 'fixed', zIndex: 60, top: 'calc(env(safe-area-inset-top, 0px) + 6px)', left: 8, right: 8, maxWidth: 'none', minHeight: 0,
  padding: '10px 12px', borderRadius: 6, border: '2px solid var(--t-gold)', background: 'var(--t-modal-bg)', color: 'var(--t-text)',
  fontFamily: 'Outfit, sans-serif', fontSize: '1rem', lineHeight: 1.3, boxShadow: '0 6px 18px rgba(0,0,0,0.5)',
} as const;

/** How many of a long ladder's bids show at once. */
const LADDER_SHOWN = 5;
const STEP_STYLE = { background: 'transparent', color: 'var(--t-text-2)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums', minWidth: 32 } as const;

export function AuctionBox({ def, state, seat, onCall, label, agreements, confirm = false }: AuctionBoxProps) {
  const phase = state.phase.kind === 'auction' ? state.phase : null;
  const [pointed, setPreview] = useState<Call | null>(null);
  /** The call a first tap raised (tap, then confirm). */
  const [armed, setArmed] = useState<Call | null>(null);
  const preview = pointed ?? armed;
  const wide = useMediaQuery('(min-width: 1024px)');
  // Below lg (a phone, an upright tablet) the picker rides in the dock over
  // the felt: it shows the three lowest rows with a bid still open, and the
  // rest behind "Higher bids", so the seats stay in view (smoke test 2026-12-08).
  const [higher, setHigher] = useState(false);
  /** Where the ladder's window starts, counted in bids still open (see `ladder`). */
  const [step, setStep] = useState(0);
  const SEAT_LETTER = def.seatCount === 3 ? SEAT_LETTER_3 : SEAT_LETTER_4;
  const ownHand = state.hands[seat];
  const describeBid = useMemo(() => {
    const d = def.auction?.describeBid;
    return d ? (call: Extract<Call, { kind: 'bid' }>, mine = false) => d(call, mine ? ownHand : undefined) : undefined;
  }, [def.auction, ownHand]);
  // A game whose bids name no suit (Pitch) prints them its own way, in one row.
  const bidLabel = def.auction?.bidLabel;
  // The Bridge explainer is a lazy chunk: only Bridge asks for it.
  const describeCall = useCallExplainer(!describeBid);
  const previewMeaning = useMemo(() => {
    if (!phase || preview === null) return null;
    if (describeBid) return { text: preview.kind === 'bid' ? describeBid(preview, true) : '', alert: false };
    if (!describeCall) return null;
    const calls = [...phase.calls, { seat, call: preview }];
    return describeCall(calls, calls.length - 1, agreements, def.partnerships);
  }, [describeBid, describeCall, phase, preview, seat, agreements, def.partnerships]);
  // What the most recent bid or double showed, under its side's system.
  const lastMeaning = useMemo(() => {
    if (!phase) return null;
    let i = phase.calls.length - 1;
    while (i >= 0 && phase.calls[i]!.call.kind === 'pass') i--;
    if (i < 0) return null;
    const c = phase.calls[i]!;
    const text = describeBid ? (c.call.kind === 'bid' ? describeBid(c.call) : '') : describeCall?.(phase.calls, i, agreements, def.partnerships).text ?? '';
    return text ? `${SEAT_LETTER[c.seat]} ${callText(c.call, bidLabel)}: ${text}` : null;
  }, [describeBid, describeCall, phase, agreements, def.partnerships, bidLabel, SEAT_LETTER]);
  // The grid and the bare calls, from the game's own call list.
  const layout = useMemo(() => {
    const universe = def.auction?.calls;
    if (!universe) return { levels: BRIDGE_LEVELS, strains: STRAIN_ORDER, kinds: ALL_CALL_KINDS, extras: [] };
    const all = universe.filter((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    // The grid is level by strain; a bid that is neither (Five Hundred's
    // misère) gets a button of its own beside Pass.
    const bids = all.filter((c) => !c.misere);
    return {
      levels: [...new Set(bids.map((c) => c.level))],
      strains: [...new Set(bids.map((c) => c.strain))],
      kinds: new Set(universe.map((c) => c.kind)),
      extras: all.filter((c) => c.misere),
    };
  }, [def.auction]);
  // A game that prints its own bids: one row, or (several bids to a number,
  // as in Bid Whist) a row for each number.
  const labelRows = useMemo(() => {
    const bids = (def.auction?.calls ?? []).filter((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    const levels = [...new Set(bids.map((c) => c.level))];
    return levels.length === bids.length ? [bids] : levels.map((level) => bids.filter((c) => c.level === level));
  }, [def.auction]);
  const isArmed = (call: Call) => armed !== null && callKey(armed) === callKey(call);
  const press = (call: Call) => {
    if (!confirm || isArmed(call)) {
      setArmed(null);
      onCall(call);
    } else {
      setArmed(call);
    }
  };
  /** The raised call's button: filled, and told to a screen reader as pressed. */
  const armedProps = (call: Call) => (isArmed(call) ? { 'aria-pressed': true as const, 'data-armed': '' } : {});
  // A ring, not a fill: a Bridge bid's number and suit keep their own colours on the button.
  const armedStyle = (call: Call) => (isArmed(call) ? { background: 'var(--t-border-soft)', boxShadow: '0 0 0 3px var(--t-gold-bright)' } : {});
  const hoverProps = (call: Call) => ({
    onMouseEnter: () => setPreview(call),
    onMouseLeave: () => setPreview(null),
    onFocus: () => setPreview(call),
    onBlur: () => setPreview(null),
  });

  const legalKeys = useMemo(() => {
    if (!phase) return new Set<string>();
    // A game without partnerships (Skat: every seat bids for itself) is checked against the cross-table pairs, which its own rule ignores.
    const pairs = auctionPairs(def);
    const side = teamOf(pairs, seat);
    const legal = def.auction ? protocolLegalCalls(def.auction, phase, side, pairs, state.houseRules) : legalCalls(phase, side, pairs);
    return new Set(legal.map(callKey));
  }, [phase, def, seat, state.houseRules]);

  if (!phase) return null;
  const compact = layout.levels.some((l) => l >= 10);
  const sb = phase.standingBid;
  // The standing bid as it was called (a Bid Whist bid carries its direction).
  const lastBidCall = [...phase.calls].reverse().map((c) => c.call).find((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
  const doublingTag = phase.doubling === 'doubled' ? ' X' : phase.doubling === 'redoubled' ? ' XX' : '';
  const contractLabel = sb ? `${sb.misere ? bidName(sb) : bidLabel ? bidLabel(lastBidCall ?? { kind: 'bid', level: sb.level, strain: sb.strain }) : `${sb.level}${glyphFor(sb.strain)}`}${doublingTag}` : '—';
  const isLegal = (c: Call) => legalKeys.has(callKey(c));
  // A long ladder of bids (Pinochle's 250 to 1000 in tens): the few lowest
  // still open, with steps to walk further up, not seventy-six buttons.
  const ladder = bidLabel !== undefined && labelRows.length === 1 && labelRows[0]!.length > LADDER_SHOWN * 2;
  const open = ladder ? labelRows[0]!.filter(isLegal) : [];
  const from = Math.min(step, Math.max(0, open.length - LADDER_SHOWN));
  const shownRows = ladder ? [open.slice(from, from + LADDER_SHOWN)] : labelRows;
  const rows: readonly (readonly Call[])[] = bidLabel ? shownRows : layout.levels.map((level) => layout.strains.map((strain) => ({ kind: 'bid', level, strain })));
  const firstOpen = rows.findIndex((row) => row.some(isLegal));
  /** A row's class: off a small screen when it is dead, or past the first three open. */
  const rowClass = (r: number): string =>
    `flex items-center justify-center gap-1${firstOpen >= 0 && r >= firstOpen && (higher || r < firstOpen + PHONE_ROWS) ? '' : ' max-lg:hidden'}`;
  const hasHigher = firstOpen >= 0 && rows.length > firstOpen + PHONE_ROWS;
  const handNote = def.auction?.handNote?.(state.hands[seat]) ?? null;

  // About 40% shorter than they were (Jeff, 2026-12-05); on a touch screen they
  // keep 28 px, the smallest height that stays easy to tap.
  const btn = (enabled: boolean) =>
    [
      'inline-flex h-[26px] items-center justify-center rounded-md border px-2 text-sm leading-none font-semibold transition-colors pointer-coarse:h-7 lg:h-[clamp(26px,4.2dvh,34px)] lg:px-2.5',
      enabled ? 'cursor-pointer hover:bg-(--t-gold) hover:text-[#0a0e1a]' : 'cursor-not-allowed opacity-25',
    ].join(' ');

  const meaning =
    previewMeaning && preview && previewMeaning.text ? (
          <>
            {previewMeaning.alert && (
              <span className="mr-1 text-xs font-bold" style={{ color: '#e0a030' }}>
                alert
              </span>
            )}
            {previewMeaning.text}
            {armed && <span style={{ display: 'block', color: 'var(--t-gold-bright)', fontWeight: 600 }}>Tap it again to make the call.</span>}
          </>
        ) : armed ? (
          <span style={{ color: 'var(--t-gold-bright)', fontWeight: 600 }}>Tap it again to make the call.</span>
        ) : (
          <span style={{ color: 'var(--t-text-muted)' }}>
            {bidLabel ? 'Point at a bid to see what it asks of you.' : describeBid ? 'Point at a bid to see what it is worth.' : 'Point at a call to see what it would tell partner.'}
          </span>
        );

  return (
    <div
      role="group"
      aria-label="Auction call picker"
      className={`${bidLabel || describeBid ? 't-tray-tall ' : ''}flex flex-col items-center gap-2 rounded-xl border px-3 py-3 lg:grid lg:grid-cols-[auto_minmax(11rem,21rem)] lg:content-center lg:justify-items-center lg:gap-x-4 lg:gap-y-1.5`}
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      {label !== undefined && (
        <div className="text-xs font-semibold lg:col-start-2 lg:self-end lg:text-sm" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}>
          {label}
        </div>
      )}
      {phase.calls.length === 0 ? (
        <div className="text-xs lg:col-start-2" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
          You open the bidding
        </div>
      ) : (
        // The auction so far and what the last real call showed, right above
        // the buttons: on a phone the ledger is a long scroll away.
        <div className="max-w-xs lg:max-w-none text-center text-xs lg:col-start-2 lg:text-sm" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
          {/* On the felt of a wide table the seats around the box say this, and the line stands down (`t-recap`, theme.css). */}
          {/* One call so far: the meaning under it names the call, so the line would only repeat it. */}
          <div aria-label="Auction so far" className="t-recap" hidden={phase.calls.length === 1 && !!lastMeaning}>
            {phase.calls.map((c, i) => (
              <span key={i} className="whitespace-nowrap">
                {i > 0 && ' · '}
                {SEAT_LETTER[c.seat]} <span style={{ color: c.call.kind === 'bid' ? strainColorOr(c.call) : 'var(--t-text-muted)' }}>{def.auction?.holds && isHoldCall(phase.calls, i) ? 'Hold' : callText(c.call, bidLabel)}</span>
              </span>
            ))}
          </div>
          {lastMeaning && (
            <div className="mt-0.5" style={{ color: 'var(--t-text-3)', fontFamily: 'Outfit, sans-serif' }}>
              {lastMeaning}
            </div>
          )}
          <div className="sr-only">contract: {contractLabel}</div>
        </div>
      )}

      {/* On a wide screen the box sits on the felt and lies on its side (a
          two-column grid): the bids on the left; the auction so far, pass,
          double and what a call means on the right. It is half as tall, so the
          whole table fits one screen. */}
      <div className="t-ab-ladder flex flex-col items-center gap-2 lg:contents">
      <div className="flex flex-col gap-1 lg:col-start-1 lg:row-span-3 lg:row-start-1">
      {bidLabel && shownRows.map((row, r) => (
        <div key={r} className={ladder ? 'flex items-center justify-center gap-1' : rowClass(r)}>
          {ladder && open.length > LADDER_SHOWN && (
            <button type="button" disabled={from === 0} onClick={() => setStep(Math.max(0, from - LADDER_SHOWN))} aria-label="Lower bids" className={btn(from > 0)} style={STEP_STYLE}>
              −
            </button>
          )}
          {row.map((call) => {
            const enabled = isLegal(call);
            // A bid at the standing number is an answer to it (Skat's "hold"), not a raise.
            const text = def.auction?.holds && sb && !sb.misere && call.kind === 'bid' && call.level === sb.level && call.strain === sb.strain ? `Hold ${bidLabel(call)}` : bidLabel(call);
            return (
              <button
                key={callKey(call)}
                type="button"
                disabled={!enabled}
                onClick={() => press(call)}
                {...hoverProps(call)}
                {...armedProps(call)}
                aria-label={`Bid ${text}${enabled ? '' : ' (not available)'}`}
                className={btn(enabled)}
                style={{
                  background: 'transparent',
                  color: enabled ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                  borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                  fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                  fontSize: labelRows.length > 1 ? '0.85rem' : '1.05rem',
                  minWidth: labelRows.length > 1 ? 104 : 46,
                  whiteSpace: 'nowrap',
                  ...armedStyle(call),
                }}
              >
                {text}
              </button>
            );
          })}
          {ladder && open.length > LADDER_SHOWN && (
            <button type="button" disabled={from + LADDER_SHOWN >= open.length} onClick={() => setStep(from + LADDER_SHOWN)} aria-label="Higher bids" className={btn(from + LADDER_SHOWN < open.length)} style={STEP_STYLE}>
              +
            </button>
          )}
        </div>
      ))}
      {!bidLabel && (
      <div className="t-ab-grid flex flex-col gap-1">
        {layout.levels.map((level, r) => (
          <div key={level} className={rowClass(r)}>
            {layout.strains.map((strain) => {
              const glyph = glyphFor(strain);
              const call: Call = { kind: 'bid', level, strain };
              const enabled = isLegal(call);
              return (
                <button
                  key={strain}
                  type="button"
                  disabled={!enabled}
                  onClick={() => press(call)}
                  {...hoverProps(call)}
                {...armedProps(call)}
                  aria-label={`Bid ${level} ${STRAIN_WORD[strain]}${enabled ? '' : ' (not available)'}`}
                  className={btn(enabled)}
                  style={{
                    background: 'transparent',
                    color: enabled ? strainColor(strain) : 'var(--t-text-muted)',
                    borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                    fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                    // Two-digit levels (Five Hundred's 10) need a tighter cell to fit five across.
                    fontSize: compact ? '0.95rem' : '1.2rem',
                    minWidth: compact ? 42 : '3.2rem',
                    ...(compact ? { paddingLeft: 4, paddingRight: 4 } : {}),
                  ...armedStyle(call),
                }}
                >
                  <span style={{ color: 'var(--t-text-2)' }}>{level}</span>
                  <span style={{ fontSize: '1.2em', marginLeft: 1 }}>{glyph}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      )}

      {/* The hand's own figures sit under the bids they bear on, where a wide box has the room. */}
      {handNote && (
        <div className="mt-1 text-center text-sm font-semibold" style={{ color: 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
          {handNote}
        </div>
      )}
      </div>
      <div className="t-ab-acts flex flex-col items-center gap-2 lg:col-start-2 lg:self-start">
      {layout.extras.length > 0 && (
        <div className="mt-1 flex items-center justify-center gap-2">
          {layout.extras.map((call) => {
            const enabled = isLegal(call);
            const text = bidName(call);
            return (
              <button
                key={callKey(call)}
                type="button"
                disabled={!enabled}
                onClick={() => press(call)}
                {...hoverProps(call)}
                {...armedProps(call)}
                aria-label={`Bid ${text.toLowerCase()}${enabled ? '' : ' (not available)'}`}
                className={btn(enabled)}
                style={{
                  background: 'transparent',
                  color: enabled ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                  borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                  fontFamily: 'Outfit, sans-serif',
                  minWidth: 64,
                  ...armedStyle(call),
                }}
              >
                {text}
              </button>
            );
          })}
        </div>
      )}

      <div className="t-ab-calls mt-1 lg:mt-0 flex flex-wrap items-center justify-center gap-2">
        {hasHigher && (
          <button
            type="button"
            aria-expanded={higher}
            aria-label="Higher bids"
            onClick={() => setHigher(!higher)}
            className={`${btn(true)} lg:hidden`}
            style={{ background: 'transparent', color: 'var(--t-text-2)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
          >
            {higher ? 'Fewer' : 'Higher'}
          </button>
        )}
        {([
          { kind: 'pass', text: 'Pass' },
          { kind: 'double', text: 'Double' },
          { kind: 'redouble', text: 'Redouble' },
        ] as const).filter(({ kind }) => layout.kinds.has(kind)).map(({ kind, text }) => {
          const call = { kind } as Call;
          const enabled = isLegal(call);
          return (
            <button
              key={kind}
              type="button"
              disabled={!enabled}
              onClick={() => press(call)}
              {...hoverProps(call)}
                {...armedProps(call)}
              aria-label={`${text}${enabled ? '' : ' (not available)'}`}
              className={btn(enabled)}
              style={{
                background: 'transparent',
                color: enabled ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                borderColor: enabled ? 'var(--t-gold)' : 'var(--t-border-soft)',
                fontFamily: 'Outfit, sans-serif',
                minWidth: 64,
                  ...armedStyle(call),
                }}
            >
              {text}
            </button>
          );
        })}
      </div>

      {/* The meaning's height is reserved (three lines; four where a game words
          its own bids at length): a meaning that grew the box as it appeared
          moved the buttons out from under the pointer, and in the phone's dock,
          which grows upward, a tap on a bid landed between two buttons
          (smoke test 2026-12-08). A touch screen below lg has nothing to
          point with, so the dock does not spend the lines there. */}
      <div
        data-testid="call-meaning"
        className={`${bidLabel ? 'min-h-[5.5em] lg:min-h-[4.2em]' : 'min-h-[4.125em]'} max-w-[17.5rem] lg:max-w-none max-lg:pointer-coarse:hidden text-center text-xs leading-snug lg:text-sm`}
        aria-live="polite"
        style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
      >
        {meaning}
      </div>
      {/* Below lg the box rides in the dock with no lines to spare, and a box that grew would move the button just
          tapped out from under the finger. A raised call's meaning is a notice pinned over the top of the screen
          instead, drawn on the body: the dock's own box would otherwise be what "the top" is measured from. */}
      {armed && !wide && createPortal(<div data-testid="call-notice" role="status" className="text-center" style={ARMED_NOTICE}>{meaning}</div>, document.body)}
      </div>
      </div>
    </div>
  );
}
