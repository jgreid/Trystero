// The 3.1 redesign's table settings, resolved for one table: the density for this game
// (null until the player has answered "New to this game?"), and whether a
// tap plays a card or raises it for a confirming second tap, and whether the
// player asked for the your-turn tick.

import type { GameId } from '../data/gameCatalog.js';
import type { Density, SettingsSnapshot } from '../data/persistence.js';
import { useMediaQuery } from './useMediaQuery.js';

/** A touch screen: tap-then-confirm by default. */
export const COARSE_POINTER_QUERY = '(pointer: coarse)';

export function useTableHelp(settings: SettingsSnapshot, gameId: GameId): { readonly density: Density | null; readonly confirm: boolean; readonly tick: boolean } {
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const density = settings.density?.[gameId] ?? null;
  const mode = settings.cardPlay ?? 'auto';
  return { density, confirm: mode === 'confirm' || (mode === 'auto' && coarse), tick: settings.sound === true };
}

/** `settings` with this game's density set. */
export function withDensity(settings: SettingsSnapshot, gameId: GameId, density: Density): SettingsSnapshot {
  return { ...settings, density: { ...settings.density, [gameId]: density } };
}

/**
 * Does this level count cards for the player (the pack map, the suits a seat
 * has shown out of)? Only Learn: the default, Play, leaves the counting to
 * the player, and an unanswered level is the default.
 */
export function showsAids(density: Density | null | undefined): boolean {
  return density === 'learn';
}
