import { SlidingWindowLimiter } from '../src/utils/lanzou/rateLimiter.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('SlidingWindowLimiter enforces min interval and window cap', () => {
  const limiter = new SlidingWindowLimiter(10_000, 3, 600);

  assert.equal(limiter.reserve(0), 0);
  assert.equal(limiter.reserve(0), 600);
  assert.equal(limiter.reserve(0), 1200);
  assert.equal(limiter.reserve(0), 10_000);

  limiter.reset();
  assert.equal(limiter.reserve(0), 0);
});
