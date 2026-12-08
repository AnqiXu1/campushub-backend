# Prompt Trajectory Report (Lab 12, Part 2)

Scope: how `CLAUDE.md` steered agent-driven development of CampusHub from the first scaffold (2026-09-21) to the Lab 10 security hardening (2026-11-30).

**Evidence base and limits.** The original chat prompts were not archived in the repository. Everything below is reconstructed from durable evidence: the git history, the `CLAUDE.md` revisions (`git diff 42eb203 HEAD -- CLAUDE.md`), `docs/lab4-steering-log.md`, `docs/security-audit.md`, `docs/security-scan-results.md`, and commit bodies. Where a prompt is paraphrased rather than quoted, it is labelled as such. Nothing here claims a prompt that the evidence does not support.

---

## 1. Context Rules Evolution

### 1.1 Initial vs. final `CLAUDE.md`

| Aspect | Initial (commit `42eb203`, Lab 1) | Final (HEAD) |
| --- | --- | --- |
| Length | 262 lines | 321 lines after Lab 6 (+63 / -4), then updated again in Lab 12 (see 1.3) |
| Declared state | "Project scaffold ... no business code exists yet" | "Resources, reservations and health are implemented", plus a React client |
| Dependency whitelist | Backend only (`typescript`, `express`, `mongoose`, types, `eslint`, `prettier`) | Same, plus a client-scoped table (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, React types) |
| Shared modules (§3.3) | Config, database, response types, `HttpError`, `asyncHandler`, error and 404 middleware, `apiRouter`, `createApp` | Adds `request-parsers.ts` and `send-success.ts` as the only parser and the only success writer |
| Git rule (§5.1) | "MUST NOT run `git commit` or `git push` unless the user explicitly asks" | "...on the agent's own initiative; leave git operations to the user" |
| Frontend | Absent | New §7: functional components, props interfaces, hooks-only state, `AbortController`, typed API layer, CSS Modules |
| Context hygiene | Absent | New §8: never read `dist/`, `node_modules/`, lockfiles, logs, `coverage/`; file-size ceilings; check for an existing helper before writing one |

What did **not** change is the core: the one-way layer chain (Routes, Controllers, Services, Models), the `MUST` / `MUST NOT` vocabulary, the no-`any` / no-`!` / no-`@ts-ignore` rules, and the stop-and-ask dependency gate in §2.2. The skeleton written in Lab 1 survived all eleven weeks; the later revisions added scope (the client) and closed gaps that surfaced in practice.

### 1.2 Rules that prevent agent failure loops and boundary violations

| Rule | Failure it prevents | Evidence it worked |
| --- | --- | --- |
| §2.2 stop-and-ask before any new dependency | Silent dependency sprawl; hand-rolled JWT or ORM code that would be harder to audit than the library | Lab 10: the agent stopped and requested `jsonwebtoken`; the approval is recorded in `docs/security-audit.md` |
| §2.2 no `ts-node` / `tsx`, `.ts` extensions in imports, no `enum` / `namespace` | The classic loop of "fix the loader, break the build, fix the build, break the loader" on Node 24 native type stripping | The ban records a past failure of `ts-node`'s ESM loader; no loader issues recur in the log. Jest then needed a custom type-stripping transformer (`ae728b9`) because `ts-jest` cannot run on the TypeScript 7 compiler. That was a toolchain fact, not a rule violation |
| §3.2 layer rules (controllers never import models, services never see `req` / `res`) | Business logic leaking into handlers; untestable services | Audit grep (Part 1): zero model or mongoose imports in controllers or routes, zero Express imports in services, zero inline route handlers |
| §3.3 reuse table | The agent re-inventing a parser or response writer per controller | Commit `5cfa8bb` extracted `request-parsers.ts` and `send-success.ts` after duplication appeared, and the table was updated so it would not recur |
| §4.1 validate input before the service layer | Query strings reaching Mongoose unvalidated | Steering Log Incident 1: the agent wrote `parseOptionalBooleanParam` on the first attempt |
| §6 name the conflicting clause, then follow the reaffirmed instruction; the agent may not relax a rule itself | The agent quietly weakening a constraint to make code compile | No weakened strictness flags in `tsconfig.json` across the history |
| §8 context hygiene, enforced by `.claude/settings.json` deny rules | Wasted context and misleading answers drawn from build output, lockfiles and coverage reports | Added in `5cfa8bb`; enforced by tooling, not only by prose |

### 1.3 Honest gap: the rules file drifted after Lab 6 (corrected in Lab 12)

`CLAUDE.md` was last modified in `5cfa8bb` (Lab 6) and then went stale. Later labs added `jsonwebtoken` and `@types/jsonwebtoken`, `eslint-plugin-security`, Jest, Supertest, `mongodb-memory-server` and Playwright (none were in the section 2.1 whitelist), plus `src/middlewares/auth.ts`, `src/middlewares/sanitize.ts` and `src/config/memory-database.ts` (none were in the section 3.3 shared-module table). The documented middleware order also omitted `sanitizeRequest`.

Under section 6 only the user may change the rules, so the agent did not edit the file on its own initiative. During Lab 12 the user explicitly asked for the file to be reconciled with the implementation, and it now lists those packages (marked with the lab that approved them), the three modules, the corrected middleware order, the client token rule in section 7.3, and the test, e2e and Docker commands. This is itself a finding: the drift went unnoticed for five labs because nothing enforces that the rules file matches `package.json`.

---

## 2. Steering Efficiency Analysis

### Case A: Reservation conflict logic and its test net (Labs 4 and 7)

**Initial prompt effectiveness: high for structure, partial for edge cases.**
The first implementation of `createReservation` was correct on the main path because §3.2 told the agent exactly where the logic lives (service only), §3.2 required explicit status codes (409 for a conflict), and §4.1 required a typed DTO validated before the service. The overlap rule is a half-open interval check (`startTime < newEnd` and `endTime > newStart`), so a block that ends exactly when another begins is free. The Jest suite later pinned that rule with 1 ms-overlap and adjacency cases.

**Hallucinations and failure loops encountered** (all documented in `docs/lab4-steering-log.md` unless noted):

1. **Near-miss, not a defect (Incident 1).** The new `isAvailable` filter would have exposed raw query strings to Mongoose. The agent had already added a strict boolean parser, because the rule in §4.1 existed. Lesson: a rule written before the task was the steering.
2. **Misdiagnosis during manual testing (Incident 2).** Every `GET /resources` returned `[]` and looked like a regression from the new filter. The cause was the test script: `index.ts` starts the listener before seeding, so `/health` answers early. The agent steered itself by stashing the change, running the baseline, and observing the same empty list, which falsified its own hypothesis without any code change.
3. **Concurrency gap surfaced by tests (`ae728b9`, `dbbc08d`).** The Jest suite marked a racing-bookings test `it.failing`. It proved flaky, so it was converted to `it.todo`. The check-then-insert race is still open (`docs/security-audit.md`, finding 10). This is a limit of the approach, not a solved problem: the agent found the defect but the fix (a unique partial index or a transaction) was deliberately deferred.
4. **Failure loop in the CI auto-heal agent (Lab 8, visible in four consecutive commits).** `a84f2a9` (call the Anthropic API) was followed by `974bf04` (switch to GitHub Models to avoid a secret), then `b550011` (harden JSON parsing after the model returned unparseable output), then `a843285` (give up on the model and ship a deterministic regex patcher for inverted `$lt` / `$gt` comparisons). Three iterations went into making a model emit a reliable patch before the design changed. The lesson is architectural: for a bounded, known failure class, a rule-based fixer is more auditable than a model. This sequence is outside the Lab 8 workflow, which this report does not modify, and is included only as steering evidence.

**How behavior was corrected without hand-written syntax.** Each correction was a constraint or an approval, not code: approve the recommended parser design ("Follow the recommendations and start step 1", translated from Chinese, per the log); require hypothesis testing against the unmodified baseline; convert a flaky test into an explicit `todo` rather than a hidden pass; move the whole CI-fix design from an LLM to a rule table.

### Case B: Lab 10 security hardening

**Initial prompt effectiveness: strong on analysis, incomplete on blast radius.**
The prompt (paraphrased) asked for an OWASP-oriented audit of the reservation service, routes and controller, then remediation. The agent produced a prioritized finding table, a threat model, and fixes for ten findings. The structure worked because `CLAUDE.md` already constrained the shape of the fix:

- Routes stayed mapping-only (`reservationRouter.use(authenticate)`).
- The ownership rule lives in the service (`assertCanActAsUser`), and the controller only passes the verified identity.
- `JWT_SECRET` is read only in `src/config/env.ts`, fails fast, and must be at least 32 characters.
- HS256 is pinned, which blocks `alg: none` and algorithm confusion.

**Hallucination and loop risks encountered:**

1. **Dependency pressure.** Authentication invites hand-rolling a token parser. §2.2 forbids that and requires a stop-and-ask, so the agent requested `jsonwebtoken` instead; this is the rule doing exactly what it was written for.
2. **Express 5 behavior the agent had to discover.** `req.query` is re-parsed on every read, so naive key stripping silently did nothing. The fix pins the sanitized object onto the request (`sanitize.ts`). This is the kind of framework-version hallucination that a test (operator keys stripped, no prototype pollution) catches and a code reading does not.
3. **Regression outside the audited scope (the important failure).** The audit was scoped to `src/`. Securing the reservation routes broke two consumers outside that scope: `client/` and the Playwright suite sent no `Authorization` header. The Lab 12 audit reproduced it: `npx playwright test --project=chromium` failed 2 of 2 scenarios because the setup call `GET /reservations/user/:id` returned a 401 error envelope and `body.data` was not iterable. The agent fixed what it was asked to audit and the prompt did not ask for a cross-layer impact check.

   *Resolution (Lab 12).* The client now reads a pasted bearer token from `localStorage` and attaches it inside the typed API layer only (`client/src/utils/auth-token.ts`, `campushubApi.ts`, a small `AccessTokenPanel`). The e2e suite mints its own tokens with a throwaway secret that `playwright.config.ts` also gives to the API it boots, seeds the student token into the browser before page load, and uses an admin token for setup and cleanup calls. After the change, all 4 scenarios (2 browsers) pass. `docs/openapi.yaml` already declared `bearerAuth` on every reservation operation; its root-level `security: []` is the intentional default for the public health and resource endpoints. The one gap found was a missing 413 response, which is now documented.

**How behavior was corrected without hand-written syntax.** The user's contribution was the audit frame (scope, threat model, prioritization) and the approval gate for new packages. The agent's contribution was verified by tests: 123 pass, 1 todo, and two former `it.failing` body-parser tests became ordinary passing tests. The remaining correction, repairing the client and E2E for authentication, is open and is the first item in the follow-up list.

### Cross-case takeaways

| Observation | Implication for future prompts |
| --- | --- |
| Rules written before a task (§4.1, §2.2, §3.2) produced correct first drafts. Rules missing at task time produced the failures. | Update `CLAUDE.md` in the same change that introduces a new capability, not afterwards |
| Both near-failures were caught by an executable check, not by reading the diff. | Prefer prompts that end with a falsifiable command ("prove it with a baseline run") |
| The one real regression crossed a layer boundary the prompt did not name. | Every prompt that changes a contract should name every consumer: client, E2E, OpenAPI, CI |
| Model-driven automation (the CI healer) looped; deterministic rules did not. | Reserve the model for open-ended work, and use rules for closed failure classes |

---

## 3. Agentic SDLC Reflection

Across this project my work moved from asking "does this code compile?" to asking "what is this agent allowed to do, and what proof do I need before I accept it?" I stayed both the developer and the reviewer, but the main thing I authored was constraints rather than statements. `CLAUDE.md` fixed the layer boundaries, the dependency approval gate and the response contract before features existed, and those choices decided whether a first draft landed in the right place or had to be redone. When the agent needed a new package such as `jsonwebtoken`, the rules made it stop and ask, so the decision was mine, made with the trade-offs in front of me.

Correcting the agent became a matter of changing rules and demanding evidence, not editing its output. When a diagnosis looked wrong, I steered toward a falsifiable check: run the baseline, compare, then decide. When a test was flaky, I preferred an honest `todo` over a green result I could not trust. When the CI repair agent kept failing on unparseable model output, the right correction was architectural: replace the model with a deterministic rule.

The final audit showed where this approach is weakest. The security work was sound inside its scope, yet it broke the client and the E2E suite because no task had named those consumers, and `CLAUDE.md` fell behind the dependencies I had approved. Verification therefore has to cover the whole system: every consumer of a contract, every documented rule, every deployment artifact. Running the suites, reading the diff against the rules, and checking each claim against the code became the real job.

The agent writes syntax faster than I can read it. My value is deciding the boundaries, noticing what falls outside them, and refusing to call something done until it has been demonstrated.

---

## 4. Open Items After Lab 12 Fixes

Resolved in Lab 12: client and E2E authentication, `CLAUDE.md` drift, the OpenAPI 413 gap, and the missing Dockerfile, `docker-compose.yml` and `.dockerignore`.

Still open:

1. The booking race (check-then-insert) can still double-book under concurrency.
2. There is no login endpoint; tokens are minted externally and pasted into the client.
3. CI (a Lab 8 artifact, intentionally untouched) does not run Playwright or build the client.
4. Docker configuration was validated by YAML parsing and by running the compiled output with production-only dependencies, but `docker build` itself could not be run on the audit machine because the `docker` command is not installed.
5. The production URL, the `v1.0.0` tag and the screencast link are owner actions and are not yet recorded.
