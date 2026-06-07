import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import { database } from "./database.mjs";

const scrypt = promisify(scryptCallback);
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${Buffer.from(derived).toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  const [algorithm, saltHex, hashHex] = String(stored).split(":");
  if (algorithm !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = Buffer.from(await scrypt(password, Buffer.from(saltHex, "hex"), expected.length));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function validateCredentials(email, password) {
  const normalizedEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }
  if (String(password || "").length < 10) {
    throw new Error("Password must be at least 10 characters.");
  }
  return { email: normalizedEmail, password: String(password) };
}

export async function createUser(email, password) {
  const credentials = validateCredentials(email, password);
  const user = {
    id: randomUUID(),
    email: credentials.email,
    createdAt: new Date().toISOString()
  };
  try {
    database.prepare(`
      INSERT INTO users (id, email, password_hash, created_at, email_verified_at)
      VALUES (?, ?, ?, ?, NULL)
    `).run(user.id, user.email, await hashPassword(credentials.password), user.createdAt);
  } catch (error) {
    if (error.message.includes("UNIQUE")) throw new Error("An account with that email already exists.");
    throw error;
  }
  return user;
}

export async function authenticateUser(email, password) {
  const normalizedEmail = normalizeEmail(email);
  const row = database.prepare(`
    SELECT id, email, password_hash, created_at, email_verified_at
    FROM users WHERE email = ?
  `).get(normalizedEmail);
  if (!row || !(await verifyPassword(String(password || ""), row.password_hash))) {
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
    emailVerifiedAt: row.email_verified_at
  };
}

export function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionLifetimeMs);
  database.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(hashToken(token), userId, expiresAt.toISOString(), now.toISOString());
  return { token, expiresAt };
}

export function deleteSession(token) {
  if (!token) return;
  database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

export function getUserForSession(token) {
  if (!token) return null;
  const row = database.prepare(`
    SELECT users.id, users.email, users.created_at, users.email_verified_at, sessions.expires_at
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
  `).get(hashToken(token));
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    deleteSession(token);
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
    emailVerifiedAt: row.email_verified_at
  };
}

export function getUserByEmail(email) {
  const row = database.prepare(`
    SELECT id, email, created_at, email_verified_at
    FROM users WHERE email = ?
  `).get(normalizeEmail(email));
  return row ? {
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
    emailVerifiedAt: row.email_verified_at
  } : null;
}

export function createAccountToken(userId, purpose, lifetimeMs) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lifetimeMs);
  database.prepare(`
    DELETE FROM account_tokens WHERE user_id = ? AND purpose = ? AND used_at IS NULL
  `).run(userId, purpose);
  database.prepare(`
    INSERT INTO account_tokens (token_hash, user_id, purpose, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(hashToken(token), userId, purpose, expiresAt.toISOString(), now.toISOString());
  return { token, expiresAt };
}

export function consumeAccountToken(token, purpose) {
  const tokenHash = hashToken(String(token || ""));
  const transaction = database.transaction(() => {
    const row = database.prepare(`
      SELECT token_hash, user_id, expires_at, used_at
      FROM account_tokens
      WHERE token_hash = ? AND purpose = ?
    `).get(tokenHash, purpose);
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
    database.prepare(`
      UPDATE account_tokens SET used_at = ? WHERE token_hash = ?
    `).run(new Date().toISOString(), tokenHash);
    return row.user_id;
  });
  return transaction();
}

export function verifyUserEmail(token) {
  const userId = consumeAccountToken(token, "verify-email");
  if (!userId) return null;
  const verifiedAt = new Date().toISOString();
  database.prepare(`
    UPDATE users SET email_verified_at = ? WHERE id = ?
  `).run(verifiedAt, userId);
  return { userId, verifiedAt };
}

export async function resetUserPassword(token, password) {
  validateCredentials("reset@example.com", password);
  const userId = consumeAccountToken(token, "reset-password");
  if (!userId) return false;
  database.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .run(await hashPassword(password), userId);
  database.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  return true;
}

export function parseCookies(header = "") {
  return header.split(";").reduce((cookies, pair) => {
    const index = pair.indexOf("=");
    if (index < 0) return cookies;
    const key = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
    return cookies;
  }, {});
}

export function sessionCookie(token, expiresAt) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `techtutor_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Expires=${expiresAt.toUTCString()}${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `techtutor_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export function authMiddleware(request, _response, next) {
  const token = parseCookies(request.headers.cookie).techtutor_session;
  request.sessionToken = token || null;
  request.user = getUserForSession(token);
  next();
}

export function requireAuth(request, response, next) {
  if (!request.user) return response.status(401).json({ error: "Sign in to continue." });
  next();
}

export function requireVerified(request, response, next) {
  if (!request.user) return response.status(401).json({ error: "Sign in to continue." });
  if (!request.user.emailVerifiedAt) {
    return response.status(403).json({ error: "Verify your email to continue." });
  }
  next();
}
