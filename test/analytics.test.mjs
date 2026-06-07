import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  analyticsSummary,
  getPrivacyPreferences,
  savePrivacyPreferences,
  trackEvent
} from "../lib/analytics.mjs";
import { database } from "../lib/database.mjs";

test("records only allowlisted analytics events", () => {
  assert.equal(trackEvent("not_allowed"), false);
  assert.equal(trackEvent("lesson_started", null, { lessonId: "lesson-1" }), true);
  const event = analyticsSummary().find((item) => item.name === "lesson_started");
  assert.ok(event.count >= 1);
});

test("user-linked analytics require explicit consent", (context) => {
  const userId = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userId, `${userId}@example.com`, "test", now);
  context.after(() => {
    database.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });

  assert.deepEqual(getPrivacyPreferences(userId), {
    analyticsEnabled: false,
    updatedAt: null
  });
  assert.equal(trackEvent("lesson_started", userId), false);

  const preferences = savePrivacyPreferences(userId, { analyticsEnabled: true });
  assert.equal(preferences.analyticsEnabled, true);
  assert.equal(trackEvent("lesson_started", userId), true);
});
