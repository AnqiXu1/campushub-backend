# Security Scan Results (Lab 10, Part 1)

Date: 2026-11-30. Tooling: `npm audit` (npm 11.6.2) and `eslint-plugin-security` (ESLint 10).

## 1. Dependency audit (`npm audit`)

### Before remediation

24 vulnerabilities: 1 critical, 3 high, 20 moderate.

| Package                              | Severity | Scope       | Notes                                                                                         |
| ------------------------------------ | -------- | ----------- | --------------------------------------------------------------------------------------------- |
| `mongoose` (9.0.0 - 9.11.3)          | high     | production  | sanitizeFilter bypass, discriminator-key poisoning, prototype pollution in `Schema.virtual()` |
| `body-parser` (2.0.0 - 2.3.0)        | high     | production  | transitive via `express`                                                                      |
| `cross-spawn` (7.0.0 - 7.0.6)        | critical | development | transitive via test tooling                                                                   |
| `follow-redirects` (1.16.0 - 1.16.1) | high     | development | transitive                                                                                    |

### Remediation

`npm audit fix` (semver-compatible updates only, no `--force`). `mongoose` is now 9.13.1 and `body-parser` 2.4.0.

### After remediation

```
$ npm audit --audit-level=high      -> exit code 0
$ npm audit --omit=dev              -> found 0 vulnerabilities
$ npm audit
18 moderate severity vulnerabilities, 0 high, 0 critical
```

Result: **zero high or critical vulnerabilities**, and zero vulnerabilities in production dependencies.

Residual: 18 moderate findings, all in the Jest toolchain (`jest`, `@jest/*`, `babel-*`, `glob`, `minimatch`, `test-exclude`). They are development-only and never shipped. The fix is `npm audit fix --force`, which downgrades Jest across a major version, so it was deliberately not applied.

## 2. Static analysis (`eslint-plugin-security`)

Configuration: `eslint.config.js` enables `security.configs.recommended`. Run with `npm run lint:security`.

Design note: ESLint cannot parse TypeScript without a parser package outside the CLAUDE.md dependency whitelist. The scan therefore runs on the compiled JavaScript in `dist/` (the script builds first). Reported line numbers refer to `dist/`; the file names map one-to-one to `src/`.

```
$ npm run lint:security
dist/config/env.js
   7:19  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  14:19  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  21:19  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
dist/controllers/request-parsers.js
  11:31  warning  Unsafe Regular Expression  security/detect-unsafe-regex
dist/middlewares/auth.js
  15:5   warning  Potential timing attack, left side: true    security/detect-possible-timing-attacks
  43:5   warning  Generic Object Injection Sink               security/detect-object-injection
  48:20  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
dist/scripts/auto-heal.js
  31:23  warning  Found readFile ... with non literal argument at index 0   security/detect-non-literal-fs-filename
  52:11  warning  Found writeFile ... with non literal argument at index 0  security/detect-non-literal-fs-filename
9 problems (0 errors, 9 warnings)
```

No errors, and no high or critical findings. Triage of the 9 warnings:

| Finding                                 | Verdict        | Reason                                                                                                                                                              |
| --------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `env.ts` object injection (x3)          | False positive | `process.env[key]` where `key` is a hard-coded literal passed by `loadConfig()`; never user input                                                                   |
| `request-parsers.ts` unsafe regex       | False positive | The ISO date pattern is anchored and every quantifier is bounded (`\.\d{1,9}` was tightened from `\.\d+` during this lab); input is capped by the 100 kb body limit |
| `auth.ts` timing attack                 | False positive | Compares a role string against literals (`"STUDENT"`, ...), not a secret; token signature checking is done by `jsonwebtoken`                                        |
| `auth.ts` object injection (x2)         | False positive | `res.locals[AUTH_LOCALS_KEY]` uses a module constant, not user input                                                                                                |
| `auto-heal.ts` non-literal fs path (x2) | Accepted       | CI-only script (Lab 8 workflow, intentionally untouched); paths come from the workflow, not from HTTP input                                                         |

## 3. Verification

- `npm test`: 5 suites passed, 123 tests passed, 1 todo.
- `npm run lint` (Prettier + `tsc --noEmit`): pass. `npm run typecheck:test`: pass.
