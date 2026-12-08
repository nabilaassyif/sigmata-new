-- Links preserve each complaint and its own chat, evidence, status, and SLA.
CREATE TABLE IF NOT EXISTS complaint_related_links (
    complaint_low uuid NOT NULL REFERENCES laksaComplaints(id),
    complaint_high uuid NOT NULL REFERENCES laksaComplaints(id),
    municipality_id uuid NOT NULL,
    linked_by text NOT NULL,
    linked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (complaint_low, complaint_high),
    CHECK (complaint_low < complaint_high)
);
CREATE INDEX IF NOT EXISTS complaint_related_links_high_idx ON complaint_related_links (complaint_high);
