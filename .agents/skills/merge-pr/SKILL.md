---
name: merge-pr
description: Repo-owner workflow to review and cleanly merge pull requests into main while preserving linear commit history (no merge commits). Runs the code-review skill before landing, keeps or enhances each commit message, preserves each commit's original human author, adds Co-authored-by trailers for other humans who helped, and closes + marks linked GitHub Project #1 issues as Done. Use when the repo owner asks to merge a PR, review and merge a pull request, or land contributor branches cleanly.
---

# Repo-Owner Pull Request Review & Linear Merge Workflow

This skill is for the **repo owner** to review, cleanly rebase, attribute, and land pull requests onto `main`, then close and mark resolved issues as **`Done`** on GitHub Project #1 (`ai sales kanban`). See [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md) for Project IDs and `gh` commands.

> [!IMPORTANT]
> **Core Principles**
> 1. **Review Before Landing**: Always execute `.agents/skills/code-review/SKILL.md` against `origin/main` before committing or merging anything onto `main`.
> 2. **Linear History Only**: **NEVER** create vague merge commits (`"Merge pull request #N from ..."`). **NEVER** squash distinct logical commits into one commit. Keep commits separate with clear, descriptive messages (keep good originals or enhance vague ones).
> 3. **Original Author Preservation**: Always preserve each commit's original human author (`GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_AUTHOR_DATE`). Never overwrite a contributor's authorship with the repo owner.
> 4. **Credit Human Collaborators**: Add `Co-authored-by: Name <email>` trailers for every other human who helped with the commit or PR (co-authors, folded fixup authors, reviewers/collaborators who contributed edits, or the repo owner if they fixed review issues or conflicts). When rewriting a commit per `commit/SKILL.md` (or when requested by the repo owner), omit AI/bot trailers.
> 5. **`Done` Happens Only Here**: Closing related issues and moving them to **`Done`** on GitHub Project #1 (per [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md)) happens strictly **after** the commits land on `main`.

---

## The 5-Step Repo-Owner Merge Cycle

```
[1. Inspect PR & Issues] ──> [2. Fetch & Code Review] ──> [3. Rebase, Messages & Authors] ──> [4. Land Linearly] ──> [5. Close & Mark Done]
```

---

### Step 1: Select & Inspect Pull Request + Related Issues

1. If no PR number is given, list open PRs and ask the repo owner to confirm if more than one is open:

```bash
gh pr list --state open --json number,title,headRefName,baseRefName,author,url,isDraft,statusCheckRollup
```

2. Fetch complete PR metadata:

```bash
gh pr view <pr> --json number,title,url,state,isDraft,headRefName,headRepository,headRepositoryOwner,baseRefName,maintainerCanModify,author,commits,files,reviews,comments,closingIssuesReferences,statusCheckRollup,body
gh pr checks <pr>
```

3. Identify **all** related GitHub issues:
   - Check `closingIssuesReferences`, PR body (`Closes #N`, `Fixes #N`, `#N`), and PR commit messages.
   - Cross-check against Project #1 (`gh project item-list 1 --owner octowares --limit 1000 --format json`) in case the contributor forgot to write `Closes #N` in the PR body.
4. Warn the repo owner immediately if `isDraft` is true or if any CI checks failed/are pending.

---

### Step 2: Fetch PR Locally & Run Mandatory `code-review` Skill

1. Ensure your local working tree is clean (`git status`), then fetch `origin/main` and check out the PR onto a clean temporary branch:

```bash
git fetch origin main pull/<pr>/head:pr-merge-<pr>
git checkout pr-merge-<pr>
```

2. **MANDATORY**: Read and execute [`.agents/skills/code-review/SKILL.md`](../code-review/SKILL.md):
   - **Fixed point**: `origin/main` (`git diff origin/main...HEAD`, `git log origin/main..HEAD --oneline`).
   - **Spec source**: Fetch each related GitHub issue via [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md):
     ```bash
     gh issue view <num> --comments
     ```
   - **Standards source**: `AGENTS.md`, `.agents/rules/*.md`, and the Fowler smell baseline in `code-review/SKILL.md`.
   - Spawn the **Standards** and **Spec** sub-agents in parallel and present both `## Standards` and `## Spec` sections to the repo owner.

   **Commit-by-Commit Review Mode (Multi-Commit / Large PRs):**
   Use this two-level mode whenever the repo owner asks to review commits one by one, or when a PR has many commits touching many files (e.g., >3 commits or a large multi-file diff):
   - **Level 1 — Per-Commit Review (topological order):** List commits via `git log --reverse origin/main..HEAD --format="%H %s"` and review each commit's isolated diff (`git show <sha>`). For PRs with many commits, fan out parallel sub-agents (via `run_workflow` or parallel `research` sub-agents—one per commit) so each reviewer inspects only one `git show <sha>` diff against repo standards, message accuracy, and author/helper attribution without overflowing context. If a single monolithic commit touches many files (e.g., 15+ files), split that commit's review across parallel sub-agents by package/directory (`git show <sha> -- apps/api`, `apps/web`, `packages/*`). Optionally check per-commit greenness with `git rebase origin/main -x "pnpm check:full"` when requested. Present findings commit-by-commit so the owner can approve, reword, or fix each commit before landing.
   - **Level 2 — Final Whole-PR Check:** Run the combined `code-review` pass (`git diff origin/main...HEAD`) against the GitHub issue spec to catch cross-commit regressions, forgotten guards, or dead code introduced across commits.
3. If CI failed or did not run on the PR head, run local verification (`pnpm check:full` or `pnpm test:everything --skip-e2e`) and report the results.
4. **Review Gate**:
   - If `code-review` or local verification finds blocking bugs, security/tenancy violations, failing tests, or missing spec requirements, **STOP and ask the repo owner** how to proceed:
     1. Request changes on the PR (`gh pr review <pr> --request-changes --body "..."`) and abort merge (cleanup `git checkout main && git branch -D pr-merge-<pr>`).
     2. Fix the issues on `pr-merge-<pr>` before landing (re-run verification and add the fixer as `Co-authored-by:` or in a separate attributed commit).
     3. Explicitly override and proceed with merge.

---

### Step 3: Rebase Linearly, Keep/Enhance Messages & Attribute Authors/Helpers

1. Rebase the temporary PR branch cleanly onto the latest `origin/main`:

```bash
git rebase origin/main
```

- If merge conflicts occur, resolve them carefully, re-run verification (`pnpm check:full` / affected tests) **and re-run `code-review` on the conflict-resolution changes**, and include the repo owner as a helper (`Co-authored-by:`) on affected commits.

2. Inspect every commit in `origin/main..HEAD`:

```bash
git log origin/main..HEAD --format="=== %H ===%nAuthor: %an <%ae> (%ad)%nSubject: %s%n%b"
```

3. Gather all human helper identities (`Name <email>`):
   - Existing human `Co-authored-by:` trailers already on the commits.
   - Other human authors from pure `fixup!`/WIP commits folded into a parent commit (only fold pure fixup/WIP noise—**keep distinct logical commits separate**).
   - Human reviewers, collaborators, or issue co-assignees who helped, plus the repo owner if they made edits during review or conflict resolution.
   - Resolve contributor emails from `git log --format="%an <%ae>"`, PR commit metadata, or `gh api users/<login>` (fallback: `<id>+<login>@users.noreply.github.com`).
   - When rewriting a commit message per `commit/SKILL.md` (or when requested by the repo owner), omit AI/bot trailers.
   - Confirm with the repo owner whether anyone else helped and should receive a `Co-authored-by:` trailer.

4. Enhance messages / apply trailers **without losing original author metadata**:
   - If a commit already has a clear, descriptive message, valid human author, and no missing trailers or AI noise: **leave it untouched**.
   - If a commit message is vague (e.g. `"wip"`, `"fix"`, `"updates"`), lacks context, needs AI-trailer cleanup, or needs `Co-authored-by:` trailers:
     - Rewrite the message following [`.agents/skills/commit/SKILL.md`](../commit/SKILL.md) (`<gitmoji> <type>(<scope>): <imperative description>` + concise `- ` bullet points strictly matching `git show <sha>`).
     - **NEVER lose authorship or timestamps** when rewriting! Replay commits onto a fresh branch from `origin/main` while explicitly exporting each commit's original `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, and `GIT_AUTHOR_DATE`:

```bash
# Example for replaying a commit with enhanced message + Co-authored-by while preserving original author:
ORIG_NAME=$(git show -s --format='%an' <sha>)
ORIG_EMAIL=$(git show -s --format='%ae' <sha>)
ORIG_DATE=$(git show -s --format='%aI' <sha>)

git cherry-pick --no-commit <sha>
GIT_AUTHOR_NAME="$ORIG_NAME" \
GIT_AUTHOR_EMAIL="$ORIG_EMAIL" \
GIT_AUTHOR_DATE="$ORIG_DATE" \
git commit -m "<subject>" -m "- <bullet 1>
- <bullet 2>

Co-authored-by: <Helper Name> <helper@example.com>"
```

     - Deduplicate `Co-authored-by:` trailers and omit the commit's primary author from `Co-authored-by:`.

5. Whenever any commit message, trailer, or history was rewritten or review fixes were added, show `git log origin/main..HEAD --format=fuller` to the repo owner and confirm before landing on `main` (unless already pre-approved in the current turn).

---

### Step 4: Land Linearly on `main` (Zero Merge Commits)

Choose the landing path that matches Step 3:

- **Case A — No commits were rewritten** (original commits are already clean, reviewed, and rebased/rebaseable):

```bash
gh pr merge <pr> --rebase
git checkout main && git pull --ff-only origin main
```

- **Case B — Commits were rewritten/rebased/fixed locally & PR head branch is editable** (same-repo branch or `maintainerCanModify: true`):
  1. Push the polished linear commits back to the PR's head branch so GitHub records the PR as **Merged** with the exact attributed commits:
     ```bash
     # Same-repo PR branch:
     git push --force-with-lease origin pr-merge-<pr>:<headRefName>
     ```
     *(For a fork PR with `maintainerCanModify: true`, push to the fork remote's `<headRefName>`.)*
  2. Land linearly onto `main`:
     ```bash
     # Note: force-pushing the rewritten branch may re-trigger CI checks.
     # If branch protection requires status checks, wait or use --auto:
     gh pr checks <pr> --watch || true
     gh pr merge <pr> --rebase
     git checkout main && git pull --ff-only origin main
     ```
     *(If required checks are still running and you want GitHub to merge as soon as they pass, run `gh pr merge <pr> --rebase --auto`.)*

- **Case C — Fork PR without maintainer push access & commits were rewritten**:
  1. Fast-forward `main` and push:
     ```bash
     git checkout main
     git pull --ff-only origin main
     git merge --ff-only pr-merge-<pr>
     git push origin main
     ```
  2. Close the PR with a comment listing the landed commit SHAs:
     ```bash
     gh pr close <pr> --comment "Rebased and merged linearly onto main: <commit-shas>"
     ```

Clean up the temporary branch and update the knowledge graph:

```bash
git branch -D pr-merge-<pr>
graphify update .
```

Verify `git log origin/main -n 5 --oneline --graph` shows a clean linear history with **zero** `"Merge pull request #..."` commits.

---

### Step 5: Close Related Issues & Mark `Done` on GitHub Project #1

For every issue resolved by the PR:

1. Close the issue if it is still `OPEN`:

```bash
gh issue view <num> --json state --jq '.state'
gh issue close <num> --comment "Merged linearly onto main via PR #<pr> (<commit-shas>)."
```

2. Update the issue's GitHub Project #1 Status to **`Done`** using the `gh project item-edit` template and IDs in [`docs/agents/issue-tracker.md`](../../../docs/agents/issue-tracker.md#update-a-project-items-status).

3. Report the final summary to the repo owner:
   - PR link and landing method (`--rebase` / linear fast-forward)
   - Code review summary (`## Standards` & `## Spec`) and verification results
   - Each landed commit (`SHA`, subject, original author, and `Co-authored-by:` helpers)
   - Each closed issue and confirmation that its Project #1 status is now `Done`
