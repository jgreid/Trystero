// Bridge bid cards (convention cards): what each seat's system means, in the
// shape of the cards players hand across the table, with a source for every
// line. Jeff's playtest feedback, 2026-12-06: "playing against robots, I need
// to know their bidding system", "maybe each seat has a bid card", "players
// should be able to fill out their own and keep it in their profile", and
// "detail where your bidding explanations come from, with links".
//
// The bots' cards are written from what the bidder actually does
// (bots/bridgeBidder.ts, bots/bridgeForcingClub.ts); the per-call explanations
// in the auction come from bots/bridgeExplain.ts, which tests hold to the same
// bidder (tests/bridgeExplain.test.ts). A player's own card starts from a
// preset and every line is theirs to edit; it is saved in this browser
// (`trystero:bidcard`) and nothing about it changes how the bots bid.
//
// Kept in the UI and loaded with the bid-card dialog only (a lazy chunk), so
// none of these words weigh on first paint.

import type { BiddingStyleId, BiddingSystemId } from '../../core/types.js';

export type SourceId =
  | 'sayc'
  | 'saycCard'
  | 'standardAmerican'
  | 'ruleOf20'
  | 'ruleOf20Cohen'
  | 'ltc'
  | 'stayman'
  | 'jacoby'
  | 'strong2c'
  | 'weakTwo'
  | 'preempt'
  | 'blackwood'
  | 'jacoby2nt'
  | 'splinter'
  | 'negativeDouble'
  | 'takeout'
  | 'overcall'
  | 'polishClub'
  | 'openingLead';

export interface Source {
  readonly title: string;
  readonly url: string;
}

/** Where the bots' system and its explanations come from. */
export const SOURCES: Readonly<Record<SourceId, Source>> = {
  sayc: { title: 'Standard American Yellow Card (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Standard_American_Yellow_Card' },
  saycCard: { title: 'The SAYC convention card (Georgia Tech Bridge Club, PDF)', url: 'https://bridgeclub.gtorg.gatech.edu/SAYJ/Info/SAYC/sayc_card.pdf' },
  standardAmerican: { title: 'Standard American (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Standard_American' },
  ruleOf20: { title: 'Rule of 20 (ACBL)', url: 'https://www.acbl.org/rule-of-20/' },
  ruleOf20Cohen: { title: 'Rule of 20 (Larry Cohen)', url: 'https://larryco.com/bridge-articles/rule-of-20' },
  ltc: { title: 'Losing-Trick Count (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Losing-Trick_Count' },
  stayman: { title: 'Stayman convention (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Stayman_convention' },
  jacoby: { title: 'Jacoby transfer (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Jacoby_transfers' },
  strong2c: { title: 'Strong two clubs (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Strong_two_clubs' },
  weakTwo: { title: 'Weak two bid (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Weak_two_bid' },
  preempt: { title: 'Preempt (Wikipedia bridge glossary)', url: 'https://en.wikipedia.org/wiki/Glossary_of_contract_bridge_terms#preempt' },
  blackwood: { title: 'Blackwood convention (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Blackwood_convention' },
  jacoby2nt: { title: 'Jacoby 2NT (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Jacoby_2NT' },
  splinter: { title: 'Splinter bid (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Splinter_bid' },
  negativeDouble: { title: 'Negative double (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Negative_double' },
  takeout: { title: 'Takeout double (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Takeout_double' },
  overcall: { title: 'Overcall (Wikipedia bridge glossary)', url: 'https://en.wikipedia.org/wiki/Glossary_of_contract_bridge_terms#overcall' },
  polishClub: { title: 'Polish Club (Wikipedia): the weak-balanced 1♣ the Forcing 1♣ borrows', url: 'https://en.wikipedia.org/wiki/Polish_Club' },
  openingLead: { title: 'Opening lead (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Opening_lead' },
};

export interface BidCardRow {
  /** The call or topic, e.g. "1♥ / 1♠". */
  readonly label: string;
  /** What it shows. */
  readonly value: string;
  readonly source?: SourceId;
}

export interface BidCardSection {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly BidCardRow[];
}

export interface BidCard {
  /** The system's name, e.g. "Standard American". */
  readonly system: string;
  readonly sections: readonly BidCardSection[];
  /** Free text: anything the rows don't cover. */
  readonly notes: string;
}

const STANDARD_SECTIONS: readonly BidCardSection[] = [
  {
    id: 'general',
    title: 'General approach',
    rows: [
      { label: 'System', value: 'Standard American, five-card majors (close to the ACBL Yellow Card)', source: 'sayc' },
      { label: 'Hand value', value: 'High-card points: A 4, K 3, Q 2, J 1', source: 'standardAmerican' },
      { label: 'Shape', value: 'Rule of 20 to open; Losing-Trick Count once a fit is found', source: 'ltc' },
    ],
  },
  {
    id: 'openings',
    title: 'Openings',
    rows: [
      { label: '1♣ / 1♦', value: '12–21 HCP (10–11 by the Rule of 20), 3+ cards. 1♦ with 4-4 in the minors, 1♣ with 3-3', source: 'ruleOf20' },
      { label: '1♥ / 1♠', value: '12–21 HCP (10–11 by the Rule of 20), 5+ cards', source: 'sayc' },
      { label: '1NT', value: '15–17, balanced', source: 'sayc' },
      { label: '2♣', value: '22+ HCP, any shape: artificial and forcing to game. 2♦ is the negative reply (0–7)', source: 'strong2c' },
      { label: '2♦ / 2♥ / 2♠', value: 'Weak two: a six-card suit, 5–10 HCP', source: 'weakTwo' },
      { label: '2NT', value: '20–21, balanced', source: 'sayc' },
      { label: '3 of a suit', value: 'Preempt: a seven-card suit, 5–10 HCP', source: 'preempt' },
    ],
  },
  {
    id: 'responses',
    title: 'Responding to 1 of a suit',
    rows: [
      { label: 'New suit, 1 level', value: '4+ cards, 6+ HCP, forcing. With a minor opening, a 4-card major comes first', source: 'sayc' },
      { label: '1NT', value: '6–10 HCP, no fit, nothing to show at the one level', source: 'sayc' },
      { label: 'Single raise', value: '6–9 points, 3+ cards in a major (4+ in a minor)', source: 'sayc' },
      { label: 'Jump raise', value: 'Limit raise: 10–12 points or 8 losers, invites game', source: 'ltc' },
      { label: 'Game raise', value: '13+ points with a fit, or 7 losers; no slam interest', source: 'ltc' },
      { label: '2NT over 1♥ / 1♠', value: 'Jacoby 2NT: 4+ trumps, 13+ HCP, forcing to game. Opener shows a singleton or void (3 of it), else 3♥/3♠ 18+, 3NT 15–17, 4♥/4♠ a minimum', source: 'jacoby2nt' },
      { label: 'Splinter', value: 'A double jump in a new suit over 1♥ / 1♠ (3♠, 4♣, 4♦, 4♥): 4+ trumps, 10–15 HCP, a singleton or void there', source: 'splinter' },
      { label: 'New suit, 2 level', value: '5+ cards (four with 16+), 11+ HCP, forcing. Game values with a five-card suit start here, not with 3NT', source: 'sayc' },
      { label: '2NT / 3NT', value: '2NT 11–12 invites over a minor; 3NT 13–15 to play, flat, no fit', source: 'sayc' },
    ],
  },
  {
    id: 'notrump',
    title: 'Over partner’s 1NT',
    rows: [
      { label: '2♣', value: 'Stayman: asks for a 4-card major; 8+ HCP with a major', source: 'stayman' },
      { label: '2♦ / 2♥', value: 'Jacoby transfer to hearts / spades: 5+ cards, any strength', source: 'jacoby' },
      { label: '2NT', value: 'Invites 3NT, 8–9 HCP. Opener accepts with 16–17', source: 'sayc' },
      { label: '3NT', value: '10–15, to play', source: 'sayc' },
      { label: '4NT / 6NT', value: '4NT quantitative (16–17, opener bids 6NT with a maximum); 6NT with 18+', source: 'sayc' },
    ],
  },
  {
    id: 'strongTwo',
    title: 'Over partner’s 2♣',
    rows: [
      { label: '2♦', value: 'Negative: 0–7 HCP, artificial, says nothing about diamonds', source: 'strong2c' },
      { label: '2♥ / 2♠ / 3♣ / 3♦', value: 'Positive: 8+ HCP and a five-card suit (a minor is six cards, or five in an unbalanced hand)', source: 'strong2c' },
      { label: '2NT', value: 'Positive: 8+ HCP, no five-card major', source: 'strong2c' },
      { label: 'Opener’s rebid', value: 'Raises a positive suit with three; notrump when balanced (the cheapest 22–24, a jump 25+); else the longest suit', source: 'strong2c' },
      { label: 'After 2♦', value: 'With three of opener’s suit: one raise shows 4–7, a jump to game a bust. Else a five-card suit, or 3NT. All forcing to game; only 2♣–2♦–2NT may be passed (0–2 HCP)', source: 'strong2c' },
    ],
  },
  {
    id: 'rebids',
    title: 'Opener’s rebids',
    rows: [
      { label: 'After a raise', value: '16–17 or 6 losers invites; 18+ or 5 losers bids game', source: 'ltc' },
      { label: 'After a new suit', value: 'Raise with four; a new four-card suit at the one level; 1NT 12–17 balanced; 2NT 18–21; rebid a six-card suit (jump with 16+); a lower new suit, or a reverse with 16–18', source: 'sayc' },
      { label: 'Jump shift', value: 'A jump in a new suit: 19+ HCP, forcing to game', source: 'sayc' },
      { label: 'In competition', value: 'Over their bid: raises partner with four, rebids a six-card suit, answers a negative double; never passes a forcing bid', source: 'overcall' },
    ],
  },
  {
    id: 'slam',
    title: 'Slam bidding',
    rows: [
      { label: 'When', value: 'Each hand adds its points to what partner has shown: 33+ with a fit (or 12+ tricks by Losing-Trick Count), 33+ HCP in notrump', source: 'ltc' },
      { label: '4NT', value: 'Blackwood when a suit is agreed: 5♣ 0 or 4 aces, 5♦ 1, 5♥ 2, 5♠ 3. Quantitative when partner bid notrump and no suit is agreed', source: 'blackwood' },
      { label: '5NT', value: 'After Blackwood, with all four aces: asks for kings (6♣ 0 or 4, 6♦ 1, 6♥ 2, 6♠ 3)', source: 'blackwood' },
      { label: '4♣ / 4♦', value: 'Below game in an agreed minor: a slam try; partner signs off in five or bids Blackwood', source: 'sayc' },
    ],
  },
  {
    id: 'competitive',
    title: 'Competition',
    rows: [
      { label: 'Overcall', value: 'A five-card suit: 8+ HCP at the 1 level, 10+ at the 2 level; 6+ cards and 13+ at the 3 level', source: 'overcall' },
      { label: 'Jump overcall', value: 'Weak: a good six-card suit, 5–10 HCP (7+ vulnerable)', source: 'weakTwo' },
      { label: '1NT overcall', value: '15–18 balanced with their suit stopped', source: 'sayc' },
      { label: 'Double of 1 of a suit', value: 'Takeout: 13+, short in their suit, 3+ in each other suit', source: 'takeout' },
      { label: 'Negative double', value: 'After 1 of a suit and an overcall up to 3♠: 4+ cards in the unbid major, 6+ HCP (8+ over a two-level overcall, 10+ over a three-level one)', source: 'negativeDouble' },
      { label: 'Over their overcall', value: 'A new suit is forcing: 4+ cards and 6+ at the 1 level, 5+ and 10+ at the 2 level, 12+ at the 3 level. Notrump shows their suit stopped. Over their 1NT: double with 10+, a suit is to play', source: 'overcall' },
      { label: 'They bid over our 1NT', value: 'Stayman and transfers are off: two of a major to play, three forcing, four with six cards; double is for penalty', source: 'sayc' },
      { label: 'Pass-out seat', value: 'Overcalls, 1NT and takeout doubles on three points fewer', source: 'overcall' },
      { label: 'Advancing a double', value: 'The longest unbid suit; a jump shows 11+; game with 13+', source: 'takeout' },
      { label: 'Raising an overcall', value: '3+ cards and 6+; game with 13+ points in a major; a jump raise with four trumps and under 10 is preemptive', source: 'overcall' },
      { label: 'Penalty doubles', value: 'Of their suit contract at the three level or higher, when we hold 22+ HCP between us and I hold their trumps', source: 'sayc' },
    ],
  },
  {
    id: 'leads',
    title: 'Leads',
    rows: [
      { label: 'Opening lead', value: 'Partner’s suit; top of a sequence; vs a suit, a singleton; vs notrump, fourth best', source: 'openingLead' },
    ],
  },
  {
    id: 'notPlayed',
    title: 'Not played (so don’t expect it)',
    rows: [
      { label: 'Conventions', value: '2/1 game forcing, Roman Key Card Blackwood, Michaels, Unusual 2NT, Stayman and transfers over 2NT, a second negative after 2♣, cue-bid control showing, lead-directing doubles' },
    ],
  },
];

const FORCING_CLUB_OPENINGS: BidCardSection = {
  id: 'openings',
  title: 'Openings',
  rows: [
    { label: '1♣', value: 'Forcing: balanced 12–16 (no 5-card major; 15–16 only with two suits unstopped), balanced 18–19, 5+ clubs, or 4-4-1-4. Partner must answer', source: 'polishClub' },
    { label: '1♦', value: '5+ diamonds, or four in a 4-4-4-1; 12–21 HCP (10–11 by the Rule of 20)', source: 'polishClub' },
    { label: '1♥ / 1♠', value: '5+ cards when balanced, else the longest suit; 12–21 HCP', source: 'sayc' },
    { label: '1NT', value: '15–17, balanced, everything stopped', source: 'sayc' },
    { label: '2♣ / 2NT / weak twos', value: 'As Standard American', source: 'sayc' },
  ],
};

const FORCING_CLUB_RESPONSES: BidCardSection = {
  id: 'clubResponses',
  title: 'Responding to the forcing 1♣',
  rows: [
    { label: '1♦', value: 'Negative: 0–7, any shape (artificial)', source: 'polishClub' },
    { label: '1♥ / 1♠', value: '4+ cards, 8+, forcing', source: 'polishClub' },
    { label: '1NT / 2NT / 3NT', value: '8–10 / 11–12 / 13+, balanced, no major', source: 'polishClub' },
    { label: '2♣ / 2♦', value: '5+ cards, 8+, no major', source: 'polishClub' },
    { label: 'After 1♣–1♦', value: 'Opener: 1 of a major with four, 1NT balanced 12–16, 2♣ long clubs, 2NT 18–19', source: 'polishClub' },
  ],
};

/**
 * Where a styled bot's ranges differ from its system's card (bots/bridgePersona.ts:
 * the same dials the bidder and the per-call explanations read). The section
 * goes first on the card; the sections after it are the system as written.
 */
const STYLE_SECTIONS: Readonly<Record<Exclude<BiddingStyleId, 'standard'>, BidCardSection>> = {
  dasher: {
    id: 'style',
    title: 'Style: aggressive (where this player differs from the rest of the card)',
    rows: [
      { label: 'Openings', value: 'One of a suit on 11+ HCP (9–10 by the Rule of 19)' },
      { label: 'Preempts', value: 'Weak twos and three-bids on 4–11 HCP; three of a six-card major when not vulnerable (8 HCP or fewer); weak jump overcalls from 4 HCP' },
      { label: 'Competition', value: 'A point lighter: overcalls on 7+ at the 1 level and 9+ at the 2 level, a 14–18 1NT overcall, takeout doubles on 12+; penalty doubles with 21+ between the hands' },
      { label: 'Games', value: 'A point sooner: 3NT over 1NT on 9 and over 2NT on 4; game raises on 12 points' },
      { label: 'Slams', value: 'A point sooner: over 1NT, 4NT on 15–16 and 6NT on 17+' },
      { label: 'Sacrifices', value: 'Bids five over their game on a big fit (nine trumps or more) when the vulnerability allows' },
      { label: 'Leads', value: 'Active: fourth best from the longest suit against suit contracts too' },
    ],
  },
  anchor: {
    id: 'style',
    title: 'Style: cautious (where this player differs from the rest of the card)',
    rows: [
      { label: 'Preempts', value: 'Weak twos and three-bids want two of the top three honours; weak jump overcalls from 6 HCP' },
      { label: 'Competition', value: 'A point sounder: overcalls on 9+ at the 1 level and 11+ at the 2 level, a 16–18 1NT overcall, takeout doubles on 14+; penalty doubles with 23+ between the hands' },
      { label: 'Games', value: 'A point later: 3NT over 1NT on 11 (2NT invites on 8–10) and over 2NT on 6; game raises on 14 points' },
      { label: 'Slams', value: 'A point later: over 1NT, 4NT on 17–18 and 6NT on 19+. Slams on high cards, never on shape alone' },
      { label: 'Leads', value: 'Passive: a safe lead or a trump; no singleton lead for a ruff' },
    ],
  },
};

/** The card a bot plays under `system` in `style` — what the bidder does, line by line. */
export function botBidCard(system: BiddingSystemId, style: BiddingStyleId = 'standard'): BidCard {
  if (style !== 'standard') {
    const plain = botBidCard(system);
    return { ...plain, system: `${plain.system}, ${style === 'dasher' ? 'aggressive' : 'cautious'} style`, sections: [STYLE_SECTIONS[style], ...plain.sections] };
  }
  if (system === 'forcingClub') {
    const sections = STANDARD_SECTIONS.flatMap((s) =>
      s.id === 'openings' ? [FORCING_CLUB_OPENINGS, FORCING_CLUB_RESPONSES] : [s],
    ).map((s) =>
      s.id === 'general'
        ? { ...s, rows: [{ label: 'System', value: 'Forcing 1♣ (balanced club): Standard American with a forcing, mostly balanced 1♣', source: 'polishClub' as const }, ...s.rows.slice(1)] }
        : s,
    );
    return { system: 'Forcing 1♣ (balanced club)', sections, notes: '' };
  }
  return { system: 'Standard American', sections: STANDARD_SECTIONS, notes: '' };
}

// ── The player's own card ───────────────────────────────────────────────────

export const MY_BID_CARD_KEY = 'trystero:bidcard';

export interface MyBidCard extends BidCard {
  /** The preset the card started from. */
  readonly basedOn: BiddingSystemId;
}

/** A fresh card for the player, copied from a preset. */
export function presetCard(system: BiddingSystemId): MyBidCard {
  return { ...botBidCard(system), basedOn: system };
}

/** Parse a stored card defensively: anything malformed falls back to the preset. */
export function parseMyBidCard(raw: string | null): MyBidCard | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<MyBidCard>;
    if (typeof v !== 'object' || v === null || !Array.isArray(v.sections)) return null;
    const basedOn: BiddingSystemId = v.basedOn === 'forcingClub' ? 'forcingClub' : 'sa';
    const sections: BidCardSection[] = [];
    for (const s of v.sections as unknown[]) {
      const sec = s as Partial<BidCardSection>;
      if (typeof sec?.id !== 'string' || typeof sec.title !== 'string' || !Array.isArray(sec.rows)) continue;
      const rows: BidCardRow[] = [];
      for (const r of sec.rows as unknown[]) {
        const row = r as Partial<BidCardRow>;
        if (typeof row?.label !== 'string' || typeof row.value !== 'string') continue;
        rows.push({
          label: row.label.slice(0, 80),
          value: row.value.slice(0, 400),
          ...(typeof row.source === 'string' && row.source in SOURCES ? { source: row.source } : {}),
        });
      }
      sections.push({ id: sec.id.slice(0, 40), title: sec.title.slice(0, 80), rows });
    }
    return {
      basedOn,
      system: typeof v.system === 'string' ? v.system.slice(0, 80) : botBidCard(basedOn).system,
      sections,
      notes: typeof v.notes === 'string' ? v.notes.slice(0, 2000) : '',
    };
  } catch {
    return null;
  }
}

export function loadMyBidCard(): MyBidCard | null {
  try {
    return parseMyBidCard(window.localStorage.getItem(MY_BID_CARD_KEY));
  } catch {
    return null;
  }
}

export function saveMyBidCard(card: MyBidCard): void {
  try {
    window.localStorage.setItem(MY_BID_CARD_KEY, JSON.stringify(card));
  } catch {
    // Storage blocked: the card lives for this page only.
  }
}

export function clearMyBidCard(): void {
  try {
    window.localStorage.removeItem(MY_BID_CARD_KEY);
  } catch {
    // ignore
  }
}
