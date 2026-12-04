-- Administrator (ADM) Portal schema extensions, routing mappings, SLA policy lifecycle, and append-only administrative audit logs.

CREATE TABLE IF NOT EXISTS municipalities (
    code text PRIMARY KEY,
    municipality_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    name text NOT NULL,
    province text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    timezone text NOT NULL DEFAULT 'Asia/Jakarta',
    default_calendar_id uuid REFERENCES sla_calendars(id),
    boundary_reference text,
    contact_email text,
    contact_phone text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO municipalities (
    code, municipality_id, name, province, description, timezone, default_calendar_id, is_active
) VALUES
    (
        '36.71',
        '00000000-0000-0000-0000-000000000001',
        'Kota Tangerang',
        'Banten',
        'Pemerintah Kota Tangerang — Layanan Aspirasi dan Kotak Saran Anda (LAKSA)',
        'Asia/Jakarta',
        '10000000-0000-0000-0000-000000000001',
        true
    ),
    (
        '34.71',
        '00000000-0000-0000-0000-000000000002',
        'Kota Yogyakarta',
        'Daerah Istimewa Yogyakarta',
        'Pemerintah Kota Yogyakarta — Unit Pelayanan Informasi dan Keluhan (UPIK / JSS)',
        'Asia/Jakarta',
        '10000000-0000-0000-0000-000000000002',
        true
    )
ON CONFLICT (code) DO NOTHING;

-- Distinguish model-supported seeded agencies from newly registered administrative OPDs without fabricating compatibility.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'laksaagencies' AND column_name = 'is_model_supported'
    ) THEN
        ALTER TABLE laksaAgencies ADD COLUMN is_model_supported boolean NOT NULL DEFAULT false;
        UPDATE laksaAgencies SET is_model_supported = true;
    END IF;
END $$;

ALTER TABLE laksaAgencies
    ADD COLUMN IF NOT EXISTS code text,
    ADD COLUMN IF NOT EXISTS abbreviation text,
    ADD COLUMN IF NOT EXISTS org_type text NOT NULL DEFAULT 'opd',
    ADD COLUMN IF NOT EXISTS parent_agency_id uuid REFERENCES laksaAgencies(id),
    ADD COLUMN IF NOT EXISTS municipality_code text NOT NULL DEFAULT '36.71',
    ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS contact_email text,
    ADD COLUMN IF NOT EXISTS contact_phone text,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS laksa_agencies_mun_code_uidx
    ON laksaAgencies (municipality_code, code)
    WHERE code IS NOT NULL AND code <> '';

-- Distinguish model-supported seeded categories from newly registered administrative categories.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'laksacategories' AND column_name = 'is_model_supported'
    ) THEN
        ALTER TABLE laksaCategories ADD COLUMN is_model_supported boolean NOT NULL DEFAULT false;
        UPDATE laksaCategories SET is_model_supported = true;
    END IF;
END $$;

ALTER TABLE laksaCategories
    ADD COLUMN IF NOT EXISTS code text,
    ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS parent_label text REFERENCES laksaCategories(label) ON UPDATE CASCADE,
    ADD COLUMN IF NOT EXISTS municipality_code text NOT NULL DEFAULT '36.71',
    ADD COLUMN IF NOT EXISTS evidence_required boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS category_opd_routing_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    municipality_code text NOT NULL DEFAULT '36.71',
    category_label text NOT NULL REFERENCES laksaCategories(label) ON UPDATE CASCADE,
    agency_id uuid NOT NULL REFERENCES laksaAgencies(id),
    priority integer NOT NULL DEFAULT 1 CHECK (priority >= 1 AND priority <= 100),
    enabled boolean NOT NULL DEFAULT true,
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (municipality_code, category_label, agency_id)
);

CREATE INDEX IF NOT EXISTS category_opd_routing_mappings_lookup_idx
    ON category_opd_routing_mappings (municipality_code, category_label, enabled);

-- SLA Policy Version & Rule enhancements for versioned Draft/Published/Active/Superseded/Archived lifecycle.
ALTER TABLE sla_policy_versions
    ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('draft', 'published', 'active', 'superseded', 'archived')),
    ADD COLUMN IF NOT EXISTS modified_by text NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE sla_policy_versions
SET status = CASE
    WHEN is_active THEN 'active'
    WHEN verification_status = 'draft' THEN 'draft'
    WHEN verification_status = 'superseded' THEN 'superseded'
    ELSE 'archived'
END
WHERE status = 'active' AND NOT is_active;

ALTER TABLE sla_rules
    ADD COLUMN IF NOT EXISTS warning_threshold_pct integer NOT NULL DEFAULT 75
        CHECK (warning_threshold_pct >= 1 AND warning_threshold_pct <= 99),
    ADD COLUMN IF NOT EXISTS critical_threshold_pct integer NOT NULL DEFAULT 90
        CHECK (critical_threshold_pct >= 1 AND critical_threshold_pct <= 100);

-- Working Calendar & Exception enhancements.
ALTER TABLE sla_calendars
    ADD COLUMN IF NOT EXISTS effective_from date,
    ADD COLUMN IF NOT EXISTS effective_to date,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE sla_calendar_exceptions
    ADD COLUMN IF NOT EXISTS exception_type text NOT NULL DEFAULT 'public_holiday'
        CHECK (exception_type IN ('public_holiday', 'municipal_holiday', 'exceptional_non_working', 'exceptional_working')),
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Staff provisioning state tracking between identity provider and PostgreSQL.
ALTER TABLE government_operator_profiles
    ADD COLUMN IF NOT EXISTS provisioning_status text NOT NULL DEFAULT 'synced'
        CHECK (provisioning_status IN ('synced', 'partial', 'failed')),
    ADD COLUMN IF NOT EXISTS provisioning_error text;

-- Append-only Administrative Audit Logs (ADM-09).
CREATE TABLE IF NOT EXISTS administrative_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_subject text NOT NULL,
    actor_name text NOT NULL DEFAULT '',
    actor_role text NOT NULL,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text NOT NULL,
    municipality_code text NOT NULL DEFAULT '',
    result text NOT NULL CHECK (result IN ('success', 'failure', 'partial')),
    reason text NOT NULL DEFAULT '',
    request_id text NOT NULL DEFAULT '',
    previous_state jsonb,
    new_state jsonb,
    changed_fields text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS administrative_audit_logs_created_idx
    ON administrative_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS administrative_audit_logs_resource_idx
    ON administrative_audit_logs (resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS administrative_audit_logs_mun_idx
    ON administrative_audit_logs (municipality_code, created_at DESC);
CREATE INDEX IF NOT EXISTS administrative_audit_logs_actor_idx
    ON administrative_audit_logs (actor_subject, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_admin_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'administrative_audit_logs is append-only; UPDATE and DELETE are prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_admin_audit_mutation ON administrative_audit_logs;
CREATE TRIGGER trg_prevent_admin_audit_mutation
    BEFORE UPDATE OR DELETE ON administrative_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_admin_audit_mutation();
