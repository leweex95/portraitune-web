import { expect, test } from "@playwright/test";

const photoA = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAgCAIAAACHPC9vAAAANElEQVR4nGMMqFjAQA3ARBVTGEYNIgaMBjZhMBpGhMFoGBEGo2FEGIyGEWEwGkaEweALIwD/wwGo5Ol9xwAAAABJRU5ErkJggg==",
  "base64",
);
const photoB = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAgCAIAAACHPC9vAAAANElEQVR4nGOcFmXDQA3ARBVTGEYNIgaMBjZhMBpGhMFoGBEGo2FEGIyGEWEwGkaEweALIwDdRwFszynqOQAAAABJRU5ErkJggg==",
  "base64",
);

test("uploads, reviews, accepts, reorders, and selects photos using the core API", async ({ page }) => {
  await page.route("http://127.0.0.1:4173/", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const headers = response.headers();
    headers["content-security-policy"] = headers["content-security-policy"].replace(
      ":8765",
      ":8766",
    );
    await route.fulfill({
      response,
      headers,
      body: html.replace(
        "http://127.0.0.1:8765/api/v1",
        "http://127.0.0.1:8766/api/v1",
      ),
    });
  });
  await page.goto("/");
  await expect(page.locator("#api-status")).toContainText("Connected to the versioned local core API");

  await page.locator("#photo-files").setInputFiles([
    { name: "fixture-a.png", mimeType: "image/png", buffer: photoA },
    { name: "fixture-b.png", mimeType: "image/png", buffer: photoB },
  ]);
  await page.getByRole("button", { name: "Add to private inventory" }).click();
  await expect(page.locator("#photo-count")).toHaveText("2 photos");

  await page.locator("#generation-model").fill("fixture-generator");
  await page.locator("#evaluation-model").fill("fixture-evaluator");
  await page.getByRole("button", { name: "Start bounded optimization" }).click();
  await expect(page.locator("#run-status")).toContainText("completed", { timeout: 30_000 });
  await expect(page.locator(".candidate-card")).toHaveCount(2);
  await expect(page.locator(".candidate-card .pill").getByText("pending review")).toHaveCount(2);
  for (const card of await page.locator(".candidate-card").all()) {
    await expect(card.locator(".comparison figure")).toHaveCount(2);
    await expect(card.locator(".comparison figcaption")).toHaveText(["Original", "Candidate"]);
    await expect(card.locator(".evidence")).toContainText("Independent assessment:");
  }
  await expect(page.locator(".photo-meta").first()).toContainText("Suitability");
  await expect(page.locator(".photo-meta").first()).toContainText("Plan:");

  const cards = await page.locator(".candidate-card").all();
  await cards[0].getByRole("button", { name: "Reject candidate" }).click();
  await expect(cards[0].getByText("rejected", { exact: true })).toBeVisible();
  await cards[1].getByRole("button", { name: "Accept candidate" }).click();
  await expect(cards[1].getByText("accepted", { exact: true })).toBeVisible();

  const rows = page.locator("#portfolio-list > li");
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Move Photo 2 up" }).click();
  await expect(rows.first()).toContainText("Photo 2");
  await page.getByRole("checkbox", { name: "Include Photo 2 in portfolio" }).uncheck();
  await expect(page.locator("#announcements")).toContainText("Photo selection saved in the core.");
  await expect(page.getByRole("checkbox", { name: "Include Photo 2 in portfolio" })).not.toBeChecked();

  await page.reload();
  await expect(page.locator("#api-status")).toContainText("Connected to the versioned local core API");
  await expect(page.locator("#portfolio-list > li").first()).toContainText("Photo 2");
  await expect(page.getByRole("checkbox", { name: "Include Photo 2 in portfolio" })).not.toBeChecked();
});

test("shows an interrupted optimization as safely stopped", async ({ page }) => {
  let optimizationRequest;
  await page.route("http://127.0.0.1:4173/", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const headers = response.headers();
    headers["content-security-policy"] = headers["content-security-policy"].replace(
      ":8765",
      ":8766",
    );
    await route.fulfill({
      response,
      headers,
      body: html.replace(
        "http://127.0.0.1:8765/api/v1",
        "http://127.0.0.1:8766/api/v1",
      ),
    });
  });
  await page.route("http://127.0.0.1:8766/api/v1/optimizations", async (route) => {
    if (route.request().method() === "POST") {
      optimizationRequest = route.request().postDataJSON();
      await route.fulfill({
        status: 202,
        json: {
          schema_version: "1.0",
          run_id: "interrupted-run",
          state: "queued",
          progress: "queued",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      });
      return;
    }
    await route.fallback();
  });
  await page.route(
    "http://127.0.0.1:8766/api/v1/optimizations/interrupted-run",
    async (route) => {
      await route.fulfill({
        json: {
          schema_version: "1.0",
          run_id: "interrupted-run",
          state: "interrupted",
          progress: "Recovery required",
          error_code: "interrupted",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:01Z",
          request: optimizationRequest,
          report: {},
          candidates: [],
          portfolio: [],
        },
      });
    },
  );

  await page.goto("/");
  await expect(page.locator("#api-status")).toContainText("Connected");
  await page.locator("#photo-files").setInputFiles([
    { name: "fixture.png", mimeType: "image/png", buffer: photoA },
  ]);
  await page.getByRole("button", { name: "Add to private inventory" }).click();
  await page.locator("#generation-model").fill("fixture-generator");
  await page.locator("#evaluation-model").fill("fixture-evaluator");
  await page.getByRole("button", { name: "Start bounded optimization" }).click();

  await expect(page.locator("#run-status")).toContainText("interrupted");
  await expect(page.locator("#run-report")).toContainText(
    "Stopped safely: interrupted. Originals are retained.",
  );
  await expect(page.locator("#candidate-list")).toContainText("No edited candidates.");
});
