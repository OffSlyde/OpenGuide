import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../../wrangler.preview.toml", import.meta.url), "utf8");

test("preview Worker configuration is isolated from production", () => {
  assert.match(config, /^name = "ergavo-preview"$/m);
  assert.match(config, /^ALLOWED_ORIGIN = "https:\/\/ergavo-preview\.7dwmf9z454\.workers\.dev"$/m);
  assert.match(config, /^database_name = "openguide-migrations-test-20261224"$/m);
  assert.match(config, /^database_id = "bc01eb50-c92a-433c-b895-2daab927d6fa"$/m);
  assert.doesNotMatch(config, /d44b03a4-99af-470a-9901-dbd5d264f6e9/);
  assert.match(config, /^namespace_id = "83003"$/m);
  assert.match(config, /^namespace_id = "83004"$/m);
  assert.doesNotMatch(config, /^\[ai\]/m);
  assert.match(config, /^run_worker_first = \["\/api", "\/api\/\*"\]$/m);
});
