import { sleep } from './delay.js';
import axios from 'axios';

/** 蓝奏在请求过频/风控拦截时会回 409（偶尔 429），属于域名级限流 */
const RATE_LIMIT_STATUSES = new Set([409, 429]);
/** 限流封锁约 10 秒才解除，退避要覆盖整个窗口，否则重试仍会撞在封锁期 */
const RATE_LIMIT_DELAY = 10_000;

/** 所有可用域名都已被限流时抛出，重试没有意义，交给调用方稍后再来 */
class LanzouRateLimitError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'LanzouRateLimitError';
  }
}

interface RetryOptions {
  attempts?: number;
  baseDelay?: number;
  jitter?: number;
  /** 覆盖限流时的固定退避，测试里传 0 */
  rateLimitDelay?: number;
}

function getErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

function isRateLimitError(error: unknown): boolean {
  if (error instanceof LanzouRateLimitError) return true;

  const status = getErrorStatus(error);

  return status != null && RATE_LIMIT_STATUSES.has(status);
}

/** 网络错误/超时、限流、5xx 可以再试；解析类错误重试也不会变好 */
function isTransientError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;

  const status = error.response?.status;

  if (status == null) return true;

  return (
    status === 408 ||
    RATE_LIMIT_STATUSES.has(status) ||
    status === 425 ||
    status >= 500
  );
}

/** 指数退避重试临时失败；限流单独用更长的固定退避，重试之间带随机抖动 */
async function retryTransient<T>(
  task: () => Promise<T>,
  {
    attempts = 3,
    baseDelay = 1500,
    jitter = 400,
    rateLimitDelay = RATE_LIMIT_DELAY,
  }: RetryOptions = {},
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await task();
    } catch (error) {
      lastError = error;

      if (attempt === attempts || !isTransientError(error)) throw error;

      const status = getErrorStatus(error);
      const wait = isRateLimitError(error)
        ? rateLimitDelay + Math.floor(Math.random() * jitter)
        : baseDelay * 2 ** (attempt - 1) + Math.floor(Math.random() * jitter);

      console.warn(
        `蓝奏请求暂时失败${status ? `（${status}）` : ''}，${wait}ms 后重试（${attempt}/${attempts}）`,
      );
      await sleep(wait);
    }
  }

  throw lastError;
}

export {
  LanzouRateLimitError,
  isRateLimitError,
  isTransientError,
  retryTransient,
};
