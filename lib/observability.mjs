import { randomUUID } from "node:crypto";

const metrics = {
  requests: 0,
  errors: 0,
  totalDurationMs: 0
};

export function requestLogger(request, response, next) {
  const startedAt = Date.now();
  const requestId = request.headers["x-request-id"] || randomUUID();
  request.id = requestId;
  response.set("X-Request-Id", requestId);
  metrics.requests += 1;
  response.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    metrics.totalDurationMs += durationMs;
    if (response.statusCode >= 500) metrics.errors += 1;
    console.log(JSON.stringify({
      level: response.statusCode >= 500 ? "error" : "info",
      event: "http_request",
      requestId,
      method: request.method,
      path: request.originalUrl,
      status: response.statusCode,
      durationMs,
      userId: request.user?.id || null
    }));
  });
  next();
}

export function metricsSnapshot() {
  return {
    ...metrics,
    averageDurationMs: metrics.requests
      ? Math.round(metrics.totalDurationMs / metrics.requests)
      : 0,
    uptimeSeconds: Math.round(process.uptime())
  };
}
