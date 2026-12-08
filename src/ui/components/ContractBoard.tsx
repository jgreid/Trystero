// The score column's main panel for contract games (Bridge, Five Hundred): the contract, what each side needs,
// the tricks each side has, and who is vulnerable — in one place, by
// partnership. It replaces the per-seat tricks list and the separate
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
  const vulOf = (team: 0 | 1) => (team === 0 ? vul.ns : vul.ew);
  const mySide = side(viewerSeat);
  const sideName = (team: 0 | 1) => (team === mySide ? 'Your side' : 'Opponents');
  const pair = (team: 0 | 1) => (team === 0 ? 'N-S' : 'E-W');

  const panel = {
    background: 'var(--t-panel)',
    border: '1px solid rgba(201,169,97,0.28)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
  } as const;
  const kicker = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' } as const;

  const declTeam = contract ? side(contract.declarer) : null;
  // Ask the game (Five Hundred needs the level itself, of ten), never 6 + level.
  const { need, toSet } = contract ? contractTricks(def, contract) : { need: 0, toSet: 0 };
  const declName = contract ? playerNames[contract.declarer] : '';
  // Five Hundred's misère: the declarer must take no tricks; one trick beats it.
  const misere = contract?.misere !== undefined;
  const declLine = contract
    ? `${declName === 'You' ? 'You declare' : `${declName} declares`} · ${misere ? 'take no tricks' : `${need} tricks to make`}`
    : '';
  // The game's own name for its contracts (Bid Whist's uptown / downtown), else level + strain.
  const label = contract ? (def.auction?.contractLabel?.(contract) ?? null) : null;

  return (
    <section className="rounded-xl p-3" style={panel} aria-label="Contract">
      <div className="text-xs font-semibold uppercase" style={kicker}>
        {contract ? 'Contract' : state.phase.kind === 'auction' ? 'Bidding' : 'Passed out'}
      </div>
      {contract ? (
        <>
          <div className="flex items-baseline gap-2">
            <span
              className="text-3xl font-semibold"
              style={{ color: RED[contract.strain] ? '#e06666' : 'var(--t-gold-bright)', fontFamily: 'JetBrains Mono, monospace' }}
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
          <div className="text-xs" style={{ color: 'var(--t-text-3)' }}>
            {declLine}
          </div>
        </>
      ) : (
        <div className="text-sm" style={{ color: 'var(--t-text-3)' }}>
          {state.phase.kind === 'auction' ? `Dealer: ${playerNames[state.dealer]}` : 'No contract'}
        </div>
      )}
      <div className="mt-2 space-y-1">
        {([0, 1] as const).map((team) => {
          const target = contract ? (team === declTeam ? (misere ? 0 : need) : misere ? 1 : toSet) : null;
          return (
            <div
              key={team}
              className="flex items-center justify-between gap-2 rounded-md px-2 py-1"
              style={{ border: `1px solid ${vulOf(team) ? 'rgba(224,102,102,0.7)' : 'var(--t-border-mid)'}` }}
            >
              <div className="min-w-0">
                <div className="truncate text-xs" style={{ color: 'var(--t-text)' }}>
                  {sideName(team)} <span style={{ color: 'var(--t-text-muted)' }}>{pair(team)}</span>
                </div>
                {hasVul && (
                  <div
                    className="text-xs font-semibold uppercase"
                    style={{ ...kicker, color: vulOf(team) ? '#e06666' : 'var(--t-text-muted)' }}
                    aria-label={`${sideName(team)} ${vulOf(team) ? 'vulnerable' : 'not vulnerable'}`}
                  >
                    {vulOf(team) ? 'Vulnerable' : 'Not vulnerable'}
                  </div>
                )}
              </div>
              {contract && (
                <div className="shrink-0 text-right" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                  <span className="text-xl font-bold" style={{ color: 'var(--t-text)' }}>
                    {sideTricks[team]}
                  </span>
                  {!(misere && team === declTeam) && (
                    <span className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                      /{target}
                    </span>
                  )}
                  <div className="text-xs uppercase" style={kicker}>
                    {team === declTeam ? (misere ? 'take none' : 'to make') : 'to set'}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
