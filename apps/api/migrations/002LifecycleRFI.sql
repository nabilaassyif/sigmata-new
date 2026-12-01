-- ============================================================================
-- SIGMATA-LAKSA 002: Immutable Complaint Lifecycle, Drafts, RFI,
-- Effective Context Versioning, Inference Outbox/Predictions, and Audit Log
-- ============================================================================

-- 1. Sequence for deterministic official complaint numbering (post-submission only)
CREATE SEQUENCE IF NOT EXISTS complaint_official_number_seq START WITH 1001 INCREMENT BY 1;

-- 2. Extend laksaComplaints with lifecycle & effective context columns
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS official_number text;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS citizen_category text;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'pending_verification';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_context_version integer NOT NULL DEFAULT 1;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_title text NOT NULL DEFAULT '';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_description text NOT NULL DEFAULT '';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_district text NOT NULL DEFAULT '';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_city text NOT NULL DEFAULT '';
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_latitude double precision;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_longitude double precision;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS effective_incident_location geography(Point, 4326);
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS current_assignment_id uuid;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS responsible_officer_subject text;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS latest_prediction_id uuid;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS active_rfi_count integer NOT NULL DEFAULT 0;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS rejected_reason text;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS verified_by text;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE laksaComplaints ADD COLUMN IF NOT EXISTS closed_at timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'laksacomplaints_official_number_key'
    ) THEN
        ALTER TABLE laksaComplaints ADD CONSTRAINT laksacomplaints_official_number_key UNIQUE (official_number);
    END IF;
END $$;

ALTER TABLE laksaComplaints DROP CONSTRAINT IF EXISTS laksacomplaints_status_check;
ALTER TABLE laksaComplaints
    ADD CONSTRAINT laksacomplaints_status_check
    CHECK (status IN ('pending','processing','awaitingOperator','forwarded','rejected','resolved','closed'));

ALTER TABLE laksaComplaints DROP CONSTRAINT IF EXISTS laksacomplaints_workflow_stage_check;
ALTER TABLE laksaComplaints
    ADD CONSTRAINT laksacomplaints_workflow_stage_check
    CHECK (workflow_stage IN (
        'pending_verification',
        'pending_disposition',
        'pending_opd_acceptance',
        'in_progress',
        'pending_resolution_review',
        'resolved',
        'closed',
        'rejected'
    ));

ALTER TABLE laksaComplaints DROP CONSTRAINT IF EXISTS laksacomplaints_effective_coords_check;
ALTER TABLE laksaComplaints
    ADD CONSTRAINT laksacomplaints_effective_coords_check
    CHECK ((effective_latitude IS NULL) = (effective_longitude IS NULL));

CREATE INDEX IF NOT EXISTS laksaComplaintsWorkflowIdx
    ON laksaComplaints (municipalityId, workflow_stage, priorityScore DESC, slaDueAt ASC);
CREATE INDEX IF NOT EXISTS laksaComplaintsAgencyStageIdx
    ON laksaComplaints (agencyId, workflow_stage, priorityScore DESC, slaDueAt ASC);

-- 3. Mutable Citizen Drafts (never start SLA clocks or production inference)
CREATE TABLE IF NOT EXISTS complaint_drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    citizen_subject text NOT NULL,
    municipality_id uuid NOT NULL,
    title text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    citizen_category text,
    district text NOT NULL DEFAULT '',
    city text NOT NULL DEFAULT '',
    latitude double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision CHECK (longitude BETWEEN -180 AND 180),
    incident_location geography(Point, 4326),
    is_public boolean NOT NULL DEFAULT true,
    complaint_type text NOT NULL DEFAULT 'non_oversight' CHECK (complaint_type IN ('non_oversight', 'oversight')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'deleted')),
    submitted_complaint_id uuid REFERENCES laksaComplaints(id),
    submitted_idempotency_key text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

CREATE INDEX IF NOT EXISTS complaint_drafts_owner_idx
    ON complaint_drafts (citizen_subject, status, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS complaint_drafts_submit_idemp_idx
    ON complaint_drafts (id, submitted_idempotency_key)
    WHERE submitted_idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS complaint_draft_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    draft_id uuid NOT NULL REFERENCES complaint_drafts(id) ON DELETE CASCADE,
    object_key text NOT NULL,
    file_name text NOT NULL DEFAULT '',
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    sha256_hex text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_draft_attachments_draft_idx
    ON complaint_draft_attachments (draft_id, created_at ASC);

-- 4. Immutable Original Submission Snapshot & Evidence
CREATE TABLE IF NOT EXISTS complaint_submissions (
    complaint_id uuid PRIMARY KEY REFERENCES laksaComplaints(id),
    draft_id uuid REFERENCES complaint_drafts(id),
    official_number text NOT NULL UNIQUE,
    citizen_subject text NOT NULL,
    municipality_id uuid NOT NULL,
    original_title text NOT NULL DEFAULT '',
    original_description text NOT NULL,
    original_district text NOT NULL DEFAULT '',
    original_city text NOT NULL DEFAULT '',
    original_latitude double precision CHECK (original_latitude BETWEEN -90 AND 90),
    original_longitude double precision CHECK (original_longitude BETWEEN -180 AND 180),
    original_incident_location geography(Point, 4326),
    original_citizen_category text,
    original_is_public boolean NOT NULL DEFAULT true,
    original_complaint_type text NOT NULL DEFAULT 'non_oversight',
    original_photo_key text,
    original_photo_mime text,
    original_photo_sha256 text,
    submission_version integer NOT NULL DEFAULT 1,
    content_sha256 text NOT NULL,
    reconstructed_from_legacy boolean NOT NULL DEFAULT false,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((original_latitude IS NULL) = (original_longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS complaint_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    source_type text NOT NULL CHECK (source_type IN ('original_submission', 'rfi_response', 'resolution_evidence')),
    source_ref_id uuid,
    object_key text NOT NULL,
    file_name text NOT NULL DEFAULT '',
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    sha256_hex text NOT NULL DEFAULT '',
    uploaded_by text NOT NULL,
    is_original boolean NOT NULL DEFAULT false,
    is_accepted boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_evidence_complaint_idx
    ON complaint_evidence (complaint_id, source_type, created_at ASC);

-- 5. Request for Information (RFI) Subsystem
CREATE TABLE IF NOT EXISTS complaint_rfis (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    municipality_id uuid NOT NULL,
    sequence_number integer NOT NULL CHECK (sequence_number >= 1),
    requested_by_subject text NOT NULL,
    requested_by_role text NOT NULL,
    requested_by_agency_id uuid REFERENCES laksaAgencies(id),
    reason text NOT NULL,
    citizen_instructions text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'responded', 'under_review', 'accepted', 'rejected', 'follow_up_required', 'expired', 'cancelled')),
    due_at timestamptz,
    sla_instance_id uuid REFERENCES complaint_sla_instances(id),
    parent_rfi_id uuid REFERENCES complaint_rfis(id),
    reviewed_by_subject text,
    reviewed_at timestamptz,
    review_note text,
    cancelled_by_subject text,
    cancelled_at timestamptz,
    cancel_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (complaint_id, sequence_number)
);

CREATE INDEX IF NOT EXISTS complaint_rfis_complaint_idx
    ON complaint_rfis (complaint_id, created_at DESC);
CREATE INDEX IF NOT EXISTS complaint_rfis_status_due_idx
    ON complaint_rfis (status, due_at)
    WHERE status IN ('open', 'follow_up_required');

CREATE TABLE IF NOT EXISTS complaint_rfi_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rfi_id uuid NOT NULL REFERENCES complaint_rfis(id) ON DELETE CASCADE,
    field_key text NOT NULL
        CHECK (field_key IN ('narrative_clarification', 'incident_location', 'incident_details', 'additional_photo', 'missing_document', 'other')),
    label text NOT NULL,
    instructions text NOT NULL DEFAULT '',
    required boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    UNIQUE (rfi_id, field_key)
);

CREATE TABLE IF NOT EXISTS complaint_rfi_response_drafts (
    rfi_id uuid PRIMARY KEY REFERENCES complaint_rfis(id) ON DELETE CASCADE,
    citizen_subject text NOT NULL,
    summary_note text NOT NULL DEFAULT '',
    items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    attachment_evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaint_rfi_responses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rfi_id uuid NOT NULL REFERENCES complaint_rfis(id),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    attempt_number integer NOT NULL CHECK (attempt_number >= 1),
    citizen_subject text NOT NULL,
    summary_note text NOT NULL DEFAULT '',
    content_sha256 text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (rfi_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS complaint_rfi_responses_rfi_idx
    ON complaint_rfi_responses (rfi_id, attempt_number DESC);

CREATE TABLE IF NOT EXISTS complaint_rfi_response_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    response_id uuid NOT NULL REFERENCES complaint_rfi_responses(id),
    rfi_item_id uuid NOT NULL REFERENCES complaint_rfi_items(id),
    field_key text NOT NULL
        CHECK (field_key IN ('narrative_clarification', 'incident_location', 'incident_details', 'additional_photo', 'missing_document', 'other')),
    text_value text,
    proposed_district text,
    proposed_city text,
    proposed_latitude double precision CHECK (proposed_latitude BETWEEN -90 AND 90),
    proposed_longitude double precision CHECK (proposed_longitude BETWEEN -180 AND 180),
    evidence_id uuid REFERENCES complaint_evidence(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((proposed_latitude IS NULL) = (proposed_longitude IS NULL))
);

-- Append-only review amendments; only accepted amendments feed effective context.
CREATE TABLE IF NOT EXISTS complaint_amendments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    rfi_id uuid NOT NULL REFERENCES complaint_rfis(id),
    response_id uuid NOT NULL REFERENCES complaint_rfi_responses(id),
    response_item_id uuid NOT NULL REFERENCES complaint_rfi_response_items(id),
    field_key text NOT NULL
        CHECK (field_key IN ('narrative_clarification', 'incident_location', 'incident_details', 'additional_photo', 'missing_document', 'other')),
    review_decision text NOT NULL CHECK (review_decision IN ('accepted', 'rejected')),
    review_reason text,
    text_value text,
    proposed_district text,
    proposed_city text,
    proposed_latitude double precision CHECK (proposed_latitude BETWEEN -90 AND 90),
    proposed_longitude double precision CHECK (proposed_longitude BETWEEN -180 AND 180),
    proposed_incident_location geography(Point, 4326),
    evidence_id uuid REFERENCES complaint_evidence(id),
    is_active_for_field boolean NOT NULL DEFAULT false,
    superseded_by_amendment_id uuid REFERENCES complaint_amendments(id),
    decided_by_subject text NOT NULL,
    decided_at timestamptz NOT NULL DEFAULT now(),
    context_version integer,
    CHECK ((proposed_latitude IS NULL) = (proposed_longitude IS NULL))
);

CREATE INDEX IF NOT EXISTS complaint_amendments_complaint_idx
    ON complaint_amendments (complaint_id, field_key, decided_at DESC);
-- Prevent multiple active accepted amendments for the same single-value field
CREATE UNIQUE INDEX IF NOT EXISTS complaint_amendments_active_field_uidx
    ON complaint_amendments (complaint_id, field_key)
    WHERE is_active_for_field = true AND field_key IN ('narrative_clarification', 'incident_location', 'incident_details');

-- 6. Monotonic Effective Complaint Context Versions (Immutable)
CREATE TABLE IF NOT EXISTS complaint_context_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    version integer NOT NULL CHECK (version >= 1),
    source_event text NOT NULL,
    source_ref_id uuid,
    effective_title text NOT NULL DEFAULT '',
    effective_description text NOT NULL,
    effective_district text NOT NULL DEFAULT '',
    effective_city text NOT NULL DEFAULT '',
    effective_latitude double precision CHECK (effective_latitude BETWEEN -90 AND 90),
    effective_longitude double precision CHECK (effective_longitude BETWEEN -180 AND 180),
    effective_incident_location geography(Point, 4326),
    accepted_amendments_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    accepted_evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    context_sha256 text NOT NULL,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (complaint_id, version),
    CHECK ((effective_latitude IS NULL) = (effective_longitude IS NULL))
);

CREATE INDEX IF NOT EXISTS complaint_context_versions_complaint_idx
    ON complaint_context_versions (complaint_id, version DESC);

-- 7. Durable Inference Jobs, Immutable Prediction History & Classification History
CREATE TABLE IF NOT EXISTS complaint_inference_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id text NOT NULL UNIQUE,
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    context_version integer NOT NULL CHECK (context_version >= 1),
    trigger_type text NOT NULL CHECK (trigger_type IN (
        'initial_submission',
        'accepted_rfi_amendment',
        'manual_operator',
        'manual_opd',
        'jurisdiction_review'
    )),
    requested_by_subject text NOT NULL,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'retrying', 'stale')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
    lease_id uuid,
    lease_until timestamptz,
    next_run_at timestamptz NOT NULL DEFAULT now(),
    last_error text,
    prediction_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_inference_jobs_poll_idx
    ON complaint_inference_jobs (status, next_run_at ASC)
    WHERE status IN ('queued', 'retrying', 'running');
CREATE INDEX IF NOT EXISTS complaint_inference_jobs_complaint_idx
    ON complaint_inference_jobs (complaint_id, created_at DESC);

CREATE TABLE IF NOT EXISTS complaint_predictions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid REFERENCES complaint_inference_jobs(id),
    request_id text NOT NULL,
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    context_version integer NOT NULL CHECK (context_version >= 1),
    trigger_type text NOT NULL,
    model_version text NOT NULL,
    engine text NOT NULL DEFAULT 'grace',
    predicted_category text,
    predicted_agency text,
    confidence double precision CHECK (confidence BETWEEN 0 AND 1),
    category_confidence double precision CHECK (category_confidence BETWEEN 0 AND 1),
    agency_confidence double precision CHECK (agency_confidence BETWEEN 0 AND 1),
    resolution_risk_gt7d double precision CHECK (resolution_risk_gt7d BETWEEN 0 AND 1),
    resolution_risk_label text,
    alternatives_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    inference_latency_ms integer NOT NULL DEFAULT 0,
    execution_status text NOT NULL DEFAULT 'succeeded',
    error_json jsonb,
    is_stale boolean NOT NULL DEFAULT false,
    stale_marked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_predictions_complaint_idx
    ON complaint_predictions (complaint_id, created_at DESC);

CREATE TABLE IF NOT EXISTS complaint_classification_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    context_version integer NOT NULL CHECK (context_version >= 1),
    prediction_id uuid REFERENCES complaint_predictions(id),
    decision_type text NOT NULL CHECK (decision_type IN ('confirm_ai', 'override_ai', 'manual_classification')),
    official_category text NOT NULL,
    official_agency_id uuid REFERENCES laksaAgencies(id),
    official_agency_label text,
    previous_category text,
    previous_agency_id uuid,
    override_reason text,
    decided_by_subject text NOT NULL,
    decided_by_role text NOT NULL,
    decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_classification_history_complaint_idx
    ON complaint_classification_history (complaint_id, decided_at DESC);

-- 8. OPD Assignment & Resolution Lifecycle History
CREATE TABLE IF NOT EXISTS complaint_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    agency_id uuid NOT NULL REFERENCES laksaAgencies(id),
    agency_label text NOT NULL,
    assigned_by_subject text NOT NULL,
    assigned_by_role text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending_acceptance', 'accepted', 'returned', 'reassigned', 'completed')),
    assignment_note text,
    responded_by_subject text,
    responded_at timestamptz,
    return_reason text,
    resolution_note text,
    resolution_evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_assignments_complaint_idx
    ON complaint_assignments (complaint_id, created_at DESC);
CREATE INDEX IF NOT EXISTS complaint_assignments_agency_idx
    ON complaint_assignments (agency_id, status, created_at DESC);

-- 9. Append-only Privileged Audit Events
CREATE TABLE IF NOT EXISTS complaint_audit_events (
    id bigserial PRIMARY KEY,
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    entity_type text NOT NULL,
    entity_id text,
    event_type text NOT NULL,
    actor_subject text NOT NULL,
    actor_role text NOT NULL,
    municipality_id uuid,
    previous_state jsonb,
    new_state jsonb,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_audit_events_complaint_idx
    ON complaint_audit_events (complaint_id, created_at ASC, id ASC);

-- 10. Database-Level Immutability Triggers
CREATE OR REPLACE FUNCTION prevent_immutable_mutation()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Table % records are immutable and cannot be %d', TG_TABLE_NAME, lower(TG_OP);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_original_complaint_overwrite()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Submitted laksaComplaints records cannot be deleted';
    END IF;
    IF OLD.citizensubject IS DISTINCT FROM NEW.citizensubject
       OR OLD.description IS DISTINCT FROM NEW.description
       OR OLD.latitude IS DISTINCT FROM NEW.latitude
       OR OLD.longitude IS DISTINCT FROM NEW.longitude
       OR OLD.photokey IS DISTINCT FROM NEW.photokey
       OR OLD.photomime IS DISTINCT FROM NEW.photomime
       OR OLD.createdat IS DISTINCT FROM NEW.createdat
       OR OLD.title IS DISTINCT FROM NEW.title THEN
        RAISE EXCEPTION 'Original submitted complaint fields on laksaComplaints are immutable';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_original_evidence_mutation()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'complaint_evidence records are append-only and cannot be deleted';
    END IF;
    IF OLD.complaint_id IS DISTINCT FROM NEW.complaint_id
       OR OLD.source_type IS DISTINCT FROM NEW.source_type
       OR OLD.object_key IS DISTINCT FROM NEW.object_key
       OR OLD.mime_type IS DISTINCT FROM NEW.mime_type
       OR OLD.sha256_hex IS DISTINCT FROM NEW.sha256_hex
       OR OLD.uploaded_by IS DISTINCT FROM NEW.uploaded_by
       OR OLD.is_original IS DISTINCT FROM NEW.is_original
       OR (OLD.is_original = true AND OLD.is_accepted IS DISTINCT FROM NEW.is_accepted) THEN
        RAISE EXCEPTION 'Immutable columns on complaint_evidence cannot be modified';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_prediction_content_mutation()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'complaint_predictions records are append-only and cannot be deleted';
    END IF;
    IF OLD.complaint_id IS DISTINCT FROM NEW.complaint_id
       OR OLD.context_version IS DISTINCT FROM NEW.context_version
       OR OLD.request_id IS DISTINCT FROM NEW.request_id
       OR OLD.model_version IS DISTINCT FROM NEW.model_version
       OR OLD.predicted_category IS DISTINCT FROM NEW.predicted_category
       OR OLD.predicted_agency IS DISTINCT FROM NEW.predicted_agency
       OR OLD.confidence IS DISTINCT FROM NEW.confidence
       OR OLD.created_at IS DISTINCT FROM NEW.created_at THEN
        RAISE EXCEPTION 'Prediction output fields on complaint_predictions are immutable; only staleness flags may update';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_complaint_submissions_immutable ON complaint_submissions;
CREATE TRIGGER trg_complaint_submissions_immutable
    BEFORE UPDATE OR DELETE ON complaint_submissions
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_complaint_rfi_responses_immutable ON complaint_rfi_responses;
CREATE TRIGGER trg_complaint_rfi_responses_immutable
    BEFORE UPDATE OR DELETE ON complaint_rfi_responses
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_complaint_rfi_response_items_immutable ON complaint_rfi_response_items;
CREATE TRIGGER trg_complaint_rfi_response_items_immutable
    BEFORE UPDATE OR DELETE ON complaint_rfi_response_items
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_complaint_context_versions_immutable ON complaint_context_versions;
CREATE TRIGGER trg_complaint_context_versions_immutable
    BEFORE UPDATE OR DELETE ON complaint_context_versions
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_complaint_classification_history_immutable ON complaint_classification_history;
CREATE TRIGGER trg_complaint_classification_history_immutable
    BEFORE UPDATE OR DELETE ON complaint_classification_history
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_complaint_audit_events_immutable ON complaint_audit_events;
CREATE TRIGGER trg_complaint_audit_events_immutable
    BEFORE UPDATE OR DELETE ON complaint_audit_events
    FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_laksacomplaints_original_immutable ON laksaComplaints;
CREATE TRIGGER trg_laksacomplaints_original_immutable
    BEFORE UPDATE OR DELETE ON laksaComplaints
    FOR EACH ROW EXECUTE FUNCTION prevent_original_complaint_overwrite();

DROP TRIGGER IF EXISTS trg_complaint_evidence_append_only ON complaint_evidence;
CREATE TRIGGER trg_complaint_evidence_append_only
    BEFORE UPDATE OR DELETE ON complaint_evidence
    FOR EACH ROW EXECUTE FUNCTION prevent_original_evidence_mutation();

DROP TRIGGER IF EXISTS trg_complaint_predictions_immutable ON complaint_predictions;
CREATE TRIGGER trg_complaint_predictions_immutable
    BEFORE UPDATE OR DELETE ON complaint_predictions
    FOR EACH ROW EXECUTE FUNCTION prevent_prediction_content_mutation();

-- 11. Safe Backfill for Legacy Complaints (never fabricates historical events)
UPDATE laksaComplaints
SET
    official_number = COALESCE(official_number, 'LKS-LEG-' || upper(substr(id::text, 1, 8))),
    effective_title = CASE WHEN effective_title = '' THEN title ELSE effective_title END,
    effective_description = CASE WHEN effective_description = '' THEN description ELSE effective_description END,
    effective_district = CASE WHEN effective_district = '' THEN district ELSE effective_district END,
    effective_city = CASE WHEN effective_city = '' THEN city ELSE effective_city END,
    effective_latitude = COALESCE(effective_latitude, latitude),
    effective_longitude = COALESCE(effective_longitude, longitude),
    effective_incident_location = COALESCE(effective_incident_location, incident_location),
    workflow_stage = CASE
        WHEN status = 'forwarded' AND resolution_state = 'substantively_resolved' THEN 'resolved'
        WHEN status = 'forwarded' AND resolution_state = 'administratively_closed' THEN 'closed'
        WHEN status = 'forwarded' THEN 'pending_opd_acceptance'
        WHEN status = 'awaitingOperator' THEN 'pending_disposition'
        WHEN status IN ('resolved', 'closed', 'rejected') THEN status
        ELSE 'pending_verification'
    END
WHERE official_number IS NULL
   OR effective_description = '';

INSERT INTO complaint_submissions (
    complaint_id, official_number, citizen_subject, municipality_id,
    original_title, original_description, original_district, original_city,
    original_latitude, original_longitude, original_incident_location,
    original_citizen_category, original_is_public, original_complaint_type,
    original_photo_key, original_photo_mime, submission_version,
    content_sha256, reconstructed_from_legacy, submitted_at
)
SELECT
    c.id,
    COALESCE(c.official_number, 'LKS-LEG-' || upper(substr(c.id::text, 1, 8))),
    c.citizenSubject,
    c.municipalityId,
    c.title,
    c.description,
    c.district,
    c.city,
    c.latitude,
    c.longitude,
    c.incident_location,
    c.citizen_category,
    c.isPublic,
    c.complaint_type,
    c.photoKey,
    c.photoMime,
    1,
    encode(sha256(convert_to(c.id::text || ':' || c.description, 'UTF8')), 'hex'),
    true,
    c.createdAt
FROM laksaComplaints c
WHERE NOT EXISTS (
    SELECT 1 FROM complaint_submissions cs WHERE cs.complaint_id = c.id
)
ON CONFLICT (complaint_id) DO NOTHING;

INSERT INTO complaint_evidence (
    complaint_id, source_type, source_ref_id, object_key, file_name, mime_type,
    uploaded_by, is_original, is_accepted, created_at
)
SELECT
    c.id, 'original_submission', c.id, c.photoKey, 'legacy-evidence', COALESCE(c.photoMime, 'application/octet-stream'),
    c.citizenSubject, true, true, c.createdAt
FROM laksaComplaints c
WHERE c.photoKey IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM complaint_evidence ce
      WHERE ce.complaint_id = c.id AND ce.source_type = 'original_submission'
  );

INSERT INTO complaint_context_versions (
    complaint_id, version, source_event, source_ref_id,
    effective_title, effective_description, effective_district, effective_city,
    effective_latitude, effective_longitude, effective_incident_location,
    accepted_amendments_json, accepted_evidence_ids, context_sha256, created_by, created_at
)
SELECT
    c.id, 1, 'legacy_backfill', c.id,
    c.title, c.description, c.district, c.city,
    c.latitude, c.longitude, c.incident_location,
    '[]'::jsonb, '[]'::jsonb,
    encode(sha256(convert_to(c.id::text || ':v1:' || c.description, 'UTF8')), 'hex'),
    'migration:002LifecycleRFI', c.createdAt
FROM laksaComplaints c
WHERE NOT EXISTS (
    SELECT 1 FROM complaint_context_versions cv WHERE cv.complaint_id = c.id
)
ON CONFLICT (complaint_id, version) DO NOTHING;

-- 12. Seed baseline categories for municipal routing (idempotent)
INSERT INTO laksaCategories (label, enabled)
VALUES
    ('Infrastruktur Jalan & Jembatan', true),
    ('Kebersihan & Pengelolaan Sampah', true),
    ('Penerangan Jalan Umum', true),
    ('Drainase, Saluran Air & Banjir', true),
    ('Lalu Lintas & Perhubungan', true),
    ('Kesehatan Masyarakat & Sanitasi', true),
    ('Ketertiban Umum & Pelanggaran Perda', true),
    ('Layanan Informasi & Administrasi Publik', true)
ON CONFLICT (label) DO NOTHING;
