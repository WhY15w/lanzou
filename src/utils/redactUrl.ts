const SENSITIVE_QUERY_KEYS = new Set([
  'secret',
  'token',
  'code',
  'pwd',
  'password',
  'pass',
  'key',
  'sign',
  'nonce',
]);

/** 保留路径与普通查询参数，敏感参数值替换为 [REDACTED] */
function redactUrl(raw: string): string {
  try {
    const url = new URL(raw, 'http://localhost');

    for (const key of Array.from(url.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        url.searchParams.set(key, '[REDACTED]');
      }
    }

    return `${url.pathname}${url.search}`;
  } catch {
    return '[invalid-url]';
  }
}

export { redactUrl };
