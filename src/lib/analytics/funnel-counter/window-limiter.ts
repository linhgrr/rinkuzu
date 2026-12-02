/**
 * Per-key request cap over a fixed clock window, in memory (RIN-2076). The
 * whole map is dropped when the window changes, so it holds at most one
 * window's keys, and never more than `maxKeys`: once full, a new key is refused
 * until the next window, so a flood of distinct addresses cannot grow memory.
 * Keys are never stored elsewhere or logged.
 */
interface WindowLimiterOptions {
  readonly limit: number;
  readonly windowMs: number;
  readonly maxKeys: number;
  readonly now?: () => number;
}

export class WindowLimiter {
  private window = Number.NaN;
  private counts = new Map<string, number>();
  private readonly now: () => number;

  constructor(private readonly options: WindowLimiterOptions) {
    this.now = options.now ?? Date.now;
  }

  /** True when `key` is under its cap this window; the call itself uses one. */
  tryTake(key: string): boolean {
    const window = Math.floor(this.now() / this.options.windowMs);
    if (window !== this.window) {
      this.window = window;
      this.counts = new Map();
    }
    const used = this.counts.get(key) ?? 0;
    if (used >= this.options.limit) return false;
    if (used === 0 && this.counts.size >= this.options.maxKeys) return false;
    this.counts.set(key, used + 1);
    return true;
  }
}
