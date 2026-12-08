-- Dismissals suppress provisional suggestions; they never delete complaint records.
CREATE TABLE IF NOT EXISTS complaint_related_dismissals (
    complaint_low uuid NOT NULL REFERENCES laksaComplaints(id),
    complaint_high uuid NOT NULL REFERENCES laksaComplaints(id),
    municipality_id uuid NOT NULL,
    dismissed_by text NOT NULL,
    dismissed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (complaint_low, complaint_high),
    CHECK (complaint_low < complaint_high)
);
CREATE INDEX IF NOT EXISTS complaint_related_dismissals_high_idx ON complaint_related_dismissals (complaint_high);
