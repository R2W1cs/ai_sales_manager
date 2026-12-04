---
name: exec-backlog
description: Step-by-step workflow for executing GitHub Project #1 issues assigned to or mentioning the current user. Executes strictly ONE issue per run, opens a PR against main, and marks the issue In review (issues only become Done when merged to main). Use when the user asks to implement, execute, or continue the backlog, work on the next backlog task, or run backlog execution.
---

# GitHub Project Backlog Execution Workflow

This skill executes tasks directly from **GitHub Project #1 (`ai sales kanban`)** on `octowares/ai-sales-manager` ([PHASES board](https://github.com/orgs/octowares/projects/1/views/6)). See [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md) for Project IDs and `gh` commands.

> [!IMPORTANT]
> **Strict Invariants**
> 1. **GitHub Project #1 Only**: Do **NOT** read, start, scaffold, or update the legacy local `backlog/` folder (`backlog/_runner.py`, `CURSOR.md`, `INDEX.md`, `LOG.md`). Specs live in the GitHub issue and `docs/`.
> 2. **Strictly Current-User Tasks Only**: Work **ONLY** on open issues targeting the currently authenticated GitHub user (`CURRENT_USER=$(gh api user --jq '.login')`).
>    - **Eligible** iff all three hold:
>      1. Issue state is `OPEN` and Project status is `In progress`, `Ready`, or `Backlog` (never `In review` or `Done`).
>      2. **Not assigned to someone else**: either `assignees` is empty OR `CURRENT_USER` is in `assignees`. **NEVER** touch an issue assigned to other contributor(s) when `CURRENT_USER` is not assigned.
>      3. **Explicitly targets `CURRENT_USER`**: `CURRENT_USER` is in `assignees` OR `@<CURRENT_USER>` (case-insensitive, word-boundary) appears in the issue title, body, or comments.
>    - If the user passes an explicit `#<issue-number>` that is assigned solely to another contributor, **refuse and warn** the user instead of executing it.
>    - If no eligible issue exists for `CURRENT_USER`, report that clearly and **STOP**—do **NOT** pick an unassigned task that does not mention `@<CURRENT_USER>`.
>    - **Assign First if Unassigned**: Whenever you select an unassigned issue to work on (whether matched by `@mention` or explicitly selected), **assign the current user first** (`gh issue edit <num> --add-assignee @me`) before setting Project #1 status to `In progress`, branching, or starting execution.
> 3. **Exactly One Issue Per Run**: Implement and open a PR for **EXACTLY ONE** issue, mark it **`In review`**, and **STOP IMMEDIATELY**.
> 4. **Never Mark `Done` or Close Issues**: Issues move to **`In review`** when the PR is opened and only become **`Done`** once merged into `main` by the repo owner via the `merge-pr` skill.

---

## The 7-Step Execution Cycle

```
[1. Discover] ──> [2. Claim & Branch] ──> [3. Read Spec] ──> [4. Implement] ──> [5. Verify] ──> [6. Commit & PR] ──> [7. In Review & Stop]
```

---

### Step 1: Discover & Select Eligible Issue

Identify the authenticated GitHub user and find eligible issues on Project #1 (`octowares` / `ai sales kanban`):

```bash
CURRENT_USER=$(gh api user --jq '.login')
echo "Authenticated GitHub user: $CURRENT_USER"

python3 - << 'PY'
from concurrent.futures import ThreadPoolExecutor
import json
import re
import subprocess
import sys

def run(cmd):
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return res.stdout.strip()

current_user = run(["gh", "api", "user", "--jq", ".login"])
user_lc = current_user.lower()
mention_re = re.compile(rf"(?<![A-Za-z0-9_-])@{re.escape(current_user)}(?![A-Za-z0-9_-])", re.IGNORECASE)

raw = run(["gh", "project", "item-list", "1", "--owner", "octowares", "--limit", "1000", "--format", "json"])
items = json.loads(raw).get("items", [])

allowed_statuses = {"In progress", "Ready", "Backlog"}
status_rank = {"In progress": 0, "Ready": 1, "Backlog": 2}
prio_rank = {"P0": 0, "P1": 1, "P2": 2}

def evaluate_item(item):
    status = item.get("status") or ""
    if status not in allowed_statuses:
        return None
    content = item.get("content") or {}
    if content.get("type") != "Issue":
        return None
    num = content.get("number")
    if not num:
        return None

    assignees = [a.lower() for a in (item.get("assignees") or []) if isinstance(a, str)]
    if assignees and user_lc not in assignees:
        # Never touch tasks assigned to other contributors.
        return None

    matched_by = None
    if user_lc in assignees:
        matched_by = "assignee"
    else:
        # Unassigned: require explicit @mention in title, body, or comments.
        title = content.get("title") or item.get("title") or ""
        body = content.get("body") or ""
        if mention_re.search(title) or mention_re.search(body):
            matched_by = "mention(title/body)"
        else:
            comments_raw = run([
                "gh", "api", "--paginate",
                f"repos/octowares/ai-sales-manager/issues/{num}/comments",
                "--jq", ".[].body",
            ])
            if mention_re.search(comments_raw):
                matched_by = "mention(comment)"

    if not matched_by:
        return None

    # Confirm the issue is actually OPEN on GitHub.
    issue_state = run(["gh", "issue", "view", str(num), "--json", "state", "--jq", ".state"])
    if issue_state != "OPEN":
        return None

    seq = item.get("sequence")
    seq_val = float(seq) if isinstance(seq, (int, float)) else float("inf")
    prio = item.get("priority") or ""
    milestone = (item.get("milestone") or {}).get("title") or "-"

    return {
        "rank": (status_rank[status], seq_val, prio_rank.get(prio, 9), int(num)),
        "number": num,
        "item_id": item.get("id"),
        "status": status,
        "priority": prio or "-",
        "sequence": seq if seq is not None else "-",
        "milestone": milestone,
        "assignees": item.get("assignees") or [],
        "matched_by": matched_by,
        "title": content.get("title") or item.get("title"),
        "url": content.get("url"),
    }

with ThreadPoolExecutor(max_workers=8) as pool:
    eligible = [row for row in pool.map(evaluate_item, items) if row is not None]

eligible.sort(key=lambda x: x["rank"])

if not eligible:
    print(f"No eligible OPEN issues found for @{current_user} on Project #1.")
    sys.exit(0)

for row in eligible:
    print(
        f"#{row['number']} | status={row['status']} | prio={row['priority']} | seq={row['sequence']} "
        f"| ms={row['milestone']} | matched={row['matched_by']} | item_id={row['item_id']} | {row['title']}"
    )
PY
```

- Pick the **top-ranked** eligible issue (or the specific `#<num>` requested by the user **only after verifying** it passes the same `CURRENT_USER` eligibility check).
- If no eligible issue is returned, report that to the user and **STOP**.

---

### Step 2: Claim Issue & Create Feature Branch

1. **Assign first if unassigned**: If the issue currently has no assignee (whether matched via `@mention` or explicitly chosen to work on), assign the authenticated user **before** changing Project status, creating a branch, or starting execution:

```bash
gh issue edit <num> --add-assignee @me
```

2. Move the selected item's Project #1 status to **`In progress`** using the `gh project item-edit` template and IDs in [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md#update-a-project-items-status).

3. Ensure your working tree is clean, sync `origin/main`, and create a dedicated feature branch off `origin/main` (**never commit directly to `main`**):

```bash
git status
git fetch origin main
git checkout -b feat/issue-<num>-<short-slug> origin/main
# (Use fix/issue-<num>-<short-slug>, test/issue-<num>-..., or ops/issue-<num>-... as appropriate)
```

---

### Step 3: Read Issue Spec & Architecture Docs

1. Fetch the full GitHub issue description, labels, milestone, and discussion comments:

```bash
gh issue view <num> --comments
```

2. Read the relevant specification documents under `docs/` (`docs/10_engineering/*`, `docs/20_design/*`) and use `graphify query` when exploring codebase architecture.
3. Do not invent routes, widgets, schemas, or stack choices outside the issue spec and frozen project docs.

---

### Step 4: Implement Scope (TDD-First)

1. Write or update unit, integration, and/or E2E tests (`*.spec.ts`) covering all acceptance criteria from the GitHub issue.
2. Implement the changes cleanly and strictly within the issue's scope.
3. Uphold all repository invariants:
   - **Multi-Tenant Isolation**: Every database query must filter by `business_id = request.tenantId`.
   - **RBAC Rigor**: Guard state-changing endpoints with `@RequirePermission(...)`.
   - **Frontend Standards** (when touching `apps/web/`): Tailwind v4 syntax, semantic design tokens from `apps/web/src/index.css` only, 100% `next-intl` translation parity across `fr.json`/`ar.json`/`en.json`, CSS logical properties (`inset-s-*`, `ms-*`, `pe-*`, `text-start`) for RTL, and Base UI / `@devl` via `shoogle` MCP (never Radix UI).
   - **Global Prohibitions**: No MSW, no Vitest in API (use Jest / Playwright), no Radix custom overrides, no Storybook, no Biome, no Zustand, no Stripe HTTP in MVP, no unofficial WhatsApp clients (`baileys`, `whatsapp-web.js`), no `snooze` / `SNOOZED`, no line-item PATCH, no `POST /orders/:id/confirm`, no `view=unread`, no Employee playground, no fifth KPI tile.

---

### Step 5: Verify & Audit (`test-everything`)

Run the unified verification suite before committing:

```bash
pnpm test:everything
```

*(For rapid intermediate loops during development, `pnpm test:everything --fast` or `pnpm fix && pnpm check:full` may be used, but the full `pnpm test:everything` must pass before opening the PR. Note: Gate 1 skips automatically when no local `CURSOR.md` leaf is active.)*

Update the AST knowledge graph after code changes:

```bash
graphify update .
```

---

### Step 6: Commit, Push & Open Pull Request

1. Follow `.agents/skills/commit/SKILL.md` to create clean, atomic Conventional Commits with gitmoji and **no AI co-author trailers**.
2. Push your branch to `origin`:

```bash
git push -u origin <branch>
```

3. Open a pull request targeting `main` referencing the issue so `merge-pr` links and closes it cleanly:

```bash
gh pr create \
  --base main \
  --title "<concise PR title>" \
  --body "$(cat <<'EOF'
Closes #<num>

## Summary
- <what changed and why>

## Verification
- <commands run and observed results>

## Manual QA
- <steps for reviewer / repo owner>
EOF
)"
```

---

### Step 7: Mark Issue `In review` & Stop

1. Update the issue's GitHub Project #1 status to **`In review`** using the `gh project item-edit` template and IDs in [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md#update-a-project-items-status).

> [!CAUTION]
> **MANDATORY STOP POINT**
> - Do **NOT** mark the issue as `Done`.
> - Do **NOT** close the issue (`gh issue close`).
> - Do **NOT** merge the PR into `main` (the repo owner merges PRs and marks issues `Done` via `merge-pr`).
> - Do **NOT** start or inspect the next issue in the same session.
>
> Report to the user:
> - Issue `#<num>` and title
> - Pull Request URL
> - Commits created
> - Verification results
> - Manual QA steps
>
> Then **STOP** and wait for explicit user instructions.

---

## Handling Blockers

If the issue is blocked by an external dependency or missing specification:

1. Comment on the GitHub issue explaining the blocker:
   ```bash
   gh issue comment <num> --body "Blocked: <reason>"
   ```
2. Move the Project #1 status back to `Ready` or `Backlog` (per [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md#project-1-field--option-ids)) if no active work remains, or leave in `In progress` with the blocker comment per team convention.
3. **STOP** and report the blocker—never pivot to an issue assigned to another contributor.
