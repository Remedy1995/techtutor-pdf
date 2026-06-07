import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "../lib/database.mjs";
import {
  deleteUserRecord,
  exportAccountData,
  getCourse,
  getCourseProgress,
  listCourses,
  listCourseStorageKeys,
  saveCourse,
  saveLessonProgress
} from "../lib/store.mjs";

test("stores owned courses and isolates them between users", async (context) => {
  const userA = randomUUID();
  const userB = randomUUID();
  const courseId = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userA, `${userA}@example.com`, "test", now);
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userB, `${userB}@example.com`, "test", now);
  context.after(() => {
    database.prepare("DELETE FROM users WHERE id IN (?, ?)").run(userA, userB);
  });

  const course = {
    id: courseId,
    title: "Owned Course",
    sourceName: "notes.txt",
    createdAt: now,
    lessons: [{ id: "lesson-1", title: "Lesson", mastery: 0 }]
  };
  await saveCourse(course, userA);

  assert.equal((await getCourse(courseId, userA)).title, "Owned Course");
  assert.equal(await getCourse(courseId, userB), null);
  assert.equal(listCourses(userA).length, 1);
});

test("persists lesson progress and quiz answers", async (context) => {
  const userId = randomUUID();
  const courseId = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userId, `${userId}@example.com`, "test", now);
  context.after(() => {
    database.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });
  await saveCourse({
    id: courseId,
    title: "Progress Course",
    sourceName: "notes.txt",
    createdAt: now,
    lessons: [{ id: "lesson-1", title: "Lesson", mastery: 0 }]
  }, userId);

  saveLessonProgress(userId, courseId, "lesson-1", {
    progress: 42,
    mastery: 67,
    quizAnswers: { 0: 1 }
  });
  const [progress] = getCourseProgress(userId, courseId);
  assert.equal(progress.progress, 42);
  assert.equal(progress.mastery, 67);
  assert.deepEqual(progress.quizAnswers, { 0: 1 });
});

test("exports account data and removes user-owned records", async () => {
  const userId = randomUUID();
  const courseId = randomUUID();
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userId, `${userId}@example.com`, "test", now);
  await saveCourse({
    id: courseId,
    title: "Export Course",
    sourceName: "guide.pdf",
    sourceKey: `sources/${userId}/${courseId}/guide.pdf`,
    createdAt: now,
    lessons: [{ id: "lesson-1", title: "Lesson", mastery: 0 }]
  }, userId);
  saveLessonProgress(userId, courseId, "lesson-1", {
    progress: 80,
    mastery: 75,
    quizAnswers: { 0: 2 }
  });

  const exported = exportAccountData(userId);
  assert.equal(exported.account.id, userId);
  assert.equal(exported.courses[0].title, "Export Course");
  assert.equal(exported.progress[0].mastery, 75);
  assert.deepEqual(listCourseStorageKeys(userId), [{
    courseId,
    sourceKey: `sources/${userId}/${courseId}/guide.pdf`
  }]);

  assert.equal(deleteUserRecord(userId), true);
  assert.equal(exportAccountData(userId), null);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM courses WHERE owner_id = ?")
    .get(userId).count, 0);
});
