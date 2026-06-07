import test from "node:test";
import assert from "node:assert/strict";
import {
  createAccountToken,
  clearSessionCookie,
  consumeAccountToken,
  hashPassword,
  parseCookies,
  sessionCookie,
  validateCredentials,
  verifyPassword
} from "../lib/auth.mjs";
import { database } from "../lib/database.mjs";
import { randomUUID } from "node:crypto";

test("hashes and verifies passwords with scrypt", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.match(hash, /^scrypt:/);
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("wrong password", hash), false);
});

test("validates account credentials", () => {
  assert.deepEqual(validateCredentials(" Person@Example.com ", "long-password"), {
    email: "person@example.com",
    password: "long-password"
  });
  assert.throws(() => validateCredentials("invalid", "long-password"), /valid email/);
  assert.throws(() => validateCredentials("a@example.com", "short"), /10 characters/);
});

test("creates strict http-only session cookies", () => {
  const cookie = sessionCookie("token value", new Date("2030-01-01T00:00:00Z"));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal(parseCookies(cookie).techtutor_session, "token value");
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

test("account tokens are scoped, expiring, and single-use", (context) => {
  const userId = randomUUID();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(userId, `${userId}@example.com`, "test", new Date().toISOString());
  context.after(() => database.prepare("DELETE FROM users WHERE id = ?").run(userId));

  const token = createAccountToken(userId, "verify-email", 60_000);
  assert.equal(consumeAccountToken(token.token, "reset-password"), null);
  assert.equal(consumeAccountToken(token.token, "verify-email"), userId);
  assert.equal(consumeAccountToken(token.token, "verify-email"), null);
});
