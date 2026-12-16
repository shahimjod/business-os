export type OutboxEvent = { id: string; tenantId: string; type: string; payload: unknown };
export type Handler = (event: OutboxEvent) => Promise<void>;

const registry = new Map<string, Handler[]>();

/**
 * Delivery is at-least-once: a handler may see the same event (same `id`) more than once
 * (retries after a sibling handler failed, crashes). Handlers MUST be idempotent; use `id` as the key.
 * `type` may be '*' to receive every event.
 */
export function registerHandler(type: string, handler: Handler): void {
  registry.set(type, [...(registry.get(type) ?? []), handler]);
}

export const handlersFor = (type: string): Handler[] => [...(registry.get(type) ?? []), ...(registry.get("*") ?? [])];

/** Test helper; not re-exported from the entry. */
export const clearHandlers = (): void => registry.clear();
