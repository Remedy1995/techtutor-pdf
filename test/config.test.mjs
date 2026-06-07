import test from "node:test";
import assert from "node:assert/strict";
import { publicLegalConfig, validateProductionConfig } from "../lib/config.mjs";

const completeEnvironment = {
  APP_URL: "https://learn.techtutor.app",
  OPENAI_API_KEY: "sk-production",
  SMTP_URL: "smtps://user:password@mail.techtutor.app",
  EMAIL_FROM: "TechTutor <noreply@techtutor.app>",
  STRIPE_SECRET_KEY: "sk_live_test",
  STRIPE_WEBHOOK_SECRET: "whsec_test",
  STRIPE_PRO_PRICE_ID: "price_test",
  OBSERVABILITY_SECRET: "a".repeat(32),
  LEGAL_ENTITY_NAME: "Example Learning LLC",
  PRIVACY_EMAIL: "privacy@techtutor.app",
  TERMS_JURISDICTION: "Ghana",
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "private-learning-content",
  S3_REGION: "auto",
  DATABASE_URL: "postgres://production"
};

test("accepts a complete production configuration", () => {
  const result = validateProductionConfig(completeEnvironment);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("rejects insecure and incomplete production configuration", () => {
  const result = validateProductionConfig({
    APP_URL: "http://localhost:4173",
    OBSERVABILITY_SECRET: "short"
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.startsWith("OPENAI_API_KEY:")));
  assert.ok(result.errors.includes("APP_URL: production URL must use HTTPS."));
  assert.ok(result.errors.some((error) => error.startsWith("OBSERVABILITY_SECRET:")));
});

test("returns legal copy values without exposing secrets", () => {
  assert.deepEqual(publicLegalConfig(completeEnvironment), {
    entityName: "Example Learning LLC",
    privacyEmail: "privacy@techtutor.app",
    jurisdiction: "Ghana"
  });
});
