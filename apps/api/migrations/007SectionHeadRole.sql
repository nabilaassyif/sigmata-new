-- Expand staff_role constraint to support 4 government staff roles:
-- admin, sectionHead, operator, opdStaff
ALTER TABLE government_operator_profiles
    DROP CONSTRAINT IF EXISTS government_operator_profiles_staff_role_check;

ALTER TABLE government_operator_profiles
    ADD CONSTRAINT government_operator_profiles_staff_role_check
    CHECK (staff_role IN ('admin', 'sectionHead', 'operator', 'opdStaff'));
