/**
 * Request-scoped context for the web-compat layer.
 *
 * The ported server actions are the ORIGINAL, already-vetted functions from
 * apps/web/src (SA-0010 §6 "port bertahap, kontrak identik"). They read request
 * state through Next's `headers()`/`cookies()` and record `revalidatePath()`
 * side effects. Here those primitives are backed by an AsyncLocalStorage that
 * the Hono bridge populates per request — no business logic is rewritten.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type WebContext = {
  headers: Headers;
  tenantSlug: string;
  /** Paths the action asked to revalidate — the bridge reports them back. */
  revalidated: string[];
};

const storage = new AsyncLocalStorage<WebContext>();

export function runWithWebContext<T>(ctx: WebContext, fn: () => T | Promise<T>): Promise<T> {
  return storage.run(ctx, fn) as Promise<T>;
}

export function currentContext(): WebContext | null {
  return storage.getStore() ?? null;
}

/** Controls for the bridge only — not exposed to actions. */
export class ActionRedirect extends Error {
  constructor(
    public readonly url: string,
    public readonly replace = false,
  ) {
    super("NEXT_REDIRECT");
    this.name = "ActionRedirect";
  }
}

export class ActionNotFound extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
    this.name = "ActionNotFound";
  }
}

export class ActionForbidden extends Error {
  constructor(public readonly message = "Forbidden") {
    super(message);
    this.name = "ActionForbidden";
  }
}
