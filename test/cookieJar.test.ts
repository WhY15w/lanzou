import {
  mergeSetCookie,
  serializeCookies,
} from '../src/utils/lanzou/cookieJar.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('mergeSetCookie merges cookies without dropping acw_sc__v2', () => {
  const jar = new Map<string, string>([['acw_sc__v2', 'old']]);

  mergeSetCookie(jar, ['acw_sc__v2=new; Path=/; HttpOnly', 'foo=bar; Path=/']);
  assert.equal(jar.get('acw_sc__v2'), 'new');
  assert.equal(jar.get('foo'), 'bar');
  assert.equal(serializeCookies(jar), 'acw_sc__v2=new; foo=bar');
});

test('mergeSetCookie deletes expired cookies and skips malformed lines', () => {
  const jar = new Map<string, string>([
    ['a', '1'],
    ['b', '2'],
  ]);

  mergeSetCookie(jar, [
    'a=; Max-Age=0',
    'b=; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'noequals',
    '=empty',
  ]);
  assert.equal(jar.has('a'), false);
  assert.equal(jar.has('b'), false);
  assert.equal(jar.size, 0);
});
