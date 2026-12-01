---
trigger: always_on
---

# Verification After Coding

After finishing any coding task or GitHub issue, **always** run the unified multi-gate verification suite before opening a PR or marking work as ready for review:

```bash
pnpm test:everything
```

_Note: For fast intermediate iteration, `pnpm fix && pnpm check:full` and `pnpm test:everything --fast` may be used. Before opening a PR or marking an issue `In review`, `pnpm test:everything` must pass all applicable gates._

The task is considered verified when:
- `pnpm test:everything` passes with 0 errors across all applicable gates (arch boundaries, linter/formatter, typecheck, unit tests, API smoke probes, Playwright E2E, and React Doctor).
- react-doctor shows 0 issues found

If it fails, fix all reported issues and re-run until it passes.
