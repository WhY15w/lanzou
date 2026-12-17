import { getClientIP } from '../utils/clientIp.js';
import type { Context } from 'hono';

const DEFAULT_PORT = 1103;
const envPort = Number.parseInt(process.env.PORT ?? '', 10);

export const PORT =
  Number.isInteger(envPort) && envPort > 0 && envPort < 65536
    ? envPort
    : DEFAULT_PORT;

export const rateLimit = {
  windowMs: 15 * 60 * 1000,
  limit: 300,
  keyGenerator: (c: Context) => getClientIP(c),
};

const config = {
  PORT,
  rateLimit,
};

export default config;
