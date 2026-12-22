// The blind voice test (bin/voice-test.ts), with the call to Claude replaced
// by a fake: its matches are real ones the app's own code describes and the
// Worker's validation accepts; every model is asked the same prompt; the
// answers are laid out under letters whose order the key records; the spend
// stops at --max-usd; and the arguments refuse a model with no price.

import { describe, expect, it } from 'vitest';
import { castOfThree, parseVoiceArgs, runVoices, voiceItems } from '../bin/voice-test.js';
import type { Talk } from '../src/server/claudeTalk.js';
import { parseMatchRequest, roleOf } from '../src/wire/regulars.js';

const REPLY = { closing: 'A fair night.', notes: ['You hold the queen back.'], soon: 'Back so soon?', later: 'Look who it is.' };
const fake: Talk = async () => ({ output: REPLY, inputTokens: 1000, outputTokens: 200 });

describe('the voice test', () => {
  it('casts three regulars with three different roles', () => {
    expect(new Set(castOfThree().map((n) => roleOf(n).id)).size).toBe(3);
  });

  it('describes real matches the Worker would accept, half of them with a history', () => {
    const items = voiceItems(6);
    expect(items).toHaveLength(6);
    for (const { request } of items) {
      const parsed = parseMatchRequest(JSON.parse(JSON.stringify(request)));
      expect(parsed.ok ? 'ok' : parsed.error).toBe('ok');
      expect(request.hands.length).toBeGreaterThan(1);
    }
    expect(items.filter((i) => i.request.notes.length > 0)).toHaveLength(3);
    expect(new Set(items.map((i) => i.request.game)).size).toBe(2);
    // The same matches every run: the test is repeatable.
    expect(voiceItems(6)).toEqual(items);
  });

  it('asks every model the same thing and hides which answered', async () => {
    const asked: string[] = [];
    const talk: Talk = async (key, call) => {
      asked.push(`${call.model}|${call.user}`);
      return fake(key, call);
    };
    const args = parseVoiceArgs(['--items=4']);
    const run = await runVoices(args, talk);
    expect(asked).toHaveLength(4 * args.models.length);
    expect(new Set(asked.map((a) => a.split('|')[1])).size).toBe(4);
    expect(run.blind).not.toMatch(/claude-(haiku|sonnet|opus)-\d/);
    expect(run.key.matches).toHaveLength(4);
    for (const key of run.key.matches) expect(Object.values(key).sort()).toEqual([...args.models].sort());
    for (const model of args.models) expect(run.key.cost[model]!.calls).toBe(4);
    // Opus 5.6: 1,000 in and 200 out is $0.008 a call.
    expect(run.key.cost['claude-opus-5-6']!.usd).toBeCloseTo(0.032, 6);
  });

  it('stops asking at the spending limit', async () => {
    const run = await runVoices(parseVoiceArgs(['--items=4', '--models=claude-opus-5-6', '--max-usd=0.01']), fake);
    expect(run.key.cost['claude-opus-5-6']!.calls).toBe(2);
    expect(run.key.cost['claude-opus-5-6']!.silent).toBe(2);
    expect(run.blind).toContain('_No answer._');
  });

  it('refuses a model it cannot price and an argument it does not know', () => {
    expect(() => parseVoiceArgs(['--models=some-future-model'])).toThrow(/no price/);
    expect(() => parseVoiceArgs(['--key=sk-nope'])).toThrow(/unknown/);
    expect(parseVoiceArgs(['--dry', '--items=3']).dry).toBe(true);
  });
});
