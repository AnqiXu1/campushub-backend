# Security Audit and Threat Model (Lab 10, Parts 2 and 3)

Scope: `src/services/reservation.service.ts`, `src/routes/reservation.routes.ts`, `src/controllers/reservation.controller.ts` and the request pipeline in `src/app.ts`. Method: manual static review against the OWASP Top 10 (2021).

## 1. Threat model

| Asset                   | Threat                                         | Entry point                                                                              |
| ----------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reservation records     | Another user reads, books for, or cancels them | `POST /reservations`, `GET /reservations/user/:userId`, `PATCH /reservations/:id/cancel` |
| MongoDB queries         | Operator injection through body or query       | JSON body, query string, path params                                                     |
| Availability of the API | Unhandled exceptions, malformed payloads       | `express.json()`                                                                         |

Trust boundary: everything in `req` is untrusted. Identity is trusted only after the bearer token is verified.

## 2. Findings (prioritized)

| #   | Severity | OWASP                      | Finding                                                                                                                                          | Status                                           |
| --- | -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| 1   | Critical | A01 Broken Access Control  | No authentication on any reservation route.                                                                                                      | Fixed                                            |
| 2   | Critical | A01 (IDOR)                 | `PATCH /:id/cancel` cancelled any reservation by id, regardless of owner.                                                                        | Fixed                                            |
| 3   | High     | A01 (IDOR)                 | `GET /user/:userId` listed any user's reservations; `POST` accepted any `userId` in the body, so a caller could book as someone else.            | Fixed                                            |
| 4   | High     | A03 Injection              | No central stripping of `$`-prefixed or dotted keys; protection relied on each parser rejecting non-strings.                                     | Fixed (defense in depth)                         |
| 5   | Medium   | A05 Misconfiguration / A09 | Malformed JSON and oversized bodies reached the error handler as untyped errors and returned **500** (previously tracked as `it.failing` tests). | Fixed                                            |
| 6   | Medium   | A06 Vulnerable Components  | `mongoose` and `body-parser` high-severity advisories.                                                                                           | Fixed (see `security-scan-results.md`)           |
| 7   | Low      | A05                        | `X-Powered-By: Express` header advertised the framework.                                                                                         | Fixed                                            |
| 8   | Low      | A03 / DoS                  | ISO date regex used an unbounded `\d+` quantifier.                                                                                               | Fixed                                            |
| 9   | Medium   | A07 Auth Failures          | No token issuance, rate limiting, or lockout.                                                                                                    | Open (see section 5)                             |
| 10  | Low      | A04 Insecure Design        | Check-then-insert race in `createReservation` can double-book under concurrency.                                                                 | Open, pre-existing, tracked in the service tests |

### Detail by audit area

**NoSQL injection (service).** Every value placed in a Mongoose filter is either a server-built `ObjectId`, a constant status list, or a `string` that the controller narrowed with `parseRequiredString`. `{ "userId": { "$ne": "x" } }` is rejected with 400 because the parser requires a `string`. `cancelReservation` validates the id against `^[0-9a-fA-F]{24}$` before constructing an `ObjectId`. No `$where` is used and `req.body` is never spread into a filter or model; the DTO is built field by field, so mass assignment of `status` or `id` is impossible. Finding 4 adds a global safety net.

**IDOR / RBAC (routes and service).** All reservation routes now run `authenticate`. The ownership rule lives in the service (`assertCanActAsUser`): the token subject must equal the target user, or the role must be `ADMIN`. `cancelReservation` loads the reservation, applies the same rule to its stored owner, and only then performs the atomic status transition. A non-owner receives 403 and the record is left untouched.

**OWASP review of the controller.**

- Unhandled exceptions: controllers are wrapped by `asyncHandler`, so rejections reach the global handler, which never leaks stack traces (A09). Finding 5 closed the remaining body-parser gap.
- Parameter pollution: `?a=1&a=2` produces an array; `parseRequiredString` rejects non-strings, so arrays cannot reach a query.
- Broken access control: findings 1 to 3.

## 3. Remediation implemented

| Change                                                                                                                                                                                        | File                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Bearer-token verification: HS256 pinned (blocks `alg: none` and algorithm confusion), subject and role claims validated, expiry enforced, 401 `UNAUTHENTICATED` on any failure                | `src/middlewares/auth.ts`                   |
| Key stripping (`$...`, dotted, `__proto__`, `constructor`, `prototype`) on body and query. Express 5 re-parses `req.query` on each read, so the sanitized object is pinned as an own property | `src/middlewares/sanitize.ts`               |
| Mounted after the body parsers and before the routers; `x-powered-by` disabled                                                                                                                | `src/app.ts`                                |
| `authenticate` applied to the whole reservation router                                                                                                                                        | `src/routes/reservation.routes.ts`          |
| Controllers read the verified identity and call the ownership rule; no database access added                                                                                                  | `src/controllers/reservation.controller.ts` |
| `assertCanActAsUser`, owner check in `cancelReservation(id, actor)`                                                                                                                           | `src/services/reservation.service.ts`       |
| `JWT_SECRET` required, at least 32 characters, fails fast at startup                                                                                                                          | `src/config/env.ts`, `.env.example`         |
| body-parser errors mapped to 400 / 413 in the standard error envelope                                                                                                                         | `src/middlewares/error-handler.ts`          |
| Bounded ISO fraction quantifier                                                                                                                                                               | `src/controllers/request-parsers.ts`        |
| `AuthenticatedUser` type                                                                                                                                                                      | `src/types/auth.ts`                         |

New dependency (approved by the user, CLAUDE.md section 2.2): `jsonwebtoken` plus `@types/jsonwebtoken` for token verification, and `eslint-plugin-security` as a dev dependency for the static scan.

## 4. Verification

New tests cover: missing, non-bearer, garbage, wrong-secret, `alg: none` and expired tokens (all 401); booking, listing and cancelling as another user (403, record unchanged); owner cancel (200); operator and `__proto__` keys stripped with no prototype pollution; operator object in `userId` (400); service-level ownership rules. The two former `it.failing` body-parser tests are now ordinary passing tests. Result: 123 passed, 1 todo.

## 5. Residual risks and follow-ups

1. **No token issuance.** The API verifies tokens but no login endpoint exists, so tokens must come from an external identity provider or be minted manually. This needs a user and credential design, which is outside this lab.
2. **Client and E2E not updated.** `client/` and the Playwright suite send no `Authorization` header, so they will receive 401 until they obtain a token. `docs/openapi.yaml` still declares `security: []`.
3. **No rate limiting or security headers (helmet).** Both need packages outside the whitelist and need approval first.
4. **Booking race (finding 10)** remains; a unique partial index or transaction is the fix.
5. `mongoose.set("sanitizeFilter", true)` was not enabled globally because it would also neutralize the service's own `$in` and `$lt` operators unless each is wrapped in `mongoose.trusted()`.
