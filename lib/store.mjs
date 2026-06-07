import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { database } from "./database.mjs";

const dataDirectory = path.resolve("data/courses");

export async function ensureDataDirectory() {
  await mkdir(dataDirectory, { recursive: true });
}

export async function saveCourse(course, ownerId = null) {
  if (ownerId) {
    const now = new Date().toISOString();
    database.prepare(`
      INSERT INTO courses (id, owner_id, title, source_name, course_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        source_name = excluded.source_name,
        course_json = excluded.course_json,
        updated_at = excluded.updated_at
    `).run(
      course.id,
      ownerId,
      course.title,
      course.sourceName,
      JSON.stringify(course),
      course.createdAt || now,
      now
    );
    return course;
  }
  await ensureDataDirectory();
  await writeFile(
    path.join(dataDirectory, `${course.id}.json`),
    JSON.stringify(course, null, 2),
    "utf8"
  );
  return course;
}

export async function getCourse(id, ownerId = null) {
  if (ownerId) {
    const existing = database.prepare("SELECT owner_id FROM courses WHERE id = ?").get(id);
    if (existing && existing.owner_id !== ownerId) return null;
  }
  const row = ownerId
    ? database.prepare("SELECT course_json FROM courses WHERE id = ? AND owner_id = ?").get(id, ownerId)
    : database.prepare("SELECT course_json FROM courses WHERE id = ?").get(id);
  if (row) return JSON.parse(row.course_json);

  try {
    const raw = await readFile(path.join(dataDirectory, `${id}.json`), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function listCourses(ownerId) {
  return database.prepare(`
    SELECT id, title, source_name, course_json, created_at, updated_at
    FROM courses
    WHERE owner_id = ?
    ORDER BY updated_at DESC
  `).all(ownerId).map((row) => {
    const course = JSON.parse(row.course_json);
    return {
      id: row.id,
      title: row.title,
      sourceName: row.source_name,
      status: course.status || "completed",
      error: course.error || null,
      jobId: course.jobId || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  });
}

export function getCourseProgress(userId, courseId) {
  return database.prepare(`
    SELECT lesson_id, progress_percent, mastery, quiz_answers_json, updated_at
    FROM lesson_progress
    WHERE user_id = ? AND course_id = ?
  `).all(userId, courseId).map((row) => ({
    lessonId: row.lesson_id,
    progress: row.progress_percent,
    mastery: row.mastery,
    quizAnswers: JSON.parse(row.quiz_answers_json),
    updatedAt: row.updated_at
  }));
}

export function saveLessonProgress(userId, courseId, lessonId, progress) {
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO lesson_progress (
      user_id, course_id, lesson_id, progress_percent, mastery, quiz_answers_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, course_id, lesson_id) DO UPDATE SET
      progress_percent = excluded.progress_percent,
      mastery = excluded.mastery,
      quiz_answers_json = excluded.quiz_answers_json,
      updated_at = excluded.updated_at
  `).run(
    userId,
    courseId,
    lessonId,
    Math.max(0, Math.min(100, Number(progress.progress) || 0)),
    Math.max(0, Math.min(100, Number(progress.mastery) || 0)),
    JSON.stringify(progress.quizAnswers || {}),
    now
  );
  return { lessonId, updatedAt: now };
}

export async function updateCourseStatus(ownerId, courseId, status, error = null) {
  const course = await getCourse(courseId, ownerId);
  if (!course) return null;
  course.status = status;
  course.error = error;
  await saveCourse(course, ownerId);
  return course;
}

export function exportAccountData(userId) {
  const user = database.prepare(`
    SELECT id, email, created_at, email_verified_at FROM users WHERE id = ?
  `).get(userId);
  if (!user) return null;
  const courses = database.prepare(`
    SELECT course_json, created_at, updated_at FROM courses
    WHERE owner_id = ? ORDER BY created_at
  `).all(userId).map((row) => ({
    ...JSON.parse(row.course_json),
    persistedAt: row.created_at,
    updatedAt: row.updated_at
  }));
  const progress = database.prepare(`
    SELECT course_id, lesson_id, progress_percent, mastery, quiz_answers_json, updated_at
    FROM lesson_progress WHERE user_id = ?
  `).all(userId).map((row) => ({
    courseId: row.course_id,
    lessonId: row.lesson_id,
    progress: row.progress_percent,
    mastery: row.mastery,
    quizAnswers: JSON.parse(row.quiz_answers_json),
    updatedAt: row.updated_at
  }));
  const subscription = database.prepare(`
    SELECT plan, status, current_period_end, cancel_at_period_end
    FROM subscriptions WHERE user_id = ?
  `).get(userId) || null;
  const usage = database.prepare(`
    SELECT metric, period_key, quantity, updated_at
    FROM usage_counters WHERE user_id = ?
  `).all(userId);
  return {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      createdAt: user.created_at,
      emailVerifiedAt: user.email_verified_at
    },
    courses,
    progress,
    subscription,
    usage
  };
}

export function listCourseStorageKeys(userId) {
  return database.prepare(`
    SELECT id, course_json FROM courses WHERE owner_id = ?
  `).all(userId).map((row) => {
    const course = JSON.parse(row.course_json);
    return { courseId: row.id, sourceKey: course.sourceKey || null };
  });
}

export function deleteUserRecord(userId) {
  return database.prepare("DELETE FROM users WHERE id = ?").run(userId).changes > 0;
}
