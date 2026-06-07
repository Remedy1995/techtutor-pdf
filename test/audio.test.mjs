import test from "node:test";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import {
  generateNarrationAudio,
  getSpeechConfig,
  readCachedNarration
} from "../lib/audio.mjs";

const courseId = "audio-test-course";
const lesson = {
  id: "lesson-1",
  narration: "Subnetting divides a network into smaller logical networks."
};

test.after(async () => {
  await rm(`data/objects/media/${courseId}`, { recursive: true, force: true });
});

test("speech configuration is disabled without an API key", () => {
  assert.equal(getSpeechConfig({}).enabled, false);
});

test("returns null when cloud speech is not configured", async () => {
  const result = await generateNarrationAudio({
    courseId,
    lesson,
    config: { enabled: false, apiKey: "", model: "test", voice: "coral" }
  });
  assert.equal(result, null);
});

test("generates and caches narration audio", async () => {
  let requests = 0;
  const fetchImpl = async (_url, request) => {
    requests += 1;
    const body = JSON.parse(request.body);
    assert.equal(body.input, lesson.narration);
    return {
      ok: true,
      async arrayBuffer() {
        return Uint8Array.from([73, 68, 51, 4]).buffer;
      }
    };
  };
  const config = { enabled: true, apiKey: "test", model: "test-tts", voice: "coral" };

  const generated = await generateNarrationAudio({
    courseId,
    lesson,
    config,
    fetchImpl
  });
  const cached = await generateNarrationAudio({
    courseId,
    lesson,
    config,
    fetchImpl
  });

  assert.equal(generated.cached, false);
  assert.equal(cached.cached, true);
  assert.equal(requests, 1);
  assert.deepEqual(await readCachedNarration(courseId, lesson.id), generated.audio);
});
