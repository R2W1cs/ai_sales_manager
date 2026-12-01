# Agent instructions

The live task board is **GitHub Project #1 (`ai sales kanban`)** on `octowares/ai-sales-manager` ([PHASES board](https://github.com/orgs/octowares/projects/1/views/6)). Specs stay in GitHub issues and [`docs/`](docs/). See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md) for Project IDs and `gh` commands.

## Every session (GitHub Project Protocol)

- **Contributors**: Follow [`.agents/skills/exec-backlog/SKILL.md`](.agents/skills/exec-backlog/SKILL.md) (strictly **1 issue per run**; only current-user issues; assign `@me` first if unassigned; branch off `origin/main`; verify with `pnpm test:everything`; open PR targeting `main`; mark **`In review`** and stop).
- **Repo Owner**: Follow [`.agents/skills/merge-pr/SKILL.md`](.agents/skills/merge-pr/SKILL.md) (run `code-review` before landing; rebase linearly onto `main` with zero merge commits; keep/enhance commit messages; preserve original authors and credit human helpers; close + mark **`Done`** only after landing on `main`).

## Rules

- **Strictly ONE issue per run**: Once marked `In review`, stop immediately and report results.
- Do **not** use the legacy local `backlog/` folder (`backlog/_runner.py`, `CURSOR.md`, `INDEX.md`, `LOG.md`) as the live board.
- Do not invent routes, widgets, or stack. Bind to `13` / `12` / `23` / `11`.
- Frontend styling & design tokens: In `apps/web/`, always write in **Tailwind v4 syntax** (CSS-first `@theme inline`, `@custom-variant dark`, modern slash opacity modifiers e.g. `bg-primary/50`). All styling must strictly use **design tokens from `apps/web/src/index.css`** (`bg-background`, `text-foreground`, `bg-card`, `bg-popover`, `bg-primary`, `bg-secondary`, `bg-muted`, `bg-accent`, `bg-destructive`, `bg-warning`, `bg-success`, `border-border`, `border-input`, `ring-ring`, `rounded-lg/md/sm`, `font-sans`, `sidebar-*`, `chart-*`) rather than arbitrary/hardcoded hex, rgb, or raw palette colors (e.g. `text-gray-500`, `bg-blue-600`).
- Frontend components & registry: In frontend tasks (`apps/web`), always use the `shoogle` MCP server (`search_registry_items_scoped`) and prioritize the `devl` registry (`@devl` / `devl.dev`) for Base UI and Tailwind compatibility (see [`.agents/rules/frontend-components.md`](.agents/rules/frontend-components.md)).
- Frontend translations & RTL: Always translate components. In `apps/web/`, zero hardcoded UI strings are permitted. Every user-facing label, placeholder, and accessible name must use `next-intl` with 100% key parity across `fr.json`, `ar.json`, and `en.json`, and layouts must use CSS logical properties (`inset-s`/`inset-e`, `ms`/`me`, `ps`/`pe`, `border-s`/`border-e`, `text-start`/`text-end`) for Arabic RTL support (see [`.agents/rules/frontend-i18n.md`](.agents/rules/frontend-i18n.md)).
- Empty on purpose: `docs/00_product/07_DOMAIN_MODEL.md`, `docs/20_design/24_REFERENCE_SCREENS.md`.
- After code changes: `graphify update .` (AST-only).
