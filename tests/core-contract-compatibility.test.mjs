import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

const coreDirectory = process.env.PORTRAITUNE_CORE_DIR;

test("web evaluation requests match canonical core v1 schemas", {
  skip: !coreDirectory,
}, async () => {
  const schemaRoot = resolve(coreDirectory, "schemas", "v1");
  const optimization = JSON.parse(await readFile(
    resolve(schemaRoot, "optimization-request.schema.json"),
    "utf8",
  ));
  const judgment = JSON.parse(await readFile(
    resolve(schemaRoot, "human-evaluation-judgment-request.schema.json"),
    "utf8",
  ));
  const blindPair = JSON.parse(await readFile(
    resolve(schemaRoot, "blind-pair-create.schema.json"),
    "utf8",
  ));
  const blindPreference = JSON.parse(await readFile(
    resolve(schemaRoot, "blind-preference-request.schema.json"),
    "utf8",
  ));
  const reviewStatusRequest = JSON.parse(await readFile(
    resolve(schemaRoot, "evaluation-review-status-request.schema.json"),
    "utf8",
  ));
  const reviewStatus = JSON.parse(await readFile(
    resolve(schemaRoot, "evaluation-review-status.schema.json"),
    "utf8",
  ));

  for (const field of [
    "benchmark_id",
    "benchmark_version",
    "configuration_id",
    "independent_generations",
  ]) {
    assert.ok(field in optimization.properties, `optimization request has ${field}`);
  }
  for (const field of [
    "candidate_id",
    "reviewer_id",
    "identity_preservation",
    "authenticity",
    "visual_quality",
    "visual_artifact_present",
    "instruction_adherence",
  ]) {
    assert.ok(field in judgment.properties, `human judgment has ${field}`);
  }
  assert.ok("candidate_id" in blindPair.properties);
  assert.ok("reviewer_id" in blindPair.properties);
  assert.deepEqual(blindPreference.properties.winner.enum, [
    "left", "right", "tie", "uncertain",
  ]);
  assert.ok("reviewer_id" in reviewStatusRequest.properties);
  assert.ok("human_judged_candidate_ids" in reviewStatus.properties);
  assert.ok("blind_preferred_candidate_ids" in reviewStatus.properties);
});
