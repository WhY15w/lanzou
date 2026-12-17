/** 只校验域名 + 路径首字符：主机名必须锚定，避免把 example.com/lanzoux.com/x 当分享页 */
const LANZOU_SHARE_PATTERN =
  /^https?:\/\/(?:[\w-]+\.)*lanzou[\w]*\.com(?::\d+)?\/[a-zA-Z0-9]/i;

/** 允许直接粘贴不带协议的分享链接：去掉首尾空白后统一成绝对地址 */
function normalizeShareUrl(input: string): string {
  const trimmed = input.trim();

  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isLanzouShareUrl(shareUrl: string): boolean {
  return LANZOU_SHARE_PATTERN.test(shareUrl);
}

/** 把分享链接挂到目标域名上：只保留 path/search/hash */
function rebaseShareUrl(shareUrl: string, baseUrl: string): string {
  const { pathname, search, hash } = new URL(shareUrl);

  return `${baseUrl}${pathname}${search}${hash}`;
}

export { isLanzouShareUrl, normalizeShareUrl, rebaseShareUrl };
