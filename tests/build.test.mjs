import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("UI calls only the loopback, versioned core API", async () => {
  const html = await readFile(new URL("../src/index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(html, /http:\/\/127\.0\.0\.1:8765\/api\/v1/);
  assert.match(app, /\/optimizations\/\$\{encodeURIComponent\(state\.run\.run_id\)\}\/portfolio/);
  assert.match(app, /data-portfolio-move/);
  assert.match(app, /portfolio-select/);
});
