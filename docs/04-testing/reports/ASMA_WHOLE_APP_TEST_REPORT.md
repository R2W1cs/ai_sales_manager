# Asma — Whole-app testing report

**Owner:** Asma (testing)  
**Repo:** [R2W1cs/ai_sales_manager](https://github.com/R2W1cs/ai_sales_manager)  
**Date:** 2026-12-04  
**Report branch:** `asma`  
**Branch under test:** `main` (local whole-app run)  
**Verdict:** **FAILED** (environment blockers; not a product logic regression in the offline suites)

---

## Executive summary

`pnpm test:everything` was run for the whole application. **Quality gates FAILED.**

Primary cause: **Docker Desktop / PostgreSQL / Redis were unavailable** on the runner host, so real-DB Postgres integration suites and live API / Playwright whole-app paths could not execute. Offline unit suites and the golden AI eval mostly passed.

| Area                                      | Result                                           |
| ----------------------------------------- | ------------------------------------------------ |
| Architecture / tokens / boundaries        | PASS                                             |
| Lint + format (oxlint / oxfmt)            | PASS                                             |
| TypeScript typecheck                      | PASS                                             |
| Unit + integration (`pnpm test`)          | **FAIL** — 5 tests / 2 suites (Postgres real-DB) |
| Live API smoke (Gate 6)                   | SKIPPED — API offline on `:4000`                 |
| Playwright E2E + `whole-app-asma.spec.ts` | SKIPPED — stack / Docker offline (`--skip-e2e`)  |
| React Doctor (`apps/web`)                 | PASS                                             |
| Golden eval (`pnpm eval:golden`)          | **PASS** — 104 / 104 scenarios                   |
