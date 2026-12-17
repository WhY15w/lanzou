import config from './config/config.js';
import lanzouRouter from './routes/lanzou.js';
import { getErrorMessage } from './utils/error.js';
import { redactUrl } from './utils/redactUrl.js';
import { reply } from './utils/reply/reply.js';
import { serve } from '@hono/node-server';
import dayjs from 'dayjs';
import { Hono } from 'hono';
import { rateLimiter } from 'hono-rate-limiter';
import { cors } from 'hono/cors';

// strict: false 让 /lanzou 与 /lanzou/ 都能命中，兼容 README 与历史调用方
const app = new Hono({ strict: false });

function formatTime(): string {
  return dayjs().format('YYYY-MM-DD HH:mm:ss');
}

app.use('*', async (c, next) => {
  const start = Date.now();

  await next();

  const duration = Date.now() - start;

  c.header('x-response-time', String(duration));
  c.header('x-server-time', String(Date.now()));
  c.header('Cache-Control', 'no-store');
  console.log(
    `[${formatTime()}] ${c.req.method} ${redactUrl(c.req.url)} ${c.res.status} ${duration}ms`,
  );
});

app.use(
  '*',
  cors({
    origin: '*',
    maxAge: 7200,
    exposeHeaders: ['x-response-time', 'x-server-time'],
  }),
);

app.use(
  rateLimiter({
    ...config.rateLimit,
    statusCode: 429,
    handler: (c) => c.json(reply(429, '请求过于频繁，请稍后再试'), 429),
  }),
);

app.get('/health', (c) => {
  return c.json(reply(0, 'Server is running', { timestamp: Date.now() }));
});

app.route('/lanzou', lanzouRouter);

app.notFound((c) => {
  return c.json(reply(404, '接口不存在'), 404);
});

app.onError((err, c) => {
  console.error(`[${formatTime()}] 未捕获错误:`, err);

  const data =
    process.env.NODE_ENV === 'development'
      ? { error: getErrorMessage(err) }
      : null;

  return c.json(reply(500, '服务器内部错误', data), 500);
});

const server = serve({ fetch: app.fetch, port: config.PORT }, () => {
  console.log(
    `[${formatTime()}] Server running at http://127.0.0.1:${config.PORT}`,
  );
});

server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(`[${formatTime()}] 服务启动失败:`, error);
  process.exit(1);
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;

  shuttingDown = true;
  console.log(`[${formatTime()}] 收到 ${signal}，正在关闭服务...`);

  const forceExitTimer = setTimeout(() => {
    console.error(`[${formatTime()}] 关闭超时，强制退出`);
    process.exit(1);
  }, 10_000);

  forceExitTimer.unref();

  server.close((err) => {
    clearTimeout(forceExitTimer);

    if (err) {
      console.error(`[${formatTime()}] 关闭服务失败:`, err);
      process.exit(1);
    }

    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
