/**
 * Contract types for request authentication.
 * Type-only: no runtime values live in src/types.
 */
import type { UserRole } from "./user.ts";

/** Identity extracted from a verified bearer token. */
export interface AuthenticatedUser {
  readonly userId: string;
  readonly role: UserRole;
}
