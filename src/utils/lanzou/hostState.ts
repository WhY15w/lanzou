/**
 * 409 是蓝奏的域名级限流：被拦的域名短期内再打只会继续 409，而其它镜像域名
 * 不受影响。记住被拦域名和上次成功的域名，让后续请求优先走可用的那个。
 */
const COOLDOWN_MS = 60_000;

const cooldowns = new Map<string, number>();
let preferredHost: string | null = null;

function isHostCooling(origin: string): boolean {
  const until = cooldowns.get(origin);

  if (until == null) return false;

  if (until > Date.now()) return true;

  cooldowns.delete(origin);

  return false;
}

function markHostBlocked(origin: string): void {
  cooldowns.set(origin, Date.now() + COOLDOWN_MS);

  if (preferredHost === origin) preferredHost = null;
}

function markHostOk(origin: string): void {
  cooldowns.delete(origin);
  preferredHost = origin;
}

/**
 * 上次成功的域名排最前；冷却中的域名直接跳过（由调用方决定没有可用域名时怎么处理）
 */
function orderHosts(hosts: string[]): string[] {
  const preferred = preferredHost;

  return hosts
    .filter((host) => !isHostCooling(host))
    .sort((a, b) => {
      if (a === preferred) return -1;

      if (b === preferred) return 1;

      return 0;
    });
}

export { markHostBlocked, markHostOk, orderHosts };
