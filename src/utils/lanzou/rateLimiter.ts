import { sleep } from './delay.js';

/**
 * 蓝奏的 WAF 按域名 + IP 做频次限制：实测 10 秒窗口内约 20 次请求就会开始回
 * 409（x-tengine-error: denied by http_ratelimit），停手约 10 秒才恢复。
 * 这里压到 15 次/10 秒、每次至少间隔 600ms，给重试和用户解析留余量。
 */
const WINDOW_MS = 10_000;
const MAX_REQUESTS_PER_WINDOW = 15;
const MIN_INTERVAL_MS = 600;

/**
 * 滑动窗口限速器
 * reserve 会立即占用一个发送时刻（含未来的预订），并发调用不会挤在同一时刻；
 * 返回的是距离该时刻还需要等待的毫秒数
 */
class SlidingWindowLimiter {
  private requests: number[] = [];

  private nextAt = 0;

  constructor(
    private readonly windowMs: number,
    private readonly maxPerWindow: number,
    private readonly minIntervalMs: number,
  ) {}

  reserve(now: number): number {
    while (this.requests.length > 0) {
      const first = this.requests[0];

      if (first === undefined || now - first < this.windowMs) break;

      this.requests.shift();
    }

    let at = Math.max(now, this.nextAt);
    const first = this.requests[0];

    if (this.requests.length >= this.maxPerWindow && first !== undefined) {
      at = Math.max(at, first + this.windowMs);
    }

    this.nextAt = at + this.minIntervalMs;
    this.requests.push(at);

    return at - now;
  }

  reset(): void {
    this.requests = [];
    this.nextAt = 0;
  }
}

const limiter = new SlidingWindowLimiter(
  WINDOW_MS,
  MAX_REQUESTS_PER_WINDOW,
  MIN_INTERVAL_MS,
);

/** 所有蓝奏请求发出去之前都要先过这里，避免并发/突发把域名打进限流 */
async function waitForLanzouSlot(): Promise<void> {
  const wait = limiter.reserve(Date.now());

  if (wait > 0) await sleep(wait);
}

export { SlidingWindowLimiter, waitForLanzouSlot };
