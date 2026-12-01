-- Role-distinct onboarding & complaint ticketing auto-balancing
ALTER TABLE government_operator_profiles
    ALTER COLUMN agency_id DROP NOT NULL;

ALTER TABLE government_operator_profiles
    ADD COLUMN IF NOT EXISTS staff_role text NOT NULL DEFAULT 'operator'
    CHECK (staff_role IN ('admin', 'operator', 'opdStaff'));

ALTER TABLE laksaComplaints
    ADD COLUMN IF NOT EXISTS assigned_operator_subject text,
    ADD COLUMN IF NOT EXISTS operator_assigned_at timestamptz,
    ADD COLUMN IF NOT EXISTS assigned_opd_staff_subject text,
    ADD COLUMN IF NOT EXISTS opd_staff_assigned_at timestamptz;

CREATE INDEX IF NOT EXISTS laksaComplaints_assigned_operator_idx
    ON laksaComplaints (assigned_operator_subject, workflow_stage)
    WHERE assigned_operator_subject IS NOT NULL;

CREATE INDEX IF NOT EXISTS laksaComplaints_assigned_opd_staff_idx
    ON laksaComplaints (agencyId, assigned_opd_staff_subject, workflow_stage)
    WHERE assigned_opd_staff_subject IS NOT NULL;

CREATE INDEX IF NOT EXISTS gov_op_profiles_role_status_idx
    ON government_operator_profiles (staff_role, account_status, municipality_code);
