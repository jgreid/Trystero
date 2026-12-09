// The table "looks" under review (wide-screen pass, 2026-12-09): three takes
// on the design ethos in docs/DESIGN_ETHOS.md, beside the standing table.
// A review tool, not a setting: the choice is kept in localStorage (or taken
// from `?look=`), written to <html data-look>, and styled by looks.css. When
// one look is chosen the others, and this switch, are deleted.

import { useEffect, useState } from 'react';
import '../styles/looks.css';

const LOOKS = ['parlor', 'ledger', 'compass', 'theatre'] as const;
type Look = (typeof LOOKS)[number];
const NAME: Readonly<Record<Look, string>> = { parlor: 'Parlor', ledger: 'Ledger', compass: 'Compass', theatre: 'Theatre' };
const KEY = 'trystero:look';

const isLook = (v: unknown): v is Look => LOOKS.includes(v as Look);

function initial(): Look {
  try {
    const q = new URLSearchParams(window.location.search).get('look');
    if (isLook(q)) return q;
    const saved = window.localStorage.getItem(KEY);
    if (isLook(saved)) return saved;
  } catch {
    // No storage: the standing look.
  }
  return 'parlor';
}

export function LookSwitch() {
  const [look, setLook] = useState<Look>(initial);
  useEffect(() => {
    document.documentElement.dataset.look = look;
    try {
      window.localStorage.setItem(KEY, look);
    } catch {
      // Not kept; the look still applies to this page.
    }
  }, [look]);
  return (
    <span className="t-look-switch" role="group" aria-label="Table look">
      {LOOKS.map((l) => (
        <button key={l} type="button" aria-pressed={l === look} onClick={() => setLook(l)}>
          {NAME[l]}
        </button>
      ))}
    </span>
  );
}
