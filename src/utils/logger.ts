/**
 * Tiny structured logger for the Orimora plugin.
 *
 * - Always prefixes with `[obsidian-orimora]` so users can grep the console.
 * - Only `info`/`warn`/`error` are exposed (no `log`/`debug`) — the project
 *   rules forbid `console.log` in production.
 * - `error()` accepts an unknown context object that is rendered with
 *   `JSON.stringify` when possible to keep the console readable.
 */

const PREFIX = '[obsidian-orimora]';

function safeStringify(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}${value.stack ? `\n${value.stack}` : ''}`;
  }
  try {
    return typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const logger = {
  info(message: string, context?: unknown): void {
    if (context !== undefined) {
      console.info(PREFIX, message, safeStringify(context));
    } else {
      console.info(PREFIX, message);
    }
  },
  warn(message: string, context?: unknown): void {
    if (context !== undefined) {
      console.warn(PREFIX, message, safeStringify(context));
    } else {
      console.warn(PREFIX, message);
    }
  },
  error(message: string, context?: unknown): void {
    if (context !== undefined) {
      console.error(PREFIX, message, safeStringify(context));
    } else {
      console.error(PREFIX, message);
    }
  },
};
