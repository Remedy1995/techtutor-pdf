# TechTutor PDF

Turns technical PDF, TXT, or Markdown material into grounded lessons, quizzes, and
tutor answers.

See [the end-to-end architecture](docs/ARCHITECTURE.md) for the system design,
data flows, trust boundaries, launch topology, and scale-out path.

The local production foundation includes account sessions, SQLite course
ownership, durable lesson progress, password hashing, narration caching, rate
limits, and security headers.

It also includes email verification, password recovery, single-use expiring
tokens, structured request logs, readiness checks, protected metrics, and
product-event analytics.

## Run

```bash
npm install
npm start
```

Open `http://localhost:4173`.

Course creation is asynchronous. The web process stores the source, creates a
durable SQLite job, and returns immediately. A worker generates the final course
with retries. During local development the web process runs an inline worker by
default. Set `DISABLE_INLINE_WORKER=true` when running `npm run worker` separately.

## Enable OpenAI

Create a local `.env` file:

```bash
cp .env.example .env
```

Then set:

```text
OPENAI_API_KEY=your_api_key
OPENAI_MODEL=gpt-5.4-mini
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=coral
```

Start the server:

```bash
npm start
```

Without an API key, the app uses its deterministic lesson generator, retrieval
fallback, and browser speech synthesis. With a key, it uses the OpenAI Responses
API for structured course generation and grounded tutor answers, then generates
and caches MP3 narration through the Speech API.

The API key is read only by the server and must never be added to frontend code.

## Object storage

The default `STORAGE_DRIVER=local` stores private source and narration objects in
`data/objects`. For S3-compatible storage, configure `STORAGE_DRIVER=s3`,
`S3_BUCKET`, `S3_REGION`, credentials, and optionally `S3_ENDPOINT` and
`S3_FORCE_PATH_STYLE`.

## Transactional email

Set `SMTP_URL`, `EMAIL_FROM`, and `APP_URL` to deliver verification and password
reset messages over SMTP. Without `SMTP_URL`, messages are written as JSON files
under `data/email-outbox`, which is convenient for local development.

## Operations

- `GET /api/health` reports process configuration.
- `GET /api/ready` verifies database and object-storage access.
- `GET /api/metrics` returns request and product-event summaries when called
  with `Authorization: Bearer <OBSERVABILITY_SECRET>`.
- HTTP requests and unhandled errors are logged as structured JSON with request
  IDs.

## Billing and quotas

Configure `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and
`STRIPE_PRO_PRICE_ID`. Create the Pro price as a recurring Stripe price and
enable the Stripe customer portal in the Dashboard.

Point the Stripe webhook endpoint to:

```text
https://your-domain.example/api/billing/webhook
```

The integration supports hosted subscription Checkout, the hosted customer
portal, signed webhook verification, subscription entitlement updates, and
monthly usage limits. The default limits are:

- Free: 3 generated courses and 60 tutor questions per month.
- Pro: 100 generated courses and 5,000 tutor questions per month.

Webhook events are the source of truth for subscription status. The browser does
not grant itself access after Checkout.

## Container deployment

Create `.env`, then run:

```bash
docker compose up --build
```

The Compose stack runs separate web and worker processes with a shared durable
volume. SQLite is suitable for a single-host deployment. A multi-host or
horizontally scaled deployment should move persistence and queue claiming to a
managed relational database or dedicated queue service.

For Render, `render.yaml` defines a single Docker web service with an attached
persistent disk and inline worker. This topology is intentional while SQLite is
the database. See `docs/POSTGRES_MIGRATION.md` before scaling web and worker
processes independently.

## Launch checks

Before a production release, configure the environment and run:

```bash
npm run check:prod
npm test
BASE_URL=https://your-domain.example npm run smoke
```

The production checker fails when required AI, email, billing, monitoring, or
legal identity settings are missing. The smoke test verifies health, readiness,
legal pages, and authentication boundaries against a running deployment.

Users can opt into product analytics from Settings. They can also download a
JSON export of their account data and permanently delete an account that has no
active subscription.

See `docs/LAUNCH_CHECKLIST.md` for the service setup and release sequence.
