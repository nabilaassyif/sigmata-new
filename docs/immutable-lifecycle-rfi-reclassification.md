# SIGMATA-LAKSA — Immutable Complaint Lifecycle, RFI & Reclassification

## 1. Initial Repository Audit Summary

Prior to this implementation:
- **`apps/api`**: Contained Go `net/http` handlers (`complaints.go`, `routing.go`, `profiles.go`, `sla.go`, `inference.go`, `worker.go`) and a single `migrations/001Workflow.sql` script. There was no draft subsystem, no immutable `complaint_submissions` snapshot, no RFI workflow, and `worker.go` autonomously set `status = 'forwarded'`, `categoryLabel`, and `agencyId` when model confidence >= 0.65 (violating human-authority and advisory-AI invariants).
- **`services/inference`**: FastAPI service wrapping `GraceModel` (E5 encoder + FAISS retrieval + JAX/Orbax `GRACE` with `category`, `opd`, and `sla` heads) under `self.lock`. Supported only `{ complaintId, municipalityId, description, geospatialContext }` without structured effective context, top-k candidate alternatives, resolution-risk output propagation, bounded async concurrency, or timeouts.
- **`apps/pwa`**: Citizen mobile-first PWA (`Beranda`, `Riwayat`, `InputLaporan`, `DetailLaporanPage`). `DetailLaporanPage` contained a local-only `"Update Data"` modal simulating post-submission editing, and `InputLaporanPage` only submitted directly without persisted drafts or an immutability confirmation.
- **`apps/web`**: Internal staff portal contained only Keycloak Auth & Operator Profile/Affiliation onboarding (`Profil & Instansi`), with no complaint queue or processing workbench.
- **`packages/api-contract`**: Contained `profile.ts` and `sla.ts`, with no `openapi.yaml` or lifecycle TypeScript contract.

---

## 2. Updated Architecture Diagram

```mermaid
flowchart LR
    PWA["Citizen PWA (:5173)\nDrafts • Read-only Detail • RFI Response"] -->|/api/*| API
    WEB["Operator & OPD Dashboard (:5174)\nQueue • Workbench • RFI Review • Reclassify • Disposition"] -->|/api/*| API

    subgraph Go["Go Authoritative Backend (:8080)"]
        API["HTTP API + BFF Auth\nKeycloak OIDC PKCE + Redis Sessions"]
        AUTHZ["Resource & Municipality AuthZ\n(authz.go)"]
        SLA["Municipal SLA Engine\n(sla.go — Asia/Jakarta)"]
        OUTBOX["Inference Outbox\n(complaint_inference_jobs)"]
        WRK["Background Worker\n(worker.go — Never auto-assigns)"]
    end

    KC["Keycloak (:8081)\nIdentity & Roles ONLY"] <--> API
    DB[("PostgreSQL 17 + PostGIS\nImmutable Snapshots + Triggers")] <--> API
    DB <--> WRK
    S3[("Garage S3 (:3900)\ndrafts/ • complaints/ • rfi/ • resolution/")] <--> API
    RD[("Redis 7.4\nSessions • Rate Limits • Queue")] <--> API
    RD <--> WRK
    WRK -->|"/v1/inference/predict\n(versioned effective context)"| INF["Python GRACE-LAKSA (:8000)\nAdvisory Predictions Only"]
```

---

## 3. Complaint Lifecycle State Machine

```mermaid
flowchart TD
    D["Mutable Draft\n(complaint_drafts.status='draft')\nNo SLA • No Official Number • No Prod Inference"] -->|Idempotent Submit| PV["pending_verification\n(Immutable snapshot + v1 context + SLA init + Initial inference queued)"]
    PV -->|Operator Verifies / Classifies| PD["pending_disposition\n(Human classification & operator routing)"]
    PV -->|Operator Rejects Complaint| RJ["rejected\n(Terminal — distinct from OPD return)"]
    PD -->|Operator Assigns OPD| POA["pending_opd_acceptance"]
    POA -->|OPD Accepts| IP["in_progress"]
    POA -->|OPD Returns Assignment| PD
    IP -->|OPD Escalates/Returns| PD
    IP -->|OPD Submits Resolution| PRR["pending_resolution_review"]
    PRR -->|Operator Requests Revision| IP
    PRR -->|Operator Approves Resolution| RES["resolved\n(SLA substantively_resolved)"]
    RES -->|Operator Closes| CLS["closed"]
```

RFI and GRACE-LAKSA inference execute as orthogonal subprocesses linked by `complaint_id` and `effective_context_version` without introducing extra global complaint statuses.

---

## 4. RFI Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> open: Operator / Assigned OPD issues RFI\n(Starts citizen-response SLA if rule exists)
    open --> responded: Citizen submits immutable response\n(Completes citizen-response SLA)
    open --> expired: Deadline passed
    open --> cancelled: Officer cancels RFI
    responded --> accepted: All/selected items accepted\n(Increments context_version, marks old AI stale)
    responded --> rejected: Response rejected (reason required)
    responded --> follow_up_required: Officer requests further clarification
    follow_up_required --> responded: Citizen submits new immutable attempt
    follow_up_required --> expired: Deadline passed
    follow_up_required --> cancelled: Officer cancels
```

---

## 5. Database Schema & Immutability ERD

```mermaid
erDiagram
    complaint_drafts ||--o{ complaint_draft_attachments : has
    complaint_drafts ||--o| laksaComplaints : "submitted to"
    laksaComplaints ||--|| complaint_submissions : "immutable snapshot"
    laksaComplaints ||--o{ complaint_evidence : "append-only"
    laksaComplaints ||--o{ complaint_rfis : "requests"
    complaint_rfis ||--|{ complaint_rfi_items : "requested fields"
    complaint_rfis ||--o| complaint_rfi_response_drafts : "draft response"
    complaint_rfis ||--o{ complaint_rfi_responses : "immutable attempts"
    complaint_rfi_responses ||--|{ complaint_rfi_response_items : "items"
    complaint_rfis ||--o{ complaint_amendments : "review decisions"
    laksaComplaints ||--|{ complaint_context_versions : "v1..vN snapshots"
    laksaComplaints ||--o{ complaint_inference_jobs : "outbox jobs"
    complaint_inference_jobs ||--o{ complaint_predictions : "advisory outputs"
    laksaComplaints ||--o{ complaint_classification_history : "human decisions"
    laksaComplaints ||--o{ complaint_assignments : "OPD disposition"
    laksaComplaints ||--o{ complaint_audit_events : "audit trail"
```

### PostgreSQL Immutability Enforcement (`apps/api/migrations/002LifecycleRFI.sql`)
- `prevent_immutable_mutation()` (`BEFORE UPDATE OR DELETE` raising an exception) protects `complaint_submissions`, `complaint_rfi_responses`, `complaint_rfi_response_items`, `complaint_context_versions`, `complaint_classification_history`, and `complaint_audit_events`.
- `prevent_original_complaint_overwrite()` protects `laksaComplaints` against `DELETE` and prevents mutation of original citizen columns (`citizensubject`, `description`, `latitude`, `longitude`, `photokey`, `photomime`, `createdat`, `title`).
- `prevent_original_evidence_mutation()` blocks `DELETE` on `complaint_evidence` and freezes `object_key`, `sha256_hex`, `mime_type`, `is_original`, `uploaded_by`.
- `prevent_prediction_content_mutation()` blocks `DELETE` on `complaint_predictions` and freezes prediction outputs while allowing `is_stale` / `stale_marked_at` updates when context advances.
- Legacy rows in `laksaComplaints` are backfilled idempotently with `reconstructed_from_legacy = true` and `LKS-LEG-<prefix>` without fabricating historical events.

---

## 6. Authorization Matrix

Identity and roles are verified from Keycloak via opaque BFF cookies (`sigmata_session_citizen`, `sigmata_session_internal`); organizational affiliation (`agency_id`, `municipality_code`) is loaded exclusively from PostgreSQL `government_operator_profiles`.

| Action | Citizen | Operator (`operator`) | OPD Staff (`opdStaff`) | Admin (`admin`) |
| :--- | :---: | :---: | :---: | :---: |
| Create/Edit/Delete/Submit Own Draft | Yes (Owner) | No | No | No |
| Modify Original Submitted Complaint | **No (Blocked in API + DB)** | **No (Blocked)** | **No (Blocked)** | **No (Blocked)** |
| Issue / Review / Cancel RFI | No | Yes (Own Municipality) | Assigned Agency Only | Yes |
| Save / Submit RFI Response | Own Complaints Only | No | No | No |
| Trigger AI Reclassification | No | Yes (Rate Limited) | Assigned Agency Only | Yes |
| View Predictions / Classification History | **No (`403`)** | Yes (Own Municipality) | Assigned Agency Only | Yes |
| Verify / Reject Complaint | No | Yes (Own Municipality) | No | Yes |
| Confirm / Override Official Classification | No | Yes (Own Municipality) | **No (Tangerang Centralized Governance)** | Yes |
| Assign / Reassign OPD | No | Yes (Own Municipality) | **No (Tangerang Centralized Governance)** | Yes |
| Accept / Return Assignment / Submit Resolution | No | No | Assigned Agency Only | Yes |
| Verify Resolution / Close Complaint | No | Yes (Own Municipality) | No | Yes |

---

## 7. API & Inference Contracts

- **REST / OpenAPI Specification**: [`packages/api-contract/openapi.yaml`](../packages/api-contract/openapi.yaml)
- **TypeScript Shared Contract**: [`packages/api-contract/lifecycle.ts`](../packages/api-contract/lifecycle.ts)
- **Python GRACE-LAKSA Inference (`POST /v1/inference/predict`)**:
  - Strictly validates requests (`ConfigDict(extra="forbid")`), rejecting unsupported payloads (e.g. raw images/binaries) with `422`.
  - Uses deterministic `serialize_effective_context(description, title, accepted_amendments, max_chars=4000)` in `services/inference/app/context.py` — preserves 100% verbatim input parity when `title` and `acceptedAmendments` are empty.
  - Propagates `requestId`, `complaintId`, `contextVersion`, `modelVersion`, `predictedCategoryLabel`, `predictedAgencyLabel`, `confidence`, `categoryConfidence`, `agencyConfidence`, `alternatives` (top-3 softmax candidates), `resolutionRisk` (from GRACE `sla` head with `statutoryComplianceIndependent: true`), `inferenceLatencyMs`, `executionStatus`, and structured `error`.
  - Runs under `self.lock`, bounded per-loop `asyncio.Semaphore`, and `asyncio.wait_for` timeouts (`504` on timeout). Never writes to PostgreSQL.

---

## 8. Effective Context Versioning & Stale Protection

1. Official submission creates `complaint_context_versions` version `1` with SHA-256 digest (`context_sha256`).
2. Citizen RFI responses enter `complaint_rfi_responses` without modifying the effective context until an authorized officer reviews and accepts specific items.
3. Accepting items records `complaint_amendments` (marking any prior active single-field amendment superseded via `is_active_for_field = false`), increments `effective_context_version` (`v -> v+1`), inserts a new `complaint_context_versions` snapshot, marks earlier `complaint_predictions` (`context_version < v+1`) as `is_stale = true`, and optionally enqueues an `accepted_rfi_amendment` inference job.
4. When `worker.go` finishes a job whose `contextVersion < current effective_context_version`, the prediction is saved as historical (`is_stale = true`), the job is marked `stale`, and current recommendations are not overwritten.

---

## 9. SLA Integration Behavior

- **Drafts**: Zero SLA clocks or production inference jobs are created during draft editing.
- **Official Submission**: Initializes statutory SLA clocks in `Asia/Jakarta` (`onComplaintSubmitted`).
- **RFI Issuance & Submission**: Invokes `request_citizen_info` (`TNG_CITIZEN_MISSING_INFO`, 10 working days per Perwali Kota Tangerang No. 40 Tahun 2025 Art. 17(5)-(6) — pause NOT applied unless `pause_permitted = true` on DB rule). Citizen RFI submission completes the citizen-action clock (`submit_citizen_info`). For municipalities without a verified statutory RFI citizen-action rule (e.g., Kota Yogyakarta), `slaInstanceId` remains `null` rather than inventing an unverified deadline.
- **Reclassification, Return & Reassignment**: Preserve `original_due_at` and `due_at` cleanly (`deadlineReset: false`).
- **GRACE-LAKSA Research Target**: `resolutionRisk` (`>7d` / `<=7d`) is displayed solely as an advisory indicator and flagged `statutoryComplianceIndependent: true`.

---

## 10. Migration & Rollback Instructions

### Forward Migration
`apps/api/cmd/server/config.go` (`migrate()`) executes all `*.sql` files in `MIGRATION_PATH` (`migrations/`) in lexicographical order under PostgreSQL advisory lock `731904012`:
1. `apps/api/migrations/001Workflow.sql`
2. `apps/api/migrations/002LifecycleRFI.sql`
3. `apps/api/migrations/003MessagingAndReplies.sql`

Manual execution:
```powershell
Get-Content apps/api/migrations/002LifecycleRFI.sql | docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
Get-Content apps/api/migrations/003MessagingAndReplies.sql | docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

### Rollback Strategy (Pre-Production / Pre-Cutover)
If rolling back `002LifecycleRFI.sql` before lifecycle traffic is retained:
1. Drop the immutability triggers (`DROP TRIGGER IF EXISTS trg_*` listed in `002LifecycleRFI.sql`).
2. Restore prior `api`/`worker` image (note: existing `laksaComplaints` rows remain intact because `002LifecycleRFI.sql` only adds nullable/defaulted columns and never drops or overwrites `001Workflow.sql` columns).
3. Only drop new `002` tables (`complaint_audit_events`, `complaint_assignments`, `complaint_classification_history`, `complaint_predictions`, `complaint_inference_jobs`, `complaint_context_versions`, `complaint_amendments`, `complaint_rfi_response_items`, `complaint_rfi_responses`, `complaint_rfi_response_drafts`, `complaint_rfi_items`, `complaint_rfis`, `complaint_evidence`, `complaint_submissions`, `complaint_draft_attachments`, `complaint_drafts`) if reverting completely and data loss on new features is acceptable.

---

## 11. Complaint-Scoped Messaging & Contextual Quoted Replies (`003MessagingAndReplies.sql`)

### Database Schema & Database-Enforced Boundaries
- **`complaint_conversations`**: One persistent conversation per officially submitted complaint (`complaint_id` unique FK to `laksaComplaints`, `last_message_seq`). Drafts never create conversations.
- **`complaint_messages`**: Append-only chronological timeline keyed by `(conversation_id, seq)`, idempotent via partial unique index `complaint_messages_idemp_uidx`, storing `message_type` (`text`, `attachment`, `rfiRequest`, `rfiResponse`, `rfiAccepted`, `rfiRejected`, `rfiFollowUp`, `classificationUpdated`, `assignmentUpdated`, `statusUpdated`, `slaUpdated`, `resolutionSubmitted`), `visibility` (`public_participants` or `internal_only`), nullable self-referencing `reply_to_message_id`, `referenced_message_ids`, `rfi_id`, `rfi_response_id`, and legal redaction flags (`is_redacted`, `redacted_at`, `redacted_by`, `redaction_reason`).
  - **Composite Same-Conversation Self-FK (`complaint_messages_reply_same_conv_fk`)**: Enforces `(reply_to_message_id, conversation_id)` belongs to the exact same complaint conversation.
  - **Trigger `enforce_reply_visibility_boundary`**: Rejects `public_participants` messages quoting `internal_only` messages directly at the PostgreSQL layer.
  - **Trigger `prevent_message_tampering`**: Blocks unauthorized mutations of historical message bodies, types, or reply targets except governed admin redaction transitions (`is_redacted = true`).
- **`complaint_message_attachments`** & **`complaint_message_receipts`**: Protected `messages/` Garage S3 attachments (returning `410 Gone` after redaction) and per-participant delivery/read sequence watermarks.

### Real-Time Protocol, Visibility & RFI Separation
- **WebSocket + Redis Pub/Sub (`apps/api/cmd/server/realtime.go`)**: Subscribes across `laksa:conv:*`, broadcasts `message.created`, `receipt.updated`, `message.redacted`, and `participant.scopeChanged`. Reconnecting clients resume with `?afterSeq=N`, while jump-to-quoted-message fetches out-of-window context with `?aroundMessageId=<uuid>`.
- **Access Isolation & Scope Revocation**: Only the complaint owner (`citizenSubject == viewer.Subject`, never unrelated public feed readers) and agency/municipality-authorized staff may read or join `/api/v1/complaints/{complaintId}/messages*` and `/ws`. Reassigning a complaint to another OPD immediately publishes `participant.scopeChanged` and closes superseded OPD WebSockets with `4403` (`agency_reassigned_unauthorized`).
- **Strict RFI / SLA / GRACE Separation**: Client `POST /messages` strictly rejects forged system message types (`403`) and citizen `internal_only` attempts (`403`). Conversational replies quoting `rfiRequest` cards never alter `complaint_rfis.status`, `complaint_context_versions`, statutory SLA clocks, or GRACE-LAKSA inference; only formal RFI submission (`POST /api/v1/rfis/{rfiId}/responses`, optionally citing `referencedMessageIds`) and officer review (`POST /api/v1/rfis/{rfiId}/review`) mutate lifecycle state and queue reclassification.

---

## 12. Test Results

- **Go Unit Suite (`cd apps/api; go test -v ./...`)**: **30 passed, 0 failed**, 3 env-gated tests skipped (`TestLiveInferenceWhenConfigured`, `TestEndToEndLifecycleAcceptanceWithPostgres`, `TestMessagingAndQuotedRepliesE2E` skipped when env vars unset).
- **Go Dockerized Postgres + Redis Full E2E Suite (`TEST_DATABASE_URL` + `TEST_REDIS_ADDR` on `siigmata-laksa_default`)**: **32 passed, 0 failed**, 1 skipped (`TestLiveInferenceWhenConfigured`):
  - **`TestEndToEndLifecycleAcceptanceWithPostgres`**: **PASSED (1.17s)** verifying PostgreSQL immutability triggers, SLA preservation across OPD return & redistribution, stale predictions, and 19-step lifecycle transitions.
  - **`TestMessagingAndQuotedRepliesE2E`**: **PASSED (1.10s)** verifying draft exclusion, official submission conversation creation (`statusUpdated`), unrelated citizen `403`, forged system/`internal_only` rejection (`403`), `Idempotency-Key` replay (`200`), real WebSocket delivery + `?afterSeq=` catch-up, contextual quoted replies + `?aroundMessageId=` pagination, composite FK & `enforce_reply_visibility_boundary` trigger rejection, admin legal redaction (`is_redacted`), formal RFI vs chat separation (`effectiveContextVersion` & `complaint_inference_jobs` unchanged until formal RFI acceptance), and immediate `4403` WebSocket + `403` REST revocation upon OPD reassignment with SLA preservation.
- **Python Inference Suite (`services/inference/.venv/Scripts/python.exe -m pytest -v tests/test_inference_lifecycle.py`)**: **7 passed, 0 failed (1.68s)**.
- **Frontend Contract Tests (`node --test apps/pwa/tests/lifecycle.test.mjs apps/pwa/tests/messaging.test.mjs apps/web/tests/lifecycle.test.mjs apps/web/tests/messaging.test.mjs`)**: **15 passed, 0 failed (276.2ms)**.
- **TypeScript, Lint & Build Checks**:
  - `apps/web`: `npx tsc -b` (0 errors), `npm run lint` (`oxlint`, 0 errors, 5 warnings), `npm run build` (`vite build` succeeded in 607ms).
  - `apps/pwa`: `npx tsc -b` (0 errors), `npm run lint` (`oxlint`, 0 errors, 12 warnings).

---

## 13. Known Limitations & Unresolved Dependencies

1. **`apps/pwa` Workbox Production Build & Icons**: `apps/pwa/vite.config.ts` references `/pwa-192x192.png` and `/pwa-512x512.png` icons not yet present in `apps/pwa/public/`, and `vite-plugin-pwa`/`workbox-build` had a pre-existing production build issue (not modified in this task; `tsc -b` and `oxlint` pass).
2. **E2E Test Harness vs Live Keycloak/Garage**: The 19-step Go integration test validated real PostgreSQL + PostGIS triggers, real SLA engine, real BFF JWT middleware (with ephemeral RSA JWKS), and real HTTP routing, while stubbing Garage object bytes (`photoStore` nil guard) and GRACE inference responses via `httptest.Server` because the downloaded private Hugging Face GRACE model artifacts require `HF_TOKEN` inside Docker.
3. **Yogyakarta Citizen-Response RFI SLA Rule**: Seeded rules for `JOG-PERWALI-79-2023` do not include a verified citizen-missing-info numeric deadline; RFI issuance on Yogyakarta complaints records `slaInstanceId = null` without fabricating a legal article.
4. **Keycloak Local Realm Import**: `infra/keycloak/sigmata-realm.json` imports only on fresh volumes (`keycloak_data`); any role/client adjustments on an existing Docker volume require Keycloak admin console updates or volume reset.
