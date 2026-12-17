/**
 * 有上限的 TTL 缓存：按插入/访问顺序淘汰最旧条目，避免用户提交的 URL 把内存堆满。
 */
class TtlCache<T> {
  private readonly items = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
  ) {}

  get(key: string): T | undefined {
    const entry = this.items.get(key);

    if (!entry) return undefined;

    if (entry.expiresAt <= Date.now()) {
      this.items.delete(key);
      return undefined;
    }

    // 命中后移到队尾，淘汰时优先丢弃最久未使用的条目
    this.items.delete(key);
    this.items.set(key, entry);

    return entry.value;
  }

  set(key: string, value: T): void {
    this.items.delete(key);
    this.items.set(key, { value, expiresAt: Date.now() + this.ttlMs });

    while (this.items.size > this.maxEntries) {
      const oldestKey = this.items.keys().next().value;

      if (oldestKey === undefined) break;

      this.items.delete(oldestKey);
    }
  }
}

export { TtlCache };
