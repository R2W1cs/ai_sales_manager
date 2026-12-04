-- ADR-028: Muse Spark 1.3 Standard sole reply writer with single-retry -> handoff (no fallback LLM)
ALTER TABLE "ai_settings"
  ALTER COLUMN "model_primary" SET DEFAULT 'meta/muse-spark-1.3',
  ALTER COLUMN "model_fallback" SET DEFAULT 'none';
