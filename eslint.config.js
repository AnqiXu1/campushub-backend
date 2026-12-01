import security from "eslint-plugin-security";

/**
 * Security-only static scan. ESLint cannot parse TypeScript without a parser
 * package that is outside the dependency whitelist, so the scan runs on the
 * compiled JavaScript in dist/ (produced by `npm run build`).
 */
export default [
  security.configs.recommended,
  {
    files: ["dist/**/*.js"],
    ignores: ["dist/**/__tests__/**", "dist/test/**"],
  },
  { ignores: ["node_modules/**", "client/**", "coverage/**", "e2e/**"] },
];
