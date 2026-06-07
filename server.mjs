import "dotenv/config";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import {
  authenticateUser,
  authMiddleware,
  clearSessionCookie,
  createAccountToken,
  createSession,
  createUser,
  deleteSession,
  getUserByEmail,
  requireAuth,
  requireVerified,
  resetUserPassword,
  sessionCookie,
  verifyUserEmail
} from "./lib/auth.mjs";
import {
  analyticsSummary,
  getPrivacyPreferences,
  savePrivacyPreferences,
  trackEvent
} from "./lib/analytics.mjs";
import {
  sendPasswordResetEmail,
  sendVerificationEmail
} from "./lib/email.mjs";
import { database } from "./lib/database.mjs";
import { metricsSnapshot, requestLogger } from "./lib/observability.mjs";
import {
  assertUsageAvailable,
  billingConfigured,
  constructStripeEvent,
  createCheckoutSession,
  createPortalSession,
  entitlementSummary,
  handleStripeEvent,
  incrementUsage
} from "./lib/billing.mjs";
import { publicLegalConfig } from "./lib/config.mjs";
import {
  answerFromCourse,
  normalizeText,
  retrieveLessons
} from "./lib/content.mjs";
import {
  answerWithOpenAI,
  getAiConfig
} from "./lib/openai.mjs";
import {
  generateNarrationAudio,
  getSpeechConfig,
  readCachedNarration
} from "./lib/audio.mjs";
import { enqueueJob, getJob, retryJob } from "./lib/jobs.mjs";
import { objectStorage } from "./lib/storage.mjs";
import { startWorker } from "./lib/worker.mjs";
import {
  getCourse,
  getCourseProgress,
  deleteUserRecord,
  exportAccountData,
  listCourses,
  listCourseStorageKeys,
  saveCourse,
  saveLessonProgress,
  updateCourseStatus
} from "./lib/store.mjs";

const app = express();
const port = Number(process.env.PORT || 4173);
const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const allowed = new Set([
      "application/pdf",
      "text/plain",
      "text/markdown",
      "application/octet-stream"
    ]);
    callback(allowed.has(file.mimetype) ? null : new Error("Only PDF, TXT, and MD files are supported."), allowed.has(file.mimetype));
  }
});

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "same-origin" }
}));
app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  limit: 90,
  standardHeaders: "draft-8",
  legacyHeaders: false
}));
app.use(requestLogger);
app.post(
  "/api/billing/webhook",
  express.raw({ type: "application/json" }),
  (request, response) => {
    try {
      const event = constructStripeEvent(
        request.body,
        request.headers["stripe-signature"]
      );
      handleStripeEvent(event);
      response.json({ received: true });
    } catch (error) {
      response.status(400).json({ error: `Webhook error: ${error.message}` });
    }
  }
);
app.use(express.json({ limit: "2mb" }));
app.use(authMiddleware);
app.use(express.static(rootDirectory));

app.get("/api/health", (_request, response) => {
  const ai = getAiConfig();
  response.json({
    ok: true,
    service: "techtutor-pdf",
    ai: { enabled: ai.enabled, model: ai.model },
    speech: {
      enabled: getSpeechConfig().enabled,
      model: getSpeechConfig().model
    },
    billing: { enabled: billingConfigured() }
  });
});

app.get("/api/public-config", (_request, response) => {
  response.json({ legal: publicLegalConfig() });
});

app.get("/api/ready", async (_request, response) => {
  try {
    database.prepare("SELECT 1").get();
    const key = "health/readiness.txt";
    await objectStorage.put(key, Buffer.from("ok"), "text/plain");
    const stored = await objectStorage.get(key);
    if (stored?.toString("utf8") !== "ok") throw new Error("Storage read failed.");
    response.json({ ready: true, database: "ok", storage: objectStorage.type });
  } catch (error) {
    response.status(503).json({ ready: false, error: error.message });
  }
});

app.get("/api/metrics", (request, response) => {
  const secret = process.env.OBSERVABILITY_SECRET;
  if (!secret || request.headers.authorization !== `Bearer ${secret}`) {
    return response.status(404).json({ error: "Not found." });
  }
  response.json({
    http: metricsSnapshot(),
    events: analyticsSummary()
  });
});

app.post("/api/auth/register", authLimiter, async (request, response, next) => {
  try {
    const user = await createUser(request.body?.email, request.body?.password);
    const verification = createAccountToken(user.id, "verify-email", 24 * 60 * 60 * 1000);
    const delivery = await sendVerificationEmail(user, verification.token);
    const session = createSession(user.id);
    trackEvent("account_registered", user.id);
    response
      .status(201)
      .set("Set-Cookie", sessionCookie(session.token, session.expiresAt))
      .json({
        user: { ...user, emailVerifiedAt: null },
        verificationDelivery: delivery.delivered ? "smtp" : "outbox"
      });
  } catch (error) {
    if (
      error.message.includes("valid email") ||
      error.message.includes("Password") ||
      error.message.includes("already exists")
    ) {
      return response.status(400).json({ error: error.message });
    }
    next(error);
  }
});

app.post("/api/auth/login", authLimiter, async (request, response, next) => {
  try {
    const user = await authenticateUser(request.body?.email, request.body?.password);
    if (!user) return response.status(401).json({ error: "Invalid email or password." });
    const session = createSession(user.id);
    trackEvent("login_succeeded", user.id);
    response
      .set("Set-Cookie", sessionCookie(session.token, session.expiresAt))
      .json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (request, response) => {
  deleteSession(request.sessionToken);
  response.set("Set-Cookie", clearSessionCookie()).status(204).end();
});

app.get("/api/auth/me", (request, response) => {
  response.json({
    user: request.user || null,
    entitlements: request.user ? entitlementSummary(request.user.id) : null
  });
});

app.get("/api/billing/summary", requireAuth, (request, response) => {
  response.json({
    configured: billingConfigured(),
    entitlements: entitlementSummary(request.user.id)
  });
});

app.get("/api/account/export", requireAuth, (request, response) => {
  const data = exportAccountData(request.user.id);
  response
    .set("Content-Disposition", `attachment; filename="techtutor-export-${request.user.id}.json"`)
    .json(data);
});

app.get("/api/account/privacy", requireAuth, (request, response) => {
  response.json({ preferences: getPrivacyPreferences(request.user.id) });
});

app.put("/api/account/privacy", requireAuth, (request, response) => {
  response.json({
    preferences: savePrivacyPreferences(request.user.id, {
      analyticsEnabled: request.body?.analyticsEnabled === true
    })
  });
});

app.delete("/api/account", requireAuth, async (request, response, next) => {
  try {
    if (request.body?.confirmation !== "DELETE") {
      return response.status(400).json({ error: "Type DELETE to confirm account deletion." });
    }
    const subscription = entitlementSummary(request.user.id).subscription;
    if (["active", "trialing", "past_due"].includes(subscription.status)) {
      return response.status(409).json({
        error: "Cancel your active subscription in the billing portal before deleting your account."
      });
    }
    const storage = listCourseStorageKeys(request.user.id);
    for (const item of storage) {
      if (item.sourceKey) {
        await objectStorage.deletePrefix(item.sourceKey);
      }
      await objectStorage.deletePrefix(`media/${item.courseId}`);
    }
    deleteSession(request.sessionToken);
    deleteUserRecord(request.user.id);
    response.set("Set-Cookie", clearSessionCookie()).status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post("/api/billing/checkout", requireVerified, async (request, response, next) => {
  try {
    const session = await createCheckoutSession(request.user);
    response.json({ url: session.url });
  } catch (error) {
    if (error.message.includes("not configured")) {
      return response.status(409).json({ error: error.message });
    }
    next(error);
  }
});

app.post("/api/billing/portal", requireAuth, async (request, response, next) => {
  try {
    const session = await createPortalSession(request.user.id);
    response.json({ url: session.url });
  } catch (error) {
    if (
      error.message.includes("not configured") ||
      error.message.includes("No billing account")
    ) {
      return response.status(409).json({ error: error.message });
    }
    next(error);
  }
});

app.post("/api/auth/resend-verification", authLimiter, requireAuth, async (request, response, next) => {
  try {
    if (request.user.emailVerifiedAt) return response.json({ sent: false, alreadyVerified: true });
    const verification = createAccountToken(
      request.user.id,
      "verify-email",
      24 * 60 * 60 * 1000
    );
    const delivery = await sendVerificationEmail(request.user, verification.token);
    response.json({ sent: true, delivery: delivery.delivered ? "smtp" : "outbox" });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/verify", authLimiter, (request, response) => {
  const result = verifyUserEmail(request.body?.token);
  if (!result) return response.status(400).json({ error: "Verification link is invalid or expired." });
  trackEvent("account_verified", result.userId);
  response.json({ verifiedAt: result.verifiedAt });
});

app.post("/api/auth/forgot-password", authLimiter, async (request, response, next) => {
  try {
    const user = getUserByEmail(request.body?.email);
    if (user) {
      const reset = createAccountToken(user.id, "reset-password", 30 * 60 * 1000);
      await sendPasswordResetEmail(user, reset.token);
    }
    response.json({ sent: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/reset-password", authLimiter, async (request, response, next) => {
  try {
    const reset = await resetUserPassword(request.body?.token, request.body?.password);
    if (!reset) return response.status(400).json({ error: "Reset link is invalid or expired." });
    response.set("Set-Cookie", clearSessionCookie()).json({ reset: true });
  } catch (error) {
    if (error.message.includes("Password")) {
      return response.status(400).json({ error: error.message });
    }
    next(error);
  }
});

app.get("/api/courses", requireAuth, (request, response) => {
  response.json({ courses: listCourses(request.user.id) });
});

app.post("/api/courses", requireVerified, upload.single("file"), async (request, response, next) => {
  try {
    assertUsageAvailable(request.user.id, "course_created");
    const pastedText = normalizeText(request.body?.text);
    let sourceName = request.body?.sourceName || "Technical Course";
    let sourceBuffer;
    let sourceType;
    let contentType;

    if (request.file) {
      sourceName = request.file.originalname;
      sourceBuffer = request.file.buffer;
      sourceType = request.file.mimetype === "application/pdf" ? "pdf" : "text";
      contentType = request.file.mimetype;
    } else {
      sourceBuffer = Buffer.from(pastedText, "utf8");
      sourceType = "text";
      contentType = "text/plain";
    }

    if (!request.file && pastedText.length < 80) {
      return response.status(400).json({
        error: "Add at least a short paragraph of readable source material."
      });
    }

    const courseId = randomUUID();
    const sourceKey = `sources/${request.user.id}/${courseId}/original.${sourceType === "pdf" ? "pdf" : "txt"}`;
    await objectStorage.put(sourceKey, sourceBuffer, contentType);
    const now = new Date().toISOString();
    const course = {
      id: courseId,
      title: sourceName.replace(/\.[^.]+$/, "") || "Technical Course",
      sourceName,
      createdAt: now,
      characterCount: sourceType === "text" ? pastedText.length : 0,
      generation: { provider: "pending", model: getAiConfig().model },
      status: "queued",
      error: null,
      sourceKey,
      lessons: []
    };
    await saveCourse(course, request.user.id);
    const job = enqueueJob({
      ownerId: request.user.id,
      type: "course.generate",
      payload: { courseId, sourceKey, sourceName, sourceType }
    });
    course.jobId = job.id;
    await saveCourse(course, request.user.id);
    incrementUsage(request.user.id, "course_created");
    trackEvent("course_queued", request.user.id, { courseId });
    response.status(202).json({ course, job });
  } catch (error) {
    next(error);
  }
});

app.get("/api/jobs/:jobId", requireAuth, (request, response) => {
  const job = getJob(request.params.jobId, request.user.id);
  if (!job) return response.status(404).json({ error: "Job not found." });
  const progress = job.status === "completed"
    ? 100
    : job.status === "running"
      ? 55
      : job.status === "failed"
        ? 100
        : 15;
  response.json({ job: { ...job, progress } });
});

app.post("/api/jobs/:jobId/retry", requireAuth, async (request, response) => {
  const job = retryJob(request.params.jobId, request.user.id);
  if (!job) return response.status(409).json({ error: "Only failed jobs can be retried." });
  if (job.payload.courseId) {
    await updateCourseStatus(request.user.id, job.payload.courseId, "queued");
  }
  response.json({ job });
});

app.get("/api/courses/:courseId", requireAuth, async (request, response, next) => {
  try {
    const course = await getCourse(request.params.courseId, request.user.id);
    if (!course) return response.status(404).json({ error: "Course not found." });
    response.json({
      course,
      progress: getCourseProgress(request.user.id, course.id)
    });
  } catch (error) {
    next(error);
  }
});

app.put("/api/courses/:courseId/lessons/:lessonId/progress", requireAuth, async (request, response, next) => {
  try {
    const course = await getCourse(request.params.courseId, request.user.id);
    if (!course) return response.status(404).json({ error: "Course not found." });
    if (!course.lessons.some((lesson) => lesson.id === request.params.lessonId)) {
      return response.status(404).json({ error: "Lesson not found." });
    }
    response.json({
      progress: saveLessonProgress(
        request.user.id,
        course.id,
        request.params.lessonId,
        request.body || {}
      )
    });
    trackEvent("lesson_progressed", request.user.id, {
      courseId: course.id,
      lessonId: request.params.lessonId,
      progress: Number(request.body?.progress) || 0
    });
    if (Object.keys(request.body?.quizAnswers || {}).length) {
      trackEvent("quiz_answered", request.user.id, {
        courseId: course.id,
        lessonId: request.params.lessonId
      });
    }
  } catch (error) {
    next(error);
  }
});

app.post("/api/courses/:courseId/questions", requireAuth, async (request, response, next) => {
  try {
    assertUsageAvailable(request.user.id, "tutor_question");
    const course = await getCourse(request.params.courseId, request.user.id);
    if (!course) return response.status(404).json({ error: "Course not found." });

    const question = normalizeText(request.body?.question);
    if (!question) return response.status(400).json({ error: "Question is required." });

    const retrievedLessons = retrieveLessons(course, question);
    trackEvent("tutor_question", request.user.id, {
      courseId: course.id,
      lessonId: request.body?.lessonId || null
    });
    incrementUsage(request.user.id, "tutor_question");
    const ai = getAiConfig();

    if (ai.enabled) {
      try {
        const aiResult = await answerWithOpenAI({
          question,
          activeLessonId: request.body?.lessonId,
          retrievedLessons,
          config: ai
        });
        const usedIds = new Set(aiResult.usedLessonIds);
        const citedLessons = retrievedLessons.filter((lesson) => usedIds.has(lesson.id));
        return response.json({
          answer: aiResult.answer,
          generation: aiResult.generation,
          citations: (citedLessons.length ? citedLessons : retrievedLessons.slice(0, 1))
            .map((lesson) => ({
              lessonId: lesson.id,
              lessonTitle: lesson.title,
              excerpt: lesson.sourceExcerpt
            }))
        });
      } catch (error) {
        console.error("AI tutor answer failed; using deterministic fallback.", error);
      }
    }

    response.json({
      ...answerFromCourse({
      course,
      lessonId: request.body?.lessonId,
      question
      }),
      generation: { provider: "deterministic", model: null }
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/courses/:courseId/lessons/:lessonId/narration", requireAuth, async (request, response, next) => {
  try {
    const course = await getCourse(request.params.courseId, request.user.id);
    if (!course) return response.status(404).json({ error: "Course not found." });
    const lesson = course.lessons.find((item) => item.id === request.params.lessonId);
    if (!lesson) return response.status(404).json({ error: "Lesson not found." });

    const audio = await readCachedNarration(course.id, lesson.id);
    if (!audio) return response.status(404).json({ error: "Narration has not been generated." });
    response.type("audio/mpeg").set("Cache-Control", "public, max-age=31536000, immutable").send(audio);
  } catch (error) {
    next(error);
  }
});

app.post("/api/courses/:courseId/lessons/:lessonId/narration", requireAuth, async (request, response, next) => {
  try {
    const course = await getCourse(request.params.courseId, request.user.id);
    if (!course) return response.status(404).json({ error: "Course not found." });
    const lesson = course.lessons.find((item) => item.id === request.params.lessonId);
    if (!lesson) return response.status(404).json({ error: "Lesson not found." });

    const result = await generateNarrationAudio({ courseId: course.id, lesson });
    if (!result) {
      return response.status(409).json({
        error: "Cloud narration is not configured.",
        browserSpeechAvailable: true
      });
    }
    response.status(result.cached ? 200 : 201).json({
      audioUrl: `/api/courses/${course.id}/lessons/${lesson.id}/narration`,
      cached: result.cached,
      model: getSpeechConfig().model
    });
  } catch (error) {
    next(error);
  }
});

app.use((error, request, response, _next) => {
  console.error(JSON.stringify({
    level: "error",
    event: "unhandled_error",
    requestId: request.id,
    message: error.message,
    stack: process.env.NODE_ENV === "production" ? undefined : error.stack
  }));
  const isUploadError =
    error instanceof multer.MulterError ||
    error.message?.startsWith("Only PDF");
  const status = isUploadError ? 400 : 500;
  if (error.code === "PLAN_LIMIT_REACHED") {
    return response.status(402).json({
      error: error.message,
      code: error.code,
      entitlements: error.entitlements
    });
  }
  response.status(status).json({ error: error.message || "Unexpected server error." });
});

app.listen(port, () => {
  console.log(`TechTutor PDF running at http://localhost:${port}`);
});

if (process.env.DISABLE_INLINE_WORKER !== "true") {
  startWorker({ pollMs: Number(process.env.WORKER_POLL_MS || 750) });
}
