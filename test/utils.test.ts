import { TtlCache } from '../src/utils/cache.js';
import { redactUrl } from '../src/utils/redactUrl.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('TtlCache bounds entries and drops expired values', async () => {
  const cache = new TtlCache<number>(10, 2);

  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(cache.get('a'), undefined);
});

test('redactUrl hides sensitive query values', () => {
  const redacted = redactUrl(
    'http://localhost/lanzou/?url=https%3A%2F%2Fwww.lanzoux.com%2Fiabc&pwd=1234&type=json',
  );

  assert.match(redacted, /^\/lanzou\/\?/);
  assert.ok(redacted.includes('pwd=%5BREDACTED%5D'));
  assert.ok(!redacted.includes('1234'));
  assert.ok(redacted.includes('type=json'));
});
