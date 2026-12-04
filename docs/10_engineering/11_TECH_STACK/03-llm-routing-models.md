## 9. LLM routing — exact model IDs

This section is the decision the Brain Dump left as “Primary: OpenAI.” It is now pinned for dialect **and** for tools.

### 9.0 API id verification (updated 2026-12-01 per `ADR-028`)

These strings are **provider API ids**, not chat UI slugs. Do not substitute a marketing name or an unpinned snapshot.

| Role                             | API id                                | First-party                                                                                                                                                 | Notes                                                                                                                               |
| -------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Primary reply (sole writer)      | `meta/muse-spark-1.3` (Standard tier) | [Meta Pricing](https://dev.meta.ai/docs/pricing-rate-limits) · [Vercel AI Gateway](https://vercel.com/changelog/muse-spark-1-3-now-available-on-ai-gateway) | Sole customer-facing reply writer. Must use **Standard** tier (not Contributor) so customer PII/orders are not used for training.   |
| Reply fallback                   | `none` (single retry → handoff)       | —                                                                                                                                                           | On transient Muse failure, retry Muse **once** within the latency budget, then escalate `HUMAN_REQUIRED`.                           |
| Classifier / summary (ambiguous) | `gpt-5.6-luna` (`openai/gpt-4o-mini`) | [OpenAI Models](https://developers.openai.com/api/docs/models)                                                                                              | Runs only when deterministic rules do not match confidently.                                                                        |
| Classifier challenger (offline)  | `gpt-5.4-nano`                        | [OpenAI `gpt-5.4-nano`](https://developers.openai.com/api/docs/models/gpt-5.4-nano)                                                                         | Offline / shadow-mode evaluation only (`reasoning.effort = none`); do not swap live without passing `15` §14 safety & route checks. |
| Embeddings                       | `text-embedding-3-small`              | OpenAI embeddings                                                                                                                                           | 1536-d; behind exact/lexical SKU matching. Do not use `large` until NFR-PERF-06 fails.                                              |

**Forbidden / retired aliases:**

| Do not send                                                   | Why                                                                                    |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `meta/muse-spark-1.3` Contributor tier                        | Opts customer/merchant chats into Meta product-improvement training (`ADR-028`).       |
| `gpt-5.6` / `gpt-5.6-sol`                                     | Flagship price/latency; overkill for 2–3 sentence DMs.                                 |
| `gemini-3.5-flash` / `gpt-5.6-terra` / `claude-sonnet-5`      | Superseded as default reply/fallback pins by `ADR-028` (do not use without a new ADR). |
| `claude-sonnet-4-5`, `claude-sonnet-4.5`, `claude-sonnet-4-6` | Previous generation ids.                                                               |
| Cursor names (`claude-sonnet-5-thinking-*`, etc.)             | Not provider API ids.                                                                  |

Call options: OpenAI classifier/challenger `reasoning.effort = none` (or `low` if `none` is unavailable). Do not enable high thinking on the DM hot path.

### 9.1 The language problem

Inbound DMs in this market are routinely:

- Tunisian Arabic in **Arabic script**
- **Arabizi / Tunizi** (Latin): `b9adech`, `nheb nechri`, `famma hoodie M?` (3=ع, 7=ح, 9=ق, 5=خ, 8=غ)
- French
- Code-switching in one message

The sales agent must **understand Arabizi** and **reply in the same script** (`05` §4). A model that “speaks Arabic” but answers in MSA or switches script is a product failure, not a style issue.

### 9.2 Evidence (do not re-litigate from Twitter)

| Source                                      | What it measured                                                                                     | Winner                                                                                                                                                                                                  | Caveat                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **TounsiBench** (EMNLP 2025)                | Generate replies **in Tunisian Arabic**; dialectal adherence 0–2                                     | **GPT-4o** (1.95) ahead of GPT-4o-mini (1.87). Most other models drift to MSA                                                                                                                           | Gemini and Claude were **not** in the 10-model set                                   |
| **Mahdi 2025** (arXiv 2511.16683, Nov 2025) | **Tunizi → Arabic script** transliteration, Tunizi translation, sentiment. This is the Arabizi paper | **Gemini 2.5 Flash** best transliteration (CER **0.15**) and best translation (METEOR 0.45). Claude Sonnet 4.5 second (CER 0.19). **GPT-4o Mini** CER 0.26 and **normalizes Tunizi into MSA / English** | n=100, indicative; GPT-4o _full_ was not tested — mini is the weak OpenAI data point |
| **ESPRIT-Derja-Qwen3-8B / Labess-7B**       | Fine-tuned Derja / Arabizi                                                                           | Conversational dialect                                                                                                                                                                                  | Authors warn **factual answers are unreliable**. Unusable as a grounded sales agent  |

**Product constraint the papers do not measure:** tool calling, structured outputs, and “never invent a price.” That is why we do **not** use a Derja-finetuned 8B as primary, and why the classifier stays on a model with excellent JSON/tools.

### 9.3 Decision — split by stage (`ADR-028`)

Customer-facing Derja/Arabizi/French replies use **`meta/muse-spark-1.3` (Standard tier)** as the **sole** reply writer so customer-facing behavior, grounding, and dialect adhere to one target. Intent routing uses deterministic code rules first, calling **`gpt-5.6-luna` (`openai/gpt-4o-mini`)** only on ambiguous turns (`05` §5, `15` §6). On a Muse outage, retry Muse once within the latency ceiling and otherwise hand off safely to a human — do not fall back to a second LLM writer.

| Stage                                                                  | Model id                     | Provider        | Why this id                                                                                                                                                                       |
| ---------------------------------------------------------------------- | ---------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Response Generator** (customer-visible reply, tool-using sales turn) | **`meta/muse-spark-1.3`**    | Meta (Standard) | Sole customer-reply writer (`$1.25` in / `$4.25` out / `$0.15` cached per 1M tokens). Standard tier keeps live customer chats out of model training.                              |
| **Fallback** (on Muse transient error/timeout)                         | **None (1 retry → handoff)** | —               | Retry Muse once for eligible transient failures within the turn time budget; otherwise escalate `HUMAN_REQUIRED`. Optional second writer (e.g. `gpt-5.4-mini`) is post-pilot.     |
| **Intent classifier** (ambiguous turns behind rules)                   | **`gpt-5.6-luna`**           | OpenAI          | `openai/gpt-4o-mini` (`$0.15`/`$0.60` per 1M). Cheap, structured JSON behind deterministic rules. Challenger `gpt-5.4-nano` (`reasoning.effort = none`) tested offline in shadow. |
| **Conversation summary** (handoff briefing)                            | **`gpt-5.6-luna`**           | OpenAI          | Small/fast, as specified in `05` §16. Template fallback if it fails.                                                                                                              |
| **Embeddings**                                                         | **`text-embedding-3-small`** | OpenAI          | 1536 dimensions; pgvector index size and NFR-PERF-06. Exact/lexical SKU & alias matching runs before vector search.                                                               |
| **AI suggestions** (staff drafts)                                      | Same as Response Generator   | —               | Same guardrails, same dialect. Billed in `ai_usage`.                                                                                                                              |

**Do not use on customer replies:** `gpt-5.6-luna` / `gpt-4o-mini` (normalizes Tunizi to MSA), `gpt-5.6-sol` (overkill cost/latency), Muse Contributor tier (training opt-in), or open-weight Derja 7B/8B models (ungrounded).

### 9.4 Defaults stored in `ai_settings`

Seeded per business; Owner/Admin may change **within the allow-list below**. `custom_system_append` still cannot weaken grounding (`05` §3.2).

| Field                                | MVP default                               |
| ------------------------------------ | ----------------------------------------- |
| `model_primary`                      | `meta/muse-spark-1.3`                     |
| `model_fallback`                     | `none` (disabled)                         |
| `model_classifier`                   | `gpt-5.6-luna`                            |
| `model_summary`                      | `gpt-5.6-luna`                            |
| `embedding_model`                    | `text-embedding-3-small`                  |
| `temperature` (generator)            | **0.4** — natural Derja without wandering |
| `temperature` (classifier / summary) | **0**                                     |
| `max_tokens` (generator)             | **400** — DMs are short (`05` §15.2)      |
| `max_tokens` (classifier)            | **200**                                   |
| `rag_top_k`                          | **5**                                     |
| `confidence_threshold`               | **0.65**                                  |

Allow-list for `model_primary` in pilot: `meta/muse-spark-1.3`. Anything else is a spec change (`ADR-028`).

### 9.5 Provider failure order (Response Generator)

```
meta/muse-spark-1.3 (Standard)
  → eligible transient error / timeout 15s (and elapsed < 20s)
meta/muse-spark-1.3 (1 retry)
  → timeout / error
escalate HUMAN_REQUIRED reason=ai_timeout / integration_failure (optional fixed handoff message)
```

Do not fall back to a second LLM writer (`gpt-4o` / `claude-sonnet-5`) or send a degraded apology composed “from memory.” `05` §19.

### 9.6 SDKs and env

| Provider Layer    | Packages                | Auth env                             |
| ----------------- | ----------------------- | ------------------------------------ |
| Vercel AI Gateway | `ai`, `@ai-sdk/gateway` | `AI_GATEWAY_API_KEY`                 |
| OpenID Connect    | `ai`, `@ai-sdk/gateway` | `VERCEL_OIDC_TOKEN` (optional cloud) |

All requests route through **Vercel AI SDK + Vercel AI Gateway** (`AiGatewayService`), providing a single centralized credential (`AI_GATEWAY_API_KEY`) for OpenAI, Google Gemini, Anthropic Claude, and embeddings. Provider port lives in the AI module (`AiGatewayService`); tools call **our** services, not vendor “agent” loops.

Timeouts: **15s** per attempt (`05` §19). Total generator budget must leave room for tools + one fallback inside p95 **30s** inbound→first reply.

### 9.7 Dialect instructions (generator, not a second model)

The primary model still needs an explicit contract or it will answer Arabizi in Arabic script or MSA:

1. Detect script in Normalize (already required).
2. System prompt: match customer language **and script**; Arabizi stays Arabizi; do not “correct” into MSA; do not translate product names.
3. Golden set **must** include ≥30 Arabizi turns, ≥30 Arabic-script Derja, ≥20 French, ≥20 mixed (`famma black hoodie size M?`).

A Derja-finetuned 8B is **not** a post-processor in MVP (extra hop, ungrounded). Revisit only if the golden set fails dialectal adherence after prompt work (OQ-47).

### 9.8 Cost posture (pilot baseline)

- **Generator (`meta/muse-spark-1.3` Standard):** `$1.25` in / `$4.25` out / `$0.15` cached input per 1M tokens. This dominates variable spend (~80–90% of total pilot infra+AI cost).
- **Primary cost lever:** Keep Muse input prompts lean (`8,000 → 5,000` tokens target) by fetching only relevant products (exact/lexical first), trimming tool payloads, and summarizing older turns into compact state before relying on prompt caching.
- **Routing & metering:** Deterministic rules short-circuit clear messages at `$0`; `gpt-5.6-luna` (`gpt-4o-mini`, `$0.15`/`$0.60`) handles only ambiguous turns. `MODEL_REGISTRY` in `AiGatewayService` **must** carry exact current provider rates so `ai_usage` tracks real per-shop cost (including suggestions, retries, classifier, and embeddings, NFR-COST-01). Set explicit per-shop reply allowances before pilot billing.

---
