-- ============================================================================
-- SIGMATA-LAKSA 003: Complaint-Scoped Real-Time Messaging, Structured RFI Cards,
-- Contextual Quoted Replies, Delivery/Read Receipts, and Privacy Redaction
-- ============================================================================

-- 1. One persistent conversation per officially submitted complaint
CREATE TABLE IF NOT EXISTS complaint_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id uuid NOT NULL UNIQUE REFERENCES laksaComplaints(id),
    municipality_id uuid NOT NULL,
    last_message_id uuid,
    last_message_seq bigint NOT NULL DEFAULT 0 CHECK (last_message_seq >= 0),
    last_message_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_conversations_mun_idx
    ON complaint_conversations (municipality_id, last_message_at DESC NULLS LAST);

-- 2. Immutable-by-default conversation messages with composite same-conversation reply FK
CREATE TABLE IF NOT EXISTS complaint_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES complaint_conversations(id),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    seq bigint NOT NULL CHECK (seq >= 1),
    idempotency_key text,
    message_type text NOT NULL CHECK (message_type IN (
        'text',
        'attachment',
        'rfiRequest',
        'rfiResponse',
        'rfiAccepted',
        'rfiRejected',
        'rfiFollowUp',
        'classificationUpdated',
        'assignmentUpdated',
        'statusUpdated',
        'slaUpdated',
        'resolutionSubmitted'
    )),
    visibility text NOT NULL DEFAULT 'public_participants' CHECK (visibility IN (
        'public_participants',
        'internal_only'
    )),
    sender_subject text NOT NULL,
    sender_role text NOT NULL,
    sender_display_name text NOT NULL DEFAULT '',
    sender_agency_id uuid REFERENCES laksaAgencies(id),
    sender_agency_label text,
    body text NOT NULL DEFAULT '' CHECK (length(body) <= 10000),
    location_payload jsonb,
    structured_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    rfi_id uuid REFERENCES complaint_rfis(id),
    rfi_response_id uuid REFERENCES complaint_rfi_responses(id),
    reply_to_message_id uuid,
    referenced_message_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_system boolean NOT NULL DEFAULT false,
    is_redacted boolean NOT NULL DEFAULT false,
    redacted_at timestamptz,
    redacted_by text,
    redaction_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (conversation_id, seq),
    UNIQUE (id, conversation_id),
    CONSTRAINT complaint_messages_reply_same_conv_fk
        FOREIGN KEY (reply_to_message_id, conversation_id)
        REFERENCES complaint_messages (id, conversation_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS complaint_messages_idemp_uidx
    ON complaint_messages (conversation_id, sender_subject, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS complaint_messages_conv_seq_idx
    ON complaint_messages (conversation_id, seq DESC);

CREATE INDEX IF NOT EXISTS complaint_messages_complaint_vis_seq_idx
    ON complaint_messages (complaint_id, visibility, seq DESC);

CREATE INDEX IF NOT EXISTS complaint_messages_reply_idx
    ON complaint_messages (reply_to_message_id)
    WHERE reply_to_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS complaint_messages_rfi_idx
    ON complaint_messages (rfi_id)
    WHERE rfi_id IS NOT NULL;

-- 3. Protected message attachments (no public object URLs; MIME/size validated in Go)
CREATE TABLE IF NOT EXISTS complaint_message_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id uuid REFERENCES complaint_messages(id),
    complaint_id uuid NOT NULL REFERENCES laksaComplaints(id),
    object_key text NOT NULL,
    file_name text NOT NULL DEFAULT '',
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    sha256_hex text NOT NULL,
    uploaded_by text NOT NULL,
    visibility text NOT NULL DEFAULT 'public_participants' CHECK (visibility IN ('public_participants', 'internal_only')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_message_attachments_msg_idx
    ON complaint_message_attachments (message_id)
    WHERE message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS complaint_message_attachments_pending_idx
    ON complaint_message_attachments (complaint_id, uploaded_by, created_at DESC);

-- 4. Participant delivery & read receipts per conversation
CREATE TABLE IF NOT EXISTS complaint_message_receipts (
    conversation_id uuid NOT NULL REFERENCES complaint_conversations(id),
    participant_subject text NOT NULL,
    participant_role text NOT NULL,
    last_delivered_seq bigint NOT NULL DEFAULT 0 CHECK (last_delivered_seq >= 0),
    last_read_seq bigint NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, participant_subject)
);

-- 5. DB-Level Visibility Boundary & Immutability Triggers on complaint_messages
CREATE OR REPLACE FUNCTION enforce_reply_visibility_boundary()
RETURNS trigger AS $$
DECLARE
    parent_visibility text;
BEGIN
    IF NEW.reply_to_message_id IS NOT NULL THEN
        SELECT visibility INTO parent_visibility
        FROM complaint_messages
        WHERE id = NEW.reply_to_message_id AND conversation_id = NEW.conversation_id;

        IF parent_visibility IS NULL THEN
            RAISE EXCEPTION 'Referenced reply message does not exist in this conversation';
        END IF;

        IF NEW.visibility = 'public_participants' AND parent_visibility <> 'public_participants' THEN
            RAISE EXCEPTION 'Restricted internal message cannot be quoted into citizen-visible conversation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_message_tampering()
RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Conversation messages cannot be deleted; use governed legal redaction if required';
    END IF;

    -- Official system and RFI records are strictly immutable forever
    IF OLD.is_system = true OR OLD.message_type NOT IN ('text', 'attachment') THEN
        RAISE EXCEPTION 'System and official RFI conversation messages are immutable';
    END IF;

    -- Allow ONLY governed one-way legal redaction transition without altering reply/RFI/sender metadata
    IF OLD.is_redacted = false AND NEW.is_redacted = true
       AND NEW.conversation_id = OLD.conversation_id
       AND NEW.complaint_id = OLD.complaint_id
       AND NEW.seq = OLD.seq
       AND NEW.message_type = OLD.message_type
       AND NEW.visibility = OLD.visibility
       AND NEW.sender_subject = OLD.sender_subject
       AND NEW.sender_role = OLD.sender_role
       AND NEW.reply_to_message_id IS NOT DISTINCT FROM OLD.reply_to_message_id
       AND NEW.rfi_id IS NOT DISTINCT FROM OLD.rfi_id
       AND NEW.rfi_response_id IS NOT DISTINCT FROM OLD.rfi_response_id
       AND NEW.created_at = OLD.created_at THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Conversation messages cannot be arbitrarily edited';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_complaint_messages_reply_boundary ON complaint_messages;
CREATE TRIGGER trg_complaint_messages_reply_boundary
    BEFORE INSERT ON complaint_messages
    FOR EACH ROW EXECUTE FUNCTION enforce_reply_visibility_boundary();

DROP TRIGGER IF EXISTS trg_complaint_messages_immutable ON complaint_messages;
CREATE TRIGGER trg_complaint_messages_immutable
    BEFORE UPDATE OR DELETE ON complaint_messages
    FOR EACH ROW EXECUTE FUNCTION prevent_message_tampering();

-- 6. Safe backfill of 1:1 conversations for existing submitted complaints
INSERT INTO complaint_conversations (complaint_id, municipality_id, created_at, updated_at)
SELECT id, municipalityId, createdAt, updatedAt
FROM laksaComplaints c
WHERE NOT EXISTS (
    SELECT 1 FROM complaint_conversations cc WHERE cc.complaint_id = c.id
)
ON CONFLICT (complaint_id) DO NOTHING;
