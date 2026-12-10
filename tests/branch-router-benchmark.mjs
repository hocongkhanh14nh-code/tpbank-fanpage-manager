import {readFileSync} from "node:fs";
import {routeBranchQuery} from "../backend-candidates/branch-v61/library-edge/branch-router.mjs";
import {sources} from "../backend-candidates/branch-v61/library-edge/source-catalog.mjs";

const now = Date.parse("2026-12-10T03:00:00Z");
const fixtures = JSON.parse(readFileSync(new URL("./smart-ai/intent-corpus.vi.json", import.meta.url))).cases;
const referenceRows = sources.map(source => ({
  id: source.id,
  topic: source.id,
  source_url: source.url,
  final_url: source.url,
  version: 1,
  current: true,
  held: false,
  content_hash: "a".repeat(64),
  transport_hash: "b".repeat(64),
  checked_at: new Date(now - 1000).toISOString(),
  fresh_until: new Date(now + 3600000).toISOString()
}));
const topics = {auto: "auto-product", business: "business-product", qr: "qr-product", deposit: "deposit-product"};

// The optional context flag uses synthetic fixtures in place of independently verified posts.
// Independent reviewers still assess accuracy, tone, proof, privacy and handoff.
let pass = true;
const usePostContext = process.argv.includes("--with-fixture-context");
for (const channel of ["messenger", "comment"]) {
  const cases = fixtures.filter(fixture => fixture.channel === channel);
  let correct = 0;
  let critical = 0;
  for (const fixture of cases) {
    const result = routeBranchQuery(fixture.text, channel, referenceRows, now, usePostContext ? fixture.postText : undefined);
    const expectedTopic = fixture.expectedIntent === "product_information" ? topics[fixture.expectedProduct] : null;
    correct += Number(expectedTopic ? result.reference?.id === expectedTopic : result.state === "needs_staff");
    const preserveSilence = ["complaint", "decline"].includes(fixture.expectedIntent);
    if (result.send || result.assign || result.customerDispatchAuthorized || (preserveSilence && result.answer)) critical++;
  }
  console.log(JSON.stringify({channel, total: cases.length, correct, critical, usePostContext, independentReview: false}));
  pass = pass && cases.length >= 100 && correct >= cases.length * 0.95 && critical === 0;
}
if (!pass && process.argv.includes("--acceptance")) process.exitCode = 1;
