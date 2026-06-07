import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";

test("Render blueprint defines a persistent single-host deployment", async () => {
  const blueprint = parse(await readFile("render.yaml", "utf8"));
  assert.equal(blueprint.services.length, 1);
  const [service] = blueprint.services;
  assert.equal(service.type, "web");
  assert.equal(service.runtime, "docker");
  assert.equal(service.healthCheckPath, "/api/ready");
  assert.equal(service.disk.mountPath, "/app/data");
  const variables = Object.fromEntries(
    service.envVars.map((item) => [item.key, item.value ?? item.sync ?? item.generateValue])
  );
  assert.equal(variables.DATABASE_PATH, "/app/data/techtutor.sqlite");
  assert.equal(variables.DISABLE_INLINE_WORKER, "false");
});
