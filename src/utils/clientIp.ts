import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

/**
 * 获取客户端 IP 地址
 * 直接使用 TCP 连接地址，避免客户端伪造转发头绕过限流
 */
function getClientIP(c: Context): string {
  try {
    const info = getConnInfo(c);
    const raw = info.remote.address ?? 'unknown';

    return raw.replace(/^::ffff:/, '');
  } catch {
    return 'unknown';
  }
}

export { getClientIP };
