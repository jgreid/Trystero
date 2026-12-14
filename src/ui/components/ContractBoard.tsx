// The score column's panel for contract games (Bridge, Five Hundred): the
// contract and the tricks each side has against what it needs, one row a
// side. Vulnerability is one line, and only where the goal bar is not saying
// it (`t-in-bar`: a phone's score sheet). On a wide screen the goal bar's tug
// bar gives both sides' tricks against what each needs, so the whole panel is
// `t-in-bar` there (the data deep dive, 2026-12-10). During the auction there is no
// contract and no tricks, so the panel is that line alone. It replaces the per-seat tricks list and the separate
// vulnerability badge for auction games (playtest feedback, 2026-12-06: "both
// too much information and not enough": four per-seat trick rows repeated the
// seat plates, while the contract was a line of small text under the auction).

import type { GameDef, HandState, Partnerships, SeatIndex, Strain } from '../../core/types.js';
import { CROSS_TABLE, contractTricks, teamOf } from '../../core/types.js';
import { tricksWonBySeat } from '../data/tableCounts.js';

const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const RED: Partial<Record<Strain, true>> = { diamonds: true, hearts: true };
const SEAT_LETTER = ['S', 'W', 'N', 'E'] as const;

interface ContractBoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  readonly partnerships?: Partnerships | undefined;
  /** The game's auction, for how many tricks a contract needs (absent: Bridge's book of six). */
  readonly def?: Pick<GameDef, 'auction'>;
}

export function ContractBoard({ state, playerNames, viewerSeat, partnerships = CROSS_TABLE, def = {} }: ContractBoardProps) {
  const contract = state.contract ?? null;
  const tricks = tricksWonBySeat(state);
  const side = (s: SeatIndex) => teamOf(partnerships, s);
  const sideTricks = [0, 0];
  ([0, 1, 2, 3] as SeatIndex[]).forEach((s) => (sideTricks[side(s)]! += tricks[s]));
  // Five Hundred has no vulnerability: no line for it at all.
  const hasVul = state.vulnerability !== undefined;
  const vul = state.vulnerability ?? { ns: false, ew: false };
  const mySide = side(viewerSeat);
  const sideName = (team: 0 | 1) => (team === mySide ? 'Your side' : 'Opponents');
  const pair = (team: 0 | 1) => (team === 0 ? 'N-S' : 'E-W');

  const panel = {
    background: 'var(--t-panel)',
    border: '1px solid rgba(201,169,97,0.28)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
  } as const;

  const declTeam = contract ? side(contract.declarer) : null;
  // Ask the game (Five Hundred needs the level itself, of ten), never 6 + level.
  const { need, toSet } = contract ? contractTricks(def, contract) : { need: 0, toSet: 0 };
  const declName = contract ? playerNames[contract.declarer] : '';
  // Five Hundred's misère: the declarer must take no tricks; one trick beats it.
  const misere = contract?.misere !== undefined;
  // The game's own name for its contracts (Bid Whist's uptown / downtown), else level + strain.
  const label = contract ? (def.auction?.contractLabel?.(contract) ?? null) : null;
  const vulLine = !hasVul
    ? null
    : vul.ns && vul.ew
      ? 'Both sides vulnerable'
      : !vul.ns && !vul.ew
        ? 'No one vulnerable'
        : `${sideName(vul.ns ? 0 : 1)} vulnerable`;
  // A passed-out board has nothing to add: the auction panel says so.
  if (!contract && (vulLine === null || state.phase.kind !== 'auction')) return null;

  return (
    <section className="t-in-bar rounded-xl p-3" style={panel} aria-label="Contract">
      {contract && (
        <div className="t-in-bar flex items-baseline gap-2">
          <span
            className="text-2xl font-semibold"
            style={{ color: RED[contract.strain] ? '#e06666' : 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
          >
            {label ?? (
              <>
                {contract.level}
                {GLYPH[contract.strain]}
                {contract.doubling === 'doubled' ? ' X' : contract.doubling === 'redoubled' ? ' XX' : ''}
              </>
            )}
          </span>
          <span className="text-sm" style={{ color: 'var(--t-text)' }}>
            by {declName} ({SEAT_LETTER[contract.declarer]})
          </span>
        </div>
      )}
      {contract && (
        <table className="mt-1 w-full text-sm" style={{ fontFamily: 'Outfit, sans-serif' }}>
          <tbody>
            {([0, 1] as const).map((team) => {
              const target = team === declTeam ? (misere ? 0 : need) : misere ? 1 : toSet;
              return (
                <tr key={team}>
                  <td className="py-0.5" style={{ color: 'var(--t-text)' }}>
                    {sideName(team)} <span style={{ color: 'var(--t-text-muted)' }}>{pair(team)}</span>
                  </td>
                  <td className="text-right" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
                    <span className="text-lg font-bold" style={{ color: 'var(--t-text)' }}>
                      {sideTricks[team]}
                    </span>
                    {!(misere && team === declTeam) && <span style={{ color: 'var(--t-text-muted)' }}>/{target}</span>}
                  </td>
                  <td className="w-px whitespace-nowrap pl-2 text-xs" style={{ color: 'var(--t-text-muted)' }}>
                    {team === declTeam ? (misere ? 'take none' : 'to make') : 'to set'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {vulLine !== null && (
        <div className="t-in-bar text-sm" style={{ color: vul.ns || vul.ew ? '#e06666' : 'var(--t-text-muted)' }}>
          {vulLine}
        </div>
      )}
    </section>
  );
}
