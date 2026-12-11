/**
 * Kayan pencere hız sınırlayıcı: her `windowMs` içinde en fazla `limit` istek.
 * Paraşüt Temel paket: 10 saniyede 10 istek. Tek bir worker süreci için tasarlandı.
 */
export class SlidingWindowLimiter {
  private stamps: number[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Bir istek hakkı açılana kadar bekler. Çağrılar sırayla işlenir. */
  acquire(): Promise<void> {
    const next = this.queue.then(() => this.take());
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** 429 alındığında tüm istekleri verilen süre kadar durdurur. */
  pause(ms: number) {
    const until = this.now() + ms;
    this.stamps = Array.from({ length: this.limit }, () => until - this.windowMs);
  }

  private async take() {
    for (;;) {
      const t = this.now();
      this.stamps = this.stamps.filter((s) => t - s < this.windowMs);
      if (this.stamps.length < this.limit) {
        this.stamps.push(t);
        return;
      }
      const wait = this.windowMs - (t - this.stamps[0]) + 5;
      await this.sleep(Math.max(wait, 5));
    }
  }
}
