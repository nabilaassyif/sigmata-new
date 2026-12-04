-- ============================================================================
-- SIGMATA-LAKSA 010: Database Integrity Hardening
-- Remediates:
--   DEF-DB-01: Append-only immutability triggers on complaint_sla_events & laksaComplaintEvents
--   DEF-DB-02: Geographic coordinate bounds on laksaComplaints.effective_latitude / effective_longitude
--   DEF-008:   Normalize double-space typo in laksaAgencies ('BIDANG PENDATAAN, VERIFIKASI  DAN PENGOLAHAN DATA')
-- ============================================================================

-- 1. DEF-DB-01: Prevent UPDATE and DELETE on append-only event audit tables
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgname = 'trg_complaint_sla_events_immutable'
          AND tgrelid = 'complaint_sla_events'::regclass
    ) THEN
        CREATE TRIGGER trg_complaint_sla_events_immutable
            BEFORE UPDATE OR DELETE ON complaint_sla_events
            FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgname = 'trg_laksa_complaint_events_immutable'
          AND tgrelid = 'laksaComplaintEvents'::regclass
    ) THEN
        CREATE TRIGGER trg_laksa_complaint_events_immutable
            BEFORE UPDATE OR DELETE ON laksaComplaintEvents
            FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
    END IF;
END $$;

-- 2. DEF-DB-02: Enforce effective coordinate bounds while preserving pair nullability
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'laksacomplaints_effective_coords_check'
          AND conrelid = 'laksaComplaints'::regclass
    ) THEN
        ALTER TABLE laksaComplaints
            ADD CONSTRAINT laksacomplaints_effective_coords_check
            CHECK ((effective_latitude IS NULL) = (effective_longitude IS NULL));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'laksacomplaints_effective_latitude_check'
          AND conrelid = 'laksaComplaints'::regclass
    ) THEN
        ALTER TABLE laksaComplaints
            ADD CONSTRAINT laksacomplaints_effective_latitude_check
            CHECK (effective_latitude IS NULL OR (effective_latitude >= -90 AND effective_latitude <= 90));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'laksacomplaints_effective_longitude_check'
          AND conrelid = 'laksaComplaints'::regclass
    ) THEN
        ALTER TABLE laksaComplaints
            ADD CONSTRAINT laksacomplaints_effective_longitude_check
            CHECK (effective_longitude IS NULL OR (effective_longitude >= -180 AND effective_longitude <= 180));
    END IF;
END $$;

-- 3. DEF-008: Normalize double-space agency label safely and idempotently
DO $$
DECLARE
    v_typo_label  CONSTANT text := 'BIDANG PENDATAAN, VERIFIKASI  DAN PENGOLAHAN DATA';
    v_clean_label CONSTANT text := 'BIDANG PENDATAAN, VERIFIKASI DAN PENGOLAHAN DATA';
    v_typo_id uuid;
    v_clean_id uuid;
BEGIN
    SELECT id INTO v_typo_id FROM laksaAgencies WHERE label = v_typo_label;
    SELECT id INTO v_clean_id FROM laksaAgencies WHERE label = v_clean_label;

    IF v_typo_id IS NOT NULL AND v_clean_id IS NULL THEN
        UPDATE laksaAgencies
        SET label = v_clean_label,
            updated_at = now()
        WHERE id = v_typo_id;
    ELSIF v_typo_id IS NOT NULL AND v_clean_id IS NOT NULL AND v_typo_id <> v_clean_id THEN
        -- Reassign mutable foreign-key references to the canonical agency before deleting the duplicate row
        UPDATE laksaComplaints SET agencyId = v_clean_id WHERE agencyId = v_typo_id;
        UPDATE complaint_assignments SET agency_id = v_clean_id WHERE agency_id = v_typo_id;
        UPDATE complaint_rfis SET requested_by_agency_id = v_clean_id WHERE requested_by_agency_id = v_typo_id;
        UPDATE complaint_sla_instances SET assigned_agency_id = v_clean_id WHERE assigned_agency_id = v_typo_id;
        UPDATE government_departments SET agency_id = v_clean_id WHERE agency_id = v_typo_id;
        UPDATE government_operator_profiles SET agency_id = v_clean_id WHERE agency_id = v_typo_id;
        UPDATE laksaAgencies SET parent_agency_id = v_clean_id WHERE parent_agency_id = v_typo_id;

        DELETE FROM category_opd_routing_mappings m
        WHERE m.agency_id = v_typo_id
          AND EXISTS (
              SELECT 1 FROM category_opd_routing_mappings c
              WHERE c.municipality_code = m.municipality_code
                AND c.category_label = m.category_label
                AND c.agency_id = v_clean_id
          );
        UPDATE category_opd_routing_mappings SET agency_id = v_clean_id WHERE agency_id = v_typo_id;

        DELETE FROM laksaAgencies WHERE id = v_typo_id;
    END IF;

    UPDATE laksaComplaints
    SET suggestedAgency = v_clean_label
    WHERE suggestedAgency = v_typo_label;

    UPDATE complaint_sla_instances
    SET assigned_agency_label = v_clean_label
    WHERE assigned_agency_label = v_typo_label;
END $$;
