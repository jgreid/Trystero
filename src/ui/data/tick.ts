// The table's two sounds, both off unless the player turns sound on (Settings
// → Visual) and fetched only then: a short, soft tick when the turn comes to
// them (two quick sine partials with a fast decay: a tap on wood, not a beep),
// and three rising notes when they win a match.

let ctx: AudioContext | undefined;

export function tick(): void {
  try {
    ctx ??= new AudioContext();
    // A browser holds a new context until the page has had a gesture; by a player's turn it has.
    void ctx.resume();
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.16, t + 0.004);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    out.connect(ctx.destination);
    for (const hz of [880, 1320]) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(hz, t);
      o.frequency.exponentialRampToValueAtTime(hz * 0.75, t + 0.08);
      o.connect(out);
      o.start(t);
      o.stop(t + 0.1);
    }
  } catch {
    // No audio here (an old browser, a blocked context): the table is silent, as it is by default.
  }
}

/** A won match: three soft notes going up (a major triad), under a second in all. */
export function chime(): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((hz, i) => {
      const at = t + i * 0.14;
      const g = ctx!.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.14, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      g.connect(ctx!.destination);
      const o = ctx!.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(hz, at);
      o.connect(g);
      o.start(at);
      o.stop(at + 0.55);
    });
  } catch {
    // Silent, as above.
  }
}
