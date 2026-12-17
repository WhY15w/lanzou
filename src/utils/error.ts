interface ErrorLike {
  message?: unknown;
  [key: string]: unknown;
}

function isErrorLike(value: unknown): value is ErrorLike {
  return typeof value === 'object' && value !== null;
}

/** 安全取异常信息；非 Error 的抛出值用 String() 兜底，保证日志里一定有内容 */
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (isErrorLike(error) && typeof error.message === 'string') {
    return error.message;
  }

  return String(error);
}

export { getErrorMessage };
