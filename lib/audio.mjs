import { getAiConfig } from "./openai.mjs";
import { objectStorage } from "./storage.mjs";

const SPEECH_API_URL = "https://api.openai.com/v1/audio/speech";

export function getSpeechConfig(environment = process.env) {
  const ai = getAiConfig(environment);
  return {
    enabled: ai.enabled,
    apiKey: ai.apiKey,
    model: environment.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
    voice: environment.OPENAI_TTS_VOICE || "coral"
  };
}

function narrationKey(courseId, lessonId) {
  return `media/${courseId}/${lessonId}.mp3`;
}

export async function readCachedNarration(courseId, lessonId) {
  return objectStorage.get(narrationKey(courseId, lessonId));
}

export async function generateNarrationAudio({
  courseId,
  lesson,
  config = getSpeechConfig(),
  fetchImpl = fetch
}) {
  const cached = await readCachedNarration(courseId, lesson.id);
  if (cached) return { audio: cached, cached: true };
  if (!config.enabled) return null;

  const response = await fetchImpl(SPEECH_API_URL, {
    method: "POST",
    signal: AbortSignal.timeout(90_000),
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.model,
      voice: config.voice,
      input: lesson.narration,
      instructions: "Speak like a clear, patient technical instructor. Use a calm pace and brief pauses between ideas.",
      response_format: "mp3"
    })
  });

  if (!response.ok) {
    let message = `Speech generation failed (${response.status}).`;
    try {
      const payload = await response.json();
      message = payload.error?.message || message;
    } catch {
      // Non-JSON errors keep the status-based message.
    }
    throw new Error(message);
  }

  const audio = Buffer.from(await response.arrayBuffer());
  await objectStorage.put(narrationKey(courseId, lesson.id), audio, "audio/mpeg");
  return { audio, cached: false };
}
