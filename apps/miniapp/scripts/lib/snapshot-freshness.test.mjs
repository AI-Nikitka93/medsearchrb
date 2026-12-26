import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classifySnapshotFallback,
  classifySnapshotFreshness,
} from "./snapshot-freshness.mjs";

const now = Date.parse("2026-10-23T12:00:00.000Z");

test("classifies a snapshot younger than 24 hours as fresh", () => {
  assert.equal(
    classifySnapshotFreshness("2026-10-22T13:00:00.000Z", now),
    "fresh",
  );
});

test("classifies a snapshot older than 24 hours as stale", () => {
  assert.equal(
    classifySnapshotFreshness("2026-10-22T11:59:59.000Z", now),
    "stale",
  );
});

test("keeps the exact 24-hour boundary fresh", () => {
  assert.equal(
    classifySnapshotFreshness("2026-10-22T12:00:00.000Z", now),
    "fresh",
  );
});

test("rejects missing, invalid, and implausibly future timestamps", async (t) => {
  const untrustedValues = [
    { name: "missing", value: null },
    { name: "invalid", value: "not-a-date" },
    { name: "far in the future", value: "2026-10-23T12:06:00.000Z" },
  ];

  for (const { name, value } of untrustedValues) {
    await t.test(name, () => {
      assert.equal(classifySnapshotFreshness(value, now), "unknown");
    });
  }
});

test("allows fallback only when the active versioned snapshot is aligned", () => {
  const generatedAt = "2026-10-23T11:59:59.000Z";
  const alignedSnapshot = {
    generatedAt,
    versionedGeneratedAt: generatedAt,
    expectedVersion: "20261023t115959000z",
    actualVersion: "20261023t115959000z",
    hasAllSnapshotFiles: true,
  };

  assert.equal(classifySnapshotFallback(alignedSnapshot, now), "fresh");
  assert.equal(
    classifySnapshotFallback(
      { ...alignedSnapshot, actualVersion: "20261022t115959000z" },
      now,
    ),
    "unknown",
  );
  assert.equal(
    classifySnapshotFallback(
      { ...alignedSnapshot, versionedGeneratedAt: "2026-10-22T11:59:59.000Z" },
      now,
    ),
    "unknown",
  );
  assert.equal(
    classifySnapshotFallback(
      { ...alignedSnapshot, hasAllSnapshotFiles: false },
      now,
    ),
    "unknown",
  );
});

test("classifies an aligned but expired snapshot set as stale", () => {
  const generatedAt = "2026-10-22T11:59:59.000Z";
  const expiredSnapshot = {
    generatedAt,
    versionedGeneratedAt: generatedAt,
    expectedVersion: "20261022t115959000z",
    actualVersion: "20261022t115959000z",
    hasAllSnapshotFiles: true,
  };

  assert.equal(classifySnapshotFallback(expiredSnapshot, now), "stale");
});
