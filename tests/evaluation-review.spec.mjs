import { expect, test } from "@playwright/test";

const photoId = "11111111-1111-4111-8111-111111111111";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l0cAAAAASUVORK5CYII=",
  "base64",
);

test("submits a pinned benchmark run and records blind and human judgments", async ({ page }) => {
  let optimizationRequest;
  const preferenceRequests = [];
  let humanJudgmentRequest;
  const reviewerStatusRequests = [];

  const photo = {
    schema_version: "1.0",
    artifact_id: photoId,
    sha256: "a".repeat(64),
    media_type: "image/png",
    byte_length: png.length,
    created_at: "2026-01-01T00:00:00Z",
  };
  const candidate = {
    candidate_id: "candidate-1",
    run_id: "run-1",
    source_artifact_id: photoId,
    artifact_id: "22222222-2222-4222-8222-222222222222",
    variant: 1,
    method: "generative",
    status: "pending_review",
    recommended: false,
    rejection_reasons: [],
    warnings: [],
    identity: { verdict: "same_person" },
    local_identity: { status: "match", similarity: 0.91, threshold: 0.363 },
    quality: {
      realism: "realistic",
      artifact_severity: "none",
      authenticity: "credible",
    },
    provenance: {},
  };
  const run = {
    schema_version: "1.0",
    run_id: "run-1",
    state: "completed",
    progress: "completed",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:01Z",
    request: {
      schema_version: "1.0",
      artifact_ids: [photoId],
      provider: "openai",
      model: "fixture-generator",
      evaluator_provider: "gemini",
      evaluator_model: "fixture-evaluator",
      variants_per_photo: 1,
      benchmark_id: "benchmark-2026",
      benchmark_version: 2,
      configuration_id: "config-a",
      independent_generations: true,
    },
    report: {},
    candidates: [candidate],
    portfolio: [],
  };

  await page.route("http://127.0.0.1:8765/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/contracts") {
      await route.fulfill({ json: { schema_version: "1.0", contracts: [] } });
    } else if (url.pathname === "/api/v1/photos" && request.method() === "GET") {
      await route.fulfill({ json: { schema_version: "1.0", photos: [photo] } });
    } else if (url.pathname === "/api/v1/photos" && request.method() === "POST") {
      await route.fulfill({ status: 201, json: photo });
    } else if (url.pathname === "/api/v1/optimizations" && request.method() === "GET") {
      await route.fulfill({ json: { schema_version: "1.0", runs: [] } });
    } else if (url.pathname === "/api/v1/optimizations" && request.method() === "POST") {
      optimizationRequest = request.postDataJSON();
      await route.fulfill({
        status: 202,
        json: {
          schema_version: "1.0",
          run_id: "run-1",
          state: "queued",
          progress: "queued",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      });
    } else if (url.pathname === "/api/v1/optimizations/run-1") {
      await route.fulfill({ json: run });
    } else if (url.pathname === "/api/v1/evaluation/review-status" && request.method() === "POST") {
      reviewerStatusRequests.push(request.postDataJSON());
      await route.fulfill({
        json: {
          schema_version: "1.0",
          human_judged_candidate_ids: [],
          blind_preferred_candidate_ids: [],
        },
      });
    } else if (url.pathname === "/api/v1/evaluation/blind-pairs" && request.method() === "POST") {
      await route.fulfill({
        status: 201,
        json: {
          schema_version: "1.0",
          pair_id: "opaque-blind-pair-id-with-32-characters",
          left_image_url: "/api/v1/evaluation/blind-pairs/opaque-blind-pair-id-with-32-characters/images/left",
          right_image_url: "/api/v1/evaluation/blind-pairs/opaque-blind-pair-id-with-32-characters/images/right",
          expires_at: "2026-01-01T04:00:00Z",
        },
      });
    } else if (url.pathname.includes("/evaluation/blind-pairs/") && url.pathname.endsWith("/images/left")
      || url.pathname.includes("/evaluation/blind-pairs/") && url.pathname.endsWith("/images/right")) {
      await route.fulfill({ status: 200, contentType: "image/png", body: png });
    } else if (url.pathname.endsWith("/evaluation/blind-pairs/opaque-blind-pair-id-with-32-characters/judgment")) {
      const preferenceRequest = request.postDataJSON();
      preferenceRequests.push(preferenceRequest);
      await route.fulfill({
        status: 201,
        json: {
          schema_version: "1.0",
          pair_id: "opaque-blind-pair-id-with-32-characters",
          benchmark_id: "benchmark-2026",
          manifest_version: 2,
          sample_id: "sample-1",
          subject_group_id: "subject-1",
          reviewer_id: "reviewer-1",
          winner: preferenceRequest.winner,
          presentation: "randomized",
          source: "human",
          reviewed_at: "2026-01-01T00:00:02Z",
        },
      });
    } else if (url.pathname === "/api/v1/evaluation/judgments" && request.method() === "POST") {
      humanJudgmentRequest = request.postDataJSON();
      await route.fulfill({ status: 201, json: { schema_version: "1.0" } });
    } else {
      await route.fulfill({ status: 404, json: { message: `Unhandled fixture route: ${url.pathname}` } });
    }
  });

  await page.goto("/");
  await expect(page.locator("#api-status")).toContainText("Connected to the versioned local core API");
  await page.locator("#generation-model").fill("fixture-generator");
  await page.locator("#evaluation-model").fill("fixture-evaluator");
  await page.locator(".benchmark-options summary").click();
  await page.locator("#benchmark-id").fill("benchmark-2026");
  await page.locator("#benchmark-version").fill("2");
  await page.locator("#configuration-id").fill("config-a");
  await page.getByRole("button", { name: "Start bounded optimization" }).click();

  await expect(page.locator("#run-status")).toContainText("completed");
  expect(optimizationRequest).toMatchObject({
    benchmark_id: "benchmark-2026",
    benchmark_version: 2,
    configuration_id: "config-a",
    independent_generations: true,
  });
  await expect(page.getByText("Identity evidence:")).toHaveCount(0);
  await page.locator("#reviewer-id").fill("reviewer-1");
  await page.locator("#reviewer-id").press("Tab");
  await expect(page.locator("#reviewer-status")).toContainText("loaded");
  await page.getByRole("button", { name: "Start blinded comparison" }).click();
  await expect(page.locator("#blind-left-image")).toBeVisible();
  await expect(page.locator("#blind-right-image")).toBeVisible();
  await expect(page.getByText("Identity evidence:")).toHaveCount(0);
  await page.getByRole("button", { name: "Prefer left" }).click();
  await expect(page.locator("#blind-review")).toBeHidden();
  expect(preferenceRequests[0]).toEqual({
    schema_version: "1.0",
    reviewer_id: "reviewer-1",
    winner: "left",
  });
  await expect(page.getByText("Identity evidence:")).toHaveCount(0);

  const judgment = page.locator(".calibration-form");
  await judgment.locator('[name="identity_preservation"]').selectOption("preserved");
  await judgment.locator('[name="authenticity"]').selectOption("authentic");
  await judgment.locator('[name="visual_quality"]').selectOption("4");
  await judgment.locator('[name="visual_artifact_present"]').selectOption("false");
  await judgment.locator('[name="instruction_adherence"]').selectOption("pass");
  await judgment.getByRole("button", { name: "Save human labels" }).click();
  await expect(page.getByText("Human calibration judgment saved in the core.")).toBeVisible();
  expect(humanJudgmentRequest).toMatchObject({
    candidate_id: "candidate-1",
    reviewer_id: "reviewer-1",
    identity_preservation: "preserved",
    authenticity: "authentic",
    visual_quality: 4,
    visual_artifact_present: false,
    instruction_adherence: "pass",
  });
  expect(reviewerStatusRequests[0]).toEqual({
    schema_version: "1.0",
    reviewer_id: "reviewer-1",
  });

  await page.locator("#reviewer-id").fill("reviewer-2");
  await page.locator("#reviewer-id").press("Tab");
  await expect(page.locator("#reviewer-status")).toContainText("loaded");
  await page.getByRole("button", { name: "Start blinded comparison" }).click();
  await expect(page.locator("#blind-left-image")).toBeVisible();
  await page.getByRole("button", { name: "Uncertain" }).click();
  await expect(page.locator(".calibration-form")).toBeVisible();
  expect(preferenceRequests[1]).toMatchObject({
    reviewer_id: "reviewer-2",
    winner: "uncertain",
  });
  expect(reviewerStatusRequests[1]).toEqual({
    schema_version: "1.0",
    reviewer_id: "reviewer-2",
  });
});
