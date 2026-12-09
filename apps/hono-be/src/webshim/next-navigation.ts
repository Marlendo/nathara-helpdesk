/** Shim: `next/navigation` → typed control-flow signals caught by the bridge. */
import { ActionNotFound, ActionRedirect } from "./context";

export function redirect(url: string, mode?: "replace" | "push"): never {
  throw new ActionRedirect(url, mode === "replace");
}

export function permanentRedirect(url: string): never {
  throw new ActionRedirect(url, true);
}

export function notFound(): never {
  throw new ActionNotFound();
}

/** `useRouter`/`usePathname` are not used by server actions. */
export function useRouter(): never {
  throw new Error("useRouter is not available in server actions");
}
