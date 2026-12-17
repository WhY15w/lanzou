import { TtlCache } from '../utils/cache.js';
import { getErrorMessage } from '../utils/error.js';
import { parseLanzouUrl } from '../utils/lanzou/lanzouParser.js';
import { reply } from '../utils/reply/reply.js';
import type { ParseResult } from '../utils/types.js';
import { Hono } from 'hono';

const router = new Hono();

const parseCache = new TtlCache<ParseResult>(10 * 60 * 1000, 500);
const inflight = new Map<string, Promise<ParseResult>>();

function generateCacheKey(
  url: string,
  pwd: string | undefined,
  type: string,
): string {
  return `${url}:${pwd || 'no-pwd'}:${type}`;
}

router.get('/', async (c) => {
  const url = c.req.query('url');

  if (!url) {
    return c.json(reply(1, '缺少url参数'));
  }

  const pwd = c.req.query('pwd');
  const type = c.req.query('type') || 'json';
  const cacheKey = generateCacheKey(url, pwd, type);

  try {
    let data = parseCache.get(cacheKey);

    if (!data) {
      let pending = inflight.get(cacheKey);

      if (!pending) {
        pending = parseLanzouUrl({ url, pwd, type }).finally(() => {
          inflight.delete(cacheKey);
        });
        inflight.set(cacheKey, pending);
      }

      data = await pending;

      if (data.code === 0) parseCache.set(cacheKey, data);
    }

    if (data.code === 0 && 'redirect' in data.data && data.data.redirect) {
      return c.redirect(data.data.redirect);
    }

    return c.json(data);
  } catch (error) {
    return c.json(reply(1, '获取信息失败', getErrorMessage(error)));
  }
});

export default router;
