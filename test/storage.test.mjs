import test from "node:test";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { LocalObjectStorage } from "../lib/storage.mjs";

test("local object storage writes and reads private objects", async (context) => {
  const root = `data/test-objects-${Date.now()}`;
  const storage = new LocalObjectStorage(root);
  context.after(() => rm(root, { recursive: true, force: true }));
  await storage.put("sources/user/course/notes.txt", Buffer.from("hello"));
  const result = await storage.get("sources/user/course/notes.txt");
  assert.equal(result.toString("utf8"), "hello");
  assert.equal(await storage.get("missing.txt"), null);
});

test("local object storage deletes all objects below a private prefix", async (context) => {
  const root = `data/test-objects-${Date.now()}-delete`;
  const storage = new LocalObjectStorage(root);
  context.after(() => rm(root, { recursive: true, force: true }));
  await storage.put("media/user/course/lesson-1.mp3", Buffer.from("one"));
  await storage.put("media/user/course/lesson-2.mp3", Buffer.from("two"));
  await storage.put("media/another-user/course/lesson.mp3", Buffer.from("keep"));

  await storage.deletePrefix("media/user");

  assert.equal(await storage.get("media/user/course/lesson-1.mp3"), null);
  assert.equal(await storage.get("media/user/course/lesson-2.mp3"), null);
  assert.equal(
    (await storage.get("media/another-user/course/lesson.mp3")).toString("utf8"),
    "keep"
  );
});
