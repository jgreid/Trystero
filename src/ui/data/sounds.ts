// The table's sounds, all off unless the player turns sound on (Settings →
// Visual) and fetched only then. Every one is made here from a few sine and
// triangle notes: no recording is shipped, so there is nothing to download
// and nothing to credit. They are soft and short on purpose (a card room, not
// an arcade): nothing is louder than the your-turn tick, and only the two
// match endings last longer than a third of a second.
//
// What each one is for is in `tableSounds.ts` (card, ours, theirs, turn) and
// in the hand summary (won, lost: the end of a match).

export type SoundName = 'turn' | 'card' | 'ours' | 'theirs' | 'won' | 'lost';

export interface Note {
  /** Pitch at the start, in hertz, and where it slides to by the end (absent: it holds). */
  readonly hz: number;
  readonly to?: number;
  /** Seconds after the sound begins. */
  readonly at: number;
  /** Seconds the note lasts. */
  readonly for: number;
  /** Peak gain, 0 to 1. */
  readonly gain: number;
  readonly wave?: 'sine' | 'triangle';
}

export const SOUNDS: Readonly<Record<SoundName, readonly Note[]>> = {
  // A tap on wood, not a beep: two quick partials falling a fourth.
  turn: [
    { hz: 880, to: 660, at: 0, for: 0.09, gain: 0.16 },
    { hz: 1320, to: 990, at: 0, for: 0.09, gain: 0.16 },
  ],
  // A card on baize: one low, very short thud, well under the tick.
  card: [{ hz: 210, to: 120, at: 0, for: 0.06, gain: 0.08 }],
  // A trick to your side: two notes up a fourth.
  ours: [
    { hz: 587.33, at: 0, for: 0.12, gain: 0.09, wave: 'triangle' },
    { hz: 783.99, at: 0.08, for: 0.18, gain: 0.09, wave: 'triangle' },
  ],
  // A trick against you: one low note that sinks a little.
  theirs: [{ hz: 246.94, to: 220, at: 0, for: 0.2, gain: 0.09, wave: 'triangle' }],
  // A won match: a major triad going up, under a second in all.
  won: [523.25, 659.25, 783.99].map((hz, i) => ({ hz, at: i * 0.14, for: 0.5, gain: 0.14, wave: 'triangle' as const })),
  // A lost match: two notes down a minor third, quieter than the win and not a dirge.
  lost: [
    { hz: 440, at: 0, for: 0.4, gain: 0.1, wave: 'triangle' },
    { hz: 369.99, at: 0.18, for: 0.55, gain: 0.1, wave: 'triangle' },
  ],
};

/** How long a sound lasts, in seconds: what follows it in one change waits this long less its tail. */
export const soundLength = (name: SoundName): number => Math.max(...SOUNDS[name].map((n) => n.at + n.for));

let ctx: AudioContext | undefined;

/** Play one sound, `delay` seconds from now. Silent where there is no audio (an old browser, a blocked context). */
export function play(name: SoundName, delay = 0): void {
  try {
    ctx ??= new AudioContext();
    // A browser holds a new context until the page has had a gesture; by a player's turn it has.
    void ctx.resume();
    const t = ctx.currentTime + delay;
    for (const n of SOUNDS[name]) {
      const at = t + n.at;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(n.gain, at + Math.min(0.01, n.for / 4));
      g.gain.exponentialRampToValueAtTime(0.0001, at + n.for);
      g.connect(ctx.destination);
      const o = ctx.createOscillator();
      o.type = n.wave ?? 'sine';
      o.frequency.setValueAtTime(n.hz, at);
      if (n.to !== undefined) o.frequency.exponentialRampToValueAtTime(n.to, at + n.for);
      o.connect(g);
      o.start(at);
      o.stop(at + n.for + 0.02);
    }
  } catch {
    // The table is silent, as it is by default.
  }
}

/** Sounds one after another: each begins as the one before it is dying away. */
export function playAll(names: readonly SoundName[]): void {
  let at = 0;
  for (const name of names) {
    play(name, at);
    at += soundLength(name) * 0.8;
  }
}
