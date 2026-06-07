const sampleText = `CompTIA Security+ network security chapter.
Risk management identifies assets, threats, vulnerabilities, likelihood, and impact. Controls reduce risk through administrative, technical, and physical safeguards.
Subnetting divides a larger network into smaller logical networks. CIDR notation shows how many bits belong to the network portion. A /24 network has 256 addresses, while /26 creates smaller subnets with 64 addresses each.
Authentication proves identity. Authorization decides what an authenticated user can access. Accounting records what happened for auditing.
Symmetric encryption uses one shared key for encryption and decryption. Asymmetric encryption uses public and private keys for secure exchange, signatures, and identity validation.
Incident response follows preparation, identification, containment, eradication, recovery, and lessons learned.`;

const state = {
  user: null,
  entitlements: null,
  billingConfigured: false,
  authMode: "login",
  courseId: "",
  sourceName: "",
  sourceText: "",
  lessons: [],
  activeLesson: 0,
  progress: 0,
  quizAnswers: {},
  progressSaveTimer: null,
  playback: {
    audio: null,
    timer: null,
    mode: null,
    isPlaying: false,
    elapsed: 0,
    startedAt: 0,
    lessonId: null,
  },
};

const els = {
  file: document.querySelector("#sourceFile"),
  text: document.querySelector("#sourceText"),
  generate: document.querySelector("#generateBtn"),
  status: document.querySelector("#sourceStatus"),
  lessonList: document.querySelector("#lessonList"),
  lessonCount: document.querySelector("#lessonCount"),
  courseName: document.querySelector("#courseName"),
  lessonTitle: document.querySelector("#lesson-title"),
  lessonSummary: document.querySelector("#lessonSummary"),
  lessonSource: document.querySelector("#lessonSource"),
  videoTime: document.querySelector("#videoTime"),
  chips: document.querySelector("#conceptChips"),
  progress: document.querySelector("#progressSlider"),
  play: document.querySelector("#playBtn"),
  explain: document.querySelector("#explainBtn"),
  explanation: document.querySelector("#adaptiveExplanation"),
  citation: document.querySelector("#citationLabel"),
  diagram: document.querySelector("#diagramBox"),
  quizList: document.querySelector("#quizList"),
  quizScore: document.querySelector("#quizScore"),
  masteryList: document.querySelector("#masteryList"),
  masteryAverage: document.querySelector("#masteryAverage"),
  chatLog: document.querySelector("#chatLog"),
  chatForm: document.querySelector("#chatForm"),
  question: document.querySelector("#questionInput"),
  chatContext: document.querySelector("#chatContext"),
  aiStatus: document.querySelector("#aiStatus"),
  slideCount: document.querySelector("#slideCount"),
  narrationStatus: document.querySelector("#narrationStatus"),
  accountLabel: document.querySelector("#accountLabel"),
  accountBtn: document.querySelector("#accountBtn"),
  billingBtn: document.querySelector("#billingBtn"),
  settingsBtn: document.querySelector("#settingsBtn"),
  usageNotice: document.querySelector("#usageNotice"),
  authDialog: document.querySelector("#authDialog"),
  authForm: document.querySelector("#authForm"),
  authTitle: document.querySelector("#authTitle"),
  authDescription: document.querySelector("#authDescription"),
  authEmail: document.querySelector("#authEmail"),
  authPassword: document.querySelector("#authPassword"),
  authError: document.querySelector("#authError"),
  authSubmit: document.querySelector("#authSubmitBtn"),
  authMode: document.querySelector("#authModeBtn"),
  forgotPassword: document.querySelector("#forgotPasswordBtn"),
  closeAuth: document.querySelector("#closeAuthBtn"),
  emailField: document.querySelector("#emailField"),
  passwordField: document.querySelector("#passwordField"),
  verificationNotice: document.querySelector("#verificationNotice"),
  courseLibrary: document.querySelector("#courseLibrary"),
  libraryCount: document.querySelector("#libraryCount"),
  settingsDialog: document.querySelector("#settingsDialog"),
  closeSettings: document.querySelector("#closeSettingsBtn"),
  analyticsConsent: document.querySelector("#analyticsConsent"),
  exportData: document.querySelector("#exportDataBtn"),
  deleteConfirmation: document.querySelector("#deleteConfirmation"),
  deleteAccount: document.querySelector("#deleteAccountBtn"),
  settingsError: document.querySelector("#settingsError"),
};

function splitSentences(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function keywordize(text) {
  const stop = new Set([
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "into",
    "uses",
    "what",
    "when",
    "where",
    "while",
    "through",
    "each",
    "your",
    "their",
  ]);

  const counts = text
    .toLowerCase()
    .replace(/[^a-z0-9+\s/-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3 && !stop.has(word))
    .reduce((map, word) => map.set(word, (map.get(word) || 0) + 1), new Map());

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word]) => word);
}

function titleFromChunk(chunk, index) {
  const keywords = keywordize(chunk).slice(0, 3);
  if (!keywords.length) return `Lesson ${index + 1}`;
  return keywords
    .map((word) => (word.includes("/") ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(" + ");
}

function buildLessons(text) {
  const sentences = splitSentences(text);
  const chunks = [];
  const chunkSize = Math.max(2, Math.ceil(sentences.length / 5));

  for (let index = 0; index < sentences.length; index += chunkSize) {
    chunks.push(sentences.slice(index, index + chunkSize).join(" "));
  }

  return chunks.slice(0, 6).map((chunk, index) => {
    const keywords = keywordize(chunk).slice(0, 5);
    const sourceLine = splitSentences(chunk)[0] || chunk;
    const title = titleFromChunk(chunk, index);

    return {
      title,
      duration: 210 + index * 30,
      summary: `${title} becomes a guided mini lesson. The tutor explains the concept, links it back to the source, then checks understanding with practice questions.`,
      sourceLine,
      keywords,
      explanation: `Think of ${title.toLowerCase()} as a skill the learner must practice, not just read. First, identify the key idea from the source. Next, explain why it matters in a real technical environment. Finally, test the learner with a concrete scenario so the system can update mastery.`,
      quiz: [
        {
          question: `What is the main goal of this lesson on ${title}?`,
          options: [
            "Memorize isolated phrases without context",
            "Understand the concept, apply it, and prove mastery",
            "Skip the source material completely",
          ],
          answer: 1,
        },
        {
          question: "Why should the tutor cite the uploaded material?",
          options: [
            "To make answers grounded and verifiable",
            "To make the lesson longer",
            "To avoid asking follow-up questions",
          ],
          answer: 0,
        },
      ],
      mastery: 35 + index * 8,
    };
  });
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function currentLesson() {
  return state.lessons[state.activeLesson];
}

function hydrateLesson(lesson, index) {
  const sourceExcerpt = sourceExcerptFor(lesson);
  const narration =
    lesson.narration ||
    `Welcome to this lesson on ${lesson.title}. ${sourceExcerpt} ${lesson.explanation} Pause whenever you want a simpler explanation or an example.`;
  const keywords = lesson.keywords || [];
  return {
    ...lesson,
    id: lesson.id || `lesson-${index + 1}`,
    narration,
    duration: lesson.duration || Math.max(45, Math.round(narration.split(/\s+/).length / 2.35)),
    slides: lesson.slides?.length
      ? lesson.slides
      : [
          { title: lesson.title, body: lesson.summary, emphasis: keywords.slice(0, 3) },
          { title: "Source idea", body: sourceExcerpt, emphasis: keywords.slice(0, 3) },
          { title: "Apply it", body: lesson.explanation, emphasis: keywords.slice(1, 4) },
          { title: "Check mastery", body: "Explain the idea in your own words, then take the checkpoint quiz.", emphasis: ["explain", "apply", "verify"] },
        ],
  };
}

function sourceExcerptFor(lesson) {
  return lesson?.sourceExcerpt || lesson?.sourceLine || "";
}

function renderLessons() {
  els.lessonList.innerHTML = "";
  els.lessonCount.textContent = `${state.lessons.length} lessons`;

  state.lessons.forEach((lesson, index) => {
    const button = document.createElement("button");
    button.className = `lesson-item${index === state.activeLesson ? " is-active" : ""}`;
    button.type = "button";
    button.innerHTML = `<strong>${index + 1}. ${escapeHtml(lesson.title)}</strong><small>${formatTime(lesson.duration)} • ${escapeHtml(lesson.keywords.slice(0, 3).join(", "))}</small>`;
    button.addEventListener("click", () => {
      saveCurrentProgress().catch(() => {});
      stopPlayback({ reset: true });
      state.activeLesson = index;
      state.progress = 0;
      els.progress.value = "0";
      render();
    });
    els.lessonList.appendChild(button);
  });
}

function renderPlayer() {
  const lesson = currentLesson();
  if (!lesson) return;

  const elapsed = Math.round((lesson.duration * state.progress) / 100);
  const slideIndex = Math.min(
    lesson.slides.length - 1,
    Math.floor((state.progress / 100) * lesson.slides.length)
  );
  const slide = lesson.slides[slideIndex];
  els.courseName.textContent = `${state.sourceName || "Uploaded content"} AI Tutor`;
  els.lessonTitle.textContent = slide.title;
  els.lessonSummary.textContent = slide.body;
  els.slideCount.textContent = `Slide ${slideIndex + 1} of ${lesson.slides.length}`;
  els.lessonSource.textContent = `Citation: source chunk ${state.activeLesson + 1}`;
  els.videoTime.textContent = `${formatTime(elapsed)} / ${formatTime(lesson.duration)}`;
  els.chatContext.textContent = `At ${formatTime(elapsed)}`;
  els.explanation.textContent = lesson.explanation;
  const sourceExcerpt = sourceExcerptFor(lesson);
  els.citation.textContent = `"${sourceExcerpt.slice(0, 76)}${sourceExcerpt.length > 76 ? "..." : ""}"`;

  els.chips.innerHTML = "";
  (slide.emphasis?.length ? slide.emphasis : lesson.keywords).forEach((keyword) => {
    const chip = document.createElement("span");
    chip.textContent = keyword;
    els.chips.appendChild(chip);
  });

  const diagramLabels = [
    lesson.keywords[0] || "Source",
    lesson.keywords[1] || "Concept",
    lesson.keywords[2] || "Practice",
  ];
  els.diagram.querySelectorAll("span").forEach((span, index) => {
    span.textContent = diagramLabels[index];
  });
}

function setNarrationStatus(message) {
  els.narrationStatus.textContent = message;
}

function clearPlaybackTimer() {
  if (state.playback.timer) clearInterval(state.playback.timer);
  state.playback.timer = null;
}

function stopPlayback({ reset = false } = {}) {
  clearPlaybackTimer();
  if (state.playback.audio) {
    state.playback.audio.pause();
    if (reset) state.playback.audio.currentTime = 0;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  state.playback.isPlaying = false;
  els.play.textContent = "▶";
  els.play.setAttribute("aria-label", "Play lesson");
  if (reset) {
    state.playback.elapsed = 0;
    state.progress = 0;
    els.progress.value = "0";
    renderPlayer();
  }
  setNarrationStatus(state.playback.mode === "cloud" ? "Cloud narration" : "Browser narration");
  if (!reset) scheduleProgressSave(true);
}

function updateTimedProgress() {
  const lesson = currentLesson();
  if (!lesson || !state.playback.isPlaying) return;
  const elapsed = state.playback.elapsed + (Date.now() - state.playback.startedAt) / 1000;
  state.progress = Math.min(100, (elapsed / lesson.duration) * 100);
  els.progress.value = String(state.progress);
  renderPlayer();
  if (state.progress >= 100) stopPlayback({ reset: false });
}

function startBrowserNarration(lesson) {
  state.playback.mode = "browser";
  state.playback.elapsed = (state.progress / 100) * lesson.duration;
  state.playback.startedAt = Date.now();
  state.playback.isPlaying = true;
  els.play.textContent = "❚❚";
  els.play.setAttribute("aria-label", "Pause lesson");
  setNarrationStatus("Browser narration");

  if ("speechSynthesis" in window && state.progress < 1) {
    const utterance = new SpeechSynthesisUtterance(lesson.narration);
    utterance.rate = 0.96;
    utterance.onend = () => {
      state.progress = 100;
      els.progress.value = "100";
      renderPlayer();
      stopPlayback();
    };
    window.speechSynthesis.speak(utterance);
  }
  clearPlaybackTimer();
  state.playback.timer = setInterval(updateTimedProgress, 250);
}

async function prepareCloudNarration(lesson) {
  if (!state.courseId) return false;
  setNarrationStatus("Preparing audio...");
  const response = await fetch(
    `/api/courses/${state.courseId}/lessons/${lesson.id}/narration`,
    { method: "POST" }
  );
  const payload = await response.json();
  if (response.status === 409) return false;
  if (!response.ok) throw new Error(payload.error || "Narration could not be generated.");

  const audio = new Audio(payload.audioUrl);
  state.playback.audio = audio;
  state.playback.mode = "cloud";
  state.playback.lessonId = lesson.id;
  audio.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(audio.duration)) lesson.duration = Math.round(audio.duration);
    renderPlayer();
  });
  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    state.progress = (audio.currentTime / audio.duration) * 100;
    els.progress.value = String(state.progress);
    renderPlayer();
  });
  audio.addEventListener("ended", () => {
    state.progress = 100;
    els.progress.value = "100";
    stopPlayback();
    renderPlayer();
  });
  return true;
}

async function togglePlayback() {
  const lesson = currentLesson();
  if (!lesson) return;

  if (state.playback.isPlaying) {
    if (state.playback.mode === "cloud") {
      state.playback.audio.pause();
    } else {
      state.playback.elapsed += (Date.now() - state.playback.startedAt) / 1000;
      if ("speechSynthesis" in window) window.speechSynthesis.pause();
      clearPlaybackTimer();
    }
    state.playback.isPlaying = false;
    els.play.textContent = "▶";
    els.play.setAttribute("aria-label", "Play lesson");
    setNarrationStatus("Paused");
    return;
  }

  try {
    if (
      !state.playback.audio ||
      state.playback.lessonId !== lesson.id
    ) {
      state.playback.audio = null;
      state.playback.lessonId = lesson.id;
      await prepareCloudNarration(lesson);
    }

    if (state.playback.mode === "cloud" && state.playback.audio) {
      state.playback.audio.currentTime =
        (state.progress / 100) * (state.playback.audio.duration || lesson.duration);
      await state.playback.audio.play();
      state.playback.isPlaying = true;
      els.play.textContent = "❚❚";
      els.play.setAttribute("aria-label", "Pause lesson");
      setNarrationStatus("Cloud narration");
    } else {
      if ("speechSynthesis" in window && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      startBrowserNarration(lesson);
    }
  } catch (error) {
    setNarrationStatus("Browser narration");
    addMessage("tutor", `${error.message} I switched to browser narration.`);
    startBrowserNarration(lesson);
  }
}

function renderQuiz() {
  const lesson = currentLesson();
  if (!lesson) return;

  els.quizList.innerHTML = "";
  let correct = 0;
  const total = lesson.quiz.length;

  lesson.quiz.forEach((item, qIndex) => {
    const selected = state.quizAnswers[`${state.activeLesson}-${qIndex}`];
    if (selected === item.answer) correct += 1;

    const card = document.createElement("article");
    card.className = "quiz-card";
    card.innerHTML = `<strong>${escapeHtml(item.question)}</strong>`;

    const options = document.createElement("div");
    options.className = "quiz-options";
    item.options.forEach((option, optionIndex) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option;
      if (selected !== undefined && optionIndex === item.answer) button.classList.add("is-correct");
      if (selected === optionIndex && selected !== item.answer) button.classList.add("is-wrong");
      button.addEventListener("click", () => {
        state.quizAnswers[`${state.activeLesson}-${qIndex}`] = optionIndex;
        if (optionIndex === item.answer) {
          lesson.mastery = Math.min(100, lesson.mastery + 12);
        } else {
          lesson.mastery = Math.max(10, lesson.mastery - 5);
        }
        scheduleProgressSave();
        render();
      });
      options.appendChild(button);
    });

    card.appendChild(options);
    els.quizList.appendChild(card);
  });

  els.quizScore.textContent = `${correct}/${total}`;
}

function renderMastery() {
  els.masteryList.innerHTML = "";
  const average =
    state.lessons.reduce((total, lesson) => total + lesson.mastery, 0) / Math.max(1, state.lessons.length);
  els.masteryAverage.textContent = `${Math.round(average)}%`;

  state.lessons.forEach((lesson) => {
    const row = document.createElement("article");
    row.className = "mastery-row";
    row.innerHTML = `
      <div class="mastery-meta">
        <span>${escapeHtml(lesson.title)}</span>
        <span>${Math.round(lesson.mastery)}%</span>
      </div>
      <div class="meter"><span style="width: ${lesson.mastery}%"></span></div>
    `;
    els.masteryList.appendChild(row);
  });
}

function lessonQuizAnswers(lessonIndex) {
  return Object.entries(state.quizAnswers).reduce((answers, [key, value]) => {
    const [storedLessonIndex, questionIndex] = key.split("-");
    if (Number(storedLessonIndex) === lessonIndex) answers[questionIndex] = value;
    return answers;
  }, {});
}

async function saveCurrentProgress() {
  const lesson = currentLesson();
  if (!state.user || !state.courseId || !lesson) return;
  await fetch(`/api/courses/${state.courseId}/lessons/${lesson.id}/progress`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      progress: state.progress,
      mastery: lesson.mastery,
      quizAnswers: lessonQuizAnswers(state.activeLesson),
    }),
  });
}

function scheduleProgressSave(immediate = false) {
  if (state.progressSaveTimer) clearTimeout(state.progressSaveTimer);
  state.progressSaveTimer = setTimeout(
    () => saveCurrentProgress().catch(() => {}),
    immediate ? 0 : 1200
  );
}

function render() {
  renderLessons();
  renderPlayer();
  renderQuiz();
  renderMastery();
}

function addMessage(role, text) {
  const message = document.createElement("div");
  message.className = `message ${role}`;
  message.innerHTML = `<strong>${role === "student" ? "You" : "AI Tutor"}</strong><p>${escapeHtml(text)}</p>`;
  els.chatLog.appendChild(message);
  els.chatLog.scrollTop = els.chatLog.scrollHeight;
}

function answerQuestionLocally(question) {
  const lesson = currentLesson();
  if (!lesson) {
    return "Generate a tutor first, then I can answer from the lesson timeline.";
  }

  const lower = question.toLowerCase();
  if (lower.includes("diagram")) {
    return `Diagram mode: start with "${lesson.keywords[0] || "source"}", connect it to "${lesson.keywords[1] || "concept"}", then test it through "${lesson.keywords[2] || "practice"}". I updated the visual explanation below the player.`;
  }

  if (lower.includes("quiz")) {
    showMode("quiz");
    return `I switched you to the checkpoint quiz for ${lesson.title}. Answer it and I will update your mastery score.`;
  }

  if (lower.includes("analogy") || lower.includes("simpler") || lower.includes("understand")) {
    return `Simpler version: ${lesson.title} is like learning a tool by using it, not by staring at the manual. The source says: "${sourceExcerptFor(lesson)}" So we break it into meaning, example, and practice until it becomes usable.`;
  }

  return `Based on source chunk ${state.activeLesson + 1}: "${sourceExcerptFor(lesson)}" The important idea is ${lesson.title.toLowerCase()}.`;
}

async function askTutor(question) {
  const lesson = currentLesson();
  if (!state.courseId || !lesson) {
    return { answer: answerQuestionLocally(question), citations: [] };
  }

  const response = await fetch(`/api/courses/${state.courseId}/questions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lessonId: lesson.id,
      question,
      timestampPercent: state.progress,
    }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "The tutor could not answer.");
  return payload;
}

function formatTutorAnswer(payload) {
  const citation = payload.citations?.[0];
  if (!citation) return payload.answer;
  return `${payload.answer} Citation: ${citation.lessonTitle} — "${citation.excerpt}"`;
}

function showMode(mode) {
  document.querySelectorAll(".mode-button").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === mode);
  });
  document.querySelectorAll(".mode-panel").forEach((panel) => panel.classList.remove("is-visible"));
  document.querySelector(`#${mode}Panel`).classList.add("is-visible");
}

function setBusy(isBusy) {
  els.generate.disabled = isBusy;
  els.file.disabled = isBusy;
  els.text.disabled = isBusy;
  els.generate.querySelector("span").textContent = isBusy
    ? "Building Tutor..."
    : "Generate AI Tutor";
}

function setGenerationProgress(progress, status) {
  els.generate.querySelector("span").textContent =
    status === "queued"
      ? "Queued..."
      : `Generating ${Math.round(progress)}%`;
  setStatus(
    status === "queued"
      ? "Source stored. Waiting for a generation worker..."
      : "The worker is building lessons, quizzes, scripts, and slide timelines..."
  );
}

async function waitForJob(jobId) {
  let transientFailures = 0;
  for (let attempt = 0; attempt < 240; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    try {
      const response = await fetch(`/api/jobs/${jobId}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not read generation status.");
      transientFailures = 0;
      setGenerationProgress(payload.job.progress, payload.job.status);
      if (payload.job.status === "completed") return payload.job;
      if (payload.job.status === "failed") {
        throw new Error(payload.job.error || "Course generation failed.");
      }
    } catch (error) {
      transientFailures += 1;
      if (transientFailures >= 4 || error.message.includes("generation failed")) throw error;
    }
  }
  throw new Error("Course generation timed out. The job remains available for retry.");
}

function setStatus(message, isError = false) {
  els.status.textContent = message;
  els.status.classList.toggle("is-error", isError);
}

function applySavedProgress(progress = []) {
  const byLesson = new Map(progress.map((item) => [item.lessonId, item]));
  state.lessons.forEach((lesson, lessonIndex) => {
    const saved = byLesson.get(lesson.id);
    if (!saved) return;
    lesson.mastery = saved.mastery;
    for (const [questionIndex, answer] of Object.entries(saved.quizAnswers || {})) {
      state.quizAnswers[`${lessonIndex}-${questionIndex}`] = answer;
    }
  });
  const activeSaved = byLesson.get(currentLesson()?.id);
  state.progress = activeSaved?.progress || 0;
  els.progress.value = String(state.progress);
}

function loadCourse(course, progress = []) {
  stopPlayback({ reset: true });
  state.courseId = course.id;
  state.sourceName = course.title;
  state.lessons = course.lessons.map(hydrateLesson);
  state.activeLesson = 0;
  state.progress = 0;
  state.quizAnswers = {};
  els.progress.value = "0";
  applySavedProgress(progress);
  setAiStatus(course.generation);
  localStorage.setItem("techtutor:lastCourseId", course.id);
  render();
}

function renderAccount() {
  els.accountLabel.textContent = state.user?.email || "Guest preview";
  els.accountBtn.textContent = state.user ? "Sign out" : "Sign in";
  els.verificationNotice.hidden = !state.user || Boolean(state.user.emailVerifiedAt);
  els.billingBtn.hidden = !state.user;
  els.settingsBtn.hidden = !state.user;
  els.usageNotice.hidden = !state.user || !state.entitlements;
  if (state.user && state.entitlements) {
    els.billingBtn.textContent =
      state.entitlements.plan === "pro" ? "Pro plan" : "Free plan";
    els.usageNotice.textContent =
      `${state.entitlements.usage.courses}/${state.entitlements.limits.coursesPerMonth} courses · ` +
      `${state.entitlements.usage.tutorQuestions}/${state.entitlements.limits.tutorQuestionsPerMonth} tutor questions this month`;
  }
}

function openAuthDialog(mode = "login") {
  state.authMode = mode;
  const content = {
    login: ["Sign in", "Continue your courses and keep lesson progress synchronized.", "Sign in"],
    register: ["Create account", "Create a workspace for saved courses, quizzes, and mastery.", "Create account"],
    forgot: ["Reset password", "Enter your email and we will send a secure reset link.", "Send reset link"],
    reset: ["Choose new password", "Enter a new password for your TechTutor account.", "Reset password"],
  }[mode];
  els.authTitle.textContent = content[0];
  els.authDescription.textContent = content[1];
  els.authSubmit.textContent = content[2];
  els.emailField.hidden = mode === "reset";
  els.passwordField.hidden = mode === "forgot";
  els.authEmail.required = mode !== "reset";
  els.authPassword.required = mode !== "forgot";
  els.authMode.hidden = mode === "forgot" || mode === "reset";
  els.forgotPassword.hidden = mode !== "login";
  els.authMode.textContent = mode === "login" ? "Create an account" : "I already have an account";
  els.authPassword.autocomplete = mode === "login" ? "current-password" : "new-password";
  els.authError.textContent = "";
  if (!els.authDialog.open) els.authDialog.showModal();
}

async function loadCourseLibrary() {
  els.courseLibrary.innerHTML = "";
  if (!state.user) {
    els.libraryCount.textContent = "Sign in";
    const empty = document.createElement("p");
    empty.className = "status-line";
    empty.textContent = "Your generated courses will appear here.";
    els.courseLibrary.appendChild(empty);
    return;
  }
  const response = await fetch("/api/courses");
  if (!response.ok) return;
  const payload = await response.json();
  els.libraryCount.textContent = `${payload.courses.length} saved`;
  payload.courses.forEach((course) => {
    const button = document.createElement("button");
    button.className = `lesson-item${course.id === state.courseId ? " is-active" : ""}`;
    button.type = "button";
    button.disabled = course.status !== "completed" && course.status !== "failed";
    button.innerHTML = `<strong>${escapeHtml(course.title)}</strong><small>${escapeHtml(course.sourceName)}</small><small class="course-date">${escapeHtml(course.status)} · ${new Date(course.updatedAt).toLocaleDateString()}</small>`;
    if (course.status === "completed") {
      button.addEventListener("click", () => restoreCourse(course.id));
    } else if (course.status === "failed" && course.jobId) {
      button.title = "Retry generation";
      button.addEventListener("click", async () => {
        const response = await fetch(`/api/jobs/${course.jobId}/retry`, { method: "POST" });
        const payload = await response.json();
        if (!response.ok) {
          setStatus(payload.error || "Retry failed.", true);
          return;
        }
        setBusy(true);
        try {
          const job = await waitForJob(payload.job.id);
          await restoreCourse(job.result.courseId);
        } catch (error) {
          setStatus(error.message, true);
        } finally {
          setBusy(false);
          loadCourseLibrary();
        }
      });
    }
    els.courseLibrary.appendChild(button);
  });
}

async function restoreCourse(courseId) {
  const response = await fetch(`/api/courses/${courseId}`);
  if (!response.ok) return;
  const payload = await response.json();
  loadCourse(payload.course, payload.progress);
  setStatus(`Restored ${payload.course.title}.`);
  loadCourseLibrary();
}

async function loadSession() {
  const response = await fetch("/api/auth/me");
  const payload = await response.json();
  state.user = payload.user;
  state.entitlements = payload.entitlements;
  renderAccount();
  await loadCourseLibrary();
}

async function refreshBilling() {
  if (!state.user) return;
  const response = await fetch("/api/billing/summary");
  if (!response.ok) return;
  const payload = await response.json();
  state.billingConfigured = payload.configured;
  state.entitlements = payload.entitlements;
  renderAccount();
}

async function openSettings() {
  els.settingsError.textContent = "";
  els.deleteConfirmation.value = "";
  const response = await fetch("/api/account/privacy");
  const payload = await response.json();
  if (!response.ok) {
    setStatus(payload.error || "Could not load privacy settings.", true);
    return;
  }
  els.analyticsConsent.checked = payload.preferences.analyticsEnabled;
  els.settingsDialog.showModal();
}

async function processAccountLink() {
  const params = new URLSearchParams(window.location.search);
  const verificationToken = params.get("verify");
  const resetToken = params.get("reset");
  if (verificationToken) {
    const response = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: verificationToken }),
    });
    const payload = await response.json();
    history.replaceState({}, "", window.location.pathname);
    if (!response.ok) {
      setStatus(payload.error || "Email verification failed.", true);
      return;
    }
    await loadSession();
    setStatus("Email verified. Your workspace is ready.");
  } else if (resetToken) {
    state.resetToken = resetToken;
    history.replaceState({}, "", window.location.pathname);
    openAuthDialog("reset");
  }
}

function setAiStatus(generation) {
  const isOpenAI = generation?.provider === "openai";
  els.aiStatus.textContent = isOpenAI
    ? `OpenAI · ${generation.model}`
    : "Local tutor";
  els.aiStatus.classList.toggle("is-live", isOpenAI);
}

async function loadAiStatus() {
  try {
    const response = await fetch("/api/health");
    const payload = await response.json();
    if (!state.courseId) {
      els.aiStatus.textContent = payload.ai?.enabled
        ? `OpenAI ready · ${payload.ai.model}`
        : "Local tutor";
      els.aiStatus.classList.toggle("is-live", Boolean(payload.ai?.enabled));
    }
  } catch {
    els.aiStatus.textContent = "Tutor offline";
  }
}

els.file.addEventListener("change", async () => {
  const file = els.file.files[0];
  if (!file) return;
  state.sourceName = file.name.replace(/\.(pdf|txt|md)$/i, "");
  setStatus(`${file.name} is ready for extraction.`);
});

els.generate.addEventListener("click", async () => {
  if (!state.user) {
    openAuthDialog("register");
    return;
  }
  if (!state.user.emailVerifiedAt) {
    setStatus("Verify your email before creating a course.", true);
    els.verificationNotice.hidden = false;
    return;
  }
  const file = els.file.files[0];
  const pasted = els.text.value.trim();
  if (!file && pasted.length < 80) {
    setStatus("Upload a file or paste at least a short paragraph.", true);
    return;
  }

  const form = new FormData();
  if (file) form.append("file", file);
  if (pasted) form.append("text", pasted);
  form.append("sourceName", state.sourceName || "Technical Course");

  setBusy(true);
  setStatus("Extracting the source and building grounded lessons...");

  try {
    const response = await fetch("/api/courses", {
      method: "POST",
      body: form,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Course generation failed.");

    setGenerationProgress(payload.job.progress || 15, payload.job.status);
    await loadCourseLibrary();
    const job = await waitForJob(payload.job.id);
    const courseResponse = await fetch(`/api/courses/${job.result.courseId}`);
    const coursePayload = await courseResponse.json();
    if (!courseResponse.ok) throw new Error(coursePayload.error || "Generated course could not be loaded.");
    loadCourse(coursePayload.course, coursePayload.progress);
    await refreshBilling();
    setStatus(
      `Generated ${state.lessons.length} lessons from ${coursePayload.course.sourceName} (${coursePayload.course.characterCount.toLocaleString()} characters).${job.result.aiWarning ? " AI was unavailable, so the local fallback completed the course." : ""}`
    );
    addMessage(
      "tutor",
      `I built a ${state.lessons.length}-lesson grounded course. Start with ${state.lessons[0].title}, then ask me where you get stuck.`
    );
    loadCourseLibrary();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

els.progress.addEventListener("input", () => {
  state.progress = Number(els.progress.value);
  const lesson = currentLesson();
  if (state.playback.audio?.duration) {
    state.playback.audio.currentTime =
      (state.progress / 100) * state.playback.audio.duration;
  } else if (state.playback.mode === "browser") {
    stopPlayback();
    state.playback.elapsed = (state.progress / 100) * lesson.duration;
    setNarrationStatus("Seeked · press play");
  }
  renderPlayer();
  scheduleProgressSave();
});

els.play.addEventListener("click", togglePlayback);

els.explain.addEventListener("click", () => {
  const lesson = currentLesson();
  if (!lesson) return;
  const question = `Explain ${lesson.title} simpler`;
  askTutor(question)
    .then((payload) => addMessage("tutor", formatTutorAnswer(payload)))
    .catch((error) => addMessage("tutor", error.message));
});

els.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = els.question.value.trim();
  if (!question) return;
  addMessage("student", question);
  els.question.value = "";
  try {
    addMessage("tutor", formatTutorAnswer(await askTutor(question)));
    refreshBilling();
  } catch (error) {
    addMessage("tutor", error.message);
  }
});

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => showMode(button.dataset.mode));
});

document.querySelectorAll(".prompt-grid button").forEach((button) => {
  button.addEventListener("click", async () => {
    const question = button.dataset.question;
    addMessage("student", question);
    try {
      addMessage("tutor", formatTutorAnswer(await askTutor(question)));
      refreshBilling();
    } catch (error) {
      addMessage("tutor", error.message);
    }
  });
});

els.accountBtn.addEventListener("click", async () => {
  if (!state.user) {
    openAuthDialog("login");
    return;
  }
  await saveCurrentProgress().catch(() => {});
  await fetch("/api/auth/logout", { method: "POST" });
  state.user = null;
  state.entitlements = null;
  state.courseId = "";
  localStorage.removeItem("techtutor:lastCourseId");
  renderAccount();
  loadCourseLibrary();
  setStatus("Signed out. The sample lesson remains available.");
});

els.billingBtn.addEventListener("click", async () => {
  const endpoint = state.entitlements?.plan === "pro" ? "portal" : "checkout";
  const response = await fetch(`/api/billing/${endpoint}`, { method: "POST" });
  const payload = await response.json();
  if (!response.ok) {
    setStatus(payload.error || "Billing is unavailable.", true);
    return;
  }
  window.location.assign(payload.url);
});

els.settingsBtn.addEventListener("click", openSettings);
els.closeSettings.addEventListener("click", () => els.settingsDialog.close());
els.analyticsConsent.addEventListener("change", async () => {
  const response = await fetch("/api/account/privacy", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ analyticsEnabled: els.analyticsConsent.checked }),
  });
  if (!response.ok) {
    const payload = await response.json();
    els.settingsError.textContent = payload.error || "Could not save privacy preference.";
  }
});
els.exportData.addEventListener("click", () => {
  window.location.assign("/api/account/export");
});
els.deleteAccount.addEventListener("click", async () => {
  els.settingsError.textContent = "";
  const response = await fetch("/api/account", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation: els.deleteConfirmation.value }),
  });
  if (!response.ok) {
    const payload = await response.json();
    els.settingsError.textContent = payload.error || "Account deletion failed.";
    return;
  }
  state.user = null;
  state.entitlements = null;
  state.courseId = "";
  localStorage.removeItem("techtutor:lastCourseId");
  els.settingsDialog.close();
  renderAccount();
  loadCourseLibrary();
  setStatus("Your account and associated data were deleted.");
});

els.closeAuth.addEventListener("click", () => els.authDialog.close());
els.authMode.addEventListener("click", () => {
  openAuthDialog(state.authMode === "login" ? "register" : "login");
});
els.forgotPassword.addEventListener("click", () => openAuthDialog("forgot"));
els.verificationNotice.addEventListener("click", async () => {
  const response = await fetch("/api/auth/resend-verification", { method: "POST" });
  const payload = await response.json();
  setStatus(
    response.ok
      ? `Verification link sent${payload.delivery === "outbox" ? " to the local email outbox" : ""}.`
      : payload.error || "Could not send verification email.",
    !response.ok
  );
});

els.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  els.authError.textContent = "";
  els.authSubmit.disabled = true;
  try {
    const endpoint = state.authMode === "forgot"
      ? "forgot-password"
      : state.authMode === "reset"
        ? "reset-password"
        : state.authMode;
    const body = state.authMode === "forgot"
      ? { email: els.authEmail.value }
      : state.authMode === "reset"
        ? { token: state.resetToken, password: els.authPassword.value }
        : { email: els.authEmail.value, password: els.authPassword.value };
    const response = await fetch(`/api/auth/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Account request failed.");
    els.authDialog.close();
    els.authForm.reset();
    if (state.authMode === "forgot") {
      setStatus("If that account exists, a password reset link has been sent.");
    } else if (state.authMode === "reset") {
      state.user = null;
      state.resetToken = null;
      renderAccount();
      setStatus("Password reset. Sign in with your new password.");
      openAuthDialog("login");
    } else {
      state.user = payload.user;
      state.entitlements = payload.entitlements || state.entitlements;
      renderAccount();
      setStatus(
        state.authMode === "register"
          ? `Account created. Verify your email${payload.verificationDelivery === "outbox" ? " using the local email outbox" : ""}.`
          : `Signed in as ${state.user.email}.`
      );
      await loadCourseLibrary();
      await refreshBilling();
    }
  } catch (error) {
    els.authError.textContent = error.message;
  } finally {
    els.authSubmit.disabled = false;
  }
});

state.sourceName = "Security+ Sample";
state.sourceText = sampleText;
state.lessons = buildLessons(sampleText).map(hydrateLesson);
render();

async function restoreLastCourse() {
  if (!state.user) return;
  const courseId = localStorage.getItem("techtutor:lastCourseId");
  if (!courseId) return;
  try {
    const response = await fetch(`/api/courses/${courseId}`);
    if (!response.ok) return;
    const payload = await response.json();
    loadCourse(payload.course, payload.progress);
    setStatus(`Restored ${payload.course.title}.`);
  } catch {
    // The sample course remains available when the previous local server data is gone.
  }
}

loadSession()
  .then(processAccountLink)
  .then(refreshBilling)
  .then(restoreLastCourse)
  .catch(() => renderAccount());
loadAiStatus();
