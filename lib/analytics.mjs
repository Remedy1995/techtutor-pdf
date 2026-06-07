import { database } from "./database.mjs";

const allowedEvents = new Set([
  "account_registered",
  "account_verified",
  "login_succeeded",
  "course_queued",
  "course_completed",
  "lesson_started",
  "lesson_progressed",
  "quiz_answered",
  "tutor_question"
]);

export function trackEvent(name, userId = null, properties = {}) {
  if (!allowedEvents.has(name)) return false;
  if (userId) {
    const preferences = database.prepare(`
      SELECT analytics_enabled FROM privacy_preferences WHERE user_id = ?
    `).get(userId);
    if (!preferences?.analytics_enabled) return false;
  }
  database.prepare(`
    INSERT INTO analytics_events (user_id, name, properties_json, created_at)
    VALUES (?, ?, ?, ?)
  `).run(userId, name, JSON.stringify(properties), new Date().toISOString());
  return true;
}

export function getPrivacyPreferences(userId) {
  const row = database.prepare(`
    SELECT analytics_enabled, updated_at
    FROM privacy_preferences WHERE user_id = ?
  `).get(userId);
  return {
    analyticsEnabled: Boolean(row?.analytics_enabled),
    updatedAt: row?.updated_at || null
  };
}

export function savePrivacyPreferences(userId, preferences) {
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO privacy_preferences (user_id, analytics_enabled, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      analytics_enabled = excluded.analytics_enabled,
      updated_at = excluded.updated_at
  `).run(userId, preferences.analyticsEnabled ? 1 : 0, now);
  return getPrivacyPreferences(userId);
}

export function analyticsSummary() {
  return database.prepare(`
    SELECT name, COUNT(*) AS count
    FROM analytics_events
    GROUP BY name
    ORDER BY count DESC
  `).all();
}
