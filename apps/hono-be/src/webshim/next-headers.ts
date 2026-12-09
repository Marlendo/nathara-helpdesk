/** Shim: `next/headers` → request-scoped Headers from the Hono bridge. */
import { currentContext } from "./context";

export async function headers(): Promise<Headers> {
  return currentContext()?.headers ?? new Headers();
}

export async function cookies() {
  const header = currentContext()?.headers.get("cookie") ?? "";
  const jar = new Map<string, string>();
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const key = part.slice(0, i).trim();
    if (!jar.has(key)) jar.set(key, decodeURIComponent(part.slice(i + 1).trim()));
  }
  return {
    get(name: string) {
      const v = jar.get(name);
      return v === undefined ? undefined : { name, value: v };
    },
    getAll() {
      return [...jar].map(([name, value]) => ({ name, value }));
    },
    has(name: string) {
      return jar.has(name);
    },
    set() {
      /* Hono sets cookies on the response; actions do not need write-through. */
    },
    delete() {
      /* see set() */
    },
  };
}
