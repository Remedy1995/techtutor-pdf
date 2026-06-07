import test from "node:test";
import assert from "node:assert/strict";
import {
  answerFromCourse,
  chunkText,
  generateCourse,
  normalizeText
} from "../lib/content.mjs";

const source = `
Subnetting divides one network into smaller logical networks. CIDR notation identifies
the network prefix length. A /24 contains 256 total IPv4 addresses.

Authentication proves identity. Authorization determines which resources an
authenticated user may access. Accounting records activity for auditing.

Incident response includes preparation, identification, containment, eradication,
recovery, and lessons learned.
`;

test("normalizes and chunks source text", () => {
  const normalized = normalizeText(source);
  assert.ok(normalized.includes("Subnetting"));
  assert.ok(chunkText(normalized, 120).length >= 2);
});

test("generates grounded lessons and quizzes", () => {
  const course = generateCourse({ sourceName: "security-notes.txt", text: source });
  assert.equal(course.title, "security-notes");
  assert.ok(course.lessons.length >= 1);
  assert.ok(course.lessons[0].sourceExcerpt.length > 0);
  assert.equal(course.lessons[0].quiz.length, 2);
});

test("retrieves a relevant citation when answering", () => {
  const course = {
    id: "course-1",
    ...generateCourse({ sourceName: "security-notes.txt", text: source })
  };
  const result = answerFromCourse({
    course,
    lessonId: course.lessons[0].id,
    question: "Explain subnetting simpler"
  });
  assert.match(result.answer, /simpler version/i);
  assert.ok(result.citations.length >= 1);
});
