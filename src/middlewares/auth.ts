/**
 * Authentication middleware (OWASP A01 / A07).
 * Verifies an HS256 bearer token and exposes the caller's identity to the
 * controllers. Ownership decisions are made in the service layer.
 */
import type { NextFunction, Request, Response } from "express";
import jsonwebtoken from "jsonwebtoken";

import { loadJwtSecret } from "../config/env.ts";
import { unauthorized } from "../errors/http-error.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import type { UserRole } from "../types/user.ts";

const BEARER_PREFIX: string = "Bearer ";
const AUTH_LOCALS_KEY: string = "authenticatedUser";

const isUserRole = (value: unknown): value is UserRole => {
  return value === "STUDENT" || value === "STAFF" || value === "ADMIN";
};

const extractToken = (req: Request): string => {
  const header: string | undefined = req.header("authorization");
  if (header === undefined || !header.startsWith(BEARER_PREFIX)) {
    throw unauthorized("A bearer token is required.", "UNAUTHENTICATED");
  }
  const token: string = header.slice(BEARER_PREFIX.length).trim();
  if (token === "") {
    throw unauthorized("A bearer token is required.", "UNAUTHENTICATED");
  }
  return token;
};

const verifyToken = (token: string): AuthenticatedUser => {
  let payload: unknown;
  try {
    // The algorithm is pinned so a token cannot downgrade verification.
    payload = jsonwebtoken.verify(token, loadJwtSecret(), { algorithms: ["HS256"] });
  } catch (error: unknown) {
    if (error instanceof jsonwebtoken.JsonWebTokenError) {
      throw unauthorized("The bearer token is invalid or expired.", "UNAUTHENTICATED");
    }
    throw error;
  }

  if (typeof payload !== "object" || payload === null) {
    throw unauthorized("The bearer token is invalid or expired.", "UNAUTHENTICATED");
  }
  const subject: unknown = Reflect.get(payload, "sub");
  const role: unknown = Reflect.get(payload, "role");
  if (typeof subject !== "string" || subject.trim() === "" || !isUserRole(role)) {
    throw unauthorized("The bearer token is invalid or expired.", "UNAUTHENTICATED");
  }
  return { userId: subject, role };
};

export const authenticate = (req: Request, res: Response, next: NextFunction): void => {
  res.locals[AUTH_LOCALS_KEY] = verifyToken(extractToken(req));
  next();
};

/** Reads the identity stored by `authenticate`; fails closed if it is absent. */
export const getAuthenticatedUser = (res: Response): AuthenticatedUser => {
  const stored: unknown = res.locals[AUTH_LOCALS_KEY];
  if (typeof stored !== "object" || stored === null) {
    throw unauthorized("Authentication is required.", "UNAUTHENTICATED");
  }
  const userId: unknown = Reflect.get(stored, "userId");
  const role: unknown = Reflect.get(stored, "role");
  if (typeof userId !== "string" || !isUserRole(role)) {
    throw unauthorized("Authentication is required.", "UNAUTHENTICATED");
  }
  return { userId, role };
};
