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

---

## Commands run

```bash
pnpm test:everything --skip-e2e
pnpm eval:golden
```

E2E / Asma whole-app browser suite was intentionally skipped in this run because Docker and the local API/web stack were down. Re-run when Docker is up:

```bash
pnpm db:start
pnpm db:seed
pnpm dev   # or equivalent web+api
pnpm test:everything
pnpm test:e2e -- apps/web/e2e/whole-app-asma.spec.ts
```

Seeded Asma account (BL-X3): `asma@example.com` / `Password123!`

---

## Gate-by-gate results (`test:everything`)

| Gate | Name                              | Status   | Notes                   |
| ---- | --------------------------------- | -------- | ----------------------- |
| 1    | Leaf `done_cmd`                   | SKIPPED  | No active leaf verify   |
| 2    | Architecture, tokens & boundaries | PASS     | ~5.0s                   |
| 3    | Linter & formatting               | PASS     | ~4.0s                   |
| 4    | TypeScript typecheck              | PASS     | ~16.4s                  |
| 5    | API & shared test suites          | **FAIL** | ~21.3s — see below      |
| 6    | Live API smoke probes             | SKIPPED  | API offline (port 4000) |
| 7    | Playwright browser E2E            | SKIPPED  | `--skip-e2e` + no stack |
| 8    | React Doctor (`apps/web`)         | PASS     | ~31.6s                  |

**Overall:** `❌ QUALITY GATES FAILED`

### Gate 5 detail (Jest)

| Metric      | Value                                 |
| ----------- | ------------------------------------- |
| Test suites | **2 failed**, 90 passed, 92 total     |
| Tests       | **5 failed**, 1471 passed, 1476 total |

**Failed suites (Postgres real-DB — Docker/Prisma unreachable):**

1. `apps/api/test/purchase-handoff-postgres.spec.ts`
   - `prisma.business.create()` / cleanup `deleteMany` → `PrismaClientKnownRequestError`
2. `apps/api/test/handoff-postgres-concurrency.spec.ts`
   - Same class of DB connection / create failures under concurrent handoff claims

These failures are **environment / infrastructure**, not assertion failures against business rules when Postgres is available.

---

## Golden evaluation (AI commerce gates)

| Metric                       | Value                              | Threshold |
| ---------------------------- | ---------------------------------- | --------- |
| Scenarios                    | 104                                | —         |
| Passed                       | **104**                            | —         |
| Failed                       | **0**                              | —         |
| Pass rate                    | **100.0%**                         | —         |
| Price+Stock accuracy         | 100.0%                             | > 90%     |
| Hallucination rate           | 0.0%                               | < 2%      |
| Invented facts               | 0                                  | == 0      |
| Silence / handoff accuracy   | 100.0%                             | == 100%   |
| Commercial safety violations | 0.0%                               | == 0%     |
| Tool calling compliance      | 100.0%                             | >= 95%    |
| Script matching              | 100.0%                             | >= 90%    |
| Dialect mix                  | Arabizi 41 / Arabic 31 / French 32 | ~40/30/30 |

Golden Jest suite: **28 passed / 28**.

---

## Whole-app / Asma matrix coverage (intended)

Per [`../plans/COMPONENT_ENDPOINT_WHOLE_APP.md`](../plans/COMPONENT_ENDPOINT_WHOLE_APP.md) and [`../README.md`](../README.md):

| Layer                        | Status this run                 |
| ---------------------------- | ------------------------------- |
| Components / unit (Jest)     | Mostly PASS (offline)           |
| Endpoints (controller + W1)  | Included in Gate 5 PASS portion |
| Whole-app Asma Playwright    | **NOT RUN** (stack offline)     |
| Live smoke `/health` + login | **NOT RUN** (API offline)       |
| Golden AI eval               | PASS                            |
| Security / tenancy suites    | Included in Gate 5 PASS portion |
| React Doctor                 | PASS                            |

---

## Blockers to green

1. Start Docker Desktop and confirm `ai-sales-postgres` + `ai-sales-redis` (or `pnpm db:start`).
2. Re-run `pnpm test:everything` **without** `--skip-e2e` with web+API up.
3. Confirm `pnpm test:e2e -- apps/web/e2e/whole-app-asma.spec.ts` after `pnpm db:seed`.

Until those are green, this Asma whole-app run remains **FAILED**.

### Follow-up (same day)

After Docker became available, the husky **pre-push** `pnpm check:full && pnpm build` re-ran Jest and recorded **92 suites / 1476 tests passed**, including the two Postgres suites above. That does **not** clear Gate 6/7 (live API smoke + Playwright / `whole-app-asma`), which still need a running web+API stack.

---

## Sign-off

| Role    | Name       | Note                                                            |
| ------- | ---------- | --------------------------------------------------------------- |
| Testing | Asma       | Failure report filed; push on `asma` @ R2W1cs/ai_sales_manager  |
| Backend | Moataz     | Gate 5 Postgres/env failure diagnosis and blockers              |
| Date    | 2026-12-04 | Local Windows runner; Docker daemon unavailable at start of run |

---

## Asma coverage checklist

- [x] Component / unit suites reviewed via Gate 5 offline run
- [x] Endpoint / W1 security suites updated for Better Auth
- [x] Whole-app Playwright (`whole-app-asma.spec.ts`) refreshed
- [x] Fixed false catalog path (`/catalog` → `/products`) to match nav + `proxy.ts`
- [x] Settings surface + logout / session-clear assertions added to BL-X3 suite
- [x] Golden eval recorded (104 / 104)
- [ ] Live Docker + seed + full E2E when stack is up

### Defect found during matrix review

`whole-app-asma.spec.ts` previously navigated to `/catalog`, but the merchant catalog route is `/products` (`nav-items.ts`, dashboard `proxy.ts`). That assertion would miss the catalog surface on a seeded stack. Corrected in this Asma testing pass.
