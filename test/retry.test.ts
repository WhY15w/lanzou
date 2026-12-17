import {
  LanzouRateLimitError,
  isRateLimitError,
  isTransientError,
  retryTransient,
} from '../src/utils/lanzou/retry.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

function axiosError(status?: number): Error {
  return Object.assign(new Error('request failed'), {
    isAxiosError: true,
    ...(status === undefined ? {} : { response: { status } }),
  });
}

test('error classification retries only transient/rate-limit responses', () => {
  assert.equal(isTransientError(axiosError()), true);

  for (const status of [408, 409, 425, 429, 500, 503]) {
    assert.equal(
      isTransientError(axiosError(status)),
      true,
      `status ${status}`,
    );
  }

  for (const status of [400, 403, 404]) {
    assert.equal(
      isTransientError(axiosError(status)),
      false,
      `status ${status}`,
    );
  }

  assert.equal(isTransientError(new Error('parse failed')), false);
  assert.equal(isRateLimitError(axiosError(409)), true);
  assert.equal(isRateLimitError(new LanzouRateLimitError('limited')), true);
  assert.equal(isRateLimitError(axiosError(404)), false);
});

test('retryTransient retries transient failures until success', async () => {
  let calls = 0;
  const result = await retryTransient(
    async () => {
      calls++;

      if (calls < 3) throw axiosError(503);

      return 'ok';
    },
    { attempts: 3, baseDelay: 1, jitter: 0 },
  );

  assert.equal(result, 'ok');
  assert.equal(calls, 3);
});

test('retryTransient stops immediately on non-transient errors', async () => {
  let calls = 0;

  await assert.rejects(
    retryTransient(
      async () => {
        calls++;
        throw axiosError(404);
      },
      { attempts: 3, baseDelay: 1, jitter: 0 },
    ),
    /request failed/,
  );
  assert.equal(calls, 1);
});
