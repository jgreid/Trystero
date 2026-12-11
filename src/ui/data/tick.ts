// The one sound the table makes: a short, soft tick when the turn comes to
// the player. Off unless they turn it on (Settings → Visual), and fetched only
// then. Two quick sine partials with a fast decay: a tap on wood, not a beep.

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
