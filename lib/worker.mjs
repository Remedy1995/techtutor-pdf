import { extractPdfText } from "./pdf.mjs";
import { generateCourse, normalizeText } from "./content.mjs";
import { generateCourseWithOpenAI, getAiConfig } from "./openai.mjs";
import {
  claimNextJob,
  completeJob,
  failJob,
  getJob,
  recoverStaleJobs
} from "./jobs.mjs";
import { objectStorage } from "./storage.mjs";
import { getCourse, saveCourse, updateCourseStatus } from "./store.mjs";
import { trackEvent } from "./analytics.mjs";

async function processCourseGeneration(job) {
  const { courseId, sourceKey, sourceName, sourceType } = job.payload;
  const placeholder = await getCourse(courseId, job.ownerId);
  if (!placeholder) throw new Error("Queued course no longer exists.");
  const source = await objectStorage.get(sourceKey);
  if (!source) throw new Error("Stored course source could not be found.");

  const text = sourceType === "pdf"
    ? normalizeText(await extractPdfText(source))
    : normalizeText(source.toString("utf8"));
  if (text.length < 80) throw new Error("The source did not contain enough readable text.");

  const draftCourse = generateCourse({ sourceName, text });
  let generatedCourse = draftCourse;
  let aiWarning = null;
  const ai = getAiConfig();
  if (ai.enabled) {
    try {
      generatedCourse = await generateCourseWithOpenAI({
        sourceName,
        draftCourse,
        config: ai
      });
    } catch (error) {
      aiWarning = error.message;
    }
  }

  const course = {
    ...generatedCourse,
    id: courseId,
    status: "completed",
    error: null,
    sourceKey,
    jobId: placeholder.jobId || job.id
  };
  await saveCourse(course, job.ownerId);
  trackEvent("course_completed", job.ownerId, { courseId });
  return { courseId, aiWarning };
}

export async function processJob(job) {
  if (job.type === "course.generate") return processCourseGeneration(job);
  throw new Error(`Unknown job type: ${job.type}`);
}

export async function runWorkerOnce() {
  const job = claimNextJob();
  if (!job) return false;
  try {
    const result = await processJob(job);
    completeJob(job.id, result);
  } catch (error) {
    failJob(job.id, error);
    const current = getJob(job.id);
    if (current?.status === "failed" && job.payload.courseId) {
      await updateCourseStatus(job.ownerId, job.payload.courseId, "failed", current.error);
    }
  }
  return true;
}

export function startWorker({ pollMs = 750 } = {}) {
  recoverStaleJobs();
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      while (await runWorkerOnce()) {
        // Drain queued work before sleeping.
      }
    } catch (error) {
      console.error("Worker loop error", error);
    } finally {
      running = false;
    }
  };
  tick();
  const timer = setInterval(tick, pollMs);
  return () => clearInterval(timer);
}
