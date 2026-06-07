# TechTutor Launch Checklist

## Accounts and credentials

- OpenAI: create a production API project, set a budget alert, and add
  `OPENAI_API_KEY`.
- Stripe: create the recurring Pro price, enable the customer portal, add the
  live secret and price ID, and register `/api/billing/webhook`.
- Email: configure a verified sending domain and add `SMTP_URL` and
  `EMAIL_FROM`.
- Hosting: create the Render service from `render.yaml` and attach the custom
  domain.
- Legal: set `LEGAL_ENTITY_NAME`, `PRIVACY_EMAIL`, and `TERMS_JURISDICTION`;
  have counsel review `privacy.html` and `terms.html`.
- Monitoring: generate a random `OBSERVABILITY_SECRET` of at least 32
  characters and configure uptime checks for `/api/ready`.

## Data and security

- Keep the first launch on one Render instance while SQLite and local object
  storage are in use.
- Confirm the persistent disk is mounted at `/app/data`.
- Configure automated disk snapshots or backups before inviting paying users.
- Restrict production secrets to the hosting environment; do not commit `.env`.
- Verify HTTPS, secure cookies, email verification, password reset, account
  export, account deletion, and Stripe webhook signatures.
- Decide and document data retention periods for account, course, source,
  analytics, email outbox, and log data.

## Release

1. Run `npm run check:prod` with the production environment loaded.
2. Run `npm test`.
3. Deploy to a private staging URL and run
   `BASE_URL=https://staging.example.com npm run smoke`.
4. Complete one real PDF course, tutor question, quiz, narration, verification
   email, password reset, Stripe test checkout, portal visit, export, and test
   account deletion.
5. Deploy production, register the live Stripe webhook, and rerun the smoke
   test against the public domain.
6. Invite a small technical-learning cohort before opening broad signup.

## Scale gate

Move to managed PostgreSQL and S3-compatible object storage before adding
multiple web instances or a separately scaled worker fleet. Follow
`docs/POSTGRES_MIGRATION.md`.
