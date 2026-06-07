import { randomUUID } from "node:crypto";
import { database } from "./database.mjs";

export function enqueueJob({ ownerId, type, payload, maxAttempts = 3 }) {
  const id = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO jobs (
      id, owner_id, type, status, payload_json, attempts, max_attempts,
      run_after, created_at, updated_at
    ) VALUES (?, ?, ?, 'queued', ?, 0, ?, ?, ?, ?)
  `).run(id, ownerId, type, JSON.stringify(payload), maxAttempts, now, now, now);
  return getJob(id, ownerId);
}

export function getJob(id, ownerId = null) {
  const row = ownerId
    ? database.prepare("SELECT * FROM jobs WHERE id = ? AND owner_id = ?").get(id, ownerId)
    : database.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
  if (!row) return null;
  return {
    id: row.id,
    ownerId: row.owner_id,
    type: row.type,
    status: row.status,
    payload: JSON.parse(row.payload_json),
    result: row.result_json ? JSON.parse(row.result_json) : null,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function claimNextJob() {
  const claim = database.transaction(() => {
    const now = new Date().toISOString();
    const row = database.prepare(`
      SELECT id FROM jobs
      WHERE status = 'queued' AND run_after <= ?
      ORDER BY created_at ASC
      LIMIT 1
    `).get(now);
    if (!row) return null;
    const result = database.prepare(`
      UPDATE jobs
      SET status = 'running', locked_at = ?, attempts = attempts + 1, updated_at = ?
      WHERE id = ? AND status = 'queued'
    `).run(now, now, row.id);
    return result.changes ? getJob(row.id) : null;
  });
  return claim();
}

export function completeJob(id, result) {
  const now = new Date().toISOString();
  database.prepare(`
    UPDATE jobs
    SET status = 'completed', result_json = ?, error = NULL, locked_at = NULL, updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(result || {}), now, id);
}

export function failJob(id, error) {
  const job = getJob(id);
  if (!job) return;
  const retry = job.attempts < job.maxAttempts;
  const delayMs = Math.min(60_000, 2 ** job.attempts * 1000);
  const now = new Date();
  database.prepare(`
    UPDATE jobs
    SET status = ?, error = ?, locked_at = NULL, run_after = ?, updated_at = ?
    WHERE id = ?
  `).run(
    retry ? "queued" : "failed",
    String(error?.message || error).slice(0, 1000),
    new Date(now.getTime() + delayMs).toISOString(),
    now.toISOString(),
    id
  );
}

export function recoverStaleJobs(maxAgeMs = 10 * 60 * 1000) {
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  return database.prepare(`
    UPDATE jobs
    SET status = 'queued', locked_at = NULL, updated_at = ?
    WHERE status = 'running' AND locked_at < ?
  `).run(new Date().toISOString(), cutoff).changes;
}

export function retryJob(id, ownerId) {
  const job = getJob(id, ownerId);
  if (!job || job.status !== "failed") return null;
  const now = new Date().toISOString();
  database.prepare(`
    UPDATE jobs
    SET status = 'queued', attempts = 0, error = NULL, run_after = ?, updated_at = ?
    WHERE id = ? AND owner_id = ?
  `).run(now, now, id, ownerId);
  return getJob(id, ownerId);
}
