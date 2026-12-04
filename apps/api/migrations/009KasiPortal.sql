-- Section Head (Kasi) Portal: Append-only supervisory interventions and analytical/spatial indexes.

CREATE TABLE IF NOT EXISTS supervisory_interventions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    municipality_id uuid NOT NULL,
    actor_subject text NOT NULL,
    actor_name text NOT NULL DEFAULT '',
    actor_role text NOT NULL,
    intervention_type text NOT NULL CHECK (
        intervention_type IN (
            'operator_reassignment',
            'unassigned_assignment',
            'supervisory_note',
            'sla_escalation_note'
        )
    ),
    reason text NOT NULL,
    previous_state jsonb,
    new_state jsonb,
    outcome text NOT NULL CHECK (outcome IN ('succeeded', 'rejected', 'conflict', 'failed')),
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION prevent_supervisory_intervention_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'supervisory_interventions is append-only; UPDATE and DELETE are prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_supervisory_intervention_mutation ON supervisory_interventions;
CREATE TRIGGER trg_prevent_supervisory_intervention_mutation
    BEFORE UPDATE OR DELETE ON supervisory_interventions
    FOR EACH ROW
    EXECUTE FUNCTION prevent_supervisory_intervention_mutation();

-- Analytical, workload, viral engagement, and PostGIS spatial indexes scoped for municipality queries.
CREATE INDEX IF NOT EXISTS laksaComplaints_mun_created_idx
    ON laksaComplaints (municipalityId, createdAt DESC);

CREATE INDEX IF NOT EXISTS laksaComplaints_mun_stage_op_idx
    ON laksaComplaints (municipalityId, workflow_stage, assigned_operator_subject);

CREATE INDEX IF NOT EXISTS laksaComplaints_mun_public_eng_idx
    ON laksaComplaints (municipalityId, isPublic, upvoteCount DESC, corroborationCount DESC)
    WHERE isPublic = true;

CREATE INDEX IF NOT EXISTS laksaComplaints_eff_loc_gist_idx
    ON laksaComplaints USING GIST (effective_incident_location)
    WHERE effective_incident_location IS NOT NULL;

CREATE INDEX IF NOT EXISTS complaint_audit_events_mun_type_created_idx
    ON complaint_audit_events (municipality_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS supervisory_interventions_mun_created_idx
    ON supervisory_interventions (municipality_id, created_at DESC);

CREATE INDEX IF NOT EXISTS supervisory_interventions_complaint_idx
    ON supervisory_interventions (complaint_id, created_at DESC);
