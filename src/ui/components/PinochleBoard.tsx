// The score column's main panel for Pinochle: the bid, then for each side the
// meld it showed and the points it has taken in tricks, and under that what
// every seat melded. The meld is shown once, before the first lead; this
// panel is where it stays for the rest of the hand, so nobody has to remember
// who showed the other ace of trumps. A lazy chunk: only Pinochle asks for it.

import type { GameDef, HandState, SeatIndex, Strain } from '../../core/types.js';
import { CROSS_TABLE, teamOf } from '../../core/types.js';
import { TRICK_POINTS, sideMeld, trickPoints } from '../../modules/pinochle.js';
import { SUIT_COLOR, SUIT_SYM, rankLabel, sortHandForDisplay } from '../data/cardLabels.js';

const RED: Partial<Record<Strain, true>> = { diamonds: true, hearts: true };

interface PinochleBoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  readonly def: Pick<GameDef, 'auction' | 'partnerships'>;
}

export default function PinochleBoard({ state, playerNames, viewerSeat, def }: PinochleBoardProps) {
  const contract = state.contract ?? null;
  const pairs = def.partnerships ?? CROSS_TABLE;
  const mine = teamOf(pairs, viewerSeat);
  const bidders = contract ? teamOf(pairs, contract.declarer) : null;
  const melds = state.melds;
  const meld = [sideMeld(state, 0), sideMeld(state, 1)] as const;
  const tricks = trickPoints(state);
  const need = contract ? Math.max(0, contract.level - meld[bidders!]) : 0;
  const panel = { background: 'var(--t-panel)', border: '1px solid rgba(201,169,97,0.28)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' } as const;
  const kicker = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' } as const;
  const mono = { fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' } as const;
  const label = contract ? (def.auction?.contractLabel?.(contract) ?? String(contract.level)) : '';
  const seatsOf = (team: 0 | 1) => ([0, 1, 2, 3] as SeatIndex[]).filter((s) => teamOf(pairs, s) === team);
  const teams: readonly (0 | 1)[] = mine === 0 ? [0, 1] : [1, 0];

  return (
    // The goal bar states the bid, both melds and the tricks, and the bid box where bids start: a tight column drops the whole panel.
    <section className="t-tight-hide rounded-xl p-3" style={panel} aria-label="Bid and meld">
      <div className={`text-xs font-semibold uppercase${contract ? ' t-tight-hide' : ''}`} style={kicker}>
        {contract ? 'Bid' : state.phase.kind === 'auction' ? 'Bidding' : 'No bid'}
      </div>
      {contract ? (
        // The goal bar states the bid too: a tight column keeps the sums and the meld.
        <div className="t-tight-hide flex items-baseline gap-2">
          <span className="text-3xl font-semibold" style={{ ...mono, color: RED[contract.strain] ? '#e06666' : 'var(--t-gold-bright)' }}>
            {label}
          </span>
          <span className="text-sm" style={{ color: 'var(--t-text)' }}>
            by {playerNames[contract.declarer]}
          </span>
        </div>
      ) : (
        <div className="text-sm" style={{ color: 'var(--t-text-3)' }}>
          Dealer: {playerNames[state.dealer]} · bids start at 250
        </div>
      )}
      {contract && melds && (
        <>
          <table className="w-full text-sm" style={{ color: 'var(--t-text)' }}>
            <thead>
              <tr className="text-xs uppercase" style={kicker}>
                <th className="text-left font-semibold" scope="col">Side</th>
                <th className="text-right font-semibold" scope="col">Meld</th>
                <th className="text-right font-semibold" scope="col">Tricks</th>
                <th className="text-right font-semibold" scope="col">Sum</th>
              </tr>
            </thead>
            <tbody style={mono}>
              {teams.map((team) => (
                <tr key={team}>
                  <th scope="row" className="text-left font-normal" style={{ fontFamily: 'Outfit, sans-serif' }}>
                    {team === mine ? 'Your side' : 'Opponents'}
                    {team === bidders ? ' ★' : ''}
                  </th>
                  <td className="text-right">{meld[team]}</td>
                  <td className="text-right">{tricks[team]}</td>
                  <td className="text-right text-lg font-bold">{meld[team] + tricks[team]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="t-tight-hide mt-1 text-xs" style={{ color: 'var(--t-text-3)' }}>
            {need > TRICK_POINTS
              ? '★ The bid is out of reach: not on the board.'
              : `★ needs ${need} of the ${TRICK_POINTS} in tricks to make ${contract.level}.`}
          </div>
          <div className="t-tight-hide mt-2 text-xs font-semibold uppercase" style={kicker}>
            Meld shown
          </div>
          <ul className="t-tight-hide m-0 list-none space-y-1 p-0 text-xs" style={{ color: 'var(--t-text-2)' }}>
            {teams.flatMap(seatsOf).map((s) => {
              const m = melds[s];
              return (
                <li key={s}>
                  <span className="font-semibold" style={{ color: 'var(--t-text)' }}>
                    {playerNames[s]} {m.points}
                  </span>
                  {m.items.length > 0 && <> · {m.items.map((i) => i.name).join(', ')}</>}
                  {m.cards.length > 0 && (
                    <div style={mono} aria-label={`${playerNames[s]}'s meld cards`}>
                      {sortHandForDisplay(m.cards, true).map((c) => (
                        <span key={c.id} className="mr-1 whitespace-nowrap" style={{ color: SUIT_COLOR[c.suit] }}>
                          {rankLabel(c)}
                          {SUIT_SYM[c.suit]}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
