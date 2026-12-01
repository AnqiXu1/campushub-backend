/**
 * Input sanitization middleware (OWASP A03 Injection).
 * Strips every key that could be interpreted as a MongoDB operator (`$...`),
 * a dotted path (`a.b`), or a prototype-pollution vector from the request body
 * and query string before any controller or query sees them.
 */
import type { NextFunction, Request, Response } from "express";

const POLLUTION_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

const isForbiddenKey = (key: string): boolean => {
  return key.startsWith("$") || key.includes(".") || POLLUTION_KEYS.has(key);
};

/** Removes forbidden keys from `value` in place, at every nesting depth. */
const stripForbiddenKeys = (value: unknown): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      stripForbiddenKeys(item);
    }
    return;
  }
  if (typeof value !== "object" || value === null) {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (isForbiddenKey(key)) {
      Reflect.deleteProperty(value, key);
      continue;
    }
    stripForbiddenKeys(child);
  }
};

export const sanitizeRequest = (req: Request, _res: Response, next: NextFunction): void => {
  stripForbiddenKeys(req.body);

  // Express 5 re-parses the query string on every `req.query` read, so the
  // sanitized object is pinned onto the request as an own property.
  const query: unknown = req.query;
  stripForbiddenKeys(query);
  Object.defineProperty(req, "query", {
    value: query,
    writable: true,
    configurable: true,
    enumerable: true,
  });

  next();
};
