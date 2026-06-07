import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "../lib/database.mjs";
import { enqueueJob, getJob } from "../lib/jobs.mjs";
import { objectStorage } from "../lib/storage.mjs";
import { getCourse, saveCourse } from "../lib/store.mjs";
import { runWorkerOnce } from "../lib/worker.mjs";

test("worker turns a stored source into a completed owned course", async (context) => {
  const userId = randomUUID();
  const courseId = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userId, `${userId}@example.com`, "test", now);
  context.after(() => database.prepare("DELETE FROM users WHERE id = ?").run(userId));

  const sourceKey = `sources/${userId}/${courseId}/original.txt`;
  await objectStorage.put(
    sourceKey,
    Buffer.from("Subnetting divides networks into smaller logical networks. CIDR identifies the prefix length. Authentication proves identity. Authorization controls access. Incident response includes preparation, containment, recovery, and lessons learned.")
  );
  await saveCourse({
    id: courseId,
    title: "Queued Course",
    sourceName: "notes.txt",
    createdAt: now,
    status: "queued",
    lessons: []
  }, userId);
  const job = enqueueJob({
    ownerId: userId,
    type: "course.generate",
    payload: { courseId, sourceKey, sourceName: "notes.txt", sourceType: "text" }
  });

  assert.equal(await runWorkerOnce(), true);
  assert.equal(getJob(job.id).status, "completed");
  const course = await getCourse(courseId, userId);
  assert.equal(course.status, "completed");
  assert.ok(course.lessons.length >= 1);
});
