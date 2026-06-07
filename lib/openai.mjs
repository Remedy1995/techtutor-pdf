const DEFAULT_MODEL = "gpt-5.4-mini";
const API_URL = "https://api.openai.com/v1/responses";

const courseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "lessons"],
  properties: {
    title: { type: "string" },
    lessons: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "sourceIndex",
          "title",
          "summary",
          "explanation",
          "narration",
          "slides",
          "keywords",
          "quiz"
        ],
        properties: {
          sourceIndex: { type: "integer", minimum: 0, maximum: 7 },
          title: { type: "string" },
          summary: { type: "string" },
          explanation: { type: "string" },
          narration: { type: "string" },
          slides: {
            type: "array",
            minItems: 3,
            maxItems: 6,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["title", "body", "emphasis"],
              properties: {
                title: { type: "string" },
                body: { type: "string" },
                emphasis: {
                  type: "array",
                  minItems: 1,
                  maxItems: 4,
                  items: { type: "string" }
                }
              }
            }
          },
          keywords: {
            type: "array",
            minItems: 3,
            maxItems: 6,
            items: { type: "string" }
          },
          quiz: {
            type: "array",
            minItems: 2,
            maxItems: 3,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["question", "options", "answer", "explanation"],
              properties: {
                question: { type: "string" },
                options: {
                  type: "array",
                  minItems: 3,
                  maxItems: 4,
                  items: { type: "string" }
                },
                answer: { type: "integer", minimum: 0, maximum: 3 },
                explanation: { type: "string" }
              }
            }
          }
        }
      }
    }
  }
};

const answerSchema = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "usedLessonIds"],
  properties: {
    answer: { type: "string" },
    usedLessonIds: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: { type: "string" }
    }
  }
};

export function getAiConfig(environment = process.env) {
  return {
    enabled: Boolean(environment.OPENAI_API_KEY),
    apiKey: environment.OPENAI_API_KEY || "",
    model: environment.OPENAI_MODEL || DEFAULT_MODEL
  };
}

function extractOutputText(payload) {
  if (payload.output_text) return payload.output_text;

  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) return content.text;
    }
  }
  throw new Error("OpenAI returned no text output.");
}

function parseJsonOutput(payload) {
  const text = extractOutputText(payload).trim();
  const unfenced = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "");
  return JSON.parse(unfenced);
}

async function createStructuredResponse({
  apiKey,
  model,
  instructions,
  input,
  schema,
  schemaName,
  maxOutputTokens,
  fetchImpl = fetch
}) {
  const response = await fetchImpl(API_URL, {
    method: "POST",
    signal: AbortSignal.timeout(60_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      instructions,
      input,
      max_output_tokens: maxOutputTokens,
      text: {
        format: {
          type: "json_schema",
          name: schemaName,
          strict: true,
          schema
        }
      }
    })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error?.message || `OpenAI request failed (${response.status}).`);
  }
  return parseJsonOutput(payload);
}

export async function generateCourseWithOpenAI({
  sourceName,
  draftCourse,
  config = getAiConfig(),
  fetchImpl = fetch
}) {
  if (!config.enabled) return null;

  const sources = draftCourse.lessons.map((lesson) => ({
    sourceIndex: lesson.index,
    source: lesson.sourceChunk
  }));

  const result = await createStructuredResponse({
    ...config,
    fetchImpl,
    schema: courseSchema,
    schemaName: "technical_course",
    maxOutputTokens: 12000,
    instructions: [
      "You are an expert technical educator.",
      "Transform the supplied source chunks into concise lessons for a video tutor.",
      "Use only facts present in the supplied source.",
      "Do not invent certifications, commands, statistics, or technical claims.",
      "Each lesson must map to exactly one sourceIndex.",
      "Explanations should teach with plain language and one practical technical scenario.",
      "Narration must be a natural spoken script under 900 words.",
      "Slides must progress from concept, to source idea, to application, to mastery check.",
      "Quiz answer indexes must point to an existing option."
    ].join(" "),
    input: JSON.stringify({ sourceName, sources })
  });

  return {
    ...draftCourse,
    title: result.title || draftCourse.title,
    generation: { provider: "openai", model: config.model },
    lessons: result.lessons.map((lesson, index) => {
      const sourceLesson =
        draftCourse.lessons[lesson.sourceIndex] ||
        draftCourse.lessons[index] ||
        draftCourse.lessons[0];
      return {
        ...sourceLesson,
        id: `lesson-${index + 1}`,
        index,
        title: lesson.title,
        summary: lesson.summary,
        explanation: lesson.explanation,
        narration: lesson.narration,
        duration: Math.max(45, Math.round(lesson.narration.split(/\s+/).length / 2.35)),
        slides: lesson.slides,
        keywords: lesson.keywords,
        quiz: lesson.quiz.map((question) => ({
          ...question,
          answer:
            question.answer >= 0 && question.answer < question.options.length
              ? question.answer
              : 0
        }))
      };
    })
  };
}

export async function answerWithOpenAI({
  question,
  activeLessonId,
  retrievedLessons,
  config = getAiConfig(),
  fetchImpl = fetch
}) {
  if (!config.enabled) return null;

  const context = retrievedLessons.map((lesson) => ({
    lessonId: lesson.id,
    title: lesson.title,
    source: lesson.sourceChunk
  }));

  const result = await createStructuredResponse({
    ...config,
    fetchImpl,
    schema: answerSchema,
    schemaName: "grounded_tutor_answer",
    maxOutputTokens: 1400,
    instructions: [
      "You are a patient technical tutor.",
      "Answer only from the supplied lesson sources.",
      "If the sources do not contain the answer, say that clearly.",
      "Adapt to requests for simpler language, analogies, examples, or step-by-step explanations.",
      "Do not claim that an analogy or example appears in the source.",
      "Return only lesson IDs that directly support the answer."
    ].join(" "),
    input: JSON.stringify({ question, activeLessonId, context })
  });

  const allowedIds = new Set(retrievedLessons.map((lesson) => lesson.id));
  return {
    answer: result.answer,
    usedLessonIds: result.usedLessonIds.filter((id) => allowedIds.has(id)),
    generation: { provider: "openai", model: config.model }
  };
}
