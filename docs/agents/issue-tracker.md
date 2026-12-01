# Issue Tracker & GitHub Project Reference

Canonical GitHub issue and project board configuration for `octowares/ai-sales-manager`.

- **Repository:** `octowares/ai-sales-manager`
- **GitHub Project:** Org `octowares`, Project `#1` (`ai sales kanban`)
- **PHASES Board (View 6):** https://github.com/orgs/octowares/projects/1/views/6
- **Legacy Note:** Do **not** use the deprecated local `backlog/` folder or `backlog/_runner.py` as the live task board. GitHub Project `#1` is the single source of truth.

---

## Project #1 Field & Option IDs

| Resource              | ID                               |
| :-------------------- | :------------------------------- |
| **Project Node ID**   | `PVT_kwDOFYA8ac4BtY3I`           |
| **Status Field ID**   | `PVTSSF_lADOFYA8ac4BtY3Izhrik88` |
| Status: `Backlog`     | `f75ad846`                       |
| Status: `Ready`       | `61e4505c`                       |
| Status: `In progress` | `47fc9ee4`                       |
| Status: `In review`   | `df73e18b`                       |
| Status: `Done`        | `98236657`                       |

If project fields or options are ever modified, re-query live IDs with:

```bash
gh project view 1 --owner octowares --format json
gh project field-list 1 --owner octowares --format json
```

---

## Standard `gh` Commands

### Identify Authenticated Contributor

```bash
gh api user --jq '.login'
```

### Fetch a Single Issue & Comments

```bash
gh issue view <number> --json number,title,body,state,assignees,labels,milestone,comments,url
```

### List All Project #1 Items

```bash
gh project item-list 1 --owner octowares --limit 200 --format json
```

### Update a Project Item's Status

```bash
gh project item-edit \
  --project-id "PVT_kwDOFYA8ac4BtY3I" \
  --id "<ITEM_ID>" \
  --field-id "PVTSSF_lADOFYA8ac4BtY3Izhrik88" \
  --single-select-option-id "<OPTION_ID>"
```

### Close an Issue (Repo Owner on Merge to `main`)

```bash
gh issue close <number> --comment "Merged linearly to main via PR #<pr> (<commit-shas>)."
```
