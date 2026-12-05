// FeedbackLog — the one Durable Object that keeps playtest feedback (the
// "how was that hand?" thumbs, src/wire/feedback.ts). The Worker validates a
// submission and forwards it here; there is a single instance
// (`idFromName('feedback')`), so every entry lands in one place and a read is
// one list.
//
// Storage: one key per entry, `e:<client id>`, plus a `count`. A second send
// with the same id (the tester added a note after the thumb) updates that
// entry and keeps its first-arrival time. The count caps the store at
// MAX_FEEDBACK_ENTRIES, so a flood fills it rather than growing it without
// bound; the admin export-then-clear (DELETE /admin/feedback) empties it.
// A friends-and-family playtest writes a few hundred entries.
//
// Routes (internal: only the Worker's fetch reaches a Durable Object):
//   POST /add    body: FeedbackSubmission (already validated) → 204, 507 when full
//   GET  /list   → FeedbackEntry[] oldest first
//   POST /clear  → 204, every entry gone

import type { FeedbackEntry, FeedbackSubmission } from '../../src/wire/feedback.js';

export const MAX_FEEDBACK_ENTRIES = 20_000;
export const FEEDBACK_ENTRY_PREFIX = 'e:';
export const FEEDBACK_COUNT_KEY = 'count';

export class FeedbackLog implements DurableObject {
  constructor(
    private readonly state: DurableObjectState,
    _env?: unknown,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/add' && request.method === 'POST') return this.add((await request.json()) as FeedbackSubmission);
    if (path === '/list' && request.method === 'GET') return this.list();
    if (path === '/clear' && request.method === 'POST') {
      await this.state.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    return new Response('not found', { status: 404 });
  }

  private async add(submission: FeedbackSubmission, now: number = Date.now()): Promise<Response> {
    const storage = this.state.storage;
    const key = `${FEEDBACK_ENTRY_PREFIX}${submission.id}`;
    const existing = await storage.get<FeedbackEntry>(key);
    if (existing !== undefined) {
      // The note after the thumb, or a changed mind: same entry, first time kept.
      await storage.put(key, { ...submission, ts: existing.ts, updated: now } satisfies FeedbackEntry);
      return new Response(null, { status: 204 });
    }
    const count = (await storage.get<number>(FEEDBACK_COUNT_KEY)) ?? 0;
    if (count >= MAX_FEEDBACK_ENTRIES) return new Response('feedback store is full', { status: 507 });
    await storage.put({ [key]: { ...submission, ts: now } satisfies FeedbackEntry, [FEEDBACK_COUNT_KEY]: count + 1 });
    return new Response(null, { status: 204 });
  }

  private async list(): Promise<Response> {
    const map = await this.state.storage.list<FeedbackEntry>({ prefix: FEEDBACK_ENTRY_PREFIX });
    const entries = [...map.values()].sort((a, b) => a.ts - b.ts);
    return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json' } });
  }
}
