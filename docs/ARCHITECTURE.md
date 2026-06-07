# TechTutor End-to-End Architecture

TechTutor converts technical source material into grounded, narrated lessons
with quizzes, progress tracking, and a timestamp-aware AI tutor.

## System context

```mermaid
flowchart LR
  learner["Learner browser"]
  operator["Product operator"]
  app["TechTutor platform"]
  openai["OpenAI APIs"]
  stripe["Stripe"]
  email["SMTP provider"]
  storage["Private object storage"]

  learner -->|"Upload, learn, ask, quiz"| app
  operator -->|"Deploy, monitor, support"| app
  app -->|"Structured lessons, answers, speech"| openai
  app -->|"Checkout, portal, webhooks"| stripe
  app -->|"Verification and reset email"| email
  app -->|"Source files and narration"| storage
```

## Launch topology

The initial production topology deliberately uses one persistent host. The web
and worker processes share SQLite and private local object storage on the same
durable disk.

```mermaid
flowchart TB
  browser["Browser client<br/>HTML, CSS, JavaScript"]
  edge["HTTPS / Render edge"]

  subgraph host["Single persistent application host"]
    api["Node.js + Express API"]
    worker["Course generation worker"]
    queue["Durable jobs table"]
    db[("SQLite in WAL mode")]
    files[("Private object storage")]
  end

  openai["OpenAI Responses + Speech"]
  stripe["Stripe Billing"]
  smtp["SMTP"]
  metrics["Protected metrics / logs"]

  browser --> edge --> api
  api --> db
  api --> queue
  api --> files
  queue --> worker
  worker --> db
  worker --> files
  worker --> openai
  api --> openai
  api --> stripe
  stripe -->|"Signed webhook"| api
  api --> smtp
  api --> metrics
```

This topology is inexpensive and operationally simple. It must remain a
single-host deployment because SQLite locking and local files are not shared
across independent hosts.

## Core components

| Component | Responsibility |
| --- | --- |
| Browser client | Uploads content, renders synchronized lesson slides, plays narration, asks questions, takes quizzes, and displays mastery. |
| Express API | Authentication, authorization, uploads, course reads, tutor answers, progress, privacy controls, billing, health, and metrics. |
| Durable worker | Claims course jobs, extracts source text, builds grounded lessons, calls AI when configured, retries failures, and persists results. |
| Content engine | Normalizes and chunks source text, creates deterministic fallback lessons, retrieves relevant lesson context, and builds citations. |
| OpenAI adapter | Produces schema-constrained course content and grounded tutor answers; generates optional lesson narration. |
| SQLite | Stores accounts, sessions, courses, jobs, progress, subscriptions, quotas, privacy preferences, and analytics events. |
| Object storage | Stores original private source documents and generated narration audio. |
| Stripe adapter | Creates Checkout/portal sessions and applies signed webhook updates as the subscription source of truth. |
| Email adapter | Sends verification and password-reset messages through SMTP, with a local outbox fallback for development. |

## Course generation flow

```mermaid
sequenceDiagram
  actor Learner
  participant UI as Browser
  participant API as Express API
  participant Store as Object storage
  participant DB as Database / jobs
  participant Worker
  participant AI as OpenAI

  Learner->>UI: Upload PDF, TXT, or Markdown
  UI->>API: POST course source
  API->>API: Authenticate, verify account, check quota
  API->>Store: Save private source
  API->>DB: Save queued course and durable job
  API-->>UI: Return course and job IDs
  Worker->>DB: Atomically claim next job
  Worker->>Store: Read source
  Worker->>Worker: Extract, normalize, and chunk text
  Worker->>Worker: Build grounded fallback course
  opt AI configured
    Worker->>AI: Request schema-constrained lessons
    AI-->>Worker: Lessons, slides, narration, quizzes
  end
  Worker->>DB: Save completed course and job result
  UI->>API: Poll course/job status
  API-->>UI: Return completed course
```

The deterministic course remains available if the AI request fails. This keeps
the upload workflow useful and makes AI enrichment a recoverable dependency.

## Interactive tutor flow

```mermaid
sequenceDiagram
  actor Learner
  participant UI as Lesson player
  participant API as Tutor API
  participant Retrieval as Retrieval engine
  participant AI as OpenAI

  Learner->>UI: Pause lesson and ask a question
  UI->>API: Question + course ID + lesson ID + timestamp
  API->>Retrieval: Rank relevant grounded lessons
  Retrieval-->>API: Source chunks and citations
  opt AI configured
    API->>AI: Question and retrieved source only
    AI-->>API: Structured grounded answer
  end
  alt AI unavailable or request fails
    API->>API: Build deterministic grounded answer
  end
  API-->>UI: Answer and source citations
```

No tutor answer should receive unrestricted document content. Retrieval first
selects a small source-backed context, and returned citation IDs are filtered
against that context.

## Trust boundaries

- Every private course, job, progress record, source, and account operation is
  scoped to the authenticated user.
- Passwords use scrypt hashes; session and account tokens are stored as hashes.
- Session cookies are HTTP-only, same-site, and secure in production.
- Upload type and size are restricted before source processing.
- Stripe webhook signatures are verified against the raw request body.
- AI keys, Stripe keys, SMTP credentials, and storage credentials remain
  server-side.
- User-linked product analytics are opt-in. Operational security logs remain
  available without product analytics consent.
- Account deletion removes database records and private object prefixes after
  active subscriptions are cancelled.

## Reliability and operations

- Jobs are claimed transactionally and retried with exponential backoff.
- Stale running jobs are returned to the queue after worker interruption.
- `/api/health` reports process capabilities.
- `/api/ready` verifies database and object-storage access.
- `/api/metrics` is protected by a separate observability secret.
- Request logs are structured and include request IDs.
- Production configuration is validated with `npm run check:prod`.
- Unit/integration tests and `npm run smoke` form the release gate.

## Scale-out target

When load requires multiple web or worker instances, migrate the stateful
boundaries before scaling compute.

```mermaid
flowchart TB
  users["Browsers"]
  edge["CDN / WAF / load balancer"]
  web["Stateless API replicas"]
  workers["Worker replicas"]
  postgres[("Managed PostgreSQL")]
  queue[("Managed queue")]
  s3[("S3-compatible private storage")]
  ai["OpenAI"]
  billing["Stripe"]
  mail["Email provider"]
  observe["Central logs, metrics, alerts"]

  users --> edge --> web
  web --> postgres
  web --> queue
  web --> s3
  queue --> workers
  workers --> postgres
  workers --> s3
  workers --> ai
  web --> ai
  web --> billing
  web --> mail
  web --> observe
  workers --> observe
```

Recommended migration order:

1. Move source and narration objects to S3-compatible storage.
2. Migrate SQLite tables and job claiming to managed PostgreSQL.
3. Move long-running work to a managed queue with idempotent consumers.
4. Split web and worker services and scale them independently.
5. Add centralized tracing, alerting, backups, and restore drills.
6. Add a CDN for static assets and generated media delivery.

See `POSTGRES_MIGRATION.md` for the database migration boundary.

## Repository map

| Path | Purpose |
| --- | --- |
| `app.js`, `index.html`, `styles.css` | Browser learning experience |
| `server.mjs` | HTTP API and middleware composition |
| `worker.mjs`, `lib/worker.mjs` | Background processing entry point and job execution |
| `lib/content.mjs`, `lib/openai.mjs` | Grounded course/tutor logic and AI integration |
| `lib/database.mjs`, `lib/store.mjs`, `lib/jobs.mjs` | Persistence and durable queue |
| `lib/auth.mjs`, `lib/billing.mjs`, `lib/email.mjs` | Account, subscription, and messaging integrations |
| `lib/storage.mjs`, `lib/audio.mjs` | Private source and narration storage |
| `compose.yaml`, `render.yaml`, `Dockerfile` | Deployment definitions |
| `test/`, `scripts/` | Automated verification and operational checks |
