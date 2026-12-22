// The spend meter: what the Claude-powered regulars have cost today, so the
// deployment never spends more than its daily ceiling (Jeff: "$1 a day
// maximum").
//
// A call is RESERVED at the most it could cost before it is made, and SETTLED
// at what it did cost afterwards. A reservation that would pass the ceiling is
// refused, so the day's total cannot exceed it whatever arrives at once (a
// Durable Object handles one request at a time). A call that never settles
// (the Worker died mid-call) keeps its reservation: the meter errs towards
// spending less.
//
// One instance, one number a day (`d:<YYYY-MM-DD>`, in millionths of a
// dollar, UTC days). Nothing about a player is stored: the share one address
// may take of the day is counted in memory only and is forgotten whenever the
// object sleeps.

export const SPEND_METER_NAME = 'regulars';
export const SPEND_DAY_PREFIX = 'd:';
/** The part of a day's ceiling one address may spend, so one table cannot use up everyone's day. */
export const CLIENT_SHARE = 0.5;

export interface ReserveBody {
  readonly day: string;
  readonly micros: number;
  readonly capMicros: number;
  readonly client: string;
}

export interface SettleBody {
  readonly day: string;
  /** What was reserved, and what the call cost. */
  readonly reserved: number;
  readonly actual: number;
  readonly client: string;
}

export class SpendMeter implements DurableObject {
  private clients = new Map<string, number>();
  private clientsDay = '';

  constructor(
    private readonly state: DurableObjectState,
    _env?: unknown,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/reserve') return this.reserve((await request.json()) as ReserveBody);
    if (request.method === 'POST' && url.pathname === '/settle') return this.settle((await request.json()) as SettleBody);
    if (request.method === 'GET' && url.pathname === '/spent') {
      const day = url.searchParams.get('day') ?? '';
      return json({ day, micros: (await this.state.storage.get<number>(SPEND_DAY_PREFIX + day)) ?? 0 });
    }
    return new Response('not found', { status: 404 });
  }

  private clientSpend(day: string): Map<string, number> {
    if (this.clientsDay !== day) {
      this.clients = new Map();
      this.clientsDay = day;
    }
    return this.clients;
  }

  private async reserve(b: ReserveBody): Promise<Response> {
    const storage = this.state.storage;
    const key = SPEND_DAY_PREFIX + b.day;
    const spent = (await storage.get<number>(key)) ?? 0;
    if (spent + b.micros > b.capMicros) return json({ ok: false, why: 'day' });
    const clients = this.clientSpend(b.day);
    const mine = clients.get(b.client) ?? 0;
    if (mine + b.micros > b.capMicros * CLIENT_SHARE) return json({ ok: false, why: 'client' });
    clients.set(b.client, mine + b.micros);
    await storage.put(key, spent + b.micros);
    // Yesterday's number is of no further use.
    const old = await storage.list({ start: SPEND_DAY_PREFIX, end: key });
    if (old.size > 0) await storage.delete([...old.keys()]);
    return json({ ok: true });
  }

  private async settle(b: SettleBody): Promise<Response> {
    const storage = this.state.storage;
    const key = SPEND_DAY_PREFIX + b.day;
    const spent = (await storage.get<number>(key)) ?? 0;
    const delta = b.actual - b.reserved;
    await storage.put(key, Math.max(0, spent + delta));
    const clients = this.clientSpend(b.day);
    clients.set(b.client, Math.max(0, (clients.get(b.client) ?? 0) + delta));
    return new Response(null, { status: 204 });
  }
}

const json = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
