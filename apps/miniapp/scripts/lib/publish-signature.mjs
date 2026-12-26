import { createHash } from "node:crypto";
import { readdir, readFile, readlink } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const CATALOG_FILES = [
  "catalog.json",
  "catalog-list.json",
  "catalog-overview.json",
  "promotions.json",
];

const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".netlify",
  ".next",
  ".vercel",
  ".wrangler",
  "build",
  "coverage",
  "node_modules",
  "out",
]);

function shouldIgnore(relativePath) {
  const segments = relativePath.split(path.sep);
  const fileName = segments.at(-1) ?? "";

  if (segments.some((segment) => IGNORED_DIRECTORIES.has(segment))) {
    return true;
  }

  if (fileName.startsWith(".env")) {
    return true;
  }

  if (fileName === "next-env.d.ts" || fileName.endsWith(".tsbuildinfo")) {
    return true;
  }

  if (segments[0] === "public" && segments[1] === "data") {
    return true;
  }

  return (
    segments[0] === "lib" &&
    segments[1] === "generated" &&
    fileName === "snapshot-version.ts"
  );
}

function addHashField(hash, label, value) {
  const labelBytes = Buffer.from(label);
  const valueBytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
  hash.update(String(labelBytes.length));
  hash.update(":");
  hash.update(labelBytes);
  hash.update(":");
  hash.update(String(valueBytes.length));
  hash.update(":");
  hash.update(valueBytes);
  hash.update("\0");
}

async function collectAppFiles(root, relativeDirectory = "") {
  const directory = path.join(root, relativeDirectory);
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (shouldIgnore(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      files.push(...(await collectAppFiles(root, relativePath)));
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      files.push(relativePath);
    }
  }

  return files;
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

export async function calculatePublishSignatures({ appRoot, catalogDir }) {
  const appPath = path.resolve(appRoot);
  const appHash = createHash("sha256");
  const appFiles = (await collectAppFiles(appPath)).sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );

  for (const relativePath of appFiles) {
    const absolutePath = path.join(appPath, relativePath);
    const contents = (await readlink(absolutePath).then(
      (target) => Buffer.from(`symlink:${target}`),
      async () => readFile(absolutePath),
    ));

    addHashField(appHash, relativePath.split(path.sep).join("/"), contents);
  }

  const catalogPath = path.resolve(catalogDir);
  const catalogHash = createHash("sha256");
  for (const fileName of CATALOG_FILES) {
    const contents = await readFile(path.join(catalogPath, fileName), "utf8");
    const snapshot = JSON.parse(contents);

    if (!snapshot || Array.isArray(snapshot) || typeof snapshot !== "object") {
      throw new TypeError(`${fileName} must contain a JSON object`);
    }

    const catalogContent = { ...snapshot };
    delete catalogContent.generated_at;
    addHashField(catalogHash, fileName, stableJson(catalogContent));
  }

  return {
    appHash: appHash.digest("hex"),
    catalogHash: catalogHash.digest("hex"),
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [appRoot, catalogDir] = process.argv.slice(2);
  if (!appRoot || !catalogDir) {
    console.error("Usage: publish-signature.mjs <app-root> <catalog-data-dir>");
    process.exitCode = 2;
  } else {
    try {
      process.stdout.write(
        `${JSON.stringify(await calculatePublishSignatures({ appRoot, catalogDir }))}\n`,
      );
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
