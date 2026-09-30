// sanitizeDisplayName (R23): what a name may be, on both ends of the wire.

import { describe, expect, it } from 'vitest';
import { sanitizeDisplayName } from '../../src/wire/displayName.js';
import { MAX_IDENTITY_LENGTH } from '../../src/wire/types.js';

describe('sanitizeDisplayName', () => {
  it('passes an ordinary name through, trimmed', () => {
    expect(sanitizeDisplayName('Ada')).toBe('Ada');
    expect(sanitizeDisplayName('  Ada Lovelace  ')).toBe('Ada Lovelace');
  });
  it('collapses runs of whitespace, including newlines and tabs', () => {
    expect(sanitizeDisplayName('Ada \n\t  Lovelace')).toBe('Ada Lovelace');
  });
  it('strips control and format characters (a zero-width joiner cannot impersonate a name)', () => {
    expect(sanitizeDisplayName('A\u0000d\u0007a​‍﻿')).toBe('Ada');
    expect(sanitizeDisplayName('Ada​')).toBe(sanitizeDisplayName('Ada'));
  });
  it('keeps letters from any script and emoji', () => {
    expect(sanitizeDisplayName('Zoë 王 🃏')).toBe('Zoë 王 🃏');
  });
  it('caps at MAX_IDENTITY_LENGTH and trims what the cut leaves', () => {
    const long = `${'a'.repeat(MAX_IDENTITY_LENGTH - 1)} bcd`;
    expect(sanitizeDisplayName(long)).toBe('a'.repeat(MAX_IDENTITY_LENGTH - 1));
    expect(sanitizeDisplayName('x'.repeat(200))!.length).toBe(MAX_IDENTITY_LENGTH);
  });
  it('is undefined for nothing, an empty string, whitespace or only stripped characters', () => {
    expect(sanitizeDisplayName(undefined)).toBeUndefined();
    expect(sanitizeDisplayName(null)).toBeUndefined();
    expect(sanitizeDisplayName('')).toBeUndefined();
    expect(sanitizeDisplayName('   ')).toBeUndefined();
    expect(sanitizeDisplayName('​\u0000')).toBeUndefined();
  });
});
