function present(value) {
  return Boolean(value && !String(value).includes("your_") && !String(value).includes("example"));
}

export function validateProductionConfig(environment = process.env) {
  const errors = [];
  const warnings = [];
  const required = [
    ["APP_URL", "public HTTPS application URL"],
    ["OPENAI_API_KEY", "OpenAI API key"],
    ["SMTP_URL", "SMTP delivery URL"],
    ["EMAIL_FROM", "transactional email sender"],
    ["STRIPE_SECRET_KEY", "Stripe secret key"],
    ["STRIPE_WEBHOOK_SECRET", "Stripe webhook signing secret"],
    ["STRIPE_PRO_PRICE_ID", "Stripe recurring Pro price"],
    ["OBSERVABILITY_SECRET", "metrics endpoint secret"],
    ["LEGAL_ENTITY_NAME", "legal operator name"],
    ["PRIVACY_EMAIL", "privacy/support contact"],
    ["TERMS_JURISDICTION", "governing-law jurisdiction"]
  ];

  for (const [key, label] of required) {
    if (!present(environment[key])) errors.push(`${key}: configure ${label}.`);
  }
  if (environment.APP_URL && !environment.APP_URL.startsWith("https://")) {
    errors.push("APP_URL: production URL must use HTTPS.");
  }
  if (present(environment.OBSERVABILITY_SECRET)
      && environment.OBSERVABILITY_SECRET.length < 32) {
    errors.push("OBSERVABILITY_SECRET: use at least 32 random characters.");
  }
  if (environment.STORAGE_DRIVER !== "s3") {
    warnings.push("STORAGE_DRIVER: local storage limits deployment to one persistent host.");
  } else {
    for (const key of ["S3_BUCKET", "S3_REGION"]) {
      if (!present(environment[key])) errors.push(`${key}: required for S3 storage.`);
    }
  }
  if (!environment.DATABASE_URL) {
    warnings.push("DATABASE_URL: SQLite is acceptable only for the single-host launch topology.");
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function publicLegalConfig(environment = process.env) {
  return {
    entityName: environment.LEGAL_ENTITY_NAME || "TechTutor operator",
    privacyEmail: environment.PRIVACY_EMAIL || "privacy contact pending",
    jurisdiction: environment.TERMS_JURISDICTION || "jurisdiction pending"
  };
}
