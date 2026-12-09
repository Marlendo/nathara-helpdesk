/** React `cache()` is a per-request memo; the bridge is single-shot per action. */
export function cache<T extends (...args: never[]) => unknown>(fn: T): T {
  return fn;
}
