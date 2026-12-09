/** Shim: `next/cache` → record revalidation targets for the bridge response. */
import { currentContext } from "./context";

function record(path: string): void {
  const ctx = currentContext();
  if (ctx) ctx.revalidated.push(path);
}

export function revalidatePath(path: string, _type?: "page" | "layout"): void {
  record(path);
}

export function revalidateTag(_tag: string): void {
  record(`tag:${_tag}`);
}

export function unstable_cache<T extends (...args: never[]) => unknown>(fn: T): T {
  return fn;
}
