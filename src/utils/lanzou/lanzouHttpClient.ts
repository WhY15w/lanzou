import { getErrorMessage } from '../error.js';
import type { LanzouClient, LanzouPage } from '../types.js';
import {
  calcAcwScV2FromHtml,
  isAcwChallenge,
  upsertAcwScCookie,
} from './antiAcwScV2.js';
import { mergeSetCookie, serializeCookies } from './cookieJar.js';
import { markHostBlocked, markHostOk, orderHosts } from './hostState.js';
import { waitForLanzouSlot } from './rateLimiter.js';
import { LanzouRateLimitError, isRateLimitError } from './retry.js';
import { normalizeShareUrl, rebaseShareUrl } from './shareUrl.js';
import axios from 'axios';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';

const UserAgent =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';

/**
 * 蓝奏的域名列表：正式域名放第一位，其余旧域名只作兜底。
 * 旧域名可能 302 到 lanzoum.com，而跨域跳转会丢 cookie，直连能省掉这一跳
 */
const LANZOU_BASE_URLS = [
  'https://www.lanzoum.com',
  'https://www.lanzoux.com',
  'https://www.lanzouf.com',
  'https://www.lanzouj.com',
  'https://www.lanzouu.com',
  'https://www.lanzouw.com',
  'https://www.lanzouv.com',
  'https://www.lanzouy.com',
];

/** 直链挑战页重试次数 */
const DIRECT_LINK_MAX_ATTEMPTS = 3;

/** 直链解析只应读到体积很小的挑战页；超过该体积说明直接返回了文件本体，放弃解析 */
const DIRECT_LINK_MAX_BODY = 256 * 1024;

/** 页面最多跟随几跳重定向，防止异常域名来回跳 */
const MAX_REDIRECTS = 5;

/**
 * 通过挑战拿到的 acw_sc__v2 在进程内复用，省掉每轮爬取首次的挑战往返；
 * 即使 cookie 提前失效也只是再走一次挑战，不会出错
 */
const ACW_COOKIE_TTL = 30 * 60 * 1000;

/** 按域名缓存最近一次算出的 acw_sc__v2，新客户端直接带上，失效了再走挑战 */
const acwCookieCache = new Map<string, { value: string; expiresAt: number }>();

function toHtml(data: unknown): string {
  if (typeof data === 'string') return data;

  return Buffer.isBuffer(data) ? data.toString('utf-8') : '';
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

function getSetCookieHeaders(
  headers: AxiosResponse['headers'],
): string[] | undefined {
  const raw: unknown = headers['set-cookie'];

  if (Array.isArray(raw)) {
    return raw.filter((value): value is string => typeof value === 'string');
  }

  return typeof raw === 'string' ? [raw] : undefined;
}

/**
 * 创建带有 acw_sc__v2 自动处理的 HTTP 客户端
 * cookie 按域名隔离：切到镜像域名时不会把上一个域名的 cookie 带过去，
 * 而挑战结果通过模块级缓存传给后续的客户端
 */
function createLanzouClient({ timeout = 10000 } = {}): LanzouClient {
  const jars = new Map<string, Map<string, string>>();
  const instance = axios.create({ timeout });

  function getJar(origin: string): Map<string, string> {
    let jar = jars.get(origin);

    if (!jar) {
      jar = new Map();

      const cached = acwCookieCache.get(origin);

      if (cached && cached.expiresAt > Date.now()) {
        jar.set('acw_sc__v2', cached.value);
      }

      jars.set(origin, jar);
    }

    return jar;
  }

  instance.interceptors.request.use((config) => {
    const origin = originOf(config.url ?? '');
    const cookie = origin ? serializeCookies(getJar(origin)) : '';

    if (cookie) config.headers.Cookie = cookie;

    return config;
  });

  instance.interceptors.response.use((response) => {
    const origin = originOf(response.config.url ?? '');

    if (origin) {
      mergeSetCookie(getJar(origin), getSetCookieHeaders(response.headers));
    }

    return response;
  });

  /** 从包含 arg1 的 HTML 里计算 acw_sc__v2 并写入该域名的 cookie */
  function applyAcwCookieFromHtml(html: string, origin: string): boolean {
    if (!origin) return false;

    try {
      const v = calcAcwScV2FromHtml(html);

      if (!v) return false;

      getJar(origin).set('acw_sc__v2', v);
      acwCookieCache.set(origin, {
        value: v,
        expiresAt: Date.now() + ACW_COOKIE_TTL,
      });

      return true;
    } catch (err) {
      console.error('处理 acw_sc__v2 失败:', getErrorMessage(err));

      return false;
    }
  }

  /** 检查响应是否需要 acw_sc__v2 验证，如需要则自动处理；返回是否需要重试请求 */
  function handleAcwChallenge(data: unknown, url: string): boolean {
    const content = Buffer.isBuffer(data) ? data.toString('utf-8') : data;

    if (isAcwChallenge(content)) {
      console.log('检测到 acw_sc__v2 验证，正在处理...');

      return applyAcwCookieFromHtml(content, originOf(url));
    }

    return false;
  }

  /** 409 是域名级限流，任何请求撞上都先把该域名冷却，后续请求换域名走 */
  async function send<T>(url: string, request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (err) {
      if (isRateLimitError(err)) markHostBlocked(originOf(url));

      throw err;
    }
  }

  /** 带有 acw_sc__v2 自动重试的 GET 请求 */
  async function getWithAcwRetry(
    url: string,
    config: AxiosRequestConfig = {},
  ): Promise<AxiosResponse> {
    await waitForLanzouSlot();

    let response = await send(url, () => instance.get(url, config));

    if (handleAcwChallenge(response.data, url)) {
      await waitForLanzouSlot();
      response = await send(url, () => instance.get(url, config));
    }

    return response;
  }

  /** 带有 acw_sc__v2 自动重试的 POST 请求 */
  async function postWithAcwRetry(
    url: string,
    data: unknown,
    config: AxiosRequestConfig = {},
  ): Promise<AxiosResponse> {
    await waitForLanzouSlot();

    let response = await send(url, () => instance.post(url, data, config));

    if (handleAcwChallenge(response.data, url)) {
      await waitForLanzouSlot();
      response = await send(url, () => instance.post(url, data, config));
    }

    return response;
  }

  /**
   * 请求单个页面，逐跳跟随重定向并返回落地地址
   * 自己跟跳转是为了让 cookie 一起走到新域名上：follow-redirects 跨域会丢 Cookie，
   * acw_sc__v2 就白算了
   */
  async function fetchPage(url: string): Promise<LanzouPage> {
    let current = url;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await getWithAcwRetry(current, {
        headers: getHeaders(current),
        maxRedirects: 0,
        // 302 要当正常响应读 location，4xx/5xx 仍按失败抛出
        validateStatus: (status) => status < 400,
      });
      const html = toHtml(response.data);

      // 带 cookie 重试过一次仍是挑战页，说明这次算出的 cookie 没被放行
      if (isAcwChallenge(html)) throw new Error('acw_sc__v2 校验未通过');

      const rawLocation = response.headers.location;
      const location =
        typeof rawLocation === 'string' ? rawLocation : undefined;

      if (!location) return { html, url: current };

      current = new URL(location, current).href;
    }

    throw new Error('重定向次数过多');
  }

  /**
   * 打开分享/目录页：按可用域名依次尝试，返回最终页面与落地地址
   * 域名兜底只覆盖"页面打不开"；页面打开后的解析/接口错误换域名也不会更好
   */
  async function openSharePage(input: string): Promise<LanzouPage> {
    const shareUrl = normalizeShareUrl(input);
    const hosts = orderHosts(LANZOU_BASE_URLS);
    let lastError: Error | undefined;
    let allRateLimited = true;

    if (!hosts.length) {
      throw new LanzouRateLimitError('蓝奏云请求过于频繁，请稍后再试');
    }

    for (const baseUrl of hosts) {
      try {
        const page = await fetchPage(rebaseShareUrl(shareUrl, baseUrl));

        markHostOk(originOf(page.url));

        return page;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        if (!isRateLimitError(err)) allRateLimited = false;

        console.warn(`${baseUrl} 请求失败:`, getErrorMessage(err) || err);
      }
    }

    // 全是被限流时重试只会继续撞墙，抛非临时错误让调用方直接收工
    if (allRateLimited) {
      throw new LanzouRateLimitError('蓝奏云请求过于频繁，请稍后再试', {
        cause: lastError,
      });
    }

    throw lastError ?? new Error('蓝奏云页面请求失败');
  }

  return { openSharePage, getWithAcwRetry, postWithAcwRetry };
}

/** 直链请求的浏览器化请求头，对齐参考实现 hanximeng/LanzouAPI 的 MloocCurlHead */
const DIRECT_LINK_HEADERS: Record<string, string> = {
  'User-Agent': UserAgent,
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'max-age=0',
  'Upgrade-Insecure-Requests': '1',
  'X-Requested-With': 'mark.via',
};

/**
 * 解析 /file/ 跳转链接对应的最终直链
 *
 * 蓝奏云 CDN 对缺少浏览器特征的请求会先返回阿里云 ESA 挑战页（200 + var arg1），
 * 带上算出的 acw_sc__v2 重试后才会 302 到真正可下载的地址；
 * 全程不能跟随跳转，否则会直接下载整个文件。
 * 解析失败返回空串，由调用方回退到跳转链接。
 */
async function resolveDirectUrl(url: string): Promise<string> {
  let cookie = '';

  for (let attempt = 0; attempt < DIRECT_LINK_MAX_ATTEMPTS; attempt++) {
    let response: AxiosResponse<unknown>;

    await waitForLanzouSlot();

    try {
      response = await axios.get<unknown>(url, {
        headers: cookie
          ? { ...DIRECT_LINK_HEADERS, Cookie: cookie }
          : DIRECT_LINK_HEADERS,
        maxRedirects: 0,
        maxContentLength: DIRECT_LINK_MAX_BODY,
        validateStatus: () => true,
        timeout: 10000,
      });
    } catch (err) {
      console.warn('解析最终直链失败:', getErrorMessage(err));

      return '';
    }

    const rawLocation = response.headers.location;
    const location = typeof rawLocation === 'string' ? rawLocation : undefined;

    if (location) return location;

    // 走到这里只可能是挑战页：文件本体已被 maxContentLength 拦下
    const acwScV2 = calcAcwScV2FromHtml(toHtml(response.data));

    if (!acwScV2) return '';

    cookie = upsertAcwScCookie(cookie, acwScV2);
  }

  return '';
}

/**
 * 获取请求头
 */
function getHeaders(referer: string): Record<string, string> {
  return {
    'User-Agent': UserAgent,
    Referer: referer,
    Connection: 'Keep-Alive',
    Accept: '*/*',
    'Accept-Language': 'zh-cn',
  };
}

export { createLanzouClient, getHeaders, resolveDirectUrl };
