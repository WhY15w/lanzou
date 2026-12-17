import {
  isLanzouShareUrl,
  normalizeShareUrl,
  rebaseShareUrl,
} from '../src/utils/lanzou/shareUrl.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('normalizeShareUrl adds protocol and trims whitespace', () => {
  assert.equal(
    normalizeShareUrl('  www.lanzoux.com/iabc  '),
    'https://www.lanzoux.com/iabc',
  );
  assert.equal(
    normalizeShareUrl('http://www.lanzoux.com/iabc'),
    'http://www.lanzoux.com/iabc',
  );
});

test('isLanzouShareUrl anchors hostname and supports mirror domains', () => {
  assert.equal(isLanzouShareUrl('https://www.lanzoum.com/iabc'), true);
  assert.equal(isLanzouShareUrl('https://wwa.lanzouq.com:8443/iabc'), true);
  assert.equal(isLanzouShareUrl('https://example.com/lanzoux.com/iabc'), false);
  assert.equal(isLanzouShareUrl('https://lanzoux.com.evil.com/iabc'), false);
  assert.equal(isLanzouShareUrl('https://lanzoux.com/'), false);
});

test('rebaseShareUrl keeps path, query and hash on target host', () => {
  assert.equal(
    rebaseShareUrl(
      'https://www.lanzoux.com/iabc?x=1#top',
      'https://www.lanzoum.com',
    ),
    'https://www.lanzoum.com/iabc?x=1#top',
  );
});
