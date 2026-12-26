import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { calculatePublishSignatures } from "./publish-signature.mjs";

const catalogFiles = {
  "catalog.json": { generated_at: "2026-10-23T12:00:00.000Z", doctors: [] },
  "catalog-list.json": { generated_at: "2026-10-23T12:00:00.000Z", items: [] },
  "catalog-overview.json": {
    generated_at: "2026-10-23T12:00:00.000Z",
    doctors_total: 1,
  },
  "promotions.json": {
    generated_at: "2026-10-23T12:00:00.000Z",
    items: [],
  },
};

async function makeFixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "medsearch-publish-"));
  const appRoot = path.join(root, "apps", "miniapp");
  const catalogDir = path.join(appRoot, "out", "data");
  await mkdir(catalogDir, { recursive: true });

  for (const [fileName, value] of Object.entries(catalogFiles)) {
    await writeFile(path.join(catalogDir, fileName), JSON.stringify(value));
  }

  await writeFile(path.join(appRoot, "page.tsx"), "export default 1;\n");

  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  return { appRoot, catalogDir };
}

test("ignores only the snapshot timestamp when signing exported catalog data", async (t) => {
  const fixture = await makeFixture(t);
  const initial = await calculatePublishSignatures(fixture);

  for (const fileName of Object.keys(catalogFiles)) {
    const filePath = path.join(fixture.catalogDir, fileName);
    const snapshot = JSON.parse(await readFile(filePath, "utf8"));
    snapshot.generated_at = "2026-10-24T12:00:00.000Z";
    await writeFile(filePath, JSON.stringify(snapshot));
  }

  const timestampOnlyUpdate = await calculatePublishSignatures(fixture);
  assert.equal(timestampOnlyUpdate.catalogHash, initial.catalogHash);

  const catalogPath = path.join(fixture.catalogDir, "catalog.json");
  const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  catalog.doctors.push({ id: "doctor-1" });
  await writeFile(catalogPath, JSON.stringify(catalog));

  const contentUpdate = await calculatePublishSignatures(fixture);
  assert.notEqual(contentUpdate.catalogHash, initial.catalogHash);
});

test("signs app sources but excludes local secrets and generated catalog files", async (t) => {
  const fixture = await makeFixture(t);
  const initial = await calculatePublishSignatures(fixture);

  await mkdir(path.join(fixture.appRoot, "public", "data"), { recursive: true });
  await writeFile(path.join(fixture.appRoot, "public", "data", "catalog.json"), "local data");
  await mkdir(path.join(fixture.appRoot, "lib", "generated"), { recursive: true });
  await writeFile(
    path.join(fixture.appRoot, "lib", "generated", "snapshot-version.ts"),
    "generatedAt = 'later'",
  );
  await writeFile(path.join(fixture.appRoot, ".env.local"), "secret=not-read");
  await writeFile(path.join(fixture.appRoot, "next-env.d.ts"), "generated declarations");
  await writeFile(path.join(fixture.appRoot, "tsconfig.tsbuildinfo"), "incremental cache");
  await writeFile(path.join(fixture.appRoot, "page.tsx"), "export default 2;\n");

  const sourceUpdate = await calculatePublishSignatures(fixture);
  assert.notEqual(sourceUpdate.appHash, initial.appHash);

  await writeFile(path.join(fixture.appRoot, "page.tsx"), "export default 1;\n");
  const generatedOnlyUpdate = await calculatePublishSignatures(fixture);
  assert.equal(generatedOnlyUpdate.appHash, initial.appHash);
});
