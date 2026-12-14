// Tactician archetype. The game def picks which one its memory-aware bot uses.
//
// The Stage 1 artifact had three separate Tactician implementations
// (heuristicChoose for SS, whistTacticianChoose for Whist/Oh Hell/Wizard,
// heartsTacticianChoose for Hearts). They differed because the *objective*
// differed — second-place-points vs. trick-maximization vs. point-avoidance.
//
// In the TS port the single Tactician implementation dispatches on `tacticianStyle`
// from the def. Adding a new objective = adding a new style + a new branch in
// the Tactician dispatch, not a new Tactician function.

export type TacticianStyle =
  /** Sloppy Seconds: score the second-most points in each suit. */
  | 'suitPointsSecond'
  /** Whist / Oh Hell / Wizard: maximize tricks won (or hit a bid). */
  | 'trickMaximize'
  /** Hearts: minimize points taken. */
  | 'pointAvoidance'
  /** Ninety-Nine: take exactly the bid — win tricks until it is made, then duck. */
  | 'exactBid'
  /** Pitch: win the four points (High, Low, Jack, Game), not the tricks. */
  | 'pitch'
  /** Pinochle: win the aces, tens and kings and the last trick. */
  | 'pinochle'
  /** Rook: win the counters (5s, 10s, 14s, the bird) and the last trick, which takes the nest. */
  | 'rook'
  /** Skat: one against two for the card points; the declarer draws trumps, the defenders feed each other's tricks. */
  | 'skat';
