import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { database } from "../lib/database.mjs";
import {
  assertUsageAvailable,
  constructStripeEvent,
  entitlementSummary,
  handleStripeEvent,
  incrementUsage
} from "../lib/billing.mjs";

function createBillingUser() {
  const id = randomUUID();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at, email_verified_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, `${id}@example.com`, "test", new Date().toISOString(), new Date().toISOString());
  return id;
}

test("enforces monthly free-plan usage limits", (context) => {
  const userId = createBillingUser();
  context.after(() => database.prepare("DELETE FROM users WHERE id = ?").run(userId));
  for (let index = 0; index < 3; index += 1) {
    assertUsageAvailable(userId, "course_created");
    incrementUsage(userId, "course_created");
  }
  assert.throws(
    () => assertUsageAvailable(userId, "course_created"),
    (error) => error.code === "PLAN_LIMIT_REACHED"
  );
});

test("checkout and subscription webhooks grant Pro access", (context) => {
  const userId = createBillingUser();
  const previousPrice = process.env.STRIPE_PRO_PRICE_ID;
  process.env.STRIPE_PRO_PRICE_ID = "price_pro";
  context.after(() => {
    process.env.STRIPE_PRO_PRICE_ID = previousPrice;
    database.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });

  handleStripeEvent({
    type: "checkout.session.completed",
    data: {
      object: {
        customer: "cus_test",
        subscription: "sub_test",
        client_reference_id: userId,
        metadata: { userId }
      }
    }
  });
  handleStripeEvent({
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_test",
        customer: "cus_test",
        status: "active",
        cancel_at_period_end: false,
        items: { data: [{ price: { id: "price_pro" }, current_period_end: 2000000000 }] }
      }
    }
  });
  assert.equal(entitlementSummary(userId).plan, "pro");
});

test("verifies Stripe webhook signatures against the raw body", () => {
  const payload = JSON.stringify({ id: "evt_test", type: "ping", data: { object: {} } });
  const secret = "whsec_test_secret";
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret
  });
  const event = constructStripeEvent(Buffer.from(payload), signature, {
    STRIPE_SECRET_KEY: "sk_test_placeholder",
    STRIPE_WEBHOOK_SECRET: secret
  });
  assert.equal(event.id, "evt_test");
});
