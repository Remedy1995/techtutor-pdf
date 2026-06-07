import test from "node:test";
import assert from "node:assert/strict";
import { generateCourse } from "../lib/content.mjs";
import {
  answerWithOpenAI,
  generateCourseWithOpenAI,
  getAiConfig
} from "../lib/openai.mjs";

function mockFetch(payload) {
  return async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.equal(body.text.format.type, "json_schema");
    return {
      ok: true,
      async json() {
        return {
          output: [{
            content: [{
              type: "output_text",
              text: JSON.stringify(payload)
            }]
          }]
        };
      }
    };
  };
}

test("AI configuration is disabled without a key", () => {
  assert.deepEqual(getAiConfig({}), {
    enabled: false,
    apiKey: "",
    model: "gpt-5.4-mini"
  });
});

test("maps structured AI course output back to grounded source chunks", async () => {
  const draftCourse = generateCourse({
    sourceName: "networking.txt",
    text: "Subnetting divides a network into smaller logical networks. CIDR notation identifies the prefix length. Authentication proves identity. Authorization determines access."
  });

  const course = await generateCourseWithOpenAI({
    sourceName: "networking.txt",
    draftCourse,
    config: { enabled: true, apiKey: "test", model: "test-model" },
    fetchImpl: mockFetch({
      title: "Networking Foundations",
      lessons: [{
        sourceIndex: 0,
        title: "Subnetting and Access",
        summary: "Understand network division and identity controls.",
        explanation: "Subnetting organizes networks while access controls protect resources.",
        narration: "Subnetting divides one network into smaller logical networks. Authentication proves identity.",
        slides: [{
          title: "Subnetting",
          body: "Divide a network into smaller networks.",
          emphasis: ["subnetting"]
        }, {
          title: "Source idea",
          body: "CIDR identifies the prefix length.",
          emphasis: ["CIDR"]
        }, {
          title: "Apply it",
          body: "Choose a prefix for the required network size.",
          emphasis: ["prefix"]
        }],
        keywords: ["subnetting", "CIDR", "authentication"],
        quiz: [{
          question: "What does authentication prove?",
          options: ["Identity", "Bandwidth", "Availability"],
          answer: 0,
          explanation: "The source states that authentication proves identity."
        }, {
          question: "What does CIDR identify?",
          options: ["A password", "The prefix length", "A user role"],
          answer: 1,
          explanation: "CIDR notation identifies the prefix length."
        }]
      }]
    })
  });

  assert.equal(course.generation.provider, "openai");
  assert.equal(course.lessons[0].sourceChunk, draftCourse.lessons[0].sourceChunk);
  assert.equal(course.lessons[0].title, "Subnetting and Access");
});

test("returns only allowed grounded lesson ids from AI answers", async () => {
  const lessons = [{
    id: "lesson-1",
    title: "Subnetting",
    sourceChunk: "Subnetting divides a network.",
    sourceExcerpt: "Subnetting divides a network."
  }];
  const result = await answerWithOpenAI({
    question: "Explain subnetting",
    activeLessonId: "lesson-1",
    retrievedLessons: lessons,
    config: { enabled: true, apiKey: "test", model: "test-model" },
    fetchImpl: mockFetch({
      answer: "Subnetting divides one network into smaller networks.",
      usedLessonIds: ["lesson-1", "invented-lesson"]
    })
  });

  assert.deepEqual(result.usedLessonIds, ["lesson-1"]);
});
