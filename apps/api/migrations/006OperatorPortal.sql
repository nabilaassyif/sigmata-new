-- Operator portal availability, notification preferences, and operational indexes
ALTER TABLE government_operator_profiles
    ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS availability_updated_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{"inApp":true,"slaAlerts":true,"rfiAlerts":true,"chatAlerts":true,"opdReturnAlerts":true}'::jsonb;

CREATE INDEX IF NOT EXISTS gov_op_profiles_avail_idx
    ON government_operator_profiles (staff_role, account_status, is_available, municipality_code);

CREATE INDEX IF NOT EXISTS laksaComplaints_mun_updated_idx
    ON laksaComplaints (municipalityId, updatedAt DESC);
