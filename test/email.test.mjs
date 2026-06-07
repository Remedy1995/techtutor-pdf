import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import {
  sendPasswordResetEmail,
  sendVerificationEmail
} from "../lib/email.mjs";

test("writes verification and reset messages to the development outbox", async (context) => {
  const outbox = `data/test-outbox-${Date.now()}`;
  context.after(() => rm(outbox, { recursive: true, force: true }));
  const environment = {
    APP_URL: "https://app.example.com",
    EMAIL_OUTBOX_PATH: outbox
  };
  const user = { email: "learner@example.com" };

  const verification = await sendVerificationEmail(user, "verify-token", environment);
  const reset = await sendPasswordResetEmail(user, "reset-token", environment);
  assert.equal(verification.delivered, false);
  assert.equal(reset.delivered, false);

  const verificationMessage = JSON.parse(await readFile(path.resolve(verification.outboxPath), "utf8"));
  const resetMessage = JSON.parse(await readFile(path.resolve(reset.outboxPath), "utf8"));
  assert.match(verificationMessage.text, /verify=verify-token/);
  assert.match(resetMessage.text, /reset=reset-token/);
});
