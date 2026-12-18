# SIGMATA-LAKSA

**SIGMATA (LAKSA)** is a municipal public complaint reporting, immutable case lifecycle, Request-for-Information (RFI), regulation-aware SLA tracking, and AI-assisted routing platform built with Go, React (Citizen PWA + Staff Web Portal), PostgreSQL/PostGIS, Redis, Garage S3, Keycloak, and Python (`GRACE-LAKSA`).

> Detailed lifecycle architecture, ERDs, state machines, authorization matrices, SLA rules, and test results are documented in [`docs/immutable-lifecycle-rfi-reclassification.md`](docs/immutable-lifecycle-rfi-reclassification.md) and [`packages/api-contract/openapi.yaml`](packages/api-contract/openapi.yaml).

## Implemented Capabilities

- **Immutable Complaint Lifecycle & Drafts (`apps/api`, `apps/pwa`, `apps/web`)**:
  - Citizens create, auto-save (debounced with optimistic concurrency control), manage attachments, delete, and idempotently submit complaint drafts (`POST /api/v1/complaints/drafts/{draftId}/submit`).
  - Official submission freezes an immutable `complaint_submissions` snapshot (enforced at both API and PostgreSQL trigger layers), preserves original evidence, generates `LKS-YYYY-NNNNNN` numbering, initializes municipal SLA clocks (`Asia/Jakarta`), and schedules official asynchronous inference via a durable PostgreSQL outbox (`complaint_inference_jobs`).
- **Request for Information (RFI) & Effective Context Versioning**:
  - Operators and agency-scoped OPD officers issue structured RFIs targeting allowed fields (`narrative_clarification`, `incident_location`, `incident_details`, `additional_photo`, `missing_document`, `other`).
  - Citizens save response drafts and submit immutable responses limited strictly to requested fields; officer acceptance creates append-only `complaint_amendments` and increments `complaint_context_versions` (`v1 -> v2 -> ...`) without mutating original submission records.
- **Advisory GRACE-LAKSA Inference & Reclassification (`services/inference`, `apps/api`)**:
  - `services/inference` exposes structured `/v1/inference/predict` with deterministic effective-context serialization, top-k category/agency alternatives, `>7d` research resolution-risk prediction, bounded concurrency, and timeouts.
  - AI predictions are strictly advisory (`complaint_predictions`): they never autonomously modify official category/agency assignments, and older predictions are marked `is_stale = true` when effective context advances.
  - Operators confirm or override classifications with mandatory override reasons (`complaint_classification_history`), assign/redistribute OPDs, verify/close complaints, while OPD staff accept or return assignments (distinct from complaint rejection) and submit resolution evidence.
- **Complaint-Scoped Real-Time Messaging & Contextual Quoted Replies (`apps/api`, `apps/pwa`, `apps/web`)**:
  - One persistent conversation per officially submitted complaint (`complaint_conversations`), backed by Redis Pub/Sub + WebSocket delivery (`/api/v1/complaints/{complaintId}/ws`), `?afterSeq=N` catch-up, idempotent message submission, delivery/read receipts, and protected `messages/` Garage S3 attachments.
  - Supports contextual same-conversation quoted replies (`reply_to_message_id` enforced by composite FK and PostgreSQL visibility-boundary trigger `enforce_reply_visibility_boundary`), jump-to-message pagination (`?aroundMessageId=`), `public_participants` vs `internal_only` isolation, admin PDPL redaction, immediate `4403` WebSocket revocation on OPD reassignment, and strict separation between conversational chat replies and formal RFI / GRACE-LAKSA / SLA state transitions.
- **Municipal SLA Engine (`apps/api/cmd/server/sla.go`)**:
  - Computes versioned statutory deadlines for Kota Tangerang (`TNG-PERWALI-40-2025`) and Kota Yogyakarta (`JOG-PERWALI-79-2023`) in `Asia/Jakarta`, preserving `original_due_at`/`due_at` across reclassification, OPD return, and redistribution.
  - Strictly isolates GRACE-LAKSA's `>7d` research target (`statutoryComplianceIndependent: true`).

## Local Containers

Copy `.env.example` to `.env`, set unique PostgreSQL and Keycloak admin passwords, Garage S3 keys, and set `HF_TOKEN` to a Hugging Face read token authorized for `LeBabyOx/grace-laksa` if running live model weights. Then start the backend stack:

```powershell
docker compose up -d --build
```

- **Go BFF API**: `http://localhost:8080` (`/healthz`, `/readyz`, `/api/v1/...`, `/api/citizen/...`, `/api/internal/...`)
- **Keycloak**: `http://localhost:8081` (realm `sigmata`, clients `citizenWeb` & `internalWeb`)
- **PostgreSQL 17 + PostGIS**, **Redis 7.4**, **Garage S3**, **Python Inference (`:8000`)**, **Background Worker**: internal Compose services.

Auto-migrations (`apps/api/migrations/001Workflow.sql`, `002LifecycleRFI.sql`, and `003MessagingAndReplies.sql`) execute in sorted order on `api` / `worker` startup under PostgreSQL advisory lock `731904012`.

## Frontends

Each frontend app manages its own dependencies:

```powershell
# Citizen PWA (http://localhost:5173)
cd apps/pwa
npm ci
npm run dev

# Operator & OPD Staff Web Portal (http://localhost:5174)
cd apps/web
npm ci
npm run dev
```

Both dev servers proxy `/api` (including WebSocket upgrades) to `http://localhost:8080`. Authentication uses opaque HttpOnly cookies (`sigmata_session_citizen` / `sigmata_session_internal`) backed by Redis and Keycloak PKCE S256; OIDC tokens are never returned to the browser.

> Note: `apps/pwa` references placeholder PWA PNG icons (`pwa-192x192.png`, `pwa-512x512.png`) not yet added to `apps/pwa/public/`.

## Demo Credentials

The following demo accounts are provided for testing the SIGMATA application.

### 1. Citizen (Warga)

| Field | Credentials |
|---|---|
| Application | Citizen PWA |
| URL | https://sigmata.dftrg.com/ |
| Role | Citizen |
| Email | citizen.demo@sigmata.com |
| Password | CitizenDemo123 |

### 2. Staff Portal

| Role | Email | Password |
|---|---|---|
| Operator | demo.operator@sigmata.com | Sigmata |
| Section Head | demo.sectionhead@sigmata.com | Sigmata |
| OPD Staff | demo.opdstaff@sigmata.com | Sigmata |
| Administrator | demo.admin@sigmata.com | Sigmata (initial password; setup pending) |

### 3. Admin Portal

| Field | Credentials |
|---|---|
| Application | Admin Portal |
| Role | Admin |
| Email | demo.admin@sigmata.com |
| Password | Sigmata |

**Staff Application URL:** https://staff-sigmata.dftrg.com/

**Citizen Application URL:** https://sigmata.dftrg.com/


## Testing

```powershell
# Go backend unit tests
cd apps/api
go test -v ./...

# Go PostgreSQL/PostGIS & Redis/WebSocket E2E acceptance tests (set TEST_DATABASE_URL & TEST_REDIS_ADDR)
$env:TEST_DATABASE_URL = "postgres://sigmata:<password>@localhost:5432/sigmata_e2e_test?sslmode=disable"
$env:TEST_REDIS_ADDR = "localhost:6379"
go test -v -run "TestEndToEndLifecycleAcceptanceWithPostgres|TestMessagingAndQuotedRepliesE2E" ./cmd/server

# Python GRACE-LAKSA contract & lifecycle tests
cd services/inference
.venv\Scripts\python.exe -m pytest -v tests/test_inference_lifecycle.py

# Frontend checks & lifecycle/messaging contract tests
cd apps/web ; npx tsc -b ; npm run lint ; npm run build
cd apps/pwa ; npx tsc -b ; npm run lint
node --test apps/pwa/tests/lifecycle.test.mjs apps/pwa/tests/messaging.test.mjs apps/web/tests/lifecycle.test.mjs apps/web/tests/messaging.test.mjs
```
