import { strict as assert } from "node:assert";
import { test } from "node:test";

import { parseRemediateArgs } from "./lib/catalog-remediate-options";

test("catalog remediation defaults to a non-mutating dry run", () => {
  const options = parseRemediateArgs([]);

  assert.equal(options.dryRun, true);
  assert.equal(options.groupLimit, 40);
  assert.equal(options.mergeLimit, 25);
});

test("catalog remediation writes only when --apply is explicit", () => {
  assert.equal(parseRemediateArgs(["--apply"]).dryRun, false);
});

test("catalog remediation rejects conflicting execution modes", () => {
  assert.throws(
    () => parseRemediateArgs(["--apply", "--dry-run"]),
    /Choose either --dry-run or --apply/u,
  );
});
