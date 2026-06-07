import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

function getEmailConfig(environment = process.env) {
  return {
    smtpUrl: environment.SMTP_URL || "",
    from: environment.EMAIL_FROM || "TechTutor <noreply@localhost>",
    appUrl: environment.APP_URL || "http://localhost:4173",
    outboxPath: environment.EMAIL_OUTBOX_PATH || "data/email-outbox"
  };
}

async function writeToOutbox(message, config) {
  await mkdir(config.outboxPath, { recursive: true });
  const filename = `${Date.now()}-${message.type}-${message.to.replace(/[^a-z0-9]/gi, "_")}.json`;
  const target = path.resolve(config.outboxPath, filename);
  await writeFile(target, JSON.stringify(message, null, 2), "utf8");
  return { delivered: false, outboxPath: target };
}

export async function sendEmail(message, environment = process.env) {
  const config = getEmailConfig(environment);
  if (!config.smtpUrl) return writeToOutbox(message, config);
  const transport = nodemailer.createTransport(config.smtpUrl);
  const result = await transport.sendMail({
    from: config.from,
    to: message.to,
    subject: message.subject,
    text: message.text,
    disableFileAccess: true,
    disableUrlAccess: true
  });
  return { delivered: true, messageId: result.messageId };
}

export async function sendVerificationEmail(user, token, environment = process.env) {
  const config = getEmailConfig(environment);
  const url = `${config.appUrl}/?verify=${encodeURIComponent(token)}`;
  return sendEmail({
    type: "verify-email",
    to: user.email,
    subject: "Verify your TechTutor email",
    text: `Verify your email to secure your TechTutor workspace:\n\n${url}\n\nThis link expires in 24 hours.`
  }, environment);
}

export async function sendPasswordResetEmail(user, token, environment = process.env) {
  const config = getEmailConfig(environment);
  const url = `${config.appUrl}/?reset=${encodeURIComponent(token)}`;
  return sendEmail({
    type: "reset-password",
    to: user.email,
    subject: "Reset your TechTutor password",
    text: `Reset your TechTutor password:\n\n${url}\n\nThis link expires in 30 minutes.`
  }, environment);
}
