import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "../lib/database.mjs";
import {
  claimNextJob,
  completeJob,
  enqueueJob,
  failJob,
  getJob,
  retryJob
} from "../lib/jobs.mjs";

function createTestUser() {
  const id = randomUUID();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(id, `${id}@example.com`, "test", new Date().toISOString());
  return id;
}

test("claims and completes durable jobs", (context) => {
  const userId = createTestUser();
  context.after(() => database.prepare("DELETE FROM users WHERE id = ?").run(userId));
  const queued = enqueueJob({
    ownerId: userId,
    type: "test.job",
    payload: { value: 42 }
  });
  const claimed = claimNextJob();
  assert.equal(claimed.id, queued.id);
  assert.equal(claimed.status, "running");
  completeJob(claimed.id, { ok: true });
  assert.deepEqual(getJob(claimed.id, userId).result, { ok: true });
});

test("requeues failed jobs until attempts are exhausted", (context) => {
  const userId = createTestUser();
  context.after(() => database.prepare("DELETE FROM users WHERE id = ?").run(userId));
  const queued = enqueueJob({
    ownerId: userId,
    type: "test.job",
    payload: {},
    maxAttempts: 1
  });
  const claimed = claimNextJob();
  assert.equal(claimed.id, queued.id);
  failJob(claimed.id, new Error("boom"));
  assert.equal(getJob(claimed.id).status, "failed");
  assert.equal(retryJob(claimed.id, userId).status, "queued");
});
