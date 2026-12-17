function isExpiredCookie(setCookieLine: string): boolean {
  const maxAge = /max-age=(-?\d+)/i.exec(setCookieLine);

  if (maxAge?.[1] !== undefined) return Number(maxAge[1]) <= 0;

  const expires = /expires=([^;]+)/i.exec(setCookieLine);

  return expires?.[1] ? new Date(expires[1]).getTime() <= Date.now() : false;
}

/**
 * 合并 Set-Cookie：整体替换会把已通过挑战的 acw_sc__v2 顶掉，
 * 下一次请求又拿到挑战页
 */
function mergeSetCookie(
  jar: Map<string, string>,
  setCookie: string[] = [],
): void {
  for (const line of setCookie) {
    const [pair] = line.split(';');

    if (!pair) continue;

    const index = pair.indexOf('=');

    if (index <= 0) continue;

    const name = pair.slice(0, index).trim();

    if (isExpiredCookie(line)) {
      jar.delete(name);

      continue;
    }

    jar.set(name, pair.slice(index + 1).trim());
  }
}

function serializeCookies(jar: Map<string, string>): string {
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

export { mergeSetCookie, serializeCookies };
