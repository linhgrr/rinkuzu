/**
 * In-memory daily funnel counters (RIN-1953). Counting is a synchronous `Map`
 * increment, so it never delays a response. A timer (unref'd, so it never keeps
 * the process alive) hands everything counted so far to `sink` at most every
 * `intervalMs`, as one batch. If the sink fails the batch is dropped, not put
 * back: a database outage must not grow memory, and a missing minute of counts
 * is cheaper than an unbounded map. At most one warning per minute is logged.
 */
export const FUNNEL_COUNT_KINDS = [
  'page_load',
  'guest_draft_started',
  'guest_quiz_start',
  'guest_quiz_halfway',
] as const;
type FunnelCountKind = (typeof FUNNEL_COUNT_KINDS)[number];

export interface FunnelCountKey {
  /** UTC day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly kind: FunnelCountKind;
  /** Page loads only, else `''`. */
  readonly routeGroup: string;
  /** Page loads only, else `''`. */
  readonly locale: string;
  readonly utmSource: string;
  /** Page loads only, else `''`. */
  readonly referrerType: string;
  /**
   * Guest drafts only (`pdf`, `text`, `image`, or `pdf_trimmed` for a PDF the browser
   * trimmed to 10 pages, RIN-2073), else `''`.
   */
  readonly source: string;
}

/**
 * `source` of a guest PDF draft trimmed in the browser (RIN-2073). A value of the existing
 * key rather than a new key field, so the unique index on the daily counts stays as it is.
 */
export const TRIMMED_PDF_DRAFT_SOURCE = 'pdf_trimmed';

export interface FunnelCountEntry extends FunnelCountKey {
  readonly count: number;
}

export type FunnelSink = (entries: FunnelCountEntry[]) => Promise<void>;

interface AggregatorOptions {
  readonly intervalMs?: number;
  readonly warnIntervalMs?: number;
  readonly now?: () => Date;
  readonly warn?: (message: string) => void;
}

function utcDayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class FunnelAggregator {
  private counts = new Map<string, FunnelCountEntry>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastWarnAt = Number.NEGATIVE_INFINITY;
  private readonly intervalMs: number;
  private readonly warnIntervalMs: number;
  private readonly now: () => Date;
  private readonly warn: (message: string) => void;

  constructor(
    private readonly sink: FunnelSink,
    options: AggregatorOptions = {},
  ) {
    this.intervalMs = options.intervalMs ?? 60_000;
    this.warnIntervalMs = options.warnIntervalMs ?? 60_000;
    this.now = options.now ?? (() => new Date());
    this.warn = options.warn ?? ((message) => console.warn(message));
  }

  /** Synchronous and non-throwing. `day` is taken from the clock. */
  record(key: Omit<FunnelCountKey, 'day'>): void {
    try {
      const full: FunnelCountKey = { day: utcDayOf(this.now()), ...key };
      const id = [
        full.day,
        full.kind,
        full.routeGroup,
        full.locale,
        full.utmSource,
        full.referrerType,
        full.source,
      ].join('|');
      const entry = this.counts.get(id);
      this.counts.set(id, { ...full, count: (entry?.count ?? 0) + 1 });
      this.ensureTimer();
    } catch {
      /* counting must never reach a request */
    }
  }

  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.flush(), this.intervalMs);
    this.timer.unref?.();
  }

  /** Sends everything counted so far in one batch. Never throws. */
  async flush(): Promise<void> {
    if (this.counts.size === 0) return;
    const batch = [...this.counts.values()];
    this.counts = new Map();
    try {
      await this.sink(batch);
    } catch (error) {
      const at = this.now().getTime();
      if (at - this.lastWarnAt >= this.warnIntervalMs) {
        this.lastWarnAt = at;
        const reason = error instanceof Error ? error.name : 'unknown';
        this.warn(`[funnel-counter] flush failed (${reason}); dropped ${batch.length} rows`);
      }
    }
  }
}
