import Stripe from "stripe";
import { database } from "./database.mjs";

const PLAN_LIMITS = {
  free: {
    coursesPerMonth: 3,
    tutorQuestionsPerMonth: 60
  },
  pro: {
    coursesPerMonth: 100,
    tutorQuestionsPerMonth: 5000
  }
};

function stripeClient(environment = process.env) {
  return environment.STRIPE_SECRET_KEY
    ? new Stripe(environment.STRIPE_SECRET_KEY)
    : null;
}

function periodKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export function billingConfigured(environment = process.env) {
  return Boolean(
    environment.STRIPE_SECRET_KEY &&
    environment.STRIPE_PRO_PRICE_ID &&
    environment.STRIPE_WEBHOOK_SECRET
  );
}

export function getSubscription(userId) {
  const row = database.prepare(`
    SELECT * FROM subscriptions WHERE user_id = ?
  `).get(userId);
  if (!row) {
    return {
      plan: "free",
      status: "inactive",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false
    };
  }
  return {
    plan: row.plan,
    status: row.status,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    stripePriceId: row.stripe_price_id,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end)
  };
}

export function effectivePlan(userId) {
  const subscription = getSubscription(userId);
  return ["active", "trialing", "past_due"].includes(subscription.status)
    ? subscription.plan
    : "free";
}

export function getUsage(userId, metric, date = new Date()) {
  const row = database.prepare(`
    SELECT quantity FROM usage_counters
    WHERE user_id = ? AND metric = ? AND period_key = ?
  `).get(userId, metric, periodKey(date));
  return row?.quantity || 0;
}

export function incrementUsage(userId, metric, amount = 1, date = new Date()) {
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO usage_counters (user_id, metric, period_key, quantity, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, metric, period_key) DO UPDATE SET
      quantity = quantity + excluded.quantity,
      updated_at = excluded.updated_at
  `).run(userId, metric, periodKey(date), amount, now);
  return getUsage(userId, metric, date);
}

export function entitlementSummary(userId) {
  const plan = effectivePlan(userId);
  const limits = PLAN_LIMITS[plan];
  const usage = {
    courses: getUsage(userId, "course_created"),
    tutorQuestions: getUsage(userId, "tutor_question")
  };
  return {
    plan,
    subscription: getSubscription(userId),
    limits,
    usage,
    remaining: {
      courses: Math.max(0, limits.coursesPerMonth - usage.courses),
      tutorQuestions: Math.max(0, limits.tutorQuestionsPerMonth - usage.tutorQuestions)
    }
  };
}

export function assertUsageAvailable(userId, metric) {
  const summary = entitlementSummary(userId);
  const mapping = {
    course_created: ["courses", "coursesPerMonth"],
    tutor_question: ["tutorQuestions", "tutorQuestionsPerMonth"]
  }[metric];
  if (!mapping) throw new Error("Unknown usage metric.");
  if (summary.usage[mapping[0]] >= summary.limits[mapping[1]]) {
    const error = new Error(`Your ${summary.plan} plan limit has been reached.`);
    error.code = "PLAN_LIMIT_REACHED";
    error.entitlements = summary;
    throw error;
  }
  return summary;
}

function saveSubscription({
  userId,
  customerId,
  subscriptionId,
  priceId,
  plan,
  status,
  currentPeriodEnd,
  cancelAtPeriodEnd
}) {
  database.prepare(`
    INSERT INTO subscriptions (
      user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
      plan, status, current_period_end, cancel_at_period_end, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      stripe_customer_id = COALESCE(excluded.stripe_customer_id, stripe_customer_id),
      stripe_subscription_id = excluded.stripe_subscription_id,
      stripe_price_id = excluded.stripe_price_id,
      plan = excluded.plan,
      status = excluded.status,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      updated_at = excluded.updated_at
  `).run(
    userId,
    customerId,
    subscriptionId,
    priceId,
    plan,
    status,
    currentPeriodEnd,
    cancelAtPeriodEnd ? 1 : 0,
    new Date().toISOString()
  );
}

function userIdForCustomer(customerId) {
  return database.prepare(`
    SELECT user_id FROM subscriptions WHERE stripe_customer_id = ?
  `).get(customerId)?.user_id || null;
}

export async function createCheckoutSession(user, environment = process.env) {
  const stripe = stripeClient(environment);
  if (!stripe) throw new Error("Billing is not configured.");
  const existing = getSubscription(user.id);
  if (effectivePlan(user.id) === "pro") throw new Error("This account already has Pro access.");
  const customer = existing.stripeCustomerId || (await stripe.customers.create({
    email: user.email,
    metadata: { userId: user.id }
  })).id;

  if (!existing.stripeCustomerId) {
    saveSubscription({
      userId: user.id,
      customerId: customer,
      subscriptionId: null,
      priceId: null,
      plan: "free",
      status: "inactive",
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false
    });
  }

  return stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: environment.STRIPE_PRO_PRICE_ID, quantity: 1 }],
    allow_promotion_codes: true,
    client_reference_id: user.id,
    metadata: { userId: user.id },
    success_url: `${environment.APP_URL || "http://localhost:4173"}/?billing=success`,
    cancel_url: `${environment.APP_URL || "http://localhost:4173"}/?billing=cancelled`
  });
}

export async function createPortalSession(userId, environment = process.env) {
  const stripe = stripeClient(environment);
  if (!stripe) throw new Error("Billing is not configured.");
  const subscription = getSubscription(userId);
  if (!subscription.stripeCustomerId) throw new Error("No billing account exists.");
  return stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: environment.APP_URL || "http://localhost:4173"
  });
}

export function constructStripeEvent(rawBody, signature, environment = process.env) {
  const stripe = stripeClient(environment);
  if (!stripe || !environment.STRIPE_WEBHOOK_SECRET) {
    throw new Error("Stripe webhook is not configured.");
  }
  return stripe.webhooks.constructEvent(
    rawBody,
    signature,
    environment.STRIPE_WEBHOOK_SECRET
  );
}

export function handleStripeEvent(event) {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const userId = session.metadata?.userId || session.client_reference_id;
    if (userId) {
      saveSubscription({
        userId,
        customerId: session.customer,
        subscriptionId: session.subscription,
        priceId: process.env.STRIPE_PRO_PRICE_ID,
        plan: "pro",
        status: "active",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false
      });
    }
    return;
  }

  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const subscription = event.data.object;
    const userId = userIdForCustomer(subscription.customer);
    if (!userId) return;
    const item = subscription.items?.data?.[0];
    saveSubscription({
      userId,
      customerId: subscription.customer,
      subscriptionId: subscription.id,
      priceId: item?.price?.id || null,
      plan: item?.price?.id === process.env.STRIPE_PRO_PRICE_ID ? "pro" : "free",
      status: subscription.status,
      currentPeriodEnd: (subscription.current_period_end || item?.current_period_end)
        ? new Date((subscription.current_period_end || item.current_period_end) * 1000).toISOString()
        : null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end
    });
  }
}
