-- ============================================================================
-- SIGMATA-LAKSA 014: Citizen Satisfaction & Zero-Shot ABSA Subsystem
-- ============================================================================
-- Tables:
--   1. citizen_feedback     : Immutable citizen satisfaction ratings & comments
--   2. feedback_absa_jobs   : Durable async inference job queue with retry & lease
--   3. feedback_absa_results: Immutable per-aspect ABSA outputs (8 taxonomy aspects)
-- ============================================================================

CREATE TABLE IF NOT EXISTS citizen_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL UNIQUE REFERENCES laksaComplaints(id) ON DELETE RESTRICT,
    citizen_subject text NOT NULL,
    municipality_id uuid NOT NULL REFERENCES municipalities(municipality_id) ON DELETE RESTRICT,
    responsible_opd_id uuid NULL,
    responsible_opd_label text NOT NULL DEFAULT '',
    category_label text NOT NULL DEFAULT '',
    service_rating smallint NOT NULL CHECK (service_rating BETWEEN 1 AND 5),
    speed_rating smallint NOT NULL CHECK (speed_rating BETWEEN 1 AND 5),
    comment text NULL CHECK (comment IS NULL OR char_length(comment) <= 4000),
    is_confidential boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feedback_absa_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feedback_id uuid NOT NULL UNIQUE REFERENCES citizen_feedback(id) ON DELETE RESTRICT,
    status text NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'skipped', 'disabled')),
    skip_reason text NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
    lease_id text NULL,
    lease_until timestamptz NULL,
    next_run_at timestamptz NOT NULL DEFAULT now(),
    last_error text NULL,
    provider text NOT NULL DEFAULT 'featherless',
    model_id text NOT NULL DEFAULT '',
    prompt_version text NOT NULL DEFAULT 'v1.0.0',
    taxonomy_version text NOT NULL DEFAULT 'v1.0.0',
    prompt_tokens integer NULL CHECK (prompt_tokens IS NULL OR prompt_tokens >= 0),
    completion_tokens integer NULL CHECK (completion_tokens IS NULL OR completion_tokens >= 0),
    total_tokens integer NULL CHECK (total_tokens IS NULL OR total_tokens >= 0),
    inference_duration_ms integer NULL CHECK (inference_duration_ms IS NULL OR inference_duration_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz NULL,
    completed_at timestamptz NULL
);

CREATE TABLE IF NOT EXISTS feedback_absa_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feedback_id uuid NOT NULL REFERENCES citizen_feedback(id) ON DELETE RESTRICT,
    aspect text NOT NULL CHECK (aspect IN (
        'response_speed',
        'resolution_effectiveness',
        'staff_professionalism',
        'communication_quality',
        'procedural_accessibility',
        'transparency',
        'resolution_durability',
        'fairness'
    )),
    sentiment text NOT NULL CHECK (sentiment IN (
        'positive',
        'negative',
        'neutral',
        'mixed',
        'not_mentioned'
    )),
    evidence_excerpt text NULL,
    provider text NOT NULL,
    model_id text NOT NULL,
    prompt_version text NOT NULL,
    taxonomy_version text NOT NULL,
    analyzed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (feedback_id, aspect),
    CHECK ((sentiment = 'not_mentioned' AND evidence_excerpt IS NULL) OR (sentiment <> 'not_mentioned'))
);

-- Indexes for analytics filtering, municipality isolation, and job polling
CREATE INDEX IF NOT EXISTS idx_citizen_feedback_mun_created
    ON citizen_feedback (municipality_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_citizen_feedback_mun_opd_created
    ON citizen_feedback (municipality_id, responsible_opd_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_citizen_feedback_mun_cat_created
    ON citizen_feedback (municipality_id, category_label, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_citizen_feedback_citizen_created
    ON citizen_feedback (citizen_subject, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_absa_jobs_poll
    ON feedback_absa_jobs (status, next_run_at ASC)
    WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_feedback_absa_results_aspect_sentiment
    ON feedback_absa_results (aspect, sentiment, feedback_id);

CREATE INDEX IF NOT EXISTS idx_feedback_absa_results_feedback
    ON feedback_absa_results (feedback_id);

-- Immutability triggers for audit preservation
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_citizen_feedback_immutable'
          AND tgrelid = 'citizen_feedback'::regclass
    ) THEN
        CREATE TRIGGER trg_citizen_feedback_immutable
            BEFORE UPDATE OR DELETE ON citizen_feedback
            FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_feedback_absa_results_immutable'
          AND tgrelid = 'feedback_absa_results'::regclass
    ) THEN
        CREATE TRIGGER trg_feedback_absa_results_immutable
            BEFORE UPDATE OR DELETE ON feedback_absa_results
            FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
    END IF;
END $$;
