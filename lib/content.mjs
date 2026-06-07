const STOP_WORDS = new Set([
  "about",
  "after",
  "also",
  "been",
  "before",
  "being",
  "between",
  "could",
  "each",
  "from",
  "have",
  "into",
  "more",
  "other",
  "should",
  "some",
  "such",
  "than",
  "that",
  "their",
  "there",
  "these",
  "they",
  "this",
  "through",
  "using",
  "very",
  "what",
  "when",
  "where",
  "which",
  "while",
  "with",
  "would",
  "your"
]);

export function normalizeText(text) {
  return String(text || "")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function splitSentences(text) {
  return normalizeText(text)
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 20);
}

export function keywordsFor(text, limit = 12) {
  const counts = normalizeText(text)
    .toLowerCase()
    .replace(/[^a-z0-9+#/.-\s]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[./-]+|[./-]+$/g, ""))
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word))
    .reduce((map, word) => map.set(word, (map.get(word) || 0) + 1), new Map());

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

export function chunkText(text, targetCharacters = 1800) {
  const sentences = splitSentences(text);
  if (!sentences.length) return [];

  const chunks = [];
  let current = [];
  let currentLength = 0;

  for (const sentence of sentences) {
    if (current.length && currentLength + sentence.length > targetCharacters) {
      chunks.push(current.join(" "));
      current = [];
      currentLength = 0;
    }
    current.push(sentence);
    currentLength += sentence.length + 1;
  }

  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

export function titleFromText(text, fallback) {
  const keywords = keywordsFor(text, 3);
  if (!keywords.length) return fallback;
  return keywords
    .map((word) => (word.length <= 4 && word.includes("+") ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(" & ");
}

function makeQuiz(title, sourceExcerpt) {
  const excerpt = sourceExcerpt.length > 120 ? `${sourceExcerpt.slice(0, 117)}...` : sourceExcerpt;
  return [
    {
      question: `What should a learner be able to do after studying ${title}?`,
      options: [
        "Repeat isolated terms without context",
        "Explain the idea and apply it to a technical scenario",
        "Ignore the original source"
      ],
      answer: 1,
      explanation: "Mastery requires both understanding and application."
    },
    {
      question: "Which statement is grounded in this lesson's source?",
      options: [
        excerpt,
        "The lesson has no relationship to the uploaded material.",
        "Every technical problem has the same solution."
      ],
      answer: 0,
      explanation: "The first option is taken directly from the lesson source chunk."
    }
  ];
}

function buildNarration(title, sourceExcerpt, explanation) {
  return [
    `Welcome to this lesson on ${title}.`,
    sourceExcerpt,
    explanation,
    "Pause here if you want a simpler explanation, an analogy, or a practical example.",
    "When you are ready, complete the checkpoint quiz to test your understanding."
  ].join(" ");
}

function buildSlides(title, summary, sourceExcerpt, keywords) {
  return [
    {
      title,
      body: summary,
      emphasis: keywords.slice(0, 3)
    },
    {
      title: "Source idea",
      body: sourceExcerpt,
      emphasis: keywords.slice(0, 3)
    },
    {
      title: "Apply it",
      body: `Connect ${title.toLowerCase()} to a real technical decision, then explain why the result matters.`,
      emphasis: keywords.slice(1, 4)
    },
    {
      title: "Check mastery",
      body: "Summarize the concept in your own words before taking the checkpoint quiz.",
      emphasis: ["explain", "apply", "verify"]
    }
  ];
}

export function generateCourse({ sourceName, text }) {
  const normalized = normalizeText(text);
  const rawChunks = chunkText(normalized);
  const lessonChunks = rawChunks.length > 8
    ? rawChunks.slice(0, 8)
    : rawChunks;

  if (!lessonChunks.length) {
    throw new Error("The uploaded material did not contain enough readable text.");
  }

  const lessons = lessonChunks.map((chunk, index) => {
    const title = titleFromText(chunk, `Lesson ${index + 1}`);
    const sentences = splitSentences(chunk);
    const sourceExcerpt = sentences[0] || chunk.slice(0, 220);
    const keywords = keywordsFor(chunk, 6);
    const summary = `Learn ${title.toLowerCase()} through a grounded explanation, an applied example, and a short mastery check.`;
    const explanation = `Start with the source idea: ${sourceExcerpt} Then connect it to a practical technical situation. The tutor should revisit this concept with a different analogy whenever the learner is still unsure.`;
    const narration = buildNarration(title, sourceExcerpt, explanation);

    return {
      id: `lesson-${index + 1}`,
      index,
      title,
      duration: Math.max(45, Math.round(narration.split(/\s+/).length / 2.35)),
      summary,
      explanation,
      narration,
      slides: buildSlides(title, summary, sourceExcerpt, keywords),
      sourceExcerpt,
      sourceChunk: chunk,
      keywords,
      quiz: makeQuiz(title, sourceExcerpt),
      mastery: 0
    };
  });

  return {
    title: sourceName.replace(/\.[^.]+$/, "") || "Technical Course",
    sourceName,
    characterCount: normalized.length,
    createdAt: new Date().toISOString(),
    generation: { provider: "deterministic", model: null },
    lessons
  };
}

function terms(text) {
  return new Set(keywordsFor(text, 40));
}

export function retrieveLessons(course, question, limit = 3) {
  const queryTerms = terms(question);

  return course.lessons
    .map((lesson) => {
      const lessonTerms = terms(`${lesson.title} ${lesson.sourceChunk}`);
      let score = 0;
      for (const term of queryTerms) {
        if (lessonTerms.has(term)) score += 1;
        if (lesson.title.toLowerCase().includes(term)) score += 2;
      }
      return { lesson, score };
    })
    .sort((a, b) => b.score - a.score || a.lesson.index - b.lesson.index)
    .slice(0, limit)
    .map(({ lesson }) => lesson);
}

export function answerFromCourse({ course, lessonId, question }) {
  const activeLesson = course.lessons.find((lesson) => lesson.id === lessonId);
  const retrieved = retrieveLessons(course, question);
  const primary = retrieved[0] || activeLesson || course.lessons[0];
  const lower = question.toLowerCase();

  let answer;
  if (lower.includes("simpl") || lower.includes("understand")) {
    answer = `Here is the simpler version: ${primary.title} is best understood as a process you can apply, not a definition to memorize. ${primary.sourceExcerpt}`;
  } else if (lower.includes("analog")) {
    answer = `Think of ${primary.title.toLowerCase()} like following a technical checklist: each part has a purpose, and skipping one changes the result. The source anchors that analogy with: ${primary.sourceExcerpt}`;
  } else if (lower.includes("example")) {
    answer = `A useful technical example is to imagine you are diagnosing a real system and must decide where ${primary.title.toLowerCase()} fits. Start from this source statement: ${primary.sourceExcerpt}`;
  } else {
    answer = `The most relevant lesson is ${primary.title}. The uploaded source says: ${primary.sourceExcerpt}`;
  }

  return {
    answer,
    citations: retrieved.map((lesson) => ({
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      excerpt: lesson.sourceExcerpt
    }))
  };
}
