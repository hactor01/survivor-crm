import { describe, expect, it } from "vitest";
import { SlidingWindowLimiter } from "@/lib/parasut/rate-limit";

function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => { t += ms; } };
}

describe("istek sınırlayıcı", () => {
  it("10 saniyede en fazla 10 istek", async () => {
    const c = fakeClock();
    const l = new SlidingWindowLimiter(10, 10_000, c.now, c.sleep);
    const times: number[] = [];
    for (let i = 0; i < 25; i++) {
      await l.acquire();
      times.push(c.now());
    }
    for (let i = 10; i < times.length; i++) expect(times[i] - times[i - 10]).toBeGreaterThanOrEqual(10_000);
    expect(times.slice(0, 10).every((t) => t === 0)).toBe(true);
  });

  it("pause sonrası bekler", async () => {
    const c = fakeClock();
    const l = new SlidingWindowLimiter(10, 10_000, c.now, c.sleep);
    l.pause(30_000);
    await l.acquire();
    expect(c.now()).toBeGreaterThanOrEqual(30_000);
  });
});
