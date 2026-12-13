import { copyFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const care = fileURLToPath(new URL("../customer-service-v1/", import.meta.url));
const output = process.argv[2];
if (!output) {
  console.error("Usage: node scripts/package-care-prod-knowledge.mjs <new output directory>");
  process.exitCode = 1;
} else {
  const directory = resolve(output);
  const inputs = {
    "index.ts": "backend/production/knowledge.ts",
    "qr-source-proof.mjs": "backend/production/qr-source-proof.mjs",
    "knowledge-router.mjs": "knowledge-router.mjs",
    "policy-core.mjs": "policy-core.mjs",
    "provider-policy.mjs": "provider-policy.mjs",
    "operations-policy.mjs": "operations-policy.mjs",
    "source-catalog.mjs": "source-catalog.mjs",
  };
  await mkdir(directory);
  await Promise.all(Object.entries(inputs).map(([name, source]) =>
    copyFile(join(care, source), join(directory, name))));
  console.log(directory);
}
