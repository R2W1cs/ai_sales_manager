---
description: Backlog execution protocol for step-by-step implementation of GitHub Project #1 issues
alwaysApply: true
---

# Backlog Execution Protocol

All task execution uses **GitHub Project #1 (`ai sales kanban`)** on `octowares/ai-sales-manager` (see [`docs/agents/issue-tracker.md`](../../docs/agents/issue-tracker.md)). Do **not** follow the deprecated local `backlog/` folder.

## Rules

1. **Follow `exec-backlog` for Contributors**: Execute strictly **one** open issue per run per [`.agents/skills/exec-backlog/SKILL.md`](../skills/exec-backlog/SKILL.md) (only issues assigned to or `@mention`ing the current GitHub user; never touch tasks assigned to others; if unassigned and chosen, assign `@me` first; open a PR targeting `main`, mark **`In review`**, and stop).
2. **Follow `merge-pr` for Repo Owner**: Review (`code-review`), rebase linearly without merge commits, preserve original authors + add human `Co-authored-by:` helpers, and mark **`Done`** only after landing on `main` per [`.agents/skills/merge-pr/SKILL.md`](../skills/merge-pr/SKILL.md).
3. **No Forbidden Stack / Features**:
   - Monorepo pins: Nest 11, Next 16, Prisma 7, pnpm workspaces, Base UI / Tailwind (not Radix/Biome/Vitest/Storybook/Zustand).
   - No unofficial WhatsApp, no Stripe HTTP in MVP, no snooze / SNOOZED, no line-item PATCH, no `POST /orders/:id/confirm`, no `view=unread`.
4. **Verification**: Run `pnpm test:everything` before opening a PR and `graphify update .` after code changes.
