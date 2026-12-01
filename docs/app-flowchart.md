# SIGMATA-LAKSA app flow

Based on GitHub `main` at `bacf418`, verified on 1 December 2026. Solid arrows show the main user and case flows. Dashed arrows show background work, optional actions, or inputs from another part of the app. OPD is the municipal department responsible for the case.

```mermaid
flowchart LR
    citizen(["Citizen opens PWA"]) --> citizenLogin["Keycloak sign-in or registration"]
    citizenLogin --> citizenProfile["Complete citizen profile"]
    citizenProfile --> feed["Browse or search the public feed and upvote"]
    citizenProfile --> draft["Autosave public or confidential report with evidence"]
    draft --> submit["Submit official case: freeze original, issue case number, initialize SLA clocks"]
    submit --> history["My Reports: status, SLA and timeline"]
    submit -.->|"If published"| feed
    submit --> autoOperator["Go selects least-loaded active operator, preferring local municipality"]
    autoOperator -->|"When an operator is available"| verify{"Operator verifies report"}
    autoOperator -->|"No active operator available"| unassigned["Case stays pending verification with no operator assigned"]
    verify -->|"Reject"| rejected(["Rejected"])
    verify -->|"Approve"| classify["Operator confirms or overrides classification and selects department"]
    classify --> autoOpd["Go selects least-loaded active OPD officer in that department"]
    autoOpd -->|"Department receives case"| accept{"OPD accepts assignment?"}
    accept -->|"Return for redistribution"| classify
    accept -->|"Accept"| work["OPD investigates and works on case"]
    work --> resolution["OPD submits resolution and evidence"]
    resolution --> review{"Operator reviews resolution"}
    review -->|"Request revision"| work
    review -->|"Approve"| resolved["Resolved"]
    resolved --> closed(["Closed"])
    submit -.->|"Queue in PostgreSQL"| ai["Go worker calls GRACE: category, OPD and resolution-risk suggestions"]
    ai -.->|"Advisory"| classify
    verify -.->|"Ask for information"| rfi["Operator or assigned OPD issues formal RFI"]
    work -.->|"Ask for information"| rfi
    rfi --> respond["Citizen submits requested details or evidence"]
    respond --> assess{"Staff reviews response"}
    assess -->|"Request follow-up"| respond
    assess -->|"Accept"| context["New case context version; original preserved and prior AI marked stale"]
    assess -->|"Reject"| noChange["Keep current context"]
    context -.->|"Optional reclassification"| ai
    history --> chat["Case chat with quoted replies and attachments"]
    chat --- live["WebSockets and Redis; scope follows the case"]
    staff(["Staff opens portal"]) --> staffLogin["Keycloak staff sign-in and role check"]
    staffLogin --> staffProfile["Complete staff profile if needed"]
    staffProfile --> queue["Scoped dashboard, map, queue and operations timeline"]
    queue -.->|"Open case"| verify
    queue -.->|"Open assigned case"| accept
    staffProfile -->|"Admin"| admin["Manage staff accounts, category and agency catalog, and KPIs"]
    admin -.->|"Provision operator or OPD"| staffLogin
    admin -.->|"Catalog supplies routing options"| classify
    queue -.->|"Operator or admin"| transfer["Reassign operator manually or by workload"]
```

## What the app does at each handoff

- **Ticket assignment.** Submission attempts to assign the least-loaded active operator, preferring the case municipality and falling back to other active operators. Once an operator chooses a department, the backend attempts to select its least-loaded active OPD staff member. If no eligible staff member is found, the individual assignee can be empty. The staff queue applies role and organization scope and supports a personal-assignment filter.
- **AI and report privacy.** GRACE predictions are advisory. When configured, the worker can call Featherless for ordinary reports if GRACE fails or has low confidence. Confidential oversight reports skip Featherless and stay out of the public feed.
- **Clarification and deadlines.** Accepted RFI items advance the effective case context and can queue a new prediction. The municipal SLA engine tracks official deadlines and preserves the original deadlines through reclassification and redistribution. Chat replies and the AI model’s seven-day risk estimate have no effect on SLA clocks.
- **System services.** Both frontends use the Go API. Keycloak supplies identity and roles. Redis stores sessions and broadcasts chat events to WebSocket clients. PostgreSQL/PostGIS stores cases, locations, SLA clocks, conversations and inference jobs. Garage S3 stores evidence and attachments. The Go worker calls GRACE via Python FastAPI.

## Source at the verified revision

- [Citizen app and navigation](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/pwa/src/App.jsx)
- [Staff portal and role-specific navigation](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/web/src/app.tsx)
- [API routes](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/api/cmd/server/main.go)
- [Ticket balancing and reassignment](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/api/cmd/server/ticketing.go)
- [Assignment and resolution handlers](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/api/cmd/server/assignments.go)
- [Inference worker](https://github.com/nabilaassyif/sigmata-new/blob/bacf4188bde47df9d061f28978eb41cd8eba7c19/apps/api/cmd/server/worker.go)
