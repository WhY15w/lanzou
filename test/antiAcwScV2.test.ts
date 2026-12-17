import {
  calcAcwScV2FromHtml,
  upsertAcwScCookie,
} from '../src/utils/lanzou/antiAcwScV2.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('calcAcwScV2FromHtml validates 40-hex arg1 and computes cookie', () => {
  assert.equal(
    calcAcwScV2FromHtml("var arg1='0000000000000000000000000000000000000000';"),
    '3000176000856006061501533003690027800375',
  );
  assert.equal(calcAcwScV2FromHtml("var arg1='abc';"), null);
});

test('upsertAcwScCookie replaces existing challenge cookie', () => {
  assert.equal(
    upsertAcwScCookie('a=1; acw_sc__v2=old; b=2', 'new'),
    'a=1; acw_sc__v2=new; b=2',
  );
  assert.equal(upsertAcwScCookie('', 'new'), 'acw_sc__v2=new');
});
