-- References are versioned; message text remains in the redaction-aware source.
ALTER TABLE complaint_context_versions ADD COLUMN IF NOT EXISTS reviewed_chat_ids uuid[] NOT NULL DEFAULT '{}';
