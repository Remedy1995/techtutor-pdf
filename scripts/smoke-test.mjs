const baseUrl = process.env.BASE_URL || "http://localhost:4173";

async function check(path, expectedStatus, assertion) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  if (response.status !== expectedStatus) {
    throw new Error(`${path}: expected ${expectedStatus}, received ${response.status}`);
  }
  if (assertion) await assertion(response);
  console.log(`PASS ${path}`);
}

await check("/api/health", 200, async (response) => {
  const payload = await response.json();
  if (!payload.ok) throw new Error("/api/health did not report ok.");
});
await check("/api/ready", 200, async (response) => {
  const payload = await response.json();
  if (!payload.ready) throw new Error("/api/ready did not report ready.");
});
await check("/privacy.html", 200);
await check("/terms.html", 200);
await check("/api/courses", 401);

console.log(`Smoke test passed for ${baseUrl}`);
