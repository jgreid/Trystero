// Skat's declarer names the game. Two moments, one panel:
//
//  - the skat still lies face down: pick it up, or leave it and play "Hand"
//    (every game is then worth one step more, and three announcements open);
//  - the skat is taken and two cards are laid away: name the game.
//
// Every game's button carries what it is worth with these cards and the sum
// that makes it ("3 × 12"), next to the bid it has to reach. Skat's
// values are the part a new player cannot guess, so they are never left to a
// rule page. A game that falls short of the bid can still be named (a
// schneider may lift it), and says how far short it is.
//
// Under the `kontra` house rule the same panel then asks each defender for
// Kontra and, after one, the declarer for Re.
//
// Rendered by TrumpPicker for a `names: 'game'` step; every control is one of
// `legalTrumpCalls`.

import { useMemo, useState } from 'react';
import type { Card, Declaration, HandState, SeatIndex, TrumpCall } from '../../core/types.js';
import { legalTrumpCalls, sameTrumpCall } from '../../modules/trumpSelection.js';
import { DECLARED_GAMES, declarationName } from '../../modules/declaration.js';
import { SKAT_BASE, declaredValue, matadors, skatGameMark } from '../../modules/skat.js';

interface Props {
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly onCall: (call: TrumpCall) => void;
}

type Announce = 'none' | 'schneider' | 'schwarz' | 'ouvert';
const ANNOUNCE: readonly { readonly id: Announce; readonly label: string; readonly says: string }[] = [
  { id: 'schneider', label: 'Schneider', says: 'you will take 90 or more' },
  { id: 'schwarz', label: 'Schwarz', says: 'you will take every trick' },
  { id: 'ouvert', label: 'Ouvert', says: 'every trick, with your cards face up' },
];

const RED = new Set<Declaration['game']>(['hearts', 'diamonds']);

export default function SkatDeclare({ state, seat, onCall }: Props) {
  const legal = useMemo(() => legalTrumpCalls(state, seat), [state, seat]);
  const [announce, setAnnounce] = useState<Announce>('none');
  const [fromHand, setFromHand] = useState(false);
  const bid = state.contract?.level ?? 0;
  const untouched = legal.some((c) => c.kind === 'takeKitty');
  const hand = untouched && fromHand;
  // The cards the value is counted over: the hand, and the skat once it is this seat's to see.
  const cards: readonly Card[] = useMemo(
    () => [...(state.hands[seat] ?? []), ...(state.kittySeenBy === seat ? (state.kitty ?? []) : [])],
    [state, seat],
  );
  const isLegal = (call: TrumpCall): boolean => legal.some((c) => sameTrumpCall(c, call));

  const declarationFor = (game: Declaration['game'], ouvertNull = false): Declaration => {
    if (game === 'null') return { game, ...(hand ? { hand: true as const } : {}), ...(ouvertNull ? { ouvert: true as const } : {}) };
    if (!hand) return { game };
    return {
      game,
      hand: true,
      ...(announce !== 'none' ? { schneider: true as const } : {}),
      ...(announce === 'schwarz' || announce === 'ouvert' ? { schwarz: true as const } : {}),
      ...(announce === 'ouvert' ? { ouvert: true as const } : {}),
    };
  };

  // The run of top trumps, said once for the row of buttons (a suit game can run on past the jacks; the buttons' sums show it).
  const jacks = matadors(cards, 'grand');
  const run = `You are ${jacks.with ? 'with' : 'without'} ${jacks.count}: ${jacks.with ? 'you hold' : 'you lack'} the top ${jacks.count === 1 ? 'jack' : `${jacks.count} jacks`}.`;
  const gold = 'var(--t-gold-bright)';
  const mono = { fontFamily: 'JetBrains Mono, monospace' } as const;
  const sans = { fontFamily: 'Outfit, sans-serif' } as const;
  const bigBtn = 'inline-flex h-10 cursor-pointer items-center justify-center rounded-md border px-4 text-base font-semibold transition-colors hover:bg-(--t-gold) hover:text-[#0a0e1a]';

  // The `kontra` house rule: the game is named, and before the first card a defender may double the score, and the declarer double it back.
  if (state.phase.kind === 'trumpSelection' && state.phase.challenge !== undefined) {
    const declarer = state.contract?.declarer === seat;
    const game = state.contract?.declared ? declarationName(state.contract.declared) : 'the game';
    const say: TrumpCall = declarer ? { kind: 'redouble' } : { kind: 'double' };
    return (
      <div
        role="group"
        aria-label={declarer ? 'Answer the Kontra' : 'Kontra, or pass'}
        className="flex flex-col items-center gap-2 rounded-xl border px-3 py-3"
        style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }}
      >
        <div className="text-center text-base font-semibold" style={{ color: gold, ...sans }}>
          {declarer ? `Kontra! Your ${game} now scores double.` : `The game is ${game}. Will you beat it?`}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={() => onCall({ kind: 'pass' })} className={bigBtn} style={{ background: 'var(--t-gold)', borderColor: 'var(--t-gold)', color: '#0a0e1a', ...sans }}>
            {declarer ? 'Play on' : 'Pass'}
          </button>
          {isLegal(say) && (
            <button type="button" onClick={() => onCall(say)} className={bigBtn} style={{ background: 'transparent', borderColor: 'var(--t-gold)', color: gold, ...sans }}>
              {declarer ? 'Re (double again)' : 'Kontra (double the score)'}
            </button>
          )}
        </div>
        <div className="text-center text-sm leading-snug" style={{ maxWidth: '34rem', color: 'var(--t-text-2)', ...sans }}>
          {declarer
            ? 'Say Re only if you are still sure of the game: won or lost, it would then score four times over.'
            : 'Kontra doubles whatever this hand scores, won or lost. Say it only when your cards will beat the game.'}
        </div>
      </div>
    );
  }

  const gameButton = (d: Declaration, label: string) => {
    const call: TrumpCall = { kind: 'declare', declaration: d };
    if (!isLegal(call)) return null;
    const value = declaredValue(cards, d);
    const short = value < bid;
    const m = d.game === 'null' ? null : matadors(cards, d.game);
    const sum = m && d.game !== 'null' ? `${value / SKAT_BASE[d.game]} × ${SKAT_BASE[d.game]}` : 'fixed';
    return (
      <button
        key={label}
        type="button"
        onClick={() => onCall(call)}
        aria-label={`Play ${label}, worth ${value}${short ? `, ${bid - value} short of your bid` : ''}`}
        className="flex cursor-pointer flex-col items-center rounded-md border px-1 py-1 transition-colors hover:bg-(--t-gold) hover:text-[#0a0e1a]"
        style={{ minWidth: '4.4rem', background: 'transparent', borderColor: short ? 'var(--t-border-soft)' : 'var(--t-gold)', color: short ? 'var(--t-text-3)' : gold }}
      >
        <span className="text-lg font-bold leading-tight" style={{ ...mono, ...(RED.has(d.game) && !short ? { color: 'var(--t-red)' } : {}) }}>
          {label}
        </span>
        <span className="text-2xl font-bold leading-tight" style={mono}>
          {value}
        </span>
        <span className="text-xs font-semibold leading-tight whitespace-nowrap" style={sans}>
          {short ? `${bid - value} short` : sum}
        </span>
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-label="Name the game"
      className="flex flex-col items-center gap-2 rounded-xl border px-3 py-3"
      style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }}
    >
      <div className="text-center text-base font-semibold" style={{ color: gold, ...sans }}>
        {untouched && !hand ? `You play alone, at ${bid}. The skat is yours.` : `Name a game worth ${bid} or more`}
      </div>

      {untouched && !hand ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={() => onCall({ kind: 'takeKitty' })} className={bigBtn} style={{ background: 'var(--t-gold)', borderColor: 'var(--t-gold)', color: '#0a0e1a', ...sans }}>
            Pick up the skat
          </button>
          <button type="button" onClick={() => setFromHand(true)} className={bigBtn} style={{ background: 'transparent', borderColor: 'var(--t-gold)', color: gold, ...sans }}>
            Play Hand (worth more)
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-stretch justify-center gap-1.5">
            {DECLARED_GAMES.filter((g) => g !== 'null').map((g) => gameButton(declarationFor(g), skatGameMark(g)))}
            {gameButton(declarationFor('null'), 'Null')}
            {gameButton(declarationFor('null', true), 'Null O.')}
          </div>
          {hand && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-sm" style={{ color: 'var(--t-text-2)', ...sans }}>
              <span>Announce:</span>
              {ANNOUNCE.map((a) => {
                const on = announce === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={on}
                    title={a.says}
                    onClick={() => setAnnounce(on ? 'none' : a.id)}
                    className="cursor-pointer rounded-md border px-2 py-1 text-sm font-semibold"
                    style={{ background: on ? 'var(--t-gold)' : 'transparent', color: on ? '#0a0e1a' : gold, borderColor: 'var(--t-gold)' }}
                  >
                    {a.label}
                  </button>
                );
              })}
              <button type="button" onClick={() => { setFromHand(false); setAnnounce('none'); }} className="cursor-pointer rounded-md border px-2 py-1 text-sm font-semibold" style={{ background: 'transparent', color: 'var(--t-text-2)', borderColor: 'var(--t-border-soft)' }}>
                ← the skat after all
              </button>
            </div>
          )}
        </>
      )}

      <div className="text-center text-sm leading-snug" style={{ maxWidth: '34rem', color: 'var(--t-text-2)', ...sans }}>
        {untouched && !hand
          ? 'Pick it up to mend your hand, then lay any two cards away. Or leave it and play Hand: one step more for every game.'
          : hand && announce !== 'none'
            ? `Announced: ${ANNOUNCE.find((a) => a.id === announce)!.says}. Fall short and the game is lost.`
            : `${run} A game is worth its suit’s number times one more than that run. Take 61 of the 120 card points to win it; lose, or name less than your bid, and pay double.`}
      </div>
    </div>
  );
}
