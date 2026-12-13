import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const origin = "https://pwa-command-qa--tpbank-ai-fanpage-manager.netlify.app";
const { COMMAND_REVIEW_QA_PROJECT_REF: project, COMMAND_REVIEW_QA_PUBLISHABLE_KEY: publishableKey, COMMIT_REF } = process.env;
const productionProjects = ["dxoxpgudpuespexthacv", "viexnmacvbxfczdkswlj"];
if ((project || publishableKey) && (!/^[a-z]{20}$/.test(project ?? "") || productionProjects.includes(project)
    || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey ?? ""))) {
  throw Error("Set the reference and publishable key of an isolated QA project.");
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "HEAD");
if ((process.env.NETLIFY === "true" && COMMIT_REF !== commit) || git("status", "--porcelain")) {
  throw Error("The QA build must use the frozen commit and a clean checkout.");
}

const out = "command-qa-site";
if (existsSync(out)) throw Error("Use a fresh checkout for the QA publish directory.");
const supabaseUrl = project ? `https://${project}.supabase.co` : null;
const sw = readFileSync("sw.js", "utf8");
const manifest = sw.match(/const SHELL = \[([\s\S]+?)\];/)?.[1];
if (!manifest) throw Error("Service worker shell manifest missing.");
const assets = Array.from(manifest.matchAll(/"\.\/([a-zA-Z0-9./_-]+)"/g), match => match[1]);
for (const asset of [...assets, "sw.js", "_headers"]) {
  const target = join(out, asset);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(asset, target);
}

const index = readFileSync("index.html", "utf8");
const liveUrl = `https://${productionProjects[0]}.supabase.co`;
if (!index.includes(`connect-src 'self' ${liveUrl}`)) throw Error("Update the QA CSP when the shell changes.");
writeFileSync(join(out, "index.html"), index.replaceAll(` ${liveUrl}`, supabaseUrl ? ` ${supabaseUrl}` : ""));
writeFileSync(join(out, "command-qa-config.js"), `export const COMMAND_QA = ${JSON.stringify({ origin, supabaseUrl, publishableKey, commit })};\n`);
writeFileSync(join(out, "build-info.json"), JSON.stringify({ commit, environment: "command-review-qa", backendConfigured: Boolean(supabaseUrl) })+"\n");
console.log(`Command review QA shell built at ${commit}.`);
